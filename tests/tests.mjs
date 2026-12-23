// Tests de la logique. Lancer : node tests/tests.mjs
import assert from 'assert';
import * as C from '../js/calcul.js';
import * as D from '../js/donnees.js';

let reussis = 0;
const echecs = [];
function test(nom, fn) {
  try { fn(); reussis++; } catch (e) { echecs.push(nom + '\n    ' + String(e.message).split('\n').join('\n    ')); }
}
const ts = (jour, h, m) => C.horodater(jour, h * 60 + (m || 0));
const hm = t => { const d = new Date(t); return d.getHours() + 'h' + String(d.getMinutes()).padStart(2, '0'); };
const etat = (o) => D.nouvelEtat(Object.assign({ jour: '2026-12-01', depart: 6, debut: 420, fin: 1380 }, o));

// ---------- Dates ----------
test('la journée change à 4 h', () => {
  assert.strictEqual(C.jourDe(new Date(2026, 11, 24, 0, 30).getTime()), '2026-12-23');
  assert.strictEqual(C.jourDe(new Date(2026, 11, 24, 3, 59).getTime()), '2026-12-23');
  assert.strictEqual(C.jourDe(new Date(2026, 11, 24, 4, 0).getTime()), '2026-12-24');
  assert.strictEqual(C.jourDe(new Date(2027, 0, 1, 1, 0).getTime()), '2026-12-31');
});
test('la semaine va du jeudi au mercredi', () => {
  assert.strictEqual(C.debutSemaine('2026-12-23'), '2026-12-17');
  assert.strictEqual(C.debutSemaine('2026-12-24'), '2026-12-24');
  assert.strictEqual(C.debutSemaine('2026-12-17'), '2026-12-17');
});
test('la semaine peut commencer un autre jour', () => {
  assert.strictEqual(C.debutSemaine('2026-12-23', 1), '2026-12-21');
  assert.strictEqual(C.debutSemaine('2026-12-21', 1), '2026-12-21');
  assert.strictEqual(C.debutSemaine('2026-12-20', 1), '2026-12-14');
  assert.strictEqual(C.debutSemaine('2026-12-23', 0), '2026-12-20');
  assert.strictEqual(C.debutSemaine('2026-12-23', 3), '2026-12-23');
});
test('décaler traverse mois, année et changement d’heure', () => {
  assert.strictEqual(C.decaler('2026-12-31', 1), '2027-01-01');
  assert.strictEqual(C.decaler('2027-03-14', 1), '2027-03-15');
  assert.strictEqual(C.decaler('2026-11-01', -1), '2026-10-31');
  assert.strictEqual(C.entreJours('2026-10-30', '2026-11-03'), 4);
});

