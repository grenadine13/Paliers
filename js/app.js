import * as C from './calcul.js';
import * as D from './donnees.js';
import { el, svg, graphique } from './graphiques.js';

const $ = id => document.getElementById(id);
const ecran = $('ecran'), feuille = $('feuille'), barre = $('onglets');
const maintenant = () => Date.now();
const aujourdhui = () => C.jourDe(maintenant());

let etat = null;
let probleme = null;
let onglet = 'accueil';
let annulation = null;      // { texte, defaire, changer, fin }
let moisAffiche = null;     // 'AAAA-MM'
let dernierToucher = 0;
let brouillon = {};          // nombre en cours de saisie pour un jour oublié : { jour, n }
let vivant = null;          // morceaux de l'écran mis à jour chaque seconde

// ---------- Textes ----------

const fmtJour = new Intl.DateTimeFormat('fr-CA', { weekday: 'long', day: 'numeric', month: 'long' });
const fmtCourt = new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'short' });
const fmtMois = new Intl.DateTimeFormat('fr-CA', { month: 'long', year: 'numeric' });
const fmtArgent = new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 });
const fmtMoy = new Intl.NumberFormat('fr-CA', { maximumFractionDigits: 1 });
const JOURS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
// Les sept jours (0 = dimanche), à partir du premier jour choisi.
const ordreJours = () => JOURS.map((_, i) => (etat.premierJour + i) % 7);

const pl = (n, mot, mots) => n + ' ' + (n > 1 ? mots || mot + 's' : mot);
const jourLong = j => fmtJour.format(C.versDate(j));
const jourCourt = j => fmtCourt.format(C.versDate(j));
function heureMin(min) {
  const m = min % 1440;
  return Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + String(m % 60).padStart(2, '0') : '');
}
function heure(ts) {
  const d = new Date(ts);
  return heureMin(d.getHours() * 60 + d.getMinutes());
}
const champHeure = min => String(Math.floor(min % 1440 / 60)).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0');
const champHeureTs = ts => { const d = new Date(ts); return champHeure(d.getHours() * 60 + d.getMinutes()); };
function duree(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60);
  if (h) return h + ' h ' + String(m).padStart(2, '0') + ' min';
  return m ? m + ' min ' + String(s % 60).padStart(2, '0') + ' s' : s + ' s';
}
const NOMS_STATUT = { vert: 'sous la limite', jaune: 'à la limite', rouge: 'au-dessus de la limite', vide: 'vide' };

// ---------- Stockage ----------

function alerter(texte) { $('alerte').textContent = texte || ''; }

function relire() {
  try {
    const r = D.charger(localStorage);
    if (r.etat || !etat) etat = r.etat;
    probleme = r.probleme;
  } catch (e) { probleme = 'stockage'; }
}

function enregistrer() {
  let ok = false;
  try { ok = D.enregistrer(etat, localStorage); } catch (e) { /* stockage refusé */ }
  alerter(ok ? '' : 'Vos données n’ont pas pu être enregistrées sur cet appareil. Fermez puis rouvrez l’app.');
  return ok;
}

// Toute modification repart de ce qui est enregistré : une autre fenêtre a pu écrire entre-temps.
function modifier(fn) {
  relire();
  const r = fn(etat);
  enregistrer();
  rendre();
  return r;
}

// ---------- Petits éléments ----------

function bouton(texte, action, classe, attrs) {
  return el('button', Object.assign({ type: 'button', class: 'bouton ' + (classe || ''), click: action }, attrs), texte);
}

function pasAPas(valeur, min, max, nom, surChangement) {
  const sortie = el('output', { 'aria-label': nom }, String(valeur));
  const aller = d => () => {
    valeur = Math.min(max, Math.max(min, valeur + d));
    sortie.textContent = valeur;
    if (surChangement) surChangement(valeur);
  };
  const n = el('div', { class: 'pas' },
    el('button', { type: 'button', 'aria-label': 'Un de moins', click: aller(-1) }, '−'), sortie,
    el('button', { type: 'button', 'aria-label': 'Un de plus', click: aller(1) }, '+'));
  n.lire = () => valeur;
  return n;
}

const pastille = (statut, texte) => el('span', { class: 'pastille ' + statut }, texte);

function ouvrir(titre, ...contenu) {
  feuille.replaceChildren(el('div', { class: 'pile' }, el('h2', { id: 'feuille-titre' }, titre), contenu,
    bouton('Fermer', () => feuille.close(), 'discret')));
  if (!feuille.open) feuille.showModal();
  feuille.scrollTop = 0;
}
feuille.addEventListener('click', ev => { if (ev.target === feuille) feuille.close(); });

function legendeStatuts() {
  return el('ul', { class: 'legende' }, [['vert', 'Sous la limite'], ['jaune', 'À la limite'], ['rouge', 'Au-dessus'], ['vide', 'Vide']]
    .map(([s, t]) => el('li', null, pastille(s), t)));
}

// ---------- Aujourd'hui ----------

