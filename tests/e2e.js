// Parcours complets dans Chromium, en parallèle : node tests/e2e.js [dossier de captures] [parcours…]
const { chromium, devices } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const APP = path.join(__dirname, '..'), [OUT, ...ONLY] = process.argv.slice(2);
const TYPE = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', woff2: 'font/woff2' };
const { defaultBrowserType, ...iphone } = devices['iPhone 14'];
const COUCHE = { ...iphone, viewport: { width: 844, height: 390 }, screen: { width: 844, height: 390 } };
const IPAD = { ...iphone, viewport: { width: 1180, height: 820 }, screen: { width: 1180, height: 820 }, deviceScaleFactor: 2 };
const parcours = {};
const wait = ms => new Promise(ok => setTimeout(ok, ms));

async function lance(b, name, opts, f) {
  const server = http.createServer((q, r) => {
    const f = path.join(APP, q.url === '/' ? 'index.html' : q.url.split('?')[0]);
    if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': TYPE[f.split('.').pop()] || 'text/plain' }); r.end(fs.readFileSync(f));
  });
  await new Promise(ok => server.listen(0, ok));
  const url = `http://localhost:${server.address().port}/`, ctx = await b.newContext({ ...opts, acceptDownloads: true }), p = await ctx.newPage(), errors = []; p.setDefaultTimeout(8000);
  const watch = q => { q.on('pageerror', e => errors.push(e.message)); q.on('console', m => m.type() === 'error' && errors.push(m.text())); }; watch(p);
  const cdp = await ctx.newCDPSession(p);
  // Chaque doigt est [x, y, id]. Au lever, la liste donne les doigts qui restent.
  const touch = (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id], i) => ({ x, y, id: id ?? i })) });
  const stroke = async (pts, end = 'touchEnd') => { await touch('touchStart', pts[0]); for (const q of pts.slice(1)) await touch('touchMove', q); await touch(end); };
  const T = {
    p, ctx, url, server, watch, touch, stroke,
    shot: n => OUT && p.screenshot({ path: `${OUT}/${n}.png` }),
    status: () => p.textContent('#statusText'),
    dark: id => p.evaluate(id => { const c = document.getElementById(id), a = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < a.length; i += 4) if (a[i] > 40) n++; return n; }, id),
    // Couleur [r, v, b, a] d'une couche au point (x, y) de l'écran.
    pixel: (id, x, y) => p.evaluate(([id, x, y]) => { const c = document.getElementById(id), r = c.getBoundingClientRect(), k = c.width / r.width; return [...c.getContext('2d').getImageData(Math.round((x - r.left) * k), Math.round((y - r.top) * k), 1, 1).data]; }, [id, x, y]),
    // Points d'un trait du modèle, à l'écran, avec le petit tremblement d'un doigt.
    guide: (i, wobble = 1.5) => p.evaluate(([i, w]) => {
      const e = document.querySelectorAll('#model path')[i], m = e.getScreenCTM(), g = document.createElementNS('http://www.w3.org/2000/svg', 'path'); g.setAttribute('d', e.getAttribute('d'));
      const l = g.getTotalLength(); return Array.from({ length: 31 }, (_, k) => { const q = g.getPointAtLength(l * k / 30).matrixTransform(m); return [q.x + w * Math.sin(k), q.y + w * Math.cos(k * 1.3)]; });
    }, [i, wobble]),
    spot: (x, y) => p.evaluate(([x, y]) => { const q = new DOMPoint(x, y).matrixTransform(document.querySelector('#model path').getScreenCTM()); return [q.x, q.y]; }, [x, y]),   // un point du modèle (0..100), à l'écran
    async pinch(a0, b0, a1, b1, n = 8) {
      await touch('touchStart', a0); await touch('touchStart', a0, b0);
      const at = (u, v, t) => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t];
      for (let i = 1; i <= n; i++) { await touch('touchMove', at(a0, a1, i / n), at(b0, b1, i / n)); await wait(16); }
      await touch('touchEnd', [...a1, 0]); await touch('touchEnd'); await wait(300);
    },
    async taps(...pts) { await touch('touchStart', ...pts); await wait(40); await touch('touchEnd'); await wait(60); },
    zoom: () => p.evaluate(() => document.getElementById('resetView').hidden ? 100 : parseInt(document.getElementById('resetView').textContent)),
    auto: () => p.evaluate(() => getComputedStyle(document.getElementById('draw')).getPropertyValue('--auto')),
    async step(label, f) { const t = Date.now(); await f(); console.log(`ok  ${name} : ${label} (${((Date.now() - t) / 1000).toFixed(1)} s)`); }
  };
  try { await p.goto(url); await p.waitForSelector('.sheet'); await f(T); assert.deepEqual(errors, []); }
  catch (e) { if (OUT) await p.screenshot({ path: `${OUT}/echec-${name}.png` }).catch(() => {}); e.message = `[${name}] ${e.message}`; throw e; }
  finally { await ctx.close(); server.closeAllConnections(); server.close(); }
}