// ---------- Prochaine dès ----------
test('exemple de la conception : 7 h à 23 h, 6 par jour', () => {
  const e = etat(); const j = '2026-12-10';
  const heures = [];
  for (let i = 0; i < 6; i++) {
    const p = C.prochaine(e, ts(j, 6));
    assert.strictEqual(p.etat, 'attente');
    heures.push(hm(p.ts));
    D.noterCigarette(e, p.ts);
  }
  assert.deepStrictEqual(heures, ['7h00', '9h40', '12h20', '15h00', '17h40', '20h20']);
});
test('fumer en avance allonge l’attente', () => {
  const e = etat(); const j = '2026-12-10';
  D.noterCigarette(e, ts(j, 7)); D.noterCigarette(e, ts(j, 8, 30));
  assert.strictEqual(hm(C.prochaine(e, ts(j, 9)).ts), '11h24');
});
test('fumer en retard ne raccourcit pas l’attente', () => {
  const e = etat(); const j = '2026-12-10';
  D.noterCigarette(e, ts(j, 7)); D.noterCigarette(e, ts(j, 11));
  assert.strictEqual(hm(C.prochaine(e, ts(j, 11, 5)).ts), '13h40');
});
test('l’heure passée donne « maintenant »', () => {
  const e = etat(); const j = '2026-12-10';
  assert.strictEqual(C.prochaine(e, ts(j, 8)).etat, 'maintenant');
  D.noterCigarette(e, ts(j, 8));
  assert.strictEqual(C.prochaine(e, ts(j, 8, 1)).etat, 'attente');
});
test('limite atteinte : demain, au début de la période de demain', () => {
  const e = etat({ depart: 2 }); const j = '2026-12-10';
  D.fixerPeriode(e, '2026-12-11', { debut: 540, fin: 1380 });
  D.noterCigarette(e, ts(j, 7)); D.noterCigarette(e, ts(j, 9));
  const p = C.prochaine(e, ts(j, 9, 1));
  assert.strictEqual(p.etat, 'demain'); assert.strictEqual(p.ts, ts('2026-12-11', 9));
});
test('heure calculée après la fin de la période : demain', () => {
  const e = etat(); const j = '2026-12-10';
  D.noterCigarette(e, ts(j, 21));
  assert.strictEqual(C.prochaine(e, ts(j, 21, 1)).etat, 'demain');
});
test('période qui dépasse minuit', () => {
  const e = etat({ depart: 5, debut: 480, fin: 1500 }); const j = '2026-12-10';
  D.noterCigarette(e, ts(j, 20));
  assert.strictEqual(hm(C.prochaine(e, ts(j, 20, 1)).ts), '23h24');
  const minuitTrente = new Date(2026, 11, 11, 0, 30).getTime();
  D.noterCigarette(e, minuitTrente);
  assert.strictEqual(C.totalDu(e, j), 2);
  assert.strictEqual(C.totalDu(e, '2026-12-11'), null);
  assert.strictEqual(C.prochaine(e, minuitTrente + 6e4).ts, ts('2026-12-11', 8));
});
test('ajuster la journée en cours refait le calcul', () => {
  const e = etat(); const j = '2026-12-10';
  D.fixerPeriode(e, j, { debut: 600, fin: 1320 });
  assert.strictEqual(hm(C.prochaine(e, ts(j, 6)).ts), '10h00');
  D.noterCigarette(e, ts(j, 10));
  assert.strictEqual(hm(C.prochaine(e, ts(j, 10, 1)).ts), '12h00');
  assert.deepStrictEqual(C.periodeDu(e, '2026-12-11'), { debut: 420, fin: 1380 });
});
test('changer de palier en cours de journée refait le calcul', () => {
  const e = etat(); const j = '2026-12-10';
  D.noterCigarette(e, ts(j, 7)); D.noterCigarette(e, ts(j, 9, 40));
  D.changerPalier(e, 4, j);
  assert.strictEqual(hm(C.prochaine(e, ts(j, 10)).ts), '14h07');
  D.changerPalier(e, 2, j);
  assert.strictEqual(C.prochaine(e, ts(j, 10)).etat, 'demain');
});
test('cigarettes sans heure : on suit l’horaire prévu', () => {
  const e = etat(); const j = '2026-12-10';
  D.fixerTotal(e, j, 2);
  assert.strictEqual(hm(C.prochaine(e, ts(j, 7)).ts), '12h20');
});
test('palier zéro', () => {
  const e = etat(); D.changerPalier(e, 0, '2026-12-11');
  assert.strictEqual(C.prochaine(e, ts('2026-12-11', 9)).etat, 'zero');
  for (let i = 0; i < 6; i++) D.noterCigarette(e, ts('2026-12-10', 8 + i));
  const p = C.prochaine(e, ts('2026-12-10', 15));
  assert.strictEqual(p.etat, 'demain'); assert.strictEqual(p.zeroDemain, true);
});
test('changement d’heure : les heures affichées restent les bonnes', () => {
  for (const j of ['2027-03-14', '2026-11-01', '2026-10-31']) {
    const e = etat({ jour: '2026-10-01', depart: 4, debut: 480, fin: 1560 });
    assert.strictEqual(hm(C.prochaine(e, ts(j, 5)).ts), '8h00');
    const p = C.periodeDu(e, j);
    assert.strictEqual(hm(C.horodater(j, p.fin)), '2h00');
  }
});

