const test = require('node:test'), assert = require('node:assert'); const { cote } = require('../loupe.js');
const z = { w: 374, h: 540, d: 110, top: 10, left: 10, right: 10 };
test('loupe : reste où elle est tant que le doigt est loin', () => { assert.equal(cote('gauche', { x: 300, y: 50 }, z), 'gauche'); assert.equal(cote('gauche', { x: 20, y: 400 }, z), 'gauche'); });
test('loupe : s’écarte quand le doigt approche', () => { assert.equal(cote('gauche', { x: 60, y: 100 }, z), 'droite'); assert.equal(cote('droite', { x: 320, y: 100 }, z), 'gauche'); });
test('loupe : jamais d’aller-retour pour un même point, sur toutes les largeurs', () => {
  for (const w of [304, 374, 844, 1180]) for (let x = 0; x <= w; x += 3) { const a = cote('gauche', { x, y: 60 }, { ...z, w }); assert.equal(cote(a, { x, y: 60 }, { ...z, w }), a, `${w} ${x}`); }
});
