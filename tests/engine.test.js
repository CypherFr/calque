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

const { couverture, contour, aimant, suit, FAIT, stars, resample, box } = require('../engine.js');
const G1 = p => ({ p, u: 1 }), score = (u, g) => couverture([resample(u, 256)], G1(g)).n, part = (u, g) => couverture([u], G1(g)).part;
const line = (x0, y0, x1, y1, n = 30, j = 0) => Array.from({ length: n }, (_, i) => [x0 + (x1 - x0) * i / (n - 1), y0 + (y1 - y0) * i / (n - 1) + (i % 2 ? j : -j)]).flat();
const ring = (r, a0 = 0, n = 60) => Array.from({ length: n + 1 }, (_, i) => [50 + r * Math.cos(a0 + i / n * 2 * Math.PI), 50 + r * Math.sin(a0 + i / n * 2 * Math.PI)]).flat();
test('repasser exactement vaut 100, dans les deux sens', () => {
  assert.equal(score(line(10, 50, 90, 50), line(10, 50, 90, 50)), 100);
  assert.equal(score(line(90, 50, 10, 50), line(10, 50, 90, 50)), 100);
});
test('un rond peut commencer n’importe où', () => assert.ok(score(ring(20, 2), ring(20)) >= 97));
test('un doigt un peu décalé reste bien noté', () => { const n = score(line(10, 52, 90, 52), line(10, 50, 90, 50)); assert.ok(n >= 70 && n < 90, n); });
test('un trait ailleurs, à moitié fait ou un simple toucher ne passe pas', () => {
  for (const u of [line(10, 70, 90, 70), line(10, 50, 45, 50), [50, 50]]) assert.ok(part(u, line(10, 50, 90, 50)) < FAIT);
});
test('gribouiller autour du guide ne rapporte pas une bonne note', () => assert.ok(score(line(10, 50, 90, 50, 120, 3), line(10, 50, 90, 50)) < 65));
test('un petit œil peut se faire d’un toucher', () => assert.ok(part([50, 50], ring(2.5)) >= FAIT));
test('étoiles', () => assert.deepEqual([95, 85, 70, 50].map(stars), [3, 3, 2, 1]));
test('annuler revient au trait guidé précédent', () => {
  const d = new Drawing(1000, 1400); d.add({ ...S(1, 1), g: 0, n: 80 }); d.add({ ...S(1, 1), g: 1, n: 90 });
  assert.equal(d.average, 85); d.undo(); assert.equal(d.guided.length, 1); assert.equal(d.average, 80);
});