function fumer() {
  if (Date.now() - dernierToucher < 1200) return; // double toucher
  dernierToucher = Date.now();
  modifier(e => {
    const { jour, ts } = D.noterCigarette(e, maintenant());
    annulation = {
      texte: 'Noté à ' + heure(ts), fin: Date.now() + 30000,
      defaire: () => { annulation = null; modifier(x => D.retirerCigarette(x, jour, ts)); },
      changer: () => feuilleHeure(jour, ts)
    };
  });
}

function resister() {
  if (Date.now() - dernierToucher < 1200) return;
  dernierToucher = Date.now();
  modifier(e => {
    const { jour } = D.noterEnvie(e, maintenant());
    annulation = {
      texte: 'Bravo, une envie surmontée', fin: Date.now() + 30000,
      defaire: () => { annulation = null; modifier(x => D.retirerEnvie(x, jour)); }
    };
  });
}

function feuilleHeure(jour, ts) {
  const champ = el('input', { type: 'time', value: champHeureTs(ts), 'aria-label': 'Heure de la cigarette' });
  const erreur = el('p', { class: 'erreur', role: 'alert' });
  ouvrir('Cigarette de ' + heure(ts),
    el('label', { class: 'rang' }, 'Heure', champ), erreur,
    bouton('Enregistrer', () => {
      const nouveau = C.tsDeHeure(jour, champ.value);
      if (nouveau === null) { erreur.textContent = 'Indiquez une heure.'; return; }
      if (nouveau > maintenant()) { erreur.textContent = 'Cette heure n’est pas encore passée.'; return; }
      annulation = null;
      modifier(e => D.changerHeure(e, jour, ts, nouveau));
      feuille.close();
    }, 'plein'),
    bouton('Supprimer cette cigarette', () => {
      annulation = null;
      modifier(e => D.retirerCigarette(e, jour, ts));
      feuille.close();
    }, 'retrait'));
}

function feuillePeriode() {
  const jour = aujourdhui();
  const p = C.periodeDu(etat, jour);
  const debut = el('input', { type: 'time', value: champHeure(p.debut) });
  const fin = el('input', { type: 'time', value: champHeure(p.fin) });
  const erreur = el('p', { class: 'erreur', role: 'alert' });
  const ajustee = etat.jours[jour] && etat.jours[jour].periode;
  ouvrir('Ma journée d’aujourd’hui',
    el('p', { class: 'note' }, 'Vos cigarettes sont étalées entre ces deux heures. Vos heures habituelles ne changent pas.'),
    el('label', { class: 'rang' }, 'Début', debut),
    el('label', { class: 'rang' }, 'Fin', fin), erreur,
    bouton('Enregistrer pour aujourd’hui', () => {
      const nouvelle = C.periodeDeHeures(debut.value, fin.value);
      if (!nouvelle) { erreur.textContent = MSG_PERIODE; return; }
      modifier(e => D.fixerPeriode(e, jour, nouvelle));
      feuille.close();
    }, 'plein'),
    ajustee && bouton('Revenir à mes heures habituelles', () => {
      modifier(e => D.fixerPeriode(e, jour, null));
      feuille.close();
    }));
}
const MSG_PERIODE = 'Le début doit être à 4 h ou après, et la fin au plus tard à 4 h du matin.';

function feuillePalier() {
  const info = C.infoPalier(etat, maintenant());
  const jour = aujourdhui();
  const pas = pasAPas(info.suivant ? info.suivant.limite : Math.max(0, info.limite - 1), 0, 99, 'Nouvelle limite par jour');
  const quand = (valeur, texte, coche) => el('label', null, el('input', { type: 'radio', name: 'quand', value: valeur, checked: coche }), texte);
  const choix = el('div', { class: 'choix' }, quand('demain', 'Demain', true), quand('jour', 'Aujourd’hui', false));
  ouvrir('Palier actuel : ' + info.limite + ' par jour',
    el('p', { class: 'note' }, 'Depuis ' + pl(info.jours, 'jour') + '. ' +
      (info.remplis ? pl(info.reussis, 'jour réussi', 'jours réussis') + ' sur ' + info.remplis + '.' : 'Aucun jour terminé pour l’instant.')),
    info.suivant && el('div', { class: 'rang' },
      el('p', null, 'Prévu le ' + jourCourt(info.suivant.debut) + ' : ', el('strong', null, info.suivant.limite + ' par jour')),
      bouton('Annuler ce changement', () => {
        modifier(e => D.changerPalier(e, info.limite, C.decaler(jour, 1)));
        feuille.close();
      })),
    el('div', { class: 'rang' }, el('strong', null, 'Nouvelle limite'), pas),
    el('fieldset', null, el('legend', null, 'À partir de'), choix),
    bouton('Changer de palier', () => {
      const debut = choix.querySelector('input:checked').value === 'demain' ? C.decaler(jour, 1) : jour;
      modifier(e => D.changerPalier(e, pas.lire(), debut));
      feuille.close();
    }, 'plein'));
}

