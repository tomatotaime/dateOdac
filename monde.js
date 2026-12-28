'use strict';
/* Cartes : planisphère SVG interactif et globe animé de l'accueil. */

const SVG = 'http://www.w3.org/2000/svg';
function svg(balise, attributs = {}, ...enfants) {
  const n = document.createElementNS(SVG, balise);
  for (const [k, v] of Object.entries(attributs)) n.setAttribute(k, v);
  n.append(...enfants);
  return n;
}

// Tracé des terres, défini une seule fois dans la page puis réutilisé par toutes les cartes
function installerTerres() {
  const d = (window.TERRES || []).map(t => {
    let s = '', avant = t[0], tour = 0;
    for (let i = 0; i < t.length; i += 2) {
      // Une côte qui franchit le 180e méridien se prolonge au lieu de traverser toute la carte
      if (t[i + 1] > -60 && Math.abs(t[i] - avant) > 180) tour += t[i] > avant ? -360 : 360;
      avant = t[i];
      s += `${i ? 'L' : 'M'}${(t[i] + tour + 180).toFixed(1)} ${(90 - t[i + 1]).toFixed(1)}`;
    }
    return `${s}Z`;
  }).join('');
  const boite = svg('svg', { width: 0, height: 0, 'aria-hidden': 'true', style: 'position:absolute' },
    svg('defs', {}, svg('path', { id: 'terres', d })));
  document.body.prepend(boite);
}

const enXY = ([lat, lon]) => [lon + 180, 90 - lat];

function fondDeCarte(...x) {
  const g = svg('g', { fill: '#cdb27a', stroke: '#6d5424', 'stroke-width': 0.25 });
  for (const dx of x) g.append(svg('use', { href: '#terres', x: dx }));
  return g;
}

const CADRES = { Europe: [165, 18, 60], 'Proche-Orient': [200, 42, 46], Asie: [235, 14, 110], Afrique: [152, 48, 90],
  'Amériques': [10, 10, 175], 'Océanie': [285, 70, 110] };

/* points : [{ coords, titre, detail, couleur }]
   options : arc (relie les deux premiers points), cadre (continent), fixe (sans commandes), etiquette */
