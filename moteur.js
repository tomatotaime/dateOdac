'use strict';
/* Règles du jeu, sans aucun accès à la page : tirage, Elo, codes de défi. */

const QUESTIONS = (window.LOTS || []).flat().sort((a, b) => (a.id < b.id ? -1 : 1));
const EPOQUES = ['Préhistoire', 'Antiquité', 'Moyen Âge', 'Époque moderne', 'XIXe siècle', 'XXe siècle', 'XXIe siècle'];
const COTES = [0, 800, 1000, 1200, 1450, 1700]; // ratingQuestion pour les niveaux 1 à 5
const ELO_DEPART = 1000;
const RANGS = [
  { nom: 'Bronze', min: 0, couleur: '#cd8b52' },
  { nom: 'Argent', min: 1100, couleur: '#c9d1dc' },
  { nom: 'Or', min: 1250, couleur: '#fbbf24' },
  { nom: 'Platine', min: 1400, couleur: '#7dd3c8' },
  { nom: 'Diamant', min: 1600, couleur: '#7cc4ff' },
  { nom: 'Grand Maître', min: 1850, couleur: '#ff8f70' },
];

/* ---------- Hasard ---------- */

// Générateur reproductible : même graine, même série de questions
function creerAlea(graine) {
  let h = 1779033703 ^ graine.length;
  for (let i = 0; i < graine.length; i++) {
    h = Math.imul(h ^ graine.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function melanger(liste, alea = Math.random) {
  const t = [...liste];
  for (let i = t.length - 1; i > 0; i--) {
    const j = Math.floor(alea() * (i + 1));
    [t[i], t[j]] = [t[j], t[i]];
  }
  return t;
}

/* ---------- Elo ---------- */

const rangDe = elo => RANGS.findLast(r => elo >= r.min);
const rangSuivant = elo => RANGS.find(r => r.min > elo);

// Chance de réussir, avec 25 % de base puisqu'il y a quatre réponses possibles
function chance(elo, difficulte) {
  return 0.25 + 0.75 / (1 + 10 ** ((COTES[difficulte] - elo) / 400));
}

// Gain et perte possibles ; la mise ajoute 50 % au gain et double la perte
function enjeu(elo, difficulte, mise) {
  const p = chance(elo, difficulte);
  return {
    gain: Math.max(1, Math.round(36 * (1 - p) * (mise ? 1.5 : 1))),
    perte: Math.max(1, Math.round(36 * p)) * (mise ? 2 : 1),
  };
}

/* ---------- Tirage ---------- */

const titresDe = q => [q.title, q.match.title, ...q.distractors.map(d => d.title)];
const borner = n => Math.min(5, Math.max(1, n));

// Niveau d'une question classée : le plus souvent celui dont la cote est proche de l'Elo
function niveauPourElo(elo, alea = Math.random) {
  const poids = [1, 2, 3, 4, 5].map(n => Math.exp(-(((COTES[n] - elo) / 190) ** 2)) + 1e-9);
  let x = alea() * poids.reduce((a, b) => a + b);
  return 1 + Math.max(0, poids.findIndex(p => (x -= p) <= 0));
}

// Tire une question dont aucun des cinq événements n'est dans `vus`, puis les y ajoute.
// Privilégie l'époque la moins servie et les questions absentes de `recents`.
function tirerQuestion({ niveau, vus, epoquesVues, alea = Math.random, recents = new Set(), parmi = QUESTIONS }) {
  for (const ecart of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
    let c = parmi.filter(q => q.difficulty === niveau + ecart && !titresDe(q).some(t => vus.has(t)));
    if (!c.length) continue;
    const neuves = c.filter(q => !recents.has(q.id));
    if (neuves.length) c = neuves;
    const min = Math.min(...c.map(q => epoquesVues[q.era] || 0));
    c = c.filter(q => (epoquesVues[q.era] || 0) === min);
    const epoques = [...new Set(c.map(q => q.era))];
    const epoque = epoques[Math.floor(alea() * epoques.length)];
    c = c.filter(q => q.era === epoque);
    const q = c[Math.floor(alea() * c.length)];
    titresDe(q).forEach(t => vus.add(t));
    epoquesVues[q.era] = (epoquesVues[q.era] || 0) + 1;
    return q;
  }
  return null;
}

// Série fixe : ne dépend que de la graine et des niveaux
function tirerSerie(graine, niveaux) {
  const alea = creerAlea(graine), vus = new Set(), epoquesVues = {};
  return niveaux.map(niveau => {
    const q = tirerQuestion({ niveau, vus, epoquesVues, alea });
    return { q, options: melangerOptions(q, alea) };
  });
}

const melangerOptions = (q, alea) => melanger([{ ...q.match, juste: true }, ...q.distractors], alea);

const NIVEAUX_JOUR = [1, 2, 2, 3, 3, 4, 5];
const serieDuJour = jour => tirerSerie(`jour-${jour}`, NIVEAUX_JOUR);
const serieDuel = d => tirerSerie(`duel-${d.niveau}${d.graine}`, [-1, 0, 0, 0, 1, 1, 1].map(e => borner(d.niveau + e)));

/* ---------- Dates ---------- */

const deux = n => String(n).padStart(2, '0');
const cleJour = (d = new Date()) => `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;
const cleVeille = (d = new Date()) => cleJour(new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1));
const jourSemaine = (d = new Date()) => (d.getDay() + 6) % 7; // lundi = 0
const cleSemaine = (d = new Date()) => cleJour(new Date(d.getFullYear(), d.getMonth(), d.getDate() - jourSemaine(d)));

// Pas d'année 0 : on retire un an quand on franchit l'ère chrétienne
const ecartAnnees = (a, b) => Math.abs(a - b) - (a < 0 !== b < 0 ? 1 : 0);

function texteEcart(annee, ancre) {
  const n = ecartAnnees(annee, ancre);
  return n === 0 ? 'même année' : `${n.toLocaleString('fr-FR')} an${n > 1 ? 's' : ''} ${annee < ancre ? 'avant' : 'après'}`;
}

const BORNES = { 'Préhistoire': [-3e6, -3300], 'Antiquité': [-3200, 476], 'Moyen Âge': [476, 1492], 'Époque moderne': [1492, 1800],
  'XIXe siècle': [1801, 1900], 'XXe siècle': [1901, 2000], 'XXIe siècle': [2001, 2026] };
const LARGEURS = { 'Antiquité': 300, 'Moyen Âge': 120, 'Époque moderne': 50, 'XIXe siècle': 30, 'XXe siècle': 24, 'XXIe siècle': 9 };

// Fourchette de dates du joker : décentrée au hasard pour ne pas trahir l'année
function fourchette(q) {
  const n = Math.abs(q.year);
  if (n >= 12000) {
    const pas = 10 ** Math.floor(Math.log10(n) - 1) * 5, a = n * (1.15 + Math.random() * 0.35), b = n * (0.6 + Math.random() * 0.3);
    return `il y a environ ${(Math.floor(b / pas) * pas).toLocaleString('fr-FR')} à ${(Math.ceil(a / pas) * pas).toLocaleString('fr-FR')} ans`;
  }
  const large = LARGEURS[q.era] || n * 0.5;
  const pas = large >= 5000 ? 5000 : large >= 1000 ? 1000 : large >= 100 ? 25 : large >= 24 ? 5 : 1;
  const debut = q.year - large * (0.25 + Math.random() * 0.5);
  const [min, max] = BORNES[q.era];
  const a = Math.max(min, Math.floor(debut / pas) * pas);
  const b = Math.min(max, Math.ceil((debut + large) / pas) * pas);
  const dire = y => `${Math.abs(y || 1).toLocaleString('fr-FR', { useGrouping: Math.abs(y) >= 10000 })}${y < 0 ? ' av. J.-C.' : y < 500 ? ' apr. J.-C.' : ''}`;
  return `entre ${dire(a)} et ${dire(b)}`;
}

/* ---------- Codes de défi ---------- */

const nettoyer = s => s.normalize('NFD').replace(/[^a-z0-9]/gi, '').toLowerCase().slice(0, 12) || 'joueur';
const controle = s => Math.floor(creerAlea(s)() * 36).toString(36);
const graineDuel = () => Array.from({ length: 5 }, () => Math.floor(Math.random() * 36).toString(36)).join('');

// Exemple : amm2-3k9x2f-5-p18-rispal-c (niveau 3, graine k9x2f, 5 bonnes réponses, +18 Elo)
function creerCode({ niveau, graine, score, delta, pseudo }) {
  const corps = `amm2-${niveau}${graine}-${score}-${delta < 0 ? 'm' : 'p'}${Math.abs(delta)}-${nettoyer(pseudo)}`;
  return `${corps}-${controle(corps)}`;
}

// Accepte le code seul, un lien ou un message entier qui le contient
function lireCode(texte) {
  const m = /(amm2-([1-5])([a-z0-9]{5})-([0-7])-([pm])(\d{1,3})-([a-z0-9]{1,12}))-([a-z0-9])(?![a-z0-9])/i.exec(texte || '');
  if (!m || controle(m[1].toLowerCase()) !== m[8].toLowerCase()) return null;
  return { niveau: +m[2], graine: m[3].toLowerCase(), score: +m[4], delta: m[5].toLowerCase() === 'm' ? -m[6] : +m[6],
    pseudo: m[7], code: m[0].toLowerCase() };
}

/* ---------- Analyse d'une erreur ---------- */

function expliquerErreur(q, titre) {
  const c = q.distractors.find(d => d.title === titre);
  if (!c) return '';
  const n = ecartAnnees(c.year, q.year);
  const date = c.displayDate.startsWith('vers ') ? `d'environ ${c.displayDate.slice(5)}`
    : c.displayDate.startsWith('il y a') ? `d'${c.displayDate}` : `de ${c.displayDate}`;
  const constat = `« ${c.title} » date ${date}, soit ${texteEcart(c.year, q.year)} l'événement de départ.`;
  let piege;
  if (c.continent === q.match.continent) piege = `Le piège : même aire géographique que la bonne réponse (${c.continent}), mais pas le même moment.`;
  else if (n <= 12 && q.year > 1400) piege = 'Le piège : à une dizaine d\'années près, les deux événements appartiennent à la même génération.';
  else if (c.year < q.year) piege = 'Le piège : l\'époque est la bonne, mais cet événement est déjà passé.';
  else piege = 'Le piège : l\'époque est la bonne, mais cet événement n\'a pas encore eu lieu.';
  return `${constat} ${piege}`;
}
