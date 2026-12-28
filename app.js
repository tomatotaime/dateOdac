'use strict';
/* Écrans et déroulement du jeu. Les règles sont dans moteur.js, le stockage dans depot.js. */

const $ = id => document.getElementById(id);
const LOT = 40;
const VERT = '#4ade80', ROUGE = '#fca5a5', OR = '#fbbf24';
const DANS = { Europe: 'en Europe', 'Proche-Orient': 'au Proche-Orient', Asie: 'en Asie', Afrique: 'en Afrique', 'Amériques': 'dans les Amériques', 'Océanie': 'en Océanie' };

let compte = null;      // profil connecté
let partie = null;      // partie en cours
let defiRecu = null;    // défi arrivé par lien avant la connexion

// Crée un élément ; le texte est toujours inséré comme texte, jamais comme HTML
function el(balise, classe, ...enfants) {
  const n = document.createElement(balise);
  if (classe) n.className = classe;
  n.append(...enfants.filter(e => e != null));
  return n;
}
const teinter = (n, couleur) => { n.style.color = couleur; return n; };
const signe = d => (d < 0 ? `−${-d}` : `+${d}`);
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;
const sauver = () => depot.enregistrer(compte);

/* ---------- Défilement ---------- */

// Animation annulable : un changement d'écran l'interrompt toujours, tout comme le joueur
const defilement = (() => {
  let jeton = 0;
  const annuler = () => { jeton++; };
  for (const e of ['wheel', 'touchstart']) window.addEventListener(e, annuler, { passive: true });
  return {
    haut() { annuler(); window.scrollTo(0, 0); },
    vers(cible) {
      const moi = ++jeton;
      const depart = window.scrollY;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const arrivee = Math.min(max, depart + cible.getBoundingClientRect().top - 12);
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) { window.scrollTo(0, arrivee); return; }
      let debut = null;
      requestAnimationFrame(function pas(t) {
        if (moi !== jeton) return;
        debut ??= t;
        const k = Math.min(1, (t - debut) / 450);
        window.scrollTo(0, depart + (arrivee - depart) * (1 - (1 - k) ** 3));
        if (k < 1) requestAnimationFrame(pas);
      });
    },
  };
})();

/* ---------- Navigation ---------- */

const VUES = ['connexion', 'menu', 'jeu', 'fin', 'classement', 'profil', 'atlas', 'revision', 'duel'];
function afficherVue(nom, focus) {
  for (const v of VUES) $(`vue-${v}`).hidden = v !== nom;
  defilement.haut();
  globe.actif(nom === 'connexion');
  if (focus) $(focus).focus({ preventScroll: true });
}

/* ---------- Connexion et menu ---------- */

function verifierPseudo(p) {
  if (!/^[\p{L}\p{N}._-]{3,16}$/u.test(p.trim())) throw new Error('Utilisez 3 à 16 lettres, chiffres, points ou tirets, sans espace.');
}

async function connecter(e) {
  e.preventDefault();
  const champ = $('champ-pseudo'), erreur = $('erreur-pseudo');
  try {
    verifierPseudo(champ.value);
    ({ compte } = await depot.connecter(champ.value));
    erreur.hidden = true;
    champ.value = '';
    champ.blur();
    entrer();
  } catch (err) {
    erreur.textContent = err.message;
    erreur.hidden = false;
  }
}

function entrer() {
  if (defiRecu) ouvrirDuel(defiRecu);
  else ouvrirMenu();
  defiRecu = null;
}

async function ouvrirMenu() {
  partie = null;
  const rang = rangDe(compte.elo);
  $('menu-badge').replaceChildren(badge(rang));
  $('menu-pseudo').textContent = compte.pseudo;
  $('menu-rang').textContent = `${rang.nom}, série de ${compte.serie}`;
  $('menu-elo').textContent = compte.elo;

  const q = compte.quotidien, duJour = q.parties[cleJour()];
  const streak = streakActuelle();
  $('menu-quotidien').textContent = duJour?.termine ? `Terminé : ${duJour.resultats.filter(r => r.ok).length}/7, à demain !`
    : duJour ? `À reprendre, question ${duJour.resultats.length + 1} sur 7`
      : streak ? `Prolongez votre série de ${pluriel(streak, 'jour')}` : '7 questions, les mêmes pour tous';
  $('menu-survie').textContent = compte.survie ? `Record : ${compte.survie}` : '3 vies, sans pitié';
  const n = Object.keys(compte.revisions).length;
  $('menu-revision').textContent = n ? `${n} à réviser` : 'Aucune erreur à revoir';
  $('menu-atlas').textContent = compte.atlas.length ? `${pluriel(compte.atlas.length, 'carte')} dans votre collection` : `${QUESTIONS.length} événements à explorer, des cartes à débloquer`;
  const cartes = new Set(compte.atlas);
  creerCarte($('menu-carte'), QUESTIONS.filter(q => cartes.has(q.id)).map(q => ({ coords: q.coords, titre: q.title, couleur: '#b3261e' })),
    { fixe: true, etiquette: 'Vos cartes débloquées sur le monde' });
  $('alerte-stockage').hidden = depot.persistant;
  afficherVue('menu', 'menu-titre');
  const liste = await depot.classement(null);
  const place = liste.findIndex(j => !j.fictif && j.pseudo === compte.pseudo) + 1;
  $('menu-classement').textContent = `Vous êtes ${place}${place === 1 ? 'er' : 'e'} sur ${liste.length}`;
}