/* ---------- Le parcours d'origine, à la verticale ---------- */
parcours.guide = [iphone, async ({ p, stroke, touch, guide, dark, status, shot, step }) => {
  await p.waitForTimeout(2000); await shot('1-accueil');
  await step('21 feuilles, rien ne déborde en largeur', async () => {
    assert.equal(await p.locator('.sheet').count(), 21);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  });
  await step('un trait hors du modèle ne compte pas', async () => {
    await p.tap('[data-id=chat]'); assert.equal(await status(), 'Trait 1 sur 13'); assert.equal(await p.textContent('#count'), '1/13');
    await stroke([[60, 510], [120, 520], [200, 510]]); assert.equal(await status(), 'Trait 1 sur 13');
    assert.equal(await p.textContent('#note'), 'Suis la bande rayée'); assert.equal(await dark('lines'), 0);
    assert.ok(await dark('ink') > 500, 'le trait a été supprimé'); await p.tap('#undo'); assert.equal(await dark('ink'), 0);
  });
  await step('un trait se fait en plusieurs morceaux, tous gardés', async () => {
    const g = await guide(0), dot = () => p.getAttribute('#model circle', 'cx'), at = await dot(); await stroke(g.slice(0, 14)); assert.equal(await status(), 'Trait 1 sur 13');
    const n = await dark('lines'); assert.ok(n > 500); assert.notEqual(await dot(), at); await p.waitForTimeout(300); await shot('2-morceau');
    await stroke(g.slice(13)); assert.equal(await status(), 'Trait 2 sur 13'); assert.ok(await dark('lines') > n * 1.5);
    await p.tap('#undo'); assert.equal(await status(), 'Trait 1 sur 13'); assert.equal(await dark('lines'), n); await p.tap('#undo');
  });
  await step('un trait suivi compte, reçoit une note et prend la couleur du modèle', async () => {
    await p.waitForTimeout(900); await shot('2-guide');
    await stroke(await guide(0)); assert.equal(await status(), 'Trait 2 sur 13');
    assert.match(await p.textContent('#note'), /^\d+ (Superbe|Très bien)$/); assert.ok(await dark('lines') > 100);
    await p.waitForTimeout(250); await shot('3-note');
  });
  await step('annuler permet de refaire le trait', async () => {
    await p.tap('#undo'); assert.equal(await status(), 'Trait 1 sur 13'); assert.equal(await dark('lines'), 0);
    await p.tap('#redo'); assert.equal(await status(), 'Trait 2 sur 13'); assert.ok(await dark('lines') > 100);
  });
  await step('un trait interrompu par iOS est jugé, l’appli continue', async () => {
    await stroke((await guide(1)), 'touchCancel'); assert.equal(await status(), 'Trait 3 sur 13');
  });
  await step('un deuxième doigt tardif (la paume) est ignoré', async () => {
    const g = await guide(2); await touch('touchStart', g[0]); await touch('touchMove', g[6]); await p.waitForTimeout(280);
    for (const q of g.slice(7)) await touch('touchMove', q, [300, 510]);
    await touch('touchEnd'); assert.equal(await status(), 'Trait 4 sur 13'); assert.equal(await p.isVisible('#resetView'), false);
  });
  await step('fermer et rouvrir reprend au même trait', async () => {
    await p.waitForTimeout(200); await p.reload(); await p.waitForSelector('#draw:not([hidden])');
    assert.equal(await status(), 'Trait 4 sur 13'); assert.ok(await dark('lines') > 100);
  });
  await step('tourner le téléphone garde le dessin entier', async () => {
    const n = await dark('lines'); await p.setViewportSize(COUCHE.viewport); await p.waitForTimeout(300); await shot('4-tourne');
    assert.ok(await dark('lines') > 50); await p.setViewportSize(iphone.viewport); await p.waitForTimeout(300);
    assert.ok(Math.abs(await dark('lines') - n) < n * .05);
  });
  await step('tourner pendant un trait : il est gardé, le dessin continue', async () => {
    const g = await guide(3); await touch('touchStart', g[0]); for (const q of g.slice(1)) await touch('touchMove', q);
    await p.setViewportSize(COUCHE.viewport); await p.waitForTimeout(300); await touch('touchEnd');
    assert.equal(await status(), 'Trait 5 sur 13'); await stroke(await guide(4)); assert.equal(await status(), 'Trait 6 sur 13');
    await p.setViewportSize(iphone.viewport); await p.waitForTimeout(300);
  });
  await step('modèle terminé, puis coloriage sous les contours', async () => {
    for (let i = 5; i < 13; i++) await stroke(await guide(i));
    assert.match(await status(), /^Réussi à \d+ %/);
    const before = await dark('lines');
    await p.tap('#brushBtn'); await p.waitForTimeout(100); await shot('5-pinceaux'); assert.equal(await p.locator('#brushes [data-brush]').count(), 12);
    await p.tap('[data-brush=feutre]'); await p.tap('#pencils [aria-label=Orange]'); const box = await p.locator('#thick').boundingBox(); await p.touchscreen.tap(box.x + box.width * .8, box.y + 20);
    await stroke([[150, 400], [200, 370], [250, 400], [170, 440], [240, 445]]);
    assert.equal(await dark('lines'), before); assert.ok(await dark('ink') > 1000); await shot('6-couleur');
  });
  await step('la gomme garde les contours du modèle fini, sauf si on le demande', async () => {
    const l = await dark('lines'), n = await dark('ink'); await p.tap('[data-tool=gomme]'); await stroke([[150, 400], [250, 400]]);
    assert.ok(await dark('ink') < n); assert.equal(await dark('lines'), l); await p.tap('#undo'); assert.equal(await dark('ink'), n);
    await shot('7-gomme'); await p.tap('#keepLines'); await stroke(await guide(0, 0)); assert.equal(await status(), 'Trait 13 sur 13'); await p.tap('#undo'); assert.match(await status(), /^Réussi/); assert.equal(await dark('lines'), l);
    await p.tap('#keepLines'); await p.tap('[data-tool=gomme]');
  });
  await step('fin : image, note et enregistrement', async () => {
    await p.tap('#finish'); await p.waitForSelector('#done:not([hidden])'); await p.waitForTimeout(150); await shot('8-fin');
    assert.equal(await p.evaluate(() => document.getElementById('result').naturalWidth), 1600);
    await p.evaluate(() => { navigator.canShare = () => false; });
    const [dl] = await Promise.all([p.waitForEvent('download'), p.tap('#share')]); assert.equal(dl.suggestedFilename(), 'calque-chat.png');
    await p.evaluate(() => { navigator.canShare = () => true; navigator.share = async o => { window.shared = o.files[0].type; }; });
    await p.tap('#share'); assert.equal(await p.evaluate(() => window.shared), 'image/png');
    await p.tap('#other'); await p.waitForTimeout(150); assert.match(await p.getAttribute('[data-id=chat]', 'aria-label'), /réussi à/); await shot('9-accueil-etoiles');
  });
}];