function creerCarte(conteneur, points, { arc = false, cadre = null, fixe = false, etiquette = 'Carte du monde' } = {}) {
  const pos = points.map(p => enXY(p.coords));
  // Trajet le plus court : on passe par le Pacifique si besoin
  if (arc && Math.abs(pos[0][0] - pos[1][0]) > 180) pos[pos[0][0] < pos[1][0] ? 0 : 1][0] += 360;
  if (arc && pos[0][0] > 360 || arc && pos[1][0] > 360) for (const p of pos.slice(2)) if (p[0] < 90) p[0] += 360;

  let vue;
  if (cadre) { const [x, y, l] = CADRES[cadre]; vue = [x, y, l]; }
  else if (arc) {
    const xs = pos.map(p => p[0]), ys = pos.map(p => p[1]);
    const l = Math.min(360, Math.max(80, (Math.max(...xs) - Math.min(...xs)) * 1.35, (Math.max(...ys) - Math.min(...ys)) * 3));
    vue = [(Math.max(...xs) + Math.min(...xs) - l) / 2, (Math.max(...ys) + Math.min(...ys)) / 2 - l / 4 - l * 0.03, l];
  } else vue = [0, 0, 360];
  const depart = [...vue];

  const s = svg('svg', { class: 'monde', role: 'group', 'aria-label': etiquette });
  const reseau = svg('g', { stroke: '#d4af37', 'stroke-opacity': 0.18, 'stroke-width': 0.2 });
  for (let x = -360; x <= 720; x += 30) reseau.append(svg('line', { x1: x, x2: x, y1: 0, y2: 180 }));
  for (let y = 0; y <= 180; y += 30) reseau.append(svg('line', { x1: -360, x2: 720, y1: y, y2: y }));
  s.append(reseau, fondDeCarte(-360, 0, 360));

  const traces = [];
  if (arc) {
    const [a, b] = pos, dist = Math.hypot(a[0] - b[0], a[1] - b[1]);
    const d = `M${a}Q${(a[0] + b[0]) / 2} ${(a[1] + b[1]) / 2 - dist * 0.32} ${b}`;
    for (const [epais, opacite] of [[0.022, 0.22], [0.006, 1]]) {
      const t = svg('path', { d, fill: 'none', stroke: '#fff0b3', 'stroke-opacity': opacite, 'stroke-linecap': 'round', pathLength: 1, class: 'arc' });
      traces.push([t, epais]);
      s.append(t);
    }
  }
  const legende = document.createElement('p');
  legende.className = 'text-brume';
  legende.setAttribute('aria-live', 'polite');
  const pastilles = points.map((p, i) => {
    const c = svg('circle', { cx: pos[i][0], cy: pos[i][1], fill: p.couleur, stroke: '#0b1120' });
    if (!fixe) {
      const zone = svg('circle', { cx: pos[i][0], cy: pos[i][1], fill: 'transparent' });
      const g = svg('g', { tabindex: 0, role: 'button', 'aria-label': p.titre, class: 'cursor-pointer' }, zone, c);
      const dire = () => { legende.textContent = `${p.titre}${p.detail ? `, ${p.detail}` : ''}`; };
      g.addEventListener('click', dire);
      g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); dire(); } });
      s.append(g);
      return [c, zone];
    }
    s.append(c);
    return [c];
  });

  function cadrer() {
    vue[2] = Math.min(360, Math.max(18, vue[2]));
    vue[0] = Math.min(540, Math.max(-180, vue[0]));
    vue[1] = Math.min(165 - vue[2] / 2, Math.max(-8, vue[1]));
    s.setAttribute('viewBox', `${vue[0]} ${vue[1]} ${vue[2]} ${vue[2] / 2}`);
    for (const [c, zone] of pastilles) {
      c.setAttribute('r', vue[2] * (fixe ? 0.007 : 0.014));
      c.setAttribute('stroke-width', vue[2] * 0.004);
      zone?.setAttribute('r', vue[2] * 0.045);
    }
    for (const [t, e] of traces) t.setAttribute('stroke-width', vue[2] * e);
  }
  cadrer();
  conteneur.replaceChildren(s);
  if (fixe) return;

  const zoomer = f => {
    const l = Math.min(360, Math.max(18, vue[2] * f));
    vue = [vue[0] + (vue[2] - l) / 2, vue[1] + (vue[2] - l) / 4, l];
    cadrer();
  };
  const commande = (texte, nom, action) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn-carte';
    b.textContent = texte;
    b.setAttribute('aria-label', nom);
    b.addEventListener('click', action);
    return b;
  };
  const barre = document.createElement('div');
  barre.className = 'flex shrink-0 gap-1';
  barre.append(commande('+', 'Zoomer', () => zoomer(0.6)), commande('−', 'Dézoomer', () => zoomer(1.6)),
    commande('⟲', 'Recentrer', () => { vue = [...depart]; cadrer(); }));
  const pied = document.createElement('div');
  pied.className = 'mt-2 flex items-start justify-between gap-3';
  pied.append(legende, barre);
  conteneur.replaceChildren(s, pied);
  if (points.length) legende.textContent = 'Touchez un point pour l\'identifier, glissez pour vous déplacer.';

  let prise = null;
  s.addEventListener('pointerdown', e => { prise = { x: e.clientX, y: e.clientY, v: [...vue], bouge: false }; });
  s.addEventListener('pointermove', e => {
    if (!prise) return;
    const dx = e.clientX - prise.x, dy = e.clientY - prise.y;
    if (!prise.bouge && Math.hypot(dx, dy) < 6) return;
    if (!prise.bouge) { prise.bouge = true; s.setPointerCapture(e.pointerId); }
    const k = vue[2] / s.clientWidth;
    vue = [prise.v[0] - dx * k, prise.v[1] - dy * k, vue[2]];
    cadrer();
  });
  for (const f of ['pointerup', 'pointercancel']) s.addEventListener(f, () => { prise = null; });
}

/* ---------- Cartes à collectionner ---------- */

