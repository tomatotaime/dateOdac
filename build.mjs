// Assemble les 1000 questions à partir des événements de data/*.txt
// Usage : node build.mjs   (puis node validate.mjs)
// Format d'une ligne : année|zone|région|titre|explication|difficulté
//   zone : E Europe, P Proche-Orient, A Asie, F Afrique, M Amériques, O Océanie
//   difficulté : 1 (très connu) à 5 (pointu) ; les coordonnées viennent de data/regions.txt
//   ~année = date approximative ; BPn = il y a n ans
import fs from 'node:fs';

const TOTAL = 1000;
const ERAS = [
  ['1_prehistoire.txt', 'Préhistoire'], ['2_antiquite.txt', 'Antiquité'],
  ['3_moyen_age.txt', 'Moyen Âge'], ['4_moderne.txt', 'Époque moderne'],
  ['5_xixe.txt', 'XIXe siècle'], ['6_xxe.txt', 'XXe siècle'], ['7_xxie.txt', 'XXIe siècle'],
];

// Générateur pseudo-aléatoire fixe : le même fichier est produit à chaque exécution
let seed = 20260;
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const nf = n => String(n).replace(/\B(?=(\d{3})+$)/g, '\u00a0');

function parseDate(raw) {
  if (raw.startsWith('BP')) {
    const n = +raw.slice(2);
    return { year: -(n - 2000), approx: true, displayDate: `il y a environ ${nf(n)} ans` };
  }
  const approx = raw.startsWith('~');
  const year = +raw.replace('~', '');
  const abs = Math.abs(year);
  const label = (abs >= 10000 ? nf(abs) : abs) + (year < 0 ? ' av. J.-C.' : year < 500 ? ' apr. J.-C.' : '');
  return { year, approx, displayDate: (approx ? 'vers ' : '') + label };
}

const CONTINENTS = { E: 'Europe', P: 'Proche-Orient', A: 'Asie', F: 'Afrique', M: 'Amériques', O: 'Océanie' };
const RARETES = [, 'commune', 'commune', 'rare', 'rare', 'légendaire'];
const COORDS = new Map(fs.readFileSync(new URL('data/regions.txt', import.meta.url), 'utf8').trim().split('\n')
  .map(l => { const [nom, c] = l.split(';'); return [nom, c.split(',').map(Number)]; }));

const pool = [];
for (const [file, era] of ERAS) {
  for (const line of fs.readFileSync(new URL(`data/${file}`, import.meta.url), 'utf8').split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue;
    const [raw, zone, region, title, fact, difficulte] = line.split('|').map(s => s.trim());
    if (!COORDS.has(region)) throw new Error(`Région sans coordonnées : ${region}`);
    pool.push({ ...parseDate(raw), zone, region, title, fact, era, difficulty: +difficulte, coords: COORDS.get(region), uses: 0 });
  }
}

const gap = (a, b) => Math.abs(a.year - b.year);
const matchesOf = a => pool.filter(b => b !== a && b.zone !== a.zone && b.region !== a.region && gap(a, b) <= 2);

// Écart minimal d'un faux choix : 6 ans, davantage si une des dates est approximative
function minGap(a, b) {
  if (!a.approx && !b.approx) return 6;
  if (a.era === 'Préhistoire') return Math.max(400, Math.abs(a.year) * 0.04);
  return a.year < 500 ? 40 : 20;
}

// Répartition : on part de tous les événements jouables et on allège les époques les plus fournies
const playable = pool.filter(a => matchesOf(a).length);
const byEra = ERAS.map(([, era]) => playable.filter(a => a.era === era).sort(() => rnd() - 0.5));
let excess = playable.length - TOTAL;
if (excess < 0) throw new Error(`Seulement ${playable.length} événements jouables`);
while (excess-- > 0) byEra.reduce((a, b) => (b.length > a.length ? b : a)).pop();
const anchors = byEra.flat().sort((a, b) => a.year - b.year);

// Choix des faux événements selon le niveau :
//   1-2 : dates bien séparées, continents tous différents
//   3   : intermédiaire
//   4-5 : dates les plus proches possible, dans l'aire culturelle de la bonne réponse
const AISE = { 'Préhistoire': 0, 'Antiquité': 60, 'Moyen Âge': 35, 'Époque moderne': 18, 'XIXe siècle': 13, 'XXe siècle': 12, 'XXIe siècle': 8 };
const pick = (list, score) => list.map(x => [score(x) + rnd() * 0.9, x]).sort((a, b) => a[0] - b[0])[0][1];

const out = anchors.map((a, i) => {
  const facile = a.difficulty <= 2, serre = a.difficulty >= 4;
  // Aux niveaux faciles, la bonne réponse est elle aussi un événement connu
  const match = pick(matchesOf(a), b => b.uses * 1.5 + gap(a, b) + (facile ? b.difficulty * 0.8 : 0));
  match.uses++;
  const seuil = b => Math.max(minGap(a, b), facile ? AISE[a.era] : 0);
  const near = pool
    .filter(b => b !== a && b !== match && b.era === a.era && b.zone !== a.zone && b.region !== a.region && gap(a, b) >= seuil(b))
    .sort((x, y) => gap(a, x) - gap(a, y))
    .slice(0, a.era === 'Préhistoire' ? 12 : serre ? 18 : 28);
  const chosen = [];
  while (chosen.length < 3) {
    const zones = [match, ...chosen].map(c => c.zone);
    chosen.push(pick(near.filter(b => !chosen.includes(b)), b => {
      const memes = zones.filter(z => z === b.zone).length;
      const aire = serre ? (b.zone === match.zone ? -1.6 : 0) : memes * (facile ? 3 : 1.5);
      return b.uses * 1.1 + aire + near.indexOf(b) / (serre ? 5 : 12) + (facile ? b.difficulty * 0.5 : 0);
    }));
    chosen.at(-1).uses++;
  }
  const card = e => ({ title: e.title, year: e.year, displayDate: e.displayDate, region: e.region,
    continent: CONTINENTS[e.zone], coords: e.coords, fact: e.fact });
  return {
    id: `evt-${String(i + 1).padStart(4, '0')}`, difficulty: a.difficulty, year: a.year, displayDate: a.displayDate, title: a.title,
    region: a.region, continent: CONTINENTS[a.zone], era: a.era, description: a.fact, rarity: RARETES[a.difficulty], coords: a.coords,
    match: card(match), distractors: chosen.map(card),
  };
});

// Un lot par niveau : .json pour réutiliser la base, .js pour ouvrir le jeu sans serveur
fs.mkdirSync(new URL('donnees/', import.meta.url), { recursive: true });
for (const n of [1, 2, 3, 4, 5]) {
  const lot = out.filter(q => q.difficulty === n);
  const lines = '[\n' + lot.map(q => JSON.stringify(q)).join(',\n') + '\n]';
  fs.writeFileSync(new URL(`donnees/niveau-${n}.json`, import.meta.url), lines + '\n');
  fs.writeFileSync(new URL(`donnees/niveau-${n}.js`, import.meta.url), `(window.LOTS ??= []).push(${lines});\n`);
}
console.log(`${pool.length} événements, ${playable.length} jouables, ${out.length} questions écrites`);