parcours.libre = [iphone, async ({ p, ctx, url, server, watch, stroke, touch, dark, shot, step }) => {
  await step('modèle estompé puis masqué', async () => {
    await p.tap('[data-id=visage]'); assert.equal(await p.getAttribute('#note', 'class'), ''); await p.tap('#free'); await shot('10-libre');
    await p.tap('#ghost'); assert.equal(await p.getAttribute('#model', 'class'), 'faint'); await p.tap('#ghost'); assert.equal(await p.getAttribute('#model', 'class'), 'off');
  });
  await step('terminer une feuille vide prévient', async () => { await p.tap('#finish'); assert.match(await p.textContent('#toast'), /Fais d’abord/); });
  await step('un simple toucher laisse un point ; tout effacer se confirme et s’annule', async () => {
    await touch('touchStart', [200, 400]); await touch('touchEnd'); const n = await dark('ink'); assert.ok(n > 10);
    await p.tap('#clear'); await p.waitForTimeout(100); await shot('11-effacer'); await p.tap('#no'); assert.equal(await dark('ink'), n);
    await p.tap('#clear'); await p.tap('#yes'); assert.equal(await dark('ink'), 0); await p.tap('#undo'); assert.equal(await dark('ink'), n);
    await p.tap('#back');
  });
  await step('page blanche, douze pinceaux, taille gardée pour chacun', async () => {
    await p.tap('[data-id=page]'); assert.equal(await p.isVisible('#strip'), false);
    const ids = await p.$$eval('#brushes [data-brush]', l => l.map(b => b.dataset.brush)), colors = await p.$$eval('#pencils button', l => l.map(b => b.getAttribute('aria-label')));
    for (const [i, id] of ids.entries()) {
      await p.tap('#brushBtn'); await p.tap(`[data-brush=${id}]`); await p.locator(`#pencils [aria-label="${colors[i]}"]`).scrollIntoViewIfNeeded(); await p.tap(`#pencils [aria-label="${colors[i]}"]`);
      const y = 100 + i * 36, n = await dark('ink'); await stroke([[50, y], [110, y - 18], [170, y], [230, y + 18], [290, y], [340, y - 14]]); assert.ok(await dark('ink') > n, id);
    }
    await shot('12-page');
    const size = () => p.inputValue('#thick input'), pick = async id => { await p.tap('#brushBtn'); await p.tap(`[data-brush=${id}]`); };
    await pick('stylo'); const box = await p.locator('#thick').boundingBox(); await p.touchscreen.tap(box.x + box.width * .3, box.y + 20); const a = await size();
    await pick('feutre'); assert.notEqual(await size(), a); await pick('stylo'); assert.equal(await size(), a);
    await p.waitForTimeout(400); await p.reload(); await p.waitForSelector('#draw:not([hidden])'); assert.equal(await size(), a); assert.ok(await dark('ink') > 1000); await p.tap('#back');
  });
  await step('hors ligne', async () => {
    await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForTimeout(300); await ctx.setOffline(true); server.closeAllConnections();
    await p.reload(); await p.waitForSelector('.sheet'); assert.equal(await p.locator('.sheet').count(), 21); await ctx.setOffline(false);
  });
  await step('la réserve hors ligne contient tous les fichiers de la page', async () => {
    const seen = await p.evaluate(() => [...document.querySelectorAll('script[src],link[rel=stylesheet]')].map(e => e.getAttribute('src') || e.getAttribute('href')));
    for (const f of seen) assert.ok(fs.readFileSync(path.join(APP, 'sw.js'), 'utf8').includes(`'${f}'`), f);
  });
  await step('sans stockage, on dessine quand même et on est prévenu', async () => {
    const q = await ctx.newPage(); watch(q);
    await q.addInitScript(() => Object.defineProperty(window, 'indexedDB', { get() { throw new Error('refusé'); } }));
    await q.goto(url); await q.tap('[data-id=page]'); await q.touchscreen.tap(150, 300); await q.waitForTimeout(100);
    assert.match(await q.textContent('#toast'), /refuse de garder/); await q.close();
  });
}];

// Un gros dessin : annuler, rétablir et zoomer passent par des chemins rapides, qui doivent donner la même image qu'un repeint complet.
parcours.gros = [IPAD, async ({ p, touch, stroke, pinch, taps, dark, step }) => {
  const same = label => p.evaluate(async label => {
    const c = document.getElementById('ink'), got = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, sum = a => { let n = 0; for (let i = 0; i < a.length; i++) n = (n * 31 + a[i]) | 0; return n; };
    window.sums ??= {}; const s = sum(got), was = sums[label]; sums[label] = s; return was === undefined || was === s;
  }, label);
  await p.evaluate(async () => {
    const s = [], B = Engine.BRUSHES; for (let i = 0; i < 60; i++) { const b = B[i % 12], q = []; for (let k = 0; k < 40; k++) q.push(Math.round(500 + (i % 17 - 8) * 45 + 120 * Math.sin(k / 5 + i)), Math.round(500 + (i % 13 - 6) * 50 + 100 * Math.cos(k / 4 + i))); s.push({ t: i % 9 === 8 ? 'gomme' : b.id, c: Couleurs.PALETTE[i % 24][1], w: b.size, p: q }); }
    const db = await new Promise(ok => { const r = indexedDB.open('calque', 1); r.onsuccess = () => ok(r.result); }); await new Promise(ok => { const t = db.transaction('dessins', 'readwrite'); t.objectStore('dessins').put(JSON.stringify({ w: 1400, h: 1000, s, free: false }), 'page'); t.oncomplete = ok; }); db.close();
  });
  await p.reload(); await p.waitForSelector('.sheet'); await p.tap('[data-id=page]');
  await step('annuler et rétablir loin en arrière redonnent la même image', async () => {
    await same('60'); for (let i = 0; i < 30; i++) { await p.evaluate(() => document.getElementById('undo').click()); await same(String(59 - i)); }
    for (let i = 31; i <= 60; i++) { await p.evaluate(() => document.getElementById('redo').click()); assert.ok(await same(String(i)), 'pas ' + i); }
  });
  await step('zoomer puis revenir, aussi', async () => { await pinch([400, 300], [500, 300], [300, 300], [600, 300]); assert.ok(!await p.evaluate(() => document.getElementById('resetView').hidden)); await p.tap('#resetView'); await p.waitForTimeout(1500); assert.ok(await same('60')); });
}];

/* ---------- Demandes de la version 2 ---------- */
parcours.zoom = [iphone, async ({ p, touch, stroke, pinch, taps, zoom, guide, pixel, dark, status, shot, step }) => {
  await p.tap('[data-id=chat]'); await p.waitForTimeout(300);
  await step('deux doigts zooment, sans laisser de trait', async () => {
    await pinch([170, 400], [220, 400], [90, 400], [300, 400]); assert.ok(await zoom() > 250, 'zoom ' + await zoom());
    assert.equal(await dark('ink') + await dark('lines') + await dark('live'), 0); assert.equal(await p.evaluate(() => document.getElementById('ink').style.transform), ''); await shot('13-zoom');
  });
  await step('une fois zoomé, le trait reste sous le doigt', async () => {
    await p.tap('#free'); const pts = [[120, 380], [160, 360], [200, 380], [240, 400]]; await stroke(pts);
    for (const [x, y] of pts.slice(1, 3)) assert.ok((await pixel('ink', x, y))[3] > 200, `rien sous le doigt en ${x},${y}`);
    assert.equal((await pixel('ink', 200, 440))[3], 0);
  });
  await step('la pastille recentre, le trait suit le modèle', async () => {
    const z = await zoom(), n = await dark('ink'); await p.tap('#resetView'); await p.waitForTimeout(400); assert.equal(await p.isVisible('#resetView'), false); assert.equal(await zoom(), 100);
    const r = n / await dark('ink') / (z / 100) ** 2; assert.ok(r > .9 && r < 1.1, 'rapport des surfaces ' + r);
  });
  await step('toucher à deux doigts annule, à trois doigts rétablit', async () => {
    const n = await dark('ink'); await taps([150, 400], [230, 400]); assert.equal(await dark('ink'), 0); assert.equal(await p.textContent('#note'), 'Annulé');
    await taps([120, 400], [190, 380], [260, 400]); assert.equal(await dark('ink'), n); assert.equal(await p.textContent('#note'), 'Rétabli');
    await p.tap('#undo'); await p.tap('#guided');
  });
  await step('un trait guidé se fait aussi zoomé', async () => {
    await pinch([150, 300], [240, 300], [130, 320], [270, 320]); assert.ok(await zoom() > 130);
    const inside = (await guide(0)).every(([x, y]) => x > 10 && x < 380 && y > 110 && y < 690); assert.ok(inside, 'le trait sort de l’écran');
    await stroke(await guide(0)); assert.equal(await status(), 'Trait 2 sur 13');
  });
  await step('tourner l’écran en gardant le zoom', async () => {
    const z = await zoom(); await p.setViewportSize(COUCHE.viewport); await p.waitForTimeout(300); assert.ok(Math.abs(await zoom() - z) <= 1); assert.ok(await dark('lines') > 50);
  });
  await step('la molette déplace, Ctrl + molette zoome', async () => {
    await p.tap('#resetView'); await p.waitForTimeout(300); await p.mouse.move(420, 200); await p.keyboard.down('Control'); for (let i = 0; i < 4; i++) await p.mouse.wheel(0, -25); await p.keyboard.up('Control'); await p.waitForTimeout(300); assert.ok(await zoom() > 120);
  });
}];

