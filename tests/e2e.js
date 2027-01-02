// Parcours complets dans Chromium, en parallèle : node tests/e2e.js [dossier de captures] [parcours…]
const { chromium, devices } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const APP = path.join(__dirname, '..'), [OUT, ...ONLY] = process.argv.slice(2);
const TYPE = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', woff2: 'font/woff2' };
const { defaultBrowserType, ...iphone } = devices['iPhone 14'];
const DEBOUT = iphone, COUCHE = { ...iphone, viewport: { width: 844, height: 390 }, screen: { width: 844, height: 390 } };
const IPAD = { ...iphone, viewport: { width: 1180, height: 820 }, screen: { width: 1180, height: 820 }, deviceScaleFactor: 2 };
const parcours = {};
const proche = ([r, g, b, a], hex) => a > 200 && Math.hypot(...[r, g, b].map((v, i) => v - parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16))) < 12;
// Le haut et le bas du modèle ouvert, à l'écran, même ce qui n'est pas encore montré.
const hauteur = p => p.evaluate(() => { const m = MODELS.find(m => m.id === sessionStorage.getItem('ouvert')), g = document.querySelector('#model g g').getScreenCTM(), y = m.strokes.flatMap(d => guide(d).pts.filter((_, i) => i % 2)).map(y => y * g.d + g.f); return [Math.min(...y), Math.max(...y)]; });
const wait = ms => new Promise(ok => setTimeout(ok, ms));

async function lance(b, name, opts, f) {
  const server = http.createServer((q, r) => {
    const f = path.join(APP, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0]);
    if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': TYPE[f.split('.').pop()] || 'text/plain' }); r.end(fs.readFileSync(f));
  });
  await new Promise(ok => server.listen(0, ok));
  const url = `http://localhost:${server.address().port}/`, ctx = await b.newContext({ ...opts, acceptDownloads: true }), p = await ctx.newPage(), errors = []; p.setDefaultTimeout(8000);
  const watch = q => { q.on('pageerror', e => errors.push(e.message)); q.on('console', m => m.type() === 'error' && errors.push(m.text())); }; watch(p);
  const cdp = await ctx.newCDPSession(p);
  // Chaque doigt est [x, y, id]. Au lever, la liste donne les doigts qui restent.
  const touch = (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id], i) => ({ x, y, id: id ?? i })) });
  const stroke = async (pts, end = 'touchEnd') => { await touch('touchStart', pts[0]); await Promise.all(pts.slice(1).map(q => touch('touchMove', q))); await touch(end); };      // les positions sont envoyées d'affilée, sans attendre l'image entre deux
  // Le chemin d'un doigt qui colorie la forme d avec un pinceau large de L, à l'écran : des allers-retours, puis le tour pour les bords.
  await p.addInitScript(() => { window.zigzag = (d, L) => {
    const m = document.querySelector('#model g g').getScreenCTM(), K = Math.hypot(m.a, m.b), a = (x, y) => [x * m.a + y * m.c + m.e, x * m.b + y * m.d + m.f], q = guide(d).pts, Y = q.filter((_, j) => j % 2), y0 = Math.min(...Y), y1 = Math.max(...Y), R = Math.max(1, Math.ceil((y1 - y0) / (L * .55))), t = []; let sens = 1;
    for (let r = 0; r <= R; r++) {
      const y = y0 + (y1 - y0) * (.01 + .98 * r / R), X = []; for (let j = 0, k = q.length - 2; j < q.length; k = j, j += 2) if ((q[j + 1] > y) !== (q[k + 1] > y)) X.push(q[j] + (q[k] - q[j]) * (y - q[j + 1]) / (q[k + 1] - q[j + 1])); if (!X.length) continue;
      const de = Math.min(...X), A = Math.max(...X), N = Math.max(1, Math.ceil((A - de) * K / 9)); for (let j = 0; j <= N; j++) { const u = sens > 0 ? j / N : 1 - j / N; t.push(a(de + (A - de) * u, y)); } sens = -sens;
    }
    const pas = 2 * Math.max(1, Math.round(q.length / 2 / Math.max(12, guide(d).l * K / 9))); for (let j = 0; j <= q.length; j += pas) t.push(a(q[j % q.length], q[(j + 1) % q.length])); return t;
  }; });
  const T = {
    p, ctx, url, server, watch, touch, stroke,
    shot: n => OUT && p.screenshot({ path: `${OUT}/${n}.png` }),
    status: () => p.textContent('#statusText'),
    dark: id => p.evaluate(id => { const c = document.getElementById(id), a = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < a.length; i += 4) if (a[i] > 40) n++; return n; }, id),
    // Couleur [r, v, b, a] d'une couche au point (x, y) de l'écran.
    pixel: (id, x, y) => p.evaluate(([id, x, y]) => { const c = document.getElementById(id), r = c.getBoundingClientRect(), k = c.width / r.width; return [...c.getContext('2d').getImageData(Math.round((x - r.left) * k), Math.round((y - r.top) * k), 1, 1).data]; }, [id, x, y]),
    // Le i-ième élément du modèle, à l'écran, de a à b (en tours : b < a le prend à l'envers, a + 1 dépasse le départ), avec le petit tremblement d'un doigt.
    // Une forme se colorie : des allers-retours qui la couvrent, a et b étant alors des parts de ce chemin.
    guide: (i, { w = 1.2, a = 0, b = 1, n = 40 } = {}) => p.evaluate(([i, w, a, b, n]) => {
      const m = document.querySelector('#model g g').getScreenCTM(), g = document.createElementNS('http://www.w3.org/2000/svg', 'path'), M = MODELS.find(m => m.id === sessionStorage.getItem('ouvert')), l = (g.setAttribute('d', M.strokes[i]), g.getTotalLength()), libre = document.getElementById('free').getAttribute('aria-pressed') === 'true';
      if (M.el[i].f && !libre) {
        const t = zigzag(M.strokes[i], finesse(i));
        const u = Math.round(Math.min(1, a) * (t.length - 1)), v = Math.round(Math.min(1, b) * (t.length - 1)); return u <= v ? t.slice(u, v + 1) : t.slice(v, u + 1).reverse();
      }
      return Array.from({ length: n + 1 }, (_, k) => { const t = a + (b - a) * k / n, q = g.getPointAtLength(l * (t === 1 ? 1 : ((t % 1) + 1) % 1)).matrixTransform(m); return [q.x + w * Math.sin(k * .6), q.y + w * Math.cos(k * .8)]; });
    }, [i, w, a, b, n]),
    // Le tour de la i-ième forme au doigt, de a à b (en tours), à e px de la ligne (vers le dehors s'il est positif), avec un petit tremblement.
    contour: (i, { a = 0, b = 1.02, e = 0, w = 1 } = {}) => p.evaluate(([i, a, b, e, w]) => { const q = guide(MODELS.find(m => m.id === sessionStorage.getItem('ouvert')).strokes[i]).pts, m = document.querySelector('#model g g').getScreenCTM(), n = q.length / 2 - 1; let s = 0; for (let j = 0; j < n; j++) s += q[2 * j] * q[2 * j + 3] - q[2 * j + 2] * q[2 * j + 1]; const sens = s < 0 ? -1 : 1, N = Math.max(40, Math.round(guide(MODELS.find(m => m.id === sessionStorage.getItem('ouvert')).strokes[i]).l * m.a / 7)); return Array.from({ length: N + 1 }, (_, k) => { const j = Math.round((a + (b - a) * k / N) * n) % n, c = (j + 1) % n, d = (j + n - 1) % n, x = q[2 * c] - q[2 * d], y = q[2 * c + 1] - q[2 * d + 1], l = Math.hypot(x, y) || 1; return [q[2 * j] * m.a + m.e + y / l * e * sens + w * Math.sin(k * .5), q[2 * j + 1] * m.d + m.f - x / l * e * sens + w * Math.cos(k * .4)]; }); }, [i, a, b, e, w]),
    // Un point dans la i-ième forme, le plus loin possible de son bord, pour y verser le seau.
    dans: i => p.evaluate(i => { const e = MODELS.find(m => m.id === sessionStorage.getItem('ouvert')).el[i], m = document.querySelector('#model g g').getScreenCTM(); if (!e.f) return null; const q = guide(e.d).pts, X = q.filter((_, j) => !(j % 2)), Y = q.filter((_, j) => j % 2), g = document.createElement('canvas').getContext('2d'), P = new Path2D(e.d), x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y); let bon = null, r = -1; for (let a = .5; a < 24; a++) for (let b = .5; b < 24; b++) { const x = x0 + (x1 - x0) * a / 24, y = y0 + (y1 - y0) * b / 24; if (!g.isPointInPath(P, x, y)) continue; let d = 1e9; for (let j = 0; j < q.length; j += 4) d = Math.min(d, Math.hypot(q[j] - x, q[j + 1] - y)); if (d > r) { r = d; bon = [x, y]; } } return [bon[0] * m.a + m.e, bon[1] * m.d + m.f]; }, i),
    // La forme ou la ligne à faire maintenant, quel que soit le modèle.
    // Un endroit de la forme encore en damier, bien large, ou null.
    blanc: () => p.evaluate(() => { const c = document.getElementById('voile'), r = c.getBoundingClientRect(), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, a = (x, y) => x >= 0 && y >= 0 && x < c.width && y < c.height && d[4 * (y * c.width + x) + 3] > 200; for (const e of [16, 8, 5]) for (let y = e; y < c.height; y += 4) for (let x = e; x < c.width; x += 4) if (a(x, y) && a(x - e, y) && a(x + e, y) && a(x, y - e) && a(x, y + e) && a(x - e, y - e) && a(x + e, y + e)) return [r.left + x * r.width / c.width, r.top + y * r.height / c.height]; return null; }),
    passe: async () => { if (await p.isVisible('#suite')) await p.tap('#suite'); },      // le joueur décide que la forme lui va
    suite: () => p.evaluate(() => { const i = parseInt(document.getElementById('count').textContent) - 1, f = document.querySelector('#model .damier'); if (f) return zigzag(f.getAttribute('d'), finesse(i)); const e = document.querySelector('#model .band path'), m = e.getScreenCTM(), l = e.getTotalLength(); return Array.from({ length: 41 }, (_, k) => { const q = e.getPointAtLength(l * k / 40).matrixTransform(m); return [q.x, q.y]; }); }),
    spot: (x, y) => p.evaluate(([x, y]) => { const q = new DOMPoint(x, y).matrixTransform(document.querySelector('#model g g').getScreenCTM()); return [q.x, q.y]; }, [x, y]),   // un point du modèle (0..100), à l'écran
    total: id => p.evaluate(id => MODELS.find(m => m.id === id).el.length, id),
    // Un point bien à l'intérieur de la partie visible de l'élément i, une fois que les n premiers sont faits ; à l'écran, avec sa couleur.
    dedans: (i, n = i + 1) => p.evaluate(([i, n]) => {
      const M = MODELS.find(m => m.id === sessionStorage.getItem('ouvert')), g = document.createElement('canvas').getContext('2d'), P = M.el.slice(0, n).map(e => e.f && new Path2D(e.d)), haut = (x, y) => P.findLastIndex(q => q && g.isPointInPath(q, x, y)); let bon = null, r0 = 0;
      for (let x = 2; x < 98; x += 2) for (let y = 2; y < 98; y += 2) if (haut(x, y) === i) { let r = 1; while (r < 9 && Array.from({ length: 12 }, (_, a) => haut(x + r * Math.cos(a * Math.PI / 6), y + r * Math.sin(a * Math.PI / 6))).every(k => k === i)) r++; if (r > r0) { r0 = r; bon = [x, y]; } }
      if (r0 < 3) return null; const q = new DOMPoint(...bon).matrixTransform(document.querySelector('#model g g').getScreenCTM()); return [q.x, q.y, M.el[i].f];
    }, [i, n]),
    async pinch(a0, b0, a1, b1, n = 8) {
      await touch('touchStart', a0); await touch('touchStart', a0, b0);
      const at = (u, v, t) => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t];
      for (let i = 1; i <= n; i++) { await touch('touchMove', at(a0, a1, i / n), at(b0, b1, i / n)); await wait(16); }
      await touch('touchEnd', [...a1, 0]); await touch('touchEnd'); await wait(300);
    },
    async taps(...pts) { await touch('touchStart', ...pts); await wait(40); await touch('touchEnd'); await wait(60); },
    zoom: () => p.evaluate(() => document.getElementById('resetView').hidden ? 100 : parseInt(document.getElementById('resetView').textContent)),
    auto: () => p.evaluate(() => getComputedStyle(document.getElementById('draw')).getPropertyValue('--auto')),
    // Le menu et les couleurs sont dans des panneaux : on ouvre, on touche, et l'on referme si ce n'est pas fait.
    ferme: () => p.evaluate(() => document.getElementById('scrim').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))),
    async menu(...choix) { await p.tap('#menuBtn'); for (const c of choix) await p.tap(c); if (!await p.evaluate(() => document.getElementById('scrim').hidden)) await T.ferme(); },
    async couleur(nom) { if (await p.isVisible('#tray')) return p.tap(`#pencils [aria-label="${nom}"]`); await p.tap('#colorBtn'); await p.tap(`#colors .all [aria-label="${nom}"]`); },
    pipette: async () => { await p.tap('#colorBtn'); await p.tap('[data-tool=pipette]'); },
    async step(label, f) { const t = Date.now(); await f(); console.log(`ok  ${name} : ${label} (${((Date.now() - t) / 1000).toFixed(1)} s)`); }
  };
  try { await p.goto(url); if (opts !== DEBOUT) await p.waitForSelector('.sheet'); await f(T); assert.deepEqual(errors, []); }
  catch (e) { if (OUT) await p.screenshot({ path: `${OUT}/echec-${name}.png` }).catch(() => {}); e.message = `[${name}] ${e.message}`; throw e; }
  finally { await ctx.close(); server.closeAllConnections(); server.close(); }
}

/* ---------- Un modèle, du premier trait à l'enregistrement ---------- */
parcours.guide = [COUCHE, async ({ p, menu, ferme, couleur, pipette, stroke, touch, guide, dedans, total, pixel, dark, status, shot, step }) => {
  const N = await total('chat'), nom = i => p.evaluate(i => MODELS.find(m => m.id === 'chat').el[i].f ? 'Forme' : 'Trait', i), ou = async i => `${await nom(i - 1)} ${i} sur ${N}`;
  await p.waitForTimeout(2000); await shot('1-accueil');
  await step('une feuille par modèle, l’illustration en couleurs, rien ne déborde en largeur', async () => {
    assert.equal(await p.locator('.sheet').count(), await p.evaluate(() => MODELS.length + 1)); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(await p.evaluate(() => MODELS.filter(m => { const c = document.querySelector(`[data-id=${m.id}] canvas`), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) > 40) n++; return n < d.length / 4 * .03; }).map(m => m.id)), [], 'vignettes sans couleur');
  });
  await step('on ne voit que la forme à faire : aucun contour des suivantes, ni sur la feuille ni dans la vignette', async () => {
    const gris = () => p.evaluate(() => [...document.querySelectorAll('#model .avenir path')].map(e => e.getAttribute('d')).join('')); await p.tap('[data-id=chat]'); assert.equal(await gris(), ''); assert.equal(await p.locator('#model .damier').count(), 1); await stroke(await guide(0)); assert.equal(await gris(), '');
    await menu('#free'); assert.ok((await gris()).length > 100, 'en libre, le modèle reste à suivre'); await menu('#guided'); assert.equal(await gris(), ''); await p.tap('#undo'); await menu('#back');
  });
  await step('hors de la forme à faire, le trait est gardé, et l’on dit où colorier', async () => {
    await p.tap('[data-id=chat]'); assert.equal(await status(), await ou(1)); assert.equal(await p.textContent('#count'), `1/${N}`); await p.waitForTimeout(300); await shot('2-guide');
    await stroke([[90, 200], [130, 160], [90, 120]]); assert.equal(await status(), await ou(1)); assert.equal(await p.textContent('#note'), 'Colorie la forme en damier'); assert.ok(await dark('ink') > 300, 'le trait a été supprimé'); await p.tap('#undo'); assert.equal(await dark('ink'), 0);
  });
  await step('une forme se colorie en plusieurs fois, sans rien remplir toute seule ; finie, elle laisse la place à la suivante', async () => {
    const [x, y, c] = await dedans(0), damier = () => p.evaluate(() => { const c = document.getElementById('voile'), a = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < a.length; i += 4) if (a[i] > 128) n++; return n; }), plein = await damier(); assert.equal(await p.locator('#model circle').count(), 0); assert.ok(plein > 1000);
    await stroke(await guide(0, { a: 0, b: .25 })); assert.equal(await status(), await ou(1)); const n = await dark('ink'); assert.ok(n > 500); assert.ok(await damier() < plein * .95, 'le damier reste sous la couleur'); await p.waitForTimeout(200); await shot('2-morceau');
    await stroke(await guide(0, { a: 1, b: .2 })); assert.equal(await status(), await ou(2)); assert.ok(proche(await pixel('ink', x, y), c)); assert.match(await p.textContent('#note'), /^\d+ (Superbe|Très bien)$/);
    await p.tap('#undo'); assert.equal(await status(), await ou(1)); assert.ok(Math.abs(await dark('ink') - n) < 20); await p.tap('#redo'); assert.equal(await status(), await ou(2)); assert.ok(proche(await pixel('ink', x, y), c)); await shot('3-note');
  });
  await step('on peut dépasser : rien n’est coupé, ni en traçant, ni au lever, ni à la réouverture', async () => {
    const g = await guide(1, { a: .3, b: .5 }), n = g.length >> 1, [x, y] = [70, g[n][1]]; await touch('touchStart', g[n]); await touch('touchMove', [200, y]); await touch('touchMove', [x, y]); await p.waitForTimeout(100); assert.equal((await pixel('live', 180, y))[3], 255, 'coupé en traçant'); await touch('touchEnd'); assert.equal((await pixel('ink', 180, y))[3], 255, 'coupé au lever');
    await p.waitForTimeout(250); await p.reload(); await p.waitForSelector('#draw:not([hidden])'); await p.waitForTimeout(200); assert.equal((await pixel('ink', 180, y))[3], 255, 'coupé à la réouverture'); await p.tap('#undo'); assert.equal((await pixel('ink', 180, y))[3], 0);
  });
  await step('un trait interrompu par iOS est jugé, l’appli continue', async () => {
    await stroke(await guide(1), 'touchCancel'); assert.equal(await status(), await ou(3));
  });
  await step('un deuxième doigt tardif (la paume) est ignoré', async () => {
    const g = await guide(2); await touch('touchStart', g[0]); await touch('touchMove', g[6]); await p.waitForTimeout(280);
    for (const q of g.slice(7)) await touch('touchMove', q, [780, 340]);
    await touch('touchEnd'); assert.equal(await status(), await ou(4)); assert.equal(await p.isVisible('#resetView'), false);
  });
  await step('fermer et rouvrir reprend à la même forme', async () => {
    const n = await dark('ink'); await p.waitForTimeout(200); await p.reload(); await p.waitForSelector('#draw:not([hidden])'); assert.equal(await status(), await ou(4)); assert.ok(Math.abs(await dark('ink') - n) < n * .01);
  });
  await step('un trait après l’autre, jusqu’ici', async () => { await stroke(await guide(3)); await stroke(await guide(4)); assert.equal(await status(), await ou(6)); });
  await step('modèle terminé : les formes se superposent, et l’on ombre par-dessus', async () => {
    for (let i = 5; i < N; i++) await stroke(await guide(i)); assert.match(await status(), /^Réussi à \d+ %/); await shot('5-fini');
    for (let i = 0; i < N; i++) { const q = await dedans(i, N); if (q) assert.ok(proche(await pixel('ink', q[0], q[1]), q[2]), `élément ${i} : ${await pixel('ink', q[0], q[1])} au lieu de ${q[2]}`); }
    const [x, y, c] = await dedans(1, N); await stroke([[x - 4, y], [x, y + 1], [x + 4, y]]); assert.ok(proche(await pixel('ink', x, y), await p.evaluate(c => Couleurs.ombre(c), c)), 'pas ombrée'); await p.tap('#undo');
    await p.tap('#brushBtn'); await p.waitForTimeout(100); await shot('5-pinceaux'); assert.equal(await p.locator('#brushes [data-brush]').count(), 12);
    await p.tap('[data-brush=feutre]'); await couleur('Bleu'); await stroke([[x - 15, y], [x, y], [x + 15, y]]); assert.ok(proche(await pixel('ink', x, y), '#1d43d8'), 'le coloriage passe dessous'); await shot('6-couleur');
  });
  await step('modèle fini, la gomme efface tout sans le rouvrir', async () => {
    const n = await dark('ink'), s = await status(); await p.tap('[data-tool=gomme]'); await stroke(await guide(3, { w: 0 })); assert.ok(await dark('ink') < n * .9); assert.equal(await status(), s); assert.equal(await p.isVisible('#keepLines'), false); await shot('7-gomme'); await p.tap('#undo'); assert.ok(Math.abs(await dark('ink') - n) < n * .002); await p.tap('[data-tool=gomme]');
  });
  await step('fin : image, note et enregistrement', async () => {
    await p.tap('#finish'); await p.waitForSelector('#done:not([hidden])'); await p.waitForTimeout(150); await shot('8-fin');
    assert.equal(await p.evaluate(() => document.getElementById('result').naturalWidth), 2400);
    await p.evaluate(() => { navigator.canShare = () => false; });
    const [dl] = await Promise.all([p.waitForEvent('download'), p.tap('#share')]); assert.equal(dl.suggestedFilename(), 'calque-chat.png');
    await p.evaluate(() => { navigator.canShare = () => true; navigator.share = async o => { window.shared = o.files[0].type; }; });
    await p.tap('#share'); assert.equal(await p.evaluate(() => window.shared), 'image/png');
    await p.tap('#other'); await p.waitForTimeout(150); assert.match(await p.getAttribute('[data-id=chat]', 'aria-label'), /réussi à/); await shot('9-accueil-etoiles');
  });
}];

