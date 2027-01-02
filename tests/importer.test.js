// L'import d'une image en formes : d'abord le calcul, sur des images fabriquées ici, puis la fenêtre dans une vraie page.
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), { join } = require('node:path'), { chromium } = require('playwright'), { formes, NIVEAUX } = require('../importer.js');
const lis = f => fs.readFileSync(join(__dirname, '..', f));
let b; test.before(async () => { b = await chromium.launch(); }); test.after(() => b.close());

const pixels = (w, h, f) => { const data = new Uint8ClampedArray(4 * w * h); for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) { const c = f(x, y); data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; data[i + 3] = c[3] ?? 255; } return { width: w, height: h, data }; };
const rond = (x, y, cx, cy, r) => Math.hypot(x - cx, y - cy) < r;
const nb = (img, niveau) => formes(img, { niveau }).el.length;

async function page(opts) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, ...opts }), p = await ctx.newPage(); p.erreurs = []; p.demandes = []; p.on('pageerror', e => p.erreurs.push(e.message)); p.setDefaultTimeout(15000);
  await ctx.route('http://calque.test/**', r => {
    const f = new URL(r.request().url()).pathname.slice(1); p.demandes.push(f); if (f) return r.fulfill({ body: lis(f), contentType: f.endsWith('css') ? 'text/css' : f.endsWith('js') ? 'text/javascript' : 'font/woff2' });
    r.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><meta charset=utf-8><meta name=viewport content="width=device-width,viewport-fit=cover"><link rel=stylesheet href=style.css><link rel=stylesheet href=importer.css><body><script src=importer.js></script>' });
  });
  await p.goto('http://calque.test/');
  await p.evaluate(() => {
    // Un personnage aux gros contours noirs, comme dans un dessin animé.
    window.perso = (w = 1000, h = 750) => {
      const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = w; c.height = h; g.scale(w / 1000, h / 750); g.fillStyle = '#8fd3ff'; g.fillRect(0, 0, 1000, 750); g.strokeStyle = '#000'; g.lineWidth = 7;
      const o = (x, y, a, b, f, t) => { g.beginPath(); g.ellipse(x, y, a, b, 0, 0, 7); g.fillStyle = f; g.fill(); if (t) g.stroke(); };
      g.fillStyle = '#7ccf5a'; g.fillRect(0, 540, 1000, 210); o(850, 110, 60, 60, '#ffe14d', 1); o(500, 600, 200, 170, '#4466dd', 1); o(500, 300, 230, 210, '#ffd2a8', 1);
      for (const x of [410, 590]) { o(x, 290, 52, 58, '#fff', 1); o(x, 295, 24, 30, '#2a7a3a'); o(x, 295, 12, 16, '#101010'); }
      g.beginPath(); g.arc(500, 360, 80, .35, 2.8); g.stroke(); return c;
    };
    window.peint = (r, w = 400) => { const c = document.createElement('canvas'), g = c.getContext('2d'), k = w / r.w; c.width = w; c.height = Math.round(r.h * k); g.fillStyle = '#f0f'; g.fillRect(0, 0, c.width, c.height); g.setTransform(k, 0, 0, k, -(100 - r.w) / 2 * k, -(100 - r.h) / 2 * k); g.lineCap = 'round'; for (const e of r.el) { g.fillStyle = g.strokeStyle = e.f || e.c; g.lineWidth = e.w; if (e.f) g.fill(new Path2D(e.d)); else g.stroke(new Path2D(e.d)); } return c; };
    window.lit = c => c.getContext('2d').getImageData(0, 0, c.width, c.height);
  });
  return p;
}
const fini = async p => { assert.deepEqual(p.erreurs, []); await p.context().close(); };

