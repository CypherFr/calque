const test = require('node:test'), assert = require('node:assert');
const { models } = require('../models.js');
test('vingt modèles aux identifiants uniques', () => { assert.equal(models.length, 20); assert.equal(new Set(models.map(m => m.id)).size, 20); });
test('chaque trait est un seul geste, dans le cadre', () => {
  for (const m of models) for (const d of m.strokes) {
    assert.equal(d.match(/M/g).length, 1, m.id); assert.doesNotMatch(d, /NaN|undefined/);
  }
});
