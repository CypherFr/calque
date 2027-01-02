// L'accueil : ce qu'il propose, comment il range les cartes, puis la page elle-même dans un vrai navigateur.
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), { join } = require('node:path'), { chromium } = require('playwright');
const A = require('../accueil.js'), lis = f => fs.readFileSync(join(__dirname, '..', f));
const carre = (c, a = 20, b = 80) => ({ f: c, d: `M${a} ${a}H${b}V${b}H${a}Z` });
const IDS = [['coeur', 1], ['soleil', 1], ['poisson', 1], ['chat', 2], ['chien', 2], ['gateau', 2], ['renard', 3], ['inconnu', 3], ['koi', 4], ['casque', 4]];
const MODELES = [...IDS.map(([id, niveau]) => ({ id, name: id[0].toUpperCase() + id.slice(1), niveau, el: [carre('#e8384f'), carre('#ffcb35', 30, 60), carre('#1d43d8', 40, 50), carre('#2f9e54', 62, 72)] })),
  { id: 'import-1', name: 'Mamie <b>&"', niveau: 4, importe: true, el: [carre('#8a5138')] }];

test('la première carte : continuer, sinon conseiller la suite', () => {
  const E = {}, v = d => { const { m, reprendre } = A.vedette(MODELES, id => E[id] || null, d); return [m.id, reprendre]; };
  assert.deepEqual(v(null), ['soleil', false]);
  E.chat = { part: .5, fini: false, date: 1 }; assert.deepEqual(v('chat'), ['chat', true]);
  E.chat = { part: 1, fini: true, etoiles: 3 }; assert.deepEqual(v('chat'), ['chien', false]);
  E.page = { part: 0, commence: true }; assert.deepEqual(v('page'), ['page', true]); assert.deepEqual(v('disparu'), ['soleil', false]);
  for (const m of MODELES) E[m.id] = { part: 1, fini: true, etoiles: 1 }; assert.deepEqual(v('chat'), ['page', false]);
  E.koi = { part: .2, fini: false }; assert.deepEqual(v('chat'), ['koi', true]);
});
test('les cartes larges remplissent exactement les rangées, sans trou au milieu', () => {
  for (const cols of [3, 4]) for (const pris of [0, 2]) for (let n = 1; n < 40; n++) {
    const l = A.larges(n, cols, pris), total = n + pris + l.length, rangees = Math.ceil((n + pris) / cols);
    if (l.length || (n + pris) % cols === 0) assert.equal(total, rangees * cols, `${n}/${cols}/${pris}`);
    let x = pris; for (let i = 0; i < n; i++) { const w = l.includes(i) ? 2 : 1; assert.ok(x + w <= cols, `carte ${i} à cheval, ${n}/${cols}/${pris}`); x = (x + w) % cols; }
  }
});
test('les papiers : lisibles, et jamais noyés avec le modèle', () => {
  for (const m of [...MODELES, ...require('../models.js').models]) { const p = A.papier(m); assert.match(p, /^#[0-9a-f]{6}$/); assert.ok(A.contraste(p, A.encre(p)) >= 4.5, `${m.id} ${p}`); }
  assert.notEqual(A.papier({ id: 'x', niveau: 1, el: [carre('#ffd23f')] }), '#ffd23f');
  assert.ok(A.dans(MODELES[8], 'animaux') && A.dans(MODELES[8], 'n4') && !A.dans(MODELES[7], 'animaux') && A.dans(MODELES[7], 'tous'));
});

let b; test.before(async () => { b = await chromium.launch(); }); test.after(() => b.close());
async function page(opts = {}, E = {}, dernier = null) {
  const ctx = await b.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, ...opts }), p = await ctx.newPage(); p.erreurs = []; p.on('pageerror', e => p.erreurs.push(e.message)); p.setDefaultTimeout(5000);
  await p.route('http://calque.test/**', r => {
    const f = new URL(r.request().url()).pathname.slice(1); if (f) return r.fulfill({ body: lis(f), contentType: f.endsWith('css') ? 'text/css' : f.endsWith('js') ? 'text/javascript' : 'font/woff2' });
    r.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><html lang=fr><meta charset=utf-8><meta name=viewport content="width=device-width,viewport-fit=cover"><link rel=stylesheet href=style.css><link rel=stylesheet href=recompenses.css><link rel=stylesheet href=accueil.css><main id=home><p id=install>Installe</p></main><script src=accueil.js></script>' });
  });
  await p.goto('http://calque.test/');
  await p.evaluate(([modeles, E, dernier]) => {
    window.vus = []; window.peints = []; window.E = E;
    window.rendre = () => Accueil.rendre(document.getElementById('home'), { modeles, etat: id => E[id] || null, peindre(c, id) { peints.push(id); const g = c.getContext('2d'); g.fillStyle = '#1d43d8'; g.fillRect(c.width / 4, c.height / 4, c.width / 2, c.height / 2); },
      dernier, nbDessins: Object.keys(E).length, ouvrir: id => vus.push(id), galerie: () => vus.push('galerie'), importer: () => vus.push('importer') });
    rendre();
  }, [MODELES, E, dernier]);
  return p;
}
const fini = async p => { assert.deepEqual(p.erreurs, []); await p.context().close(); };
const ETATS = { coeur: { part: 1, fini: true, etoiles: 2, date: 1, reussite: 91 }, chat: { part: .5, fini: false, etoiles: 0, date: 2 }, chien: { part: 0, fini: false, date: 3 } };

