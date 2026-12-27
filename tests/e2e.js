// Parcours complet sur gabarit iPhone (Chromium) : node tests/e2e.js [dossier de captures]
const { chromium, devices } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const APP = path.join(__dirname, '..'), OUT = process.argv[2];
const TYPE = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', woff2: 'font/woff2' };
const server = http.createServer((q, r) => {
  const f = path.join(APP, q.url === '/' ? 'index.html' : q.url.split('?')[0]);
  if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': TYPE[f.split('.').pop()] || 'text/plain' }); r.end(fs.readFileSync(f));
});
(async () => {
  await new Promise(ok => server.listen(0, ok));
  const url = `http://localhost:${server.address().port}/`, b = await chromium.launch();
  const { defaultBrowserType, ...iphone } = devices['iPhone 14'];
  const ctx = await b.newContext({ ...iphone, acceptDownloads: true }), p = await ctx.newPage(), errors = [];
  p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text()));
  const cdp = await ctx.newCDPSession(p);
  const touch = (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  const stroke = async (pts, end = 'touchEnd') => { await touch('touchStart', pts[0]); for (const q of pts.slice(1)) await touch('touchMove', q); await touch(end); };
  const shot = n => OUT && p.screenshot({ path: `${OUT}/${n}.png` });
  const status = () => p.textContent('#statusText');
  const dark = id => p.evaluate(id => { const c = document.getElementById(id), a = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < a.length; i += 4) if (a[i] > 40) n++; return n; }, id);
  // Points d'un trait du modèle, à l'écran, avec le petit tremblement d'un doigt.
  const guide = (i, wobble = 1.5) => p.evaluate(([i, w]) => {
    const e = document.querySelectorAll('#model path')[i], m = e.getScreenCTM(), g = document.createElementNS('http://www.w3.org/2000/svg', 'path'); g.setAttribute('d', e.getAttribute('d'));
    const l = g.getTotalLength(); return Array.from({ length: 31 }, (_, k) => { const q = g.getPointAtLength(l * k / 30).matrixTransform(m); return [q.x + w * Math.sin(k), q.y + w * Math.cos(k * 1.3)]; });
  }, [i, wobble]);
  const step = async (name, f) => { await f(); console.log('ok  ' + name); };

  await p.goto(url); await p.waitForSelector('.sheet'); await p.waitForTimeout(2100); await shot('1-accueil');
  await step('21 feuilles, rien ne déborde en largeur', async () => {
    assert.equal(await p.locator('.sheet').count(), 21);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  });
  await step('guidé : un trait hors du modèle ne compte pas', async () => {
    await p.tap('[data-id=chat]'); assert.equal(await status(), 'Trait 1 sur 13');
    await stroke([[60, 510], [120, 520], [200, 510]]); assert.equal(await status(), 'Trait 1 sur 13');
    assert.equal(await p.textContent('#note'), 'Suis la ligne bleue'); assert.equal(await dark('lines'), 0);
  });
  await step('guidé : un trait suivi compte et reçoit une note', async () => {
    await stroke(await guide(0)); assert.equal(await status(), 'Trait 2 sur 13');
    assert.match(await p.textContent('#note'), /^\d+ (Superbe|Très bien)$/); assert.ok(await dark('lines') > 100);
    await p.waitForTimeout(250); await shot('2-note');
  });
  await step('annuler permet de refaire le trait', async () => {
    await p.tap('#undo'); assert.equal(await status(), 'Trait 1 sur 13'); assert.equal(await dark('lines'), 0);
    await p.tap('#redo'); assert.equal(await status(), 'Trait 2 sur 13');
  });
  await step('un trait interrompu par iOS est jugé, l’appli continue', async () => {
    await stroke((await guide(1)), 'touchCancel'); assert.equal(await status(), 'Trait 3 sur 13');
  });
  await step('le deuxième doigt est ignoré', async () => {
    const g = await guide(2); await touch('touchStart', g[0]);
    for (const q of g.slice(1)) await touch('touchMove', q, [300, 510]);
    await touch('touchEnd'); assert.equal(await status(), 'Trait 4 sur 13');
  });
  await step('fermer et rouvrir reprend au même trait', async () => {
    await p.waitForTimeout(200); await p.reload(); await p.waitForSelector('#draw:not([hidden])');
    assert.equal(await status(), 'Trait 4 sur 13'); assert.ok(await dark('lines') > 100);
  });
  await step('tourner le téléphone garde le dessin entier', async () => {
    const n = await dark('lines'); await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(200); await shot('3-paysage');
    assert.ok(await dark('lines') > 50); await p.setViewportSize(iphone.viewport); await p.waitForTimeout(200);
    assert.ok(Math.abs(await dark('lines') - n) < n * .05);
  });
  await step('modèle terminé, puis coloriage sous les contours', async () => {
    for (let i = 3; i < 13; i++) await stroke(await guide(i));
    assert.match(await status(), /^Réussi à \d+ %/);
    const before = await dark('lines');
    await p.tap('[data-tool=feutre]'); await p.tap('[aria-label=Orange]'); await p.tap('[aria-label="Très épais"]');
    await stroke([[150, 400], [200, 370], [250, 400], [170, 440], [240, 445]]);
    assert.equal(await p.evaluate(() => document.getElementById('tray').scrollTop), 0);
    assert.equal(await dark('lines'), before); assert.ok(await dark('ink') > 1000); await shot('4-couleur');
  });
  await step('la gomme n’enlève pas les contours', async () => {
    const l = await dark('lines'), n = await dark('ink'); await p.tap('[data-tool=gomme]'); await stroke([[150, 400], [250, 400]]);
    assert.ok(await dark('ink') < n); assert.equal(await dark('lines'), l); await p.tap('#undo'); assert.equal(await dark('ink'), n);
  });
  await step('fin : image, note et enregistrement', async () => {
    await p.tap('#finish'); await p.waitForSelector('#done:not([hidden])'); await p.waitForTimeout(150); await shot('5-fin');
    assert.equal(await p.evaluate(() => document.getElementById('result').naturalWidth), 1600);
    await p.evaluate(() => { navigator.canShare = () => false; });
    const [dl] = await Promise.all([p.waitForEvent('download'), p.tap('#share')]); assert.equal(dl.suggestedFilename(), 'calque-chat.png');
    await p.evaluate(() => { navigator.canShare = () => true; navigator.share = async o => { window.shared = o.files[0].type; }; });
    await p.tap('#share'); assert.equal(await p.evaluate(() => window.shared), 'image/png');
    await p.tap('#other'); await p.waitForTimeout(150); assert.match(await p.getAttribute('[data-id=chat]', 'aria-label'), /réussi à/); await shot('6-accueil-etoiles');
  });
  await step('libre : modèle estompé puis masqué', async () => {
    await p.tap('[data-id=visage]'); assert.equal(await p.getAttribute('#note', 'class'), ''); await shot('7-visage'); await p.tap('#free'); await p.tap('#ghost'); assert.equal(await p.getAttribute('#model', 'class'), 'faint');
    await p.tap('#ghost'); assert.equal(await p.getAttribute('#model', 'class'), 'off');
  });
  await step('terminer une feuille vide prévient', async () => { await p.tap('#finish'); assert.match(await p.textContent('#toast'), /Fais d’abord/); });
  await step('un simple toucher laisse un point ; tout effacer se confirme et s’annule', async () => {
    await touch('touchStart', [200, 400]); await touch('touchEnd'); const n = await dark('ink'); assert.ok(n > 10);
    await p.tap('#clear'); await p.waitForTimeout(100); await shot('8-effacer'); await p.tap('#no'); assert.equal(await dark('ink'), n);
    await p.tap('#clear'); await p.tap('#yes'); assert.equal(await dark('ink'), 0); await p.tap('#undo'); assert.equal(await dark('ink'), n);
    await p.tap('#back');
  });
  await step('page blanche', async () => {
    await p.tap('[data-id=page]'); assert.equal(await p.isVisible('#strip'), false);
    await p.tap('[data-tool=crayon]'); for (let i = 0; i < 6; i++) { await p.tap(`#tray button:nth-child(${i * 2 + 1})`); await p.tap(`#size button:nth-child(${i % 4 + 1})`); await stroke([[60, 150 + i * 60], [160, 120 + i * 60], [240, 190 + i * 60], [330, 150 + i * 60]]); }
    await shot('9-page'); await p.tap('#back');
  });
  await step('hors ligne', async () => {
    await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForTimeout(300); await ctx.setOffline(true); server.closeAllConnections(); 
    await p.reload(); await p.waitForSelector('.sheet'); assert.equal(await p.locator('.sheet').count(), 21); await ctx.setOffline(false);
  });
  await step('petit iPhone, iPad et mode sombre', async () => {
    for (const [n, w, h] of [['se', 320, 568], ['ipad', 820, 1180]]) {
      await p.setViewportSize({ width: w, height: h }); await p.emulateMedia({ colorScheme: 'dark' }); await p.reload(); await p.waitForSelector('.sheet'); await p.waitForTimeout(300); await shot(`10-${n}`);
      await p.tap('[data-id=fusee]'); await p.waitForTimeout(150);
      assert.ok(await p.evaluate(() => [...document.querySelectorAll('#draw button')].filter(b => b.offsetParent).every(b => { const r = b.getBoundingClientRect(); return r.left >= -1 && r.right <= innerWidth + 1; })), 'bouton hors écran ' + n);
      await shot(`11-${n}`); await p.tap('#back');
    }
  });
  await step('sans stockage, on dessine quand même et on est prévenu', async () => {
    const q = await ctx.newPage(); q.on('pageerror', e => errors.push(e.message));
    await q.addInitScript(() => Object.defineProperty(window, 'indexedDB', { get() { throw new Error('refusé'); } }));
    await q.goto(url); await q.tap('[data-id=page]'); await q.touchscreen.tap(150, 300); await q.waitForTimeout(100);
    assert.match(await q.textContent('#toast'), /refuse de garder/);
  });
  assert.deepEqual(errors, []); console.log('Aucune erreur de page');
  await b.close(); server.close();
})().catch(e => { console.error('ÉCHEC', e); process.exit(1); });
