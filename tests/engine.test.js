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

// ——— Calque 2 ———
const { BRUSHES, Filtre, Courbe } = require('../engine.js');
const G = (g, n, ...p) => ({ ...S(...p), g, n }), E = (w, ...p) => ({ t: 'gomme', w, p }), L = (w, ...p) => ({ ...E(w, ...p), l: 1 });
const D = (...s) => { const d = new Drawing(1000, 1400); s.forEach(x => d.add(x)); return d; };
test('les douze pinceaux, dans l’ordre, avec des largeurs cohérentes', () => {
  assert.deepEqual(BRUSHES.map(b => b.id), ['stylo', 'pinceau', 'feutre', 'plume', 'crayon', 'pastel', 'surligneur', 'aquarelle', 'aerographe', 'neon', 'pointille', 'arcenciel']);
  for (const b of BRUSHES) assert.ok(b.name && b.hint && b.min > 0 && b.min < b.size && b.size < b.max, b.id);
});
test('lines : le dernier trait vivant de chaque numéro', () => {
  const a = G(0, 80, 0, 0, 100, 0), b = G(2, 60, 0, 50, 100, 50), c = G(0, 90, 0, 2, 100, 2), d = D(a, b, c);
  assert.equal(d.lines()[0], c); assert.equal(d.lines()[1], undefined); assert.equal(d.lines()[2], b);
  assert.deepEqual(d.guided, [c, b]); assert.equal(d.average, 75);
  d.undo(); assert.equal(d.lines()[0], a);
});
test('next : le premier trait qui manque, ou -1', () => {
  const d = D(); assert.equal(d.next(3), 0);
  d.add(G(0, 80, 0, 0, 100, 0)); d.add(G(2, 80, 0, 50, 100, 50)); assert.equal(d.next(3), 1);
  d.add(G(1, 80, 0, 90, 100, 90)); assert.equal(d.next(3), -1);
  d.clear(); assert.equal(d.next(3), 0); d.undo(); assert.equal(d.next(3), -1);
});
test('gomme : un trait effacé à plus de la moitié est à refaire', () => {
  const t = G(0, 80, 0, 0, 100, 0);
  assert.equal(D(t, L(20, 0, 0, 30, 0)).next(1), -1);                     // 40 % : il reste
  assert.equal(D(t, L(20, 0, 0, 45, 0)).next(1), 0);                      // 55 % : à refaire
  assert.equal(D(t, L(20, 0, 0, 20, 0), L(20, 100, 0, 75, 0)).next(1), 0); // en deux coups
  assert.equal(D(t, L(20, 0, 30, 100, 30)).next(1), -1);                  // à côté
  const d = D(t, L(20, 0, 0, 100, 0)); assert.deepEqual([d.guided.length, d.average], [0, 0]);
  d.undo(); assert.equal(d.next(1), -1); d.redo(); assert.equal(d.next(1), 0);
});
test('gomme : sans l, ou passée avant, elle épargne les traits guidés', () => {
  const t = G(0, 80, 0, 0, 100, 0);
  assert.equal(D(t, E(40, 0, 0, 100, 0)).next(1), -1); assert.equal(D(L(40, 0, 0, 100, 0), t).next(1), -1);
});
test('gomme : le dernier trait effacé ne fait pas revenir l’ancien', () => {
  assert.equal(D(G(0, 50, 0, 0, 100, 0), G(0, 90, 0, 40, 100, 40), L(20, 0, 40, 100, 40)).next(1), 0);
});
test('gomme : un simple point peut être effacé', () => assert.equal(D(G(0, 90, 50, 50), L(20, 52, 50)).next(1), 0));
test('le cache de lines suit aussi les changements directs de steps', () => {
  const d = D(G(0, 80, 0, 0, 100, 0)); assert.equal(d.next(1), -1);
  d.steps.pop(); assert.equal(d.next(1), 0); d.steps = [G(0, 70, 0, 0, 100, 0)]; assert.equal(d.average, 70);
});
test('bounds : la page et l’encre, épaisseur comprise', () => {
  assert.deepEqual(D().bounds(), { x: 0, y: 0, w: 1000, h: 1400 });
  const out = { ...S(-100, 50, 10, 50), t: 'stylo', w: 20 };
  assert.deepEqual(D(out).bounds(), { x: -110, y: 0, w: 1110, h: 1400 });
  assert.deepEqual(D(E(50, -500, 0), L(50, 0, 3000)).bounds(), { x: 0, y: 0, w: 1000, h: 1400 });
  assert.equal(D({ ...G(0, 9, -300, 10, 20, 10) }, L(40, -300, 10, 20, 10)).bounds().x, 0);   // trait guidé mort
  const d = D(out); d.bounds(); d.undo(); assert.equal(d.bounds().x, 0);
});
test('le filtre calme un tremblement lent', () => {
  const f = Filtre(1); let bruit = 0, reste = 0;
  for (let i = 0; i < 120; i++) { const j = i % 2 ? 1 : -1, q = f({ x: i * 0.5, y: j, t: i * 8 }); if (i > 20) { bruit += 1; reste += Math.abs(q.y); } }
  assert.ok(reste / bruit < 0.35, reste / bruit);
});
test('le filtre ne traîne pas derrière un geste rapide', () => {
  const f = Filtre(1); let q; for (let i = 0; i < 40; i++) q = f({ x: i * 12, y: 0, t: i * 8 });   // 1500 px/s
  assert.ok(39 * 12 - q.x < 4, 39 * 12 - q.x);
});
test('le filtre supporte des temps absents ou identiques', () => {
  for (const t of [undefined, 5]) { const f = Filtre(1); let q; for (let i = 0; i < 40; i++) q = f({ x: i * 10, y: 3, t }); assert.ok(390 - q.x < 12 && q.y === 3, q.x); }
});
test('courbe : construite peu à peu ou d’un coup, c’est la même', () => {
  const s = { ...S(...ring(300, 0, 90)), f: Array.from({ length: 91 }, (_, i) => 0.5 + i / 200) };
  const a = new Courbe(s, 2, 0.1, 30), b = new Courbe(s, 2, 0.1, 30);
  for (let n = 1; n <= 91; n++) { a.grow(n); a.tail(n); } b.grow(91);
  assert.deepEqual(a.all(91), b.all(91)); assert.ok(a.all(91).length < 91 * 4);
});
test('courbe : proche des points, du premier au dernier', () => {
  const p = ring(300, 0, 90), c = new Courbe(S(...p), 2, 0.1, 1e9).all(91), q = c.at(-1);
  assert.deepEqual([c[0].x, c[0].y, q.x, q.y], [p[0], p[1], p.at(-2), p.at(-1)]);
  for (const o of c) assert.ok(Math.abs(Math.hypot(o.x - 50, o.y - 50) - 300) < 0.6);
  assert.ok(Math.abs(q.l - 2 * Math.PI * 300) < 3, q.l);
});
test('un pinceau inconnu se dessine comme le stylo', () => {
  const [a, b] = ['stylo', 'machin'].map(t => { const c = fakeCtx(); drawStroke(c, { ...S(0, 0, 10, 0, 20, 10), t }); return c.log; });
  assert.deepEqual(a, b); assert.ok(a.length > 3);
});
test('un trait sans point ne dessine rien', () => { const c = fakeCtx(); drawStroke(c, S()); assert.ok(!c.log.some(l => /stroke|fill/.test(l[0]))); });
test('courbe : un tremblement serré s’efface, un angle franc reste', () => {
  const p = Array.from({ length: 60 }, (_, i) => [i * 4, i % 2 ? 0.5 : -0.5]).flat(), c = new Courbe({ ...S(...p), w: 30 }, 2, 0.05, 1e9).all(60);
  assert.ok(Math.max(...c.filter(o => o.x > 12 && o.x < 224).map(o => Math.abs(o.y))) < 0.1);
  const z = new Courbe(S(0, 0, 60, 80, 120, 0), 2, 0.05, 1e9).all(3); assert.ok(Math.max(...z.map(o => o.y)) >= 79.9);
});