// Chaque modèle se termine, d'un trait par élément, et le résultat ressemble à son illustration.
const LOTS = 9; for (let lot = 0; lot < LOTS; lot++) parcours['modeles' + (lot + 1)] = [COUCHE, async ({ p, passe, blanc, dans, contour, touch, menu, ferme, couleur, pipette, stroke, guide, status, step }) => {
  const ids = await p.evaluate(([lot, n]) => MODELS.filter((_, i) => i % n === lot).map(m => [m.id, m.el.length]), [lot, LOTS]); await p.emulateMedia({ reducedMotion: 'reduce' });
  await step(ids.length + ' modèles se colorient au doigt jusqu’au bout ; au seau, ils ressemblent à leur illustration', async () => {
    for (const [id, n] of ids) {
      await p.evaluate(id => document.querySelector(`[data-id=${id}]`).click(), id);
      for (let i = await p.evaluate(id => aFond(MODELS.find(m => m.id === id)) ? 1 : 0, id); i < n; i++) { const avant = await status(); await stroke(await guide(i, { w: .6, n: 44, b: 1.01 })); if (await status() === avant) await stroke(await guide(i, { w: .6, n: 60 })); if (await status() === avant) await passe(); assert.notEqual(await status(), avant, `${id} bloqué à l'élément ${i}`); }
      assert.match(await status(), /^Réussi/); await wait(300); await menu('#clear'); await p.tap('#yes'); await wait(150);
      // Le tour à la main, puis le seau dedans ; un trait fin, pour qu'il reste quelque chose à remplir.
      await p.evaluate(() => { for (const b of ['stylo']) document.querySelector(`[data-brush=${b}]`).click(); }); const box = await p.locator('#thick').boundingBox(); await p.touchscreen.tap(box.x + box.width / 2, box.y + box.height - 34);
      for (let i = await p.evaluate(id => aFond(MODELS.find(m => m.id === id)) ? 1 : 0, id); i < n; i++) { const q = await dans(i), avant = await status(); if (!q) { await stroke(await guide(i, { w: .6, n: 44 })); if (await status() === avant) await passe(); assert.notEqual(await status(), avant, `${id} : ligne ${i}`); continue; }
        await stroke(await contour(i)); if (await status() !== avant) continue; await p.evaluate(() => document.querySelector('[data-tool=pot]').click()); const v = await dans(i); await touch('touchStart', v); await touch('touchEnd'); for (let k = 0, v; k < 4 && await status() === avant && (v = await blanc()); k++) { await touch('touchStart', v); await touch('touchEnd'); } await p.evaluate(() => { if (document.querySelector('[data-tool=pot]').getAttribute('aria-pressed') === 'true') document.getElementById('brushBtn').click(); }); if (await status() === avant) await passe(); assert.notEqual(await status(), avant, `${id} : le seau ne finit pas ${i}, ${await p.textContent('#toast')}`); }
      await p.evaluate(() => { if (document.querySelector('[data-tool=pot]').getAttribute('aria-pressed') === 'true') document.getElementById('brushBtn').click(); });
      assert.match(await status(), /^Réussi/); await wait(350); await p.waitForFunction(() => document.getElementById('resetView').hidden && !document.getElementById('paper').dataset.flou);
      const d = await p.evaluate(id => {      // part des pixels du modèle dont la couleur est fausse
        const M = MODELS.find(m => m.id === id), ink = document.getElementById('ink'), c = document.createElement('canvas'), g = c.getContext('2d'), m = document.querySelector('#model g g').getCTM(), k = ink.width / ink.clientWidth; c.width = ink.width; c.height = ink.height; g.setTransform(m.a * k, 0, 0, m.a * k, m.e * k, m.f * k); g.lineCap = g.lineJoin = 'round';
        for (const e of M.el) { g.fillStyle = g.strokeStyle = e.f || e.c; g.lineWidth = e.f ? 1.6 : e.w || 2.2; if (e.f) g.fill(new Path2D(e.d)); g.stroke(new Path2D(e.d)); }
        const a = g.getImageData(0, 0, c.width, c.height).data, b = ink.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0, f = 0; for (let i = 0; i < a.length; i += 16) { if (!a[i + 3] && !b[i + 3]) continue; n++; if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) + Math.abs(a[i + 3] - b[i + 3]) > 60) f++; } return f / n;
      }, id); assert.ok(d < .18, `${id} : ${Math.round(d * 100)} % de différence`);
      await p.evaluate(() => document.getElementById('back').click());
    }
  });
}];

parcours.libre = [COUCHE, async ({ p, menu, ferme, couleur, pipette, ctx, url, server, watch, stroke, touch, dark, shot, step }) => {
  await step('modèle estompé puis masqué', async () => {
    await p.tap('[data-id=visage]'); assert.equal(await p.getAttribute('#note', 'class'), ''); await menu('#free'); await shot('10-libre');
    await menu('#ghost'); assert.equal(await p.getAttribute('#model', 'class'), 'faint'); await menu('#ghost'); assert.equal(await p.getAttribute('#model', 'class'), 'off');
  });
  await step('terminer une feuille vide prévient', async () => { await p.tap('#finish'); assert.match(await p.textContent('#toast'), /Fais d’abord/); });
  await step('un simple toucher laisse un point ; tout effacer se confirme et s’annule', async () => {
    await touch('touchStart', [200, 250]); await touch('touchEnd'); const n = await dark('ink'); assert.ok(n > 10);
    await menu('#clear'); await p.waitForTimeout(100); await shot('11-effacer'); await p.tap('#no'); assert.equal(await dark('ink'), n);
    await menu('#clear'); await p.tap('#yes'); assert.equal(await dark('ink'), 0); await p.tap('#undo'); assert.equal(await dark('ink'), n);
    await menu('#back');
  });
  await step('page blanche, douze pinceaux, taille gardée pour chacun', async () => {
    await p.tap('[data-id=page]'); assert.equal(await p.isVisible('#status'), false);
    const ids = await p.$$eval('#brushes [data-brush]', l => l.map(b => b.dataset.brush)), colors = await p.$$eval('#pencils button', l => l.map(b => b.getAttribute('aria-label')));
    for (const [i, id] of ids.entries()) {
      await p.tap('#brushBtn'); await p.tap(`[data-brush=${id}]`); await p.locator(`#pencils [aria-label="${colors[i]}"]`).scrollIntoViewIfNeeded(); await p.tap(`#pencils [aria-label="${colors[i]}"]`);
      const x = 90 + (i % 2) * 370, y = 75 + (i >> 1) * 44, n = await dark('ink'); await stroke([[x, y], [x + 60, y - 14], [x + 120, y], [x + 180, y + 14], [x + 240, y], [x + 300, y - 10]]); assert.ok(await dark('ink') > n, id);
    }
    await shot('12-page');
    const size = () => p.inputValue('#thick input'), pick = async id => { await p.tap('#brushBtn'); await p.tap(`[data-brush=${id}]`); };
    await pick('stylo'); const box = await p.locator('#thick').boundingBox(); await p.touchscreen.tap(box.x + 20, box.y + box.height * .7); const a = await size();
    await pick('feutre'); assert.notEqual(await size(), a); await pick('stylo'); assert.equal(await size(), a);
    await p.waitForTimeout(400); await p.reload(); await p.waitForSelector('#draw:not([hidden])'); assert.equal(await size(), a); assert.ok(await dark('ink') > 1000); await menu('#back');
  });
  await step('hors ligne', async () => {
    await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForTimeout(300); await ctx.setOffline(true); server.closeAllConnections();
    await p.reload(); await p.waitForSelector('.sheet'); assert.equal(await p.locator('.sheet').count(), await p.evaluate(() => MODELS.length + 1)); await ctx.setOffline(false);
  });
  await step('la réserve hors ligne contient tous les fichiers de la page', async () => {
    const seen = await p.evaluate(() => [...document.querySelectorAll('script[src],link[rel=stylesheet]')].map(e => e.getAttribute('src') || e.getAttribute('href')));
    for (const f of seen) assert.ok(fs.readFileSync(path.join(APP, 'sw.js'), 'utf8').includes(`'${f}'`), f);
  });
  await step('sans stockage, on dessine quand même et on est prévenu', async () => {
    const q = await ctx.newPage(); watch(q);
    await q.addInitScript(() => Object.defineProperty(window, 'indexedDB', { get() { throw new Error('refusé'); } }));
    await q.goto(url); await q.tap('[data-id=page]'); await q.touchscreen.tap(250, 200); await q.waitForTimeout(100);
    assert.match(await q.textContent('#toast'), /refuse de garder/); await q.close();
  });
}];

// Un gros dessin : annuler, rétablir et zoomer passent par des chemins rapides, qui doivent donner la même image qu'un repeint complet.
parcours.gros = [IPAD, async ({ p, menu, ferme, couleur, pipette, touch, stroke, pinch, taps, dark, step }) => {
  const same = label => p.evaluate(async label => {
    const c = document.getElementById('ink'), got = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, sum = a => { let n = 0; for (let i = 0; i < a.length; i++) n = (n * 31 + a[i]) | 0; return n; };
    window.sums ??= {}; const s = sum(got), was = sums[label]; sums[label] = s; return was === undefined || was === s;
  }, label);
  await p.evaluate(async () => {
    const s = [], B = Engine.BRUSHES; for (let i = 0; i < 60; i++) { const b = B[i % 12], q = []; for (let k = 0; k < 40; k++) q.push(Math.round(500 + (i % 17 - 8) * 45 + 120 * Math.sin(k / 5 + i)), Math.round(500 + (i % 13 - 6) * 50 + 100 * Math.cos(k / 4 + i))); s.push({ t: i % 9 === 8 ? 'gomme' : b.id, c: Couleurs.PALETTE[i % 24][1], w: b.size, p: q }); }
    const db = await new Promise(ok => { const r = indexedDB.open('calque', 1); r.onsuccess = () => ok(r.result); }); await new Promise(ok => { const t = db.transaction('dessins', 'readwrite'); t.objectStore('dessins').put(JSON.stringify({ w: 1400, h: 1000, s, free: false }), 'page'); t.oncomplete = ok; }); db.close();
  });
  await p.reload(); await p.waitForSelector('.sheet'); await p.evaluate(() => openDrawing('page'));
  await step('annuler et rétablir loin en arrière redonnent la même image', async () => {
    await same('60'); for (let i = 0; i < 30; i++) { await p.evaluate(() => document.getElementById('undo').click()); await same(String(59 - i)); }
    for (let i = 31; i <= 60; i++) { await p.evaluate(() => document.getElementById('redo').click()); assert.ok(await same(String(i)), 'pas ' + i); }
  });
  await step('zoomer puis revenir, aussi', async () => { await pinch([400, 300], [500, 300], [300, 300], [600, 300]); assert.ok(!await p.evaluate(() => document.getElementById('resetView').hidden)); await p.tap('#resetView'); await p.waitForTimeout(1500); assert.ok(await same('60')); });
}];

/* ---------- Demandes de la version 2 ---------- */
parcours.zoom = [COUCHE, async ({ p, menu, ferme, couleur, pipette, touch, stroke, pinch, taps, zoom, guide, dedans, pixel, dark, status, shot, step }) => {
  await p.tap('[data-id=chat]'); await p.waitForTimeout(300);
  await step('deux doigts zooment, sans laisser de trait', async () => {
    await pinch([397, 200], [447, 200], [317, 200], [527, 200]); assert.ok(await zoom() > 250, 'zoom ' + await zoom());
    assert.equal(await dark('ink') + await dark('lines') + await dark('live'), 0); assert.equal(await p.evaluate(() => document.getElementById('ink').style.transform), ''); await shot('13-zoom');
  });
  await step('une fois zoomé, le trait reste sous le doigt', async () => {
    await menu('#free'); const pts = [[320, 180], [360, 160], [400, 180], [440, 200]]; await stroke(pts);
    for (const [x, y] of pts.slice(1, 3)) assert.ok((await pixel('ink', x, y))[3] > 200, `rien sous le doigt en ${x},${y}`);
    assert.equal((await pixel('ink', 400, 240))[3], 0);
  });
  await step('la pastille recentre, le trait suit le modèle', async () => {
    const z = await zoom(), n = await dark('ink'); await p.tap('#resetView'); await p.waitForTimeout(400); assert.equal(await p.isVisible('#resetView'), false); assert.equal(await zoom(), 100);
    const r = n / await dark('ink') / (z / 100) ** 2; assert.ok(r > .9 && r < 1.1, 'rapport des surfaces ' + r);
  });
  await step('toucher à deux doigts annule, à trois doigts rétablit', async () => {
    const n = await dark('ink'); await taps([300, 200], [380, 200]); assert.equal(await dark('ink'), 0); assert.equal(await p.textContent('#note'), 'Annulé');
    await taps([300, 200], [370, 180], [440, 200]); assert.equal(await dark('ink'), n); assert.equal(await p.textContent('#note'), 'Rétabli');
    await p.tap('#undo'); await menu('#guided');
  });
  await step('une forme se fait aussi zoomé, morceau par morceau, en se déplaçant', async () => {
    const avant = await status(); await pinch([377, 190], [467, 190], [302, 200], [542, 200]); assert.ok(await zoom() > 180); const visible = ([x, y]) => x > 70 && x < 830 && y > 8 && y < 380;
    const vus = new Set; for (let tour = 0; tour < 16 && await status() === avant; tour++) {      // ce qui se voit, puis on ramène la suite sous le doigt
      const g = await guide(0); let de = -1; for (let i = 0; i <= g.length; i++) { const v = i < g.length && visible(g[i]); if (v) vus.add(i); if (v && de < 0) de = i; if (!v && de >= 0) { if (i - de > 3) await stroke(g.slice(de, i)); de = -1; } }
      if (await status() !== avant) break; const c = (await guide(0)).find((_, i) => !vus.has(i)) || [440, 200], dx = Math.max(-120, Math.min(120, 440 - c[0])), dy = Math.max(-110, Math.min(110, 200 - c[1])); await pinch([380, 200], [470, 200], [380 + dx, 200 + dy], [470 + dx, 200 + dy]);
    }
    assert.notEqual(await status(), avant, 'forme jamais fermée'); await shot('13-zoom-forme');
  });
  await step('l’écran change de taille : le zoom est gardé', async () => {
    await wait(500); const z = await zoom(); await p.setViewportSize({ width: 740, height: 340 }); await p.waitForTimeout(300); assert.ok(Math.abs(await zoom() - z) <= 1); assert.ok(await dark('ink') > 50);
  });
  await step('la molette déplace, Ctrl + molette zoome', async () => {
    await p.tap('#resetView'); await p.waitForTimeout(300); await p.mouse.move(420, 200); await p.keyboard.down('Control'); for (let i = 0; i < 4; i++) await p.mouse.wheel(0, -25); await p.keyboard.up('Control'); await p.waitForTimeout(300); assert.ok(await zoom() > 120);
  });
}];

parcours.gomme = [COUCHE, async ({ p, menu, ferme, couleur, pipette, stroke, touch, guide, dedans, total, pixel, dark, status, shot, step }) => {
  const N = await total('chat'), rang = async () => +(await p.textContent('#count')).split('/')[0];
  await step('en guidé, une forme gommée est à refaire, là où elle manque, sans cacher les suivantes', async () => {
    await p.tap('[data-id=chat]'); for (let i = 0; i < 9; i++) await stroke(await guide(i)); assert.equal(await rang(), 10);
    const n = await dark('ink'); await p.tap('[data-tool=gomme]'); assert.equal(await p.getAttribute('[data-tool=gomme]', 'aria-pressed'), 'true');
    await stroke(await guide(0, { w: 0, a: .2, b: .7 })); assert.equal(await rang(), 9); assert.ok(await dark('ink') < n * .98); await p.waitForTimeout(900); await shot('14-gomme-guide');
    await p.tap('#brushBtn'); assert.equal(await p.isVisible('#brushes'), false, 'revenir au pinceau ouvre le menu');
    await stroke(await guide(0, { a: .18, b: .72 })); assert.equal(await rang(), 10); assert.ok(Math.abs(await dark('ink') - n) < n * .03); await p.waitForTimeout(300); await shot('14-refaite');
    for (let i = 0; i < 9; i++) { const q = await dedans(i, 9); if (q) assert.ok(proche(await pixel('ink', q[0], q[1]), q[2]), `forme ${i} cachée`); }
  });
  await step('la gomme se voit en direct et un petit coup n’enlève que ce qu’elle touche', async () => {
    const g = (await guide(3, { a: .5, b: 1 })), n = await dark('ink'); await p.tap('[data-tool=gomme]');
    await touch('touchStart', g[10]); await touch('touchMove', g[11]); await touch('touchMove', g[12]); await p.waitForTimeout(60); const during = await dark('ink'); assert.ok(during < n);
    await touch('touchEnd'); assert.equal(await rang(), 10); assert.ok(await dark('ink') <= during); await p.tap('#undo'); assert.ok(Math.abs(await dark('ink') - n) < n * .002);      // le bord d'un coup de gomme, à un pixel près
  });
  await step('un deuxième doigt posé tôt annule le coup de gomme', async () => {
    const g = await guide(3, { a: .5, b: 1 }), n = await dark('ink'); await touch('touchStart', g[10]); await p.waitForTimeout(40); await touch('touchStart', g[10], [700, 300]); await touch('touchMove', g[10], [740, 330]); await touch('touchEnd'); await p.waitForTimeout(300);
    await p.evaluate(() => document.getElementById('resetView').click()); await p.waitForFunction(() => document.getElementById('resetView').hidden && !('flou' in document.getElementById('paper').dataset)); await p.waitForTimeout(100); assert.equal(await dark('ink'), n);
  });
  await step('l’appli passe en arrière-plan pendant un trait : rien n’est perdu', async () => {
    await p.tap('[data-tool=gomme]'); const g = await guide(9); await touch('touchStart', g[0]); for (const q of g.slice(1)) await touch('touchMove', q);
    await p.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true }); document.dispatchEvent(new Event('visibilitychange')); });
    assert.equal(await rang(), 11); await p.waitForTimeout(150); await p.reload(); await p.waitForSelector('#draw:not([hidden])'); assert.equal(await rang(), 11);
  });
}];