const EMBLEMES = {
  'Préhistoire': 'M24 5C34 14 38 26 34 36C31 43 17 43 14 36C10 26 14 14 24 5ZM24 5L20 20L26 28L18 39M20 20L12 28M26 28L35 30',
  'Antiquité': 'M5 17L24 6L43 17ZM8 17V21H40V17M11 21V38M19 21V38M29 21V38M37 21V38M8 38H40M5 42H43',
  'Moyen Âge': 'M8 42V14H13V18H17V14H22V22H26V14H31V18H35V14H40V42ZM20 42V34A4 4 0 0 1 28 34V42',
  'Époque moderne': 'M6 32H42L37 41H12ZM24 32V5M24 8C34 12 35 22 34 27H24M20 10C13 15 12 22 13 27H20V10',
  'XIXe siècle': 'M6 34V14H17V34M9 18H14V24H9ZM17 22H40V34M31 22V12H36V22M4 34H43M8 39A4 4 0 1 0 16 39A4 4 0 1 0 8 39M20 40A3 3 0 1 0 26 40A3 3 0 1 0 20 40M31 40A3 3 0 1 0 37 40A3 3 0 1 0 31 40',
  'XXe siècle': 'M24 4C31 11 32 21 31 32H17C16 21 17 11 24 4ZM17 23L10 33V39L17 33M31 23L38 33V39L31 33M20 37L24 44L28 37M21 18A3 3 0 1 0 27 18A3 3 0 1 0 21 18',
  'XXIe siècle': 'M16 24A8 8 0 1 0 32 24A8 8 0 1 0 16 24M7 33C-1 22 38 1 43 14C48 26 14 44 7 33M39 9A3 3 0 1 0 45 9A3 3 0 1 0 39 9',
};