function streakActuelle() {
  const { dernier, streak } = compte.quotidien;
  return dernier === cleJour() || dernier === cleVeille() ? streak : 0;
}

/* ---------- Lancement des parties ---------- */

function creerPartie(mode, plus = {}) {
  partie = {
    mode, total: null, resultats: [], erreurs: [], cartes: [], courbe: [compte.elo], eloDepart: compte.elo,
    vus: new Set(), epoquesVues: {}, recents: new Set(compte.recents), jokers: { moitie: true, zoom: true, date: true },
    vies: null, elo: true, serie: null, ...plus,
  };
  afficherVue('jeu');
  poserQuestion();
}

const lancerClasse = () => creerPartie('classe', { total: 10 });
const lancerSurvie = () => creerPartie('survie', { vies: 3, elo: false });

function lancerQuotidien() {
  const jour = cleJour();
  let etat = compte.quotidien.parties[jour];
  if (etat?.termine) { afficherFinQuotidien(etat); return; }
  // Seul le défi du jour est conservé en détail
  etat ??= { resultats: [], jokers: { moitie: true, zoom: true, date: true }, delta: 0 };
  compte.quotidien.parties = { [jour]: etat };
  sauver();
  creerPartie('quotidien', { jour, total: 7, serie: serieDuJour(jour), resultats: etat.resultats, jokers: etat.jokers, etat,
    eloDepart: compte.elo - etat.delta });
}

function lancerDuel(defi) {
  const d = defi || { niveau: niveauPourElo(compte.elo, () => 0.5), graine: graineDuel() };
  const dejaJoue = Boolean(compte.duels[d.niveau + d.graine]);
  creerPartie('duel', { defi, duel: d, total: 7, serie: serieDuel(d), elo: !dejaJoue });
}

function lancerRevision() {
  const ids = new Set(Object.keys(compte.revisions));
  const vus = new Set(), epoquesVues = {}, serie = [];
  let reste = melanger(QUESTIONS.filter(q => ids.has(q.id)));
  while (serie.length < 10 && reste.length) {
    const q = tirerQuestion({ niveau: 3, vus, epoquesVues, parmi: reste });
    if (!q) break;
    serie.push({ q, options: melangerOptions(q) });
    reste = reste.filter(r => r !== q);
  }
  if (serie.length) creerPartie('revision', { total: serie.length, serie, elo: false });
}

/* ---------- Question ---------- */

const palier = () => borner(1 + Math.floor(partie.resultats.filter(r => r.ok).length / 4));

function poserQuestion() {
  const p = partie, i = p.resultats.length;
  if (p.serie) ({ q: p.q, options: p.options } = p.serie[i]);
  else {
    p.q = tirerQuestion({ niveau: p.mode === 'survie' ? palier() : niveauPourElo(compte.elo), vus: p.vus, epoquesVues: p.epoquesVues, recents: p.recents });
    if (!p.q) { finir(); return; }
    p.options = melangerOptions(p.q);
  }
  p.repondu = false;
  p.mise = false;
  const { q } = p;
  $('jeu-position').textContent = p.total ? `Question ${i + 1} sur ${p.total}` : `Palier ${palier()}, série de ${i - (3 - p.vies)}`;
  majCompteur();
  avancerBarre(i);
  $('ancre-lieu').textContent = `${q.region}, ${q.era}`;
  $('ancre-niveau').textContent = `Niveau ${q.difficulty}${q.rarity === 'commune' ? '' : `, ${q.rarity}`}`;
  $('ancre-titre').textContent = q.title;
  $('ancre-date').textContent = 'Date révélée après votre réponse';
  $('ancre-description').textContent = q.description;
  $('retour').hidden = true;
  $('outils').hidden = false;
  $('aide').replaceChildren();
  for (const j of ['moitie', 'zoom', 'date']) $(`joker-${j}`).disabled = !p.jokers[j];
  $('btn-mise').hidden = !p.elo;
  majMise();
  $('choix').replaceChildren(...p.options.map(o => {
    const b = el('button', 'choix carte min-h-14 px-4 py-3 text-left', el('span', 'block text-lg leading-snug font-medium', o.title));
    b.type = 'button';
    return b;
  }));
  defilement.haut();
  $('ancre-titre').focus({ preventScroll: true });
}

function majCompteur() {
  const c = $('jeu-compteur');
  if (partie.vies !== null) {
    c.textContent = '♥'.repeat(partie.vies) + '♡'.repeat(3 - partie.vies);
    c.setAttribute('aria-label', pluriel(partie.vies, 'vie'));
    c.setAttribute('role', 'img');
  } else {
    c.removeAttribute('aria-label');
    c.removeAttribute('role');
    c.textContent = partie.elo ? `${compte.elo} Elo` : `Score ${partie.resultats.filter(r => r.ok).length}`;
  }
}

function avancerBarre(faites) {
  $('barre').hidden = !partie.total;
  if (!partie.total) return;
  $('barre').setAttribute('aria-valuemax', partie.total);
  $('barre').setAttribute('aria-valuenow', faites);
  $('barre-remplie').style.width = `${(faites / partie.total) * 100}%`;
}

