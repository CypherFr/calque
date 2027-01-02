const test = require('node:test'), assert = require('node:assert'), { createHash } = require('node:crypto');
const { models } = require('../models.js');
const ANCIENS = { coeur: 2, lune: 4, etoile: 5, maison: 7, poisson: 8, champignon: 8, glace: 6, fleur: 10, voilier: 6, soleil: 12, baleine: 8, lapin: 11, voiture: 11, fusee: 9, papillon: 11, arbre: 10, chat: 13, chien: 12, tortue: 13, visage: 16 };
test('au moins trente modèles aux identifiants uniques, dont les vingt d’avant, rangés par niveau', () => {
  assert.ok(models.length >= 30); assert.equal(new Set(models.map(m => m.id)).size, models.length); assert.deepEqual(models.map(m => m.niveau), models.map(m => m.niveau).sort());
  for (const [id, n] of Object.entries(ANCIENS)) assert.equal(models.find(m => m.id === id)?.avant, n, id); assert.equal(models.filter(m => m.avant).length, 20);
  for (const n of [1, 2, 3, 4]) assert.ok(models.filter(m => m.niveau === n).length >= 6, 'niveau ' + n);
});
test('chaque élément est un seul geste : une forme fermée ou un trait, avec sa couleur', () => {
  for (const m of models) {
    assert.deepEqual(m.strokes, m.el.map(e => e.d)); assert.deepEqual(m.ink, m.el.map(e => e.f || e.c)); assert.ok(m.el[0].f || m.el[1].f, m.id);
    for (const e of m.el) {
      assert.equal(e.d.match(/M/gi).length, 1, m.id); assert.doesNotMatch(e.d, /NaN|undefined/); assert.ok(!e.f !== !e.c, m.id); assert.match(e.f || e.c, /^#[0-9a-f]{6}$/, m.id);
      if (e.f) assert.match(e.d, /Z$/, m.id); if (e.w) assert.ok(e.w >= 1.2 && e.w <= 5, m.id + ' ' + e.w);
    }
  }
});
const IDS = ['coeur', 'etoile', 'lune', 'soleil', 'fleur', 'champignon', 'poisson', 'glace', 'voilier', 'chat', 'chien', 'lapin', 'panda', 'maison', 'arbre', 'voiture', 'fusee', 'gateau', 'cactus', 'baleine', 'tortue', 'papillon', 'renard', 'hibou', 'licorne', 'dragon', 'visage', 'chateau', 'montgolfiere', 'paysage'], EXPERTS = ['lanternes', 'casque', 'renardlune', 'koi', 'pagode', 'sorciere'];
// Les dessins enregistrés désignent les éléments par leur numéro : ni l'ordre ni la forme ne doivent bouger une fois en ligne.
test('les formes n’ont pas changé', () => {
  const sum = createHash('sha1').update(JSON.stringify(IDS.map(id => [id, models.find(m => m.id === id).strokes]))).digest('hex');
  assert.equal(sum, 'ce8744fd667b3651193ed9e8cf8f7772bb1547a4');
  const expert = createHash('sha1').update(JSON.stringify(EXPERTS.map(id => [id, models.find(m => m.id === id).strokes]))).digest('hex'); assert.equal(expert, '3538fc1a99f3ea58b9372d477c3df4c9e6579002');
});
