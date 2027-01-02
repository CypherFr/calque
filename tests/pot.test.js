const test = require('node:test'), assert = require('node:assert'); const Pot = require('../pot.js'), { contient } = require('../engine.js');
const feuille = (W, H, noir) => { const data = new Uint8ClampedArray(W * H * 4).fill(255); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (noir(x, y)) data.fill(0, 4 * (y * W + x), 4 * (y * W + x) + 3); return { data, width: W, height: H }; };
const dans = (r, x, y) => contient(r, x, y, 'evenodd'), cercle = (x0, y0, r, w) => (x, y) => Math.abs(Math.hypot(x - x0, y - y0) - r) < w / 2;
test('la zone va jusqu’au trait, un peu dessous, et pas au-delà', () => {
  const r = Pot.zone(feuille(200, 200, cercle(100, 100, 60, 8)), 100, 100); assert.equal(r.length, 1);
  for (let a = 0; a < 6.3; a += .1) { const at = q => dans(r, 100.5 + q * Math.cos(a), 100.5 + q * Math.sin(a)); assert.ok(at(55.5), 'liseré'); assert.ok(!at(62), 'déborde'); }
});
test('dehors : un trou à la place du cercle, et la zone dépasse les bords de l’image', () => {
  const r = Pot.zone(feuille(200, 150, cercle(100, 75, 40, 8)), 5, 5); assert.equal(r.length, 2); assert.ok(!dans(r, 100, 75)); for (const [x, y] of [[-3, -3], [202, 152], [-3, 75], [100, 153]]) assert.ok(dans(r, x, y), x + ',' + y);
});
test('un passage de moins de 4 px ne fuit pas, un plus large si ; l’échelle compte', () => {
  const mur = n => (x, y) => x >= 98 && x < 102 && !(y >= 50 && y < 50 + n);
  assert.ok(!dans(Pot.zone(feuille(200, 100, mur(3)), 20, 20), 150, 50)); assert.ok(dans(Pot.zone(feuille(200, 100, mur(9)), 20, 20), 150, 50)); assert.ok(!dans(Pot.zone(feuille(200, 100, mur(7)), 20, 20, { e: 2 }), 150, 50));
});
test('les coins aigus sont remplis, les petites taches ignorées', () => {
  const coin = (x, y) => y > 20 + x * .9 || y < 20 + x * .55 || x > 180, r = Pot.zone(feuille(200, 200, coin), 120, 105); assert.ok(dans(r, 24, 20 + 24 * .72)); assert.ok(dans(r, 178, 20 + 178 * .7));
  assert.equal(Pot.zone(feuille(100, 100, (x, y) => x > 50 && x < 53 && y > 50 && y < 53), 10, 10).length, 1); assert.equal(Pot.zone(feuille(10, 10, () => false), 20, 5), null);
});
test('un endroit étroit partout se remplit quand même', () => { const r = Pot.zone(feuille(100, 100, (x, y) => y < 40 || y > 42), 50, 41); assert.ok(dans(r, 5, 41.5) && dans(r, 95, 41.5)); assert.ok(!dans(r, 50, 60)); });
test('clos : la couleur va au fond des coins étroits, un petit trou ne fuit pas, et sans tour fermé on ne remplit rien', () => {
  const W = 200, H = 200, image = f => { const data = new Uint8ClampedArray(4 * W * H).fill(255); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (f(x, y)) data.fill(0, 4 * (y * W + x), 4 * (y * W + x) + 3); return { data, width: W, height: H }; };
  const seg = (x, y, a, b, c, d) => { const u = c - a, v = d - b, t = Math.max(0, Math.min(1, ((x - a) * u + (y - b) * v) / (u * u + v * v))); return Math.hypot(x - a - u * t, y - b - v * t); }, T = [[100, 15], [185, 180], [15, 180]];
  const tri = trou => (x, y) => T.some((p, i) => { const q = T[(i + 1) % 3]; return seg(x, y, ...p, ...q) < 3; }) && !(trou && y > 170 && x > 95 && x < 95 + trou);
  const dans = (r, x, y) => { let n = 0; for (const p of r) for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if ((p[i + 1] > y) !== (p[j + 1] > y) && x < p[j] + (p[i] - p[j]) * (y - p[j + 1]) / (p[i + 1] - p[j + 1])) n++; return n % 2 === 1; };
  for (const trou of [0, 8]) { const r = Pot.zone(image(tri(trou)), 100, 120, { e: 4, clos: true }); assert.ok(r, 'refusé, trou ' + trou); assert.ok(dans(r, 100, 27) && dans(r, 27, 174) && dans(r, 173, 174), 'coin vide, trou ' + trou); assert.ok(!dans(r, 100, 190) && !dans(r, 20, 60)); }
  assert.equal(Pot.zone(image(tri(60)), 100, 120, { e: 4, clos: true }), null);
});