test('un aplat : le fond, puis ce qui est dessus, aux bonnes couleurs', () => {
  const r = formes(pixels(300, 200, (x, y) => rond(x, y, 150, 100, 60) ? rond(x, y, 150, 100, 25) ? [20, 60, 200] : [230, 40, 40] : [250, 220, 120]), { niveau: 'simple' });
  assert.equal(r.w, 100); assert.ok(Math.abs(r.h - 66.7) < .2, r.h); assert.equal(r.el.length, 3);
  const proche = (f, c) => c.every((v, i) => Math.abs(v - parseInt(f.slice(1 + 2 * i, 3 + 2 * i), 16)) < 8);
  assert.ok(proche(r.el[0].f, [250, 220, 120]) && proche(r.el[1].f, [230, 40, 40]) && proche(r.el[2].f, [20, 60, 200]), JSON.stringify(r.el.map(e => e.f)));
  assert.match(r.el[0].d, /^M0 16\.7L100 16\.7L100 83\.3L0 83\.3Z$/);      // l'image entière, centrée
});
test('une couleur unie, un seul pixel, une image vide', () => {
  assert.equal(nb(pixels(50, 50, () => [255, 255, 255])), 1); assert.equal(nb(pixels(1, 1, () => [255, 0, 0])), 1);
  assert.equal(nb(pixels(40, 40, () => [0, 0, 0, 0])), 0); assert.throws(() => formes({ width: 0, height: 0, data: [] })); assert.throws(() => formes(null));
});
test('transparent autour : pas de fond ; un trou laisse voir du papier blanc', () => {
  const r = formes(pixels(200, 200, (x, y) => rond(x, y, 100, 100, 80) && !rond(x, y, 100, 100, 30) ? [230, 40, 40] : [9, 9, 9, 0]));
  assert.equal(r.el.length, 2); assert.equal(r.el[1].f, '#ffffff'); assert.ok(!/^M0 0/.test(r.el[0].d));
});
test('très petite et très allongée', () => {
  const icone = formes(pixels(16, 16, (x, y) => rond(x + .5, y + .5, 8, 8, 7) ? (y === 6 && (x === 5 || x === 10)) ? [20, 20, 20] : [255, 204, 34] : [60, 90, 200])); assert.equal(icone.el.length, 4);
  const bande = formes(pixels(1600, 200, (x, y) => rond(x % 200, y, 100, 100, 60) ? [[250, 80, 80], [80, 240, 80], [250, 240, 80]][(x / 200 | 0) % 3] : [30, 30, 60])); assert.equal(bande.w, 100); assert.ok(bande.h < 13); assert.equal(bande.el.length, 9);
});
test('une image riche : les trois niveaux ont le nombre de formes promis, et le même résultat à chaque fois', () => {
  let s = 7; const a = () => (s = s * 16807 % 2147483647) / 2147483647, T = Array.from({ length: 170 }, () => [a() * 600, a() * 450, 14 + a() * 26, [a() * 255, a() * 255, a() * 255]]);
  const img = pixels(600, 450, (x, y) => { let c = [120 + x / 12, 160, 230 - y / 8]; for (const t of T) if (rond(x, y, t[0], t[1], t[2])) c = t[3]; return c.map(v => v + (a() - .5) * 14); });
  for (const n of ['simple', 'moyen', 'fin']) { const k = nb(img, n); assert.ok(k >= NIVEAUX[n].min && k <= NIVEAUX[n].tout, n + ' : ' + k); }
  assert.deepEqual(formes(img), formes(img));
});
test('un dessin animé : ressemblant, sans trou, sans labyrinthe de contours, et chaque forme se suit au doigt', async () => {
  const p = await page(), r = await p.evaluate(() => {
    const src = perso(), r = Importer.formes(lit(src), { niveau: 'moyen' }), c = peint(r), ref = document.createElement('canvas'); ref.width = c.width; ref.height = c.height; ref.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    const A = lit(c).data, B = lit(ref).data; let ecart = 0, trous = 0; for (let i = 0; i < A.length; i += 4) { ecart += Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]); if (A[i] > 225 && A[i + 1] < 40 && A[i + 2] > 225) trous++; }
    const g = c.getContext('2d'), en = (x, y) => [...g.getImageData(x * .4, y * .4, 1, 1).data].slice(0, 3), q = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    return { n: r.el.length, ecart: ecart / A.length * 4 / 3, trous, pupille: en(410, 295), iris: en(428, 295), blanc: en(450, 290), bouche: en(500, 440), formes: r.el.map(e => { q.setAttribute('d', e.d); const b = q.getBBox(); return { f: e.f || e.c, w: e.w, m: e.d.match(/M/g).length, z: e.d.at(-1), l: q.getTotalLength(), b: [b.x, b.y, b.x + b.width, b.y + b.height] }; }) };
  });
  assert.ok(r.n >= 10 && r.n <= 22, r.n); assert.ok(r.ecart < 12, 'écart moyen ' + r.ecart); assert.equal(r.trous, 0);
  assert.ok(Math.max(...r.pupille) < 60, 'pupille ' + r.pupille); assert.ok(r.iris[1] > r.iris[0] + 30, 'iris ' + r.iris); assert.ok(Math.min(...r.blanc) > 220, 'blanc ' + r.blanc); assert.ok(Math.max(...r.bouche) < 60, 'bouche ' + r.bouche);
  for (const e of r.formes) { assert.match(e.f, /^#[0-9a-f]{6}$/); assert.equal(e.m, 1); if (e.w) { assert.ok(e.w < 3 && e.l > .8); continue; } assert.equal(e.z, 'Z'); assert.ok(e.l >= 2, e.l); assert.ok(e.b[0] >= -.3 && e.b[1] >= -.3 && e.b[2] <= 100.3 && e.b[3] <= 100.3, e.b); if (parseInt(e.f.slice(1, 3), 16) < 50 && parseInt(e.f.slice(3, 5), 16) < 50) assert.ok(e.l < 60, 'contour noir de ' + e.l); }
  await fini(p);
});

