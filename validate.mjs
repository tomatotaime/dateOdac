// Contrôle donnees/niveau-*.json. Code de sortie 1 à la moindre anomalie.
import fs from 'node:fs';
const data = [1, 2, 3, 4, 5].flatMap(n => JSON.parse(fs.readFileSync(new URL(`donnees/niveau-${n}.json`, import.meta.url), 'utf8')));
const errors = [], ids = new Set(), titles = new Set(), eras = {}, niveaux = {}, ecarts = {};
const err = (q, m) => errors.push(`${q.id} « ${q.title} » : ${m}`);
const bounds = { 'Préhistoire': [-Infinity, -3300], 'Antiquité': [-3299, 475], 'Moyen Âge': [476, 1491], 'Époque moderne': [1492, 1800],
  'XIXe siècle': [1801, 1900], 'XXe siècle': [1901, 2000], 'XXIe siècle': [2001, 2100] };
const inEra = (y, e) => y >= bounds[e][0] && y <= bounds[e][1];

if (data.length !== 1000) errors.push(`${data.length} questions au lieu de 1000`);
for (const q of data) {
  if (Object.keys(q).join() !== 'id,difficulty,year,displayDate,title,region,continent,era,description,rarity,coords,match,distractors') err(q, 'schéma incorrect');
  if (ids.has(q.id)) err(q, 'id en double');
  if (titles.has(q.title)) err(q, 'titre en double');
  ids.add(q.id); titles.add(q.title);
  eras[q.era] = (eras[q.era] || 0) + 1;
  niveaux[q.difficulty] = (niveaux[q.difficulty] || 0) + 1;
  if (![1, 2, 3, 4, 5].includes(q.difficulty)) err(q, 'difficulté invalide');
  if (!['commune', 'rare', 'légendaire'].includes(q.rarity)) err(q, 'rareté invalide');
  if (q.match.continent === q.continent) err(q, 'bonne réponse sur le même continent');
  for (const e of [q, q.match, ...q.distractors]) {
    if (!(Math.abs(e.coords?.[0]) <= 90 && Math.abs(e.coords?.[1]) <= 180)) err(q, `coordonnées invalides : ${e.title}`);
  }
  if (!inEra(q.year, q.era)) err(q, 'année hors époque');
  if (Math.abs(q.match.year - q.year) > 2) err(q, 'bonne réponse à plus de 2 ans');
  if (q.match.region === q.region) err(q, 'bonne réponse dans la même région');
  if (q.distractors.length !== 3) err(q, 'il faut 3 faux choix');
  if (new Set([q, q.match, ...q.distractors].map(e => e.title)).size !== 5) err(q, 'titre répété dans la question');
  for (const e of [q.match, ...q.distractors]) {
    if (!Number.isInteger(e.year) || !e.title || !e.displayDate || !e.region || !e.fact) err(q, `champ manquant : ${e.title}`);
  }
  for (const d of q.distractors) {
    const g = Math.abs(d.year - q.year);
    if (g < 6) err(q, `faux choix à ${g} ans : ${d.title}`);
    if (!inEra(d.year, q.era)) err(q, `faux choix hors époque : ${d.title}`);
    if (q.era !== 'Préhistoire') (ecarts[q.difficulty] ??= []).push(g);
  }
}
console.log('Questions par époque :', eras);
console.log('Questions par niveau :', niveaux);
for (const n in ecarts) console.log(`Niveau ${n} : écart médian des faux choix ${ecarts[n].sort((a, b) => a - b)[ecarts[n].length >> 1]} ans (hors Préhistoire)`);
if (errors.length) { console.error(errors.slice(0, 40).join('\n'), `\n${errors.length} erreur(s)`); process.exit(1); }
console.log(`OK : ${data.length} questions valides`);
