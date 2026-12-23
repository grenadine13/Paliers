// Calculs purs : aucune lecture de l'écran ni du stockage.
// Un « jour » est une chaîne AAAA-MM-JJ. La journée change à 4 h du matin.

export const COUPURE = 4 * 60;            // minutes
export const FIN_MAX = 24 * 60 + COUPURE; // 4 h le lendemain
const MINUTE = 60000;

const deux = n => String(n).padStart(2, '0');
const cle = d => d.getFullYear() + '-' + deux(d.getMonth() + 1) + '-' + deux(d.getDate());
const morceaux = jour => jour.split('-').map(Number);

// ---------- Dates ----------

export function versDate(jour) {
  const [a, m, j] = morceaux(jour);
  return new Date(a, m - 1, j, 12);
}

export function jourDe(ts) {
  const d = new Date(ts);
  return cle(new Date(d.getFullYear(), d.getMonth(), d.getDate() - (d.getHours() * 60 < COUPURE ? 1 : 0), 12));
}

export function decaler(jour, n) {
  const [a, m, j] = morceaux(jour);
  return cle(new Date(a, m - 1, j + n, 12));
}

export function entreJours(debut, fin) {
  const utc = jour => { const [a, m, j] = morceaux(jour); return Date.UTC(a, m - 1, j); };
  return Math.round((utc(fin) - utc(debut)) / 864e5);
}

export const JEUDI = 4; // premier jour de la semaine, sauf autre choix (0 = dimanche)

export function debutSemaine(jour, premierJour = JEUDI) {
  return decaler(jour, -((versDate(jour).getDay() - premierJour + 7) % 7));
}

// Heure locale du jour, même un jour de changement d'heure. minutes peut dépasser 24 h.
export function horodater(jour, minutes) {
  const [a, m, j] = morceaux(jour);
  return new Date(a, m - 1, j, 0, minutes).getTime();
}

function minutesDe(heure) {
  const r = /^(\d{1,2}):(\d{2})/.exec(heure || '');
  if (!r || +r[1] > 23 || +r[2] > 59) return null;
  return +r[1] * 60 + +r[2];
}

// « 00:45 » appartient à la fin de la journée, pas à son début.
export function tsDeHeure(jour, heure) {
  const m = minutesDe(heure);
  return m === null ? null : horodater(jour, m < COUPURE ? m + 1440 : m);
}

export function periodeDeHeures(debut, fin) {
  const d = minutesDe(debut);
  let f = minutesDe(fin);
  if (d === null || f === null || d < COUPURE) return null;
  if (f <= d) f += 1440;
  return f > FIN_MAX ? null : { debut: d, fin: f };
}

// ---------- Lecture de l'état ----------

export function limiteDu(etat, jour) {
  let limite = null;
  etat.paliers.forEach(p => { if (p.debut <= jour) limite = p.limite; });
  return limite;
}

export function periodeDu(etat, jour) {
  const j = etat.jours[jour];
  const p = (j && j.periode) || etat.heures[versDate(jour).getDay()];
  return { debut: p.debut, fin: p.fin };
}

// null = jour vide, à ne jamais confondre avec zéro.
export function totalDu(etat, jour) {
  const j = etat.jours[jour];
  if (!j) return null;
  const n = j.h.length + j.sans;
  return n > 0 || j.saisi ? n : null;
}

export function statut(total, limite) {
  if (total === null || limite === null) return 'vide';
  if (total === 0 || total < limite) return 'vert';
  return total === limite ? 'jaune' : 'rouge';
}

export const statutDu = (etat, jour) => statut(totalDu(etat, jour), limiteDu(etat, jour));
const reussi = s => s === 'vert' || s === 'jaune';

// ---------- Prochaine dès ----------

