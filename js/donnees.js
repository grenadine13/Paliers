// L'état de l'app : création, modifications, validation, enregistrement sur l'appareil.
import { jourDe, entreJours, COUPURE, FIN_MAX, JEUDI } from './calcul.js';

export const CLE = 'paliers:v1';
const LIMITE_MAX = 99;

const jourVide = () => ({ h: [], sans: 0, envies: 0, saisi: false, ignore: false, periode: null });

export function nouvelEtat({ jour, depart, debut, fin }) {
  return {
    app: 'paliers', version: 1, creeLe: jour, depart,
    paliers: [{ debut: jour, limite: depart }],
    heures: Array.from({ length: 7 }, () => ({ debut, fin })),
    premierJour: JEUDI,
    prixPaquet: null, parPaquet: 25, derniereSauvegarde: null,
    jours: {}
  };
}

function leJour(etat, jour) {
  if (!etat.jours[jour]) etat.jours[jour] = jourVide();
  return etat.jours[jour];
}

// ---------- Modifications ----------

export function noterCigarette(etat, ts) {
  const minute = Math.floor(ts / 60000) * 60000;
  const jour = jourDe(minute);
  const j = leJour(etat, jour);
  j.h.push(minute);
  j.h.sort((a, b) => a - b);
  j.ignore = false;
  return { jour, ts: minute };
}

export function retirerCigarette(etat, jour, ts) {
  const j = leJour(etat, jour);
  const i = j.h.indexOf(ts);
  if (i >= 0) j.h.splice(i, 1);
}

export function changerHeure(etat, jour, ancien, nouveau) {
  const j = leJour(etat, jour);
  const i = j.h.indexOf(ancien);
  if (i < 0) return;
  j.h[i] = nouveau;
  j.h.sort((a, b) => a - b);
}

export function noterEnvie(etat, ts) {
  const jour = jourDe(ts);
  leJour(etat, jour).envies++;
  return { jour };
}

export function retirerEnvie(etat, jour) {
  const j = leJour(etat, jour);
  j.envies = Math.max(0, j.envies - 1);
}

// Les heures connues sont gardées ; les plus récentes partent en premier si le total baisse.
export function fixerTotal(etat, jour, n) {
  const j = leJour(etat, jour);
  if (n < j.h.length) j.h = j.h.slice(0, n);
  j.sans = n - j.h.length;
  j.saisi = true;
  j.ignore = false;
}

export function viderJour(etat, jour) {
  const j = leJour(etat, jour);
  j.h = [];
  j.sans = 0;
  j.saisi = false;
}

export function ignorerJours(etat, jours) {
  jours.forEach(jour => { leJour(etat, jour).ignore = true; });
}

// Remplace tout changement prévu à partir de cette date.
export function changerPalier(etat, limite, debut) {
  const avant = etat.paliers.filter(p => p.debut < debut);
  if (!avant.length || avant[avant.length - 1].limite !== limite) avant.push({ debut, limite });
  etat.paliers = avant;
}

export function fixerPeriode(etat, jour, periode) {
  leJour(etat, jour).periode = periode;
}

// ---------- Validation (fichier de sauvegarde ou stockage) ----------

const entier = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
const estObjet = o => o !== null && typeof o === 'object' && !Array.isArray(o);

function exiger(ok) {
  if (!ok) throw new Error('Ce fichier n’est pas une sauvegarde valide de Paliers.');
}

function estJour(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [a, m, j] = s.split('-').map(Number);
  const d = new Date(a, m - 1, j, 12);
  return a >= 2000 && d.getMonth() === m - 1 && d.getDate() === j;
}

function lirePeriode(p) {
  exiger(estObjet(p) && entier(p.debut, COUPURE, 1439) && entier(p.fin, p.debut + 1, FIN_MAX));
  return { debut: p.debut, fin: p.fin };
}

// Reconstruit un état propre ; tout champ inconnu est laissé de côté.
export function valider(o) {
  exiger(estObjet(o) && o.app === 'paliers' && o.version === 1);
  exiger(estJour(o.creeLe) && entier(o.depart, 1, LIMITE_MAX));
  exiger(Array.isArray(o.paliers) && o.paliers.length > 0);
  exiger(Array.isArray(o.heures) && o.heures.length === 7);
  exiger(estObjet(o.jours));

  const paliers = o.paliers.map(p => {
    exiger(estObjet(p) && estJour(p.debut) && entier(p.limite, 0, LIMITE_MAX));
    return { debut: p.debut, limite: p.limite };
  });
  paliers.forEach((p, i) => exiger(i === 0 ? p.debut === o.creeLe : entreJours(paliers[i - 1].debut, p.debut) > 0));

  const jours = {};
  Object.keys(o.jours).forEach(cle => {
    const j = o.jours[cle];
    exiger(estJour(cle) && estObjet(j) && Array.isArray(j.h) && entier(j.sans, 0, 999));
    j.h.forEach(t => exiger(entier(t, 1, 8.64e15)));
    exiger(j.envies === undefined || entier(j.envies, 0, 9999));
    jours[cle] = {
      h: j.h.slice().sort((a, b) => a - b), sans: j.sans, envies: j.envies || 0,
      saisi: j.saisi === true, ignore: j.ignore === true,
      periode: j.periode ? lirePeriode(j.periode) : null
    };
  });

  const prix = o.prixPaquet;
  exiger(prix === null || prix === undefined || (Number.isFinite(prix) && prix >= 0 && prix < 1000));
  exiger(entier(o.parPaquet, 1, 200));
  exiger(o.premierJour === undefined || entier(o.premierJour, 0, 6)); // absent des premières versions
  return {
    app: 'paliers', version: 1, creeLe: o.creeLe, depart: o.depart, paliers,
    heures: o.heures.map(lirePeriode),
    premierJour: o.premierJour === undefined ? JEUDI : o.premierJour,
    prixPaquet: prix || null, parPaquet: o.parPaquet,
    derniereSauvegarde: entier(o.derniereSauvegarde, 1, 8.64e15) ? o.derniereSauvegarde : null,
    jours
  };
}

// ---------- Stockage ----------

function lire(texte) {
  try { return valider(JSON.parse(texte)); } catch (e) { return null; }
}

// probleme : null, 'copie' (données abîmées, copie précédente reprise) ou 'illisible'.
export function charger(stockage) {
  const texte = stockage.getItem(CLE);
  if (texte === null) return { etat: null, probleme: null };
  const etat = lire(texte);
  if (etat) return { etat, probleme: null };
  try { stockage.setItem(CLE + ':abime', texte); } catch (e) { /* stockage plein : on continue */ }
  const copie = lire(stockage.getItem(CLE + ':copie'));
  return copie ? { etat: copie, probleme: 'copie' } : { etat: null, probleme: 'illisible' };
}

export function enregistrer(etat, stockage) {
  try {
    const ancien = stockage.getItem(CLE);
    if (ancien !== null && lire(ancien)) stockage.setItem(CLE + ':copie', ancien);
    stockage.setItem(CLE, JSON.stringify(etat));
    return true;
  } catch (e) {
    return false;
  }
}

// Efface tout ce que l'app a enregistré, et rien d'autre : l'adresse est partagée.
export function toutEffacer(stockage) {
  try {
    [CLE + ':copie', CLE + ':abime', CLE].forEach(k => stockage.removeItem(k));
    return true;
  } catch (e) {
    return false;
  }
}