function majMise() {
  const { gain, perte } = enjeu(compte.elo, partie.q.difficulty, partie.mise);
  const m = enjeu(compte.elo, partie.q.difficulty, true);
  $('btn-mise').setAttribute('aria-pressed', partie.mise);
  $('mise-enjeu').textContent = partie.mise ? `Mise active : ${signe(gain)} ou ${signe(-perte)}`
    : `Enjeu actuel ${signe(gain)} ou ${signe(-perte)}. Avec la mise : ${signe(m.gain)} ou ${signe(-m.perte)}`;
}

function utiliserJoker(nom) {
  const p = partie;
  if (!p || p.repondu || !p.jokers[nom]) return;
  p.jokers[nom] = false;
  $(`joker-${nom}`).disabled = true;
  const boutons = [...$('choix').children];
  if (nom === 'moitie') {
    for (const o of melanger(p.options.filter(x => !x.juste)).slice(0, 2)) {
      const b = boutons[p.options.indexOf(o)];
      b.disabled = true;
      b.classList.add('elimine');
    }
  } else if (nom === 'zoom') {
    const c = p.q.match.continent, boite = el('div', 'fixe mt-2');
    creerCarte(boite, [], { cadre: c, fixe: true, etiquette: `Carte : ${c}` });
    $('aide').append(el('p', 'mt-2 font-bold text-ambre', `La bonne réponse se trouve ${DANS[c]}.`), boite);
  } else {
    $('aide').append(el('p', 'mt-2 font-bold text-ambre', `Les deux événements ont lieu ${fourchette(p.q)}.`));
  }
  sauver();
}

/* ---------- Réponse ---------- */

function repondre(i) {
  const p = partie;
  const bouton = $('choix').children[i];
  if (!p || p.repondu || !bouton || bouton.disabled) return;
  p.repondu = true;
  const { q } = p, choix = p.options[i], ok = Boolean(choix.juste);
  const eloAvant = compte.elo;
  let delta = 0;
  if (p.elo) {
    const { gain, perte } = enjeu(compte.elo, q.difficulty, p.mise);
    compte.elo = Math.max(100, compte.elo + (ok ? gain : -perte));
    delta = compte.elo - eloAvant;
    compte.historique = [...compte.historique, compte.elo].slice(-150);
    p.courbe.push(compte.elo);
  }
  p.resultats.push({ ok, mise: p.mise, delta });
  if (!ok) p.erreurs.push(q);
  if (p.vies !== null && !ok) p.vies--;
  if (p.etat) p.etat.delta += delta;
  const nouvelleCarte = enregistrerReponse(q, choix, ok, delta);
  if (nouvelleCarte) p.cartes.push(q);
  if (estFinie()) cloturer();
  sauver();

  [...$('choix').children].forEach((b, k) => {
    b.disabled = true;
    const o = p.options[k];
    b.classList.remove('elimine');
    b.classList.add(o.juste ? 'juste' : k === i ? 'faux' : 'neutre');
    b.append(el('span', 'block text-brume', o.region));
    if (o.juste || k === i) b.append(el('span', 'mt-1 block font-bold', o.juste ? '✓ Bonne réponse' : '✗ Votre choix'));
  });
  $('ancre-date').textContent = q.displayDate;
  majCompteur();
  avancerBarre(p.resultats.length);
  afficherRetour(choix, ok, delta, eloAvant, nouvelleCarte);
}

// Met à jour le profil et indique si une nouvelle carte rejoint l'atlas
function enregistrerReponse(q, choix, ok, delta) {
  const revision = partie.mode === 'revision';
  const s = (compte.stats[q.era] ??= { ok: 0, total: 0 });
  s.total++;
  if (ok) s.ok++;
  compte.recents = [...compte.recents.filter(id => id !== q.id), q.id].slice(-600);
  if (revision) {
    if (ok) delete compte.revisions[q.id];
    else Object.assign(compte.revisions[q.id], { choix: choix.title, fois: compte.revisions[q.id].fois + 1 });
  } else {
    compte.serie = ok ? compte.serie + 1 : 0;
    compte.meilleureSerie = Math.max(compte.meilleureSerie, compte.serie);
    if (ok) {
      if (compte.semaine.cle !== cleSemaine()) compte.semaine = { cle: cleSemaine(), points: {} };
      compte.semaine.points[q.era] = (compte.semaine.points[q.era] || 0) + q.difficulty;
    } else if (delta < 0) {
      compte.revisions[q.id] = { choix: choix.title, perte: delta, mise: partie.mise, fois: (compte.revisions[q.id]?.fois || 0) + 1 };
    }
  }
  if (!ok || q.rarity === 'commune' || compte.atlas.includes(q.id)) return false;
  compte.atlas.push(q.id);
  return true;
}

