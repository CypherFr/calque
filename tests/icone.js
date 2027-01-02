// Fabrique les icônes : node tests/icone.js
const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const b = await chromium.launch(), l = 'M50 27C47 18 40 13 31 13 20 13 10 21 10 34 10 50 22 64 50 84', r = 'M50 27C53 18 60 13 69 13 80 13 90 21 90 34 90 50 78 64 50 84';
  for (const s of [180, 192, 512]) {
    const p = await b.newPage({ viewport: { width: s, height: s } });
    await p.setContent(`<body style="margin:0"><svg viewBox="0 0 100 100" style="display:block;width:100vw;height:100vh;background:#ff9ab8" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="6.5"><g transform="translate(17 18) scale(.66)"><path d="${r}" stroke="#fff" stroke-dasharray="1 11.5"/><path d="${l}" stroke="#1d43d8" stroke-width="9.5"/></g></svg>`);
    await p.screenshot({ path: path.join(__dirname, `../icon-${s}.png`) });
  }
  await b.close();
})();