parcours.gomme = [iphone, async ({ p, stroke, touch, guide, pixel, dark, status, shot, step }) => {
  await step('en guidé, un trait gommé est à refaire, à sa place', async () => {
    await p.tap('[data-id=chat]'); for (let i = 0; i < 3; i++) await stroke(await guide(i)); assert.equal(await status(), 'Trait 4 sur 13');
    const n = await dark('lines'); await p.tap('[data-tool=gomme]'); assert.equal(await p.getAttribute('[data-tool=gomme]', 'aria-pressed'), 'true');
    await stroke(await guide(1, 0)); assert.equal(await status(), 'Trait 3 sur 13'); assert.ok(await dark('lines') < n * .9);
    await p.waitForTimeout(900); await shot('14-gomme-guide');
    await p.tap('#brushBtn'); assert.equal(await p.isVisible('#brushes'), false, 'revenir au pinceau ouvre le menu');
    await stroke(await guide(1)); assert.equal(await status(), 'Trait 4 sur 13'); assert.ok(Math.abs(await dark('lines') - n) < n * .05);
  });
  await step('la gomme se voit en direct et un petit coup n’enlève que ce qu’elle touche', async () => {
    const g = await guide(0, 0), n = await dark('lines'); await p.tap('[data-tool=gomme]');
    await touch('touchStart', g[10]); await touch('touchMove', g[11]); await touch('touchMove', g[12]); await p.waitForTimeout(60); const during = await dark('lines'); assert.ok(during < n);
    await touch('touchEnd'); assert.equal(await status(), 'Trait 4 sur 13'); assert.ok(await dark('lines') <= during); await p.tap('#undo'); assert.ok(Math.abs(await dark('lines') - n) < n * .002);      // le bord d'un coup de gomme, à un pixel près
  });
  await step('un deuxième doigt posé tôt annule le coup de gomme', async () => {
    const g = await guide(0, 0), n = await dark('lines'); await touch('touchStart', g[10]); await p.waitForTimeout(40); await touch('touchStart', g[10], [300, 460]); await touch('touchMove', g[10], [340, 510]); await touch('touchEnd'); await p.waitForTimeout(300);
    await p.evaluate(() => document.getElementById('resetView').click()); await p.waitForTimeout(300); assert.equal(await dark('lines'), n);
  });
  await step('l’appli passe en arrière-plan pendant un trait : rien n’est perdu', async () => {
    await p.tap('[data-tool=gomme]'); const g = await guide(3); await touch('touchStart', g[0]); for (const q of g.slice(1)) await touch('touchMove', q);
    await p.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true }); document.dispatchEvent(new Event('visibilitychange')); });
    assert.equal(await status(), 'Trait 5 sur 13'); await p.waitForTimeout(150); await p.reload(); await p.waitForSelector('#draw:not([hidden])'); assert.equal(await status(), 'Trait 5 sur 13');
  });
}];

parcours.auto = [iphone, async ({ p, stroke, touch, guide, spot, pixel, auto, dark, status, shot, step }) => {
  const near = ([r, g, b, a], hex) => a > 200 && Math.hypot(...[r, g, b].map((v, i) => v - parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16))) < 12;
  const coeur = await p.evaluate(() => { const m = MODELS.find(m => m.id === 'maison'); return { ink: m.ink, zones: m.zones.map(z => z[1]), n: m.strokes.length }; });
  await step('en guidé, chaque trait prend la couleur du modèle, et la pastille suit', async () => {
    await p.tap('[data-id=maison]');
    for (let i = 0; i < coeur.n; i++) { assert.equal(await auto(), coeur.ink[i]); const g = await guide(i, 0); await stroke(g); assert.ok(near(await pixel('lines', ...g[15]), coeur.ink[i]), 'trait ' + i); }
    assert.match(await status(), /^Réussi/);
  });
  await step('en coloriage, la couleur est celle de la zone touchée', async () => {
    const zones = await p.evaluate(() => { const m = MODELS.find(m => m.id === 'maison'), seen = {}; for (let y = 5; y < 96; y += 3) for (let x = 5; x < 96; x += 3) { const c = Couleurs.zone(m, x, y); if (c && !seen[c] && [[-4, 0], [4, 0], [0, 4], [0, -4]].every(([a, b]) => Couleurs.zone(m, x + a, y + b) === c)) seen[c] = [x, y]; } return Object.entries(seen); });
    assert.ok(zones.length >= 2);
    for (const [c, at] of zones) { const [x, y] = await spot(...at); await stroke([[x, y], [x + 5, y], [x + 9, y + 3]]); assert.equal(await auto(), c); assert.ok(near(await pixel('ink', x + 2, y), c), c); }
    await shot('15-auto');
  });
  await step('choisir une couleur quitte Auto, toucher Auto y revient', async () => {
    await p.tap('#pencils [aria-label=Rouge]'); assert.equal(await p.getAttribute('#auto', 'aria-pressed'), 'false'); await stroke([[60, 510], [120, 510], [160, 510]]); assert.ok(near(await pixel('ink', 120, 510), '#e2302b'));
    await p.tap('#auto'); assert.equal(await p.getAttribute('#auto', 'aria-pressed'), 'true');
  });
  await step('la pipette prend la couleur sous le doigt', async () => {
    await p.tap('#pencils [aria-label=Bleu]'); await p.tap('[data-tool=pipette]'); await touch('touchStart', [120, 510]); await touch('touchEnd');
    assert.equal(await p.getAttribute('#pencils [aria-label=Rouge]', 'aria-pressed'), 'true'); assert.equal(await p.getAttribute('[data-tool=pinceau]', 'aria-pressed'), 'true'); await p.tap('#back');
  });
  await step('sur la page blanche, Auto reprend l’encre déjà là', async () => {
    await p.tap('[data-id=page]'); await p.tap('#pencils [aria-label=Vert]'); await stroke([[80, 300], [160, 300], [240, 300]]); await p.tap('#pencils [aria-label=Rouge]'); await stroke([[80, 420], [160, 420], [240, 420]]);
    await p.tap('#auto'); await stroke([[160, 300], [160, 340], [160, 370]]); assert.equal(await auto(), '#1c8a4c'); assert.ok(near(await pixel('ink', 160, 360), '#1c8a4c')); await p.tap('#back');
  });
  await step('la bande du guide se distingue de la couleur Auto', async () => {
    const bad = await p.evaluate(async () => {
      const out = [], rgb = c => c.match(/\d+/g).slice(0, 3).map(Number), dist = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
      for (const m of MODELS) { document.querySelector(`[data-id=${m.id}]`).click(); const c = getComputedStyle(document.getElementById('draw')).getPropertyValue('--auto'), q = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)); for (const e of document.querySelectorAll('#model .band path')) if (dist(rgb(e.style.stroke), q) < 100) out.push(m.id + c); document.getElementById('back').click(); }
      return out;
    }); assert.deepEqual(bad, []);
  });
}];