test('les yeux sont repris en gros plan : à chaque niveau, même petits dans l’image, blanc, iris, pupille et reflet sont à leur place', async () => {
  const p = await page(), r = await p.evaluate(() => {
    // Un personnage en pied : chaque œil ne fait que 4 % de la largeur.
    const src = document.createElement('canvas'), g = src.getContext('2d'); src.width = src.height = 1400; g.fillStyle = '#705040'; g.fillRect(0, 0, 1400, 1400); const o = (x, y, a, b, f) => { g.beginPath(); g.ellipse(x, y, a, b, 0, 0, 7); g.fillStyle = f; g.fill(); };
    o(700, 1150, 300, 420, '#5aa86a'); o(700, 480, 210, 230, '#203038'); o(700, 530, 170, 190, '#f3cdb4'); const yeux = [620, 780]; for (const x of yeux) { o(x, 520, 36, 32, '#1c0e16'); o(x, 525, 31, 27, '#f4f0ec'); o(x, 524, 19, 24, '#3c3ca8'); o(x, 527, 8, 11, '#120a2c'); o(x - 8, 512, 6, 6, '#ffffff'); }
    return ['simple', 'moyen', 'fin'].map(niveau => { const r = Importer.formes(lit(src), { niveau }), c = peint(r, 1400).getContext('2d'), en = (x, y) => [...c.getImageData(x, y, 1, 1).data].slice(0, 3); return { niveau, yeux: yeux.map(x => ({ cil: en(x, 490), blanc: en(x - 25, 528), iris: en(x + 13, 530), pupille: en(x, 531), reflet: en(x - 8, 512), peau: en(x, 575) })) }; });
  });
  for (const { niveau, yeux } of r) for (const y of yeux) {
    const dit = niveau + ' ' + JSON.stringify(y); assert.ok(Math.max(...y.cil) < 70, 'cil ' + dit); assert.ok(Math.min(...y.blanc) > 205, 'blanc ' + dit); assert.ok(y.iris[2] > y.iris[0] + 50, 'iris ' + dit); assert.ok(y.peau[0] > 225, 'peau ' + dit);
    if (niveau !== 'simple') { assert.ok(Math.max(...y.pupille) < 90, 'pupille ' + dit); assert.ok(Math.min(...y.reflet) > 205, 'reflet ' + dit); }
  }
  await fini(p);
});

const fichier = (p, type = 'image/png', taille) => p.evaluate(async ([t, d]) => { const o = await new Promise(ok => perso(...d).toBlob(ok, t, .9)); return [...new Uint8Array(await o.arrayBuffer())]; }, [type, taille || []]).then(a => Buffer.from(a));
const ouvre = p => p.evaluate(() => { window.rendu = null; Importer.ouvrir({ fini: m => { rendu = m; }, annule: () => { rendu = 'annule'; } }); });
const pret = p => p.waitForFunction(() => document.querySelector('.imp-apres svg') && !document.querySelector('[data-niveau]:disabled'));

