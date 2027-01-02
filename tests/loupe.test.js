const test = require('node:test'), assert = require('node:assert'); const { cote, grossit } = require('../loupe.js');
const z = { w: 374, h: 540, d: 110, top: 10, left: 10, right: 10 };
test('loupe : reste où elle est tant que le doigt est loin', () => { assert.equal(cote('gauche', { x: 300, y: 50 }, z), 'gauche'); assert.equal(cote('gauche', { x: 20, y: 400 }, z), 'gauche'); });
test('loupe : s’écarte quand le doigt approche', () => { assert.equal(cote('gauche', { x: 60, y: 100 }, z), 'droite'); assert.equal(cote('droite', { x: 320, y: 100 }, z), 'gauche'); });
test('loupe : jamais d’aller-retour pour un même point, sur toutes les largeurs', () => {
  for (const w of [304, 374, 844, 1180]) for (let x = 0; x <= w; x += 3) { const a = cote('gauche', { x, y: 60 }, { ...z, w }); assert.equal(cote(a, { x, y: 60 }, { ...z, w }), a, `${w} ${x}`); }
});
test('loupe : plus la page est zoomée, moins elle grossit ; le trait n’y prend jamais plus de la moitié', () => {
  assert.equal(grossit(1, 10, 121), 2); assert.equal(grossit(.5, 10, 121), 2); assert.equal(grossit(2, 10, 121), 1); assert.equal(grossit(8, 10, 121), .7); assert.equal(grossit(8, 0, 121), .7);
  for (const vue of [1, 2, 4, 14]) for (const w of [20, 60, 120]) assert.ok(grossit(vue, w, 121) * w <= 61, `${vue} ${w}`); assert.equal(grossit(14, 900, 121), .1);
});