const plein = async ({ p, touch, stroke, guide, pixel, dark, status, shot, step }, nom) => {
  const { width: W, height: H } = p.viewportSize();
  await step('la feuille couvre tout l’écran, le HUD flotte sans rien cacher d’opaque', async () => {
    await p.tap('[data-id=chat]'); await p.waitForTimeout(1000); await shot(`16-${nom}`);
    const s = await p.locator('#stage').boundingBox(); assert.deepEqual([s.x, s.y, s.width, s.height], [0, 0, W, H]); assert.equal(await p.evaluate(() => getComputedStyle(document.getElementById('stage')).backgroundColor), 'rgb(255, 255, 255)');
    for (const id of ['top', 'kit']) assert.equal(await p.evaluate(id => getComputedStyle(document.getElementById(id)).backgroundColor, id), 'rgba(0, 0, 0, 0)');
    for (const b of await p.locator('#draw button:visible').all()) { const r = await b.boundingBox(); if (!await b.evaluate(e => !!e.closest('#pencils'))) assert.ok(r.x >= -1 && r.x + r.width <= W + 1 && r.y >= -1 && r.width >= 43.5, await b.getAttribute('id')); }
    const at = async s => (await p.locator(s).boundingBox()).y; assert.ok(await at('#brushBtn') < 60 && await at('[data-tool=gomme]') < 60); assert.ok(await at('#tray') > H - 120);
  });
  await step('le modèle guidé se trace', async () => { for (let i = 0; i < 2; i++) await stroke(await guide(i)); assert.equal(await status(), 'Trait 3 sur 13'); });
  await step('les pinceaux en haut, les couleurs en bas', async () => {
    await p.tap('#brushBtn'); await p.waitForTimeout(150); await shot(`17-${nom}-pinceaux`); await p.tap('[data-brush=pinceau]'); assert.equal(await p.isVisible('#brushes'), false);
    await p.tap('#modelMenuBtn'); await p.waitForTimeout(100); await shot(`18-${nom}-modele`); await p.tap('#free'); await p.tap('#pencils [aria-label=Rouge]');
  });
  await step('on dessine jusque sous les bords du HUD, qui s’efface pendant le trait', async () => {
    const x = Math.round(W * .36), pts = [[x, H - 90], [x - 10, H - 60], [x - 20, H - 30], [x - 30, H - 6]];
    await touch('touchStart', pts[0]); for (const q of pts.slice(1)) await touch('touchMove', q); await p.waitForTimeout(450);
    assert.ok(await p.evaluate(() => getComputedStyle(document.getElementById('kit')).opacity) < .2); await shot(`19-${nom}-trace`); const disc = await p.locator('#loupe').boundingBox(); assert.equal(disc.width, disc.height); assert.ok(disc.y > 50); await touch('touchEnd'); assert.ok((await pixel('ink', x - 20, H - 30))[3] > 200);
    await p.waitForTimeout(600); assert.equal(await p.evaluate(() => getComputedStyle(document.getElementById('kit')).opacity), '1');
    await stroke([[x, 100], [x, 60], [x, 30], [x, 4]]); assert.ok((await pixel('ink', x, 30))[3] > 200);
  });
  await step('la gomme ouvre son propre sous-menu', async () => {
    await p.tap('[data-tool=gomme]'); assert.equal(await p.isVisible('#tray'), false); assert.ok(await p.isVisible('#thick')); const n = await dark('ink'); await stroke([[W * .36, 100], [W * .36, 60], [W * .36, 30]]); assert.ok(await dark('ink') < n); await shot(`20-${nom}-gomme`);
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

// Un dessin enregistré par la version 1 : pas 'crayon' et 'feutre', gomme sans l, traits guidés g et n, coordonnées à une décimale.
parcours.v1 = [iphone, async ({ p, stroke, touch, guide, dark, status, pixel, shot, step }) => {
  await step('un dessin de la version 1 s’ouvre, s’affiche et se continue', async () => {
    await p.evaluate(async () => {
      const m = MODELS.find(m => m.id === 'chat'), e = document.createElementNS('http://www.w3.org/2000/svg', 'path'), at = i => { e.setAttribute('d', m.strokes[i]); const l = e.getTotalLength(), p = []; for (let k = 0; k <= 40; k++) { const q = e.getPointAtLength(l * k / 40); p.push(Math.round((q.x * 8.8 + 60) * 10) / 10, Math.round((q.y * 8.8 + 260) * 10) / 10); } return p; };
      const s = [0, 1, 2, 3].map(g => ({ t: g % 2 ? 'feutre' : 'crayon', c: '#1d43d8', w: 13, p: at(g), g, n: 90 }));
      const o = { w: 1000, h: 1400, s: [...s, { t: 'feutre', c: '#ff861c', w: 58, p: [300, 600, 500, 620, 700, 600] }, { t: 'gomme', c: '#1e1e24', w: 92.8, p: [480, 500, 500, 700] }, { t: 'crayon', c: '#e2302b', w: 28, p: [300, 1200, 600, 1210, 700, 1190] }], free: false };
      const db = await new Promise(ok => { const r = indexedDB.open('calque', 1); r.onsuccess = () => ok(r.result); });
      await new Promise(ok => { const t = db.transaction('dessins', 'readwrite'); t.objectStore('dessins').put(JSON.stringify(o), 'chat'); t.oncomplete = ok; }); db.close();
    });
    await p.reload(); await p.waitForSelector('.sheet'); assert.equal(await p.textContent('[data-id=chat] small'), 'Commencé'); await p.tap('[data-id=chat]');
    assert.equal(await status(), 'Trait 5 sur 13'); assert.ok(await dark('lines') > 1000); assert.ok(await dark('ink') > 1000); await shot('21-v1');
    for (let i = 4; i < 13; i++) await stroke(await guide(i)); assert.match(await status(), /^Réussi/);
    await p.waitForTimeout(200); await p.reload(); await p.waitForSelector('#draw:not([hidden])'); assert.match(await status(), /^Réussi/); await p.tap('#back');
  });
}];

parcours.loupe = [iphone, async ({ p, touch, stroke, guide, shot, step }) => {
  const side = () => p.evaluate(() => { const r = document.getElementById('loupe').getBoundingClientRect(); return r.left + r.width / 2 < innerWidth / 2 ? 'gauche' : 'droite'; }), on = () => p.evaluate(() => document.getElementById('loupe').classList.contains('on'));
  await step('elle paraît en traçant, montre l’encre, change de côté et s’en va', async () => {
    await p.tap('[data-id=chat]'); assert.match(await p.textContent('#loupeTip'), /deux doigts pour zoomer/); await p.waitForTimeout(900); await shot('22-gestes'); await stroke(await guide(0)); assert.match(await p.textContent('#loupeTip'), /deux doigts pour zoomer/); await p.tap('#undo');
    await p.tap('#back'); await p.tap('[data-id=chat]'); assert.equal(await p.locator('#loupeTip').count(), 0); await p.waitForTimeout(300); await touch('touchStart', [300, 500]); await p.waitForTimeout(60); assert.equal(await on(), false); await touch('touchEnd');
    const g = await guide(0); await touch('touchStart', g[0]); for (const q of g.slice(1, 18)) await touch('touchMove', q); await p.waitForTimeout(250); assert.ok(await on()); await shot('22-loupe'); const disc = await p.locator('#loupe').boundingBox(); assert.deepEqual([disc.width, disc.height], [110, 110]);
    assert.match(await p.textContent('#loupeTip'), /dans Options/);
    const c = await p.evaluate(() => { const c = document.querySelector('#loupe canvas'), a = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < a.length; i += 4) if (a[i] + a[i + 1] + a[i + 2] < 650) n++; return n / (a.length / 4); }); assert.ok(c > .03, 'loupe vide');
    await touch('touchMove', [330, 500]); await p.waitForTimeout(250); const a = await side(); await touch('touchMove', a === 'gauche' ? [70, 200] : [320, 200]); await p.waitForTimeout(250); assert.notEqual(await side(), a);
    await touch('touchEnd'); assert.equal(await on(), false);
  });
  await step('elle se désactive, même sur la page blanche, et on s’en souvient', async () => {
    await p.tap('#back'); await p.tap('[data-id=page]'); await p.tap('#modelMenuBtn'); await p.waitForTimeout(100); await shot('23-options'); await p.tap('#loupeBtn'); await p.evaluate(() => document.getElementById('scrim').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
    await p.waitForTimeout(400); await p.reload(); await p.waitForSelector('#draw:not([hidden])'); await touch('touchStart', [100, 300]); await touch('touchMove', [140, 320]); await touch('touchMove', [200, 320]); await p.waitForTimeout(60); assert.equal(await on(), false); await touch('touchEnd');
  });
}];

// Les défauts trouvés à la relecture.
const graine = (p, id, s, w = 1400) => p.evaluate(async ([id, s, w]) => {
  const db = await new Promise(ok => { const r = indexedDB.open('calque', 1); r.onsuccess = () => ok(r.result); });
  await new Promise(ok => { const t = db.transaction('dessins', 'readwrite'); t.objectStore('dessins').put(JSON.stringify({ w, h: 1000, s, free: false }), id); t.oncomplete = ok; }); db.close();
}, [id, s, w]).then(() => p.reload()).then(() => p.waitForSelector('.sheet'));
parcours.lissage = [COUCHE, async ({ p, stroke, pixel, shot, step }) => {
  const vague = Array.from({ length: 90 }, (_, i) => [200 + i * 5, 200 + 2.5 * Math.sin(i * 1.1)]);
  // L'ondulation du bord haut du trait, en pixels d'écran.
  const bosses = () => p.evaluate(() => { const c = document.getElementById('ink'), k = c.width / c.clientWidth, h = []; for (let x = 260; x < 590; x += 3) { const d = c.getContext('2d').getImageData(Math.round(x * k), Math.round(150 * k), 1, Math.round(100 * k)).data; let y = 0; while (y * 4 < d.length && d[y * 4 + 3] < 128) y++; h.push(y / k); } return Math.max(...h) - Math.min(...h); });
  await step('un trait tremblé sort lisse, et la réglette le change', async () => {
    await p.tap('[data-id=page]'); await wait(500); await stroke(vague); const doux = await bosses(); await shot('28-lissage'); await p.tap('#undo');
    await p.tap('#modelMenuBtn'); await shot('28-reglette'); const r = await p.locator('#liss').boundingBox(); await p.touchscreen.tap(r.x + 20, r.y + 22); await p.touchscreen.tap(420, 330); await stroke(vague); const brut = await bosses(); await shot('28-brut');
    assert.ok(doux < 1, 'lissé : ' + doux); assert.ok(brut > 3, 'brut : ' + brut); await p.reload(); await p.waitForSelector('#draw:not([hidden])'); assert.equal(await p.inputValue('#liss input'), '0');
  });
}];
parcours.fluide = [IPAD, async ({ p, touch, stroke, pinch, pixel, zoom, guide, shot, step }) => {
  const net = () => p.evaluate(() => !('flou' in document.getElementById('paper').dataset));
  await step('la gomme efface sous le doigt, avant le lever', async () => {
    await graine(p, 'page', [{ t: 'feutre', c: '#1d43d8', w: 600, p: [100, 500, 1300, 500] }]); await p.tap('[data-id=page]'); await p.tap('[data-tool=gomme]');
    await touch('touchStart', [400, 410]); for (let x = 406; x <= 760; x += 6) await touch('touchMove', [x, 410]); await p.evaluate(() => new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok))));
    for (const x of [420, 600, 755]) assert.equal((await pixel('ink', x, 410))[3], 0, 'pas effacé en ' + x); await touch('touchEnd'); await p.tap('#back');
  });
  const r = n => ((n * 7919) % 1000) / 1000, traits = Array.from({ length: 200 }, (_, i) => { const q = []; let x = r(i) * 1400, y = r(i + 300) * 1000, a = r(i + 600) * 6; for (let k = 0; k < 90; k++) { a += r(i * 90 + k) * .8 - .4; x += Math.cos(a) * 9; y += Math.sin(a) * 9; q.push(Math.round(x), Math.round(y)); } return { t: ['crayon', 'pastel', 'stylo', 'aquarelle'][i % 4], c: ['#1d43d8', '#e2302b', '#1c8a4c'][i % 3], w: 26, p: q }; });
  const encre = async () => { const { data, width, height } = await p.evaluate(async b => { const i = new Image(); i.src = 'data:image/png;base64,' + b; await i.decode(); const c = document.createElement('canvas'); c.width = 236; c.height = 164; const g = c.getContext('2d'); g.drawImage(i, 0, 0, 236, 164); return { data: [...g.getImageData(0, 0, 236, 164).data], width: 236, height: 164 }; }, (await p.screenshot()).toString('base64')); let gauche = 0, droite = 0; for (let y = 30; y < height - 30; y++) for (let x = 0; x < width; x++) { const o = (y * width + x) * 4; if (Math.min(data[o], data[o + 1], data[o + 2]) < 225) x < width / 2 ? gauche++ : droite++; } return [gauche, droite]; };
  await step('déplacer un gros dessin zoomé ne montre jamais de blanc, et il redevient net sans lever les doigts', async () => {
    await graine(p, 'page', traits); await p.tap('[data-id=page]'); await wait(900); await pinch([540, 410], [640, 410], [440, 410], [740, 410]); await wait(2500); assert.ok(await net());
    await touch('touchStart', [300, 400]); await touch('touchStart', [300, 400], [400, 400]); for (let i = 1; i <= 25; i++) { await touch('touchMove', [300 + i * 20, 400], [400 + i * 20, 400]); await wait(16); }
    await p.evaluate(() => { window.raf = requestAnimationFrame; window.attente = []; window.requestAnimationFrame = f => attente.push(f); }); await touch('touchMove', [804, 400], [904, 400]);      // on regarde avant le repeint
    const [g, d] = await encre(), flou = !await net(); await shot('26-deplace'); assert.ok(flou); await p.evaluate(() => { window.requestAnimationFrame = raf; attente.forEach(f => raf(f)); }); await touch('touchMove', [800, 400], [900, 400]); assert.ok(g > d * .4, `à gauche ${g}, à droite ${d}`);
    for (let i = 0; i < 40 && !await net(); i++) await wait(100); assert.ok(await net(), 'toujours flou'); await shot('26-deplace-net'); await touch('touchEnd', [900, 400, 0]); await touch('touchEnd');
  });
  await step('dessiner juste après un zoom part tout de suite, et reste à sa place', async () => {
    await p.tap('#pencils [aria-label=Noir]'); await pinch([440, 410], [740, 410], [500, 410], [680, 410]); await p.evaluate(() => document.addEventListener('pointerdown', () => { window.b = performance.now(); })); await p.evaluate(() => document.getElementById('stage').addEventListener('pointerdown', () => { window.a = performance.now(); }, true));
    await pinch([440, 410], [740, 410], [500, 410], [680, 410]).catch(() => {}); await touch('touchStart', [200, 300]); for (let x = 206; x <= 900; x += 20) await touch('touchMove', [x, 300]);
    const gel = await p.evaluate(() => b - a); assert.ok(gel < 60, 'gel de ' + gel); await wait(60); assert.ok((await pixel('live', 400, 300))[3] > 200); await shot('27-apres-zoom'); await touch('touchEnd');
    assert.deepEqual(await pixel('ink', 400, 300), [30, 30, 36, 255]); for (let i = 0; i < 40 && !await net(); i++) await wait(100); assert.ok(await net()); assert.deepEqual(await pixel('ink', 400, 300), [30, 30, 36, 255]); await shot('27-apres-zoom-net');
  });
  await step('gommer juste après un zoom : l’effet tient quand l’image redevient nette', async () => {
    await pinch([500, 410], [680, 410], [440, 410], [740, 410]); await p.tap('[data-tool=gomme]'); await touch('touchStart', [300, 500]); for (let x = 310; x <= 700; x += 10) await touch('touchMove', [x, 500]); await wait(400); assert.equal((await pixel('ink', 500, 500))[3], 0); await touch('touchEnd');
    for (let i = 0; i < 40 && !await net(); i++) await wait(100); assert.equal((await pixel('ink', 500, 500))[3], 0); await p.tap('#back');
  });
  await step('au lever, chaque pinceau laisse la même image qu’un repeint', async () => {
    await graine(p, 'page', []); await p.tap('[data-id=page]');
    const bad = []; for (const id of ['pastel', 'neon', 'crayon', 'aquarelle', 'aerographe', 'stylo']) {
      await p.evaluate(id => document.querySelector(`[data-brush=${id}]`).click(), id); await stroke(Array.from({ length: 60 }, (_, i) => [300 + i * 9, 400 + 90 * Math.sin(i / 5)]));
      const d = await p.evaluate(() => { const c = document.getElementById('ink'), lis = () => c.getContext('2d').getImageData(0, 0, c.width, c.height).data, a = lis(); document.getElementById('undo').click(); document.getElementById('redo').click(); const b = lis(); let d = 0; for (let i = 3; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) > 2) d++; return d; });
      if (d > 30) bad.push(id + ' ' + d); await p.tap('#undo');
    } assert.deepEqual(bad, []); await p.tap('#back');
  });
  await step('en guidé, le trait en cours passe déjà par-dessus les autres', async () => {
    await p.tap('[data-id=maison]'); await wait(200); await stroke(await guide(0)); const g = await guide(1); await touch('touchStart', g[0]); for (const q of g.slice(1)) await touch('touchMove', q);
    assert.ok(await p.evaluate(() => +getComputedStyle(document.getElementById('live')).zIndex > 0)); await touch('touchEnd'); await p.tap('#modelMenuBtn'); await p.tap('#free'); await touch('touchStart', [300, 300]); assert.equal(await p.evaluate(() => getComputedStyle(document.getElementById('live')).zIndex), 'auto'); await touch('touchEnd');
  });
}];