function afficherRetour(choix, ok, delta, eloAvant, nouvelleCarte) {
  const { q, options, mode, elo } = partie;
  teinter($('retour-verdict'), ok ? VERT : ROUGE).textContent = ok ? 'Exact !' : 'Pas au même moment…';
  const d = $('retour-delta');
  d.textContent = elo ? `${signe(delta)} Elo` : '';
  teinter(d, ok ? VERT : ROUGE);
  d.classList.remove('delta');
  void d.offsetWidth; // relance l'animation
  d.classList.add('delta');
  const notes = [];
  if (elo && rangDe(compte.elo) !== rangDe(eloAvant)) notes.push(compte.elo > eloAvant ? `Vous passez au rang ${rangDe(compte.elo).nom} !` : `Vous redescendez au rang ${rangDe(compte.elo).nom}.`);
  if (nouvelleCarte) notes.push(`Carte ${q.rarity} ajoutée à votre atlas.`);
  if (mode === 'revision' && ok) notes.push('Piège déjoué : cette question quitte votre liste.');
  if (!ok) notes.push(expliquerErreur(q, choix.title));
  $('retour-note').textContent = notes.join(' ');

  const point = (e, titre, couleur) => ({ coords: e.coords, titre: `${titre} : ${e.title}`, detail: `${e.region}, ${e.displayDate}`, couleur });
  $('retour').hidden = false;
  $('outils').hidden = true;
  creerCarte($('retour-carte'), [point(q, 'Départ', OR), point(q.match, 'Bonne réponse', VERT), ...(ok ? [] : [point(choix, 'Votre choix', '#f87171')])],
    { arc: true, etiquette: 'Carte reliant les deux événements simultanés' });

  const fiche = (etiquette, e, couleur) => el('div', 'carte px-4 py-3',
    teinter(el('p', 'font-bold', etiquette), couleur),
    el('p', 'font-titre text-lg leading-snug', `${e.title} (${e.displayDate})`),
    el('p', 'text-brume', e.fact));
  $('retour-faits').replaceChildren(fiche(`Au même moment, ${q.match.region}`, q.match, VERT),
    ...(ok ? [] : [fiche(`Votre choix, ${choix.region}`, choix, ROUGE)]));

  // Toutes les propositions sur la même échelle de temps
  const tous = [{ ...q, ancre: true }, ...options].sort((a, b) => a.year - b.year || (a.ancre ? -1 : 1));
  const min = tous[0].year, etendue = Math.max(1, tous.at(-1).year - min);
  const position = annee => `${3 + ((annee - min) / etendue) * 94}%`;
  $('retour-frise').replaceChildren(...tous.map(e => {
    const estChoix = e === choix;
    const couleur = e.ancre ? OR : e.juste ? VERT : estChoix ? '#f87171' : '#b9bccb';
    const statut = e.ancre ? 'Événement de départ'
      : e.juste ? (estChoix ? 'Bonne réponse, votre choix' : 'Bonne réponse') : estChoix ? 'Votre choix' : null;
    const trait = el('i'), marque = el('b'), rail = el('div', 'rail my-1', trait, marque);
    trait.style.left = position(q.year);
    marque.style.left = position(e.year);
    marque.style.background = couleur;
    rail.setAttribute('aria-hidden', 'true');
    return el('li', 'py-3',
      el('p', 'flex flex-wrap items-baseline justify-between gap-x-4',
        teinter(el('span', 'font-bold', e.displayDate), couleur), el('span', '', e.ancre ? 'repère' : texteEcart(e.year, q.year))),
      rail,
      el('p', 'leading-snug', e.title, el('span', 'text-brume', `, ${e.region}`)),
      statut && teinter(el('p', 'text-base font-bold', statut), couleur));
  }));

  $('btn-suivante').textContent = estFinie() ? 'Voir mon résultat' : 'Question suivante';
  $('btn-suivante').focus({ preventScroll: true });
  defilement.vers($('retour'));
}

const estFinie = () => partie.vies === 0 || partie.resultats.length === partie.total;

function questionSuivante() {
  if (!partie?.repondu) return;
  if (estFinie()) finir();
  else poserQuestion();
}

/* ---------- Fin de partie ---------- */

// Enregistre ce qui dépend de la partie entière, dès la dernière réponse
function cloturer() {
  const p = partie, bons = p.resultats.filter(r => r.ok).length;
  if (p.mode === 'survie') {
    p.record = bons > compte.survie;
    compte.survie = Math.max(compte.survie, bons);
  }
  if (p.mode === 'quotidien') {
    const q = compte.quotidien;
    q.streak = q.dernier === cleVeille() || q.dernier === p.jour ? q.streak + 1 : 1;
    if (q.dernier !== p.jour) q.dernier = p.jour;
    q.record = Math.max(q.record, q.streak);
    p.etat.termine = true;
  }
  if (p.mode === 'duel') {
    p.delta = compte.elo - p.eloDepart;
    const cle = p.duel.niveau + p.duel.graine;
    compte.duels[cle] ??= { score: bons, delta: p.delta, date: cleJour(),
      adversaire: p.defi && { pseudo: p.defi.pseudo, score: p.defi.score, delta: p.defi.delta } };
  }
}

function appreciation(pct) {
  if (pct === 100) return 'Sans faute : vous avez l\'horloge du monde en tête.';
  if (pct >= 80) return 'Excellent ! Les civilisations n\'ont presque plus de secret pour vous.';
  if (pct >= 60) return 'Beau voyage : vous reliez déjà bien les continents entre eux.';
  if (pct >= 40) return 'De bons repères. Le Piège mémoriel vous aidera à consolider le reste.';
  return 'Ces simultanéités surprennent tout le monde. Révisez vos erreurs, puis retentez votre chance.';
}