function carteManquants() {
  const manquants = C.joursManquants(etat, maintenant());
  if (!manquants.length) return null;
  const jour = manquants[0];
  const zero = C.limiteDu(etat, jour) === 0;
  const pas = pasAPas(brouillon.jour === jour ? brouillon.n : 0, 0, 99, 'Cigarettes ce jour-là', n => { brouillon = { jour, n }; });
  const nom = jour === C.decaler(aujourdhui(), -1) ? 'Hier' : jourLong(jour)[0].toUpperCase() + jourLong(jour).slice(1);
  return el('section', { class: 'carte pile' },
    el('div', { class: 'rang' }, el('h2', null, nom + ', combien?'), pas),
    el('div', { class: 'rang' },
      bouton('Enregistrer', () => modifier(e => D.fixerTotal(e, jour, pas.lire())), 'plein'),
      zero && manquants.length > 1 && bouton('Zéro pour ces ' + manquants.length + ' jours',
        () => modifier(e => manquants.forEach(j => D.fixerTotal(e, j, 0)))),
      bouton(manquants.length > 1 ? 'Ignorer les ' + manquants.length + ' jours vides' : 'Ignorer',
        () => modifier(e => D.ignorerJours(e, manquants)), 'discret')));
}

const RAYON = 94, TOUR = 2 * Math.PI * RAYON;

function anneau(p) {
  const arc = svg('circle', { class: 'arc', cx: 100, cy: 100, r: RAYON, 'stroke-dasharray': TOUR });
  const reste = el('p', { class: 'reste' });
  let gros, raison = null;
  const memeDate = p.ts && new Date(p.ts).toDateString() === new Date(maintenant()).toDateString();
  if (p.etat === 'maintenant') { gros = 'Maintenant'; raison = 'possible depuis ' + heure(p.ts); }
  else if (p.etat === 'demain') {
    const limite = C.limiteDu(etat, aujourdhui());
    raison = (C.totalDu(etat, aujourdhui()) || 0) >= limite ? 'Limite du jour atteinte' : 'Votre journée se termine avant';
    gros = p.zeroDemain ? 'Palier zéro' : (memeDate ? '' : 'demain ') + heure(p.ts);
  } else gros = heure(p.ts);

  vivant = {
    etat: p.etat, jour: aujourdhui(),
    maj() {
      const t = maintenant();
      if (p.etat === 'maintenant') {
        const plus = t - p.ts;
        reste.textContent = plus >= 60000 ? 'attente dépassée de ' + duree(Math.floor(plus / 60000) * 60000).replace(' 00 s', '') : '';
        arc.style.strokeDashoffset = 0;
      } else {
        reste.textContent = p.zeroDemain ? '' : 'dans ' + duree(p.ts - t);
        arc.style.strokeDashoffset = TOUR * (1 - Math.min(1, Math.max(0.005, (t - p.de) / (p.ts - p.de))));
      }
    }
  };
  vivant.maj();
  return el('div', { class: 'anneau' },
    svg('svg', { viewBox: '0 0 200 200', 'aria-hidden': 'true' }, svg('circle', { class: 'piste', cx: 100, cy: 100, r: RAYON }), arc),
    el('div', { class: 'centre' },
      el('p', { class: 'titre' }, p.zeroDemain && p.etat === 'demain' ? 'Dès demain' : 'Prochaine dès'),
      el('p', { class: 'heure' + (gros.length > 8 ? ' longue' : '') }, gros),
      reste, raison && el('p', { class: 'raison' }, raison)));
}