// ---------- Statuts et bilans ----------
test('couleurs', () => {
  assert.strictEqual(C.statut(5, 6), 'vert');
  assert.strictEqual(C.statut(6, 6), 'jaune');
  assert.strictEqual(C.statut(7, 6), 'rouge');
  assert.strictEqual(C.statut(null, 6), 'vide');
  assert.strictEqual(C.statut(0, 0), 'vert');
  assert.strictEqual(C.statut(1, 0), 'rouge');
});
test('un jour vide n’est pas zéro', () => {
  const e = etat();
  assert.strictEqual(C.totalDu(e, '2026-12-05'), null);
  D.fixerTotal(e, '2026-12-05', 0);
  assert.strictEqual(C.totalDu(e, '2026-12-05'), 0);
  D.viderJour(e, '2026-12-05');
  assert.strictEqual(C.totalDu(e, '2026-12-05'), null);
  D.noterEnvie(e, ts('2026-12-06', 10));
  assert.strictEqual(C.totalDu(e, '2026-12-06'), null);
});
test('bilan : jours vides et journée en cours exclus', () => {
  const e = etat(); e.prixPaquet = 20; e.parPaquet = 20;
  D.fixerTotal(e, '2026-12-01', 4); D.fixerTotal(e, '2026-12-02', 6); D.fixerTotal(e, '2026-12-03', 8);
  D.fixerTotal(e, '2026-12-06', 0);
  D.noterCigarette(e, ts('2026-12-07', 8));
  D.noterEnvie(e, ts('2026-12-07', 9));
  const b = C.bilan(e, ts('2026-12-07', 12));
  assert.strictEqual(b.remplis, 4); assert.strictEqual(b.reussis, 3);
  assert.strictEqual(b.nonFumees, 2 + 0 - 2 + 6); assert.strictEqual(b.argent, 6); assert.strictEqual(b.envies, 1);
});
test('la couleur dépend du palier de ce jour-là', () => {
  const e = etat(); D.fixerTotal(e, '2026-12-02', 5);
  D.changerPalier(e, 3, '2026-12-05');
  assert.strictEqual(C.statutDu(e, '2026-12-02'), 'vert');
  D.fixerTotal(e, '2026-12-05', 5);
  assert.strictEqual(C.statutDu(e, '2026-12-05'), 'rouge');
});
test('moyenne et jours réussis par semaine', () => {
  const e = etat({ jour: '2026-12-10' });
  D.fixerTotal(e, '2026-12-10', 6); D.fixerTotal(e, '2026-12-12', 3); D.fixerTotal(e, '2026-12-13', 9);
  D.fixerTotal(e, '2026-12-17', 1);
  const s = C.semaines(e, ts('2026-12-17', 12), 52);
  assert.deepStrictEqual(s.map(x => x.debut), ['2026-12-10', '2026-12-17']);
  assert.strictEqual(s[0].moyenne, 6); assert.strictEqual(s[0].reussis, 2); assert.strictEqual(s[0].remplis, 3);
  assert.strictEqual(s[1].moyenne, null); assert.strictEqual(s[1].remplis, 0);
});
test('changer le début de semaine regroupe autrement, sans toucher aux jours', () => {
  const e = etat({ jour: '2026-12-10' });
  D.fixerTotal(e, '2026-12-10', 6); D.fixerTotal(e, '2026-12-13', 9); D.fixerTotal(e, '2026-12-14', 2);
  const jours = JSON.stringify(e.jours), t = ts('2026-12-17', 12);
  assert.deepStrictEqual(C.semaines(e, t, 52).map(x => [x.debut, x.remplis]), [['2026-12-10', 3], ['2026-12-17', 0]]);
  e.premierJour = 1;
  const s = C.semaines(e, t, 52);
  assert.deepStrictEqual(s.map(x => [x.debut, x.remplis]), [['2026-12-07', 2], ['2026-12-14', 1]]);
  assert.strictEqual(s[0].moyenne, 7.5);
  assert.strictEqual(JSON.stringify(e.jours), jours);
});
test('jours manquants : du plus récent au plus ancien, sans les ignorés ni aujourd’hui', () => {
  const e = etat();
  D.fixerTotal(e, '2026-12-01', 3); D.ignorerJours(e, ['2026-12-02']);
  assert.deepStrictEqual(C.joursManquants(e, ts('2026-12-05', 9)), ['2026-12-04', '2026-12-03']);
});
test('jours sans fumer : un jour vide ou une rechute arrête la série, pas le total ni le record', () => {
  const e = etat({ depart: 1 }); D.changerPalier(e, 0, '2026-12-02');
  ['02', '03', '04', '05', '07', '08'].forEach(j => D.fixerTotal(e, '2026-12-' + j, 0));
  let b = C.bilan(e, ts('2026-12-09', 10));
  assert.deepStrictEqual([b.serieZero, b.recordZero, b.totalZero], [2, 4, 6]);
  D.noterCigarette(e, ts('2026-12-09', 11));
  b = C.bilan(e, ts('2026-12-09', 12));
  assert.deepStrictEqual([b.serieZero, b.recordZero, b.totalZero], [0, 4, 6]);
});
test('info du palier', () => {
  const e = etat(); D.changerPalier(e, 5, '2026-12-05');
  D.fixerTotal(e, '2026-12-05', 5); D.fixerTotal(e, '2026-12-06', 7);
  const i = C.infoPalier(e, ts('2026-12-08', 10));
  assert.deepStrictEqual([i.limite, i.jours, i.reussis, i.remplis], [5, 4, 1, 2]);
});

