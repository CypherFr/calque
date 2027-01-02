// Les sons, rendus pour de vrai dans un OfflineAudioContext : niveaux, silences, clics.
const test = require('node:test'), assert = require('node:assert'), { join } = require('node:path'), { chromium } = require('playwright');
const { allure, degre, GAMME } = require('../sons.js');

test('allure : 0 à l’arrêt, 1 au plus', () => {
  assert.equal(allure(0, 16), 0); assert.equal(allure(500, 16), 1); assert.equal(allure(5, 0), allure(5, 4)); assert.ok(allure(8, 16) > .2 && allure(8, 16) < .6); assert.equal(allure(NaN, 16), 0);
});
test('les notes montent du début à la fin du modèle, sans jamais redescendre', () => {
  for (const total of [1, 2, 5, 11, 12, 20, 40]) {
    const l = Array.from({ length: total }, (_, i) => degre(i, total));
    for (let i = 1; i < total; i++) assert.ok(l[i] >= l[i - 1], `${total} ${i}`);
    assert.ok(l.every(n => GAMME[n])); if (total >= GAMME.length) assert.equal(l.at(-1), GAMME.length - 1);
  }
  assert.equal(degre(99, 0), GAMME.length - 1);
});

let b, p;
test.before(async () => {
  b = await chromium.launch({ args: ['--autoplay-policy=user-gesture-required'] }); p = await b.newPage(); await p.route('http://calque.test/', r => r.fulfill({ contentType: 'text/html', body: '<body style="height:400px">' }));
  await p.goto('http://calque.test/'); await p.addScriptTag({ path: join(__dirname, '../sons.js') });
  await p.evaluate(() => {
    // Joue scene = [[heure, méthode, ...arguments]] avec le vrai module, et mesure le son obtenu.
    window.rends = async (duree, scene) => {
      const R = 44100, off = new OfflineAudioContext(1, duree * R, R), suite = off.resume.bind(off); let sons;
      Object.defineProperty(off, 'state', { get: () => 'running' });
      const horloge = performance.now; let t0 = 0; performance.now = () => off.currentTime * 1000 + t0;      // l'heure du rendu
      sons = Sons.create({ contexte: () => off }); dispatchEvent(new Event('pointerup'));
      const heures = [...new Set(scene.map(s => Math.round(s[0] * R / 128) * 128 / R))];
      for (const h of heures) off.suspend(h).then(() => { for (const [t, f, ...a] of scene) if (Math.round(t * R / 128) * 128 / R === h) { if (f === 'actif') sons.actif = a[0]; else sons[f](...a); } suite(); });
      const d = (await off.startRendering()).getChannelData(0); performance.now = horloge; sons.actif = false;
      const db = v => +(20 * Math.log10(Math.max(v, 1e-6))).toFixed(1);
      return window.mesure = {
        crete: (a = 0, z = duree) => db(d.subarray(a * R | 0, z * R | 0).reduce((m, v) => Math.max(m, Math.abs(v)), 0)),
        rms: (a = 0, z = duree) => { const s = d.subarray(a * R | 0, z * R | 0); return db(Math.sqrt(s.reduce((m, v) => m + v * v, 0) / s.length)); },
        // Le plus grand saut d'un échantillon au suivant, au début et à la fin de chaque moment sonore : un clic s'y verrait.
        saut: (a, z) => { let m = 0; for (let i = Math.max(1, a * R | 0); i < z * R; i++) m = Math.max(m, Math.abs(d[i] - d[i - 1])); return db(m); },
        d
      };
    };
  });
});
test.after(() => b.close());
const trait = (de, a, v, pinceau) => Array.from({ length: Math.round((a - de) * 60) }, (_, i) => [de + i / 60, 'trace', v, pinceau]);