// Ce qu'on voit au lever du doigt est ce qu'on voyait avant, plus le remplissage ; aucun pinceau ne laisse de blanc ni de bord double.
parcours.formes = [COUCHE, async ({ p, menu, ferme, couleur, pipette, touch, stroke, guide, dedans, pixel, dark, status, shot, step }) => {
  const image = () => p.evaluate(() => { const c = document.getElementById('ink'); return [...c.getContext('2d').getImageData(0, 0, c.width, c.height).data].length; });
  await step('au lever du doigt, la couleur reste exactement où elle était, sans trou', async () => {
    await p.tap('[data-id=coeur]'); await wait(900); const g = await guide(0, { n: 80, b: 1.01 }), [x, y, c] = await dedans(0); await touch('touchStart', g[0]); for (const q of g.slice(1)) await touch('touchMove', q); await wait(80);
    const vu = await p.evaluate(() => { const c = document.getElementById('live'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; window.avant = new Uint8Array(d.length / 4); const e = MODELS.find(m => m.id === 'coeur').el[0], k = c.width / c.clientWidth, h = document.createElement('canvas').getContext('2d'), m = document.querySelector('#model g g').getScreenCTM(), q = new Path2D(e.d); let n = 0; for (let i = 0; i < avant.length; i++) if (d[i * 4 + 3] > 250 && h.isPointInPath(q, ((i % c.width) / k - m.e) / m.a, ((i / c.width | 0) / k - m.f) / m.d)) { avant[i] = 1; n++; } return n; }); assert.ok(vu > 1000); await shot('40-avant-lever'); await touch('touchEnd');
    assert.ok(proche(await pixel('ink', x, y), c)); await shot('40-apres-lever');
    const { perdu, trous } = await p.evaluate(() => {
      const c = document.getElementById('ink'), W = c.width, H = c.height, d = c.getContext('2d').getImageData(0, 0, W, H).data, opaque = i => d[i * 4 + 3] > 250; let perdu = 0; for (let i = 0; i < avant.length; i++) if (avant[i] && !opaque(i)) perdu++;
      const vu = new Uint8Array(W * H), pile = [0]; while (pile.length) { const i = pile.pop(); if (vu[i] || opaque(i)) continue; vu[i] = 1; const X = i % W; if (X) pile.push(i - 1); if (X < W - 1) pile.push(i + 1); if (i >= W) pile.push(i - W); if (i < W * (H - 1)) pile.push(i + W); }
      let trous = 0; for (let i = 0; i < W * H; i++) if (!vu[i] && !opaque(i)) trous++; return { perdu, trous };
    }); assert.ok(perdu < vu * .002, 'le trait a bougé : ' + perdu); assert.equal(trous, 0, 'liseré ou trou'); await p.tap('#undo');
  });
  await step('avec chaque pinceau, la forme se remplit ; transparente, elle reste d’une seule teinte', async () => {
    const [x, y, c] = await dedans(0); for (const id of await p.$$eval('#brushes [data-brush]', l => l.map(b => b.dataset.brush))) {
      await p.evaluate(id => document.querySelector(`[data-brush=${id}]`).click(), id); for (let k = 0; k < 5 && await p.textContent('#count') === '1/5'; k++) await stroke((await guide(0)).map(([x, y]) => [x + 3 * k, y + 5 * k])); const q = await pixel('ink', x, y); assert.ok(q[3] > 60, id + ' : vide'); if (!['neon', 'arcenciel'].includes(id)) assert.ok(proche([...q.slice(0, 3), 255], c), id + ' : ' + q); await shot('41-' + id);
      if (id === 'surligneur') { const g = (await guide(0, { w: 0, n: 40 })).slice(4, 36), max = []; for (const [a, b] of g) max.push((await pixel('ink', a, b))[3]); assert.ok(Math.max(...max) <= q[3] + 3, 'bord double'); }
      while (await p.isEnabled('#undo')) await p.tap('#undo'); assert.equal(await dark('ink'), 0, id + ' : annuler');
    } await p.evaluate(() => document.querySelector('[data-brush=stylo]').click());
  });
  await step('le modèle reste au-dessus du dessin, le trait en cours au-dessus du modèle, et la loupe montre pareil', async () => {
    assert.deepEqual(await p.evaluate(() => [...document.getElementById('paper').children].map(e => e.id)), ['loin', 'sous', 'ink', 'voile', 'model', 'live', 'lines', 'hors']);
    await stroke(await guide(0, { n: 80 })); const g = await guide(1, { n: 60 }); await touch('touchStart', g[0]); for (const q of g.slice(1, 30)) await touch('touchMove', q); await wait(250); await shot('42-loupe');
    const [clair, fonce] = await p.evaluate(() => { const c = document.querySelector('#loupe canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let a = 0, b = 0; for (let i = 0; i < d.length; i += 4) { if (d[i + 2] > 200 && d[i] < 190) a++; if (d[i] > 180 && d[i + 2] < 110) b++; } return [a, b]; }); assert.ok(clair > 100, 'pas de bande dans la loupe'); assert.ok(fonce > 1000, 'pas de dessin dans la loupe'); await touch('touchEnd');
  });
  await step('une autre forme, pour la réglette', async () => { await menu('#back'); await p.tap('[data-id=soleil]'); await wait(200); });
  await step('la réglette change la largeur du pinceau qui colorie', async () => {
    const large = () => p.evaluate(() => finesse(0)), a = await large(), box = await p.locator('#thick').boundingBox(); await p.touchscreen.tap(box.x + 20, box.y + box.height * .8); const b = await large(); assert.ok(b < a * .8, `${a} puis ${b}`); await p.touchscreen.tap(box.x + 20, box.y + box.height - 6); const px = await p.evaluate(() => finesse(0) * document.querySelector('#model g g').getScreenCTM().a); assert.ok(px < 4.5, 'le plus fin fait ' + px + ' px'); await p.touchscreen.tap(box.x + 20, box.y + box.height * .8); await stroke(await guide(0, { a: 0, b: .1 })); await wait(200); await shot('44-epais');
    const w = await p.evaluate(async () => { const db = await new Promise(ok => { const r = indexedDB.open('calque', 1); r.onsuccess = () => ok(r.result); }), o = JSON.parse(await new Promise(ok => { const r = db.transaction('dessins').objectStore('dessins').get('soleil'); r.onsuccess = () => ok(r.result); })); db.close(); return o.s.at(-1).w / (Math.min(o.w, o.h) * .88 / 100); }); assert.ok(Math.abs(w - b) < .02, `${w} et ${b}`);
  });
}];

parcours.auto = [COUCHE, async ({ p, menu, ferme, couleur, pipette, stroke, touch, guide, spot, pixel, auto, dark, status, shot, step }) => {
  const near = proche, maison = await p.evaluate(() => { const m = MODELS.find(m => m.id === 'maison'); return { ink: m.ink, n: m.strokes.length }; });
  await step('en guidé, chaque élément prend la couleur du modèle, et la pastille suit', async () => {
    await p.tap('[data-id=maison]');
    for (let i = 0; i < maison.n; i++) { assert.equal(await auto(), maison.ink[i]); const g = await guide(i, { w: 0, b: 1.01 }); await stroke(g); assert.ok(near(await pixel('ink', ...g[15]), maison.ink[i]), 'élément ' + i); }
    assert.match(await status(), /^Réussi/);
  });
  await step('le modèle fini, Auto est une ombre de la forme touchée', async () => {
    const formes = await p.evaluate(() => { const m = MODELS.find(m => m.id === 'maison'), seen = {}; for (let y = 5; y < 96; y += 2) for (let x = 5; x < 96; x += 2) { const c = Couleurs.zone(m, x, y); if (c && !seen[c] && [[-4, 0], [4, 0], [0, 4], [0, -4]].every(([a, b]) => Couleurs.zone(m, x + a, y + b) === c)) seen[c] = [x, y, Couleurs.ombre(c)]; } return Object.entries(seen); });
    assert.ok(formes.length >= 3);
    for (const [c, at] of formes) { const [x, y] = await spot(at[0], at[1]); await stroke([[x, y], [x + 5, y], [x + 9, y + 3]]); assert.equal(await auto(), at[2]); assert.ok(near(await pixel('ink', x + 2, y), at[2]), c); }
    await shot('15-auto');
  });
  await step('choisir une couleur quitte Auto, toucher Auto y revient', async () => {
    await couleur('Rouge'); assert.equal(await p.getAttribute('#auto', 'aria-pressed'), 'false'); await stroke([[100, 200], [140, 200], [180, 200]]); assert.ok(near(await pixel('ink', 140, 200), '#e2302b'));
    await p.tap('#auto'); assert.equal(await p.getAttribute('#auto', 'aria-pressed'), 'true');
  });
  await step('la pipette prend la couleur sous le doigt', async () => {
    await couleur('Bleu'); await pipette(); await touch('touchStart', [140, 200]); await touch('touchEnd');
    assert.equal(await p.getAttribute('#pencils [aria-label=Rouge]', 'aria-pressed'), 'true'); assert.equal(await p.getAttribute('[data-tool=pinceau]', 'aria-pressed'), 'true'); await menu('#back');
  });
  await step('sur la page blanche, Auto reprend l’encre déjà là', async () => {
    await p.tap('[data-id=page]'); await couleur('Vert'); await stroke([[180, 100], [260, 100], [340, 100]]); await couleur('Rouge'); await stroke([[180, 260], [260, 260], [340, 260]]);
    await p.tap('#auto'); await stroke([[260, 100], [260, 140], [260, 170]]); assert.equal(await auto(), '#1c8a4c'); assert.ok(near(await pixel('ink', 260, 160), '#1c8a4c')); await menu('#back');
  });
  await step('la bande du guide se distingue de la couleur Auto', async () => {
    const bad = await p.evaluate(async () => {
      const out = [], rgb = c => c.match(/\d+/g).slice(0, 3).map(Number), dist = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
      for (const m of MODELS) { document.querySelector(`[data-id=${m.id}]`).click(); const c = getComputedStyle(document.getElementById('draw')).getPropertyValue('--auto'), q = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)); for (const e of [...document.querySelectorAll('#model .band path')].slice(1)) if (dist(rgb(e.style.stroke), q) < 100) out.push(m.id + c); document.getElementById('back').click(); }
      return out;
    }); assert.deepEqual(bad, []);
  });
}];

const plein = async ({ p, menu, ferme, couleur, pipette, touch, stroke, guide, pixel, dark, status, shot, step }, nom) => {
  const { width: W, height: H } = p.viewportSize();
  await step('la feuille couvre tout l’écran, le HUD flotte sans rien cacher d’opaque', async () => {
    await p.tap('[data-id=chat]'); await p.waitForTimeout(1000); await shot(`16-${nom}`);
    const s = await p.locator('#stage').boundingBox(); assert.deepEqual([s.x, s.y, s.width, s.height], [0, 0, W, H]); assert.equal(await p.evaluate(() => getComputedStyle(document.getElementById('stage')).backgroundColor), 'rgb(255, 255, 255)');
    for (const id of ['top']) assert.equal(await p.evaluate(id => getComputedStyle(document.getElementById(id)).backgroundColor, id), 'rgba(0, 0, 0, 0)');
    for (const b of await p.locator('#draw button:visible').all()) { const r = await b.boundingBox(); if (!await b.evaluate(e => !!e.closest('#pencils'))) assert.ok(r.x >= -1 && r.x + r.width <= W + 1 && r.y >= -1 && r.width >= 43.5, await b.getAttribute('id')); }
    // La colonne tient sans se chevaucher, le modèle profite de la hauteur, et rien ne reste en bas.
    const c = await p.evaluate(() => [...document.getElementById('outils').children].filter(e => e.offsetParent).map(e => { const r = e.getBoundingClientRect(); return [r.top, r.bottom, r.left, r.width, r.height]; })); c.forEach(([y, , , w, h], i) => { assert.ok(w >= 43.5 && h >= 43.5); if (i) assert.ok(y >= c[i - 1][1] - .5); }); assert.ok(c[0][2] < 20 && c.at(-1)[1] <= H);
    assert.equal(await p.isVisible('#tray'), false); assert.equal(await p.isVisible('#finish'), false);
    const [haut, bas] = await hauteur(p); assert.ok((bas - haut) / H >= (W > 900 ? .7 : .8), 'modèle trop petit : ' + (bas - haut) / H);
  });
  await step('le modèle guidé se trace', async () => { for (let i = 0; i < 2; i++) await stroke(await guide(i)); assert.match(await status(), /^Forme 3 sur/); });
  await step('les panneaux s’ouvrent à côté de la colonne ; en libre, les crayons reviennent en bas', async () => {
    await p.tap('#brushBtn'); await p.waitForTimeout(150); await shot(`17-${nom}-pinceaux`); await p.tap('[data-brush=pinceau]'); assert.equal(await p.isVisible('#brushes'), false);
    for (const [b, m] of [['menuBtn', 'menu'], ['colorBtn', 'colors'], ['layersBtn', 'layers']]) { await p.tap('#' + b); await p.waitForTimeout(150); await shot(`18-${nom}-${m}`); const r = await p.locator('#' + m).boundingBox(), c = await p.locator('#outils').boundingBox(); assert.ok((m === 'menu' || r.x >= c.x + c.width) && r.y >= 0 && r.x + r.width <= W && r.y + r.height <= H, m); await ferme(); }
    await menu('#free'); assert.ok((await p.locator('#tray').boundingBox()).y > H - 120); assert.ok(await p.isVisible('#finish')); await couleur('Rouge');
  });
  await step('on dessine jusque sous les bords du HUD, qui s’efface pendant le trait', async () => {
    const x = Math.round(W * .36), pts = [[x, H - 90], [x - 10, H - 60], [x - 20, H - 30], [x - 30, H - 6]];
    await touch('touchStart', pts[0]); for (const q of pts.slice(1)) await touch('touchMove', q); await p.waitForTimeout(450);
    assert.ok(await p.evaluate(() => getComputedStyle(document.getElementById('outils')).opacity) < .2); await shot(`19-${nom}-trace`); const disc = await p.locator('#loupe').boundingBox(); assert.equal(disc.width, disc.height); assert.ok(disc.x > 58 && disc.y > 8); await touch('touchEnd'); assert.ok((await pixel('ink', x - 20, H - 30))[3] > 200);
    await p.waitForTimeout(600); assert.equal(await p.evaluate(() => getComputedStyle(document.getElementById('outils')).opacity), '1');
    await stroke([[x, 100], [x, 60], [x, 30], [x, 4]]); assert.ok((await pixel('ink', x, 30))[3] > 200);
  });
  await step('la gomme a sa taille, et les crayons restent là', async () => {
    await p.tap('[data-tool=gomme]'); assert.ok(await p.isVisible('#tray')); assert.ok(await p.isVisible('#thick')); const n = await dark('ink'); await stroke([[W * .36, 100], [W * .36, 60], [W * .36, 30]]); assert.ok(await dark('ink') < n); await shot(`20-${nom}-gomme`);
  });
  await step('l’export contient l’encre hors de la page', async () => {
    await p.tap('#finish'); await p.waitForSelector('#done:not([hidden])'); await p.waitForTimeout(150); await shot(`20-${nom}-fin`);
    const [w, h, b, page] = await p.evaluate(async () => {
      const db = await new Promise(ok => { const r = indexedDB.open('calque', 1); r.onsuccess = () => ok(r.result); }), d = Engine.Drawing.from(JSON.parse(await new Promise(ok => { const r = db.transaction('dessins').objectStore('dessins').get('chat'); r.onsuccess = () => ok(r.result); }))); db.close();
      const i = document.getElementById('result'); return [i.naturalWidth, i.naturalHeight, d.bounds(), [d.w, d.h]];
    });
    assert.ok(nom === 'ipad' || b.h > page[1], 'rien hors de la page'); assert.ok(Math.abs(w / h - b.w / b.h) < .01 && Math.max(w, h) > 1600, w + '×' + h);
    for (const id of ['share', 'resume', 'other']) { const r = await p.locator('#' + id).boundingBox(); assert.ok(r.y >= 0 && r.y + r.height <= H, id + ' hors de l’écran'); }
  });
};
parcours.horizontal = [COUCHE, T => plein(T, 'iphone')];
parcours.ipad = [IPAD, T => plein(T, 'ipad')];

// Les dessins des versions 1 à 3, guidés par les anciens modèles : ils s'ouvrent comme avant, sans le nouveau modèle, et se continuent librement.
const range = (p, o) => p.evaluate(async o => { const db = await new Promise(ok => { const r = indexedDB.open('calque', 1); r.onsuccess = () => ok(r.result); }); await new Promise(ok => { const t = db.transaction('dessins', 'readwrite'); for (const id in o) t.objectStore('dessins').put(JSON.stringify(o[id]), id); t.oncomplete = ok; }); db.close(); }, o).then(() => p.reload()).then(() => p.waitForSelector('.sheet'));
parcours.ancien = [COUCHE, async ({ p, menu, ferme, couleur, pipette, stroke, dark, status, pixel, shot, step }) => {
  const V3 = JSON.parse(fs.readFileSync(path.join(__dirname, 'dessins-v3.json'), 'utf8'));
  await step('un vrai dessin de la version 3 garde ses deux couches, sa note et ses étoiles', async () => {
    await range(p, V3); assert.match(await p.getAttribute('[data-id=chat]', 'aria-label'), /réussi à 99 %/); assert.equal(await p.textContent('[data-id=fleur] small'), 'Commencé'); await p.waitForTimeout(1900); await shot('21-accueil');
    await p.tap('[data-id=chat]'); assert.match(await status(), /^Réussi à 99 %/); const l = await dark('lines'), n = await dark('ink'); assert.ok(l > 5000 && n > 5000); assert.equal(await p.locator('#model path').evaluateAll(l => l.filter(e => e.getAttribute('d')).length), 0, 'le nouveau modèle se voit'); await shot('21-v3');
    await couleur('Vert'); await stroke([[330, 200], [420, 210], [520, 200]]); assert.equal(await dark('lines'), l); assert.ok(await dark('ink') > n); await p.tap('#undo');      // on colorie sous les contours
    await p.tap('[data-tool=gomme]'); assert.ok(await p.isVisible('#keepLines')); await stroke([[330, 200], [420, 210], [520, 200]]); assert.equal(await dark('lines'), l, 'la gomme protège les contours'); await p.tap('#undo'); await p.tap('#keepLines'); await stroke([[330, 200], [420, 210], [520, 200]]); assert.ok(await dark('lines') < l); await p.tap('#undo'); assert.equal(await dark('lines'), l); await menu('#back');
  });
  await step('commencé, il se continue librement ; tout effacer rend le nouveau modèle, annuler rend le dessin', async () => {
    await p.tap('[data-id=fleur]'); const l = await dark('lines'); assert.ok(l > 2000); assert.match(await status(), /d’avant/); assert.equal(await p.isVisible('#guided'), false); await stroke([[300, 100], [340, 200], [300, 260]]); assert.equal(await dark('lines'), l); assert.ok(await dark('ink') > 100); await shot('22-v3-fleur');
    await menu('#clear'); await p.tap('#yes'); assert.match(await status(), / 1 sur /); assert.equal(await dark('lines'), 0); assert.ok(await p.locator('#model .damier, #model .band').count()); await p.waitForTimeout(900); await shot('22-v3-efface');
    await p.tap('#undo'); assert.match(await status(), /d’avant/); assert.ok(Math.abs(await dark('lines') - l) < 60); await p.waitForTimeout(200); await p.reload(); await p.waitForSelector('#draw:not([hidden])'); assert.ok(Math.abs(await dark('lines') - l) < 60); await menu('#back');
  });
  await step('un dessin de la version 1 aussi', async () => {
    const t = (g, ...q) => ({ t: g % 2 ? 'feutre' : 'crayon', c: '#1d43d8', w: 13, p: q, g, n: 90 });
    await range(p, { coeur: { w: 1000, h: 1400, s: [t(0, 500, 500, 300, 380, 150, 560, 500, 1000), t(1, 500, 500, 700, 380, 850, 560, 500, 1000), { t: 'feutre', c: '#ff861c', w: 58, p: [300, 600, 500, 620, 700, 600] }, { t: 'gomme', c: '#1e1e24', w: 92.8, p: [480, 500, 500, 700] }], free: false } });
    assert.match(await p.getAttribute('[data-id=coeur]', 'aria-label'), /réussi à 90 %/); await p.tap('[data-id=coeur]'); assert.match(await status(), /^Réussi à 90 %/); assert.ok(await dark('lines') > 1000); assert.ok(await dark('ink') > 1000); await shot('21-v1');
  });
}];

parcours.loupe = [COUCHE, async ({ p, menu, ferme, couleur, pipette, touch, stroke, guide, shot, step }) => {
  const side = () => p.evaluate(() => { const r = document.getElementById('loupe').getBoundingClientRect(); return r.left + r.width / 2 < innerWidth / 2 ? 'gauche' : 'droite'; }), on = () => p.evaluate(() => document.getElementById('loupe').classList.contains('on'));
  await step('elle paraît en traçant, montre l’encre, change de côté et s’en va', async () => {
    await p.tap('[data-id=chat]'); assert.match(await p.textContent('#loupeTip'), /tourne-les pour tourner/); await p.waitForTimeout(900); await shot('22-gestes'); await stroke(await guide(0)); assert.match(await p.textContent('#loupeTip'), /tourne-les pour tourner/); await p.tap('#undo');
    await menu('#back'); await p.tap('[data-id=chat]'); assert.equal(await p.locator('#loupeTip').count(), 0); await p.waitForTimeout(300); await touch('touchStart', [700, 300]); await p.waitForTimeout(60); assert.equal(await on(), true, 'elle attend que le doigt bouge'); await touch('touchEnd'); assert.equal(await on(), false);
    const g = await guide(0); await touch('touchStart', g[0]); for (const q of g.slice(1, 24)) await touch('touchMove', q); await p.waitForTimeout(250); assert.ok(await on()); await shot('22-loupe'); const disc = await p.locator('#loupe').boundingBox(); assert.deepEqual([disc.width, disc.height], [121, 121]);
    assert.match(await p.textContent('#loupeTip'), /dans le menu/);
    const c = await p.evaluate(() => { const c = document.querySelector('#loupe canvas'), a = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < a.length; i += 4) if (a[i] + a[i + 1] + a[i + 2] < 650) n++; return n / (a.length / 4); }); assert.ok(c > .03, 'loupe vide');
    await touch('touchMove', [500, 300]); await p.waitForTimeout(250); const a = await side(); await touch('touchMove', a === 'gauche' ? [120, 100] : [780, 100]); await p.waitForTimeout(250); assert.notEqual(await side(), a);
    await touch('touchEnd'); assert.equal(await on(), false);
  });
  await step('elle se désactive, même sur la page blanche, et on s’en souvient', async () => {
    await menu('#back'); await p.tap('[data-id=page]'); await p.tap('#menuBtn'); await p.waitForTimeout(100); await shot('23-options'); await p.tap('#loupeBtn'); await ferme();
    await p.waitForTimeout(400); await p.reload(); await p.waitForSelector('#draw:not([hidden])'); await touch('touchStart', [200, 200]); await touch('touchMove', [240, 220]); await touch('touchMove', [300, 220]); await p.waitForTimeout(60); assert.equal(await on(), false); await touch('touchEnd');
  });
}];

// Les défauts trouvés à la relecture.
const graine = (p, id, s, w = 1400) => p.evaluate(async ([id, s, w]) => {
  const db = await new Promise(ok => { const r = indexedDB.open('calque', 1); r.onsuccess = () => ok(r.result); });
  await new Promise(ok => { const t = db.transaction('dessins', 'readwrite'); t.objectStore('dessins').put(JSON.stringify({ w, h: 1000, s, free: false }), id); t.oncomplete = ok; }); db.close();
}, [id, s, w]).then(() => p.reload()).then(() => p.waitForSelector('.sheet'));
parcours.lissage = [COUCHE, async ({ p, menu, ferme, couleur, pipette, stroke, pixel, shot, step }) => {
  const vague = Array.from({ length: 90 }, (_, i) => [200 + i * 5, 200 + 2.5 * Math.sin(i * 1.1)]);
  // L'ondulation du bord haut du trait, en pixels d'écran.
  const bosses = () => p.evaluate(() => { const c = document.getElementById('ink'), k = c.width / c.clientWidth, h = []; for (let x = 260; x < 590; x += 3) { const d = c.getContext('2d').getImageData(Math.round(x * k), Math.round(150 * k), 1, Math.round(100 * k)).data; let y = 0; while (y * 4 < d.length && d[y * 4 + 3] < 128) y++; h.push(y / k); } return Math.max(...h) - Math.min(...h); });
  await step('un trait tremblé sort lisse, et la réglette le change', async () => {
    await p.tap('[data-id=page]'); await wait(500); await stroke(vague); const doux = await bosses(); await shot('28-lissage'); await p.tap('#undo');
    await p.tap('#menuBtn'); await shot('28-reglette'); const r = await p.locator('#liss').boundingBox(); await p.touchscreen.tap(r.x + 20, r.y + 22); await ferme(); await stroke(vague); const brut = await bosses(); await shot('28-brut');
    assert.ok(doux < 1, 'lissé : ' + doux); assert.ok(brut > 3, 'brut : ' + brut); await p.reload(); await p.waitForSelector('#draw:not([hidden])'); assert.equal(await p.inputValue('#liss input'), '0');
  });
}];
parcours.fluide = [IPAD, async ({ p, menu, ferme, couleur, pipette, touch, stroke, pinch, pixel, zoom, guide, shot, step }) => {
  const net = () => p.evaluate(() => !('flou' in document.getElementById('paper').dataset));
  await step('la gomme efface sous le doigt, avant le lever', async () => {
    await graine(p, 'page', [{ t: 'feutre', c: '#1d43d8', w: 600, p: [100, 500, 1300, 500] }]); await p.evaluate(() => openDrawing('page')); await p.tap('[data-tool=gomme]');
    await touch('touchStart', [400, 410]); for (let x = 406; x <= 760; x += 6) await touch('touchMove', [x, 410]); await p.evaluate(() => new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok))));
    for (const x of [420, 600, 755]) assert.equal((await pixel('ink', x, 410))[3], 0, 'pas effacé en ' + x); await touch('touchEnd'); await menu('#back');
  });
  const r = n => ((n * 7919) % 1000) / 1000, traits = Array.from({ length: 200 }, (_, i) => { const q = []; let x = r(i) * 1400, y = r(i + 300) * 1000, a = r(i + 600) * 6; for (let k = 0; k < 90; k++) { a += r(i * 90 + k) * .8 - .4; x += Math.cos(a) * 9; y += Math.sin(a) * 9; q.push(Math.round(x), Math.round(y)); } return { t: ['crayon', 'pastel', 'stylo', 'aquarelle'][i % 4], c: ['#1d43d8', '#e2302b', '#1c8a4c'][i % 3], w: 26, p: q }; });
  const encre = async () => { const { data, width, height } = await p.evaluate(async b => { const i = new Image(); i.src = 'data:image/png;base64,' + b; await i.decode(); const c = document.createElement('canvas'); c.width = 236; c.height = 164; const g = c.getContext('2d'); g.drawImage(i, 0, 0, 236, 164); return { data: [...g.getImageData(0, 0, 236, 164).data], width: 236, height: 164 }; }, (await p.screenshot()).toString('base64')); let gauche = 0, droite = 0; for (let y = 30; y < height - 30; y++) for (let x = 0; x < width; x++) { const o = (y * width + x) * 4; if (Math.min(data[o], data[o + 1], data[o + 2]) < 225) x < width / 2 ? gauche++ : droite++; } return [gauche, droite]; };
  await step('déplacer un gros dessin zoomé ne montre jamais de blanc, et il redevient net sans lever les doigts', async () => {
    await graine(p, 'page', traits); await p.evaluate(() => openDrawing('page')); await wait(900); await pinch([540, 410], [640, 410], [440, 410], [740, 410]); await wait(2500); assert.ok(await net());
    await touch('touchStart', [300, 400]); await touch('touchStart', [300, 400], [400, 400]); for (let i = 1; i <= 25; i++) { await touch('touchMove', [300 + i * 20, 400], [400 + i * 20, 400]); await wait(16); }
    await p.evaluate(() => { window.raf = requestAnimationFrame; window.attente = []; window.requestAnimationFrame = f => attente.push(f); }); await touch('touchMove', [804, 400], [904, 400]);      // on regarde avant le repeint
    const [g, d] = await encre(), flou = !await net(); await shot('26-deplace'); assert.ok(flou); await p.evaluate(() => { window.requestAnimationFrame = raf; attente.forEach(f => raf(f)); }); await touch('touchMove', [800, 400], [900, 400]); assert.ok(g > d * .4, `à gauche ${g}, à droite ${d}`);
    for (let i = 0; i < 40 && !await net(); i++) await wait(100); assert.ok(await net(), 'toujours flou'); await shot('26-deplace-net'); await touch('touchEnd', [900, 400, 0]); await touch('touchEnd');
  });
  await step('dessiner juste après un zoom part tout de suite, et reste à sa place', async () => {
    await couleur('Noir'); await pinch([440, 410], [740, 410], [500, 410], [680, 410]); await p.evaluate(() => document.addEventListener('pointerdown', () => { window.b = performance.now(); })); await p.evaluate(() => document.getElementById('stage').addEventListener('pointerdown', () => { window.a = performance.now(); }, true));
    await pinch([440, 410], [740, 410], [500, 410], [680, 410]).catch(() => {}); await touch('touchStart', [200, 300]); for (let x = 206; x <= 900; x += 20) await touch('touchMove', [x, 300]);
    const gel = await p.evaluate(() => b - a); assert.ok(gel < 60, 'gel de ' + gel); await wait(60); assert.ok((await pixel('live', 400, 300))[3] > 200); await shot('27-apres-zoom'); await touch('touchEnd');
    assert.deepEqual(await pixel('ink', 400, 300), [30, 30, 36, 255]); for (let i = 0; i < 40 && !await net(); i++) await wait(100); assert.ok(await net()); assert.deepEqual(await pixel('ink', 400, 300), [30, 30, 36, 255]); await shot('27-apres-zoom-net');
  });
  await step('gommer juste après un zoom : l’effet tient quand l’image redevient nette', async () => {
    await pinch([500, 410], [680, 410], [440, 410], [740, 410]); await p.tap('[data-tool=gomme]'); await touch('touchStart', [300, 500]); for (let x = 310; x <= 700; x += 10) await touch('touchMove', [x, 500]); await wait(400); assert.equal((await pixel('ink', 500, 500))[3], 0); await touch('touchEnd');
    for (let i = 0; i < 40 && !await net(); i++) await wait(100); assert.equal((await pixel('ink', 500, 500))[3], 0); await menu('#back');
  });
  await step('au lever, chaque pinceau laisse la même image qu’un repeint', async () => {
    await graine(p, 'page', []); await p.tap('[data-id=page]');
    const bad = []; for (const id of ['pastel', 'neon', 'crayon', 'aquarelle', 'aerographe', 'stylo']) {
      await p.evaluate(id => document.querySelector(`[data-brush=${id}]`).click(), id); await stroke(Array.from({ length: 60 }, (_, i) => [300 + i * 9, 400 + 90 * Math.sin(i / 5)]));
      const d = await p.evaluate(() => { const c = document.getElementById('ink'), lis = () => c.getContext('2d').getImageData(0, 0, c.width, c.height).data, a = lis(); document.getElementById('undo').click(); document.getElementById('redo').click(); const b = lis(); let d = 0; for (let i = 3; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) > 2) d++; return d; });
      if (d > 30) bad.push(id + ' ' + d); await p.tap('#undo');
    } assert.deepEqual(bad, []); await menu('#back');
  });
}];