function courbe(elos, titre) {
  const L = 320, H = 110, min = Math.min(...elos), max = Math.max(...elos), e = Math.max(10, max - min);
  const x = i => 8 + (i / Math.max(1, elos.length - 1)) * (L - 16), y = v => 14 + (1 - (v - min) / e) * (H - 28);
  const pts = elos.map((v, i) => `${x(i)},${y(v)}`);
  const s = svg('svg', { viewBox: `0 0 ${L} ${H}`, class: 'w-full', role: 'img', 'aria-label': `${titre} : de ${elos[0]} à ${elos.at(-1)} Elo, minimum ${min}, maximum ${max}` },
    svg('line', { x1: 8, x2: L - 8, y1: y(elos[0]), y2: y(elos[0]), stroke: '#b9bccb', 'stroke-opacity': 0.4, 'stroke-dasharray': '3 4' }),
    svg('polyline', { points: pts.join(' '), fill: 'none', stroke: OR, 'stroke-width': 2.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }),
    svg('circle', { cx: x(elos.length - 1), cy: y(elos.at(-1)), r: 4.5, fill: OR, stroke: '#0b1120', 'stroke-width': 1.5 }));
  return el('figure', '', el('figcaption', 'flex justify-between gap-4', el('span', 'font-bold', titre), el('span', 'text-brume', `${elos[0]} → ${elos.at(-1)} Elo`)), s);
}

const grille = r => r.map(x => (x.ok ? (x.mise ? '🟨' : '🟩') : '🟥')).join('');

// Lien direct vers le défi, seulement quand le jeu est hébergé sur votre propre site
function lienDefi(code) {
  const propre = /^https?:$/.test(location.protocol) && !/claude/.test(location.host);
  return propre ? `\n${location.href.split('#')[0]}#${code}` : '';
}

function finir() {
  const p = partie, bons = p.resultats.filter(r => r.ok).length, total = p.resultats.length;
  const delta = compte.elo - p.eloDepart;
  const pct = total ? Math.round((bons / total) * 100) : 0;
  const base = { titre: 'Fin de la partie', score: `${bons} / ${total}`, detail: `${pct} % de réussite${p.elo ? `, ${signe(delta)} Elo` : ''}`,
    message: appreciation(pct), partage: null, rejouer: 'Rejouer', courbe: p.elo ? p.courbe : null, cartes: p.cartes, erreurs: p.erreurs };
  if (p.mode === 'classe') {
    const suivant = rangSuivant(compte.elo);
    base.titre = `Rang ${rangDe(compte.elo).nom}`;
    if (suivant) base.message += ` Prochain rang, ${suivant.nom}, dans ${suivant.min - compte.elo} points.`;
  }
  if (p.mode === 'survie') {
    base.titre = p.record ? 'Nouveau record !' : 'Fin de la survie';
    base.score = String(bons);
    base.detail = `${pluriel(bons, 'bonne')} ${bons > 1 ? 'réponses' : 'réponse'}, record : ${compte.survie}`;
    base.message = `Vous avez atteint le palier ${palier()} sur 5.`;
  }
  if (p.mode === 'quotidien') { afficherFinQuotidien(p.etat, base); return; }
  if (p.mode === 'revision') {
    const reste = Object.keys(compte.revisions).length;
    base.titre = 'Révision terminée';
    base.message = reste ? `Encore ${pluriel(reste, 'question')} à maîtriser.` : 'Votre liste est vide : tous les pièges sont déjoués.';
    base.rejouer = reste ? 'Continuer à réviser' : null;
  }
  if (p.mode === 'duel') {
    const code = creerCode({ ...p.duel, score: bons, delta: p.elo ? delta : 0, pseudo: compte.pseudo });
    base.rejouer = 'Nouveau duel';
    base.titre = 'Votre série est prête';
    base.message = 'Envoyez ce message à un ami : il jouera exactement les mêmes questions.';
    if (p.defi) {
      const d = p.defi, ecart = bons - d.score || (p.elo ? delta - d.delta : 0);
      base.titre = ecart > 0 ? `Vous battez ${d.pseudo} !` : ecart < 0 ? `${d.pseudo} l'emporte` : `Égalité avec ${d.pseudo}`;
      base.message = `${d.pseudo} : ${d.score} / 7, ${signe(d.delta)} Elo. ${p.elo ? '' : 'Vous aviez déjà joué cette série, votre Elo ne bouge pas. '}Renvoyez-lui votre score :`;
    }
    base.partage = `Au Même Moment dans le Monde : je fais ${bons}/7${p.elo ? ` (${signe(delta)} Elo)` : ''} ${grille(p.resultats)}\nÀ vous de jouer, collez ce code dans Duel :\n${code}${lienDefi(code)}`;
  }
  afficherFin(base);
}

function afficherFinQuotidien(etat, base = {}) {
  const bons = etat.resultats.filter(r => r.ok).length, streak = streakActuelle();
  const [a, m, j] = cleJour().split('-');
  afficherFin({ cartes: [], erreurs: [], courbe: null, ...base,
    titre: 'Défi du jour terminé', score: `${bons} / 7`, detail: `${signe(etat.delta)} Elo, série de ${pluriel(streak, 'jour')}`,
    message: 'Un nouveau défi vous attend demain.', rejouer: null,
    partage: `Au Même Moment dans le Monde, défi du ${j}/${m}/${a}\n${grille(etat.resultats)} ${bons}/7\n${signe(etat.delta)} Elo, série de ${pluriel(streak, 'jour')}` });
}

