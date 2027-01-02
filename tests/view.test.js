const test = require('node:test'), assert = require('node:assert/strict');
const { calc, noyau } = require('../view.js');
const RECT = { x: 0, y: 0, w: 1000, h: 1500 }, W = 400, H = 700;

// Banc d'essai : journal des appels, horloge d'animation à la main.
function banc({ calme = true, refuse = false } = {}) {
  const log = [], vues = []; let image = null, t = 10000;
  const h = {
    start: p => { log.push('start'); b.debut = p; return b.refuse ? false : undefined; }, move: l => { log.push('move'); b.points.push(...l); },
    end: () => log.push('end'), cancel: () => log.push('cancel'), undo: () => log.push('undo'), redo: () => log.push('redo'),
    view: (v, moving) => vues.push({ ...v, moving })
  };
  const n = noyau(h, { raf: f => { image = f; return 1; }, stop: () => { image = null; }, calme: () => calme });
  const e = (id, x, y, type = 'touch') => ({ id, x, y, type, t, pressure: 0.5 });
  const b = {
    n, log, vues, refuse, points: [],
    at: ms => { t += ms; return b; },
    down: (...a) => { n.down(e(...a)); return b; }, move: (...a) => { n.move(e(...a)); return b; },
    up: (...a) => { n.up(e(...a)); return b; }, cancel: (...a) => { n.cancel(e(...a)); return b; },
    page: (x, y) => calc.page(n.v, x, y),
    images: () => { let i = 0; while (image && i < 100) { const f = image; image = null; f(i++ * 16); } return i; },
    fin: () => { const l = log.splice(0).filter((x, i, a) => x !== 'move' || a[i - 1] !== 'move').join(' '); return l; }
  };
  n.setHome(RECT, W, H, {});
  return b;
}
const pres = (a, b, eps = 1e-6) => { for (const k of Object.keys(b)) assert.ok(Math.abs(a[k] - b[k]) < eps, `${k} : ${a[k]} ≠ ${b[k]}`); };
// Zoom franc : doigts à ±50 du centre, écartés d'un facteur f.
const zoom = (b, f, x = 200, y = 350) => b.down(1, x - 50, y).at(20).down(2, x + 50, y).at(500).move(1, x - 50 * f, y).move(2, x + 50 * f, y).up(1, x - 50 * f, y).up(2, x + 50 * f, y);