test('sans dessin : tout y est, une seule fois, et tout se peint', async () => {
  const p = await page(); assert.equal(await p.locator('.sheet').count(), MODELES.length + 1); assert.equal(await p.locator('[data-id=page]').count(), 1);
  assert.equal(await p.locator('[data-fait=galerie]').count(), 0); assert.equal(await p.textContent('[data-id=chat] small'), '');
  assert.equal(await p.getAttribute('.acc-vedette', 'aria-label'), 'Commencer : Soleil, 4 formes'); assert.equal(await p.locator('[data-id=import-1] b').innerText(), 'Mamie <b>&"');
  await p.waitForFunction(() => [...document.querySelectorAll('canvas')].every(c => c.width !== 300 && c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data[3] === 255));
  await p.tap('.acc-vedette'); await p.tap('[data-id=page]'); await p.tap('.acc-colonne [data-fait=importer]'); await p.tap('[data-id=koi]'); await p.tap('.acc-importer');
  assert.deepEqual(await p.evaluate(() => vus), ['soleil', 'page', 'importer', 'koi', 'importer']); assert.equal(await p.locator('.acc-nuit #install').count(), 1); await fini(p);
});
test('avec des dessins : continuer, étoiles, avancement, œuvre de l’enfant', async () => {
  const p = await page({}, ETATS, 'chat'); assert.equal(await p.getAttribute('.acc-vedette', 'aria-label'), 'Continuer : Chat, commencé, 2 sur 4 formes');
  assert.equal(await p.getAttribute('[data-id=coeur]', 'aria-label'), 'Coeur, réussi à 91 %, 2 étoiles sur 3'); assert.equal(await p.locator('[data-id=coeur] .star.on').count(), 2);
  assert.equal(await p.textContent('[data-id=chien] small'), 'Commencé'); assert.match(await p.textContent('[data-id=chat] .acc-info'), /2 sur 4/);
  await p.waitForFunction(() => peints.length === 4); assert.deepEqual(await p.evaluate(() => peints.sort()), ['chat', 'chat', 'chien', 'coeur']);
  await p.tap('[data-fait=galerie]'); assert.deepEqual(await p.evaluate(() => vus), ['galerie']); await fini(p);
});
test('les étiquettes trient, se retiennent, et Modèles ramène à tout', async () => {
  const p = await page({}, ETATS, 'chat'), ids = () => p.evaluate(() => [...document.querySelectorAll('.acc-contenu .sheet')].map(b => b.dataset.id));
  await p.focus('[data-cat=animaux]'); await p.keyboard.press('Enter'); assert.deepEqual(await ids(), ['poisson', 'chat', 'chien', 'renard', 'koi']); assert.equal(await p.evaluate(() => document.activeElement.dataset.cat), 'animaux');
  await p.evaluate(() => rendre()); assert.equal((await ids()).length, 5); assert.equal(await p.getAttribute('[data-cat=animaux]', 'aria-pressed'), 'true');
  await p.click('[data-cat=n4]'); assert.deepEqual(await ids(), ['koi', 'casque', 'import-1']); assert.equal(await p.evaluate(() => getComputedStyle(document.getElementById('home')).backgroundColor), 'rgb(27, 33, 80)');
  await p.tap('[data-fait=modeles]'); assert.equal((await ids()).length, MODELES.length); assert.equal(await p.locator('#install').count(), 1); await fini(p);
});
test('vider rend la mémoire et garde #install ; le mouvement réduit est respecté', async () => {
  const p = await page({ reducedMotion: 'reduce' }); assert.equal(await p.evaluate(() => document.getAnimations().length), 0);
  await p.evaluate(() => { window.c = document.querySelector('[data-id=coeur] canvas'); Accueil.vider(document.getElementById('home')); });
  assert.deepEqual(await p.evaluate(() => [c.width, document.getElementById('home').children.length, document.getElementById('home').firstElementChild.id]), [0, 1, 'install']); await fini(p);
});
for (const [width, height] of [[844, 390], [667, 375], [568, 320], [1180, 820], [820, 1180]]) for (const colorScheme of ['light', 'dark']) test(`${width}×${height} ${colorScheme} : rien ne dépasse, les cibles sont assez grandes`, async () => {
  const p = await page({ viewport: { width, height }, colorScheme }, { ...ETATS, page: { part: 0, commence: true } }, 'chat');
  assert.deepEqual(await p.evaluate(() => {
    const out = []; if (document.documentElement.scrollWidth > innerWidth) out.push('page trop large');
    for (const e of document.querySelectorAll('button')) { const r = e.getBoundingClientRect(); if (r.width < 44 || r.height < 44) out.push(`petit : ${e.textContent.trim()} ${r.width}×${r.height}`); }
    for (const e of document.querySelectorAll('.acc-colonne button, .sheet b, .acc-texte>span')) if (e.scrollWidth > e.clientWidth + 1) out.push(`coupé : ${e.textContent.trim()}`);
    for (const e of document.querySelectorAll('.acc-colonne button, .acc-crayon')) if (e.getBoundingClientRect().bottom > innerHeight) out.push(`sous l’écran : ${e.textContent.trim()}`);
    return out;
  }), []); await fini(p);
});
