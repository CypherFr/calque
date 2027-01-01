const test = require('node:test'), assert = require('node:assert'), { join } = require('node:path'), { chromium } = require('playwright');
const { Drawing } = require('../engine.js'), { models } = require('../models.js'), { PALETTE, trait, encre } = require('../couleurs.js');

test('24 couleurs distinctes, les 12 d’origine en tête', () => {
  assert.equal(PALETTE.length, 24);
  for (const i of [0, 1]) assert.equal(new Set(PALETTE.map(c => c[i])).size, 24);
  for (const [, c] of PALETTE) assert.match(c, /^#[0-9a-f]{6}$/);
  assert.deepEqual(PALETTE.slice(0, 12).map(c => c[1]), ['#1e1e24', '#7d4a2b', '#f0b58a', '#e2302b', '#ff861c', '#ffc914',
    '#7fc442', '#1c8a4c', '#16b1c0', '#1d43d8', '#7a3dc2', '#ff6cad']);
});
test('la couleur d’un trait, et le noir sans modèle', () => {
  const heart = models.find(m => m.id === 'coeur');
  assert.equal(trait(heart, 1), heart.ink[1]); assert.equal(trait(heart, 9), '#1e1e24'); assert.equal(trait({ strokes: [] }, 0), '#1e1e24');
});

/* L'encre sous le doigt */
const S = (c, p = [100, 100, 300, 100], more) => ({ t: 'stylo', c, w: 20, p, ...more });
const gum = (p, more) => S('#000', p, { t: 'gomme', w: 40, ...more });
const draw = (...steps) => { const d = new Drawing(1000, 1400); for (const s of steps) d.add(s); return d; };
test('encre : le trait du dessus, dans son épaisseur', () => {
  const d = draw(S('rouge'), S('bleu', [200, 0, 200, 200]));
  assert.equal(encre(d, 200, 100), 'bleu'); assert.equal(encre(d, 150, 109), 'rouge'); assert.equal(encre(d, 150, 111), null);
  assert.equal(encre(draw(S('point', [50, 50])), 55, 55), 'point'); assert.equal(encre(draw(), 1, 1), null);
});
test('encre : la largeur suit les facteurs f', () => {
  const d = draw(S('a', undefined, { f: [1, 0] }));
  assert.equal(encre(d, 110, 109), 'a'); assert.equal(encre(d, 290, 109), null); assert.equal(encre(d, 200, 104), 'a'); assert.equal(encre(d, 200, 106), null);
});
test('encre : gomme, puis retouche, puis tout effacer', () => {
  const d = draw(S('a'), gum([200, 100]));
  assert.equal(encre(d, 200, 100), null); assert.equal(encre(d, 110, 100), 'a');
  d.add(S('b')); assert.equal(encre(d, 200, 100), 'b');
  d.clear(); assert.equal(encre(d, 200, 100), null);
});
test('encre : les contours guidés passent devant, et seule une gomme l:1 les efface', () => {
  const d = draw(S('contour', undefined, { g: 0, n: 90 }), S('fond', undefined, { w: 60 }));
  assert.equal(encre(d, 200, 100), 'contour'); assert.equal(encre(d, 200, 125), 'fond');
  d.add(gum([200, 100])); assert.equal(encre(d, 200, 100), 'contour');
  d.add(gum([200, 100], { l: 1 })); assert.equal(encre(d, 200, 100), null);
});
test('encre : un trait guidé mort ne se voit plus', () => {
  const dead = S('mort', undefined, { g: 0, n: 90 }), d = { visible: () => [S('fond'), dead], lines: () => [] };
  assert.equal(encre(d, 200, 100), 'fond');
});

/* Les zones : Path2D n'existe que dans le navigateur */
test('les zones, dans Chromium', async t => {
  const b = await chromium.launch(); t.after(() => b.close());
  const p = await b.newPage(); await p.setContent('<body>');
  for (const f of ['models.js', 'couleurs.js']) await p.addScriptTag({ path: join(__dirname, '..', f) });
  const at = (id, pts) => p.evaluate(([id, pts]) => pts.map(q => Couleurs.zone(MODELS.find(m => m.id === id), ...q)), [id, pts]);
  const name = l => l.map(c => c && PALETTE.find(x => x[1] === c)[0]);

  await t.test('l’intérieur de chaque objet a la bonne couleur', async () => {
    assert.deepEqual(name(await at('coeur', [[30, 35], [50, 50], [70, 35], [50, 15], [5, 90]])), ['Rouge', 'Rouge', 'Rouge', null, null]);
    assert.deepEqual(name(await at('maison', [[50, 30], [30, 75], [32, 60], [46, 70], [71, 20], [5, 5]])), ['Rouge', 'Peau', 'Bleu ciel', 'Marron', 'Orange', null]);
    assert.deepEqual(name(await at('arbre', [[50, 80], [50, 45], [33, 42], [50, 96]])), ['Marron', 'Vert clair', 'Rouge', 'Vert clair']);
    assert.deepEqual(name(await at('soleil', [[50, 40], [50, 10]])), ['Jaune', null]);
    assert.deepEqual(name(await at('visage', [[50, 12], [50, 48], [50, 73], [50, 92], [40.3, 52.4]])), ['Marron', 'Beige', 'Rouge', 'Beige', 'Chocolat']);
  });
  await t.test('sans zone, rien', async () => assert.equal(await p.evaluate(() => Couleurs.zone({ strokes: [] }, 50, 50)), null));
  await t.test('chaque zone se voit quelque part', async () => {
    assert.deepEqual(await p.evaluate(() => MODELS.flatMap(m => {
      const g = document.createElement('canvas').getContext('2d'), seen = new Set(), paths = m.zones.map(z => new Path2D(z[0]));
      for (let x = 0; x <= 100; x += .5) for (let y = 0; y <= 100; y += .5) seen.add(paths.findLastIndex(q => g.isPointInPath(q, x, y)));
      return m.zones.flatMap((z, i) => seen.has(i) ? [] : [`${m.id} ${i}`]);
    })), []);
  });
  // Des deux côtés de chaque trait : sa couleur doit se détacher de la zone (ou du blanc). Exception : un œil ou un nez plein,
  // de la couleur de son contour. Écart mesuré dans OKLab, où 0 est identique et 1 va du noir au blanc.
  await t.test('chaque trait se lit sur le blanc et sur ses zones', async () => {
    const bad = await p.evaluate(() => {
      const lab = h => {
        const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
        const [l, m, s] = [.4122 * r + .5363 * g + .0815 * b, .2119 * r + .6807 * g + .1074 * b, .0883 * r + .2817 * g + .63 * b].map(Math.cbrt);
        return [.2105 * l + .7936 * m - .0041 * s, 1.978 * l - 2.4286 * m + .4506 * s, .0259 * l + .7828 * m - .8087 * s];
      };
      const gap = (a, b) => { const [p, q] = [lab(a), lab(b)]; return Math.hypot(...p.map((v, i) => v - q[i])); }, bad = new Set();
      for (const m of MODELS) m.strokes.forEach((d, i) => {
        const e = document.createElementNS('http://www.w3.org/2000/svg', 'path'); e.setAttribute('d', d);
        if (gap(m.ink[i], '#ffffff') < .25) bad.add(`${m.id} ${i} sur le blanc`);
        for (let k = 1, l = e.getTotalLength(); k < 40; k++) {
          const a = e.getPointAtLength(l * (k - .1) / 40), b = e.getPointAtLength(l * (k + .1) / 40), h = Math.hypot(b.x - a.x, b.y - a.y) || 1;
          const sides = [1.2, -1.2].map(s => Couleurs.zone(m, (a.x + b.x) / 2 - (b.y - a.y) / h * s, (a.y + b.y) / 2 + (b.x - a.x) / h * s) ?? '#ffffff');
          const other = sides.filter(c => c !== m.ink[i]);
          if (!other.length) bad.add(`${m.id} ${i} noyé`);
          for (const c of other) if (gap(m.ink[i], c) < .12) bad.add(`${m.id} ${i} sur ${c} : ${gap(m.ink[i], c).toFixed(3)}`);
        }
      });
      return [...bad];
    });
    assert.deepEqual(bad, []);
  });
});
