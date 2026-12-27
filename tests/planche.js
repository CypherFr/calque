// Planche de contrôle des modèles : node tests/planche.js sortie.png
const { chromium } = require('playwright'); const { models } = require('../models.js');
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1250, height: 1040 } });
  await p.setContent('<body style="margin:0;display:grid;grid-template-columns:repeat(5,250px)">' + models.map(m =>
    `<svg viewBox="-3 -3 106 106" width=250 height=250 fill=none stroke=#222 stroke-width=1.4 stroke-linecap=round stroke-linejoin=round>${m.strokes.map(d => `<path d="${d}"/>`).join('')}</svg>`).join(''));
  await p.screenshot({ path: process.argv[2] }); await b.close();
})();