function ecranAccueil() {
  const jour = aujourdhui();
  const limite = C.limiteDu(etat, jour);
  const total = C.totalDu(etat, jour) || 0;
  const periode = C.periodeDu(etat, jour);
  const p = C.prochaine(etat, maintenant());
  const heures = etat.jours[jour] ? etat.jours[jour].h : [];
  const suivant = C.infoPalier(etat, maintenant()).suivant;

  let coeur;
  if (p.etat === 'zero') {
    const b = C.bilan(etat, maintenant());
    vivant = { etat: 'zero', jour, maj() {} };
    coeur = el('section', { class: 'carte grand-nombre' },
      el('strong', null, String(b.serieZero)),
      el('p', { class: 'quoi' }, b.serieZero > 1 ? 'jours sans fumer' : 'jour sans fumer'),
      el('p', { class: 'note' }, total ? 'Noté. Vos ' + pl(b.totalZero, 'jour') + ' sans fumer comptent toujours.'
        : 'Aujourd’hui s’ajoutera une fois la journée terminée.'),
      el('p', { class: 'note' }, 'Record : ' + pl(b.recordZero, 'jour') + ' · Total : ' + pl(b.totalZero, 'jour')));
  } else {
    coeur = el('section', { class: 'carte prochaine' }, anneau(p),
      bouton(['Ma journée : ' + heureMin(periode.debut) + ' à ' + heureMin(periode.fin), el('span', { 'aria-hidden': 'true' }, '✎')], feuillePeriode, 'discret', { id: 'b-periode' }));
  }

  const jetons = limite > 0 && Math.max(limite, total) <= 20 && el('div', { class: 'jetons', 'aria-hidden': 'true' },
    Array.from({ length: Math.max(limite, total) }, (_, i) => el('i', { class: i >= limite ? 'sus' : i < total ? 'pris' : '' })));

  return [
    el('header', { class: 'entete' }, el('h1', null, jourLong(jour)),
      bouton(limite + ' par jour' + (suivant ? ' → ' + suivant.limite : ''), feuillePalier, 'palier', { id: 'b-palier', 'aria-label': 'Palier : ' + limite + ' par jour. Changer.' })),
    coeur,
    (limite > 0 || total > 0) && el('div', { class: 'compte' }, jetons,
      el('p', null, el('strong', null, String(total)), limite > 0 ? ' sur ' + limite + ' aujourd’hui' : ' aujourd’hui')),
    el('div', { class: 'actions' },
      bouton('J’ai fumé', fumer, 'contour', { id: 'b-fume' }),
      bouton('J’ai résisté', resister, 'plein', { id: 'b-resiste' })),
    el('div', { role: 'status' }, annulation && el('div', { class: 'carte annuler' }, el('p', null, annulation.texte),
      annulation.changer && bouton('Changer l’heure', annulation.changer, 'discret'),
      bouton('Annuler', annulation.defaire, 'discret'))),
    carteManquants(),
    heures.length > 0 && el('div', { class: 'heures', 'aria-label': 'Cigarettes d’aujourd’hui' },
      heures.map(t => bouton(heure(t), () => feuilleHeure(jour, t), '', { 'aria-label': 'Cigarette de ' + heure(t) + '. Modifier.' }))),
    el('section', { class: 'carte semaine', 'aria-label': 'Cette semaine' }, ordreJours().map((n, i) => {
      const j = C.decaler(C.debutSemaine(jour, etat.premierJour), i);
      return caseJour(j, el('span', { class: 'lettre' }, JOURS[n][0]));
    }))
  ];
}

// Une journée, dans la semaine ou le calendrier.
function caseJour(j, tete) {
  const auj = aujourdhui();
  const hors = j > auj || j < etat.creeLe;
  const total = C.totalDu(etat, j);
  const s = C.statutDu(etat, j);
  // La journée en cours n'est ni réussie ni ratée tant que la limite n'est pas dépassée.
  const classe = hors ? 'futur' : j === auj && s !== 'rouge' ? 'cours' : s;
  const texte = hors ? '·' : total === null ? (j === auj ? '0' : '') : String(total);
  const dit = j === auj && s !== 'rouge' ? 'en cours' : NOMS_STATUT[s];
  return el('button', {
    type: 'button', disabled: hors, class: j === auj ? 'auj' : '', click: () => feuilleJour(j),
    'aria-label': jourLong(j) + (hors ? '' : ' : ' + (total === null ? '' : pl(total, 'cigarette') + ', ') + dit)
  }, tete, pastille(classe, texte));
}

// ---------- Historique ----------

function feuilleJour(jour) {
  const total = C.totalDu(etat, jour);
  const limite = C.limiteDu(etat, jour);
  const j = etat.jours[jour];
  const pas = pasAPas(total || 0, 0, 99, 'Cigarettes ce jour-là');
  ouvrir(jourLong(jour),
    el('p', { class: 'note' }, 'Limite ce jour-là : ' + limite + '. ' +
      (total === null ? 'Rien n’est inscrit.' : jour === aujourdhui() ? 'Journée en cours.' : 'Résultat : ' + NOMS_STATUT[C.statutDu(etat, jour)] + '.') +
      (j && j.envies ? ' ' + pl(j.envies, 'envie surmontée', 'envies surmontées') + '.' : '')),
    el('div', { class: 'rang' }, el('strong', null, 'Cigarettes'), pas),
    j && j.h.length > 0 && el('div', { class: 'heures' }, j.h.map(t => bouton(heure(t), () => feuilleHeure(jour, t)))),
    bouton('Enregistrer', () => {
      annulation = null;
      modifier(e => D.fixerTotal(e, jour, pas.lire()));
      feuille.close();
    }, 'plein'),
    total !== null && bouton('Vider ce jour', () => {
      annulation = null;
      modifier(e => D.viderJour(e, jour));
      feuille.close();
    }, 'retrait'));
}

