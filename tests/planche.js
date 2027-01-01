// Planche de contrôle des modèles coloriés : node tests/planche.js sortie.png [traits | id…]
// « traits » : les traits seuls sur le blanc, comme en mode guidé ; des identifiants : ces modèles seulement, en grand.
const { chromium } = require('playwright'); const { models } = require('../models.js');
const [out, ...only] = process.argv.slice(2), lines = only[0] === 'traits', some = models.filter(m => only.includes(m.id));
const show = some.length ? some : models, size = some.length ? 500 : 250, cols = Math.min(show.length, 1250 / size | 0);
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: cols * size, height: 100 } });
  await p.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(${cols},${size}px)">` + show.map(m =>
    `<svg viewBox="-3 -3 106 106" width=${size} height=${size} fill=none stroke-width=1.6 stroke-linecap=round stroke-linejoin=round>${
      lines ? '' : m.zones.map(([d, c]) => `<path d="${d}" fill="${c}"/>`).join('')}${
      m.strokes.map((d, i) => `<path d="${d}" stroke="${m.ink[i]}"/>`).join('')}</svg>`).join(''));
  await p.screenshot({ path: out, fullPage: true }); await b.close();
})();
