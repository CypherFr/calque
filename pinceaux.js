// Les pinceaux de la boutique. À charger juste après engine.js : ils s'ajoutent à Engine.BRUSHES, avec leur prix en pièces.
// Deux façons de peindre, toujours pareilles pour un même trait (le direct, le repeint et l'export donnent la même image) :
// - un tissu : le trait découpe un motif répété, attaché à la page ; deux traits voisins se raccordent, sans aucun trou ;
// - un semis : des motifs posés le long du trait, comptés depuis son début, avec un hasard tiré de leur rang.
// Un semis laisse du blanc. Pour colorier une forme (s.u), chacun a donc aussi son tissu, sur un fond de la couleur.
(function (root) {
  const E = root.Engine || require('./engine.js'), { min, max, floor, ceil, round, abs, sin, cos, PI, hypot } = Math, TAU = 2 * PI;
  const borne = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, pente = (a, b, v) => { const t = borne((v - a) / (b - a)); return t * t * (3 - 2 * t); };

  /* ---------- Le hasard, toujours le même ---------- */
  const hasard = g => { let a = g * 2654435761 >>> 0 || 1; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };

  /* ---------- Les teintes d'une couleur ---------- */
  function tsl(c) {
    const n = parseInt(c.slice(1, 7), 16) || 0, [r, v, b] = [n >> 16, n >> 8 & 255, n & 255].map(x => x / 255), M = max(r, v, b), m = min(r, v, b), d = M - m, l = (M + m) / 2;
    return [!d ? 0 : 60 * (M === r ? (v - b) / d : M === v ? 2 + (b - r) / d : 4 + (r - v) / d), !d ? 0 : d / (1 - abs(2 * l - 1)), l];
  }
  function rvb([h, s, l]) { const a = s * min(l, 1 - l); return [0, 8, 4].map(n => { const k = ((n + h / 30) % 12 + 12) % 12; return 255 * (l - a * max(-1, min(k - 3, 9 - k, 1))); }); }
  // T(dl, dh, ds) : la couleur, plus claire ou plus sombre, tournée de dh degrés. T.v(l, dh) : à la clarté l. T.o(dl) : du côté où cela se voit.
  const connues = new Map;
  function teintes(c) { let T = connues.get(c); if (!T) { if (connues.size > 60) connues.clear(); connues.set(c, T = nuancier(c)); } return T; }
  function nuancier(c) {
    const [h, s, l] = tsl(c), gris = s < .1, ecrit = (x, y, z) => `rgb(${rvb([x, borne(y), borne(z)]).map(round).join()})`;
    const T = (dl = 0, dh = 0, ds = 0) => ecrit(h + dh, gris ? s : s + ds, l + dl);
    return Object.assign(T, { h, s, l, v: (z, dh = 0, y = s) => ecrit(h + dh, gris ? s : y, z), o: (d, dh = 0) => T(l > .62 ? -d : d, dh), vive: (dh, z = borne(l, .5, .68)) => ecrit(h + dh, max(s, .78), z) });
  }

  /* ---------- Les motifs ---------- */
  const coeur = (g, x, y, r, a = 0) => { const t = (u, v) => [x + r * (u * cos(a) - v * sin(a)), y + r * (u * sin(a) + v * cos(a))]; g.beginPath(); g.moveTo(...t(0, .92)); g.bezierCurveTo(...t(-.55, .5), ...t(-1.05, .12), ...t(-1, -.36)); g.bezierCurveTo(...t(-.95, -.86), ...t(-.28, -1), ...t(0, -.42)); g.bezierCurveTo(...t(.28, -1), ...t(.95, -.86), ...t(1, -.36)); g.bezierCurveTo(...t(1.05, .12), ...t(.55, .5), ...t(0, .92)); g.closePath(); };
  const etoile = (g, x, y, r, a = 0, n = 5, creux = .5) => { g.beginPath(); for (let i = 0; i <= 2 * n; i++) { const q = i % 2 ? r * creux : r, b = a - PI / 2 + i * PI / n; g[i ? 'lineTo' : 'moveTo'](x + q * cos(b), y + q * sin(b)); } g.closePath(); };
  const rond = (g, x, y, r) => { g.beginPath(); g.arc(x, y, max(.01, r), 0, TAU); };
  // Une étoile aux pointes douces : son contour, arrondi, a sa couleur.
  const douce = (g, x, y, r, a, c) => { etoile(g, x, y, r * .8, a, 5, .52); g.fillStyle = g.strokeStyle = c; g.lineWidth = r * .36; g.lineJoin = 'round'; g.fill(); g.stroke(); };
  // Un éclat à quatre branches.
  const eclat = (g, x, y, r, a = 0) => { g.beginPath(); for (let i = 0; i < 4; i++) { const b = a + i * PI / 2; if (!i) g.moveTo(x + r * cos(b), y + r * sin(b)); g.quadraticCurveTo(x, y, x + r * cos(b + PI / 2), y + r * sin(b + PI / 2)); } g.closePath(); };
  const flamme = (g, x, y, r, h, d) => { g.beginPath(); g.moveTo(x - r * .1, y + r * .55); g.bezierCurveTo(x - r * 1.25, y + r * .35, x - r * .95, y - h * .38, x - r * .2 + d * .4, y - h * .55); g.quadraticCurveTo(x + d * .5, y - h * .75, x + d, y - h); g.bezierCurveTo(x + d + r * .25, y - h * .62, x + r * 1.25, y - h * .25, x + r * .85, y + r * .1); g.quadraticCurveTo(x + r * .55, y + r * .55, x - r * .1, y + r * .55); g.closePath(); };
  const brin = (g, x, y, l, a, w, tord) => { const u = cos(a), v = sin(a), X = x + u * l - v * tord, Y = y + v * l + u * tord, mx = x + u * l * .55, my = y + v * l * .55; g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + u * l * .2 - v * w * 1.5, y + v * l * .2 + u * w * 1.5, mx - v * w * .9, my + u * w * .9, X, Y); g.bezierCurveTo(mx + v * w * .9, my - u * w * .9, x + u * l * .2 + v * w * 1.5, y + v * l * .2 - u * w * 1.5, x, y); g.closePath(); };      // effilé aux deux bouts
  const FETE = [0, 48, 130, 190, 265, 320];
  function papier(g, x, y, r, R, T, seul = 0) {      // seul : la part de papiers de la couleur choisie
    const a = R() * TAU, n = R() * 4 | 0; g.fillStyle = g.strokeStyle = R() < seul ? T.o(.02) : T.vive(FETE[R() * 6 | 0], .6); g.save(); g.translate(x, y); g.rotate(a);
    if (n < 2) g.fillRect(-r, -r * .45, 2 * r, r * .9); else if (n === 2) { rond(g, 0, 0, r * .62); g.fill(); } else { g.lineWidth = r * .42; g.lineCap = 'round'; g.beginPath(); g.moveTo(-r * 1.1, 0); g.bezierCurveTo(-r * .5, -r * 1.1, r * .3, r * 1.1, r * 1.1, -r * .1); g.stroke(); }
    g.restore();
  }
  function bulle(g, x, y, r, T) {
    const c = T.l > .8 ? T.v(.62, 20, .5) : T(0); rond(g, x, y, r); g.globalAlpha *= .2; g.fillStyle = c; g.fill(); g.globalAlpha *= 5;
    g.lineWidth = max(r * .1, .2); g.strokeStyle = c; g.stroke(); g.lineCap = 'round'; g.lineWidth = r * .13; g.strokeStyle = T.v(.75, 50, .9); g.beginPath(); g.arc(x, y, r * .78, .5, 1.5); g.stroke();
    g.strokeStyle = g.fillStyle = '#fff'; g.lineWidth = r * .17; g.beginPath(); g.arc(x, y, r * .66, PI + .25, PI + 1.05); g.stroke(); rond(g, x + r * .34, y - r * .48, r * .08); g.fill();
  }

  /* ---------- Les tissus : un carré de 100 unités qui se répète ---------- */
  const N = 100;
  // Répète f là où le motif, de rayon r, dépasse du carré.
  const plie = (g, x, y, r, f) => { for (const a of [-N, 0, N]) for (const b of [-N, 0, N]) { const X = x + a, Y = y + b; if (X + r > 0 && X - r < N && Y + r > 0 && Y - r < N) { g.save(); f(X, Y); g.restore(); } } };
  // Des places bien réparties : chaque nouvelle est la plus loin des autres parmi quelques-unes tirées au sort.
  function places(n, R) { const l = []; for (let i = 0; i < n; i++) { let bon = null, loin = -1; for (let t = 0; t < 12; t++) { const x = R() * N, y = R() * N, d = l.reduce((m, [a, b]) => { const u = abs(a - x), v = abs(b - y); return min(m, hypot(min(u, N - u), min(v, N - v))); }, 1e9); if (d > loin) { loin = d; bon = [x, y]; } } l.push(bon); } return l; }
  // Beaucoup de places : une par case d'une grille, un peu au hasard.
  function semer(n, R) { const c = round(Math.sqrt(n)), l = []; for (let i = 0; i < c * c; i++) l.push([((i % c) + R()) * N / c, (floor(i / c) + R()) * N / c, R()]); return l.sort((a, b) => a[2] - b[2]); }
  // Un tissu calculé pixel par pixel : f(x, y) rend [r, v, b], x et y de 0 à 1, avec un pixel de marge pour se raccorder.
  function pixels(g, f) { const n = min(g.canvas.width, 224), c = document.createElement('canvas'), h = c.getContext('2d'), e = n / N, I = h.createImageData(n + 2, n + 2), d = I.data; c.width = c.height = n + 2; for (let y = -1, o = 0; y <= n; y++) for (let x = -1; x <= n; x++, o += 4) { const [r, v, b] = f(((x + .5) / n + 1) % 1, ((y + .5) / n + 1) % 1); d[o] = r; d[o + 1] = v; d[o + 2] = b; d[o + 3] = 255; } h.putImageData(I, 0, 0); g.drawImage(c, -1 / e, -1 / e, N + 2 / e, N + 2 / e); c.width = 0; }      // doux : calculé petit, puis agrandi
  // Un bruit doux qui se raccorde : L bosses par côté.
  function bruit(L, R) { const t = Float32Array.from({ length: L * L }, () => R()), s = u => u * u * (3 - 2 * u); return (x, y) => { x *= L; y *= L; const X = floor(x), Y = floor(y), a = s(x - X), b = s(y - Y), at = (i, j) => t[((Y + j) % L + L) % L * L + ((X + i) % L + L) % L]; return (at(0, 0) * (1 - a) + at(1, 0) * a) * (1 - b) + (at(0, 1) * (1 - a) + at(1, 1) * a) * b; }; }
  const fond = (g, c) => { g.fillStyle = c; g.fillRect(-1, -1, N + 2, N + 2); };

  const TISSUS = {
    coeurs(g, T, R) { fond(g, T()); places(9, R).forEach(([x, y], i) => plie(g, x, y, 14, (X, Y) => { coeur(g, X, Y, i % 3 ? 7 : 12, (i % 5 - 2) * .22); g.fillStyle = T.o(i % 2 ? .17 : .27, i % 2 ? 8 : -6); g.fill(); })); },
    etoiles(g, T, R) { fond(g, T()); places(10, R).forEach(([x, y], i) => plie(g, x, y, 14, (X, Y) => douce(g, X, Y, i % 3 ? 6 : 11.5, i * .7, T.o(i % 2 ? .18 : .28, i % 2 ? 10 : -8)))); },
    sucre(g, T) { fond(g, T.l > .85 ? '#ffffff' : T()); for (let i = -4; i < 5; i++) for (const [d, l, c] of [[0, 17, T.l > .7 ? T(-.3) : '#fff'], [26, 4, T.l > .7 ? T(-.16) : T(-.16)]]) { g.fillStyle = c; const x = i * 50 + d; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + l, 0); g.lineTo(x + l + 100, 100); g.lineTo(x + 100, 100); g.closePath(); g.fill(); } },
    confettis(g, T, R) { fond(g, T()); places(26, R).forEach(([x, y]) => { const a = R() * 1e6 | 0, r = 3.4 + R() * 2; plie(g, x, y, 8, (X, Y) => papier(g, X, Y, r, hasard(a), T)); }); },
    herbe(g, T, R) { fond(g, T(-.07)); const l = semer(170, R).sort((a, b) => a[1] - b[1]); for (const [x, y] of l) { const a = -PI / 2 + (R() - .5) * .7, h = 15 + R() * 13, t = (R() - .5) * 10, c = T((R() - .42) * .26, (R() - .5) * 24), w = 1.3 + R(); plie(g, x, y, 32, (X, Y) => { brin(g, X, Y, h, a, w, t); g.fillStyle = c; g.fill(); }); } },
    bulles(g, T, R) { fond(g, T()); const C = Object.assign((...a) => T.o(.2, ...a.slice(1)), { l: .5, v: T.v }); places(13, R).forEach(([x, y], i) => plie(g, x, y, 18, (X, Y) => bulle(g, X, Y, [14, 6, 9, 4][i % 4], C))); },
    pixels(g, T, R) { const n = 10, p = N / n; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { g.fillStyle = T([-.1, -.04, 0, 0, .06, .13][R() * 6 | 0], (R() - .5) * 14); g.fillRect(x * p, y * p, p + .5, p + .5); g.fillStyle = '#ffffff30'; g.fillRect(x * p, y * p, p, p * .14); g.fillStyle = '#00000022'; g.fillRect(x * p, y * p + p * .86, p, p * .14); } },
    fourrure(g, T, R) { fond(g, T(-.1)); for (const [x, y] of semer(520, R)) { const a = .9 + sin(x / N * TAU) * .35 + (R() - .5) * .6, h = 12 + R() * 9, c = T((R() - .5) * .3, (R() - .5) * 10), w = .8 + R() * .5, t = (R() - .5) * 6; plie(g, x, y, 24, (X, Y) => { brin(g, X, Y, h, a, w, t); g.fillStyle = c; g.fill(); }); } },
    ecailles(g, T, R) {
      const n = 5, p = N / n; for (let y = -2; y <= 2 * n + 2; y++) { const Y = (2 * n - y) * p / 2; for (let x = -1; x <= n; x++) {
        const X = (x + ((2 * n - y) & 1) / 2 + .5) * p, r = p * .58, q = hasard(((2 * n - y + 20) % (2 * n)) * 31 + (x + n) % n + 7), dh = (q() - .5) * 46, dl = (q() - .5) * .1, D = g.createRadialGradient(X, Y - r * .5, r * .1, X, Y, r * 1.06);
        D.addColorStop(0, T(-.17 + dl, dh - 10)); D.addColorStop(.62, T(dl, dh)); D.addColorStop(.9, T(.15 + dl, dh + 14)); D.addColorStop(1, T(.3, dh + 20)); rond(g, X, Y, r); g.fillStyle = D; g.fill(); g.lineWidth = .8; g.strokeStyle = T(-.24, dh); g.stroke();
      } } },
    paillettes(g, T, R) {
      fond(g, T(-.1)); const l = semer(700, R); for (const [x, y] of l) { const r = 2 + R() * 2.6, a = R() * TAU, k = R(), c = k > .93 ? '#ffffff' : k > .8 ? T(.3, (R() - .5) * 60) : T((R() - .55) * .34, (R() - .5) * 26); plie(g, x, y, 5, (X, Y) => { etoile(g, X, Y, r, a, 3, .86); g.fillStyle = c; g.fill(); }); }
      places(5, R).forEach(([x, y], i) => plie(g, x, y, 14, (X, Y) => { g.fillStyle = '#fff'; eclat(g, X, Y, 7 + i * 1.3, i * .2); g.fill(); rond(g, X, Y, 1.5); g.fill(); }));
    },
    flammes(g, T, R) { const C = brasier(T); fond(g, C[0]); places(22, R).sort((a, b) => a[1] - b[1]).forEach(([x, y]) => { const r = 11 + R() * 5, h = 34 + R() * 14, d = (R() - .5) * 12; plie(g, x, y, 46, (X, Y) => { flamme(g, X, Y, r, h, d); g.fillStyle = C[1]; g.fill(); flamme(g, X, Y + 1, r * .7, h * .68, d * .6); g.fillStyle = C[2]; g.fill(); flamme(g, X, Y + 2, r * .4, h * .4, d * .3); g.fillStyle = C[3]; g.fill(); }); }); },
    dentelle(g, T) {
      fond(g, T()); g.strokeStyle = T.l > .7 ? T(-.24) : T(.36, 0, -.1); g.fillStyle = g.strokeStyle; g.lineCap = 'round'; const fleur = (x, y) => plie(g, x, y, 27, (X, Y) => {
        g.lineWidth = 1.5; for (let i = 0; i < 8; i++) { const a = i * PI / 4; rond(g, X + 13 * cos(a), Y + 13 * sin(a), 5); g.stroke(); rond(g, X + 21.5 * cos(a + PI / 8), Y + 21.5 * sin(a + PI / 8), 1.3); g.fill(); } rond(g, X, Y, 7); g.stroke(); rond(g, X, Y, 2.4); g.fill(); });
      fleur(25, 25); fleur(75, 75); g.lineWidth = 1; for (const [x, y] of [[75, 25], [25, 75]]) for (const r of [4, 9, 14]) { g.setLineDash(r === 9 ? [.1, 3.14] : []); g.lineWidth = r === 9 ? 1.8 : 1; rond(g, x, y, r); g.stroke(); } g.setLineDash([]);
    },
    metal(g, T, R) {
      const { h, s, l } = T, L = borne(l, .2, .74), raies = Float32Array.from({ length: 257 }, () => R()), n = bruit(4, R), clair = rvb([h + 8, s * .55, min(.97, L + .4)]), sombre = rvb([h - 14, min(1, s * 1.1), L * .42]), moyen = rvb([h, s, L]);
      pixels(g, (x, y) => { const u = (x + y) % 1, o = n(x, y), v = .5 + .33 * sin(TAU * (2 * u + o * .55)) + .19 * sin(TAU * (3 * u + .2)) + (raies[((x - y + 1) % 1 * 256) | 0] - .5) * .09, k = v < .5 ? 2 * v : 2 * v - 1, A = v < .5 ? sombre : moyen, B = v < .5 ? moyen : clair, e = borne(k); return [0, 1, 2].map(i => A[i] + (B[i] - A[i]) * e); });
    },
    galaxie(g, T, R) {
      const n = [3, 6, 12, 24].map(L => bruit(L, R)), m = [3, 7, 14].map(L => bruit(L, R)), { h, s } = T, S = s < .1 ? .12 : max(.55, s), nuit = rvb([h + 24, S, .085]), voile = rvb([h, S, T.l < .2 ? .36 : borne(T.l, .42, .6)]), autre = rvb([h - 62, S, .56]), coeurs = rvb([h + 10, S, .87]);
      pixels(g, (x, y) => { const a = n[0](x, y) * .45 + n[1](x, y) * .3 + n[2](x, y) * .17 + n[3](x, y) * .08, b = m[0](x, y) * .5 + m[1](x, y) * .33 + m[2](x, y) * .17, p = pente(.34, .72, a), q = pente(.5, .78, b) * .8, z = pente(.66, .86, a) * .75; return [0, 1, 2].map(i => { let c = nuit[i] + (voile[i] - nuit[i]) * p; c += (autre[i] - c) * q; return c + (coeurs[i] - c) * z; }); });
      g.fillStyle = '#fff'; for (const [x, y] of semer(120, R)) { const r = .25 + R() ** 4 * 1.1, o = .5 + R() * .5; plie(g, x, y, 3, (X, Y) => { g.globalAlpha = o; rond(g, X, Y, r); g.fill(); }); }
      places(5, R).forEach(([x, y], i) => plie(g, x, y, 9, (X, Y) => { const D = g.createRadialGradient(X, Y, 0, X, Y, 6); D.addColorStop(0, '#ffffffaa'); D.addColorStop(1, '#ffffff00'); g.fillStyle = D; rond(g, X, Y, 6); g.fill(); g.fillStyle = '#fff'; eclat(g, X, Y, 4 + i * .9); g.fill(); }));
    }
  };
  // Le feu : de la couleur choisie, plus sombre au bord, vers le jaune ou le blanc au cœur.
  function brasier(T) { const { h, s, l } = T, L = borne(l, .34, .62), chaud = h < 70 || h > 330, S = s < .1 ? s : max(.8, s), v = (z, dh) => `rgb(${rvb([h + dh, S, z]).map(round).join()})`; return chaud ? [v(L * .72, -12), v(L, 0), v(min(.66, L + .1), h > 330 ? 40 : 18), v(.84, h > 330 ? 60 : 30)] : [v(L * .62, 16), v(L, 0), v(min(.76, L + .2), -16), v(.92, -24)]; }

  // Le tissu d'un pas, prêt à remplir. Son échelle suit la largeur du trait, par paliers, pour que les traits d'une même forme se raccordent.
  const cousus = new Map();
  function tissu(nom, ref) {
    return (s, k) => {
      const f = 2 ** borne(round(Math.log2(s.w / ref)), -7, 3), n = borne(2 ** ceil(Math.log2(N * f * k)), 32, 1024), id = [nom, s.c, f, n].join(); let p = cousus.get(id);
      if (!p) {
        const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = n; g.scale(n / N, n / N); TISSUS[nom](g, teintes(s.c || '#000000'), hasard(nom.length * 77 + nom.charCodeAt(0)));
        p = g.createPattern(c, 'repeat'); p.setTransform(new DOMMatrix([f * N / n, 0, 0, f * N / n, 0, 0])); if (cousus.size > 24) cousus.clear(); cousus.set(id, p);
      }
      return p;
    };
  }

  /* ---------- Les semis ---------- */
  // pose(g, x, y, a, w, T, R, q) tous les pas × w ; a : la direction du trait ; R : le hasard du q-ième motif.
  const semis = (pas, pose) => (g, s, S, i, j) => {
    const P = s.w * pas, T = teintes(s.c || '#000000'), graine = (round(s.p[0]) * 31 + round(s.p[1]) * 17) % 9973; let q = S[i].l ? floor(S[i].l / P) + 1 : 0;
    for (let a = i; a <= j; a++) for (; q * P <= S[a].l; q++) {
      const B = S[a], A = a > i ? S[a - 1] : B, C = a > i ? B : S[min(a + 1, j)], t = B.l > A.l ? (q * P - A.l) / (B.l - A.l) : 0; g.save();
      pose(g, A.x + (B.x - A.x) * t, A.y + (B.y - A.y) * t, C === A ? 0 : Math.atan2(C.y - A.y, C.x - A.x), s.w, T, hasard(graine + q * 7919 + 1), q); g.restore();
    }
  };
  const SEMIS = {
    coeurs: semis(.98, (g, x, y, a, w, T, R, q) => { coeur(g, x, y, w * (.46 + R() * .08), (R() - .5) * .7); g.fillStyle = T([0, .12, -.1][q % 3], (q % 3 - 1) * 9); g.fill(); g.globalAlpha *= .55; g.fillStyle = '#fff'; g.beginPath(); g.ellipse(x - w * .2, y - w * .19, w * .1, w * .065, -.7, 0, TAU); g.fill(); g.globalAlpha /= .55; if (q % 2) { const c = (q % 4 > 1 ? 1 : -1) * w * .78; coeur(g, x - sin(a) * c + cos(a) * w * .49, y + cos(a) * c + sin(a) * w * .49, w * .17, (R() - .5)); g.fillStyle = T.o(.2); g.fill(); } }),
    etoiles: semis(1.02, (g, x, y, a, w, T, R, q) => { douce(g, x, y, w * (.5 + R() * .07), R() * TAU, T([0, .13, -.09][q % 3], (q % 3 - 1) * 10)); for (const c of [1, -1]) if (R() > .35) { const d = c * w * (.66 + R() * .3), e = w * (.3 + R() * .4); g.fillStyle = T.o(.22); eclat(g, x - sin(a) * d + cos(a) * e, y + cos(a) * d + sin(a) * e, w * (.13 + R() * .12), a); g.fill(); } }),
    confettis: semis(.1, (g, x, y, a, w, T, R) => { const d = (R() + R() - 1) * w * 1.05, e = (R() - .5) * w * .5; papier(g, x - sin(a) * d + cos(a) * e, y + cos(a) * d + sin(a) * e, w * (.11 + R() * .08), R, T, .4); }),
    herbe: semis(.075, (g, x, y, a, w, T, R, q) => { const X = x + (R() - .5) * w * .5, Y = y + (R() - .5) * w * .42, h = w * (.55 + R() * .8); brin(g, X, Y, h, -PI / 2 + (R() - .5) * .75, w * (.035 + R() * .03), (R() - .5) * w * .5); g.fillStyle = T((R() - .5) * .28, (R() - .5) * 26); g.fill(); if (q % 29 === 17) { const fx = X, fy = Y - h * .95, r = w * .1; g.fillStyle = T.vive(170, .78); for (let i = 0; i < 5; i++) { rond(g, fx + r * cos(i * TAU / 5), fy + r * sin(i * TAU / 5), r * .72); g.fill(); } g.fillStyle = '#ffc914'; rond(g, fx, fy, r * .6); g.fill(); } }),
    bulles: semis(.36, (g, x, y, a, w, T, R) => { const r = w * (.1 + R() ** 2 * .38), d = (R() - .5) * w * 1.15; bulle(g, x - sin(a) * d, y + cos(a) * d, r, T); }),
    fourrure: semis(.042, (g, x, y, a, w, T, R) => { T.poils ||= Array.from({ length: 24 }, (_, i) => T((i % 8 / 7 - .5) * .32, (floor(i / 8) - 1) * 6)); for (let i = 0; i < 3; i++) { const d = (R() + R() - 1) * .5, c = d * 2, b = a + c * .75 + (R() - .5) * .5; brin(g, x - sin(a) * d * w * .8, y + cos(a) * d * w * .8, w * (.36 + R() * .3), b, w * .028, (R() - .5) * w * .16); g.fillStyle = T.poils[R() * 24 | 0]; g.fill(); } }),
    flammes: semis(.3, (g, x, y, a, w, T, R) => { const C = brasier(T), X = x + (R() - .5) * w * .3, r = w * (.3 + R() * .14), h = w * (.75 + R() * .75), d = (R() - .5) * w * .4; for (const [f, e, c] of [[1, 1, C[0]], [.82, .8, C[1]], [.58, .56, C[2]], [.33, .33, C[3]]]) { flamme(g, X, y + r * (1 - f) * .5, r * f, h * e, d * e); g.fillStyle = c; g.fill(); } }),
    // Une bande de dentelle : des anneaux enchaînés, un feston de chaque côté, et des perles.
    dentelle: semis(.6, (g, x, y, a, w, T, R, q) => { g.translate(x, y); g.rotate(a); g.strokeStyle = g.fillStyle = T(); g.lineWidth = w * .045; for (let i = 0; i < 6; i++) { const b = i * PI / 3; g.beginPath(); g.ellipse(w * .15 * cos(b), w * .15 * sin(b), w * .11, w * .05, b, 0, TAU); g.stroke(); } rond(g, 0, 0, w * .29); g.stroke(); rond(g, w * .3, 0, w * .05); g.fill(); for (const c of [1, -1]) { g.lineWidth = w * .055; g.beginPath(); g.arc(0, c * w * .3, w * .3, c > 0 ? 0 : PI, c > 0 ? PI : TAU); g.stroke(); for (const d of [-.17, 0, .17]) { rond(g, d * w, c * w * (.46 - abs(d) * .55), w * .035); g.fill(); } g.lineWidth = w * .045; rond(g, 0, c * w * .67, w * .05); g.fill(); } })
  };
  // Un sucre d'orge : des bandes rondes qui se suivent, la couleur, le blanc, un filet.
  function sucre(g, s, S, i, j) {
    const T = teintes(s.c || '#000000'), P = s.w * .42, C = T.l > .8 ? [T(), T(-.32)] : [T(), '#ffffff', T(), T(-.14)], rang = l => floor(l / P) % C.length; g.lineWidth = s.w; g.lineCap = g.lineJoin = 'round';
    if (S.length === 1) { g.fillStyle = C[0]; rond(g, S[0].x, S[0].y, s.w / 2); g.fill(); return; }
    for (let a = i; a < j;) { const c = rang(S[a].l); g.strokeStyle = C[c]; g.beginPath(); g.moveTo(S[a].x, S[a].y); do g.lineTo(S[++a].x, S[a].y); while (a < j && rang(S[a].l) === c); g.stroke(); }
  }
  // De gros pixels alignés sur la page : une case est peinte si le trait passe sur son centre ; sa teinte ne dépend que d'elle.
  function carreaux(g, s, S, i, j) {
    const T = teintes(s.c || '#000000'), c = 2 ** round(Math.log2(s.w / 3.4)), R2 = (s.w / 2) ** 2, M = g.getTransform(), k = M.a, vus = new Set, teinte = [-.1, -.04, 0, 0, .06, .13].map(d => T(d)); g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
    for (let a = i; a <= j; a++) { const { x, y } = S[a]; for (let Y = floor((y - s.w / 2) / c); Y * c < y + s.w / 2; Y++) for (let X = floor((x - s.w / 2) / c); X * c < x + s.w / 2; X++) {
      const id = X * 65536 + Y; if (vus.has(id) || ((X + .5) * c - x) ** 2 + ((Y + .5) * c - y) ** 2 > R2) continue; vus.add(id); const x0 = round(X * c * k + M.e), y0 = round(Y * c * k + M.f), w = round((X + 1) * c * k + M.e) - x0, h = round((Y + 1) * c * k + M.f) - y0;
      g.fillStyle = teinte[hasard((X & 1023) * 1031 + (Y & 1023) + 3)() * 6 | 0]; g.fillRect(x0, y0, w, h); const e = max(1, round(h * .14)); if (h > 4) { g.fillStyle = '#ffffff30'; g.fillRect(x0, y0, w, e); g.fillStyle = '#00000022'; g.fillRect(x0, y0 + h - e, w, e); }
    } }
    g.restore();
  }

  /* ---------- Le catalogue, du moins cher au plus cher ---------- */
  // ref : la largeur de trait pour laquelle le tissu a sa taille d'origine.
  const t = (nom, ref) => ({ plein: true, encre: tissu(nom, ref) });
  const CATALOGUE = [
    ['coeurs', 'Cœurs', 14, 130, 44, 'Une guirlande de petits cœurs', 40, { draw: SEMIS.coeurs, r: 2.1, u: t('coeurs', 60) }],
    ['etoiles', 'Étoiles', 14, 130, 44, 'Des étoiles, et des éclats autour', 60, { draw: SEMIS.etoiles, r: 2.5, u: t('etoiles', 60) }],
    ['sucre', 'Sucre d’orge', 8, 120, 34, 'Des rayures à croquer', 90, { draw: sucre, multi: true, pas: .08, u: t('sucre', 60) }],
    ['confettis', 'Confettis', 20, 200, 70, 'Une pluie de papiers de toutes les couleurs', 120, { draw: SEMIS.confettis, r: 3.1, u: t('confettis', 60) }],
    ['herbe', 'Herbe folle', 24, 200, 70, 'Des brins qui poussent, et parfois une fleur', 150, { draw: SEMIS.herbe, r: 3.8, u: t('herbe', 60) }],
    ['bulles', 'Bulles', 20, 200, 76, 'Légères, on voit au travers', 180, { draw: SEMIS.bulles, r: 2.3, u: t('bulles', 60) }],
    ['pixels', 'Pixels', 14, 150, 46, 'Comme dans un vieux jeu vidéo', 220, { draw: carreaux, r: 1.3, pas: .12, u: t('pixels', 30) }],
    ['fourrure', 'Fourrure', 20, 190, 66, 'Poil par poil, toute douce', 260, { draw: SEMIS.fourrure, r: 2.2, u: t('fourrure', 60) }],
    ['ecailles', 'Écailles de sirène', 16, 200, 60, 'Elles changent de reflet', 300, t('ecailles', 60)],
    ['paillettes', 'Paillettes', 10, 180, 44, 'Ça brille de partout', 350, t('paillettes', 60)],
    ['flammes', 'Flammes', 16, 150, 50, 'Un feu qui suit ton doigt', 400, { draw: SEMIS.flammes, r: 3.4, u: t('flammes', 60) }],
    ['dentelle', 'Dentelle', 24, 170, 64, 'Un ruban tout en anneaux et en perles', 450, { draw: SEMIS.dentelle, r: 1.5, u: t('dentelle', 60) }],
    ['metal', 'Métal précieux', 8, 150, 34, 'Ta couleur, fondue en métal. En jaune, c’est de l’or', 520, t('metal', 34)],
    ['galaxie', 'Galaxie', 14, 220, 64, 'Un morceau de ciel plein d’étoiles', 600, t('galaxie', 50)]
  ];
  E.ajoute(CATALOGUE.map(([id, name, min, max, size, hint, prix, rendu]) => ({ id, name, min, max, size, hint, prix, rendu })));

  const api = { CATALOGUE: CATALOGUE.map(c => c[0]), teintes, hasard };
  if (typeof module !== 'undefined') module.exports = api; else root.Pinceaux = api;
})(this);