function afficherFin(f) {
  $('fin-titre').textContent = f.titre;
  $('fin-score').textContent = f.score;
  $('fin-detail').textContent = f.detail;
  $('fin-message').textContent = f.message;
  $('fin-courbe').hidden = !f.courbe;
  if (f.courbe) $('fin-courbe').replaceChildren(courbe(f.courbe, 'Votre Elo'));
  $('fin-partage').hidden = !f.partage;
  $('partage-texte').textContent = f.partage || '';
  $('btn-partager').textContent = 'Copier pour partager';
  $('btn-rejouer').hidden = !f.rejouer;
  $('btn-rejouer').textContent = f.rejouer || '';
  $('fin-cartes').hidden = !f.cartes.length;
  $('fin-cartes-liste').replaceChildren(...f.cartes.map(carteAtlas));
  $('fin-revoir').hidden = !f.erreurs.length;
  $('fin-liste').replaceChildren(...f.erreurs.map(q => el('li', 'py-3',
    el('p', 'font-bold text-ambre', q.displayDate), el('p', '', `${q.title}, ${q.region}`),
    el('p', 'text-brume', `Au même moment : ${q.match.title}, ${q.match.region}`))));
  afficherVue('fin', 'fin-titre');
}

async function copierPartage() {
  try {
    await navigator.clipboard.writeText($('partage-texte').textContent);
    $('btn-partager').textContent = 'Copié !';
  } catch {
    getSelection().selectAllChildren($('partage-texte'));
    $('btn-partager').textContent = 'Texte sélectionné : copiez-le';
  }
}

function rejouer() {
  ({ classe: lancerClasse, survie: lancerSurvie, revision: lancerRevision, duel: () => lancerDuel() })[partie.mode]?.();
}

/* ---------- Classement ---------- */

const TITRES_EPOQUE = { 'Préhistoire': 'Pionniers de la Préhistoire', 'Antiquité': 'Spécialistes Antiquité', 'Moyen Âge': 'Maîtres du Moyen Âge',
  'Époque moderne': 'Navigateurs de l\'Époque moderne', 'XIXe siècle': 'Barons du XIXe siècle', 'XXe siècle': 'Rois du XXe siècle', 'XXIe siècle': 'Éclaireurs du XXIe siècle' };

function creerFiltres(conteneur, noms, action) {
  conteneur.replaceChildren(...noms.map(nom => {
    const b = el('button', 'filtre', nom);
    b.type = 'button';
    b.addEventListener('click', () => action(nom));
    return b;
  }));
}
const presser = (conteneur, nom) => { for (const b of conteneur.children) b.setAttribute('aria-pressed', b.textContent === nom); };

async function filtrerClassement(nom) {
  const epoque = nom === 'Général' ? null : nom;
  presser($('classement-filtres'), nom);
  const liste = await depot.classement(epoque);
  $('classement-titre').textContent = epoque ? TITRES_EPOQUE[epoque] : 'Classement général';
  $('classement-sous-titre').textContent = epoque ? 'Points gagnés depuis lundi : une bonne réponse rapporte son niveau, de 1 à 5.' : 'Selon la cote Elo de chaque joueur.';
  const unite = epoque ? 'pts' : 'Elo';
  const moi = j => !j.fictif && j.pseudo === compte.pseudo;
  const nomDe = j => (moi(j) ? `${j.pseudo} (vous)` : j.pseudo);
  const METAUX = ['#fbbf24', '#c9d1dc', '#cd8b52'], HAUTEURS = ['8.5rem', '6.5rem', '5rem'], ORDRE = ['order-2', 'order-1', 'order-3'];
  $('podium').replaceChildren(...liste.slice(0, 3).map((j, i) => {
    const marche = el('div', 'mt-2 grid content-start justify-items-center rounded-t-md pt-2 text-nuit',
      el('span', 'font-titre text-4xl leading-none', String(i + 1)), el('span', 'font-bold', `${j.valeur} ${unite}`));
    marche.style.height = HAUTEURS[i];
    marche.style.background = METAUX[i];
    const b = badge(rangDe(j.elo), i ? 40 : 56);
    b.classList.add('mx-auto');
    return el('li', `${ORDRE[i]} min-w-0 text-center`, b,
      el('p', `mt-1 leading-tight font-bold [overflow-wrap:anywhere] ${moi(j) ? 'text-ambre' : ''}`, nomDe(j)),
      j.fictif ? el('p', 'text-base leading-tight text-brume', 'fictif') : null, marche);
  }));
  $('classement-liste').replaceChildren(...liste.slice(3).map((j, i) => {
    const li = el('li', `flex items-center gap-3 px-2 py-2 ${moi(j) ? 'rounded bg-or/20 font-bold text-ambre' : ''}`,
      el('span', 'w-7 text-right font-titre text-lg', String(i + 4)), badge(rangDe(j.elo), 30),
      el('span', 'min-w-0 flex-1 truncate', nomDe(j), j.fictif ? el('span', 'text-base text-brume', ' fictif') : ''),
      el('span', 'whitespace-nowrap', `${j.valeur} ${unite}`));
    li.value = i + 4;
    return li;
  }));
}

/* ---------- Profil ---------- */

