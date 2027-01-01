const test = require('node:test'), assert = require('node:assert'), { createHash } = require('node:crypto');
const { models } = require('../models.js'), { PALETTE } = require('../couleurs.js');
const palette = PALETTE.map(c => c[1]);
test('vingt modèles aux identifiants uniques', () => { assert.equal(models.length, 20); assert.equal(new Set(models.map(m => m.id)).size, 20); });
test('chaque trait est un seul geste, dans le cadre', () => {
  for (const m of models) for (const d of m.strokes) {
    assert.equal(d.match(/M/g).length, 1, m.id); assert.doesNotMatch(d, /NaN|undefined/);
  }
});
// Les dessins enregistrés désignent les traits par leur numéro : ni l'ordre ni la forme ne doivent bouger.
test('les traits n’ont pas changé', () => {
  const sum = createHash('sha1').update(JSON.stringify(models.map(m => [m.id, m.strokes]))).digest('hex');
  assert.equal(sum, '52bb5f8d15a6b8e66471df27d348a4130309ded6');
});
test('chaque trait a sa couleur, prise dans la palette', () => {
  for (const m of models) { assert.equal(m.ink.length, m.strokes.length, m.id); for (const c of m.ink) assert.ok(palette.includes(c), m.id + ' ' + c); }
});
test('chaque modèle a des zones bien formées, aux couleurs de la palette', () => {
  for (const m of models) {
    assert.ok(m.zones.length, m.id);
    for (const [d, c] of m.zones) { assert.match(d, /^(?:[MLCA][-\d. ]+|Z)+$/, m.id); assert.ok(palette.includes(c), m.id + ' ' + c); }
  }
});