// Rend { etat: 'maintenant' | 'attente' | 'demain' | 'zero', ts, de, ecart }
//   ts : heure de la prochaine ; de : début de l'attente (pour l'anneau) ; ecart : écart de base.
export function prochaine(etat, maintenant) {
  const jour = jourDe(maintenant);
  const limite = limiteDu(etat, jour);
  if (!limite) return { etat: 'zero', ts: null, de: null, ecart: null };

  const periode = periodeDu(etat, jour);
  const debut = horodater(jour, periode.debut);
  const fin = horodater(jour, periode.fin);
  const ecart = (fin - debut) / limite;
  const dejaNotees = totalDu(etat, jour) || 0;
  const heures = etat.jours[jour] ? etat.jours[jour].h : [];
  const derniere = heures.length ? Math.max(...heures) : null;

  if (dejaNotees < limite) {
    // À l'heure ou en retard : écart de base. En avance : le temps qui reste,
    // réparti sur ce qui reste de la limite, est plus long que l'écart de base.
    let ts = derniere === null
      ? debut + dejaNotees * ecart
      : derniere + Math.max(ecart, (fin - derniere) / (limite - dejaNotees + 1));
    ts = Math.ceil(ts / MINUTE - 1e-6) * MINUTE;
    if (ts <= fin) {
      const de = derniere === null ? ts - ecart : derniere;
      return { etat: ts <= maintenant ? 'maintenant' : 'attente', ts, de, ecart };
    }
  }

  const demain = decaler(jour, 1);
  const zeroDemain = limiteDu(etat, demain) === 0;
  return {
    etat: 'demain', zeroDemain, ecart,
    ts: horodater(demain, periodeDu(etat, demain).debut),
    de: derniere === null ? fin : derniere
  };
}

// ---------- Bilans (la journée en cours n'est jamais comptée comme terminée) ----------

function joursTermines(etat, maintenant) {
  const liste = [];
  const aujourdhui = jourDe(maintenant);
  for (let j = etat.creeLe; j < aujourdhui; j = decaler(j, 1)) liste.push(j);
  return liste;
}

export function joursManquants(etat, maintenant) {
  return joursTermines(etat, maintenant)
    .filter(j => totalDu(etat, j) === null && !(etat.jours[j] && etat.jours[j].ignore))
    .reverse();
}

export function bilan(etat, maintenant) {
  const b = { remplis: 0, reussis: 0, enMoins: 0, argent: null, envies: 0, serieZero: 0, recordZero: 0, totalZero: 0 };
  joursTermines(etat, maintenant).forEach(j => {
    const total = totalDu(etat, j);
    if (total === 0) {
      b.totalZero++;
      b.serieZero++;
      b.recordZero = Math.max(b.recordZero, b.serieZero);
    } else {
      b.serieZero = 0;
    }
    if (total === null) return;
    b.remplis++;
    if (reussi(statutDu(etat, j))) b.reussis++;
    b.enMoins += etat.depart - total;
  });
  if (totalDu(etat, jourDe(maintenant)) > 0) b.serieZero = 0;
  Object.keys(etat.jours).forEach(j => { b.envies += etat.jours[j].envies; });
  if (etat.prixPaquet) b.argent = b.enMoins * etat.prixPaquet / etat.parPaquet;
  return b;
}

// Les n dernières semaines depuis le début, la semaine en cours comprise.
export function semaines(etat, maintenant, n) {
  const aujourdhui = jourDe(maintenant);
  const liste = [];
  for (let s = debutSemaine(etat.creeLe, etat.premierJour); s <= aujourdhui; s = decaler(s, 7)) {
    const sem = { debut: s, fin: decaler(s, 6), moyenne: null, reussis: 0, remplis: 0 };
    let somme = 0;
    for (let i = 0; i < 7; i++) {
      const j = decaler(s, i);
      const total = j < aujourdhui && j >= etat.creeLe ? totalDu(etat, j) : null;
      if (total === null) continue;
      sem.remplis++;
      somme += total;
      if (reussi(statutDu(etat, j))) sem.reussis++;
    }
    if (sem.remplis) sem.moyenne = somme / sem.remplis;
    liste.push(sem);
  }
  return liste.slice(-n);
}

export function infoPalier(etat, maintenant) {
  const aujourdhui = jourDe(maintenant);
  const actuel = etat.paliers.filter(p => p.debut <= aujourdhui).pop();
  const suivant = etat.paliers.find(p => p.debut > aujourdhui) || null;
  const info = { limite: actuel.limite, depuis: actuel.debut, jours: entreJours(actuel.debut, aujourdhui) + 1, reussis: 0, remplis: 0, suivant };
  for (let j = actuel.debut; j < aujourdhui; j = decaler(j, 1)) {
    const s = statutDu(etat, j);
    if (s !== 'vide') info.remplis++;
    if (reussi(s)) info.reussis++;
  }
  return info;
}