test('la fenêtre : choisir, changer de niveau, nommer, dessiner ; rien ne part sur le réseau et rien ne reste', async () => {
  const p = await page(); await ouvre(p); const png = await fichier(p), avant = p.demandes.length;
  const choix = p.waitForEvent('filechooser'); await p.tap('.imp-vide'); await (await choix).setFiles({ name: 'a.png', mimeType: 'image/png', buffer: png }); await pret(p);
  assert.ok(p.demandes.slice(avant).every(f => f === 'importer.js' || f.endsWith('woff2')), p.demandes.join());      // le Worker, et la police
  await p.tap('[data-niveau=simple]'); assert.equal(await p.getAttribute('[data-niveau=simple]', 'aria-pressed'), 'true'); const n = parseInt(await p.textContent('[data-niveau=simple] small')); assert.equal(await p.locator('.imp-apres path').count(), n);
  await p.fill('.imp-nom input', '  Léo <b> '); await p.tap('.imp-oui'); const m = await p.evaluate(() => rendu);
  assert.match(m.id, /^import-\w{8,}$/); assert.equal(m.name, 'Léo <b>'); assert.equal(m.niveau, 4); assert.equal(m.importe, true); assert.equal(m.el.length, n); assert.deepEqual(m.strokes, m.el.map(e => e.d)); assert.deepEqual(m.ink, m.el.map(e => e.f || e.c)); assert.deepEqual(Object.keys(m).sort(), ['el', 'id', 'importe', 'ink', 'name', 'niveau', 'strokes', 'v']);
  assert.equal(await p.locator('dialog').count(), 0); await fini(p);
});
test('sans Worker, le calcul se fait dans la page', async () => {
  const p = await page(); await p.evaluate(() => { window.Worker = class { constructor() { throw Error('interdit'); } }; }); await ouvre(p); await p.setInputFiles('.imp-fichier', { name: 'a.png', mimeType: 'image/png', buffer: await fichier(p) }); await pret(p);
  await p.tap('.imp-oui'); assert.equal(await p.evaluate(() => rendu.name), 'Mon image'); await fini(p);
});
test('une photo couchée par son étiquette EXIF est redressée, une grande image est réduite', async () => {
  const p = await page(), jpg = await fichier(p, 'image/jpeg', [3000, 2250]), exif = Buffer.from('ffe100224578696600004d4d002a00000008000101120003000000010006000000000000', 'hex');
  await ouvre(p); await p.setInputFiles('.imp-fichier', { name: 'a.jpg', mimeType: 'image/jpeg', buffer: Buffer.concat([jpg.subarray(0, 2), exif, jpg.subarray(2)]) }); await pret(p);
  const [w, h] = await p.evaluate(() => { const c = document.querySelector('.imp-avant canvas'); return [c.width, c.height]; }); assert.deepEqual([w, h], [1200, 1600]); assert.match(await p.getAttribute('.imp-apres svg', 'viewBox'), /^12\.5 0 75 100$/); await fini(p);
});
test('un mauvais fichier est dit clairement, et on peut recommencer ou annuler', async () => {
  const p = await page(); await ouvre(p); const mot = () => p.textContent('.imp-mot');
  await p.setInputFiles('.imp-fichier', { name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('bonjour') }); await p.waitForSelector('.imp-mot.mal'); assert.match(await mot(), /n’est pas une image/);
  await p.setInputFiles('.imp-fichier', { name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('abîmé') }); await p.waitForFunction(() => /pas à lire/.test(document.querySelector('.imp-mot').textContent)); assert.equal(await p.locator('.imp-vide').isVisible(), true);
  await p.evaluate(() => document.querySelector('.imp-fichier').dispatchEvent(new Event('cancel', { bubbles: true }))); assert.equal(await p.evaluate(() => rendu), null);      // fermer le sélecteur ne ferme pas la fenêtre
  await p.setInputFiles('.imp-fichier', { name: 'b.png', mimeType: 'image/png', buffer: await fichier(p) }); await pret(p); await p.keyboard.press('Escape'); assert.equal(await p.evaluate(() => rendu), 'annule'); assert.equal(await p.locator('dialog').count(), 0); await fini(p);
});
test('tout tient à l’écran et se touche, debout et couché, clair et sombre', async () => {
  for (const [width, height, colorScheme] of [[390, 844, 'light'], [390, 664, 'dark'], [844, 390, 'light'], [844, 340, 'dark'], [1180, 820, 'light']]) {
    const p = await page({ viewport: { width, height }, colorScheme }); await ouvre(p); const mesure = () => p.evaluate(() => { const d = document.querySelector('.imp'); return { large: d.scrollWidth - d.clientWidth, haut: d.scrollHeight - d.clientHeight, petits: [...d.querySelectorAll('button,input[type=text]')].filter(e => e.offsetParent && (e.offsetHeight < 44 || e.offsetWidth < 44)).map(e => e.className) }; });
    assert.deepEqual(await mesure(), { large: 0, haut: 0, petits: [] }); await p.setInputFiles('.imp-fichier', { name: 'a.png', mimeType: 'image/png', buffer: await fichier(p) }); await pret(p);
    assert.deepEqual(await mesure(), { large: 0, haut: 0, petits: [] }, `${width}×${height}`); await fini(p);
  }
});