// ——— Relecture ———
const { Saisie, arcenciel } = require('../engine.js');
// Un doigt qui suit chemin (px) à v px/s, 120 positions par seconde ; rend les points du pas et le nombre de coins marqués.
const geste = (chemin, v) => {
  const s = { t: 'stylo', w: 26 }, a = Saisie(s, 1); let d = 0, t = 0;
  for (let i = 1; i < chemin.length; i++) { const [x0, y0] = chemin[i - 1], [x1, y1] = chemin[i], l = Math.hypot(x1 - x0, y1 - y0); for (; d <= l; d += v / 120, t += 1000 / 120) a.prend({ x: x0 + (x1 - x0) * d / l, y: y0 + (y1 - y0) * d / l, t, type: 'touch' }); d -= l; }
  let coins = 0; for (let i = 2; i < s.p.length; i += 2) if (s.p[i] === s.p[i - 2] && s.p[i + 1] === s.p[i - 1]) coins++;
  return { s, coins, c: new Courbe(s, 2, 0.05, 1e9).all(s.p.length / 2), sur: a.sur };
};
test('un angle droit reste un angle droit', () => {
  for (const v of [60, 200, 600]) {
    const { c, coins } = geste([[100, 100], [300, 100], [300, 300]], v); assert.equal(coins, 1, v);
    assert.ok(Math.min(...c.map(o => Math.hypot(o.x - 300, o.y - 100))) < v / 120 + 0.1, v);
  }
});
test('une boucle, même petite, n’a pas de coin', () => {
  for (const r of [5, 12, 40]) for (const v of [60, 200, 600]) assert.equal(geste(Array.from({ length: 200 }, (_, i) => [200 + r * Math.cos(i / 20), 200 + r * Math.sin(i / 20)]), v).coins, 0, r + ' ' + v);
});
test('le bout encore provisoire reste court', () => { const { s, sur } = geste([[0, 0], [2000, 100]], 200); assert.ok(s.p.length / 2 - sur < 32); });
test('un modèle dont tous les traits sont gommés est vide', () => {
  const d = D(G(0, 80, 0, 0, 100, 0), L(30, 0, 0, 100, 0)); assert.equal(d.empty, true); d.undo(); assert.equal(d.empty, false);
});
test('arc-en-ciel : part de la couleur choisie et fait un tour en 700 unités', () => {
  assert.match(arcenciel('#ff0000', 0), /^#f6282/); assert.equal(arcenciel('#ff0000', 700), arcenciel('#ff0000', 0)); assert.match(arcenciel('#ff0000', 234), /^#28f62/);
});