function ecranHistorique() {
  const auj = aujourdhui();
  if (!moisAffiche) moisAffiche = auj.slice(0, 7);
  const premier = moisAffiche + '-01';
  const decalMois = n => { const d = C.versDate(premier); d.setMonth(d.getMonth() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
  const aller = n => () => { moisAffiche = decalMois(n); rendre(); };
  const avant = C.entreJours(C.debutSemaine(premier, etat.premierJour), premier);
  const nb = C.entreJours(premier, decalMois(1) + '-01');
  return [
    el('h1', null, 'Historique'),
    el('section', { class: 'carte pile' },
      el('div', { class: 'mois' },
        el('button', { type: 'button', id: 'b-avant', 'aria-label': 'Mois précédent', disabled: moisAffiche <= etat.creeLe.slice(0, 7), click: aller(-1) }, '‹'),
        el('h2', null, fmtMois.format(C.versDate(premier))),
        el('button', { type: 'button', id: 'b-apres', 'aria-label': 'Mois suivant', disabled: moisAffiche >= auj.slice(0, 7), click: aller(1) }, '›')),
      el('div', { class: 'calendrier' },
        ordreJours().map(n => el('span', { class: 'lettre', 'aria-hidden': 'true' }, JOURS[n][0])),
        Array.from({ length: avant }, () => el('span')),
        Array.from({ length: nb }, (_, i) => caseJour(C.decaler(premier, i), el('span', { class: 'no' }, String(i + 1))))),
      legendeStatuts()),
    el('p', { class: 'note' }, 'Touchez un jour pour le remplir ou le corriger.')
  ];
}

// ---------- Progrès ----------

function tuile(nom, valeur, note) {
  return el('div', { class: 'tuile' }, el('p', { class: 'nom' }, nom), el('p', { class: 'valeur' }, valeur), el('p', { class: 'note' }, note));
}

function ecranProgres() {
  const t = maintenant(), auj = aujourdhui();
  const b = C.bilan(etat, t);
  const depart = 'par rapport à ' + etat.depart + ' par jour';
  const debut4 = C.decaler(auj, -27) > etat.creeLe ? C.decaler(auj, -27) : etat.creeLe;
  const nbJours = Math.max(7, C.entreJours(debut4, auj) + 1);
  const parJour = Array.from({ length: nbJours }, (_, i) => {
    const j = C.decaler(auj, i - nbJours + 1);
    const total = j < etat.creeLe ? null : C.totalDu(etat, j), limite = C.limiteDu(etat, j);
    return {
      j, total, limite, court: jourCourt(j), valeur: total, repere: limite,
      classe: (C.statut(total, limite) === 'rouge' ? 'sus' : 'serie') + (j === auj ? ' cours' : ''),
      lecture: jourLong(j) + ' : ' + (total === null ? 'vide' : pl(total, 'cigarette')) + (limite === null ? '' : ', limite ' + limite) + (j === auj ? ' (en cours)' : '')
    };
  });
  const sem = C.semaines(etat, t, 52);
  const cadre = sem.slice();
  while (cadre.length < 6) cadre.push({ debut: C.decaler(cadre[cadre.length - 1].debut, 7), moyenne: null, reussis: 0, remplis: 0, futur: true });
  const semaine = ordreJours().map(n => JOURS[n].toLowerCase());
  const nomSem = s => 'semaine du ' + jourCourt(s.debut);

  return [
    el('h1', null, 'Progrès'),
    el('p', { class: 'note' }, 'Depuis le ' + jourLong(etat.creeLe) + ', ' + (b.remplis > 1 ? 'sur ' + b.remplis + ' jours remplis.' : b.remplis ? 'sur 1 jour rempli.' : 'les chiffres commencent demain.')),
    el('div', { class: 'tuiles' },
      tuile('Cigarettes non fumées', String(Math.max(0, b.nonFumees)), b.nonFumees < 0 ? pl(-b.nonFumees, 'cigarette') + ' de plus que votre départ' : depart),
      b.argent === null
        ? el('div', { class: 'tuile' }, el('p', { class: 'nom' }, 'Argent économisé'), bouton('Ajouter le prix', () => aller('reglages'), 'discret'))
        : tuile('Argent économisé', fmtArgent.format(Math.max(0, b.argent)), depart),
      tuile('Jours réussis', String(b.reussis), 'sur ' + pl(b.remplis, 'jour rempli', 'jours remplis')),
      tuile('Envies surmontées', String(b.envies), 'depuis le début'),
      b.totalZero > 0 && tuile('Jours sans fumer', String(b.totalZero), 'au total'),
      b.totalZero > 0 && tuile('Record sans fumer', String(b.recordZero), b.recordZero > 1 ? 'jours de suite' : 'jour')),
    graphique({
      titre: 'Cigarettes par jour', sousTitre: nbJours > 27 ? 'Les 4 dernières semaines' : 'Les derniers jours',
      donnees: parJour, repereNom: 'Limite',
      legende: [['serie', 'Dans la limite'], ['sus', 'Au-dessus'], ['repere', 'Limite']].concat(parJour[nbJours - 1].total ? [['serie cours', 'En cours']] : [], parJour.some(d => d.total === 0) ? [['zero', 'Zéro']] : []),
      entetes: ['Jour', 'Fumées', 'Limite'],
      lignes: parJour.slice().reverse().filter(d => d.limite !== null).map(d => [jourCourt(d.j), d.total === null ? 'vide' : String(d.total), String(d.limite)])
    }),
    graphique({
      titre: 'Moyenne par jour', sousTitre: 'Semaine par semaine, du ' + semaine[0] + ' au ' + semaine[6],
      donnees: cadre.map(s => ({ court: jourCourt(s.debut), valeur: s.moyenne, repere: etat.depart, classe: 'serie', lecture: nomSem(s) + ' : ' + (s.moyenne === null ? 'aucun jour terminé' : fmtMoy.format(s.moyenne) + ' par jour') })),
      repereNom: 'Départ', extremes: true, format: v => fmtMoy.format(v),
      legende: [['serie', 'Moyenne'], ['repere', 'Au départ : ' + etat.depart]],
      entetes: ['Semaine du', 'Moyenne', 'Jours remplis'],
      lignes: sem.slice().reverse().map(s => [jourCourt(s.debut), s.moyenne === null ? '–' : fmtMoy.format(s.moyenne), String(s.remplis)])
    }),
    graphique({
      titre: 'Jours réussis', sousTitre: 'Sur 7, chaque semaine', max: 7,
      donnees: cadre.map(s => ({ court: jourCourt(s.debut), valeur: s.remplis ? s.reussis : null, repere: null, classe: 'bon', lecture: nomSem(s) + ' : ' + (s.remplis ? pl(s.reussis, 'jour réussi', 'jours réussis') + ' sur ' + s.remplis : 'aucun jour terminé') })),
      extremes: true, format: String,
      entetes: ['Semaine du', 'Réussis', 'Jours remplis'],
      lignes: sem.slice().reverse().map(s => [jourCourt(s.debut), String(s.reussis), String(s.remplis)])
    })
  ];
}

// ---------- Réglages ----------

function rangJourType(i) {
  const p = etat.heures[i];
  const debut = el('input', { type: 'time', value: champHeure(p.debut), 'aria-label': JOURS[i] + ', début' });
  const fin = el('input', { type: 'time', value: champHeure(p.fin), 'aria-label': JOURS[i] + ', fin' });
  const erreur = el('p', { class: 'erreur', role: 'alert' });
  const noter = () => {
    const n = C.periodeDeHeures(debut.value, fin.value);
    erreur.textContent = n ? '' : MSG_PERIODE;
    if (n) { relire(); etat.heures[i] = n; enregistrer(); }
  };
  debut.addEventListener('change', noter);
  fin.addEventListener('change', noter);
  return el('div', { class: 'jour-type' }, el('span', null, JOURS[i]), debut, fin, erreur);
}

function champNombre(valeur, attrs, surValeur) {
  const c = el('input', Object.assign({ type: 'number', inputmode: 'decimal', value: valeur === null ? '' : valeur }, attrs));
  c.addEventListener('change', () => { relire(); surValeur(c.value === '' ? null : Number(c.value)); enregistrer(); rendre(); });
  return c;
}

function ecranReglages() {
  const info = C.infoPalier(etat, maintenant());
  const ordre = ordreJours();
  return [
    el('h1', null, 'Réglages'),
    el('section', { class: 'carte pile' },
      el('div', { class: 'rang' }, el('div', null, el('h2', null, 'Palier'), el('p', { class: 'note' }, info.limite + ' par jour depuis ' + pl(info.jours, 'jour'))),
        bouton('Changer', feuillePalier, '', { id: 'b-palier' })),
      el('div', { class: 'rang' }, el('div', null, el('h2', null, 'Au départ'), el('p', { class: 'note' }, 'Sert à compter les cigarettes non fumées')),
        pasAPas(etat.depart, 1, 99, 'Cigarettes par jour au départ', v => { relire(); etat.depart = v; enregistrer(); }))),
    el('section', { class: 'carte pile' },
      el('div', null, el('h2', null, 'Mes heures habituelles'), el('p', { class: 'note' }, 'Vos cigarettes sont étalées entre ces heures. La fin peut dépasser minuit.')),
      ordre.map(rangJourType),
      bouton('Appliquer les heures du ' + JOURS[ordre[0]].toLowerCase() + ' à tous les jours', () => modifier(e => { e.heures = e.heures.map(() => Object.assign({}, e.heures[ordre[0]])); }), '', { id: 'b-tous' })),
    el('section', { class: 'carte pile' },
      el('label', { class: 'rang' }, el('h2', null, 'Ma semaine débute le'),
        el('select', { id: 'c-semaine', change: ev => modifier(e => { e.premierJour = Number(ev.target.value); }) },
          [1, 2, 3, 4, 5, 6, 0].map(n => el('option', { value: n, selected: n === etat.premierJour }, JOURS[n].toLowerCase())))),
      el('p', { class: 'note' }, 'Regroupe autrement vos semaines, sans toucher à vos données.')),
    el('section', { class: 'carte pile' }, el('h2', null, 'Prix'),
      el('label', { class: 'rang' }, 'Prix d’un paquet ($)', champNombre(etat.prixPaquet, { min: 0, max: 999, step: '0.01', id: 'c-prix' }, v => { etat.prixPaquet = v > 0 && v < 1000 ? v : null; })),
      el('label', { class: 'rang' }, 'Cigarettes par paquet', champNombre(etat.parPaquet, { min: 1, max: 200, step: 1, id: 'c-paquet' }, v => { if (Number.isInteger(v) && v >= 1 && v <= 200) etat.parPaquet = v; }))),
    el('section', { class: 'carte pile' }, el('h2', null, 'Sauvegarde'),
      el('p', { class: 'note' }, 'Vos données sont seulement sur cet appareil. Supprimer l’app les efface. ' +
        (etat.derniereSauvegarde ? 'Dernière sauvegarde : ' + jourLong(C.jourDe(etat.derniereSauvegarde)) + '.' : 'Aucune sauvegarde pour l’instant.')),
      bouton('Créer une sauvegarde', sauvegarder, 'plein', { id: 'b-sauver' }),
      boutonRestaurer()),
    el('section', { class: 'carte pile' }, el('h2', null, 'Repartir à neuf'),
      el('p', { class: 'note' }, 'Efface tout ce qui est noté dans l’app et revient à l’écran de départ.'),
      bouton('Tout réinitialiser', feuilleEffacer, 'retrait', { id: 'b-effacer' }))
  ];
}

function feuilleEffacer() {
  const nb = Object.keys(etat.jours).filter(j => C.totalDu(etat, j) !== null).length;
  ouvrir('Tout effacer?',
    el('p', null, 'Vos cigarettes (' + pl(nb, 'jour rempli', 'jours remplis') + '), vos envies surmontées, vos paliers et vos réglages seront effacés de cet appareil.'),
    el('p', null, el('strong', null, 'C’est définitif.'), ' Seul un fichier de sauvegarde permettrait de les retrouver. ' +
      (etat.derniereSauvegarde ? 'Dernière sauvegarde : ' + jourLong(C.jourDe(etat.derniereSauvegarde)) + ', ' + heure(etat.derniereSauvegarde) + '.' : 'Aucune sauvegarde pour l’instant.')),
    bouton('Créer une sauvegarde d’abord', async () => { await sauvegarder(); feuilleEffacer(); }, 'plein'),
    bouton('Tout effacer', () => {
      let ok = false;
      try { ok = D.toutEffacer(localStorage); } catch (e) { /* stockage refusé */ }
      feuille.close();
      if (!ok) { alerter('Vos données n’ont pas pu être effacées. Fermez puis rouvrez l’app.'); return; }
      repartir();
    }, 'retrait'));
}

// Revient à l'écran de départ, sans rien garder en mémoire.
function repartir() {
  etat = null; probleme = null; annulation = null; moisAffiche = null; brouillon = {}; onglet = 'accueil';
  alerter('');
  rendre();
  scrollTo(0, 0);
}

async function sauvegarder() {
  relire();
  const copie = Object.assign({}, etat, { derniereSauvegarde: maintenant() });
  const fichier = new File([JSON.stringify(copie, null, 1)], 'paliers-sauvegarde-' + aujourdhui() + '.json', { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [fichier] })) {
    try { await navigator.share({ files: [fichier] }); } catch (e) { return; } // partage annulé
  } else {
    const url = URL.createObjectURL(fichier);
    el('a', { href: url, download: fichier.name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  modifier(e => { e.derniereSauvegarde = copie.derniereSauvegarde; });
}

function boutonRestaurer() {
  const champ = el('input', { type: 'file', accept: '.json,application/json' });
  champ.addEventListener('change', async () => {
    const f = champ.files[0];
    champ.value = '';
    if (!f) return;
    let nouveau;
    try {
      nouveau = D.valider(JSON.parse(await f.text()));
    } catch (e) {
      ouvrir('Fichier non reconnu', el('p', null, 'Ce fichier n’est pas une sauvegarde valide de Paliers. Vos données n’ont pas changé.'));
      return;
    }
    const nb = Object.keys(nouveau.jours).filter(j => C.totalDu(nouveau, j) !== null).length;
    ouvrir('Restaurer cette sauvegarde?',
      el('p', null, 'Elle contient ' + pl(nb, 'jour rempli', 'jours remplis') + ', depuis le ' + jourLong(nouveau.creeLe) + '.'),
      etat && el('p', null, 'Elle remplacera les données actuelles de cet appareil.'),
      bouton('Restaurer', () => {
        etat = nouveau; annulation = null; moisAffiche = null; onglet = 'accueil';
        enregistrer(); feuille.close(); rendre();
      }, 'plein'));
  });
  return el('label', { class: 'bouton' }, 'Restaurer une sauvegarde', champ);
}

// ---------- Premier lancement ----------

function ecranDebut() {
  const surIphone = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const installee = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  const heureDerniere = el('input', { type: 'time', value: champHeureTs(maintenant()) });
  const rangDerniere = el('label', { class: 'rang', hidden: true }, 'Heure de la dernière', heureDerniere);
  const depart = pasAPas(10, 1, 99, 'Cigarettes par jour');
  const deja = pasAPas(0, 0, 99, 'Cigarettes déjà fumées aujourd’hui', v => { rangDerniere.hidden = v === 0; });
  const debut = el('input', { type: 'time', value: '07:00' });
  const fin = el('input', { type: 'time', value: '23:00' });
  const erreur = el('p', { class: 'erreur', role: 'alert' });

  const commencer = () => {
    const periode = C.periodeDeHeures(debut.value, fin.value);
    if (!periode) { erreur.textContent = MSG_PERIODE; return; }
    const jour = aujourdhui();
    const nouveau = D.nouvelEtat({ jour, depart: depart.lire(), debut: periode.debut, fin: periode.fin });
    if (deja.lire() > 0) {
      const ts = C.tsDeHeure(jour, heureDerniere.value);
      if (ts === null || ts > maintenant()) { erreur.textContent = 'L’heure de la dernière cigarette doit être déjà passée.'; return; }
      D.noterCigarette(nouveau, ts);
      nouveau.jours[jour].sans = deja.lire() - 1;
    }
    etat = nouveau;
    enregistrer();
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    rendre();
    scrollTo(0, 0);
  };

  const formulaire = el('div', { class: 'pile' },
    el('section', { class: 'carte pile' },
      el('div', null, el('h2', null, 'Combien fumez-vous par jour, en ce moment?'), el('p', { class: 'note' }, 'Ce sera votre premier palier.')), depart),
    el('section', { class: 'carte pile' },
      el('h2', null, 'Et aujourd’hui, combien jusqu’ici?'), deja, rangDerniere),
    el('section', { class: 'carte pile' },
      el('div', null, el('h2', null, 'Votre journée habituelle'), el('p', { class: 'note' }, 'Vos cigarettes seront étalées entre ces heures. Vous pourrez les régler jour par jour.')),
      el('label', { class: 'rang' }, 'Début', debut), el('label', { class: 'rang' }, 'Fin', fin)),
    erreur,
    bouton('Commencer', commencer, 'plein'),
    boutonRestaurer());

  return [
    el('header', null, el('h1', null, 'Paliers'), el('p', { class: 'note' }, 'Une limite par jour, que vous baissez à votre rythme.')),
    probleme === 'illisible' && el('p', { class: 'erreur' }, 'Vos données n’ont pas pu être lues. Si vous avez une sauvegarde, restaurez-la au bas de cette page.'),
    surIphone && !installee
      ? [el('section', { class: 'carte pile' }, el('h2', null, 'D’abord, installez l’app'),
          el('ol', { class: 'etapes' },
            el('li', null, 'Dans Safari, touchez le bouton Partager.'),
            el('li', null, 'Choisissez « Sur l’écran d’accueil ».'),
            el('li', null, 'Ouvrez Paliers avec sa nouvelle icône.')),
          el('p', { class: 'note' }, 'Commencez dans l’app installée : ce que vous notez ici, dans Safari, n’y serait pas transféré.')),
        el('details', null, el('summary', null, 'Continuer dans Safari quand même'), formulaire)]
      : formulaire
  ];
}

// ---------- Affichage ----------

const ONGLETS = [
  ['accueil', 'Aujourd’hui', 'M12 7v5l3.5 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', ecranAccueil],
  ['progres', 'Progrès', 'M4 5h4v14M8 9h4v10M12 13h4v6M16 16h4v3H4V5', ecranProgres],
  ['historique', 'Historique', 'M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1ZM4 10h16M8 3v4M16 3v4', ecranHistorique],
  ['reglages', 'Réglages', 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM9 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z', ecranReglages]
];

function aller(nom) {
  onglet = nom;
  annulation = null;
  if (nom === 'historique') moisAffiche = null;
  rendre();
  scrollTo(0, 0);
}

function rendre() {
  const foyer = document.activeElement && document.activeElement.id;
  vivant = null;
  const contenu = etat ? ONGLETS.find(o => o[0] === onglet)[3]() : ecranDebut();
  ecran.replaceChildren(...contenu.flat(Infinity).filter(Boolean));
  barre.hidden = !etat;
  barre.replaceChildren(...ONGLETS.map(([nom, texte, trace]) => el('button', {
    type: 'button', id: 'o-' + nom, 'aria-current': nom === onglet ? 'page' : null, click: () => aller(nom)
  }, svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { d: trace })), texte)));
  if (foyer && !feuille.open && $(foyer)) $(foyer).focus({ preventScroll: true });
}

function battre() {
  if (document.hidden || !etat) return;
  if (annulation && Date.now() > annulation.fin) { annulation = null; if (onglet === 'accueil') rendre(); }
  if (onglet !== 'accueil' || !vivant) return;
  if (vivant.jour !== aujourdhui() || vivant.etat !== C.prochaine(etat, maintenant()).etat) rendre();
  else vivant.maj();
}

function reprendre() {
  if (document.hidden) return;
  relire();
  if (feuille.open) return; // ne pas effacer une saisie en cours
  if (onglet === 'accueil' || onglet === 'progres') rendre();
}

relire();
if (probleme === 'copie') { enregistrer(); alerter('La dernière modification n’a pas pu être lue. La version précédente a été reprise.'); }
if (probleme === 'stockage') alerter('Le stockage est bloqué dans ce navigateur : rien ne sera conservé.');
rendre();
setInterval(battre, 1000);
document.addEventListener('visibilitychange', reprendre);
window.addEventListener('storage', ev => {
  if (ev.key === D.CLE && ev.newValue === null) { if (feuille.open) feuille.close(); repartir(); } // tout effacé dans une autre fenêtre
  else reprendre();
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