// ——— Calque 2 ———
const { BRUSHES, Courbe } = require('../engine.js');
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
  const d = D(out); d.bounds(); d.undo(); assert.equal(d.bounds().x, 0);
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
const geste = (chemin, v, force = .6, tremble = () => 0) => {
  const s = { t: 'stylo', w: 26 }, a = Saisie(s, 1, force); let d = 0, t = 0;
  for (let i = 1; i < chemin.length; i++) { const [x0, y0] = chemin[i - 1], [x1, y1] = chemin[i], l = Math.hypot(x1 - x0, y1 - y0); for (; d <= l; d += v / 120, t += 1000 / 120) { a.prend({ x: x0 + (x1 - x0) * d / l, y: y0 + (y1 - y0) * d / l + tremble(t), t, type: 'touch' }); a.refais(); } d -= l; }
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
test('le lissage efface le tremblement, et 0 le laisse', () => {
  const y = f => Math.max(...geste([[0, 50], [400, 50]], 200, f, t => 2 * Math.sin(t / 25)).s.p.filter((a, i) => i % 2).map(a => Math.abs(a - 50)).slice(20, -20));
  assert.ok(y(.6) < .3, y(.6)); assert.ok(y(0) > 1.5, y(0));
});
test('le lissage ne rétrécit pas les ronds, petits ou grands', () => {
  for (const r of [6, 12, 30, 90]) for (const f of [.6, 1]) {
    const { s } = geste(Array.from({ length: 200 }, (_, i) => [200 + r * Math.cos(i / 31), 200 + r * Math.sin(i / 31)]), 120, f), R = []; for (let i = 0; i < s.p.length; i += 2) R.push(Math.hypot(s.p[i] - 200, s.p[i + 1] - 200));
    assert.ok(Math.min(...R) > r * .92 && Math.max(...R) < r * 1.05, `${r} ${f} ${Math.min(...R)} ${Math.max(...R)}`);
  }
});
test('ce qui est fixé ne bouge plus', () => {
  const s = { t: 'pinceau', w: 26 }, a = Saisie(s, 1, .6); let avant = [], n = 0;
  for (let i = 0; i < 300; i++) { a.prend({ x: i * 3, y: 100 + 40 * Math.sin(i / 12), t: i * 8, type: 'touch' }); a.refais(); assert.deepEqual(s.p.slice(0, 2 * n), avant); assert.equal(s.f.length, s.p.length / 2); n = a.sur; avant = s.p.slice(0, 2 * n); }
  assert.ok(n > 200, n); assert.ok(Math.abs(s.p.at(-2) - 897) < 1);
});
test('le bout encore provisoire reste court', () => { const { s, sur } = geste([[0, 0], [2000, 100]], 200); assert.ok(s.p.length / 2 - sur < 50); });
test('un modèle dont tous les traits sont gommés est vide', () => {
  const d = D(G(0, 80, 0, 0, 100, 0), L(30, 0, 0, 100, 0)); assert.equal(d.empty, true); d.undo(); assert.equal(d.empty, false);
});
test('arc-en-ciel : part de la couleur choisie et fait un tour en 700 unités', () => {
  assert.match(arcenciel('#ff0000', 0), /^#f6282/); assert.equal(arcenciel('#ff0000', 700), arcenciel('#ff0000', 0)); assert.match(arcenciel('#ff0000', 234), /^#28f62/);
});

test('un trait du modèle se fait en plusieurs morceaux, et rien n’est jamais retiré', () => {
  const guide = line(0, 50, 100, 50), d = new Drawing(100, 100); d.guides = () => [G1(guide)];
  const L = (a, b, y = 50) => ({ t: 'stylo', c: '#000', w: 3, p: line(a, y, b, y), g: 0, v: 2 });
  assert.deepEqual([d.suivi(0).part, d.suivi(0).ou], [0, [0, 50]]);
  d.add(L(0, 40)); let s = d.suivi(0); assert.ok(s.part > .35 && s.part < .55, s.part); assert.ok(s.ou[0] > 40 && s.ou[0] < 50); assert.equal(s.reste.length, 1); assert.ok(Math.abs(s.reste[0][0] - 42) < 3 && s.reste[0][1] === 100, s.reste); assert.equal(d.next(1), 0);
  d.add(L(45, 100)); s = d.suivi(0); assert.ok(s.part >= FAIT); assert.ok(s.n > 90, s.n);
  Object.assign(d.steps[1], { n: s.n, m: 1 }); d.steps = d.steps.slice(); assert.equal(d.next(1), -1); assert.equal(d.average, s.n);
  d.add({ t: 'gomme', c: '#000', w: 10, p: line(60, 50, 100, 50), l: 1 }); assert.equal(d.next(1), 0); assert.ok(d.suivi(0).ou[0] > 50);      // seul le bout gommé est à refaire
  d.add(L(50, 100)); assert.equal(d.next(1), -1);
});
test('suit : un trait ailleurs est un dessin à part', () => {
  const g = G1(line(0, 50, 100, 50)); assert.equal(suit(line(20, 52, 60, 52), g), true); assert.equal(suit(line(20, 80, 60, 80), g), false); assert.equal(suit(line(50, 50, 50, 90), g), false);
});

/* ---------- Version 4 : des formes qui se remplissent ---------- */
const { readFileSync } = require('node:fs'), V3 = JSON.parse(readFileSync(require('node:path').join(__dirname, 'dessins-v3.json'), 'utf8'));
const trait = (p, more) => ({ t: 'stylo', c: '#e2302b', w: 1.6, p, ...more });
// Un dessin dont le modèle est fait de ces formes ; arc : un morceau du rond, de a à b (en tours), décalé de e.
const modele = (...formes) => { const d = new Drawing(100, 100), g = formes.map(p => ({ p, u: 1, plein: true })); d.guides = () => g; return d; };
const arc = (a, b, r = 30, e = 0, n = 60) => Array.from({ length: n + 1 }, (_, i) => { const t = (a + (b - a) * i / n) * 2 * Math.PI, q = r + e * Math.sin(3 * t); return [50 + q * Math.cos(t), 50 + q * Math.sin(t)]; }).flat();
const aire = p => { let a = 0; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length; a += p[i] * p[j + 1] - p[j] * p[i + 1]; } return Math.abs(a / 2); };
const loin = (q, p) => { let m = 0; for (let i = 0; i < q.length; i += 2) { let d = Infinity; for (let j = 0; j < p.length; j += 2) d = Math.min(d, Math.hypot(q[i] - p[j], q[i + 1] - p[j + 1])); m = Math.max(m, d); } return m; };
test('une forme se remplit dès qu’elle est fermée, et annuler retire le remplissage avec son trait', () => {
  const d = modele(arc(0, 1)), s = trait(arc(0, 1, 30, 1)); const { fini, n } = d.suivre(s, 0);
  assert.ok(fini); assert.deepEqual([s.g, s.v, s.m, s.n], [0, 2, 1, n]); assert.equal(s.r.length, 1); assert.equal(d.next(1), -1);
  assert.ok(loin(s.r[0], resample(s.p, 400)) < .6, 'le remplissage quitte l’encre'); assert.ok(Math.abs(aire(s.r[0]) / (Math.PI * 900) - 1) < .05);
  d.undo(); assert.equal(d.next(1), 0); assert.equal(d.visible().length, 0); d.redo(); assert.equal(d.next(1), -1);
});
test('en morceaux, dans un sens puis dans l’autre, à partir de n’importe où', () => {
  const d = modele(arc(0, 1)), a = trait(arc(.3, .7)), b = trait(arc(.3, -.05)), c = trait(arc(.68, .97));
  assert.equal(d.suivre(a, 0).fini, false); assert.equal(a.r, undefined); assert.equal(d.suivre(b, 0).fini, false); assert.ok(d.suivre(c, 0).fini);
  assert.ok(Math.abs(aire(c.r[0]) / (Math.PI * 900) - 1) < .05); assert.equal(d.visible().length, 3);
});
test('une forme encore ouverte ne se remplit pas', () => {
  const d = modele(arc(0, 1)), { fini, part, ou, reste } = d.suivre(trait(arc(0, .88)), 0); assert.ok(part > FAIT); assert.equal(fini, false); assert.equal(reste.length, 1);
  assert.ok(Math.hypot(ou[0] - 50 - 30 * Math.cos(.88 * 2 * Math.PI), ou[1] - 50 - 30 * Math.sin(.88 * 2 * Math.PI)) < 3, 'on reprend où le doigt s’est arrêté');
});
test('le bout qui manque suit le guide, et rejoint l’encre en douceur', () => {
  const d = modele(arc(0, 1)), s = trait(arc(0, .96, 32)); assert.ok(d.suivre(s, 0).fini); const r = s.r[0]; let saut = 0;
  for (let i = 0; i < r.length; i += 2) { const q = Math.hypot(r[i] - 50, r[i + 1] - 50); assert.ok(q > 30 && q < 33.5, q); const j = (i + 2) % r.length; saut = Math.max(saut, Math.abs(q - Math.hypot(r[j] - 50, r[j + 1] - 50))); } assert.ok(saut < 1, saut);
});
test('sur une forme étroite, un seul bord ne suffit pas', () => {
  const fin = [...line(10, 48, 90, 48), ...line(90, 52, 10, 52), 10, 48], d = modele(fin); const { part, fini } = d.suivre(trait(line(10, 48, 90, 48)), 0); assert.equal(fini, false); assert.ok(part < .7, part);
  assert.ok(d.suivre(trait(line(10, 52, 90, 52)), 0).fini);
});
test('dépasser un coin ne laisse pas de blanc dans la pointe', () => {
  const tri = [...line(20, 80, 50, 20), ...line(50, 20, 80, 80), ...line(80, 80, 20, 80)], d = modele(tri), s = trait([...line(20, 80, 52, 16), ...line(52, 16, 80, 80), ...line(80, 80, 20, 80)]);
  d.suivre(s, 0); assert.ok(Math.min(...s.r[0].filter((_, i) => i % 2)) < 17);
});
test('un petit œil se fait d’un toucher', () => { const d = modele(arc(0, 1, 2)), s = trait([50, 50]); assert.ok(d.suivre(s, 0).fini); assert.ok(aire(s.r[0]) > 12); });
test('une forme gommée puis refaite repose dessus celles qui la suivaient', () => {
  const d = modele(arc(0, 1), arc(0, 1, 8)), tete = trait(arc(0, 1)), nez = trait(arc(0, 1, 8), { c: '#1d43d8' }); d.suivre(tete, 0); d.suivre(nez, 1); assert.equal(d.next(2), -1);
  d.add({ t: 'gomme', c: '#000', w: 6, l: 1, p: arc(0, .5) }); assert.equal(d.next(2), 0);
  const refait = trait(arc(0, 1)); assert.ok(d.suivre(refait, 0).fini); assert.equal(d.next(2), -1); assert.equal(refait.h.length, 1); assert.deepEqual([refait.h[0].c, refait.h[0].g], ['#1d43d8', undefined]); assert.deepEqual(refait.h[0].r, nez.r);
});
test('refaire une forme repose aussi celles qui reposent sur les suivantes, et laisse les autres', () => {
  const ici = (x, r) => arc(0, 1, r).map((a, i) => i % 2 ? a : a + x), d = modele(ici(-15, 12), ici(0, 12), ici(8, 3), ici(35, 8)); for (let g = 0; g < 4; g++) d.suivre(trait(ici([-15, 0, 8, 35][g], [12, 12, 3, 8][g])), g);
  d.add({ t: 'gomme', c: '#000', w: 3, l: 1, p: arc(.2, .8, 12).map((a, i) => i % 2 ? a : a - 15) }); assert.equal(d.next(4), 0); const s = trait(ici(-15, 12)); assert.ok(d.suivre(s, 0).fini); assert.equal(s.h.length, 2);
});
test('le remplissage est peint sous le trait ; box le compte', () => {
  const c = fakeCtx(), s = { ...trait([0, 0, 10, 0, 10, 10]), g: 0, r: [[0, 0, 40, 0, 40, 40]] }; c.closePath = () => c.log.push(['closePath']); drawStroke(c, s);
  const k = c.log.map(l => l[0]); assert.ok(k.indexOf('fill') >= 0 && k.indexOf('fill') < k.indexOf('stroke')); assert.deepEqual(c.log.find(l => l[0] === 'fill'), ['fill', 'nonzero']); assert.equal(box(s).x1, 40);
});
test('l’aide attire en travers, de moins en moins, jamais le long, et sans saut', () => {
  const a = aimant({ p: line(10, 50, 90, 50), u: 1 }), f = y => a(50, 50 + y)[1] - 50;
  assert.ok(Math.abs(f(.5) - .25) < .05, f(.5)); assert.equal(f(7), 7); assert.ok(f(5) > 4.5); assert.ok(Math.abs(a(50.3, 52)[0] - 50.3) < 1e-9); assert.ok(a(88, 52)[0] === 88);
  for (let y = -8, avant = f(-8.05); y <= 8; y += .05) { const v = f(y); assert.ok(v > avant - 1e-9 && v - avant < .15, y + ' ' + (v - avant)); avant = v; }
  const coin = aimant({ p: [...line(10, 10, 50, 50), ...line(50, 50, 90, 10)], u: 1 }); let p = coin(44, 46);      // en coupant le coin, d'un bord à l'autre
  for (let x = 44.1; x <= 56; x += .1) { const q = coin(x, 46); assert.ok(Math.hypot(q[0] - p[0], q[1] - p[1]) < .3, x + ' ' + Math.hypot(q[0] - p[0], q[1] - p[1])); p = q; }
});
test('un vrai dessin de la version 3 est ancien, garde ses traits et sa note ; un dessin nouveau est à plat', () => {
  const d = Drawing.from(V3.chat); d.guides = () => { throw new Error('le nouveau modèle ne le concerne pas'); };
  assert.equal(d.ancien, true); assert.equal(d.guided.length, 13); assert.equal(d.average, 99); assert.equal(d.empty, false); assert.equal(Drawing.from(V3.fleur).guided.length, 4);
  d.clear(); assert.equal(d.ancien, false); d.undo(); assert.equal(d.ancien, true);
  const n = modele(arc(0, 1)); n.suivre(trait(arc(0, 1)), 0); assert.equal(n.ancien, false); assert.equal(D(S(1, 1)).ancien, false);
});
test('un morceau de forme, même sans note, est déjà un dessin ; entièrement gommé, non', () => {
  const d = modele(arc(0, 1)); d.suivre(trait(arc(0, .3)), 0); assert.equal(d.empty, false); d.add({ t: 'gomme', c: '#000', w: 8, l: 1, p: arc(0, .3) }); assert.equal(d.empty, true);
});

/* ---------- Calques ---------- */
const surCalque = (k, ...p) => ({ t: 'stylo', c: '#e2302b', w: 10, p, ...(k ? { k } : {}) });
test('calques : trois couches autour du calque actif, dans l’ordre de la pile, et non du temps', () => {
  const d = new Drawing(1000, 1000), a = surCalque(0, 1, 1), b = surCalque(1, 2, 2), c = surCalque(2, 3, 3), e = surCalque(0, 4, 4);
  d.add(a); assert.deepEqual(d.calques, [{ id: 0, vu: true }]); assert.equal(d.ajouteCalque(), 1); d.add(b); d.ajouteCalque(); d.add(c); d.add(e);
  d.actif = 1; assert.deepEqual([d.couches.sous, d.couches.ink, d.couches.lines], [[a, e], [b], [c]]); assert.deepEqual([e, b, c].map(s => d.coucheDe(s)), ['sous', 'ink', 'lines']);
  const { sous } = d.couches; d.add(surCalque(1, 5, 5)); assert.equal(d.couches.sous, sous, 'une couche inchangée garde sa liste');
  d.deplaceCalque(2, -1); assert.deepEqual(d.pile, [0, 2, 1]); assert.deepEqual(d.couches.sous, [a, e, c]); d.deplaceCalque(1, 1); assert.deepEqual(d.pile, [0, 2, 1], 'déjà en haut');
  d.montre(0, false); assert.deepEqual(d.couches.sous, [c]); assert.ok(d.bounds({ x: 50, y: 50, w: 0, h: 0 }).x <= 0);
});
test('calques : supprimer s’annule, un numéro ne resert pas, et tout est enregistré', () => {
  const d = new Drawing(1000, 1000), a = surCalque(0, 1, 1); d.add(a); d.ajouteCalque(); d.add(surCalque(1, 2, 2)); d.montre(0, false); d.oteCalque(1);
  assert.deepEqual([d.pile, d.actif, d.visible()], [[0], 0, [a]]); d.undo(); assert.deepEqual(d.pile, [0, 1]); assert.equal(d.visible().length, 2); d.redo(); assert.equal(d.ajouteCalque(), 2); d.undo(); assert.equal(d.actif, 0);
  d.undo(); const r = Drawing.from(JSON.parse(JSON.stringify(d))); assert.deepEqual(r.calques, [{ id: 0, vu: false }, { id: 1, vu: true }]); assert.equal(r.visible().length, 2);
  const seul = new Drawing(1000, 1000); seul.add(a); assert.equal('calques' in seul.toJSON(), false); d.clear(); assert.deepEqual([d.visible(), d.pile], [[], [0, 1]]);
});
test('calques : on en ajoute après un coup de gomme guidé, et un nouveau calque naît visible', () => {
  const d = new Drawing(1000, 1000); d.add(surCalque(0, 1, 1)); d.add({ t: 'gomme', c: '#000', w: 5, l: 1, p: [1, 1] }); assert.equal(d.ajouteCalque(), 1); assert.deepEqual(d.pile, [0, 1]);
  d.montre(1, false); d.undo(); assert.equal(d.ajouteCalque(), 1); assert.deepEqual(d.calques[1], { id: 1, vu: true });
});

/* ---------- Refaire, et détails au doigt ---------- */
test('refaire une forme repose aussi les traits libres, et laisse les trous', () => {
  const d = modele(arc(0, 1), arc(0, 1, 12)), gomme = (w, ...p) => d.add({ t: 'gomme', c: '#000', w, l: 1, p }); d.add(trait([40, 30, 60, 30], { c: '#00ff00' })); d.suivre(trait(arc(0, 1)), 0); d.suivre(trait(arc(0, 1, 12), { c: '#1d43d8' }), 1);
  gomme(4, 50, 50); d.add(trait([38, 68, 50, 70, 62, 68], { c: '#000000' })); d.add(trait([95, 95, 99, 99])); gomme(6, ...arc(0, .5)); assert.equal(d.next(2), 0); const s = trait(arc(0, 1)); assert.ok(d.suivre(s, 0).fini);
  assert.deepEqual(s.h.map(q => q.c), ['#1d43d8', '#000000'], 'ni le trait d’avant, ni celui qui est loin'); assert.deepEqual(s.h[0].z.map(z => z.w), [4]); assert.equal(s.h[1].z?.length ?? 0, 0);
  // Refaite une deuxième fois, elle reste sous ce qui l'a suivie ; et la suivante, refaite, repose ce qui est sur elle sans reprendre la première.
  gomme(6, ...arc(.5, 1)); const t = trait(arc(0, 1)); d.suivre(t, 0); assert.deepEqual(t.h.map(q => q.c), ['#1d43d8', '#000000']);
  gomme(3, ...arc(0, .5, 12)); assert.equal(d.next(2), 1); const u = trait(arc(0, 1, 12)); d.suivre(u, 1); assert.ok(!(u.h || []).some(q => q.r), 'la forme du dessous est repassée dessus');
});
test('un petit détail se fait avec un doigt décalé, s’il en a le droit, et le reste à la réouverture', () => {
  const dec = (p, x, y) => p.map((v, i) => v + (i % 2 ? y : x)), rond = arc(0, 1, 3.2), suit = (e, p) => { const d = modele(rond), s = trait(dec(p, 2, 2.7), e && { e }); return [d.suivre(s, 0), d, s]; };
  assert.equal(suit(0, rond)[0].fini, false); const [r, d, s] = suit(4, rond); assert.ok(r.fini); assert.ok(r.n > 50, r.n); assert.equal(s.e, 4); assert.ok(loin(s.r[0], resample(s.p, 200)) < .5, 'le remplissage suit l’encre');
  const o = Drawing.from(JSON.parse(JSON.stringify(d))); o.guides = d.guides; assert.equal(o.next(1), -1);
  assert.equal(suit(4, arc(0, .45, 3.2))[0].fini, false, 'une moitié ne suffit pas'); const grand = modele(arc(0, 1)), g = trait(arc(0, 1), { e: 2 }); grand.suivre(g, 0); assert.equal('e' in g, false);
});

test('le fond posé d’avance : sous tout, jamais annulé, jamais compté ni enregistré', () => {
  const sol = [0, 0, 100, 0, 100, 100, 0, 100, 0, 0], rond = Array.from({ length: 82 }, (_, i) => 50 + 20 * (i % 2 ? Math.sin : Math.cos)((i >> 1) / 40 * 2 * Math.PI)), f = { t: 'stylo', c: '#123456', w: 1.6, p: sol, r: [sol], g: 0, v: 2, n: 100, m: 1, fond: true };
  const d = modele(sol, rond); d.fond = () => f;
  assert.equal(d.next(2), 1); assert.ok(d.empty); assert.equal(d.canUndo, false); assert.equal(d.average, 0); d.clear(); assert.equal(d.steps.length, 0);
  d.suivre({ t: 'stylo', c: '#fff', w: 1.6, p: rond.map(v => v + 1) }, 1); assert.equal(d.next(2), -1); assert.equal(d.empty, false); assert.equal(d.visible()[0], f); assert.ok(d.average < 100, 'le fond gonfle la note');
  assert.ok(!JSON.stringify(d).includes('fond')); d.clear(); assert.deepEqual(d.visible(), [f]); assert.equal(d.next(2), 1); d.undo(); d.undo();
  d.free = true; assert.deepEqual(d.visible(), []); d.free = false; assert.deepEqual(d.visible(), [f]);
  d.add({ t: 'stylo', c: '#fff', w: 1.6, p: sol, g: 0, v: 2, n: 90, m: 1, r: [sol] }); assert.equal(d.visible().length, 1, 'un fond déjà suivi à la main reste le sien');
});