parcours.relecture = [COUCHE, async ({ p, ctx, touch, stroke, pinch, pixel, auto, zoom, dark, guide, status, shot, step }) => {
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
    await p.tap('#pencils [aria-label=Rouge]'); await stroke([[200, 120], [260, 120], [320, 120]]); await p.tap('#pencils [aria-label=Bleu]'); await stroke([[200, 250], [260, 250], [320, 250]]); await p.tap('#auto');
    await stroke([[260, 120], [300, 150]]); assert.equal(await auto(), '#e2302b'); await stroke([[500, 180], [560, 180]]); assert.equal(await auto(), '#e2302b'); await p.tap('#auto'); assert.equal(await auto(), '#e2302b', 'retoucher Auto');
  });
  await step('la pipette lit la vraie couleur d’un arc-en-ciel', async () => {
    await p.tap('#pencils [aria-label=Rouge]'); await p.evaluate(() => document.querySelector('[data-brush=arcenciel]').click()); await stroke(Array.from({ length: 30 }, (_, i) => [420 + i * 12, 300]));
    for (const x of [480, 600, 740]) { const [r, g, b] = await pixel('ink', x, 300); await p.tap('[data-tool=pipette]'); await touch('touchStart', [x, 300]); await touch('touchEnd'); const c = await p.evaluate(() => getComputedStyle(document.getElementById('draw')).getPropertyValue('--tint')); assert.ok(Math.hypot(...[r, g, b].map((v, i) => v - parseInt(c.slice(1 + 2 * i, 3 + 2 * i), 16))) < 30, `${c} au lieu de ${[r, g, b]}`); }
    await p.evaluate(() => document.querySelector('[data-brush=stylo]').click());
  });
  await step('la base se coupe : elle est rouverte et rien n’est perdu', async () => {
    const n = await pas('page'), cdp = await ctx.newCDPSession(p); await cdp.send('Storage.clearDataForOrigin', { origin: new URL(p.url()).origin, storageTypes: 'indexeddb' }); await wait(200);
    await stroke([[200, 200], [300, 200]]); await wait(400); assert.equal(await pas('page'), n + 1); assert.equal(await p.evaluate(() => document.getElementById('toast').className), ''); await p.tap('#back');
  });
  await step('un dessin entièrement gommé n’est pas un dessin', async () => {
    await p.tap('[data-id=chat]'); for (let i = 0; i < 2; i++) await stroke(await guide(i)); await p.tap('[data-tool=gomme]'); for (let i = 0; i < 2; i++) await stroke(await guide(i, 0)); assert.equal(await status(), 'Trait 1 sur 13');
    await p.tap('#finish'); assert.match(await p.textContent('#toast'), /Fais d’abord/); await p.tap('#back'); assert.equal(await p.textContent('[data-id=chat] small'), '');
    await p.tap('[data-id=page]'); await p.tap('#clear'); await p.tap('#yes'); await stroke([[300, 200], [340, 200]]); await p.tap('[data-tool=gomme]'); await stroke([[280, 200], [320, 200], [365, 200]]); await p.tap('#finish'); assert.match(await p.textContent('#toast'), /Tout est gommé/); await p.tap('#undo'); await p.tap('#back');
  });
  await step('Terminer puis Retour aussitôt reste à l’accueil ; quitter pendant un trait ne bloque rien', async () => {
    await p.tap('[data-id=page]'); await p.evaluate(() => { document.getElementById('finish').click(); document.getElementById('back').click(); }); await wait(500); assert.ok(await p.isVisible('#home')); assert.equal(await p.isVisible('#done'), false);
    await p.tap('[data-id=page]'); const n = await pas('page'); await p.mouse.move(300, 150); await p.mouse.down(); await p.mouse.move(360, 160, { steps: 5 }); await p.evaluate(() => document.getElementById('back').click()); await p.mouse.up();
    await p.tap('[data-id=page]'); await stroke([[300, 220], [380, 220]]); await wait(200); assert.equal(await pas('page'), n + 2); await p.tap('#back');
  });
}];

