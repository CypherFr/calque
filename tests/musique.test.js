// La musique, rendue pour de vrai : niveaux, volume, silence, pas de saturation.
const test = require('node:test'), assert = require('node:assert'), { join } = require('node:path'), { chromium } = require('playwright');
const { mesure, NOTES, PAR } = require('../musique.js');

test('chaque mesure tient dans la gamme et dans son temps, et la même mesure rend les mêmes notes', () => {
  let airs = new Set, repos = 0; for (let n = 0; n < 64; n++) {
    const l = mesure(n), m = l.filter(q => q.sorte === 'boite'); assert.deepEqual(mesure(n), l); assert.equal(l.length - m.length, 4); if (!m.length) repos++; airs.add(m.map(q => q.t + ':' + q.f).join());
    for (const q of m) { assert.ok(NOTES.includes(q.f)); assert.ok(q.t >= 0 && q.t < PAR); } for (let i = 1; i < m.length - (n % 8 === 7); i++) assert.ok(Math.abs(NOTES.indexOf(m[i].f) - NOTES.indexOf(m[i - 1].f)) <= 4, 'grand saut');
  } assert.ok(airs.size > 12, 'trop répétitif : ' + airs.size); assert.ok(repos > 0 && repos < 16, repos);
});
test('le son : doux, sans saturer, plus bas avec le volume, et muet une fois coupé', async () => {
  const b = await chromium.launch(), p = await b.newPage(); await p.route('http://calque.test/', r => r.fulfill({ contentType: 'text/html', body: '<body>' })); await p.goto('http://calque.test/'); await p.addScriptTag({ path: join(__dirname, '../musique.js') });
  const r = await p.evaluate(async () => {
    const rends = async (volume, coupe) => {
      const R = 44100, off = new OfflineAudioContext(1, 20 * R, R), suite = off.resume.bind(off); Object.defineProperty(off, 'state', { get: () => 'running' }); off.resume = () => Promise.resolve(); const s = off.suspend.bind(off);
      const m = Musique.create({ volume, contexte: () => off }); dispatchEvent(new Event('pointerup'));
      for (let t = 1; t < 20; t++) s(t).then(() => { if (t === coupe) { off.suspend = () => Promise.resolve(); m.actif = false; } m.avance(); suite(); });
      const d = (await off.startRendering()).getChannelData(0); m.actif = false; const db = v => 20 * Math.log10(Math.max(v, 1e-6));
      return (a, z) => { let c = 0, q = 0; for (let i = a * R; i < z * R; i++) { c = Math.max(c, Math.abs(d[i])); q += d[i] * d[i]; } return { crete: db(c), rms: db(Math.sqrt(q / ((z - a) * R))) }; };
    };
    const f = await rends(1), m = await rends(.5), k = await rends(.5, 10); return { fort: f(4, 20), moyen: m(4, 20), debut: m(0, 1), avant: k(4, 10), apres: k(12, 20) };
  });
  console.log(JSON.stringify(r)); assert.ok(r.fort.crete < -14, 'trop fort'); assert.ok(r.moyen.rms < -34 && r.moyen.rms > -50, 'niveau ' + r.moyen.rms); assert.ok(r.fort.rms - r.moyen.rms > 6 && r.fort.rms - r.moyen.rms < 12); assert.ok(r.avant.rms > -50); assert.ok(r.apres.crete < -70, 'pas muet ' + r.apres.crete); await b.close();
});
