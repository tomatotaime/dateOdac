'use strict';
/* Stockage des comptes et classement.
   Toutes les méthodes de DepotLocal renvoient des promesses : pour passer en ligne, écrivez
   une classe DepotFirebase ou DepotSupabase avec les mêmes méthodes et changez la dernière ligne. */

// Joueurs inventés, pour que le classement vive en solo. Toujours signalés comme fictifs à l'écran.
const JOUEURS_FICTIFS = [
  ['Hypatie_92', 1968, 'Antiquité'], ['CartoMax', 1812, 'Époque moderne'], ['LadyMeiji', 1694, 'XIXe siècle'],
  ['Zheng.He', 1577, 'Moyen Âge'], ['NoraAtlas', 1486, 'XXe siècle'], ['Tikal378', 1405, 'Moyen Âge'],
  ['PapyChrono', 1328, 'XXe siècle'], ['Sahel_Story', 1266, 'Préhistoire'], ['Ötzi74', 1187, 'Préhistoire'],
  ['ClioDuSud', 1121, 'Antiquité'], ['Vasco_G', 1058, 'Époque moderne'], ['Lina2001', 984, 'XXIe siècle'],
  ['MmeGuizot', 913, 'XIXe siècle'], ['TomTempo', 842, 'XXIe siècle'],
].map(([pseudo, elo, specialite]) => ({ pseudo, elo, specialite, fictif: true }));

const clePseudo = p => p.trim().toLowerCase();

function nouveauCompte(pseudo) {
  return {
    pseudo, elo: ELO_DEPART, serie: 0, meilleureSerie: 0, stats: {}, historique: [ELO_DEPART],
    semaine: { cle: cleSemaine(), points: {} },
    quotidien: { dernier: null, streak: 0, record: 0, parties: {} },
    survie: 0, duels: {}, atlas: [], revisions: {}, recents: [],
  };
}

class DepotLocal {
  #memoire = {};
  persistant = true;

  constructor() {
    try { localStorage.setItem('amm2-test', '1'); localStorage.removeItem('amm2-test'); }
    catch { this.persistant = false; }
  }
  #lire(cle, defaut) {
    try { const t = this.persistant ? localStorage.getItem(cle) : this.#memoire[cle]; return t ? JSON.parse(t) : defaut; }
    catch { return defaut; }
  }
  #ecrire(cle, valeur) {
    const t = JSON.stringify(valeur);
    this.#memoire[cle] = t;
    try { if (this.persistant) localStorage.setItem(cle, t); } catch { this.persistant = false; }
  }
  #comptes() { return this.#lire('amm2-comptes', {}); }

  async session() {
    const cle = this.#lire('amm2-session', null);
    return (cle && this.#comptes()[cle]) || null;
  }

  // Ouvre le profil existant sur cet appareil, ou le crée
  async connecter(pseudo) {
    const cle = clePseudo(pseudo);
    if (JOUEURS_FICTIFS.some(j => clePseudo(j.pseudo) === cle)) throw new Error('Ce pseudo est déjà pris. Choisissez-en un autre.');
    const comptes = this.#comptes();
    const existant = Boolean(comptes[cle]);
    comptes[cle] ??= nouveauCompte(pseudo.trim());
    this.#ecrire('amm2-comptes', comptes);
    this.#ecrire('amm2-session', cle);
    return { compte: comptes[cle], existant };
  }

  async renommer(compte, pseudo) {
    const cle = clePseudo(pseudo), ancienne = clePseudo(compte.pseudo);
    const comptes = this.#comptes();
    if (cle !== ancienne && (comptes[cle] || JOUEURS_FICTIFS.some(j => clePseudo(j.pseudo) === cle))) {
      throw new Error('Ce pseudo est déjà pris. Choisissez-en un autre.');
    }
    delete comptes[ancienne];
    compte.pseudo = pseudo.trim();
    comptes[cle] = compte;
    this.#ecrire('amm2-comptes', comptes);
    this.#ecrire('amm2-session', cle);
  }

  async enregistrer(compte) {
    const comptes = this.#comptes();
    comptes[clePseudo(compte.pseudo)] = compte;
    this.#ecrire('amm2-comptes', comptes);
  }

  async deconnecter() { this.#ecrire('amm2-session', null); }

  // epoque = null : classement Elo ; sinon points de la semaine dans cette époque
  async classement(epoque) {
    const semaine = cleSemaine();
    const reels = Object.values(this.#comptes()).map(c => ({
      pseudo: c.pseudo, elo: c.elo, valeur: epoque ? (c.semaine.cle === semaine && c.semaine.points[epoque]) || 0 : c.elo,
    }));
    const fictifs = JOUEURS_FICTIFS.map(j => {
      const alea = creerAlea(`${semaine}${j.pseudo}${epoque}`);
      const rythme = (6 + (j.elo - 800) / 45) * (j.specialite === epoque ? 2.6 : 0.5 + alea());
      const avancee = (jourSemaine() + new Date().getHours() / 24) / 7;
      return { ...j, valeur: epoque ? Math.round(rythme * avancee) : j.elo + Math.round((alea() - 0.5) * 40) };
    });
    return [...reels, ...fictifs].sort((a, b) => b.valeur - a.valeur || b.elo - a.elo);
  }
}

const depot = new DepotLocal();