// La version 1 est installée, puis la 2 est mise en ligne : la première ouverture doit déjà la montrer.
parcours.maj = [iphone, async ({ p, url, server, step }) => {
  await step('la mise à jour se voit dès la première ouverture', async () => {
    const neuf = server.listeners('request')[0], sw = `const V='calque-1';self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.add('./')).then(()=>self.skipWaiting())));self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));self.addEventListener('fetch',e=>e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(r=>r||fetch(e.request))))`;
    await p.goto('about:blank'); server.removeAllListeners('request'); server.on('request', (q, r) => { r.writeHead(200, { 'content-type': q.url.endsWith('.js') ? 'text/javascript' : 'text/html' }); r.end(q.url.endsWith('sw.js') ? sw : '<h1 id=vieux>v1</h1><script>navigator.serviceWorker.register("sw.js")</script>'); });
    const q = await p.context().newPage(); await q.goto(url); await q.evaluate(async () => { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); for (const k of await caches.keys()) await caches.delete(k); }); await q.reload(); await q.waitForFunction(() => navigator.serviceWorker.controller && caches.has('calque-1')); await q.close();
    server.removeAllListeners('request'); server.on('request', neuf); await p.goto(url); await p.waitForSelector('.sheet'); assert.equal(await p.evaluate(() => typeof Hud), 'object');
  });
}];