parcours.relecture = [COUCHE, async ({ p, menu, ferme, couleur, pipette, ctx, touch, stroke, pinch, pixel, auto, zoom, dark, guide, status, shot, step }) => {
  const pas = id => p.evaluate(async id => { const db = await new Promise(ok => { const r = indexedDB.open('calque', 1); r.onupgradeneeded = () => r.result.createObjectStore('dessins'); r.onsuccess = () => ok(r.result); }), v = await new Promise(ok => { const r = db.transaction('dessins').objectStore('dessins').get(id); r.onsuccess = () => ok(r.result); }); db.close(); return v ? JSON.parse(v).s.length : 0; }, id);
  await step('un pincement dont un doigt touche la trousse zoome, sans trait ni changement de couleur', async () => {
    await p.tap('[data-id=page]'); const a = await p.getAttribute('#auto', 'aria-pressed'); await touch('touchStart', [300, 365]); await wait(40); await touch('touchStart', [300, 365], [300, 200]);
    for (let i = 1; i <= 10; i++) { await touch('touchMove', [300, 365], [300, 200 - i * 9]); await wait(16); } await touch('touchEnd', [300, 365, 0]); await touch('touchEnd'); await wait(300);
    assert.ok(await zoom() > 120, 'zoom ' + await zoom()); assert.equal(await dark('ink'), 0); assert.equal(await p.getAttribute('#auto', 'aria-pressed'), a); await p.tap('#resetView'); await wait(300);
  });
  await step('une main posée depuis longtemps sur la trousse n’empêche pas de dessiner', async () => {
    await touch('touchStart', [300, 365]); await wait(600); await touch('touchStart', [300, 365], [300, 200]); await touch('touchMove', [300, 365], [360, 200]); await touch('touchEnd', [300, 365, 0]); await touch('touchEnd'); assert.ok(await dark('ink') > 100); await p.tap('#undo'); await p.tap('#auto');
  });
  await step('page blanche : hors de l’encre, Auto garde la dernière couleur', async () => {
    await couleur('Rouge'); await stroke([[200, 120], [260, 120], [320, 120]]); await couleur('Bleu'); await stroke([[200, 250], [260, 250], [320, 250]]); await p.tap('#auto');
    await stroke([[260, 120], [300, 150]]); assert.equal(await auto(), '#e2302b'); await stroke([[500, 180], [560, 180]]); assert.equal(await auto(), '#e2302b'); await p.tap('#auto'); assert.equal(await auto(), '#e2302b', 'retoucher Auto');
  });
  await step('la pipette lit la vraie couleur d’un arc-en-ciel', async () => {
    await couleur('Rouge'); await p.evaluate(() => document.querySelector('[data-brush=arcenciel]').click()); await stroke(Array.from({ length: 30 }, (_, i) => [420 + i * 12, 300]));
    for (const x of [480, 600, 740]) { const [r, g, b] = await pixel('ink', x, 300); await pipette(); await touch('touchStart', [x, 300]); await touch('touchEnd'); const c = await p.evaluate(() => getComputedStyle(document.getElementById('draw')).getPropertyValue('--tint')); assert.ok(Math.hypot(...[r, g, b].map((v, i) => v - parseInt(c.slice(1 + 2 * i, 3 + 2 * i), 16))) < 30, `${c} au lieu de ${[r, g, b]}`); }
    await p.evaluate(() => document.querySelector('[data-brush=stylo]').click());
  });
  await step('la base se coupe : elle est rouverte et rien n’est perdu', async () => {
    const n = await pas('page'), cdp = await ctx.newCDPSession(p); await cdp.send('Storage.clearDataForOrigin', { origin: new URL(p.url()).origin, storageTypes: 'indexeddb' }); await wait(200);
    await stroke([[200, 200], [300, 200]]); await wait(400); assert.equal(await pas('page'), n + 1); assert.equal(await p.evaluate(() => document.getElementById('toast').className), ''); await menu('#back');
  });
  await step('un dessin entièrement gommé n’est pas un dessin', async () => {
    await p.tap('[data-id=chat]'); await stroke(await guide(0)); await menu('#clear'); await p.tap('#yes'); assert.match(await status(), /^Forme 1 sur/); await stroke(await guide(0, { b: .4 })); await p.tap('[data-tool=gomme]'); await stroke(await guide(0, { w: 0, b: .45 })); assert.match(await status(), /^Forme 1 sur/);
    await menu('#finish'); assert.match(await p.textContent('#toast'), /Fais d’abord/); await menu('#back'); assert.equal(await p.textContent('[data-id=chat] small'), '');
    await p.evaluate(() => openDrawing('page')); await menu('#clear'); await p.tap('#yes'); await stroke([[300, 200], [340, 200]]); await p.tap('[data-tool=gomme]'); await stroke([[280, 200], [320, 200], [365, 200]]); await p.tap('#finish'); assert.match(await p.textContent('#toast'), /Tout est gommé/); await p.tap('#undo'); await menu('#back');
  });
  await step('Terminer puis Retour aussitôt reste à l’accueil ; quitter pendant un trait ne bloque rien', async () => {
    await p.tap('[data-id=page]'); await p.evaluate(() => { document.getElementById('finish').click(); document.getElementById('back').click(); }); await wait(500); assert.ok(await p.isVisible('#home')); assert.equal(await p.isVisible('#done'), false);
    await p.evaluate(() => openDrawing('page')); const n = await pas('page'); await p.mouse.move(300, 150); await p.mouse.down(); await p.mouse.move(360, 160, { steps: 5 }); await p.evaluate(() => document.getElementById('back').click()); await p.mouse.up();
    await p.evaluate(() => openDrawing('page')); await stroke([[300, 220], [380, 220]]); await wait(200); assert.equal(await pas('page'), n + 2); await menu('#back');
  });
}];

// La version 1 est installée, puis la 2 est mise en ligne : la première ouverture doit déjà la montrer.
parcours.maj = [COUCHE, async ({ p, menu, ferme, couleur, pipette, url, server, step }) => {
  await step('la mise à jour se voit dès la première ouverture', async () => {
    const neuf = server.listeners('request')[0], sw = `const V='calque-1';self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.add('./')).then(()=>self.skipWaiting())));self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));self.addEventListener('fetch',e=>e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(r=>r||fetch(e.request))))`;
    await p.goto('about:blank'); server.removeAllListeners('request'); server.on('request', (q, r) => { r.writeHead(200, { 'content-type': q.url.endsWith('.js') ? 'text/javascript' : 'text/html' }); r.end(q.url.endsWith('sw.js') ? sw : '<h1 id=vieux>v1</h1><script>navigator.serviceWorker.register("sw.js")</script>'); });
    const q = await p.context().newPage(); await q.goto(url); await q.evaluate(async () => { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); for (const k of await caches.keys()) await caches.delete(k); }); await q.reload(); await q.waitForFunction(() => navigator.serviceWorker.controller && caches.has('calque-1')); await q.close();
    server.removeAllListeners('request'); server.on('request', neuf); await p.goto(url); await p.waitForSelector('.sheet'); assert.equal(await p.evaluate(() => typeof Hud), 'object');
  });
}];

parcours.formats = [COUCHE, async ({ p, menu, ferme, shot, step }) => {
  await step('petits et grands écrans, mode sombre : rien ne se chevauche, chaque cible fait 44 px', async () => {
    for (const [n, w, h] of [['se1', 568, 320], ['safari', 740, 340], ['se', 667, 375], ['max', 932, 430], ['ipad-debout', 820, 1180]]) {
      await p.setViewportSize({ width: w, height: h }); await p.emulateMedia({ colorScheme: 'dark' }); await p.reload(); await p.waitForSelector('.sheet'); await p.waitForTimeout(200); await shot(`24-${n}`);
      const juste = () => p.evaluate(() => {
        const l = [...document.querySelectorAll('#outils>*,#top>*,#history>*,#tray>*')].filter(b => b.offsetParent && b.offsetWidth && !b.matches('.gap,#history')).map(b => [b.id || b.dataset.tool, b.getBoundingClientRect()]), faux = [];
        for (const [id, r] of l) { if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) faux.push(id + ' hors écran'); if (id !== 'status' && (r.width < 43.5 || r.height < 43.5)) faux.push(`${id} ${r.width}×${r.height}`); }
        l.forEach(([a, r], i) => l.slice(i + 1).forEach(([b, q]) => { if (r.left < q.right - 1 && q.left < r.right - 1 && r.top < q.bottom - 1 && q.top < r.bottom - 1) faux.push(a + ' sur ' + b); })); return faux;
      });
      await p.evaluate(() => document.querySelector('[data-id=fusee]').click()); await p.waitForTimeout(900); assert.deepEqual(await juste(), [], n); await shot(`25-${n}`); assert.ok(await p.evaluate(() => document.getElementById('thick').offsetHeight >= 76), 'réglette trop courte');
      for (const b of ['menu', 'color', 'brush', 'layers']) { await p.tap(`#${b}Btn`); assert.ok(await p.evaluate(() => { const m = document.querySelector('.menu.open'), r = m.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && m.scrollWidth <= m.clientWidth + 1; }), `${b} ${n}`); await ferme(); }
      await menu('#free'); await p.waitForTimeout(100); assert.deepEqual(await juste(), [], n + ' libre'); await shot(`25-${n}-libre`); await menu('#back');
    }
  });
  await step('sur tous les modèles, le dessin occupe au moins 80 % de la hauteur d’un iPhone', async () => {
    await p.setViewportSize(COUCHE.viewport); await p.emulateMedia({ reducedMotion: 'reduce' }); await p.reload(); await p.waitForSelector('.sheet');
    assert.deepEqual(await p.evaluate(async () => {
      const out = []; for (const m of MODELS) { document.querySelector(`[data-id=${m.id}]`).click(); const g = document.querySelector('#model g g').getScreenCTM(), y = m.strokes.flatMap(d => guide(d).pts.filter((_, i) => i % 2)).map(y => y * g.d + g.f), a = Math.min(...y), b = Math.max(...y); if ((b - a) / innerHeight < .8) out.push(m.id + ' ' + ((b - a) / innerHeight).toFixed(2)); document.getElementById('back').click(); } return out;
    }), []);
  });
}];