test('le frottement : doux, plus fort quand on va vite, sans clic, et muet après', async () => {
  for (const pinceau of ['crayon', 'stylo', 'feutre', 'pastel', 'aquarelle', 'aerographe', 'neon', 'gomme']) {
    const r = await p.evaluate(async ([lent, vite, pinceau]) => {
      const m = await rends(3, [...lent, [1, 'silence'], ...vite, [2.4, 'silence']]);
      return { lent: m.rms(.3, 1), vite: m.rms(1.7, 2.4), crete: m.crete(), debut: m.crete(0, .102), attaque: m.saut(.1, .11), fin: m.crete(2.75, 3), entre: m.crete(1.35, 1.49) };
    }, [trait(.1, 1, .15, pinceau), trait(1.5, 2.4, 1, pinceau), pinceau]);
    assert.ok(r.vite > r.lent + 5, `${pinceau} suit la vitesse ${JSON.stringify(r)}`);
    assert.ok(r.vite > -46 && r.vite < -28, `${pinceau} niveau ${JSON.stringify(r)}`); assert.ok(r.crete < -12, `${pinceau} crête ${JSON.stringify(r)}`);
    assert.ok(r.debut < -50 && r.attaque < -40, `${pinceau} départ ${JSON.stringify(r)}`); assert.ok(r.fin < -80 && r.entre < -60, `${pinceau} silence ${JSON.stringify(r)}`);
  }
});
test('le doigt immobile mais posé : le bruit s’éteint de lui-même', async () => {
  const r = await p.evaluate(async t => { const m = await rends(2, t); return [m.rms(.5, .9), m.crete(1.6, 2)]; }, trait(.1, .9, .8, 'crayon'));
  assert.ok(r[0] > -45 && r[1] < -60, r);
});
test('une note par forme : elle monte, s’attaque et s’éteint sans clic', async () => {
  const r = await p.evaluate(async () => {
    const scene = Array.from({ length: 11 }, (_, i) => [.1 + i, 'forme', i, 11]), m = await rends(11.5, scene);
    return scene.map(([t]) => {
      let n = 0; for (let i = (t + .25) * 44100 | 0; i < (t + .45) * 44100; i++) if (m.d[i - 1] < 0 && m.d[i] >= 0) n++;
      return { f: n / .2, crete: m.crete(t, t + .9), avant: m.crete(t - .05, t), attaque: m.saut(t, t + .0115), fin: m.crete(t + .78, t + .9) };
    });
  });
  r.forEach((n, i) => { assert.ok(Math.abs(n.f - GAMME[i]) < 8, `note ${i} : ${n.f}`); assert.ok(n.crete < -15 && n.crete > -24, `crête ${n.crete}`); assert.ok(n.avant < -90 && n.fin < -80 && n.attaque < -38, JSON.stringify(n)); });
});
test('la fin : plus belle avec plus d’étoiles, courte, et jamais saturée même si tout sonne ensemble', async () => {
  const r = await p.evaluate(async t => {
    const out = []; for (const n of [0, 1, 2, 3]) { const m = await rends(4, [[.1, 'fini', n]]); let i = m.d.length; while (Math.abs(m.d[--i]) < .001); out.push({ fin: i / 44100 - .1, crete: m.crete(), reste: m.crete(3.5, 4) }); }
    const m = await rends(3, [...t, ...[0, .08, .16, .24].map(d => [.4 + d, 'forme', 10, 11]), [.7, 'fini', 3], [.75, 'clic'], [.8, 'clic']]); return { out, tout: m.crete() };
  }, trait(.1, .8, 1, 'gomme'));
  for (const o of r.out) assert.ok(o.fin < 2.6 && o.crete < -8 && o.crete > -22 && o.reste < -80, JSON.stringify(r));
  assert.ok(r.out[3].fin > r.out[1].fin && r.tout < -5, JSON.stringify(r));
});
test('clic : à peine un toc ; couper les sons se tait en un instant, sans à-coup', async () => {
  const r = await p.evaluate(async t => {
    const c = await rends(.5, [[.1, 'clic']]), clic = [c.crete(), c.crete(.25, .5)];
    const m = await rends(2, [...t, [.5, 'fini', 3], [.8, 'actif', false], [.9, 'forme'], [.9, 'fini', 3]]); return { clic, apres: m.crete(.95, 2), saut: m.saut(.79, .9), avant: m.saut(.5, .79) };
  }, trait(.1, 1.2, 1, 'stylo'));
  assert.ok(r.clic[0] < -24 && r.clic[0] > -36 && r.clic[1] < -80, JSON.stringify(r)); assert.ok(r.apres < -60 && r.saut <= r.avant + 1, JSON.stringify(r));
});
test('dans la page : rien avant un toucher, puis le son marche ; arrière-plan et option le coupent', async () => {
  const q = await b.newPage(); await q.route('http://calque.test/', r => r.fulfill({ contentType: 'text/html', body: '<body style="height:400px">' })); await q.goto('http://calque.test/'); await q.addScriptTag({ path: join(__dirname, '../sons.js') });
  await q.evaluate(() => { window.ctx = []; window.sons = Sons.create({ contexte: () => { ctx.push(new AudioContext()); return ctx.at(-1); } }); for (const f of ['trace', 'silence', 'forme', 'fini', 'clic']) sons[f](1, 'stylo'); });
  assert.equal(await q.evaluate(() => ctx.length), 0);
  await q.mouse.click(50, 50); await q.waitForFunction(() => ctx[0]?.state === 'running'); await q.evaluate(() => { sons.forme(); sons.trace(1, 'crayon'); });
  await q.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }); await q.waitForFunction(() => ctx[0].state === 'suspended');
  await q.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); }); await q.waitForFunction(() => ctx[0].state === 'running');
  await q.evaluate(() => { sons.actif = false; }); await q.waitForFunction(() => ctx[0].state === 'suspended'); await q.mouse.click(50, 50); assert.equal(await q.evaluate(() => ctx[0].state + sons.actif), 'suspendedfalse');
  await q.evaluate(() => { sons.actif = true; }); await q.waitForFunction(() => ctx[0].state === 'running'); await q.waitForTimeout(1700); await q.mouse.click(50, 50); await q.waitForTimeout(1700); await q.mouse.click(50, 50);
  assert.equal(await q.evaluate(() => ctx.length), 1); await q.close();
});
test('sans Web Audio, le jeu est muet mais rien ne casse', async () => {
  assert.equal(await p.evaluate(() => { const s = Sons.create({ contexte: () => { throw Error('non'); } }); dispatchEvent(new Event('pointerup')); s.trace(1, 'x'); s.silence(); s.forme(); s.fini(3); s.clic(); s.actif = false; s.actif = true; return s.actif; }), true);
});
