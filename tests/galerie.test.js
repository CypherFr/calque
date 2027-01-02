// La galerie et les fêtes, dans une vraie page avec les vraies feuilles de style.
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), { join } = require('node:path'), { chromium } = require('playwright');
const lis = f => fs.readFileSync(join(__dirname, '..', f));
let b; test.before(async () => { b = await chromium.launch(); }); test.after(() => b.close());

// Une page avec n dessins ; tout ce que la galerie demande est noté dans vus.
async function page(n, opts) {
  const ctx = await b.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, ...opts }), p = await ctx.newPage(); p.erreurs = []; p.on('pageerror', e => p.erreurs.push(e.message)); p.setDefaultTimeout(5000);
  await p.route('http://calque.test/**', r => {
    const f = new URL(r.request().url()).pathname.slice(1); if (f) return r.fulfill({ body: lis(f), contentType: f.endsWith('css') ? 'text/css' : f.endsWith('js') ? 'text/javascript' : 'font/woff2' });
    r.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><meta charset=utf-8><meta name=viewport content="width=device-width,viewport-fit=cover"><link rel=stylesheet href=style.css><link rel=stylesheet href=recompenses.css><main id=galerie></main><main id=done hidden><div id=titre></div></main><div id=scene style="position:fixed;inset:0;pointer-events:none"></div><script src=fete.js></script><script src=galerie.js></script>' });
  });
  await p.goto('http://calque.test/');
  await p.evaluate(n => {
    window.vus = []; window.peints = []; window.rate = false;
    const cree = i => ({
      id: 'd' + i, nom: i === 1 ? 'Chat <b>&"' : 'Dessin ' + i, etoiles: i % 3 === 2 ? null : i % 4, ratio: i % 3 === 1 ? 1.5 : .7,
      peindre(c) { peints.push(i); const g = c.getContext('2d'); g.fillStyle = '#1d43d8'; g.fillRect(c.width / 4, c.height / 4, c.width / 2, c.height / 2); },
      image: () => new Promise(ok => { const c = document.createElement('canvas'); c.width = 700; c.height = 1000; c.getContext('2d').fillRect(0, 0, 99, 99); c.toBlob(ok); }),
      enregistrer(f) { vus.push(['enregistrer', 'd' + i, f.type, navigator.userActivation.isActive]); if (rate) throw Error('non'); return 'Dessin enregistré'; },
      async supprimer() { vus.push(['supprimer', 'd' + i]); if (rate) throw Error('non'); }
    });
    window.rendre = n => Galerie.rendre(document.getElementById('galerie'), Array.from({ length: n }, (_, i) => cree(i)), id => vus.push(['ouvrir', id]), () => vus.push(['retour'])); rendre(n);
  }, n);
  return p;
}
const fini = async p => { assert.deepEqual(p.erreurs, []); await p.context().close(); };

