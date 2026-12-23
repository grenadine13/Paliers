// Éléments d'écran et graphiques en colonnes. Le texte passe toujours par textContent.

export function el(nom, attrs, ...enfants) {
  return remplir(document.createElement(nom), attrs, enfants);
}
export function svg(nom, attrs, ...enfants) {
  return remplir(document.createElementNS('http://www.w3.org/2000/svg', nom), attrs, enfants);
}
function remplir(n, attrs, enfants) {
  Object.keys(attrs || {}).forEach(k => {
    const v = attrs[k];
    if (v === null || v === undefined || v === false) return;
    if (typeof v === 'function') n.addEventListener(k, v);
    else n.setAttribute(k, v === true ? '' : v);
  });
  enfants.flat(Infinity).forEach(e => { if (e !== null && e !== undefined && e !== false) n.append(e); });
  return n;
}

const L = 340, H = 176, GAUCHE = 24, DROITE = 6, HAUT = 18, BAS = 22;

function graduations(max) {
  const pas = [1, 2, 5, 10, 20, 50].find(p => max / p <= 4) || 100;
  const liste = [];
  for (let v = 0; v < max + pas; v += pas) { liste.push(v); if (v >= max) break; }
  return liste;
}

function colonne(x, y, l, base) {
  const r = Math.min(4, l / 2, base - y);
  return `M${x} ${base}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + l - r}Q${x + l} ${y} ${x + l} ${y + r}V${base}Z`;
}

// donnees : [{ court, lecture, valeur (null = vide), classe, repere }]
// max : force le haut de l'axe ; repereNom : nom de la ligne pointillée ; extremes : étiqueter la première et la dernière valeur
export function graphique({ titre, sousTitre, donnees, max, repereNom, extremes, format, legende, entetes, lignes }) {
  const n = donnees.length;
  const larg = (L - GAUCHE - DROITE) / n;
  const epais = Math.max(2, Math.min(24, larg - 2));
  const sommet = max || Math.max(1, ...donnees.map(d => Math.max(d.valeur || 0, d.repere || 0)));
  const grads = max ? [0, max] : graduations(sommet);
  const haut = grads[grads.length - 1];
  const base = H - BAS;
  const y = v => base - (base - HAUT) * v / haut;
  const xCentre = i => GAUCHE + larg * (i + .5);

  const dessin = svg('svg', { viewBox: `0 0 ${L} ${H}`, role: 'img', tabindex: '0', 'aria-label': titre + '. Les chiffres sont dans le tableau dessous.' });
  grads.forEach(g => {
    dessin.append(
      svg('line', { x1: GAUCHE, x2: L - DROITE, y1: y(g), y2: y(g), class: g === 0 ? 'base' : 'grille' }),
      svg('text', { x: GAUCHE - 6, y: y(g) + 4, 'text-anchor': 'end' }, String(g))
    );
  });

  const marques = donnees.map((d, i) => {
    if (d.valeur === null) return null;
    const m = d.valeur === 0
      ? svg('circle', { cx: xCentre(i), cy: base - 5, r: Math.min(4, Math.max(2, epais / 2)), class: d.classe })
      : svg('path', { d: colonne(xCentre(i) - epais / 2, y(d.valeur), epais, base), class: d.classe });
    dessin.append(m);
    return m;
  });

  if (repereNom) {
    let trace = '', avant = null;
    donnees.forEach((d, i) => {
      if (d.repere === null) { avant = null; return; }
      const x0 = GAUCHE + larg * i, x1 = x0 + larg, yy = y(d.repere);
      trace += (avant === null ? `M${x0} ${yy}` : avant === yy ? '' : `V${yy}`) + `H${x1}`;
      avant = yy;
    });
    if (trace) dessin.append(svg('path', { d: trace, class: 'repere' }));
  }

  if (extremes) {
    const pleines = donnees.map((d, i) => i).filter(i => donnees[i].valeur !== null);
    const aNommer = pleines.length ? [pleines[0], pleines[pleines.length - 1]] : [];
    aNommer.filter((i, k) => k === 0 || (i - aNommer[0]) * larg > 34).forEach(i => {
      dessin.append(svg('text', { x: xCentre(i), y: y(donnees[i].valeur) - 5, 'text-anchor': 'middle', class: 'valeur' }, format(donnees[i].valeur)));
    });
  }

  // Au plus 4 étiquettes, à intervalle régulier, en partant de la plus récente.
  const saut = Math.max(1, Math.ceil(n / 4), Math.ceil(56 / larg));
  for (let i = n - 1; i >= 0; i -= saut) {
    const x = Math.min(L - DROITE - 20, Math.max(GAUCHE + 16, xCentre(i)));
    dessin.append(svg('text', { x, y: H - 6, 'text-anchor': 'middle' }, donnees[i].court));
  }

  const invite = 'Touchez le graphique pour voir le détail.';
  const lecture = el('p', { class: 'lecture', 'aria-live': 'polite' }, invite);
  let choisi = -1;
  const choisir = i => {
    if (i === choisi) return;
    if (marques[choisi]) marques[choisi].classList.remove('choisie');
    choisi = i;
    if (marques[i]) marques[i].classList.add('choisie');
    lecture.textContent = i < 0 ? invite : donnees[i].lecture;
  };
  const viser = ev => {
    const r = dessin.getBoundingClientRect();
    const i = Math.floor(((ev.clientX - r.left) / r.width * L - GAUCHE) / larg);
    choisir(Math.min(n - 1, Math.max(0, i)));
  };
  dessin.addEventListener('pointerdown', viser);
  dessin.addEventListener('pointermove', viser);
  dessin.addEventListener('keydown', ev => {
    const pas = { ArrowLeft: -1, ArrowRight: 1 }[ev.key];
    if (!pas) return;
    ev.preventDefault();
    choisir(choisi < 0 ? n - 1 : Math.min(n - 1, Math.max(0, choisi + pas)));
  });

  return el('section', { class: 'carte graphique' },
    el('div', null, el('h2', null, titre), sousTitre && el('p', { class: 'note' }, sousTitre)),
    lecture, dessin,
    legende && el('ul', { class: 'legende' }, legende.map(([classe, nom]) => el('li', null, el('span', { class: 'cle ' + classe }), nom))),
    el('details', null, el('summary', null, 'Voir les chiffres'),
      el('table', null,
        el('thead', null, el('tr', null, entetes.map(t => el('th', { scope: 'col' }, t)))),
        el('tbody', null, lignes.map(l => el('tr', null, l.map(c => el('td', null, c))))))));
}