// ---------- Modifications ----------
test('annuler et corriger une heure', () => {
  const e = etat(); const j = '2026-12-10';
  const t = ts(j, 12, 30); D.noterCigarette(e, t);
  D.changerHeure(e, j, t, ts(j, 12, 10));
  assert.deepStrictEqual(e.jours[j].h, [ts(j, 12, 10)]);
  D.retirerCigarette(e, j, ts(j, 12, 10));
  assert.strictEqual(C.totalDu(e, j), null);
});
test('heure saisie après minuit : reste dans la même journée', () => {
  assert.strictEqual(C.tsDeHeure('2026-12-10', '00:45'), new Date(2026, 11, 11, 0, 45).getTime());
  assert.strictEqual(C.tsDeHeure('2026-12-10', '23:10'), new Date(2026, 11, 10, 23, 10).getTime());
});
test('période saisie', () => {
  assert.deepStrictEqual(C.periodeDeHeures('07:00', '23:00'), { debut: 420, fin: 1380 });
  assert.deepStrictEqual(C.periodeDeHeures('09:00', '01:30'), { debut: 540, fin: 1530 });
  assert.strictEqual(C.periodeDeHeures('07:00', '05:00'), null);
  assert.strictEqual(C.periodeDeHeures('03:00', '23:00'), null);
  assert.strictEqual(C.periodeDeHeures('', '23:00'), null);
});
test('corriger un total garde les heures connues', () => {
  const e = etat(); const j = '2026-12-10';
  D.noterCigarette(e, ts(j, 8)); D.noterCigarette(e, ts(j, 12));
  D.fixerTotal(e, j, 5); assert.strictEqual(C.totalDu(e, j), 5); assert.strictEqual(e.jours[j].h.length, 2);
  D.fixerTotal(e, j, 1); assert.deepStrictEqual(e.jours[j].h, [ts(j, 8)]); assert.strictEqual(e.jours[j].sans, 0);
});
test('paliers : prévu demain, remplacé, monté', () => {
  const e = etat();
  D.changerPalier(e, 5, '2026-12-11');
  assert.strictEqual(C.limiteDu(e, '2026-12-10'), 6); assert.strictEqual(C.limiteDu(e, '2026-12-11'), 5);
  D.changerPalier(e, 4, '2026-12-10');
  assert.strictEqual(C.limiteDu(e, '2026-12-11'), 4);
  D.changerPalier(e, 7, '2026-12-12'); assert.strictEqual(C.limiteDu(e, '2026-12-13'), 7);
  D.changerPalier(e, 4, '2026-12-12'); assert.strictEqual(e.paliers.length, 2);
  assert.strictEqual(C.limiteDu(e, '2026-11-30'), null);
});