function illustration(q) {
  const [x, y] = enXY(q.coords);
  const or = q.rarity === 'légendaire';
  const l = 74, h = 40, vx = x - l * 0.36, vy = Math.min(150 - h, Math.max(4, y - h * 0.55));
  return svg('svg', { viewBox: `${vx} ${vy} ${l} ${h}`, class: 'illustration', 'aria-hidden': 'true' },
    svg('rect', { x: vx, y: vy, width: l, height: h, fill: or ? '#3b2350' : '#17365a' }),
    fondDeCarte(-360, 0, 360),
    svg('circle', { cx: x, cy: y, r: 4.4, fill: 'none', stroke: '#b3261e', 'stroke-width': 0.6 }),
    svg('circle', { cx: x, cy: y, r: 1.8, fill: '#b3261e', stroke: '#fff3d0', 'stroke-width': 0.5 }),
    svg('g', { transform: `translate(${vx + l - 27} ${vy + 4}) scale(.5)` },
      svg('circle', { cx: 24, cy: 24, r: 29, fill: '#0b1120', stroke: or ? '#fbbf24' : '#d4af37', 'stroke-width': or ? 3 : 1.5 }),
      svg('path', { d: EMBLEMES[q.era], fill: 'none', stroke: or ? '#ffe28a' : '#e9cf86', 'stroke-width': 1.8, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', transform: 'translate(3.4 3.4) scale(.86)' })));
}

function badge(rang, taille = 48) {
  const etoile = r2 => Array.from({ length: 16 }, (_, i) => {
    const r = i % 2 ? r2 : i % 4 ? 17 : 23, a = (i * Math.PI) / 8;
    return `${24 + Math.sin(a) * r},${24 - Math.cos(a) * r}`;
  }).join(' ');
  return svg('svg', { viewBox: '0 0 48 48', width: taille, height: taille, role: 'img', 'aria-label': `Rang ${rang.nom}`, class: 'shrink-0' },
    svg('polygon', { points: etoile(9), fill: rang.couleur }),
    svg('circle', { cx: 24, cy: 24, r: 8, fill: '#0b1120', stroke: '#0b1120', 'stroke-width': 2 }),
    svg('circle', { cx: 24, cy: 24, r: 4.5, fill: rang.couleur }));
}

/* ---------- Globe de l'accueil ---------- */

const globe = (() => {
  const VILLES = [[31, 30], [-77, -11], [68, 27], [-2, 51], [116, 40], [-99, 19], [39, 9], [151, -34], [12, 42], [44, 33]];
  const RAD = Math.PI / 180;
  const INCLINAISON = 18 * RAD;
  let actif = false, lon0 = 20, ctx, taille, precedent = 0;

  function projeter(lon, lat) {
    const l = (lon - lon0) * RAD, p = lat * RAD;
    const x = Math.cos(p) * Math.sin(l);
    const y = Math.cos(INCLINAISON) * Math.sin(p) - Math.sin(INCLINAISON) * Math.cos(p) * Math.cos(l);
    const z = Math.sin(INCLINAISON) * Math.sin(p) + Math.cos(INCLINAISON) * Math.cos(p) * Math.cos(l);
    return [x, y, z];
  }

  function dessiner() {
    const c = taille / 2, r = taille * 0.41;
    const px = v => [c + v[0] * r, c - v[1] * r];
    ctx.clearRect(0, 0, taille, taille);

    // Anneau gradué, comme sur un vieux globe de laiton
    ctx.strokeStyle = '#d4af37';
    ctx.lineWidth = taille / 260;
    for (const k of [1.03, 1.15]) { ctx.beginPath(); ctx.arc(c, c, r * k, 0, 7); ctx.stroke(); }
    ctx.beginPath();
    for (let a = 0; a < 360; a += 5) {
      const k = a % 30 ? 1.1 : 1.05;
      ctx.moveTo(c + Math.cos(a * RAD) * r * k, c + Math.sin(a * RAD) * r * k);
      ctx.lineTo(c + Math.cos(a * RAD) * r * 1.15, c + Math.sin(a * RAD) * r * 1.15);
    }
    ctx.stroke();

    const mer = ctx.createRadialGradient(c - r * 0.35, c - r * 0.4, r * 0.1, c, c, r);
    mer.addColorStop(0, '#2b4a73');
    mer.addColorStop(1, '#101c36');
    ctx.fillStyle = mer;
    ctx.beginPath(); ctx.arc(c, c, r, 0, 7); ctx.fill();

    // Méridiens et parallèles
    ctx.strokeStyle = 'rgba(212,175,55,.28)';
    ctx.lineWidth = taille / 520;
    ctx.beginPath();
    const ligne = points => {
      let leve = true;
      for (const [lo, la] of points) {
        const v = projeter(lo, la);
        if (v[2] < 0) { leve = true; continue; }
        ctx[leve ? 'moveTo' : 'lineTo'](...px(v));
        leve = false;
      }
    };
    for (let lo = 0; lo < 360; lo += 30) ligne(Array.from({ length: 33 }, (_, i) => [lo, -80 + i * 5]));
    for (let la = -60; la <= 60; la += 30) ligne(Array.from({ length: 73 }, (_, i) => [i * 5, la]));
    ctx.stroke();

    // Terres : les points de la face cachée sont ramenés sur le bord du disque
    ctx.fillStyle = '#cdb27a';
    ctx.strokeStyle = '#6d5424';
    ctx.lineWidth = taille / 480;
    for (const terre of window.TERRES || []) {
      ctx.beginPath();
      let visible = false;
      for (let i = 0; i < terre.length; i += 2) {
        const v = projeter(terre[i], terre[i + 1]);
        if (v[2] >= 0) visible = true;
        else { const n = Math.hypot(v[0], v[1]) || 1; v[0] /= n; v[1] /= n; }
        ctx[i ? 'lineTo' : 'moveTo'](...px(v));
      }
      if (visible) { ctx.closePath(); ctx.fill(); ctx.stroke(); }
    }

    // Villes reliées entre elles : tout se passe au même moment
    const vues = VILLES.map(([lo, la]) => projeter(lo, la)).filter(v => v[2] > 0.12).sort((a, b) => a[0] - b[0]);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = taille / 210;
    for (let i = 1; i < vues.length; i++) {
      const a = px(vues[i - 1]), b = px(vues[i]);
      ctx.beginPath(); ctx.moveTo(...a);
      ctx.quadraticCurveTo((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - Math.hypot(a[0] - b[0], a[1] - b[1]) * 0.4, ...b);
      ctx.stroke();
    }
    for (const v of vues) {
      ctx.beginPath(); ctx.arc(...px(v), taille / 75, 0, 7);
      ctx.fillStyle = '#b3261e'; ctx.fill();
      ctx.strokeStyle = '#fff3d0'; ctx.stroke();
    }
  }

  function animer(t) {
    if (!actif) return;
    if (t - precedent > 33) {
      lon0 -= Math.min(100, t - precedent) * 0.005;
      precedent = t;
      dessiner();
    }
    requestAnimationFrame(animer);
  }

  return {
    demarrer() {
      const toile = document.getElementById('globe');
      ctx = toile.getContext('2d');
      const observateur = new ResizeObserver(() => {
        if (!toile.clientWidth) return;
        taille = toile.width = toile.height = Math.round(toile.clientWidth * Math.min(2, devicePixelRatio || 1));
        dessiner();
      });
      observateur.observe(toile);
    },
    actif(oui) {
      const relancer = oui && !actif && !matchMedia('(prefers-reduced-motion: reduce)').matches;
      actif = relancer || (oui && actif);
      if (relancer) requestAnimationFrame(t => { precedent = t; if (taille) animer(t); else requestAnimationFrame(animer); });
    },
  };
})();