parcours.formats = [iphone, async ({ p, shot, step }) => {
  await step('petits et grands écrans, mode sombre, debout et couché', async () => {
    for (const [n, w, h] of [['se', 320, 568], ['375', 375, 667], ['ipad', 820, 1180], ['se-couche', 568, 320], ['667', 667, 375]]) {
      await p.setViewportSize({ width: w, height: h }); await p.emulateMedia({ colorScheme: 'dark' }); await p.reload(); await p.waitForSelector('.sheet'); await p.waitForTimeout(200); await shot(`24-${n}`);
      await p.tap('[data-id=fusee]'); await p.waitForTimeout(300);
      assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#draw button')].filter(b => b.offsetParent && !b.closest('#pencils')).filter(b => { const r = b.getBoundingClientRect(); return r.left < -1 || r.right > innerWidth + 1 || r.height < 43.5 && !b.closest('#tray') || r.width < 43.5; }).map(b => b.id + b.getBoundingClientRect().width)), [], 'bouton hors écran ou trop petit ' + n);
      await shot(`25-${n}`); await p.tap('#back');
    }
  });
}];

(async () => {
  const t = Date.now(), b = await chromium.launch(), file = Object.entries(parcours).filter(([n]) => !ONLY.length || ONLY.includes(n)), bad = [];
  if (OUT) fs.mkdirSync(OUT, { recursive: true });
  await Promise.all(Array.from({ length: 4 }, async () => { for (let x; (x = file.shift());) await lance(b, x[0], ...x[1]).catch(e => bad.push(e)); }));
  await b.close(); for (const e of bad) console.error('ÉCHEC', e);
  console.log(bad.length ? `${bad.length} parcours en échec` : 'Aucune erreur de page', `(${Math.round((Date.now() - t) / 1000)} s)`); process.exit(bad.length ? 1 : 0);
})();
