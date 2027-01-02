const test = require('node:test'), assert = require('node:assert'), { join } = require('node:path'), { chromium } = require('playwright');
const { Drawing } = require('../engine.js'), { models } = require('../models.js'), { PALETTE, trait, encre, ombre } = require('../couleurs.js');

test('24 couleurs distinctes, les 12 d’origine en tête', () => {
  assert.equal(PALETTE.length, 24);
  for (const i of [0, 1]) assert.equal(new Set(PALETTE.map(c => c[i])).size, 24);
  for (const [, c] of PALETTE) assert.match(c, /^#[0-9a-f]{6}$/);
  assert.deepEqual(PALETTE.slice(0, 12).map(c => c[1]), ['#1e1e24', '#7d4a2b', '#f0b58a', '#e2302b', '#ff861c', '#ffc914',
    '#7fc442', '#1c8a4c', '#16b1c0', '#1d43d8', '#7a3dc2', '#ff6cad']);
});
test('la couleur d’un élément, et le noir sans modèle', () => {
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
test('encre, dessin ancien : les contours guidés passent devant, et seule une gomme l:1 les efface', () => {
  const d = draw(S('contour', undefined, { g: 0, n: 90 }), S('fond', undefined, { w: 60 }));
  assert.equal(encre(d, 200, 100), 'contour'); assert.equal(encre(d, 200, 125), 'fond');
  d.add(gum([200, 100])); assert.equal(encre(d, 200, 100), 'contour');
  d.add(gum([200, 100], { l: 1 })); assert.equal(encre(d, 200, 100), null);
});
test('encre, dessin nouveau : tout est à plat, et l’intérieur d’une forme compte', () => {
  const carre = [[100, 100, 300, 100, 300, 300, 100, 300]], forme = S('forme', [100, 100, 300, 100], { g: 0, v: 2, n: 90, r: carre }), d = draw(forme);
  assert.equal(encre(d, 200, 200), 'forme'); assert.equal(encre(d, 350, 200), null);
  d.add(S('fond', [100, 200, 300, 200])); assert.equal(encre(d, 200, 200), 'fond'); d.add(gum([200, 250])); assert.equal(encre(d, 200, 250), null);
  d.add({ ...forme, h: [S('dessus', [200, 250, 210, 250])] }); assert.equal(encre(d, 205, 250), 'dessus'); assert.equal(encre(d, 200, 200), 'forme');
  const troue = [...carre, [150, 150, 250, 150, 250, 250, 150, 250]]; assert.equal(encre(draw({ t: 'pot', c: 'pot', r: troue }), 200, 200), null); assert.equal(encre(draw({ t: 'pot', c: 'pot', r: troue }), 120, 200), 'pot');
});
test('ombre : plus foncée, sauf pour une couleur déjà presque noire', () => {
  const clair = c => [1, 3, 5].reduce((a, i, k) => a + parseInt(c.slice(i, i + 2), 16) * [.3, .59, .11][k], 0);
  for (const [, c] of PALETTE) { const o = ombre(c); assert.match(o, /^#[0-9a-f]{6}$/); if (clair(c) >= 62) assert.ok(clair(o) < clair(c) - 7, c + ' ' + o); else assert.ok(clair(o) > clair(c) + 15, c + ' ' + o); }
});
/* Les formes : Path2D n'existe que dans le navigateur */
test('les formes, dans Chromium', async t => {
  const b = await chromium.launch(); t.after(() => b.close());
  const p = await b.newPage(); await p.setContent('<body>');
  for (const f of ['models.js', 'couleurs.js']) await p.addScriptTag({ path: join(__dirname, '..', f) });
  await t.test('sous le doigt, la forme la plus en avant ; hors du modèle, rien', async () => {
    const [a, b, c, vide, sans] = await p.evaluate(() => { const m = { el: [{ f: '#111111', d: 'M10 10L90 10L90 90L10 90Z' }, { f: '#222222', d: 'M40 40L60 40L60 60L40 60Z' }, { c: '#333333', d: 'M40 40L60 60' }] }; return [Couleurs.zone(m, 20, 20), Couleurs.zone(m, 50, 50), Couleurs.zone(m, 45, 45), Couleurs.zone(m, 5, 5), Couleurs.zone({ strokes: [], el: [] }, 50, 50)]; });
    assert.deepEqual([a, b, c, vide, sans], ['#111111', '#222222', '#222222', null, null]);
  });
  await t.test('chaque élément est dans le cadre, assez grand, et fermé net', async () => {
    assert.deepEqual(await p.evaluate(() => MODELS.flatMap(m => m.el.flatMap((e, i) => {
      const q = document.createElementNS('http://www.w3.org/2000/svg', 'path'); q.setAttribute('d', e.d); const l = q.getTotalLength(), bad = []; if (!(l >= 7)) bad.push(`${m.id} ${i} trop petit : ${l}`);
      for (let k = 0; k <= 60; k++) { const z = q.getPointAtLength(l * k / 60); if (z.x < 1 || z.x > 99 || z.y < 1 || z.y > 99) { bad.push(`${m.id} ${i} hors du cadre`); break; } } return bad;
    }))), []);
  });
  // Chaque élément se détache de ce qu'il recouvre (ou du papier), sur une partie de son contour au moins. Écart mesuré dans OKLab, où 0 est identique et 1 va du noir au blanc.
  await t.test('chaque élément se voit, dessous et au final', async () => {
    const bad = await p.evaluate(() => {
      const lab = h => {
        const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
        const [l, m, s] = [.4122 * r + .5363 * g + .0815 * b, .2119 * r + .6807 * g + .1074 * b, .0883 * r + .2817 * g + .63 * b].map(Math.cbrt);
        return [.2105 * l + .7936 * m - .0041 * s, 1.978 * l - 2.4286 * m + .4506 * s, .0259 * l + .7828 * m - .8087 * s];
      };
      const gap = (a, b) => { const [p, q] = [lab(a), lab(b)]; return Math.hypot(...p.map((v, i) => v - q[i])); }, bad = [], g = document.createElement('canvas').getContext('2d');
      for (const m of MODELS) {
        m.el.forEach((e, i) => {
          const q = document.createElementNS('http://www.w3.org/2000/svg', 'path'), sous = { el: m.el.slice(0, i) }, P = new Path2D(e.d); q.setAttribute('d', e.d); let bien = 0, n = 0;
          for (let k = 0, l = q.getTotalLength(); k < 48; k++) {
            const a = q.getPointAtLength(l * (k + .4) / 48), b = q.getPointAtLength(l * (k + .6) / 48), h = Math.hypot(b.x - a.x, b.y - a.y) || 1;
            for (const s of [1.6, -1.6]) { const x = (a.x + b.x) / 2 - (b.y - a.y) / h * s, y = (a.y + b.y) / 2 + (b.x - a.x) / h * s; if (e.f && g.isPointInPath(P, x, y)) continue; n++; if (gap(e.f || e.c, Couleurs.zone(sous, x, y) ?? '#ffffff') >= .055) bien++; }
          }
          if (bien / n < .25) bad.push(`${m.id} ${i} noyé : ${(bien / n).toFixed(2)}`);
        });
        g.canvas.width = g.canvas.height = 600; const vus = new Uint32Array(m.el.length); g.setTransform(6, 0, 0, 6, 0, 0); g.lineCap = g.lineJoin = 'round';
        m.el.forEach((e, i) => { g.fillStyle = g.strokeStyle = `rgb(${i * 4},${i * 37 % 256},0)`; g.lineWidth = e.f ? 1.6 : e.w || 2.2; if (e.f) g.fill(new Path2D(e.d)); g.stroke(new Path2D(e.d)); });
        const d = g.getImageData(0, 0, 600, 600).data; for (let o = 0; o < d.length; o += 4) if (d[o + 3] === 255 && d[o] % 4 === 0 && d[o + 1] === d[o] / 4 * 37 % 256) vus[d[o] / 4]++; vus.forEach((n, i) => { if (n < 60) bad.push(`${m.id} ${i} caché : ${n}`); });
      }
      return bad;
    });
    assert.deepEqual(bad, []);
  });
});
test('encre : sur plusieurs calques, le plus haut qui a de l’encre là ; sa gomme ne cache pas le dessous', () => {
  const { Drawing } = require('../engine.js'), d = new Drawing(1000, 1000), s = (c, k) => ({ t: 'stylo', c, w: 40, p: [100, 100, 300, 100], ...(k ? { k } : {}) });
  d.add(s('#e2302b')); d.ajouteCalque(); d.add(s('#1d43d8', 1)); assert.equal(encre(d, 200, 100), '#1d43d8'); d.montre(1, false); assert.equal(encre(d, 200, 100), '#e2302b'); d.montre(1);
  d.add({ t: 'gomme', c: '#000000', w: 50, p: [150, 100, 250, 100], k: 1 }); assert.equal(encre(d, 200, 100), '#e2302b'); d.deplaceCalque(1, -1); assert.equal(encre(d, 120, 100), '#e2302b');
  d.add({ t: 'pot', c: '#ffc914', w: 2, r: [[0, 0, 500, 0, 500, 500, 0, 500], [180, 80, 220, 80, 220, 120, 180, 120]], k: 1 }); d.actif = 0; d.deplaceCalque(1, 1); assert.equal(encre(d, 400, 400), '#ffc914'); assert.equal(encre(d, 200, 100), '#e2302b');
});
