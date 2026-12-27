const test = require('node:test'), assert = require('node:assert');
const { Drawing, drawStroke, extendStroke, fit } = require('../engine.js');
const S = (...p) => ({ t: 'feutre', c: '#000', w: 10, p });
const fakeCtx = () => { const log = []; return { log, ...Object.fromEntries(['beginPath','moveTo','lineTo','quadraticCurveTo','stroke','fill','arc','save','restore'].map(k => [k, (...a) => log.push([k, ...a])])) }; };

test('annuler puis rétablir', () => {
  const d = new Drawing(1000, 1400); d.add(S(1, 1)); d.add(S(2, 2));
  d.undo(); assert.equal(d.visible().length, 1);
  d.redo(); assert.equal(d.visible().length, 2);
});
test('un nouveau trait oublie ce qui pouvait être rétabli', () => {
  const d = new Drawing(1000, 1400); d.add(S(1, 1)); d.undo(); d.add(S(2, 2));
  assert.equal(d.canRedo, false);
});
test('annuler ou rétablir sans rien à faire est sans effet', () => {
  const d = new Drawing(1000, 1400); d.undo(); d.redo(); assert.equal(d.empty, true);
});
test('tout effacer se rattrape avec annuler', () => {
  const d = new Drawing(1000, 1400); d.add(S(1, 1)); d.clear();
  assert.equal(d.empty, true); d.undo(); assert.equal(d.empty, false);
});
test('un coup de gomme seul ne fait pas un dessin', () => {
  const d = new Drawing(1000, 1400); d.add({ ...S(1, 1), t: 'gomme' }); assert.equal(d.empty, true);
});
test('aller-retour de sauvegarde', () => {
  const d = new Drawing(1000, 1400); d.add(S(1, 1, 5, 5)); d.clear(); d.add(S(3, 3));
  const r = Drawing.from(JSON.parse(JSON.stringify(d.toJSON())));
  assert.deepEqual(r.toJSON(), d.toJSON()); assert.equal(r.visible().length, 1);
});
test('une sauvegarde abîmée donne null', () => {
  for (const x of [null, {}, { w: 1000 }, { w: 0, h: 5, s: [] }, { w: 1000, h: 1, s: 'x' }]) assert.equal(Drawing.from(x), null);
});
test('extendStroke ignore les micro-mouvements', () => {
  const s = S(10, 10); assert.equal(extendStroke(s, 10.4, 10.2), false); assert.equal(extendStroke(s, 20, 10), true);
  assert.deepEqual(s.p, [10, 10, 20, 10]);
});
test('un toucher sans glisser laisse un point', () => {
  const c = fakeCtx(); drawStroke(c, S(10, 10)); assert.ok(c.log.some(l => l[0] === 'arc' && l[3] === 5));
});
test('le trait va jusqu’au dernier point', () => {
  const c = fakeCtx(); drawStroke(c, S(0, 0, 10, 0, 20, 10));
  assert.deepEqual(c.log.filter(l => l[0] === 'lineTo').at(-1), ['lineTo', 20, 10]);
});
test('fit garde les proportions et centre', () => {
  assert.deepEqual(fit(1000, 2000, 400, 400), { w: 200, h: 400, scale: 0.2 });
});

const { score, stars, PASS } = require('../engine.js');
const line = (x0, y0, x1, y1, n = 30, j = 0) => Array.from({ length: n }, (_, i) => [x0 + (x1 - x0) * i / (n - 1), y0 + (y1 - y0) * i / (n - 1) + (i % 2 ? j : -j)]).flat();
const ring = (r, a0 = 0, n = 60) => Array.from({ length: n + 1 }, (_, i) => [50 + r * Math.cos(a0 + i / n * 2 * Math.PI), 50 + r * Math.sin(a0 + i / n * 2 * Math.PI)]).flat();
test('repasser exactement vaut 100, dans les deux sens', () => {
  assert.equal(score(line(10, 50, 90, 50), line(10, 50, 90, 50)), 100);
  assert.equal(score(line(90, 50, 10, 50), line(10, 50, 90, 50)), 100);
});
test('un rond peut commencer n’importe où', () => assert.ok(score(ring(20, 2), ring(20)) >= 97));
test('un doigt un peu décalé reste bien noté', () => { const n = score(line(10, 52, 90, 52), line(10, 50, 90, 50)); assert.ok(n >= 70 && n < 90, n); });
test('un trait ailleurs, à moitié fait ou un simple toucher ne passe pas', () => {
  for (const u of [line(10, 70, 90, 70), line(10, 50, 45, 50), [50, 50]]) assert.ok(score(u, line(10, 50, 90, 50)) < PASS);
});
test('gribouiller autour du guide ne rapporte pas une bonne note', () => assert.ok(score(line(10, 50, 90, 50, 120, 3), line(10, 50, 90, 50)) < 65));
test('un petit œil peut se faire d’un toucher', () => assert.ok(score([50, 50], ring(2.5)) >= PASS));
test('étoiles', () => assert.deepEqual([95, 85, 70, 50].map(stars), [3, 3, 2, 1]));
test('annuler revient au trait guidé précédent', () => {
  const d = new Drawing(1000, 1400); d.add({ ...S(1, 1), g: 0, n: 80 }); d.add({ ...S(1, 1), g: 1, n: 90 });
  assert.equal(d.average, 85); d.undo(); assert.equal(d.guided.length, 1); assert.equal(d.average, 80);
});
