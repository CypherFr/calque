// La bourse (pièces gagnées, achats, réglages abîmés) et le catalogue des pinceaux spéciaux.
const test = require('node:test'), assert = require('node:assert'), B = require('../boutique.js');
const E = require('../engine.js'), P = require('../pinceaux.js');
const neuve = (n = 0) => B.saine({ pieces: n });

test('ce que vaut un modèle : étoiles × 10 × niveau ; une image importée selon ses formes', () => {
  assert.equal(B.valeur(3, 1), 30); assert.equal(B.valeur(2, 4), 80); assert.equal(B.niveau({ niveau: 3, el: [] }), 3);
  for (const [n, v] of [[1, 1], [15, 1], [16, 2], [45, 3], [46, 4], [180, 4]]) assert.equal(B.niveau({ niveau: 4, importe: true, el: Array(n) }), v, n);
});
test('refinir ne rapporte que le mieux ; tout refaire, un quart', () => {
  const b = neuve(), f = (etoiles, tour = 0) => B.paie(b, 'chat', { etoiles, niveau: 2, tour });
  assert.equal(f(1), 20); assert.equal(f(1), 0); assert.equal(f(3), 40); assert.equal(f(2), 0); assert.equal(f(3, 1), 15); assert.equal(f(3, 1), 0); assert.equal(f(3, 0), 0); assert.equal(f(3, 1), 0); assert.equal(f(1, 2), 5); assert.equal(b.pieces, 80);
  B.oublie(b, 'chat'); assert.equal(f(3, 0), 15, 'dessin supprimé, puis refait'); assert.equal(f(3, 0), 0); B.oublie(b, 'inconnu'); assert.equal(b.payes.inconnu, undefined);
});
test('un modèle payé pour la première fois après un effacement ne compte pas deux fois', () => { const b = neuve(); assert.equal(B.paie(b, 'lune', { etoiles: 3, niveau: 1, tour: 4 }), 30); assert.equal(B.paie(b, 'lune', { etoiles: 3, niveau: 1, tour: 4 }), 0); });
test('acheter : pas à crédit, pas deux fois', () => { const b = neuve(100); assert.equal(B.achete(b, 'a', 120), false); assert.equal(B.achete(b, 'a', 60), true); assert.equal(B.achete(b, 'a', 10), false); assert.deepEqual([b.pieces, b.acquis], [40, ['a']]); assert.ok(b.rev > 0); });
test('une bourse abîmée repart saine', () => {
  for (const o of [null, undefined, 7, 'x', [], { pieces: -3, payes: [], acquis: 'a' }, { pieces: NaN, payes: null, acquis: null }, { pieces: '90' }]) assert.deepEqual(B.saine(o), { pieces: 0, payes: {}, acquis: [], rev: 0 });
  assert.deepEqual(B.saine({ pieces: 12.7, payes: { a: [30, 1], b: 'x', c: [NaN, 0] }, acquis: ['etoiles', 3, 'etoiles'], rev: 2 }), { pieces: 12, payes: { a: [30, 1] }, acquis: ['etoiles'], rev: 2 });
});
test('le catalogue : après les douze, prix croissants, largeurs cohérentes', () => {
  const l = E.BRUSHES.filter(b => b.prix); assert.equal(E.BRUSHES.length, 12 + l.length); assert.ok(l.length >= 12); assert.deepEqual(l.map(b => b.id), P.CATALOGUE); assert.equal(new Set(E.BRUSHES.map(b => b.id)).size, E.BRUSHES.length);
  l.forEach((b, i) => { assert.ok(b.name && b.hint && b.min < b.size && b.size < b.max, b.id); assert.ok(!i || b.prix > l[i - 1].prix, b.id); }); assert.ok(l[0].prix <= 40 && l.at(-1).prix >= 500);
});
test('le hasard est toujours le même, et les teintes restent des couleurs', () => {
  const a = P.hasard(42), b = P.hasard(42); for (let i = 0; i < 50; i++) { const v = a(); assert.equal(v, b()); assert.ok(v >= 0 && v < 1); } assert.notEqual(P.hasard(1)(), P.hasard(2)());
  for (const c of ['#000000', '#ffffff', '#e2302b', '#808080']) { const T = P.teintes(c); for (const t of [T(.5), T(-.5, 200), T.o(.3), T.v(.5), T.vive(90)]) assert.match(t, /^rgb\((\d{1,3},){2}\d{1,3}\)$/); } assert.equal(P.teintes('#e2302b')(), 'rgb(226,48,43)');
});