/* ---------- Calques, pot de peinture, sons, galerie ---------- */
const toucher = async (touch, x, y) => { await touch('touchStart', [x, y]); await touch('touchEnd'); };
const image = p => p.evaluate(() => { const c = document.createElement('canvas'), s = document.getElementById('ink'); c.width = s.width; c.height = s.height; const g = c.getContext('2d'); for (const id of ['sous', 'ink', 'lines']) { const e = document.getElementById(id); if (e.width > 1) g.drawImage(e, 0, 0); } const d = g.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i++) n = (n * 31 + d[i]) | 0; return n; });
parcours.calques = [COUCHE, async ({ p, menu, ferme, couleur, pipette, touch, stroke, guide, pixel, pinch, status, dark, shot, step }) => {
  const panneau = async (...choix) => { await p.tap('#layersBtn'); for (const c of choix) await p.tap(c); await ferme(); };
  await step('chaque calque a son encre ; la gomme n’agit que sur le sien', async () => {
    await p.tap('[data-id=page]'); await couleur('Rouge'); await stroke([[200, 150], [400, 150], [600, 150]]); assert.equal(await p.evaluate(() => document.getElementById('sous').width), 1);
    await panneau('[data-fait=ajoute]'); await couleur('Bleu'); await stroke([[400, 80], [400, 150], [400, 240]]); assert.ok(proche(await pixel('sous', 300, 150), '#e2302b')); assert.equal((await pixel('ink', 300, 150))[3], 0); assert.ok(proche(await pixel('ink', 400, 200), '#1d43d8'));
    await p.tap('[data-tool=gomme]'); await stroke([[300, 150], [400, 150], [500, 150]]); assert.ok(proche(await pixel('sous', 400, 150), '#e2302b')); assert.equal((await pixel('ink', 400, 150))[3], 0); await p.tap('[data-tool=gomme]'); await stroke([[560, 80], [560, 240]]);
    await p.tap('#layersBtn'); await wait(150); await shot('50-calques'); assert.equal(await p.locator('.rang').count(), 2); await ferme();
  });
  await step('monter, descendre, cacher, supprimer, et revenir par Annuler', async () => {
    await panneau('[data-fait=descend]'); assert.ok(proche(await pixel('lines', 400, 150), '#e2302b')); const b = await image(p); await panneau('[data-fait=monte]'); const a = await image(p); assert.notEqual(a, b);
    await panneau('[data-oeil="0"]'); assert.equal(await p.evaluate(() => document.getElementById('sous').width), 1); await panneau('[data-oeil="0"]'); assert.equal(await image(p), a);
    await panneau('[data-fait=ote]'); assert.equal(await dark('ink') > 100, true); assert.ok(proche(await pixel('ink', 300, 150), '#e2302b')); assert.equal((await pixel('ink', 400, 200))[3], 0); await p.tap('#undo'); assert.equal(await image(p), a); await p.tap('#redo'); assert.notEqual(await image(p), a); await p.tap('#undo');
    await panneau('[data-k="0"]'); assert.ok(proche(await pixel('lines', 400, 200), '#1d43d8')); assert.equal(await image(p), a);
  });
  await step('cinq calques au plus, gardés à la réouverture, avec trois canvas', async () => {
    for (let i = 0; i < 3; i++) await panneau('[data-fait=ajoute]'); await p.tap('#layersBtn'); assert.equal(await p.locator('.rang').count(), 5); assert.ok(await p.isDisabled('[data-fait=ajoute]')); const r = await p.locator('#layers').boundingBox(); assert.ok(r.y >= 0 && r.y + r.height <= 390); await shot('51-cinq'); await ferme();
    await couleur('Vert'); await stroke([[200, 200], [700, 200]]); const a = await image(p); await wait(300); await p.reload(); await p.waitForSelector('#draw:not([hidden])'); assert.equal(await image(p), a); assert.equal(await p.textContent('#layersBtn b'), '4');
    await pinch([397, 200], [447, 200], [317, 200], [527, 200]); await p.tap('#resetView'); await wait(700); assert.equal(await image(p), a, 'zoomer puis revenir change l’image');
    await p.tap('#finish'); await p.waitForSelector('#done:not([hidden])'); const c = await p.evaluate(async () => { const i = document.getElementById('result'); await i.decode(); const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const g = c.getContext('2d'); g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data, n = { '226,48,43': 0, '29,67,216': 0, '28,138,76': 0 }; for (let i = 0; i < d.length; i += 4) { const k = d[i] + ',' + d[i + 1] + ',' + d[i + 2]; if (k in n) n[k]++; } return Object.values(n); }); assert.ok(c.every(n => n > 500), c.join()); await p.tap('#other');
  });
  await step('le modèle se suit sur son calque ; ajouter un calque passe en libre, Guidé y ramène', async () => {
    await p.tap('[data-id=chat]'); await stroke(await guide(0)); assert.match(await status(), / 2 sur /); await panneau('[data-fait=ajoute]'); assert.ok(await p.isVisible('#tray')); await stroke([[300, 100], [500, 220]]); assert.ok(await dark('sous') > 500);
    await menu('#guided'); assert.ok(await dark('ink') > 500); assert.ok(await dark('lines') > 100); await wait(900); await shot('52-guide-calques'); await stroke(await guide(1)); assert.match(await status(), / 3 sur /); await p.tap('#layersBtn'); await p.tap('[data-k="0"]'); assert.ok(await p.isDisabled('[data-fait=ote]')); await ferme(); await menu('#back');
  });
}];

parcours.pot = [COUCHE, async ({ p, contour, menu, ferme, couleur, touch, stroke, guide, dedans, total, pixel, taps, dark, shot, step }) => {
  const cercle = (x, y, r, de = 0, a = 6.3) => Array.from({ length: 60 }, (_, i) => [x + r * Math.cos(de + (a - de) * i / 59), y + r * Math.sin(de + (a - de) * i / 59)]);
  await step('un toucher remplit jusqu’au trait, sans liseré et sans déborder ; annulable', async () => {
    await p.tap('[data-id=page]'); await couleur('Noir'); await stroke(cercle(250, 180, 80)); await p.tap('[data-tool=pot]'); await couleur('Jaune'); assert.equal(await p.getAttribute('[data-tool=pot]', 'aria-pressed'), 'true');
    await p.evaluate(() => { const z = Pot.zone; Pot.zone = (...a) => { const t = performance.now(), r = z(...a); window.temps = performance.now() - t; return r; }; }); await toucher(touch, 250, 180); await shot('53-pot'); assert.ok(proche(await pixel('ink', 250, 180), '#ffc914')); assert.ok(proche(await pixel('ink', 200, 140), '#ffc914')); assert.equal((await pixel('ink', 400, 180))[3], 0);
    const pale = await p.evaluate(() => { const c = document.getElementById('ink'), k = c.width / c.clientWidth, g = c.getContext('2d'); let n = 0; for (let a = 0; a < 6.28; a += .05) { const d = g.getImageData(Math.round((250 + 60 * Math.cos(a)) * k), Math.round((180 + 60 * Math.sin(a)) * k), 1, 1).data; if (d[3] < 250) n++; for (let r = 60; r < 80; r += .4) { const d = g.getImageData(Math.round((250 + r * Math.cos(a)) * k), Math.round((180 + r * Math.sin(a)) * k), 1, 1).data; if (d[3] < 250 || d[2] > 90) n++; } } return n; }); assert.equal(pale, 0, 'liseré');
    console.log('    pot : ' + await p.evaluate(() => Math.round(temps)) + ' ms'); await p.tap('#undo'); assert.equal((await pixel('ink', 250, 180))[3], 0); await p.tap('#redo'); assert.ok(proche(await pixel('ink', 250, 180), '#ffc914'));
  });
  await step('un petit trou dans le trait ne fuit pas ; le fond va jusqu’aux bords ; on repeint par-dessus', async () => {
    await p.tap('#brushBtn'); await couleur('Noir'); await stroke(cercle(520, 180, 70, .12, 6.28)); await p.tap('[data-tool=pot]'); await couleur('Rose'); await toucher(touch, 520, 180); assert.ok(proche(await pixel('ink', 520, 180), '#ff6cad')); assert.equal((await pixel('ink', 650, 180))[3], 0, 'fuite');
    await couleur('Turquoise'); await toucher(touch, 700, 100); await shot('54-fond'); for (const [x, y] of [[1, 1], [842, 388], [2, 388], [842, 2], [380, 180]]) assert.ok(proche(await pixel('ink', x, y), '#16b1c0'), x + ',' + y); assert.ok(proche(await pixel('ink', 250, 180), '#ffc914'));
    await couleur('Rouge'); await toucher(touch, 250, 180); assert.ok(proche(await pixel('ink', 250, 180), '#e2302b')); await toucher(touch, 250, 180); assert.match(await p.textContent('#toast'), /déjà cette couleur/);
  });
  await step('il voit tous les calques, et deux doigts ne remplissent rien', async () => {
    const a = await image(p); await taps([300, 200], [380, 200]); assert.notEqual(await image(p), a); await taps([300, 200], [370, 180], [440, 200]); assert.equal(await image(p), a);
    await p.tap('#layersBtn'); await p.tap('[data-fait=ajoute]'); await ferme(); await couleur('Vert'); await toucher(touch, 520, 180); assert.ok(proche(await pixel('ink', 520, 180), '#1c8a4c')); assert.equal((await pixel('ink', 520, 300))[3], 0); await menu('#back');
  });
  await step('en libre sur un modèle, il faut d’abord fermer son propre contour', async () => {
    await p.tap('[data-id=coeur]'); await menu('#free'); await p.tap('#auto'); await p.tap('[data-tool=pot]'); const q = await dedans(0); await toucher(touch, q[0], q[1]); assert.equal(await dark('ink'), 0); assert.match(await p.textContent('#toast'), /contour/);
    await p.tap('#brushBtn'); await stroke(await contour(0)); await p.tap('[data-tool=pot]'); await toucher(touch, q[0], q[1]); await wait(100); await shot('55-pot-modele'); assert.ok(proche(await pixel('ink', q[0], q[1]), q[2])); assert.equal((await pixel('ink', 120, 200))[3], 0, 'déborde'); await menu('#back');
  });
  await step('deux formes de teintes voisines restent séparées', async () => {
    await p.tap('[data-id=chat]'); const N = await total('chat'); for (let i = 0; i < N; i++) await stroke(await guide(i)); await wait(600); const a = await dedans(1, N), b = await dedans(0, N); await p.tap('[data-tool=pot]'); await toucher(touch, a[0], a[1]); await shot('55-pot-fini');
    assert.ok(!proche(await pixel('ink', a[0], a[1]), a[2]), 'corps pas ombré'); assert.ok(proche(await pixel('ink', b[0], b[1]), b[2]), 'la queue a changé aussi');
  });
}];

parcours.recompenses = [COUCHE, async ({ p, menu, ferme, stroke, guide, touch, shot, step }) => {
  await step('pas de galerie sans dessin ; les sons suivent le trait et les formes, et se coupent', async () => {
    assert.equal(await p.locator('[data-fait=galerie]').count(), 0); await p.evaluate(() => { window.dit = []; const c = AudioContext.prototype.createBufferSource, o = AudioContext.prototype.createOscillator; AudioContext.prototype.createBufferSource = function () { dit.push('souffle'); return c.call(this); }; AudioContext.prototype.createOscillator = function () { dit.push('note'); return o.call(this); }; });
    await p.tap('[data-id=coeur]'); await stroke(await guide(0)); await wait(60); const e = await p.locator('.fete-eclat').count(); await shot('56-eclat'); assert.equal(e, 1); await stroke(await guide(1)); const l = await p.evaluate(() => dit); assert.ok(l.includes('note'), l.join()); await wait(500); assert.equal(await p.locator('.fete-eclat').count(), 0);
    await menu('#sonsBtn'); await p.evaluate(() => { dit.length = 0; }); await stroke(await guide(2)); assert.deepEqual(await p.evaluate(() => dit), []); await wait(400); assert.equal(await p.evaluate(() => JSON.parse(localStorage.calque).sons), false);
  });
  await step('fin de modèle : étoiles et confettis', async () => {
    const n = await p.evaluate(() => MODELS.find(m => m.id === 'coeur').el.length); for (let i = 3; i < n; i++) await stroke(await guide(i)); await p.tap('#finish'); await p.waitForSelector('#done:not([hidden])'); await wait(900); assert.equal(await p.locator('#done .star.on').count(), 3); assert.equal(await p.locator('.fete-confettis').count(), 1); await shot('57-fete');
    await p.tap('#other');
  });
  await step('la galerie montre les dessins ; on continue, on enregistre, on supprime', async () => {
    await p.tap('[data-id=page]'); await stroke([[200, 100], [400, 220]]); await menu('#back'); await p.tap('[data-fait=galerie]'); await wait(400); await shot('58-galerie'); assert.equal(await p.locator('.gal-feuille').count(), 2);
    await p.tap('.gal-feuille[data-i="1"]'); await p.waitForSelector('[data-fait=enregistrer]:enabled'); await wait(200); await shot('59-grand'); await p.evaluate(() => { navigator.canShare = () => false; }); const [dl] = await Promise.all([p.waitForEvent('download'), p.tap('[data-fait=enregistrer]')]); assert.equal(dl.suggestedFilename(), 'calque-coeur.png'); await p.tap('[data-fait=ouvrir]'); assert.ok(await p.isVisible('#draw')); assert.match(await p.textContent('#statusText'), /^Réussi/);
    await menu('#back'); await p.tap('[data-fait=galerie]'); await p.tap('.gal-feuille[data-i="0"]'); await p.tap('[data-fait=demander]'); await p.tap('[data-fait=supprimer]'); await p.waitForFunction(() => document.querySelectorAll('.gal-feuille').length === 1); await p.tap('.gal-retour'); assert.equal(await p.getAttribute('[data-id=page]', 'aria-label'), 'Page blanche'); await p.reload(); await p.waitForSelector('.sheet'); assert.equal(await p.getAttribute('[data-id=page]', 'aria-label'), 'Page blanche');
  });
}];

// Les défauts trouvés en jouant.
const contenu = (p, id) => p.evaluate(async id => { await new Promise(ok => setTimeout(ok, 200)); const db = await new Promise(ok => { const r = indexedDB.open('calque', 1); r.onsuccess = () => ok(r.result); }), o = await new Promise(ok => { const r = db.transaction('dessins').objectStore('dessins').get(id); r.onsuccess = () => ok(r.result); }); db.close(); return o ? JSON.parse(o) : null; }, id);
parcours.partie = [COUCHE, async ({ p, dedans, dans, contour, menu, ferme, touch, stroke, guide, pinch, zoom, total, pixel, dark, status, shot, step }) => {
  const N = await total('chat'), rang = async () => +(await p.textContent('#count')).split('/')[0];
  await step('zoomé, la forme suivante vient sous les yeux', async () => {
    await p.tap('[data-id=chat]'); for (let i = 0; i < 4; i++) await stroke(await guide(i)); assert.equal(await rang(), 5);
    const o = await guide(4), c = o.reduce((a, q) => [a[0] + q[0] / o.length, a[1] + q[1] / o.length], [0, 0]); await pinch([c[0] - 25, c[1]], [c[0] + 25, c[1]], [c[0] - 80, c[1] + 90], [c[0] + 80, c[1] + 90]); const z = await zoom(); assert.ok(z > 300, z);
    for (let k = 0; k < 3 && await rang() === 5; k++) await stroke(await guide(4, { n: 90 })); assert.equal(await rang(), 6); await wait(600); await shot('60-suivante');
    const q = await guide(5, { w: 0 }); assert.ok(q.every(([x, y]) => x > 60 && x < 844 && y > 20 && y < 390), 'hors de l’écran'); assert.ok(await zoom() > 150); await p.tap('#resetView'); await wait(400);
  });
  await step('la dernière forme lance la fête : étoiles, mélodie, pas de note sur le dessin ; le trait suivant la range', async () => {
    await p.evaluate(() => { window.notes = 0; const o = AudioContext.prototype.createOscillator; AudioContext.prototype.createOscillator = function () { notes++; return o.call(this); }; });
    for (let i = 5; i < N - 1; i++) await stroke(await guide(i)); await p.evaluate(() => { notes = 0; document.getElementById('note').className = ''; }); await stroke(await guide(N - 1)); await wait(450); await shot('61-bravo');
    assert.match(await status(), /^Réussi/); assert.equal(await p.locator('.fete-bravo .star').count(), 3); assert.equal(await p.locator('.fete-confettis').count(), 1); assert.ok(await p.evaluate(() => notes) > 2, 'pas de mélodie'); assert.equal(await p.getAttribute('#note', 'class'), '');
    await stroke([[300, 300], [340, 310]]); assert.equal(await p.locator('.fete-bravo').count(), 0); await p.tap('#undo'); await menu('#back');
  });
  await step('le seau ne remplit que ce qu’on a entouré : ni sans contour, ni avec un bout qui manque', async () => {
    await p.tap('[data-id=etoile]'); const box = await p.locator('#thick').boundingBox(); await p.touchscreen.tap(box.x + 22, box.y + box.height - 34); const q = await dans(0), vide = async () => (await pixel('ink', q[0], q[1]))[3] === 0, pot = () => p.tap('[data-tool=pot]');
    await pot(); assert.match(await p.textContent('#toast'), /Trace d’abord le contour/); await toucher(touch, q[0], q[1]); assert.ok(await vide(), 'rempli sans contour'); assert.equal(await p.getAttribute('[data-tool=pot]', 'aria-pressed'), 'false', 'le pinceau n’est pas rendu');
    await stroke(await contour(0, { b: .7 })); await pot(); await toucher(touch, q[0], q[1]); assert.ok(await vide(), 'rempli sans contour fermé'); assert.match(await p.textContent('#toast'), /manque un bout/); await shot('98-contour');
    await stroke(await contour(0, { a: .69, b: 1.01 })); assert.equal(await rang(), 1); await pot(); await toucher(touch, 110, 300); assert.ok(await vide()); assert.match(await p.textContent('#toast'), /intérieur/); await toucher(touch, q[0], q[1]); assert.equal(await rang(), 2); assert.ok(!await vide()); await wait(200); await shot('99-rempli'); await p.tap('#undo'); assert.ok(await vide()); assert.equal(await rang(), 1); await p.tap('#redo'); assert.equal(await rang(), 2);
  });
  await step('le seau va jusqu’au trait de la main, tracé un peu dehors ou un peu dedans, sans liseré', async () => {
    for (const e of [7, -7]) { await menu('#clear'); await p.tap('#yes'); await wait(200); await p.tap('#brushBtn'); await ferme(); await p.tap('#colorBtn'); await p.tap('#colors .all [aria-label="Noir"]'); await stroke(await contour(0, { e, w: 0 })); await p.tap('[data-tool=pot]'); await p.tap('#colorBtn'); await p.tap('#colors .all [aria-label="Jaune"]'); const q = await dans(0); await toucher(touch, q[0], q[1]); if (e < 0) { assert.equal(await rang(), 1, 'passée seule alors qu’il reste un bord'); await p.tap('#suite'); } assert.equal(await rang(), 2, 'pas fini à ' + e); await wait(200); await shot('99-' + (e > 0 ? 'dehors' : 'dedans'));
      const n = await p.evaluate(() => { const c = document.getElementById('ink'), W = c.width, H = c.height, d = c.getContext('2d').getImageData(0, 0, W, H).data, vu = new Uint8Array(W * H), pile = [0]; while (pile.length) { const i = pile.pop(); if (vu[i] || d[4 * i + 3] > 200) continue; vu[i] = 1; const x = i % W; if (x) pile.push(i - 1); if (x < W - 1) pile.push(i + 1); if (i >= W) pile.push(i - W); if (i < W * (H - 1)) pile.push(i + W); } let trous = 0, dehors = 0; for (let i = 0; i < W * H; i++) { if (!vu[i] && d[4 * i + 3] < 200) trous++; if (d[4 * i + 3] > 200 && d[4 * i] > 200 && vu[i + 2]) dehors++; } return { trous, dehors }; }); assert.ok(n.trous < 30, 'liseré à ' + e + ' : ' + n.trous); assert.ok(n.dehors < 30, 'passe le trait à ' + e + ' : ' + n.dehors); }
    await p.tap('#colorBtn'); await p.tap('#colors [data-fait]'); await menu('#back');
  });
  await step('un mot ne cache pas un petit détail à faire, et s’en va dès qu’on trace', async () => {
    await p.tap('[data-id=dragon]'); const n = await total('dragon'); let caches = 0;
    for (let i = 0; i < n - 1; i++) { await stroke(await guide(i)); if (await rang() !== i + 2) await stroke(await guide(i, { n: 80 })); caches += await p.evaluate(() => { const o = document.getElementById('note'), a = o.getBoundingClientRect(), c = document.querySelector('#model .damier')?.getBoundingClientRect(), x = c && c.x + c.width / 2, y = c && c.y + c.height / 2; return o.className === 'show' && c && Math.max(c.width, c.height) < 90 && a.left < x && x < a.right && a.top < y && y < a.bottom ? 1 : 0; }); }
    assert.equal(caches, 0); const g = await guide(n - 1); await touch('touchStart', g[0]); assert.equal(await p.getAttribute('#note', 'class'), ''); await touch('touchEnd'); await menu('#back');
  });
}];
// Rien ne se fait à la place du joueur : la forme attend qu'il ait fini, ou qu'il touche « Suivant ».
parcours.attend = [COUCHE, async ({ p, stroke, status, shot, step }) => {
  const encre = () => p.evaluate(() => { const c = document.getElementById('ink'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 100) n++; return n; });
  const presque = (i, part) => p.evaluate(([i, part]) => { const q = zigzag(MODELS.find(m => m.id === 'soleil').strokes[i], finesse(i)); return q.slice(0, Math.round(q.length * part)); }, [i, part]);
  await step('presque couverte, la forme reste, et rien n’est ajouté ; « Suivant » la quitte telle quelle, « Annuler » y revient', async () => {
    await p.tap('[data-id=soleil]'); assert.equal(await p.isVisible('#suite'), false); await stroke(await presque(0, .2)); assert.ok(await p.isVisible('#suite')); await p.tap('#undo'); assert.equal(await p.isVisible('#suite'), false);
    await stroke(await presque(0, .5)); await wait(400); assert.match(await status(), /^Forme 1/); const n = await encre(); await shot('110-attend'); assert.ok(await p.locator('#model .damier').isVisible()); await p.tap('#suite'); await wait(300); assert.match(await status(), /^Forme 2/); assert.equal(await encre(), n, 'de la couleur a été ajoutée'); assert.equal(await p.isVisible('#suite'), false); await shot('111-suivant');
    await p.tap('#undo'); assert.match(await status(), /^Forme 1/); assert.equal(await encre(), n); await p.tap('#redo'); assert.match(await status(), /^Forme 2/); await wait(300); await p.reload(); await p.waitForSelector('#draw:not([hidden])'); assert.match(await status(), /^Forme 2/);
  });
  await step('tout couvert, la suite vient d’elle-même', async () => { await stroke(await presque(1, 1)); assert.match(await status(), /^Forme 3/); });
}];

