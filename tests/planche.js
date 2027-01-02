// Planche de contrôle des modèles : node tests/planche.js sortie.png [traits | id…]
// « traits » : les contours seuls, comme en mode guidé ; des identifiants : ces modèles seulement, en grand.
const { chromium } = require('playwright'); const { models } = require('../models.js');
const [out, ...only] = process.argv.slice(2), lines = only[0] === 'traits', some = models.filter(m => only.includes(m.id));
const show = some.length ? some : models, size = some.length ? 500 : 250, cols = Math.min(show.length, (some.length ? 1250 : 1500) / size | 0);
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: cols * size, height: 100 } });
  await p.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(${cols},${size}px)">` + show.map(m =>
    `<svg viewBox="-3 -3 106 106" width=${size} height=${size} stroke-linecap=round stroke-linejoin=round>${
      m.el.map(e => `<path d="${e.d}" fill="${!lines && e.f || 'none'}" stroke="${lines ? '#8b909c' : e.f || e.c}" stroke-width="${lines ? .9 : e.f ? 1.6 : e.w || 2.2}"/>`).join('')}</svg>`).join(''));
  await p.screenshot({ path: out, fullPage: true }); await b.close();
})();
