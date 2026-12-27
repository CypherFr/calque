// Fabrique les icônes : node tests/icone.js
const { chromium } = require('playwright'); const path = require('path'); const { models } = require('../models.js');
(async () => {
  const b = await chromium.launch(), [l, r] = models[0].strokes;
  for (const s of [180, 192, 512]) {
    const p = await b.newPage({ viewport: { width: s, height: s } });
    await p.setContent(`<body style="margin:0"><svg viewBox="0 0 100 100" style="display:block;width:100vw;height:100vh;background:#ff9ab8" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="6.5"><g transform="translate(17 18) scale(.66)"><path d="${r}" stroke="#fff" stroke-dasharray="1 11.5"/><path d="${l}" stroke="#1d43d8" stroke-width="9.5"/></g></svg>`);
    await p.screenshot({ path: path.join(__dirname, `../icon-${s}.png`) });
  }
  await b.close();
})();