function ouvrirProfil() {
  const rang = rangDe(compte.elo), suivant = rangSuivant(compte.elo);
  $('profil-badge').replaceChildren(badge(rang, 72));
  $('profil-pseudo').textContent = compte.pseudo;
  teinter($('profil-rang'), rang.couleur).textContent = `${rang.nom}, ${compte.elo} Elo`;
  $('profil-jauge').style.width = suivant ? `${Math.max(3, ((compte.elo - rang.min) / (suivant.min - rang.min)) * 100)}%` : '100%';
  $('profil-suivant').textContent = suivant ? `Encore ${suivant.min - compte.elo} points avant le rang ${suivant.nom}` : 'Vous êtes au sommet.';
  const chiffres = [['Série en cours', compte.serie], ['Meilleure série', compte.meilleureSerie], ['Défis d\'affilée', streakActuelle()], ['Record de survie', compte.survie]];
  $('profil-chiffres').replaceChildren(...chiffres.map(([nom, v]) => el('div', 'carte flex flex-col-reverse justify-end px-4 py-3', el('dt', 'text-brume', nom), el('dd', 'font-titre text-3xl text-ambre', String(v)))));
  $('profil-courbe').replaceChildren(...(compte.historique.length > 1 ? [courbe(compte.historique, 'Évolution de votre Elo')] : []));
  $('profil-stats').replaceChildren(...EPOQUES.map(e => {
    const s = compte.stats[e], pct = s ? Math.round((s.ok / s.total) * 100) : 0;
    const jauge = el('div', 'h-full bg-or');
    jauge.style.width = `${pct}%`;
    return el('li', '', el('p', 'flex justify-between gap-4', el('span', '', e), el('span', 'text-brume', s ? `${pct} % (${s.ok} sur ${s.total})` : 'Pas encore jouée')),
      el('div', 'mt-1 h-2 overflow-hidden rounded bg-parchemin', jauge));
  }));
  $('champ-renommer').value = compte.pseudo;
  $('message-renommer').textContent = '';
  afficherVue('profil', 'profil-pseudo');
}

async function renommer(e) {
  e.preventDefault();
  const m = $('message-renommer');
  try {
    verifierPseudo($('champ-renommer').value);
    await depot.renommer(compte, $('champ-renommer').value);
    $('profil-pseudo').textContent = compte.pseudo;
    teinter(m, VERT).textContent = 'Pseudonyme modifié.';
  } catch (err) { teinter(m, ROUGE).textContent = err.message; }
}

async function deconnecter() {
  await depot.deconnecter();
  compte = partie = null;
  afficherVue('connexion');
}

/* ---------- Frise et collection ---------- */

const atlas = { onglet: 'frise', epoque: 'Toutes', liste: [], visibles: 0 };

function ouvrirAtlas() { afficherVue('atlas', 'atlas-titre'); majAtlas(); }

function majAtlas() {
  const frise = atlas.onglet === 'frise';
  $('onglet-frise').setAttribute('aria-pressed', frise);
  $('onglet-collection').setAttribute('aria-pressed', !frise);
  presser($('atlas-filtres'), atlas.epoque);
  const base = QUESTIONS.filter(q => atlas.epoque === 'Toutes' || q.era === atlas.epoque);
  const possede = new Set(compte.atlas);
  const rares = base.filter(q => q.rarity !== 'commune');
  atlas.liste = (frise ? base : rares.filter(q => possede.has(q.id))).sort((a, b) => a.year - b.year);
  atlas.visibles = 0;
  $('atlas-compte').textContent = frise ? `${atlas.liste.length} événements`
    : atlas.liste.length ? `${atlas.liste.length} sur ${rares.length} cartes débloquées`
      : `Aucune carte pour l'instant, sur ${rares.length} à trouver. Répondez juste à une question rare ou légendaire (niveaux 3 à 5) pour en gagner.`;
  $('frise-liste').hidden = !frise;
  $('collection-liste').hidden = frise;
  $('collection-carte').hidden = frise || !atlas.liste.length;
  if (!frise && atlas.liste.length) {
    creerCarte($('collection-carte'), atlas.liste.map(q => ({ coords: q.coords, titre: q.title, detail: q.displayDate, couleur: q.rarity === 'légendaire' ? '#c084fc' : OR })), { etiquette: 'Vos cartes sur le monde' });
  }
  $('frise-liste').replaceChildren();
  $('collection-liste').replaceChildren();
  ajouterLot();
}

function carteAtlas(q) {
  const leg = q.rarity === 'légendaire';
  const c = el('article', 'carte p-2', illustration(q),
    teinter(el('p', 'mt-2 px-1 font-bold', `${q.displayDate}, ${q.rarity}`), leg ? '#d8b4fe' : OR),
    el('h4', 'px-1 font-titre text-lg leading-snug', q.title), el('p', 'px-1 text-brume', q.region));
  if (leg) c.style.borderColor = '#c084fc';
  return c;
}

const ligneFrise = q => el('li', 'pl-4', el('details', 'border-b border-or/15 py-3',
  el('summary', '', el('span', 'block font-bold text-ambre', q.displayDate), el('span', 'block text-lg leading-snug', q.title), el('span', 'block text-brume', q.region)),
  el('p', 'mt-2', q.description),
  el('div', 'carte mt-3 px-4 py-3', el('p', 'font-bold text-ambre', `Au même moment, ${q.match.region} (${q.match.displayDate})`),
    el('p', 'font-titre text-lg leading-snug', q.match.title), el('p', 'text-brume', q.match.fact))));

function ajouterLot() {
  const lot = atlas.liste.slice(atlas.visibles, atlas.visibles + (atlas.onglet === 'frise' ? LOT : 18));
  if (atlas.onglet === 'frise') $('frise-liste').append(...lot.map(ligneFrise));
  else $('collection-liste').append(...lot.map(carteAtlas));
  atlas.visibles += lot.length;
  $('btn-plus').hidden = atlas.visibles >= atlas.liste.length;
}

/* ---------- Piège mémoriel ---------- */