test('les feuilles : noms, étoiles, proportions, peintes seulement quand elles approchent', async () => {
  const p = await page(40); await p.waitForFunction(() => peints.length > 3); await p.waitForTimeout(400);
  const l = p.locator('.gal-feuille'); assert.equal(await l.count(), 40);
  assert.equal(await l.nth(3).getAttribute('aria-label'), 'Dessin 3, 3 étoiles sur 3'); assert.equal(await l.nth(2).getAttribute('aria-label'), 'Dessin 2, Commencé'); assert.equal(await l.nth(1).locator('b').innerText(), 'Chat <b>&"');
  assert.equal(await l.nth(1).locator('.star.on').count(), 1);
  assert.ok(await p.evaluate(() => peints.length) < 20); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 844);
  const r = await p.evaluate(() => [...document.querySelectorAll('.gal-feuille canvas')].slice(0, 2).map(c => c.clientWidth / c.clientHeight)); assert.ok(Math.abs(r[0] - .7) < .02 && Math.abs(r[1] - 1.5) < .1, r);
  await p.evaluate(() => scrollTo(0, 1e6)); await p.waitForFunction(() => peints.includes(39)); assert.equal(await p.evaluate(() => new Set(peints).size === peints.length), true); await fini(p);
});
test('en grand : enregistrer dans le toucher même, message, échec, puis continuer', async () => {
  const p = await page(3); await p.tap('.gal-feuille >> nth=1'); await p.waitForSelector('.gal-cadre img');
  await p.tap('[data-fait=enregistrer]'); await p.waitForFunction(() => document.querySelector('.gal-mot').textContent === 'Dessin enregistré'); assert.deepEqual(await p.evaluate(() => vus.pop()), ['enregistrer', 'd1', 'image/png', true]);
  await p.evaluate(() => { rate = true; }); await p.tap('[data-fait=enregistrer]'); await p.waitForFunction(() => /pas pu être enregistrée/.test(document.querySelector('.gal-mot').textContent));
  await p.evaluate(() => { vus = []; }); await p.tap('[data-fait=ouvrir]'); assert.deepEqual(await p.evaluate(() => vus), [['ouvrir', 'd1']]); assert.equal(await p.evaluate(() => document.getElementById('galerie').childElementCount), 0); await fini(p);
});
test('supprimer demande toujours confirmation ; Échap et « Garder » ne suppriment rien', async () => {
  const p = await page(2); await p.tap('.gal-feuille'); await p.tap('[data-fait=demander]'); assert.equal(await p.evaluate(() => document.activeElement.dataset.fait), 'garder');
  await p.keyboard.press('Escape'); assert.ok(await p.isVisible('.gal-grand')); assert.ok(await p.isHidden('.gal-sur')); await p.tap('[data-fait=demander]'); await p.tap('[data-fait=garder]'); assert.deepEqual(await p.evaluate(() => vus), []);
  await p.evaluate(() => { rate = true; }); await p.tap('[data-fait=demander]'); await p.tap('[data-fait=supprimer]'); await p.waitForFunction(() => /pas pu être supprimé/.test(document.querySelector('.gal-mot').textContent)); assert.equal(await p.locator('.gal-feuille').count(), 2);
  await p.evaluate(() => { rate = false; }); await p.tap('[data-fait=demander]'); await p.tap('[data-fait=supprimer]'); await p.waitForSelector('.gal-grand', { state: 'hidden' }); assert.equal(await p.locator('.gal-feuille').count(), 1);
  assert.equal(await p.evaluate(() => document.activeElement.textContent.includes('Chat')), true);
  await p.tap('.gal-feuille'); await p.tap('[data-fait=demander]'); await p.tap('[data-fait=supprimer]'); await p.waitForSelector('.gal-rien'); await p.tap('.gal-retour'); assert.deepEqual(await p.evaluate(() => vus.at(-1)), ['retour']); await fini(p);
});
test('fermer vite, rouvrir un autre : jamais l’image du précédent ; et rendre deux fois ne double rien', async () => {
  const p = await page(3); await p.evaluate(() => rendre(3)); await p.tap('.gal-feuille'); await p.tap('.gal-fermer'); await p.tap('.gal-feuille >> nth=2'); await p.waitForSelector('.gal-cadre img'); await p.waitForTimeout(200);
  assert.equal(await p.getAttribute('.gal-cadre img', 'alt'), 'Dessin 2'); assert.equal(await p.locator('.gal-cadre > *').count(), 1); await p.tap('.gal-fermer'); assert.equal(await p.locator('.gal-feuille').count(), 3); await fini(p);
});
for (const [nom, viewport] of [['petit téléphone', { width: 568, height: 320 }], ['téléphone', { width: 667, height: 375 }], ['iPad debout', { width: 820, height: 1180 }], ['iPad', { width: 1180, height: 820 }]]) test(`${nom} : tout tient, les cibles font au moins 44 px`, async () => {
  const p = await page(3, { viewport }); await p.tap('.gal-feuille >> nth=1'); await p.waitForSelector('.gal-cadre img');
  for (const etape of ['choix', 'sur']) {
    const r = await p.evaluate(() => [...document.querySelectorAll('.gal-grand button, .gal-cadre')].filter(e => e.offsetParent || e.className === 'gal-fermer').map(e => { const q = e.getBoundingClientRect(); return [e.className || e.dataset.fait, q.width, q.height, q.left, q.right, q.top, q.bottom]; }));
    for (const [n, w, h, g, d, t, f] of r) assert.ok(w >= 43.9 && h >= 43.9 && g >= 0 && d <= viewport.width && t >= 0 && f <= viewport.height, `${etape} ${n} ${[w, h, g, d, t, f].map(Math.round)}`);
    if (etape === 'choix') await p.tap('[data-fait=demander]');
  }
  await fini(p);
});

test('fête : l’éclat est bref, unique, ne capte pas le doigt ; les confettis se rangent seuls', async () => {
  const p = await page(0);
  const r = await p.evaluate(async () => {
    const s = document.getElementById('scene'); for (let i = 0; i < 5; i++) Fete.forme(s, { x: 200, y: 300, couleur: '#e2302b' });
    const e = s.querySelectorAll('.fete-eclat'), q = e[0].getBoundingClientRect(), out = { n: e.length, capte: getComputedStyle(e[0]).pointerEvents, x: q.x + q.width / 2, y: q.y + q.height / 2 };
    await new Promise(ok => setTimeout(ok, 430)); out.apres = s.childElementCount; return out;
  });
  assert.ok(r.n === 1 && r.capte === 'none' && Math.abs(r.x - 200) < 1 && Math.abs(r.y - 300) < 1 && r.apres === 0, JSON.stringify(r));
  await p.evaluate(() => { const d = document.getElementById('done'); d.hidden = false; document.getElementById('titre').innerHTML = Fete.rangee(2); Fete.fini(d, 2); Fete.fini(d, 2); });
  assert.equal(await p.locator('.fete-confettis').count(), 1); assert.equal(await p.locator('#done .star').count(), 3); assert.equal(await p.locator('.fete-etoile').count(), 3);
  await p.waitForSelector('.fete-confettis', { state: 'detached' });
  await p.evaluate(() => { const d = document.getElementById('done'); Fete.fini(d, 3); d.hidden = true; }); await p.waitForFunction(() => !document.querySelector('.fete-confettis'), null, { timeout: 1000 });
  await p.evaluate(() => { const d = document.getElementById('done'); d.hidden = false; document.getElementById('titre').innerHTML = ''; Fete.fini(d, 1); Fete.fini(d, 3); }); assert.equal(await p.locator('.fete-rangee .star.on').count(), 3); assert.equal(await p.locator('.star').count(), 3); await fini(p);
});
test('fête avec « Réduire les animations » : les étoiles, et rien qui bouge', async () => {
  const p = await page(0, { reducedMotion: 'reduce' });
  await p.evaluate(() => { const d = document.getElementById('done'); d.hidden = false; Fete.forme(document.getElementById('scene'), { x: 9, y: 9, couleur: '#fff' }); Fete.fini(d, 3); });
  assert.equal(await p.locator('.fete-eclat, .fete-confettis').count(), 0); assert.equal(await p.locator('.star.on').count(), 3); assert.equal(await p.evaluate(() => document.getAnimations().length), 0); await fini(p);
});