// Le stylet et la main en même temps : le trait ne se coupe pas, la page ne bouge pas, les boutons sous la main n'appuient sur rien.
parcours.main = [COUCHE, async ({ p, guide, status, zoom, shot, step }) => {
  const e = (t, type, id, x, y, plus = {}) => p.evaluate(([t, type, id, x, y, plus]) => { const c = plus.sur ? document.querySelector(plus.sur) : document.getElementById('stage'); c.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: id, pointerType: type, isPrimary: id === 9, button: t === 'pointermove' ? -1 : 0, buttons: t === 'pointerup' ? 0 : 1, pressure: .5, width: plus.w || 20, height: plus.w || 20, clientX: x, clientY: y })); }, [t, type, id, x, y, plus]);
  const traits = () => p.evaluate(() => { let n = 0; while (!document.getElementById('undo').disabled) { document.getElementById('undo').click(); n++; } for (let i = 0; i < n; i++) document.getElementById('redo').click(); return n; });
  for (const [nom, type] of [['un stylet en mousse', 'touch'], ['un vrai stylet', 'pen']]) await step(nom + ' : la main se pose, glisse, se relève, et les traits restent entiers', async () => {
    await p.evaluate(() => openDrawing('soleil')); await wait(300); const o = await p.evaluate(() => { const r = document.querySelector('#model .damier').getBoundingClientRect(); return [r.x + r.width * .3, r.y + r.height * .4]; }), n0 = await traits(), dep = await p.evaluate(() => document.querySelector('#model g').getAttribute('transform'));
    for (let k = 0; k < 3; k++) { const y = o[1] + 22 * k; await e('pointerdown', type, 9, o[0], y); if (!k) { await e('pointerdown', 'touch', 2, 640, 330); await e('pointerdown', 'touch', 3, 680, 350, { w: 90 }); } for (let i = 1; i <= 16; i++) { await e('pointermove', type, 9, o[0] + i * 6, y); await e('pointermove', 'touch', 2, 640 + (i % 3), 330); } await e('pointerup', type, 9, o[0] + 96, y); }
    assert.equal(await traits() - n0, 3, 'des traits coupés ou perdus'); assert.equal(await p.evaluate(() => document.querySelector('#model g').getAttribute('transform')), dep, 'la page a bougé'); await e('pointerup', 'touch', 2, 640, 330); await e('pointerup', 'touch', 3, 680, 350); assert.equal(await traits() - n0, 3, 'la main a annulé'); await shot('123-main-' + type);
    await p.evaluate(() => { while (!document.getElementById('undo').disabled) document.getElementById('undo').click(); });
  });
  await step('le système coupe le stylet sans qu’il se lève : le dessin reprend', async () => {
    await wait(700); await e('pointerdown', 'pen', 9, 380, 150); for (let i = 1; i < 10; i++) await e('pointermove', 'pen', 9, 380 + 5 * i, 150); await e('pointercancel', 'pen', 9, 425, 150); for (let i = 10; i < 20; i++) await e('pointermove', 'pen', 9, 380 + 5 * i, 150); await e('pointerup', 'pen', 9, 475, 150); assert.equal(await traits(), 2);
  });
}];

// La réglette est à l'échelle de la forme : du pinceau géant au trait d'un pixel, et la ligne à suivre, elle, ne bouge pas.
parcours.reglette = [COUCHE, async ({ p, touch, stroke, guide, menu, shot, step }) => {
  const regle = async h => { const b = await p.locator('#thick').boundingBox(); await p.touchscreen.tap(b.x + b.width / 2, b.y + (h ? 6 : b.height - 6)); await wait(60); }, px = i => p.evaluate(i => finesse(i) * document.querySelector('#model g g').getScreenCTM().a, i);
  await step('d’une forme à l’autre, le pinceau ne change que si elle est nettement plus grosse ou plus petite', async () => {
    const r = await p.evaluate(() => { const out = []; for (const m of MODELS) { openDrawing(m.id); let avant = null, n = 0, change = 0, faux = 0; for (let i = 0; i < m.el.length; i++) { if (!m.el[i].f) continue; const w = finesse(i), g = guide(m.el[i].d), t = g.l; if (avant !== null) { n++; if (Math.abs(w / avant - 1) > .01) { change++; if (m.niveau < 4 && w / avant > .55 && w / avant < 1.8) faux++; } } avant = w; } out.push([m.id, n, change, faux]); } return out; });
    const [n, c, f] = [1, 2, 3].map(k => r.reduce((a, x) => a + x[k], 0)); assert.ok(c > 20, 'mesure vide'); console.log(`    pinceau changé ${c} fois sur ${n}`); assert.equal(f, 0, JSON.stringify(r.filter(x => x[3]))); assert.ok(c < n * .3, `${c} sur ${n}`); await p.evaluate(() => openDrawing('soleil')); await menu('#back');
  });
  await step('une grande forme : de presque aussi gros qu’elle à un ou deux pixels', async () => {
    await p.tap('[data-id=soleil]'); const t = await p.evaluate(() => { const r = document.querySelector('#model .damier').getBoundingClientRect(); return Math.min(r.width, r.height); }); await regle(1); await shot('120-geant'); const g = await px(0); assert.ok(g > t * .6 && g < t, `${g} pour ${t}`); await stroke(await guide(0, { n: 30 })); await p.tap('#undo'); await regle(0); const f = await px(0); assert.ok(f < 2.5, 'fin : ' + f); await shot('121-fin'); await menu('#back');
  });
  await step('sur un tableau Expert zoomé à fond, le pinceau reste fin, et la loupe claire', async () => {
    await p.evaluate(() => openDrawing('sorciere')); await wait(300); const z = () => p.evaluate(() => parseInt(document.querySelector('#resetView span').textContent)); for (let i = 0; i < 5; i++) { await touch('touchStart', [380, 200], [480, 200]); for (let k = 1; k < 9; k++) await touch('touchMove', [380 - 14 * k, 200], [480 + 14 * k, 200]); await touch('touchEnd'); await wait(150); }
    assert.ok(await z() >= 3900, await z()); for (const i of [1, 9, 20, 40]) { const f = await px(i); assert.ok(f < 4, i + ' fin : ' + f); } await shot('122-pres'); await p.tap('#resetView'); await wait(400); await menu('#back');
  });
  await step('la ligne à suivre garde son épaisseur, quelle que soit celle du pinceau', async () => {
    await p.tap('[data-id=soleil]'); for (let k = 0; k < 5; k++) { await stroke(await guide(k)); if (parseInt(await p.textContent('#count')) === k + 1) await p.tap('#suite'); } const w = () => p.getAttribute('#model .band', 'stroke-width'); await regle(1); const a = await w(); await regle(0); assert.ok(+a > 1); assert.equal(await w(), a);
  });
}];

// Les pointes arrondies : un dessin neuf les a ; un dessin commencé avant garde ses anciennes formes.
parcours.epoque = [COUCHE, async ({ p, stroke, guide, menu, shot, step }) => {
  const base = f => p.evaluate(f => new Promise(ok => { const r = indexedDB.open('calque', 1); r.onsuccess = () => { const t = r.result.transaction('dessins', 'readwrite'), s = t.objectStore('dessins'), q = s.get('chateau'); q.onsuccess = () => { const o = JSON.parse(q.result), v = o.mv; if (f) { delete o.mv; s.put(JSON.stringify(o), 'chateau'); } t.oncomplete = () => { r.result.close(); ok(v); }; }; }; }), f), lequel = () => p.evaluate(() => { const m = MODELS.find(m => m.id === 'chateau'); return m.el === m.neuf ? 'neuf' : m.el === m.vieux ? 'vieux' : '?'; }), rang = async () => parseInt(await p.textContent('#count'));
  const rouvre = async () => { await wait(500); await p.reload(); await p.waitForSelector('#draw:not([hidden])'); };
  await step('neuf : arrondi, et gardé à la réouverture ; d’avant : les anciennes formes, au même point, et l’on continue', async () => {
    await p.evaluate(() => openDrawing('chateau')); assert.equal(await lequel(), 'neuf'); await stroke(await guide(0)); await stroke(await guide(1)); const n = await rang(); assert.ok(n > 1); await rouvre(); assert.equal(await base(false), 2); assert.equal(await lequel(), 'neuf'); assert.equal(await rang(), n);
    await base(true); await rouvre(); assert.equal(await lequel(), 'vieux'); assert.equal(await rang(), n); await stroke(await guide(n - 1)); await p.evaluate(() => { const b = document.getElementById('suite'); if (!b.hidden) b.click(); }); assert.equal(await rang(), n + 1); await p.evaluate(() => openDrawing('soleil')); await p.evaluate(() => openDrawing('chateau')); assert.equal(await rang(), n + 1); await rouvre(); assert.equal(await lequel(), 'vieux'); assert.equal(await rang(), n + 1);
  });
}];