function ouvrirRevision() {
  const parId = new Map(QUESTIONS.map(q => [q.id, q]));
  const items = Object.entries(compte.revisions).filter(([id]) => parId.has(id)).reverse();
  $('revision-intro').textContent = items.length ? 'Ces questions vous ont coûté de l\'Elo. Répondez juste en révision pour les retirer de la liste.'
    : 'Rien à réviser. Les questions qui vous font perdre de l\'Elo apparaîtront ici, avec l\'explication du piège.';
  $('btn-lancer-revision').hidden = !items.length;
  $('revision-liste').replaceChildren(...items.slice(0, 60).map(([id, r]) => {
    const q = parId.get(id);
    return el('li', 'carte px-4 py-3',
      el('p', 'flex justify-between gap-4', el('span', 'font-bold text-ambre', q.displayDate), teinter(el('span', 'whitespace-nowrap', `${signe(r.perte)} Elo${r.mise ? ', misé' : ''}`), ROUGE)),
      el('p', 'font-titre text-lg leading-snug', q.title),
      el('p', 'mt-1 text-brume', expliquerErreur(q, r.choix)),
      r.fois > 1 ? el('p', 'mt-1', `Vous êtes tombé ${r.fois} fois dans ce piège.`) : null);
  }));
  afficherVue('revision', 'revision-titre');
}

/* ---------- Duel ---------- */

function ouvrirDuel(defi) {
  const m = $('duel-message');
  $('champ-code').value = defi?.code || '';
  teinter(m, OR).textContent = defi ? `${defi.pseudo} vous défie : ${defi.score} / 7, ${signe(defi.delta)} Elo.` : '';
  const duels = Object.values(compte.duels).reverse();
  $('duel-historique').hidden = !duels.length;
  $('duel-liste').replaceChildren(...duels.slice(0, 20).map(d => {
    const a = d.adversaire, ecart = a && (d.score - a.score || d.delta - a.delta);
    return el('li', 'flex justify-between gap-4 py-2',
      el('span', '', a ? `Contre ${a.pseudo} (${a.score} / 7)` : 'Défi lancé'),
      teinter(el('span', 'whitespace-nowrap', `${d.score} / 7${a ? (ecart > 0 ? ', gagné' : ecart < 0 ? ', perdu' : ', égalité') : ''}`), !a ? '#f3ead3' : ecart > 0 ? VERT : ecart < 0 ? ROUGE : OR));
  }));
  afficherVue('duel', 'duel-titre');
}

function releverDuel(e) {
  e.preventDefault();
  const defi = lireCode($('champ-code').value);
  if (!defi) {
    teinter($('duel-message'), ROUGE).textContent = 'Ce code n\'est pas valide. Vérifiez qu\'il est complet, de « amm2 » jusqu\'au dernier caractère.';
    return;
  }
  lancerDuel(defi);
}

function lireLien() {
  const defi = lireCode(location.hash);
  if (!defi) return;
  if (compte) ouvrirDuel(defi);
  else defiRecu = defi;
}

/* ---------- Démarrage ---------- */

document.addEventListener('DOMContentLoaded', async () => {
  const clics = {
    'btn-profil': ouvrirProfil, 'btn-classe': lancerClasse, 'btn-quotidien': lancerQuotidien, 'btn-survie': lancerSurvie,
    'btn-duel': () => ouvrirDuel(), 'btn-revision': ouvrirRevision, 'btn-atlas': ouvrirAtlas,
    'btn-classement': () => { afficherVue('classement', 'classement-titre'); filtrerClassement('Général'); },
    'btn-quitter': ouvrirMenu, 'btn-suivante': questionSuivante, 'btn-rejouer': rejouer, 'btn-menu-fin': ouvrirMenu, 'btn-partager': copierPartage,
    'joker-moitie': () => utiliserJoker('moitie'), 'joker-zoom': () => utiliserJoker('zoom'), 'joker-date': () => utiliserJoker('date'),
    'btn-mise': () => { if (!partie.repondu) { partie.mise = !partie.mise; majMise(); } },
    'btn-deconnexion': deconnecter, 'btn-plus': ajouterLot, 'btn-lancer-revision': lancerRevision, 'btn-creer-duel': () => lancerDuel(),
    'onglet-frise': () => { atlas.onglet = 'frise'; majAtlas(); }, 'onglet-collection': () => { atlas.onglet = 'collection'; majAtlas(); },
  };
  for (const [id, action] of Object.entries(clics)) $(id).addEventListener('click', action);
  for (const b of document.querySelectorAll('[data-menu]')) b.addEventListener('click', ouvrirMenu);
  $('form-connexion').addEventListener('submit', connecter);
  $('form-renommer').addEventListener('submit', renommer);
  $('form-duel').addEventListener('submit', releverDuel);
  $('choix').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (b) repondre([...$('choix').children].indexOf(b));
  });
  // Clavier : touches 1 à 4 pour répondre
  document.addEventListener('keydown', e => {
    if (!$('vue-jeu').hidden && /^[1-4]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) repondre(+e.key - 1);
  });
  window.addEventListener('hashchange', lireLien);
  creerFiltres($('classement-filtres'), ['Général', ...EPOQUES], filtrerClassement);
  creerFiltres($('atlas-filtres'), ['Toutes', ...EPOQUES], nom => { atlas.epoque = nom; majAtlas(); });

  installerTerres();
  globe.demarrer();
  afficherVue('connexion');
  if (!QUESTIONS.length) {
    $('alerte-donnees').hidden = false;
    $('btn-connexion').disabled = true;
    return;
  }
  lireLien();
  compte = await depot.session();
  if (compte) entrer();
});