// ---------- Sauvegarde ----------
test('aller-retour de sauvegarde', () => {
  const e = etat(); D.noterCigarette(e, ts('2026-12-10', 8)); D.fixerPeriode(e, '2026-12-10', { debut: 500, fin: 1500 });
  assert.deepStrictEqual(D.valider(JSON.parse(JSON.stringify(e))), e);
});
test('données d’avant ce réglage : la semaine commence le jeudi', () => {
  const o = JSON.parse(JSON.stringify(etat())); delete o.premierJour;
  assert.strictEqual(D.valider(o).premierJour, 4);
  o.premierJour = 0; assert.strictEqual(D.valider(o).premierJour, 0);
});
test('fichiers refusés', () => {
  const bon = () => JSON.parse(JSON.stringify(etat()));
  const mauvais = [null, 3, [], {}, { app: 'autre' }];
  const varier = f => { const o = bon(); f(o); mauvais.push(o); };
  varier(o => { o.version = 2; });
  varier(o => { o.paliers = []; });
  varier(o => { o.paliers[0].limite = -1; });
  varier(o => { o.paliers[0].debut = '2026-13-40'; });
  varier(o => { o.heures.pop(); });
  varier(o => { o.heures[0].fin = 5000; });
  varier(o => { o.jours = { '2026-12-10': { h: ['<b>'], sans: 0 } }; });
  varier(o => { o.jours = { 'nimporte': { h: [], sans: 0 } }; });
  varier(o => { o.depart = 'dix'; });
  varier(o => { o.premierJour = 7; });
  varier(o => { o.premierJour = 'lundi'; });
  mauvais.forEach((m, i) => assert.throws(() => D.valider(m), /sauvegarde/i, 'cas ' + i));
});
test('les champs inconnus ne passent pas', () => {
  const o = JSON.parse(JSON.stringify(etat())); o.extra = '<script>'; o.jours['2026-12-02'] = { h: [], sans: 2, x: 1 };
  const v = D.valider(o);
  assert.strictEqual(v.extra, undefined); assert.strictEqual(v.jours['2026-12-02'].x, undefined);
  assert.strictEqual(C.totalDu(v, '2026-12-02'), 2);
});
function faux() {
  const m = {};
  return { m, getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } };
}
test('charger et enregistrer', () => {
  const s = faux();
  assert.deepStrictEqual(D.charger(s), { etat: null, probleme: null });
  const e = etat(); assert.strictEqual(D.enregistrer(e, s), true);
  assert.deepStrictEqual(D.charger(s).etat, e);
});
test('données abîmées : on reprend la copie et on garde l’original', () => {
  const s = faux(); const e = etat(); D.enregistrer(e, s);
  D.noterCigarette(e, ts('2026-12-10', 8)); D.enregistrer(e, s);
  s.m[D.CLE] = '{"abim';
  const r = D.charger(s);
  assert.strictEqual(r.probleme, 'copie'); assert.strictEqual(r.etat.depart, 6);
  assert.strictEqual(s.m[D.CLE + ':abime'], '{"abim');
  s.m[D.CLE + ':copie'] = 'x';
  assert.deepStrictEqual(D.charger(s), { etat: null, probleme: 'illisible' });
});
test('tout réinitialiser efface nos données, et seulement les nôtres', () => {
  const s = faux(); const e = etat(); D.enregistrer(e, s); D.enregistrer(e, s);
  s.m[D.CLE + ':abime'] = 'x'; s.m['journal:v1'] = 'autre app';
  assert.strictEqual(D.toutEffacer(s), true);
  assert.deepStrictEqual(s.m, { 'journal:v1': 'autre app' });
  assert.deepStrictEqual(D.charger(s), { etat: null, probleme: null });
  s.removeItem = () => { throw new Error('refusé'); };
  assert.strictEqual(D.toutEffacer(s), false);
});
test('stockage plein : l’échec est signalé', () => {
  const s = faux(); s.setItem = () => { throw new Error('plein'); };
  assert.strictEqual(D.enregistrer(etat(), s), false);
});

console.log(reussis + ' tests réussis, ' + echecs.length + ' échec(s)');
echecs.forEach(e => console.log('  ✗ ' + e));
if (echecs.length) process.exitCode = 1;