// Un doigt toujours décalé, comme sur un vrai téléphone : aucun détail ne doit bloquer.
parcours.decale = [COUCHE, async ({ p, passe, menu, stroke, guide, status, total, shot, step }) => {
  for (const id of ['renard', 'chat', 'panda']) await step(id + ', le doigt décalé de 12 px', async () => {
    await p.tap(`[data-id=${id}]`); const n = await total(id), essais = [];
    for (let i = 0; i < n; i++) { let k = 0; for (const avant = await status(); await status() === avant && k < 6; k++) { const s = k % 2 ? -1 : 1; await stroke((await guide(i, { n: 50, b: 1.01 })).map(([x, y]) => [x + s * 7.2, y + s * 9.6])); if (k > 0 && await status() === avant) await passe(); }; essais.push(k); }
    await shot('62-decale-' + id); assert.match(await status(), /^Réussi/, essais.join()); assert.ok(Math.max(...essais) <= 3, essais.join()); await wait(500); await menu('#back');
  });
}];
parcours.solide = [COUCHE, async ({ p, suite, menu, ferme, touch, stroke, guide, spot, pixel, pinch, status, dark, couleur, shot, step }) => {
  const calque = async (...choix) => { await p.tap('#layersBtn'); for (const c of choix) await p.tap(c); await ferme(); }, rangs = async () => { await p.tap('#layersBtn'); const n = await p.locator('.rang').count(), vus = await p.$$eval('.rang [data-oeil]', l => l.map(b => b.getAttribute('aria-checked'))); await ferme(); return [n, ...vus]; };
  await step('après un coup de gomme, on ajoute un calque ; l’annuler ramène le guide', async () => {
    await p.tap('[data-id=chat]'); await stroke(await guide(0)); await p.tap('[data-tool=gomme]'); const g = await guide(0, { w: 0 }); await stroke(g.slice(3, 5)); await p.tap('[data-tool=gomme]');
    await calque('[data-fait=ajoute]'); assert.equal((await rangs())[0], 2); assert.match(await status(), /À toi/); await p.tap('#undo'); assert.equal((await rangs())[0], 1); assert.match(await status(), /^Forme 2 sur/); assert.ok(await p.locator('#model .damier').count());
  });
  await step('zoomer ne montre pas un calque caché ; y dessiner, si', async () => {
    await menu('#free'); await calque('[data-oeil="0"]'); assert.equal(await dark('ink'), 0); await pinch([400, 200], [460, 200], [360, 200], [500, 200]); assert.equal(await dark('ink'), 0); assert.deepEqual(await rangs(), [1, 'false']); await p.tap('#resetView'); await wait(300); await stroke([[300, 100], [340, 120]]); assert.ok(await dark('ink') > 500); await p.tap('#undo'); await menu('#guided');
  });
  await step('un calque ajouté naît visible', async () => { await calque('[data-fait=ajoute]', '[data-oeil="1"]'); await p.tap('#undo'); await calque('[data-fait=ajoute]'); assert.deepEqual(await rangs(), [2, 'true', 'true']); await menu('#back'); });
  await step('refaire une forme gommée garde les trous et les traits libres posés après elle', async () => {
    await p.tap('[data-id=coeur]'); for (let i = 0; i < 4; i++) await stroke(await guide(i)); const c = await spot(77, 76); await menu('#free'); await couleur('Bleu'); await stroke([await spot(25, 50), await spot(33, 50), await spot(41, 50)]); await menu('#guided'); const m = await spot(33, 50); await p.tap('#colorBtn'); await p.tap('#colors [data-fait]');
    await p.tap('[data-tool=gomme]'); await toucher(touch, ...c); assert.equal((await pixel('ink', ...c))[3], 0, 'pas de trou'); await stroke(await guide(0, { a: 0, b: .2 })); await p.tap('[data-tool=gomme]'); assert.ok(+(await p.textContent('#count')).split('/')[0] < 5); await shot('63-gommee');
    for (let k = 0; k < 8 && !/^Forme 5/.test(await status()); k++) await stroke(await suite()); await shot('63-refaite'); assert.match(await status(), /^Forme 5 sur/); assert.ok(!proche(await pixel('ink', ...c), '#ffb3c1'), 'trou rebouché'); assert.ok(proche(await pixel('ink', ...m), '#1d43d8'), 'trait libre caché'); await menu('#back');
  });
  await step('ouvrir un dessin ne le peint qu’une fois', async () => {
    await p.evaluate(() => { window.nets = 0; const c = CanvasRenderingContext2D.prototype.clearRect; CanvasRenderingContext2D.prototype.clearRect = function (x, y, w, h) { if (this.canvas.id === 'ink' && !x && !y && w === this.canvas.width) nets++; return c.call(this, x, y, w, h); }; });
    await p.tap('[data-id=coeur]'); await wait(400); assert.equal(await p.evaluate(() => nets), 1); await menu('#back');
  });
  await step('vieux dessin : le pot touché sur un trait remplit à côté, sans liseré autour du trait', async () => {
    await range(p, JSON.parse(fs.readFileSync(path.join(__dirname, 'dessins-v3.json'), 'utf8'))); await p.tap('[data-id=chat]'); await p.tap('[data-tool=pot]'); await couleur('Vert');
    const [x, y] = await p.evaluate(() => { const c = document.getElementById('lines'), k = c.width / c.clientWidth, d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let y = 300; y > 200; y--) if (d[4 * (Math.round(y * k) * c.width + Math.round(460 * k)) + 3] > 250) return [460, y - 1]; }), n = await dark('ink');
    await toucher(touch, x, y); await shot('64-vieux-pot'); assert.ok(Math.abs(await dark('ink') - n) > 2000 || await p.evaluate(() => document.getElementById('toast').classList.contains('show')), 'seulement un liseré');
  });
}];
// Un gros dessin sur cinq calques : choisir, cacher et verser ne figent pas l'écran, et donnent la même image qu'un repeint complet.
parcours.lourd = [COUCHE, async ({ p, menu, ferme, touch, stroke, pinch, pixel, couleur, shot, step }) => {
  const net = async () => { for (let i = 0; i < 100 && await p.evaluate(() => 'flou' in document.getElementById('paper').dataset); i++) await wait(100); }, r = n => ((n * 7919) % 1000) / 1000;
  const s = Array.from({ length: 200 }, (_, i) => { const q = []; let x = r(i) * 1400, y = r(i + 300) * 1000, a = r(i + 600) * 6; for (let k = 0; k < 90; k++) { a += r(i * 90 + k) * .8 - .4; x += Math.cos(a) * 9; y += Math.sin(a) * 9; q.push(Math.round(x), Math.round(y)); } return { t: ['crayon', 'pastel', 'stylo', 'aquarelle'][i % 4], c: ['#1d43d8', '#e2302b', '#1c8a4c'][i % 3], w: 26, p: q, ...(i % 5 ? { k: i % 5 } : {}) }; });
  await graine(p, 'page', [{ t: 'calques', l: [0, 1, 2, 3, 4] }, ...s]); const cdp = await p.context().newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await p.evaluate(() => { window.longs = []; new PerformanceObserver(l => { for (const e of l.getEntries()) longs.push(Math.round(e.duration)); }).observe({ entryTypes: ['longtask'] }); });
  const gel = async f => { await wait(300); await p.evaluate(() => { longs.length = 0; }); await f(); await wait(250); return p.evaluate(() => Math.max(0, ...longs)); };
  await p.evaluate(() => openDrawing('page')); await wait(800); await net(); const avant = await image(p);
  await step('choisir et cacher un calque', async () => {
    await p.tap('#layersBtn'); await wait(600); const a = await gel(() => p.evaluate(() => document.querySelector('[data-k="1"]').click())); await net(); const b = await gel(() => p.evaluate(() => document.querySelector('[data-oeil="3"]').click())); await net(); assert.notEqual(await image(p), avant); console.log(`    choisir ${a} ms, cacher ${b} ms`);
    for (const f of ['[data-oeil="3"]', '[data-k="4"]']) { await p.evaluate(f => document.querySelector(f).click(), f); await net(); } assert.equal(await image(p), avant, 'l’image a changé'); await ferme(); assert.ok(a < 900 && b < 900, `${a} et ${b} ms`);
  });
  await step('dessiner aussitôt après avoir choisi un calque va sur le bon', async () => {
    await p.tap('#layersBtn'); await p.evaluate(() => document.querySelector('[data-k="4"]').click()); await ferme(); await couleur('Noir'); await stroke([[200, 150], [300, 150], [400, 150]]); await net(); const d = await contenu(p, 'page'); assert.equal(d.s.at(-1).k, 4); const c = await pixel('ink', 300, 150); assert.ok(c[3] > 200 && c[0] < 60, c.join());
  });
  await step('verser juste après un zoom', async () => {
    await p.tap('[data-tool=pot]'); await couleur('Jaune'); await pinch([397, 200], [447, 200], [377, 200], [467, 200]); const c = await gel(() => toucher(touch, 420, 210)); await net(); console.log(`    verser ${c} ms`); assert.equal((await contenu(p, 'page')).s.at(-1).t, 'pot');
  });
}];
// Sur la page de fin, rien ne recouvre les boutons, même avec les encoches.
parcours.fin = [COUCHE, async ({ p, stroke, menu, touch, shot, step }) => {
  await step('« Enregistrer » et le texte sont dégagés, de 568 à 932 px de large', async () => {
    for (const [forme, pts] of [['large', [[100, 200], [500, 120]]], ['haut', [[300, 40], [330, 340]]]]) {
      await p.tap('[data-id=page]'); await stroke(pts); await p.tap('#finish'); await p.waitForSelector('#done:not([hidden])');
      for (const [w, h] of [[568, 320], [667, 375], [736, 414], [844, 340], [844, 390], [932, 430], [1180, 820]]) for (const bord of w === 844 ? [0, 67] : [0]) {
        await p.setViewportSize({ width: w, height: h }); await p.evaluate(b => { document.getElementById('done').style.paddingInline = b ? b + 'px' : ''; }, bord); await wait(60); if (forme === 'large' && w < 700) await shot(`65-fin-${w}`);
        assert.deepEqual(await p.evaluate(() => ['share', 'resume', 'other', 'doneText', 'doneTitle'].filter(id => { const e = document.getElementById(id), r = e.getBoundingClientRect(); return r.right > innerWidth || r.bottom > innerHeight || [.02, .5, .98].some(k => { const q = document.elementFromPoint(r.left + r.width * k, r.top + r.height / 2); return q !== e && !e.contains(q); }); })), [], `${forme} ${w}×${h} ${bord}`);
      }
      await p.setViewportSize(COUCHE.viewport); await p.evaluate(() => { document.getElementById('done').style.paddingInline = ''; }); await p.tap('#resume'); await menu('#clear'); await p.tap('#yes'); await menu('#back');
    }
  });
}];
// Les petits détails d'une image : la vue s'en approche et les centre, le pinceau s'affine ; iOS, lui, n'agrandit jamais la page.
parcours.detail = [COUCHE, async ({ p, menu, touch, stroke, suite, status, shot, step }) => {
  const suivant = () => p.evaluate(() => { const e = document.querySelector('#model .damier, #model .band path'), i = parseInt(document.getElementById('count').textContent) - 1, b = e.getBoundingClientRect(), m = document.querySelector('#model g g').getScreenCTM(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, t: Math.max(b.width, b.height), w: finesse(i) * m.a }; });
  await step('une image aux petits yeux : zoom, centrage, pinceau fin, puis la vue revient ; tout se termine', async () => {
    const png = Buffer.from(await p.evaluate(() => { const c = document.createElement('canvas'), g = c.getContext('2d'), o = (x, y, a, b, f) => { g.beginPath(); g.ellipse(x, y, a, b, 0, 0, 7); g.fillStyle = f; g.fill(); }; c.width = c.height = 1400; g.fillStyle = '#705040'; g.fillRect(0, 0, 1400, 1400); o(700, 1150, 300, 420, '#5aa86a'); o(700, 480, 210, 230, '#203038'); o(700, 530, 170, 190, '#f3cdb4'); for (const x of [620, 780]) { o(x, 520, 36, 32, '#1c0e16'); o(x, 525, 31, 27, '#f4f0ec'); o(x, 524, 19, 24, '#3c3ca8'); o(x - 8, 512, 6, 6, '#fff'); } return c.toDataURL().split(',')[1]; }), 'base64');
    await p.emulateMedia({ reducedMotion: 'reduce' }); await p.tap('.acc-colonne [data-fait=importer]'); const [choix] = await Promise.all([p.waitForEvent('filechooser'), p.tap('.imp-vide')]); await choix.setFiles({ name: 'a.png', mimeType: 'image/png', buffer: png }); await p.waitForSelector('.imp-oui:enabled', { timeout: 20000 }); await p.tap('.imp-oui'); await wait(300);
    let pres = 0, loin = 0; for (let i = 0; i < 60 && !/^Réussi/.test(await status()); i++) {
      const s = await suivant(), zoome = await p.isVisible('#resetView'); assert.ok(s.t > 24, 'trop petit : ' + s.t); if (zoome) { pres++; assert.ok(Math.abs(s.x - 450) < 60 && Math.abs(s.y - 215) < 60, 'pas au milieu : ' + [s.x, s.y]); assert.ok(s.w > 4 && s.w < 110, 'pinceau : ' + s.w); if (pres === 4) await shot('83-detail'); } else loin++;
      const a = await status(); await stroke(await suite()); if (await status() === a) await stroke(await suite());
    }
    assert.match(await status(), /^Réussi/); assert.ok(pres >= 6, 'détails ' + pres); assert.ok(loin >= 2, 'grandes formes ' + loin); await wait(200); assert.equal(await p.isVisible('#resetView'), false, 'la vue n’est pas revenue'); await shot('84-detail-fini'); await menu('#back');
  });
  await step('toucher deux fois n’agrandit jamais la page, et Annuler suit le rythme', async () => {
    await wait(300); const libre = await p.evaluate(() => [...document.querySelectorAll('body *')].filter(e => !/^(pan-x|pan-y|none|pan-x pan-y)$/.test(getComputedStyle(e).touchAction)).map(e => e.tagName + '#' + e.id)); assert.deepEqual(libre, []);
    await p.evaluate(() => { window.arrets = []; addEventListener('touchend', e => arrets.push(e.defaultPrevented)); }); const ici = await p.evaluate(() => { for (let x = 90; x < 840; x += 5) for (let y = 20; y < 380; y += 5) if ([0, -18, -9, 9, 18].every(a => [0, -18, -9, 9, 18].every(b => !document.elementFromPoint(x + a, y + b)?.closest('button')))) return [x, y]; }); for (let i = 0; i < 2; i++) { await touch('touchStart', ici); await touch('touchEnd'); } assert.deepEqual(await p.evaluate(() => arrets), [false, true]);
    await p.tap('[data-id=page]'); for (let i = 0; i < 3; i++) await stroke([[300 + 80 * i, 150], [340 + 80 * i, 220]]); await p.tap('#undo'); await p.tap('#undo'); await p.tap('#undo'); assert.ok(await p.isDisabled('#undo'));
  });
}];
// La pause : les réglages de son, de loupe et de taille agissent tout de suite, et l'on s'en souvient.
parcours.pause = [COUCHE, async ({ p, menu, ferme, touch, stroke, guide, status, shot, step }) => {
  const garde = () => p.evaluate(async () => { await new Promise(ok => setTimeout(ok, 400)); return JSON.parse(localStorage.getItem('calque')); }), coche = id => p.getAttribute(id, 'aria-checked'), glisse = async (id, v) => { const b = await p.locator(id).boundingBox(); await p.touchscreen.tap(b.x + 22 + (b.width - 44) * v, b.y + b.height / 2); };
  await step('elle s’ouvre au milieu, arrête le dessin, et Reprendre y ramène', async () => {
    await p.tap('[data-id=chat]'); await stroke(await guide(0)); await p.tap('#menuBtn'); await wait(100); await shot('90-pause'); const b = await p.locator('#menu').boundingBox(); assert.ok(Math.abs(b.x + b.width / 2 - 422) < 3 && b.y >= 0 && b.y + b.height <= 390, JSON.stringify(b)); assert.equal(await p.evaluate(() => { const m = document.getElementById('menu'); return m.scrollHeight - m.clientHeight > 2; }), false, 'il faut défiler');
    const s = await status(); await p.touchscreen.tap(820, 200); await wait(50); assert.equal(await p.isVisible('#menu'), false); assert.equal(await status(), s); await p.tap('#menuBtn'); await p.tap('#reprendre'); assert.equal(await p.isVisible('#menu'), false); await stroke(await guide(1)); assert.match(await status(), /^Forme 3/);
  });
  await step('musique et bruitages : allumés ou non, chacun son volume', async () => {
    await p.tap('#menuBtn'); assert.deepEqual([await coche('#musiqueBtn'), await coche('#sonsBtn')], ['true', 'true']); await p.tap('#musiqueBtn'); await glisse('#vSon', .2); await glisse('#vMus', .9); const g = await garde(); assert.equal(g.musique, false); assert.ok(Math.abs(g.volSons - .2) < .05 && Math.abs(g.volMusique - .9) < .05, [g.volSons, g.volMusique].join()); await p.tap('#musiqueBtn'); assert.equal((await garde()).musique, true); await ferme();
  });
  await step('ma musique : le jeu se tait, l’appli s’ouvre à côté, et la partie reste là', async () => {
    await p.tap('#menuBtn'); await p.tap('#persoBtn'); await shot('93-perso'); const liens = await p.$$eval('#perso a', l => l.map(a => [a.textContent, a.href, a.target, a.rel])); assert.equal(liens.length, 5); assert.ok(liens.every(l => /^https:/.test(l[1]) && l[2] === '_blank' && /noreferrer/.test(l[3]))); assert.ok(await p.evaluate(() => { const r = document.getElementById('perso').getBoundingClientRect(); const d = document.getElementById('perso'); return r.top >= 0 && r.bottom <= innerHeight && d.scrollHeight <= d.clientHeight; }), 'déborde');
    await p.evaluate(() => document.querySelector('#perso a').addEventListener('click', e => e.preventDefault())); await p.tap('#perso a'); assert.equal(await p.isVisible('#perso'), false); let g = await garde(); assert.deepEqual([g.musique, g.sons], [false, true]); await p.tap('#musiqueBtn'); await p.tap('#persoBtn'); await p.tap('#persoNon'); assert.equal((await garde()).musique, true); await ferme(); assert.match(await status(), /^Forme 3/);
  });
  await step('la loupe au doigt et au stylet se règlent à part', async () => {
    const on = () => p.evaluate(() => document.getElementById('loupe').classList.contains('on')), stylet = async () => { await p.evaluate(() => { const s = document.getElementById('stage'), e = (t, x, y) => s.dispatchEvent(new PointerEvent(t, { pointerId: 77, pointerType: 'pen', clientX: x, clientY: y, bubbles: true, cancelable: true, pressure: .5 })); e('pointerdown', 400, 200); e('pointermove', 410, 210); }); await wait(80); const r = await on(); await p.evaluate(() => document.getElementById('stage').dispatchEvent(new PointerEvent('pointercancel', { pointerId: 77, pointerType: 'pen', clientX: 410, clientY: 210, bubbles: true }))); return r; };
    assert.equal(await stylet(), false); await wait(250); await p.tap('#menuBtn'); await p.tap('#styletBtn'); await p.tap('#loupeBtn'); await ferme(); assert.equal(await stylet(), true); await wait(2100); await touch('touchStart', [400, 200]); await wait(80); assert.equal(await on(), false); await touch('touchEnd'); await p.tap('#menuBtn'); await p.tap('#loupeBtn'); await p.tap('#styletBtn'); await ferme();
  });
  await step('la taille des boutons : plus grands ou plus petits, tout tient, et l’on dessine toujours juste', async () => {
    const mesure = () => p.evaluate(() => { const r = e => document.getElementById(e).getBoundingClientRect(), o = r('outils'), t = r('top'); return { b: r('menuBtn').width, bas: o.bottom, droite: t.right, col: t.left - o.right }; }); const a = await mesure(); assert.ok(Math.abs(a.b - 44) < .6, a.b);
    await p.tap('#menuBtn'); await glisse('#gros', 1); await ferme(); await wait(400); const g = await mesure(); assert.ok(g.b > 54, g.b); assert.ok(g.bas <= 390 && g.droite <= 844 && g.col >= 0, JSON.stringify(g)); await shot('91-gros'); const s = await status(); await stroke(await guide(2)); assert.notEqual(await status(), s); await p.tap('#undo');
    await p.tap('#menuBtn'); await glisse('#gros', 0); await ferme(); await wait(400); assert.ok((await mesure()).b < 37); await shot('92-petit'); await stroke(await guide(2)); assert.match(await status(), /^Forme 4/); await wait(400); await p.reload(); await p.waitForSelector('#draw:not([hidden])'); assert.ok((await mesure()).b < 37); await p.tap('#menuBtn'); await glisse('#gros', .33); await ferme(); await menu('#back');
  });
}];
// Un téléphone debout, ou dont la rotation est verrouillée : le jeu s'affiche couché, et tout y marche.
parcours.couche = [DEBOUT, async ({ p, touch, shot, step }) => {
  const W = DEBOUT.viewport.width, H = DEBOUT.viewport.height, f = () => p.frames().find(f => /\?couche/.test(f.url())), pret = async () => { await p.waitForSelector('iframe'); for (let i = 0; i < 80 && !f(); i++) await wait(50); };
  let sens = 1; const ecran = ([x, y]) => sens > 0 ? [W - y, x] : [y, H - x], trace = async l => { await touch('touchStart', ecran(l[0])); for (const q of l.slice(1)) touch('touchMove', ecran(q)); await touch('touchEnd'); };
  const chemin = i => f().evaluate(i => zigzag(MODELS.find(m => m.id === 'chat').strokes[i], finesse(i)), i), status = () => f().textContent('#statusText');
  await step('l’accueil est couché, à la bonne taille, et se touche', async () => {
    await pret(); await f().waitForSelector('.sheet'); await wait(900); assert.match(p.url(), /couche\.html$/); assert.deepEqual(await f().evaluate(() => [innerWidth, innerHeight]), [H, W]); assert.ok(await p.isVisible("#envers button")); await shot("100-couche-accueil"); await f().tap('[data-id=chat]'); await wait(500); assert.match(await status(), /^Forme 1/); await shot('101-couche-dessin');
  });
  await step('on dessine où l’on touche, on zoome, et la pause tient', async () => {
    await trace(await chemin(0)); assert.match(await status(), /^Forme 2/); const [a, b] = [ecran([H / 2 - 40, W / 2]), ecran([H / 2 + 40, W / 2])], [c, d] = [ecran([H / 2 - 120, W / 2]), ecran([H / 2 + 120, W / 2])]; await touch('touchStart', a); await touch('touchStart', a, b); await touch('touchMove', c, d); await touch('touchEnd'); await wait(300); assert.equal(await f().isVisible('#resetView'), true); await f().tap('#resetView'); await wait(300); await f().tap('#menuBtn'); await wait(150); await shot('102-couche-pause'); assert.ok(await f().isVisible('#retourne'));
  });
  await step('tenu dans l’autre sens, l’écran se retourne, et le jeu s’en souvient', async () => {
    await f().evaluate(() => document.getElementById('retourne').click()); sens = -1; await wait(100); await f().tap('#reprendre'); await trace(await chemin(1)); assert.match(await status(), /^Forme 3/); await shot('103-couche-envers'); await wait(300); await p.reload(); await pret(); await f().waitForSelector('#draw:not([hidden])'); await wait(300); assert.match(await status(), /^Forme 3/); await trace(await chemin(2)); assert.match(await status(), /^Forme 4/);
  });
  await step('l’écran tourne pour de bon : le jeu reste droit, sans rien perdre ; et depuis un téléphone couché, redresser garde le trait', async () => {
    await p.setViewportSize({ width: 844, height: 390 }); await wait(300); assert.deepEqual(await f().evaluate(() => [innerWidth, innerHeight]), [844, 390]); assert.match(await status(), /^Forme 4/); assert.equal(await f().isVisible('#menuBtn'), true);
    await p.goto(p.url().replace('couche.html', '')); await p.waitForSelector('#draw:not([hidden])'); await wait(300); assert.equal(p.frames().length, 1); const q = await p.evaluate(() => zigzag(MODELS.find(m => m.id === 'chat').strokes[3], finesse(3))); await touch('touchStart', q[0]); for (const k of q.slice(1)) touch('touchMove', k); await wait(200); await p.setViewportSize(DEBOUT.viewport); await p.waitForURL(/couche\.html$/); await touch('touchEnd').catch(() => {}); await pret(); await f().waitForSelector('#draw:not([hidden])'); await wait(400); assert.match(await status(), /^Forme 5/);
  });
}];
// Deux doigts tournent la feuille : le dessin suit les doigts, tout marche penché, et la feuille se redresse.
parcours.tourne = [COUCHE, async ({ p, menu, touch, stroke, guide, taps, dark, zoom, status, shot, step }) => {
  const angle = () => p.evaluate(() => { const m = document.querySelector('#model g g').getScreenCTM(); return Math.round(Math.atan2(m.b, m.a) * 1800 / Math.PI) / 10; }), ou = (x, y) => p.evaluate(([x, y]) => { const q = new DOMPoint(x, y).matrixTransform(document.querySelector('#model g g').getScreenCTM()); return [q.x, q.y]; }, [x, y]);
  const net = () => p.waitForFunction(() => !('flou' in document.getElementById('paper').dataset));
  // Deux doigts autour de (x, y), à r px, de l'angle de à l'angle a (degrés), écartés d'un facteur f.
  const tourne = async (x, y, r, de, a, f = 1, n = 12) => { const d = (t, k) => { const q = t * Math.PI / 180, l = r * k; return [[x - l * Math.cos(q), y - l * Math.sin(q)], [x + l * Math.cos(q), y + l * Math.sin(q)]]; }; await touch('touchStart', d(de, 1)[0]); await touch('touchStart', ...d(de, 1)); for (let i = 1; i <= n; i++) { await touch('touchMove', ...d(de + (a - de) * i / n, 1 + (f - 1) * i / n)); await wait(12); } return async () => { await touch('touchEnd', [...d(a, f)[1], 1]); await touch('touchEnd'); await wait(380); await net(); }; };
  // La couleur vue à l'écran, tous calques compris.
  const vue = async (x, y) => { const b = await p.screenshot({ clip: { x: Math.round(x) - 1, y: Math.round(y) - 1, width: 3, height: 3 } }); return p.evaluate(async s => { const i = new Image; i.src = 'data:image/png;base64,' + s; await i.decode(); const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = i.width; c.height = i.height; g.drawImage(i, 0, 0); return [...g.getImageData(i.width >> 1, i.height >> 1, 1, 1).data]; }, b.toString('base64')); };
  await step('un petit pivot zoome sans tourner ; un vrai tourne, et le dessin reste sous les doigts', async () => {
    await p.tap('[data-id=chat]'); for (let i = 0; i < 4; i++) await stroke(await guide(i)); await wait(300); await (await tourne(430, 200, 90, 0, 6, 1.5))(); assert.equal(await angle(), 0); assert.ok(await zoom() > 140); await p.tap('#resetView'); await wait(400);
    const avant = await ou(50, 50), fin = await tourne(avant[0], avant[1], 90, 0, 49); const pendant = await ou(50, 50); assert.ok(Math.hypot(pendant[0] - avant[0], pendant[1] - avant[1]) < 2, 'le dessin glisse : ' + pendant); await shot('85-pendant'); await fin(); const a = await angle(); assert.ok(Math.abs(a - 40) < 1.5, a); const apres = await ou(50, 50); assert.ok(Math.hypot(apres[0] - avant[0], apres[1] - avant[1]) < 2, 'il saute au lever : ' + apres); await shot('86-penche'); assert.ok(await p.isVisible('#resetView'));
  });
  await step('penché, on colorie où l’on touche, la loupe montre le bon endroit, et les coins sont du papier', async () => {
    const g = await guide(4); await touch('touchStart', g[0]); for (const q of g.slice(1, 20)) await touch('touchMove', q); await wait(150); await shot('87-loupe'); for (const q of g.slice(20)) await touch('touchMove', q); await touch('touchEnd'); assert.match(await status(), /^Forme 6 sur/); await wait(1500);
    const [x, y] = await ou(28, 21); const c = await vue(x, y); assert.ok(proche(c, '#ffa9a3') || Math.hypot(c[0] - 255, c[1] - 166) < 40, 'oreille pas coloriée là où l’on touche : ' + c); await menu('#free'); await wait(300); await net(); const n = await dark('ink'); await stroke([[800, 300], [820, 340], [790, 360]]); assert.ok(await dark('ink') > n + 300, 'un coin ne répond pas'); await p.tap('#undo'); await menu('#guided'); await net();
  });
  await step('près d’un quart de tour, la feuille se cale ; le bouton la redresse ; annuler à deux doigts marche encore', async () => {
    const de = await angle(); await (await tourne(430, 200, 90, 0, 90 - de + 9 - 4))(); assert.equal(await angle(), 90); await shot('88-quart'); const s = await status(); await taps([300, 200], [380, 200]); assert.notEqual(await status(), s); await p.tap('#resetView'); await wait(450); await net(); assert.equal(await angle(), 0); assert.equal(await zoom(), 100); assert.equal(await p.isVisible('#resetView'), false); assert.equal(await p.evaluate(() => document.getElementById('paper').clientWidth), 844);
  });
  await step('la feuille tournée et zoomée se déplace, et l’on rouvre le dessin bien droit', async () => {
    await (await tourne(430, 200, 60, 0, 130, 2))(); assert.ok(Math.abs(await angle() - 121) < 2, await angle()); const a = await ou(50, 50); await touch('touchStart', [300, 200]); await touch('touchStart', [300, 200], [400, 200]); for (let i = 1; i <= 8; i++) await touch('touchMove', [300 + 5 * i, 200 + 4 * i], [400 + 5 * i, 200 + 4 * i]); await touch('touchEnd', [440, 232, 1]); await touch('touchEnd'); await wait(300); const b = await ou(50, 50); assert.ok(Math.abs(b[0] - a[0] - 40) < 3 && Math.abs(b[1] - a[1] - 32) < 3, [a, b].join()); await shot('89-zoome');
    await p.setViewportSize({ width: 740, height: 340 }); await wait(400); await net(); assert.ok(Math.abs(await angle() - 121) < 2); await p.setViewportSize(COUCHE.viewport); await wait(300); await menu('#back'); await p.tap('[data-id=chat]'); await wait(300); assert.equal(await angle(), 0);
  });
}];
// Le grand fond d'un tableau est là d'avance : rien ne l'enlève, il ne compte pas comme un dessin, et le mode Libre s'en passe.
parcours.fond = [COUCHE, async ({ p, touch, menu, stroke, guide, dedans, pixel, dark, status, shot, step }) => {
  const bleu = async q => proche(await pixel('ink', q[0], q[1]), q[2]);
  await step('les six tableaux Expert et le paysage, et eux seuls, ont leur fond rempli d’avance', async () => {
    assert.deepEqual(await p.evaluate(() => MODELS.filter(aFond).map(m => m.id).sort()), await p.evaluate(() => MODELS.filter(m => m.niveau === 4 || m.id === 'paysage').map(m => m.id).sort()));
  });
  await step('ouvrir, annuler, effacer, rouvrir : le fond reste ; la forme 2 attend', async () => {
    await p.evaluate(() => document.querySelector('[data-id=renardlune]').click()); await wait(600); const q = await dedans(0, 1); assert.ok(await bleu(q)); assert.match(await status(), /^Forme 2 sur 60/); assert.ok(await p.isDisabled('#undo')); await shot('80-fond');
    await stroke(await guide(1, { b: 1.01 })); assert.match(await status(), /^Forme 3/); await shot('81-fond-suite'); await p.tap('#undo'); assert.match(await status(), /^Forme 2/); assert.ok(await bleu(q)); await p.tap('#redo');
    await menu('#clear'); await p.tap('#yes'); await wait(300); assert.match(await status(), /^Forme 2/); assert.ok(await bleu(q)); await p.tap('#undo'); assert.match(await status(), /^Forme 3/);
    await wait(300); await p.reload(); await p.waitForSelector('#draw:not([hidden])'); await wait(400); assert.match(await status(), /^Forme 3/); assert.ok(await dark('ink') > 1000);
    while (await p.isEnabled('#undo')) await p.tap('#undo'); await wait(300); assert.equal(await contenu(p, 'renardlune'), null, 'un fond seul n’est pas un dessin');
  });
  await step('autour du tableau, le papier reste blanc : ni en traçant, ni ensuite, ni sur l’image', async () => {
    const vue = async (x, y) => { const b = await p.screenshot({ clip: { x: x - 1, y: y - 1, width: 3, height: 3 } }); return p.evaluate(async s => { const i = new Image; i.src = 'data:image/png;base64,' + s; await i.decode(); const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = i.width; c.height = i.height; g.drawImage(i, 0, 0); return [...g.getImageData(i.width >> 1, i.height >> 1, 1, 1).data].slice(0, 3); }, b.toString('base64')); }, blanc = c => Math.min(...c) > 250;
    const r = await p.evaluate(() => { const b = document.querySelector('#hors path').getBBox(), m = document.querySelector('#hors path').getScreenCTM(), d = document.querySelector('#hors path').getAttribute('d').match(/M(-?[\d.]+) (-?[\d.]+)V(-?[\d.]+)H(-?[\d.]+)V(-?[\d.]+)z$/).slice(1).map(Number); return [d[0] * m.a + m.e, d[1] * m.d + m.f, d[3] * m.a + m.e, d[2] * m.d + m.f]; }), y = Math.round((r[1] + r[3]) / 2), x = Math.round(r[2]);
    await touch('touchStart', [x - 40, y]); await touch('touchMove', [x + 20, y]); await touch('touchMove', [x + 60, y]); await wait(100); assert.ok(blanc(await vue(x + 30, y)), 'peint dehors en traçant'); await touch('touchEnd'); await wait(150); assert.ok(blanc(await vue(x + 30, y)), 'peint dehors'); assert.ok(!blanc(await vue(x - 20, y))); await shot('83-cadre'); await p.tap('#undo');
    const s = await p.isEnabled('#undo'); await stroke([[x + 30, y], [x + 60, y + 40]]); assert.equal(await p.isEnabled('#undo'), s, 'un trait tout dehors est gardé'); await stroke([[x - 40, y], [x + 60, y]]); const n = await p.evaluate(async () => { document.getElementById('finish').click(); await new Promise(ok => setTimeout(ok, 500)); const i = document.getElementById('result'), c = document.createElement('canvas'), g = c.getContext('2d'); c.width = i.naturalWidth; c.height = i.naturalHeight; g.drawImage(i, 0, 0); const d = g.getImageData(c.width - 40, 0, 40, c.height).data; let n = 0; for (let k = 0; k < d.length; k += 4) if (Math.min(d[k], d[k + 1], d[k + 2]) < 240) n++; return n; }); assert.equal(n, 0, 'l’image a de la couleur autour du tableau'); await p.tap('#resume'); await wait(300); while (await p.isEnabled('#undo')) await p.tap('#undo');
  });
  await step('Libre dès le départ : feuille blanche ; Guidé ramène le fond', async () => {
    await menu('#free'); await wait(300); assert.equal(await dark('ink'), 0); await shot('82-fond-libre'); await menu('#guided'); await wait(300); assert.ok(await dark('ink') > 1000); assert.match(await status(), /^Forme 2/);
  });
}];
// Les étoiles rapportent des pièces, les pièces des pinceaux.
const bourse = p => p.evaluate(() => JSON.parse(localStorage.calque || '{}').bourse), riche = (p, n, plus = {}) => p.evaluate(([n, plus]) => { localStorage.calque = JSON.stringify({ ...JSON.parse(localStorage.calque || '{}'), gestesVus: true, bourse: { pieces: n, payes: {}, acquis: [], rev: 99, ...plus } }); }, [n, plus]);
parcours.pieces = [COUCHE, async ({ p, menu, stroke, guide, status, total, shot, step }) => {
  const finit = async (id, de = 0) => { const n = await total(id); for (let i = de; i < n; i++) for (let k = 0; k < 3 && parseInt(await p.textContent('#count')) === i + 1 && !/^Réussi/.test(await status()); k++) await stroke(await guide(i)); assert.match(await status(), /^Réussi/); };
  await step('finir un modèle rapporte selon les étoiles et le niveau ; annuler et rétablir ne rapporte rien de plus', async () => {
    await p.tap('[data-id=coeur]'); await finit('coeur'); await wait(900); assert.match(await p.textContent('.bou-gain'), /^\+30/); await shot('90-gain'); assert.equal((await bourse(p)).pieces, 30);
    await p.tap('#undo'); await p.tap('#redo'); await p.tap('#undo'); await stroke(await guide(4)); assert.match(await status(), /^Réussi/); await wait(400); assert.equal((await bourse(p)).pieces, 30);
    await p.tap('#finish'); await p.waitForSelector('#done:not([hidden])'); assert.match(await p.textContent('#doneGain'), /\+30.*30 pièces/); await shot('91-fin-pieces'); await p.tap('#other'); assert.match(await p.getAttribute('[data-fait=boutique]', 'aria-label'), /30 pièces/);
  });
  await step('tout effacer et recommencer rapporte un quart, une seule fois', async () => {
    await p.tap('[data-id=coeur]'); await menu('#clear'); await p.tap('#yes'); await finit('coeur'); await wait(400); assert.equal((await bourse(p)).pieces, 38); await p.tap('#undo'); await p.tap('#redo'); await wait(300); assert.equal((await bourse(p)).pieces, 38); await menu('#back');
  });
  await step('un modèle fini avant les pièces est payé à l’ouverture ; la bourse perdue revient', async () => {
    await wait(400); await p.evaluate(() => { const o = JSON.parse(localStorage.calque); delete o.bourse; localStorage.calque = JSON.stringify(o); Storage.prototype.setItem = () => {}; }); await p.reload(); await p.waitForSelector('.sheet'); await wait(400); assert.equal((await bourse(p)).pieces, 38, 'le double n’a pas servi');
    await p.evaluate(async () => { const db = await new Promise(ok => { const r = indexedDB.open('calque', 1); r.onsuccess = () => ok(r.result); }); await new Promise(ok => { const t = db.transaction('dessins', 'readwrite'); t.objectStore('dessins').delete('bourse'); t.oncomplete = ok; }); db.close(); localStorage.calque = '{"bourse":{"pieces":"abîmé","acquis":7}}'; Storage.prototype.setItem = () => {}; });
    await p.reload(); await p.waitForSelector('.sheet'); await wait(1100); assert.ok(await p.evaluate(() => document.getElementById('toast').classList.contains('show')), 'on ne le voit pas'); assert.match(await p.textContent('#toast'), /déjà gagné 30 pièces/); assert.equal((await bourse(p)).pieces, 30);
  });
}];
parcours.boutique = [COUCHE, async ({ p, menu, ferme, touch, stroke, guide, dedans, pixel, dark, status, shot, step }) => {
  await step('essayer un pinceau, l’acheter, s’en servir sur une page blanche', async () => {
    await riche(p, 200); await p.evaluate(() => Storage.prototype.setItem = () => {}); await p.reload(); await p.waitForSelector('.sheet'); await p.tap('.acc-colonne [data-fait=boutique]'); await wait(500); await shot('92-boutique'); assert.equal(await p.locator('.bou-carte').count(), await p.evaluate(() => Engine.BRUSHES.filter(b => b.prix).length));
    await p.tap('.bou-carte[data-id=galaxie]'); assert.match(await p.textContent('.bou-mot'), /manque 400 pièces/); assert.ok(await p.isDisabled('[data-fait=acheter]')); await p.tap('.bou-fermer'); await p.tap('.bou-carte[data-id=etoiles]');
    const encre = () => p.evaluate(() => { const c = document.querySelectorAll('.bou-feuille canvas')[1], d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n++; return n; }); await stroke(Array.from({ length: 30 }, (_, i) => [200 + i * 14, 180 + 30 * Math.sin(i / 4)])); assert.ok(await encre() > 3000, 'rien ne se dessine'); await shot('93-essai');
    await p.tap('[data-fait=acheter]'); await p.tap('[data-fait=non]'); assert.equal((await bourse(p)).pieces, 200); await p.tap('[data-fait=acheter]'); await p.tap('[data-fait=oui]'); await wait(300); assert.equal((await bourse(p)).pieces, 140); assert.deepEqual((await bourse(p)).acquis, ['etoiles']); assert.match(await p.getAttribute('.bou-bourse', 'aria-label'), /140/);
    await p.tap('[data-fait=utiliser]'); await p.waitForSelector('#draw:not([hidden])'); await stroke([[250, 180], [400, 220], [550, 180]]); assert.ok(await dark('ink') > 3000); await p.tap('#brushBtn'); await wait(200); await shot('94-panneau'); assert.equal(await p.locator('#brushes [data-brush]').count(), 13); await ferme();
  });
  await step('depuis un dessin, la boutique y ramène ; le pinceau colorie une forme sans trou', async () => {
    await menu('#back'); await p.tap('[data-id=coeur]'); await p.tap('#brushBtn'); await p.tap('.vers-boutique'); await p.waitForSelector('#boutique:not([hidden])'); await p.tap('.bou-retour'); assert.match(await status(), /^Forme 1 sur 5/);
    for (let k = 0; k < 3 && /^Forme 1/.test(await status()); k++) await stroke(await guide(0)); assert.match(await status(), /^Forme 2/);
    const r = await p.evaluate(() => { const e = MODELS.find(m => m.id === 'coeur').el[0], c = document.getElementById('ink'), k = c.width / c.clientWidth, g = document.createElement('canvas').getContext('2d'), m = document.querySelector('#model g g').getScreenCTM(), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, q = new Path2D(e.d), T = new Set; g.lineWidth = 2.2; let trous = 0, hors = 0; for (let y = 0; y < c.height; y += 2) for (let x = 0; x < c.width; x += 2) { const i = 4 * (y * c.width + x), X = (x / k - m.e) / m.a, Y = (y / k - m.f) / m.d, dans = g.isPointInPath(q, X, Y), bord = g.isPointInStroke(q, X, Y); if (dans && !bord) { if (d[i + 3] < 250) trous++; else T.add(d[i] + ',' + d[i + 1]); } else if (!dans && !bord && d[i + 3] > 40) hors++; } return { trous, hors, tons: T.size }; }); assert.equal(r.trous, 0); assert.ok(r.tons > 2, 'pas de motif'); await shot('95-forme');
    await wait(300); await p.evaluate(() => { localStorage.clear(); Storage.prototype.setItem = () => {}; }); const n = await dark('ink'); await p.reload(); await p.waitForSelector('#draw:not([hidden])'); await wait(300); assert.ok(Math.abs(await dark('ink') - n) < n * .01, 'le dessin a changé sans les réglages'); await menu('#back');
  });
  await step('tout tient, du plus petit iPhone à l’iPad ; chaque cible fait 44 px', async () => {
    const mesure = () => p.evaluate(() => ({ large: document.documentElement.scrollWidth - innerWidth, petits: [...document.querySelectorAll('#boutique button,#home .acc-colonne button,#home .acc-libre')].filter(e => e.offsetParent && (e.offsetHeight < 43.5 || e.offsetWidth < 43.5)).map(e => e.className + e.offsetWidth + 'x' + e.offsetHeight), dehors: [...document.querySelectorAll('.bou-essai[open] button,#home .acc-colonne button')].filter(e => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || r.top < -1; }).map(e => e.textContent) })), RIEN = { large: 0, petits: [], dehors: [] };
    for (const [width, height] of [[568, 320], [667, 375], [1180, 820], [844, 390]]) { await p.setViewportSize({ width, height }); await wait(150); assert.deepEqual(await mesure(), RIEN, 'accueil ' + width); await p.tap('.acc-colonne [data-fait=boutique]'); await wait(200); assert.deepEqual(await mesure(), RIEN, 'boutique ' + width); await p.tap('.bou-carte[data-id=metal]'); await wait(100); assert.deepEqual(await mesure(), RIEN, 'essai ' + width); await p.tap('.bou-fermer'); await p.tap('.bou-retour'); }
  });
  await step('chaque pinceau de la boutique : au lever, la même image qu’un repeint, et fluide', async () => {
    await p.evaluate(() => openDrawing('page')); const bad = [];
    for (const id of await p.evaluate(() => Engine.BRUSHES.filter(b => b.prix).map(b => b.id))) {
      await p.evaluate(id => { const b = document.querySelector('#brushes [data-brush]'), o = b.dataset.brush; b.dataset.brush = id; b.click(); b.dataset.brush = o; }, id); const pts = Array.from({ length: 50 }, (_, i) => [200 + i * 10, 190 + 60 * Math.sin(i / 5)]); await touch('touchStart', pts[0]); for (const q of pts.slice(1)) await touch('touchMove', q); await wait(60);
      const vif = await p.evaluate(() => { const c = document.getElementById('live'); window.vif = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; return 1; }); await touch('touchEnd');
      const d = await p.evaluate(() => { const c = document.getElementById('ink'), lis = () => c.getContext('2d').getImageData(0, 0, c.width, c.height).data, a = lis(); document.getElementById('undo').click(); const nu = lis(); document.getElementById('redo').click(); const t = performance.now(), b = lis(); let d = 0, e = 0, n = 0; for (let i = 0; i < a.length; i += 4) { if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 3] - b[i + 3]) > 4) d++; if (nu[i + 3]) continue; if (b[i + 3] > 40) n++; if (Math.abs(vif[i + 3] - b[i + 3]) > 90) e++; } return [d, e / n, n]; });
      if (d[0] > 20 || d[1] > .12 || d[2] < 2000) bad.push(id + ' ' + d); await p.tap('#undo');
    } assert.deepEqual(bad, []); await menu('#back');
  });
}];
// Autant de pages blanches qu'on veut.
parcours.pages = [COUCHE, async ({ p, menu, stroke, dark, shot, step }) => {
  const ouvert = () => p.evaluate(() => sessionStorage.getItem('ouvert'));
  await step('chaque fois une page neuve, sauf si la dernière est encore vide ; toutes se retrouvent et se suppriment', async () => {
    await p.tap('.acc-libre'); assert.equal(await ouvert(), 'page'); await menu('#back'); await p.tap('[data-id=page]'); assert.equal(await ouvert(), 'page'); await stroke([[200, 150], [500, 250]]); await menu('#back');
    await p.tap('.acc-libre'); assert.equal(await ouvert(), 'page-2'); assert.equal(await dark('ink'), 0); await stroke([[200, 250], [500, 150]]); await menu('#back'); await p.tap('[data-id=page]'); assert.equal(await ouvert(), 'page-3'); await menu('#back'); await wait(600); await shot('96-accueil-page');
    assert.equal(await p.getAttribute('.acc-vedette', 'data-vedette'), 'page-2'); await p.reload(); await p.waitForSelector('.sheet'); await p.tap('[data-fait=galerie]'); await wait(300); assert.equal(await p.locator('.gal-feuille').count(), 2); await shot('97-pages');
    await p.tap('.gal-feuille[data-i="1"]'); await p.tap('.gal-grand [data-fait=ouvrir]'); assert.equal(await ouvert(), 'page-2'); assert.ok(await dark('ink') > 300); await menu('#back'); await p.tap('[data-fait=galerie]'); await p.tap('.gal-feuille[data-i="1"]'); await p.tap('[data-fait=demander]'); await p.tap('[data-fait=supprimer]'); await p.waitForFunction(() => document.querySelectorAll('.gal-feuille').length === 1); await p.tap('.gal-retour'); assert.equal(await contenu(p, 'page-2'), null); await p.tap('[data-id=page]'); assert.equal(await ouvert(), 'page-2'); await menu('#back');
  });
}];
// L'accueil : catégories, dernier dessin, tableaux Expert, et un modèle tiré d'une image.
parcours.accueil = [COUCHE, async ({ p, menu, stroke, guide, suite, status, shot, step }) => {
  await step('les modèles sont rangés, les tableaux Expert y sont, et l’on reprend le dernier dessin', async () => {
    await wait(1900); await shot('70-accueil'); await p.tap('[data-id=chat]'); await stroke(await guide(0)); await menu('#back'); await wait(700); assert.equal(await p.getAttribute('.acc-vedette', 'data-vedette'), 'chat'); await shot('71-reprendre');
    await p.tap('.acc-vedette'); assert.match(await status(), /^Forme 2/); await menu('#back'); await p.tap('[data-cat=n4]'); await wait(900); assert.equal(await p.locator('.acc-contenu .sheet').count(), 6); await shot('72-expert');
    await p.tap('[data-id=renardlune]'); await wait(900); await shot('73-tableau'); assert.match(await status(), /^Forme 2 sur 60/); await menu('#back');
  });
  await step('une image devient un modèle, gardé à la réouverture, puis supprimé avec son dessin', async () => {
    const png = Buffer.from(await p.evaluate(() => { const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 600; c.height = 400; const o = (f, x, y, r) => { g.fillStyle = f; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }; g.fillStyle = '#8fd3ff'; g.fillRect(0, 0, 600, 400); o('#ffe14d', 300, 200, 150); o('#e2302b', 250, 170, 30); o('#e2302b', 350, 170, 30); return c.toDataURL().split(',')[1]; }), 'base64');
    await p.tap('.acc-colonne [data-fait=importer]'); const [choix] = await Promise.all([p.waitForEvent('filechooser'), p.tap('.imp-vide')]); await choix.setFiles({ name: 'rond.png', mimeType: 'image/png', buffer: png }); await p.waitForSelector('.imp-oui:enabled'); await p.fill('.imp-nom input', 'Mon <rond>'); await wait(300); await shot('74-import'); await p.tap('.imp-oui');
    assert.match(await status(), /^Forme 2 sur \d/); const id = await p.evaluate(() => sessionStorage.getItem('ouvert')); await wait(900); await shot('75-importe'); await stroke(await suite()); assert.match(await status(), /^Forme 3 sur/);
    await wait(300); await p.reload(); await p.waitForSelector('#draw:not([hidden])'); assert.match(await status(), /^Forme 3 sur/); await menu('#back'); await p.tap('[data-cat=images]'); await wait(600); await shot('76-tes-images'); assert.equal(await p.textContent(`[data-id=${id}] b`), 'Mon <rond>');
    await p.tap(`[data-id=${id}]`); await menu('#oublie'); await wait(100); await shot('77-oter'); await p.tap('#oteOui'); await p.waitForSelector('.sheet'); assert.equal(await p.locator(`[data-id=${id}]`).count(), 0); assert.equal(await contenu(p, id), null); assert.equal(await contenu(p, 'modele:' + id), null); await p.reload(); await p.waitForSelector('.sheet'); assert.equal(await p.locator(`[data-id=${id}]`).count(), 0);
  });
}];

(async () => {
  const t = Date.now(), file = Object.entries(parcours).filter(([n]) => !ONLY.length || ONLY.includes(n)), bad = [];
  if (OUT) fs.mkdirSync(OUT, { recursive: true });
  await Promise.all(Array.from({ length: +process.env.FILES || 6 }, async () => { const b = await chromium.launch();      // un navigateur par file : un seul peint tout sur le même cœur
    for (let x; (x = file.shift());) await lance(b, x[0], ...x[1]).catch(e => bad.push(e)); await b.close(); }));
  for (const e of bad) console.error('ÉCHEC', e);
  console.log(bad.length ? `${bad.length} parcours en échec` : 'Aucune erreur de page', `(${Math.round((Date.now() - t) / 1000)} s)`); process.exit(bad.length ? 1 : 0);
})();