test('accueil : la page entière, centrée dans la zone libre du HUD', () => {
  const c = calc.cadre(RECT, 844, 390, { top: 60, bottom: 70, left: 50, right: 50 }), { k, x, y } = c.home;
  assert.equal(k, 260 / 1500); pres({ h: y, b: y + 1500 * k, m: x + 500 * k }, { h: 60, b: 320, m: 422 });
});
test('un doigt dessine, en unités de page, avec la position du lever', () => {
  const b = banc(); b.down(1, 100, 200); pres(b.debut, { x: (100 - b.n.v.x) / 0.4, y: (200 - b.n.v.y) / 0.4, pressure: 0.5 });
  assert.equal(b.debut.type, 'touch');
  b.at(16).move(1, 120, 210).at(16).up(1, 130, 220);
  assert.equal(b.fin(), 'start move end'); pres(b.points.at(-1), b.page(130, 220)); assert.equal(b.vues.length, 1);
});
test('événements groupés : tous les points passent', () => {
  const b = banc(); b.down(1, 100, 100);
  b.n.move({ id: 1, type: 'touch', x: 130, y: 100, t: 1 }, [110, 120, 130].map(x => ({ id: 1, type: 'touch', x, y: 100, t: 1, pressure: 0 })));
  assert.equal(b.points.length, 3);
});
test('pincer et déplacer : les points de la feuille restent sous les deux doigts', () => {
  const b = banc(); b.down(1, 150, 300).at(30).down(2, 250, 320); assert.equal(b.fin(), 'start');
  const p = b.page(150, 300), q = b.page(250, 320);
  // même direction entre les doigts, écart × 2,3 et déplacement
  b.at(16).move(1, 90, 250).move(2, 90 + 230, 250 + 46);
  pres(b.page(90, 250), p); pres(b.page(320, 296), q); assert.ok(Math.abs(b.n.zoom - 2.3) < 1e-9);
  b.at(16).move(1, 110, 230).move(2, 340, 276); pres(b.page(110, 230), p); pres(b.page(340, 276), q);
  assert.ok(b.vues.at(-1).moving); b.up(1, 110, 230); assert.equal(b.vues.at(-1).moving, false);
  const n = b.vues.length; b.move(2, 10, 10).up(2, 10, 10); assert.equal(b.vues.length, n); assert.equal(b.fin(), 'move cancel');
});
test('2e doigt tôt (temps ou distance) : zoom ; tard : ignoré, le trait continue', () => {
  let b = banc(); b.down(1, 100, 100).at(200).move(1, 160, 100).down(2, 200, 200); assert.equal(b.fin(), 'start move'); b.at(16).move(2, 212, 200); assert.equal(b.fin(), 'cancel');
  b = banc(); b.down(1, 100, 100).at(900).move(1, 106, 100).down(2, 200, 200); assert.equal(b.fin(), 'start move cancel start', 'une main posée, puis le stylet');
  b = banc(); b.down(1, 100, 100).at(300).move(1, 160, 100).down(2, 200, 200).move(2, 300, 300).move(1, 170, 100).up(2, 300, 300).move(1, 180, 100).up(1, 180, 100);
  assert.equal(b.fin(), 'start move end'); assert.equal(b.vues.length, 1);
});
test('la paume restée posée n’empêche pas le trait suivant', () => {
  const b = banc(); b.down(1, 100, 100).at(300).move(1, 160, 100).down(2, 300, 600).up(1, 160, 100).at(100).down(3, 50, 50).at(50).up(3, 50, 50);
  assert.equal(b.fin(), 'start move end start end');
});
test('après un zoom, rien ne se dessine avant que tous les doigts soient levés', () => {
  const b = banc(); b.down(1, 150, 300).down(2, 250, 300).at(400).move(2, 350, 300).up(1, 150, 300); b.fin();
  b.move(2, 100, 100); const v = b.n.v; b.at(100).down(3, 300, 100); const p = b.page(200, 100);
  b.move(3, 340, 100).move(2, 60, 100); pres(b.page(200, 100), p); assert.ok(b.n.v.k > v.k);    // le doigt reposé reprend le zoom sans saut
  b.up(2, 60, 100).up(3, 340, 100); assert.equal(b.fin(), '');
  b.at(500).down(4, 100, 100); assert.equal(b.fin(), 'start');
});
test('de 2 à 3 doigts puis 2 : aucun saut', () => {
  const b = banc(); b.down(1, 150, 300).down(2, 250, 300).at(16).move(2, 350, 300);
  let v = b.n.v; b.down(3, 200, 500); pres(b.n.v, v); b.move(3, 201, 500); assert.ok(Math.abs(b.n.v.x - v.x) < 2);
  v = b.n.v; b.up(1, 150, 300); pres(b.n.v, v); b.move(2, 351, 300); assert.ok(Math.abs(b.n.v.x - v.x) < 3);
  b.up(2, 351, 300).up(3, 201, 500); assert.equal(b.fin(), 'start cancel');
});
test('touchers brefs : 2 doigts annule, 3 rétablit, 4 rien, et la vue revient', () => {
  const b = banc(), v = b.n.v;
  b.down(1, 100, 100).at(40).down(2, 200, 100).at(40).move(2, 208, 104).up(1, 100, 100).at(20).up(2, 208, 104); assert.equal(b.fin(), 'start cancel undo');
  pres(b.n.v, v); assert.equal(b.vues.at(-1).moving, false);
  b.at(300).down(1, 100, 100).down(2, 200, 100).down(3, 300, 100).at(80).up(2, 200, 100).up(1, 100, 100).up(3, 300, 100); assert.equal(b.fin(), 'start cancel redo');
  b.at(300); for (const i of [1, 2, 3, 4]) b.down(i, i * 50, 100); for (const i of [1, 2, 3, 4]) b.up(i, i * 50, 100); assert.equal(b.fin(), 'start cancel');
});
test('pas de toucher bref après un pincement (même revenu au départ), un appui long ou un trait', () => {
  const b = banc(); b.down(1, 100, 100).down(2, 200, 100).at(50).move(2, 260, 100).at(50).move(2, 200, 100).up(1, 100, 100).up(2, 200, 100); assert.equal(b.fin(), 'start cancel');
  b.at(300).down(1, 100, 100).down(2, 200, 100).at(600).up(1, 100, 100).up(2, 200, 100); assert.equal(b.fin(), 'start cancel');
  b.at(300).down(1, 100, 100).at(50).move(1, 150, 100).down(2, 200, 100).at(50).up(1, 150, 100).up(2, 200, 100); assert.equal(b.fin(), 'start move end', 'un trait déjà franc est gardé');
});
test('pointercancel : un vrai trait est gardé, un effleurement oublié, un pincement terminé', () => {
  const b = banc(); b.down(1, 100, 100).move(1, 150, 100).cancel(1, 150, 100); assert.equal(b.fin(), 'start move end');
  b.down(1, 100, 100).cancel(1, 100, 100); assert.equal(b.fin(), 'start cancel');
  b.down(1, 150, 300).down(2, 250, 300).cancel(1, 150, 300).cancel(2, 250, 300); assert.equal(b.fin(), 'start cancel');
  b.down(1, 150, 300).down(2, 250, 300).move(2, 400, 300).cancel(1, 150, 300).cancel(2, 400, 300); assert.equal(b.fin(), 'start cancel');
  assert.equal(b.vues.at(-1).moving, false); b.down(5, 100, 100); assert.equal(b.fin(), 'start');
});
test('lever perdu : le doigt fantôme s’oublie', () => {
  const b = banc(); b.down(1, 100, 100).move(1, 150, 100); b.n.oublier(p => p.type !== 'touch'); assert.ok(b.n.vide); assert.equal(b.fin(), 'start move end');
});
test('stylet : prend la main sur la paume, qui reste ignorée', () => {
  const b = banc(); b.down(1, 300, 600).at(100).down(9, 100, 100, 'pen'); assert.equal(b.fin(), 'start cancel start');
  b.move(1, 320, 600).down(2, 350, 650).move(2, 200, 200).at(50).move(9, 150, 100, 'pen').up(9, 150, 100, 'pen'); assert.equal(b.fin(), 'move end');
  b.at(100).up(1, 320, 600).up(2, 200, 200); assert.equal(b.fin(), ''); assert.equal(b.vues.length, 1);
});
test('stylet : un doigt seul attend 2 s, deux doigts zooment ou annulent tout de suite', () => {
  const b = banc(); b.down(9, 100, 100, 'pen').up(9, 100, 100, 'pen'); b.fin();
  b.at(500).down(1, 100, 100).move(1, 200, 100).up(1, 200, 100); assert.equal(b.fin(), '');
  b.down(1, 100, 100).down(2, 200, 100).at(80).up(1, 100, 100).up(2, 200, 100); assert.equal(b.fin(), 'undo');
  zoom(b, 2); assert.ok(Math.abs(b.n.zoom - 2) < 1e-9);
  b.at(2100).down(1, 100, 100); assert.equal(b.fin(), 'start');
});
test('stylet posé juste après une paume à deux appuis : la vue revient, le trait part', () => {
  const b = banc(), v = b.n.v; b.down(1, 300, 600).down(2, 350, 600).at(50).move(2, 358, 606).at(50).down(9, 100, 100, 'pen');
  pres(b.n.v, v); assert.equal(b.vues.at(-1).moving, false); b.up(9, 100, 100, 'pen').up(1, 300, 600).up(2, 358, 606); assert.equal(b.fin(), 'start cancel start end');
});
test('trait refusé : ni move ni end, mais deux doigts zooment', () => {
  const b = banc({ refuse: true }); b.down(1, 100, 100).move(1, 150, 100).up(1, 150, 100); assert.equal(b.fin(), 'start');
  zoom(b, 2); assert.equal(b.fin(), 'start'); assert.ok(b.n.zoom > 1.9);
});
test('bornes : 0,5× à 24×, et la feuille ne se perd pas', () => {
  const b = banc(); b.n.zoomAt(100, 10, 10); assert.ok(Math.abs(b.n.zoom - 40) < 1e-9); b.n.zoomAt(1e-4); assert.ok(Math.abs(b.n.zoom - 0.5) < 1e-9);
  for (const f of [0.5, 1, 4, 24]) for (const s of [-1, 1]) {
    b.n.reset(); b.n.zoomAt(f); b.n.pas(s * 1e5, s * 1e5, 1, 0, 0); const p = b.page(200, 350);
    assert.ok(p.x >= -1e-6 && p.x <= 1000 + 1e-6 && p.y > -130 && p.y < 1630, JSON.stringify(p));
  }
});
test('zoomAt garde le point visé ; reset revient à l’accueil', () => {
  const b = banc(), p = b.page(150, 300); b.n.zoomAt(3, 150, 300); pres(b.page(150, 300), p); assert.ok(!b.n.home);
  b.n.reset(false); assert.ok(b.n.home); assert.equal(b.n.zoom, 1);
});
test('relâcher près de 1× ramène doucement à l’accueil, plus loin non', () => {
  let b = banc({ calme: false }); zoom(b, 1.08); assert.ok(!b.n.home); assert.ok(b.images() > 5); assert.ok(b.n.home);
  assert.deepEqual([b.vues.at(-2).moving, b.vues.at(-1).moving], [true, false]);
  zoom(b, 1.3); b.images(); assert.ok(Math.abs(b.n.zoom - 1.3) < 1e-9);
  b.n.reset(true); b.at(3000).down(5, 10, 10); assert.ok(b.n.home); assert.equal(b.images(), 0);      // dessiner termine le mouvement
  pres(b.debut, b.page(10, 10));
});
test('setHome pendant un zoom : même centre, même zoom relatif', () => {
  const b = banc(); b.n.zoomAt(3, 80, 200); const p = b.page(200, 350), ins = { top: 50, bottom: 70, left: 0, right: 0 };
  b.n.setHome(RECT, 800, 390, ins); assert.ok(Math.abs(b.n.zoom - 3) < 1e-9); pres(b.page(400, 185), p, 1e-6);
  b.n.setHome(RECT, W, H, {}); pres(b.page(200, 350), p, 1e-6);
  const n = b.vues.length; b.n.setHome({ ...RECT }, W, H, {}); assert.equal(b.vues.length, n);
  b.n.reset(); b.n.setHome(RECT, 800, 390, ins); assert.ok(b.n.home);
});
test('l’écran tourne au milieu d’un geste', () => {
  let b = banc(); b.down(1, 100, 100).move(1, 160, 100); b.n.setHome(RECT, 800, 390, {}); assert.equal(b.fin(), 'start move end');
  b.move(1, 300, 300).down(2, 200, 200); assert.equal(b.fin(), ''); b.up(1, 300, 300).up(2, 200, 200).down(3, 50, 50); assert.equal(b.fin(), 'start');
  b = banc(); b.down(1, 150, 300).down(2, 250, 300).move(1, 100, 300).move(2, 300, 300); b.n.setHome(RECT, 800, 390, {});
  const v = b.n.v; assert.ok(Math.abs(b.n.zoom - 2) < 1e-9); assert.equal(b.vues.at(-1).moving, false);
  b.move(1, 500, 100).move(2, 20, 20); pres(b.n.v, v); b.up(1, 500, 100).up(2, 20, 20); assert.equal(b.fin(), 'start move cancel');
});
test('souris : dessine, n’est pas comptée comme un doigt', () => {
  const b = banc(); b.down(1, 10, 10, 'mouse').at(20).down(2, 50, 50).move(1, 60, 10, 'mouse').up(1, 60, 10, 'mouse').up(2, 50, 50); assert.equal(b.fin(), 'start move end');
});
test('gestes au hasard : chaque trait est terminé une fois, chaque mouvement aussi, rien de bloqué', () => {
  let g = 7; const r = n => (g = g * 48271 % 2147483647) % n;
  for (let i = 0; i < 300; i++) {
    const b = banc({ calme: i % 2 > 0 }), bas = new Map();
    for (let j = 0; j < 60; j++) {
      b.at(r(4) ? r(40) : r(900)); const a = r(10), id = [...bas.keys()][r(bas.size || 1)], x = r(W), y = r(H);
      if (a < 3) { const k = j + 1, type = ['touch', 'touch', 'touch', 'pen', 'mouse'][r(5)]; bas.set(k, type); b.down(k, x, y, type); }
      else if (a === 9) [() => b.n.setHome(RECT, 300 + r(600), 300 + r(600), {}), () => b.n.reset(true), () => b.n.zoomAt(2, x, y), () => b.images()][r(4)]();
      else if (id) { const type = bas.get(id); if (a < 6) b.move(id, x, y, type); else { bas.delete(id); (a < 8 ? b.up : b.cancel)(id, x, y, type); } }
      assert.ok(Object.values(b.n.v).every(Number.isFinite)); assert.ok(b.n.zoom > 0.4999 && b.n.zoom < 40.0001);
    }
    for (const [id, type] of bas) b.up(id, 1, 1, type);
    b.images(); assert.ok(b.n.vide); assert.equal(b.vues.at(-1).moving, false);
    assert.match(b.fin() + ' ', /^((start (move )?(end|cancel) )|undo |redo )*$/);
    b.at(3000).down(99, 5, 5); assert.equal(b.fin(), 'start');
  }
});
test('un doigt déjà posé à côté de la feuille compte pour le zoom, sans annuler ni dessiner', () => {
  const b = banc(), e = { id: 1, x: 200, y: 720, type: 'touch', t: 10000, pressure: 0.5 };
  b.n.down(e, true); b.at(40).down(2, 200, 500).at(20).move(2, 200, 300).move(1, 200, 720).up(2, 200, 300).up(1, 200, 720);
  assert.equal(b.fin(), ''); assert.ok(b.n.zoom > 1.5, b.n.zoom);
  const c = banc(); c.n.down({ ...e, t: 10000 }, true); c.at(40).down(2, 200, 500).at(40).up(2, 200, 500).up(1, 200, 720); assert.equal(c.fin(), '');
});
test('montrer un rectangle : rien s’il se voit, sinon un déplacement, et un zoom réduit juste assez', () => {
  const c = calc.cadre(RECT, W, H, { left: 60, top: 20 }), v = { k: 1.2, x: -200, y: -300 }, tient = (w, r, m) => { const x = r.x * w.k + w.x, y = r.y * w.k + w.y; assert.ok(x >= 60 + m - 1e-6 && y >= 20 + m - 1e-6 && x + r.w * w.k <= W - m + 1e-6 && y + r.h * w.k <= H - m + 1e-6, JSON.stringify(w)); };
  assert.equal(calc.montre(v, { x: 300, y: 400, w: 50, h: 50 }, c, 8), v);
  const a = calc.montre(v, { x: 700, y: 400, w: 50, h: 50 }, c, 8); assert.equal(a.k, 1.2); pres(a, { y: -300 }); tient(a, { x: 700, y: 400, w: 50, h: 50 }, 8);
  const r = { x: 100, y: 200, w: 500, h: 100 }, b = calc.montre(v, r, c, 8); assert.ok(b.k < 1.2 && b.k > .6); tient(b, r, 8);
});
test('un nouveau cadrage peut se faire en douceur', () => {
  const b = banc({ calme: false }), k = b.n.v.k; b.vues.length = 0; b.n.setHome(RECT, W, H, { bottom: 200 }, true); assert.equal(b.n.v.k, k); assert.ok(b.images() > 10); assert.ok(b.n.home); assert.ok(b.vues[3].moving && !b.vues.at(-1).moving);
});
// Un stylet à bout en mousse est un doigt pour l'écran : rien ne le distingue de la main, sauf ce qu'ils font.
test('la main qui se pose pendant un trait ne le coupe jamais, quel que soit le moment', () => {
  for (const quand of [0, 10, 40, 90, 200, 400]) for (const type of ['touch', 'pen']) {
    const b = banc(); b.down(1, 100, 100, type); let x = 100; const v = b.n.v; let pose = false;
    for (let ms = 0; ms <= 600; ms += 10) { if (!pose && ms >= quand) { pose = true; b.down(2, 300, 500).down(3, 330, 540, type === 'pen' ? 'touch' : 'mouse'); } b.at(10).move(1, x += 4, 100, type); if (pose) b.move(2, 300 + (ms % 20 ? 1 : -1), 500); }
    b.up(1, x, 100, type).up(2, 300, 500).up(3, 330, 540, type === 'pen' ? 'touch' : 'mouse'); assert.equal(b.fin(), 'start move end', quand + ' ' + type); pres(b.n.v, v);
  }
});
test('la main reste posée : chaque trait suivant part, et la page ne bouge pas', () => {
  for (const type of ['touch', 'pen']) {
    const b = banc(), v = b.n.v; b.down(2, 300, 500).at(700); if (type === 'touch') assert.equal(b.fin(), 'start'); b.down(1, 100, 100, type).at(20).move(1, 140, 100, type).at(100).move(1, 190, 100, type).up(1, 190, 100, type); b.fin();
    for (let i = 0; i < 4; i++) { b.at(120).move(2, 302, 501).down(5, 350, 560).at(30).down(1, 100, 120, type).at(20).move(1, 145, 120, type).at(80).move(1, 180, 120, type).up(1, 180, 120, type).up(5, 350, 560); assert.match(b.fin(), /(^| )start move end$/, type + i); }
    pres(b.n.v, v);
  }
});
test('un gros contact est une main ; deux doigts zooment toujours, et le toucher à deux doigts annule', () => {
  let b = banc(); const gros = (id, x, y) => b.n.down({ id, x, y, type: 'touch', t: 10000, pressure: 0, taille: 110 });
  b.down(1, 100, 100); gros(2, 300, 500); b.at(20).move(2, 340, 540).move(1, 160, 100).up(1, 160, 100); assert.equal(b.fin(), 'start move end');
  b = banc(); zoom(b, 3); assert.ok(Math.abs(b.n.zoom - 3) < 1e-9); b = banc(); b.down(1, 100, 100).at(30).down(2, 200, 100).at(80).up(1, 100, 100).up(2, 200, 100); assert.equal(b.fin(), 'start cancel undo');
  b = banc(); b.down(1, 100, 100).at(30).down(2, 200, 100).at(20).down(3, 260, 130).at(60).up(1, 100, 100).up(2, 200, 100).up(3, 260, 130); assert.equal(b.fin(), 'start cancel redo');
});
