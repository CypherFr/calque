// Une image du téléphone devient un modèle à dessiner : des formes pleines qui se superposent, du fond vers l'avant. Rien ne quitte l'appareil.
//   Importer.formes(imageData, { niveau })   fonction pure. niveau : 'simple' (20 à 35 formes), 'moyen' (40 à 80), 'fin' (80 à 180)
//     rend { el: [{ f: '#rrggbb', d: 'M…Z' } ou, pour un trait, { c, d, w }], w, h } : image centrée dans 0..100, large de w et haute de h
//   Importer.ouvrir({ fini(modele), annule() })   la fenêtre pour choisir l'image et le niveau
//     modele : { id: 'import-…', name, niveau: 4, importe: true, el, strokes, ink }
// Le même fichier sert de Worker, pour que la page ne se fige pas pendant le calcul. À charger avec importer.css.
(function (root) {
  const COTE = 420;                                                      // le calcul se fait sur une image de 420 px de grand côté
  // vise et max : les grandes formes ; traits : les lignes ; zones et oeil : combien de gros plans, et combien de formes dans chacun. min et tout : ce que cela donne en tout.
  const NIVEAUX = { simple: { min: 15, tout: 40, vise: 20, max: 24, traits: 3, zones: 2, oeil: 5 }, moyen: { min: 35, tout: 95, vise: 40, max: 46, traits: 6, zones: 4, oeil: 9 }, fin: { min: 70, tout: 200, vise: 82, max: 94, traits: 14, zones: 6, oeil: 16 } };
  const masqueDe = (A, f) => { const M = new Uint8Array(A.length); for (let i = 0; i < M.length; i++) M[i] = f(A[i], i) ? 1 : 0; return M; };
  const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];

  /* ---------- Couleurs ---------- */
  const LIN = Float32Array.from({ length: 256 }, (_, i) => (i /= 255) <= .04045 ? i / 12.92 : ((i + .055) / 1.055) ** 2.4);
  const racine = t => t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116, cube = t => t > .2069 ? t ** 3 : (t - 16 / 116) / 7.787;
  const lin = v => { const i = v | 0; return i >= 255 ? 1 : LIN[i] + (LIN[i + 1] - LIN[i]) * (v - i); };
  function lab(r, v, b) {
    r = lin(r); v = lin(v); b = lin(b);
    const x = racine((.4124 * r + .3576 * v + .1805 * b) / .9505), y = racine(.2126 * r + .7152 * v + .0722 * b), z = racine((.0193 * r + .1192 * v + .9505 * b) / 1.089);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  }
  function hexa([L, a, b]) {
    const y = (L + 16) / 116, X = .9505 * cube(y + a / 500), Y = cube(y), Z = 1.089 * cube(y - b / 200);
    return '#' + [3.2406 * X - 1.5372 * Y - .4986 * Z, -.9689 * X + 1.8758 * Y + .0415 * Z, .0557 * X - .204 * Y + 1.057 * Z]
      .map(c => Math.round(255 * Math.max(0, Math.min(1, c <= .0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - .055))).toString(16).padStart(2, '0')).join('');
  }
  const ecart = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);

  /* ---------- L'image, réduite ---------- */
  // Trois plans Lab, et vide : ce qui est transparent jusqu'au bord. Un trou transparent à l'intérieur devient du papier blanc.
  // z : seulement ce rectangle { x, y, w, h } de l'image, agrandi en fondu.
  function reduit({ data, width, height }, cote = COTE, z = null) {
    const w = z ? z.w : width, h = z ? z.h : height, ox = z ? z.x : 0, oy = z ? z.y : 0, e = cote / Math.max(w, h), W = Math.max(4, Math.round(w * e)), H = Math.max(4, Math.round(h * e)), n = W * H, C = [0, 1, 2].map(() => new Float32Array(n)), vide = new Uint8Array(n);
    const doux = e > 1 && (z || e < 3);                                         // agrandir un peu : en fondu ; beaucoup (une icône) : en gardant les carrés nets
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
      let r = 0, v = 0, b = 0, a = 0, t = 0;
      const pixel = (px, py, k) => { const q = 4 * ((py + oy) * width + px + ox), o = data[q + 3] * k; r += data[q] * o; v += data[q + 1] * o; b += data[q + 2] * o; a += o; t += k; };
      if (doux) {
        const fx = Math.max(0, Math.min(w - 1, (x + .5) * w / W - .5)), fy = Math.max(0, Math.min(h - 1, (y + .5) * h / H - .5)), x0 = fx | 0, y0 = fy | 0, x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), u = fx - x0, s = fy - y0;
        pixel(x0, y0, (1 - u) * (1 - s)); pixel(x1, y0, u * (1 - s)); pixel(x0, y1, (1 - u) * s); pixel(x1, y1, u * s);
      } else {
        const x0 = Math.floor(x * w / W), y0 = Math.floor(y * h / H), x1 = Math.max(x0 + 1, Math.floor((x + 1) * w / W)), y1 = Math.max(y0 + 1, Math.floor((y + 1) * h / H));
        for (let py = y0; py < y1; py++) for (let px = x0; px < x1; px++) pixel(px, py, 1);
      }
      if (a < t * 128) vide[i] = 1;
      const c = vide[i] ? [100, 0, 0] : lab(r / a, v / a, b / a); C[0][i] = c[0]; C[1][i] = c[1]; C[2][i] = c[2];
    }
    const file = []; for (let i = 0; i < n; i++) if (vide[i] && (i < W || i >= n - W || i % W === 0 || i % W === W - 1)) { vide[i] = 2; file.push(i); }
    while (file.length) { const i = file.pop(); for (const j of voisins(i, W, n)) if (vide[j] === 1) { vide[j] = 2; file.push(j); } }
    for (let i = 0; i < n; i++) vide[i] = vide[i] === 2 ? 1 : 0;
    return { W, H, n, C, vide };
  }
  const V = [0, 0, 0, 0];                                                // les voisins d'un pixel ; hors de l'image : lui-même
  function voisins(i, W, n) { const x = i % W; V[0] = x < W - 1 ? i + 1 : i; V[1] = i + W < n ? i + W : i; V[2] = x ? i - 1 : i; V[3] = i >= W ? i - W : i; return V; }

  /* ---------- Les fins contours foncés ---------- */
  // Un trait plus fin que 5 px disparaît quand on prend le plus clair, puis le plus foncé des alentours : la différence le désigne.
  function disque(A, W, H, fort, r = 2, dehors = 100) {
    const B = new Float32Array(A.length), { X, Y, n } = rond(r === 1 ? 2 : 5), O = X.map((x, k) => Y[k] * W + x);
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
      const bord = x < r || y < r || x >= W - r || y >= H - r; let m = fort && bord ? dehors : A[i];
      for (let k = 0; k < n; k++) { if (bord && (x + X[k] < 0 || x + X[k] >= W || y + Y[k] < 0 || y + Y[k] >= H)) continue; const v = A[i + O[k]]; if (fort ? v > m : v < m) m = v; }
      B[i] = m;
    }
    return B;
  }
  // Rend la noirceur de chaque trait, et remplace ces pixels par la couleur d'à côté.
  function sansContours({ W, H, n, C, vide }) {
    const L = C[0], clair = disque(L, W, H, true), F = disque(clair, W, H, false), noir = new Float32Array(n), S = C.map(c => c.slice()), fait = new Uint8Array(n); let file = [];
    for (let i = 0; i < n; i++) noir[i] = vide[i] ? 0 : F[i] - L[i];
    // Sauf un petit amas très noir et un peu épais, comme les cils ou une pupille : il reste une vraie forme.
    const F2 = disque(disque(disque(clair, W, H, true), W, H, false), W, H, false), sombre = masqueDe(L, (v, i) => !vide[i] && F2[i] - v > 20), gros = disque(disque(sombre, W, H, false, 1), W, H, true, 2, 0), coeur = disque(sombre, W, H, false), cadres = M => {
      const { E, k } = morceaux(M, W, n, 0), c = Array.from({ length: k }, () => ({ x0: W, y0: H, x1: 0, y1: 0, n: 0, coeur: 0 }));
      for (let i = 0; i < n; i++) if (E[i] >= 0) { const q = c[E[i]], x = i % W, y = i / W | 0; q.x0 = Math.min(q.x0, x); q.y0 = Math.min(q.y0, y); q.x1 = Math.max(q.x1, x); q.y1 = Math.max(q.y1, y); q.n++; q.coeur += coeur[i]; }
      for (const q of c) q.l = Math.hypot(q.x1 - q.x0, q.y1 - q.y0); return i => E[i] < 0 ? null : c[E[i]];
    };
    const amas = cadres(masqueDe(gros, (v, i) => v && sombre[i])), entier = cadres(sombre), garde = masqueDe(noir, (v, i) => { const q = amas(i); return q && (q.l < COTE * .18 && q.n > 4.2 * q.l && q.coeur > q.n * .1 || q.l < 9 && q.n > .45 * q.l ** 2 && entier(i).l < 13); });
    for (let i = 0; i < n; i++) if (garde[i]) noir[i] = 0;
    // Un trait un peu plus épais par endroits : il part en entier.
    for (let t = 0; t < 2; t++) { const plus = []; for (let i = 0; i < n; i++) if (sombre[i] && !garde[i] && noir[i] < 9) for (const j of voisins(i, W, n)) if (noir[j] > 9) { plus.push(i); break; } for (const i of plus) noir[i] = F2[i] - L[i]; }
    for (let i = 0; i < n; i++) { let t = noir[i] > 6; if (!t && noir[i] > 2) for (const j of voisins(i, W, n)) if (noir[j] > 9) t = true; fait[i] = t ? 0 : 1; }
    for (let i = 0; i < n; i++) if (fait[i] && !vide[i]) file.push(i);
    if (file.length > n * .15) while (file.length) {
      const suite = [];
      for (const i of file) for (const j of voisins(i, W, n)) if (!fait[j]) { fait[j] = 1; for (const c of S) c[j] = c[i]; suite.push(j); }
      file = suite;
    }
    return { S, noir };
  }

  // Lisse sans toucher aux bords : chaque pixel prend la moyenne de ceux qui lui ressemblent.
  function lisse(S, W, H, vide, s2) {
    const [L, a, b] = S, R = S.map(c => new Float32Array(c.length)), [Ro, Ra, Rb] = R, { X, Y, n } = rond(8);
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
      let t = 0, u = 0, v = 0, w = 0; const Li = L[i], ai = a[i], bi = b[i];
      for (let o = 0; o < n; o++) {
        const xx = x + X[o], yy = y + Y[o]; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
        const j = yy * W + xx; if (vide[j]) continue;
        const l = L[j] - Li, p = a[j] - ai, q = b[j] - bi, k = 1 / (1 + (l * l + p * p + q * q) / s2), z = k * k * k; t += z; u += z * L[j]; v += z * a[j]; w += z * b[j];
      }
      if (!t) { t = 1; u = Li; v = ai; w = bi; } Ro[i] = u / t; Ra[i] = v / t; Rb[i] = w / t;
    }
    return R;
  }
  // Les pixels voisins, jusqu'à la distance √r2.
  function rond(r2) { const X = [], Y = []; for (let y = -6; y <= 6; y++) for (let x = -6; x <= 6; x++) if (x * x + y * y <= r2) { X.push(x); Y.push(y); } return { X: Int32Array.from(X), Y: Int32Array.from(Y), n: X.length }; }

  /* ---------- Les couleurs de l'image, une quarantaine ---------- */
  // Une couleur rare mais différente des autres (un œil) compte presque autant qu'un grand fond.
  function palette(S, vide, n) {
    const P = 3.5, cases = new Map(), cle = new Int32Array(n);
    for (let i = 0; i < n; i++) if (!vide[i]) {
      const c = cle[i] = Math.round(S[0][i] / P) * 16384 + (Math.round(S[1][i] / P) + 64) * 128 + Math.round(S[2][i] / P) + 64; let q = cases.get(c); if (!q) cases.set(c, q = { n: 0, c: [0, 0, 0], g: 0, d: 1e9 });
      q.n++; for (let k = 0; k < 3; k++) q.c[k] += S[k][i];
    }
    const Q = [...cases.values()]; for (const q of Q) { q.c = q.c.map(v => v / q.n); q.p = Math.sqrt(q.n); }
    const germes = []; let g = Q.reduce((m, q) => q.n > m.n ? q : m, { n: 0 });
    while (g?.c && germes.length < 40) {
      const k = germes.push(g.c.slice()) - 1; let pire = 0; g = null;
      for (const q of Q) { const d = ecart(q.c, germes[k]); if (d < q.d) { q.d = d; q.g = k; } const s = q.d * q.d * q.p; if (q.d > 4 && q.n > 5 && s > pire) { pire = s; g = q; } }
    }
    for (let tour = 0; tour < 5; tour++) {
      const s = germes.map(() => [0, 0, 0, 0]); for (const q of Q) { const t = s[q.g]; t[3] += q.p; for (let k = 0; k < 3; k++) t[k] += q.c[k] * q.p; }
      s.forEach((t, k) => { if (t[3]) germes[k] = [t[0] / t[3], t[1] / t[3], t[2] / t[3]]; });
      for (const q of Q) { q.d = 1e9; germes.forEach((c, k) => { const d = ecart(q.c, c); if (d < q.d) { q.d = d; q.g = k; } }); }
    }
    const A = new Int16Array(n).fill(-1); for (let i = 0; i < n; i++) if (!vide[i]) A[i] = cases.get(cle[i]).g; return A;
  }
  // Découpe une carte en morceaux d'un seul tenant, numérotés ; -1 reste -1.
  function morceaux(A, W, n, rien = -1) {
    const E = new Int32Array(n).fill(-1), pile = new Int32Array(n); let k = 0;
    for (let s = 0; s < n; s++) if (E[s] < 0 && A[s] !== rien) {
      let h = 0; pile[h++] = s; E[s] = k; const c = A[s];
      while (h) { const i = pile[--h]; for (const j of voisins(i, W, n)) if (E[j] < 0 && A[j] === c) { E[j] = k; pile[h++] = j; } }
      k++;
    }
    return { E, k };
  }

  /* ---------- Fusion : les voisines les moins différentes d'abord ---------- */
  function tas() {
    const T = []; return {
      get n() { return T.length; },
      met(e) { let i = T.push(e) - 1; while (i) { const p = i - 1 >> 1; if (T[p].v <= e.v) break; T[i] = T[p]; i = p; } T[i] = e; },
      prend() { const r = T[0], e = T.pop(), n = T.length; if (n) { let i = 0; for (;;) { let j = 2 * i + 1; if (j >= n) break; if (j + 1 < n && T[j + 1].v < T[j].v) j++; if (T[j].v >= e.v) break; T[i] = T[j]; i = j; } T[i] = e; } return r; }
    };
  }
  // Chaque morceau : n pixels, c couleur moyenne, t tour, s importance moyenne, v voisins → [longueur commune, contraste au bord, noirceur du trait qui les sépare].
  function graphe(E, k, { S, interet, noir, W, H, n }) {
    const G = Array.from({ length: k }, () => ({ n: 0, c: [0, 0, 0], t: 0, s: 0, v: new Map(), g: 0 }));
    const [L, A, B] = S, lie = (u, v, d, t) => { const l = G[u].v.get(v); if (l) { l[0]++; l[1] += d; l[2] += t; } else G[u].v.set(v, [1, d, t]); };
    const bord = (i, j, pas) => {
      const g = G[E[i]]; g.t++; if (E[j] < 0) return; G[E[j]].t++;
      const p = i - pas >= 0 ? i - pas : i, r = j + pas < n ? j + pas : j, d = Math.hypot(L[p] - L[r], A[p] - A[r], B[p] - B[r]), t = Math.min(40, Math.max(noir[i], noir[j])); lie(E[i], E[j], d, t); lie(E[j], E[i], d, t);
    };
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) if (E[i] >= 0) {
      const g = G[E[i]], c = g.c; g.n++; g.s += interet[i]; c[0] += L[i]; c[1] += A[i]; c[2] += B[i];
      if (x === W - 1) g.t++; else if (E[i + 1] !== E[i]) bord(i, i + 1, 1);
      if (y === H - 1) g.t++; else if (E[i + W] !== E[i]) bord(i, i + W, W);
    }
    for (const g of G) { g.s /= g.n; g.c = g.c.map(v => v / g.n); } return G;
  }
  // Ce que l'on perd en fondant deux voisines. Au-delà d'un certain écart, deux couleurs sont juste « différentes ». Un dégradé ou un bord flou compte moins qu'un bord net ; un filet compte moins qu'une tache.
  function perte(a, b, u) {
    const p = a.n < b.n ? a : b, [l, d, t] = a.v.get(b.id), brut = ecart(a.c, b.c), e = 45 * (1 - Math.exp(-brut / 45)) * (1 + t / l / 25), net = brut ? Math.min(1, d / l / brut) : 1, aire = a.n * b.n / (a.n + b.n) * u * u;
    const epais = Math.min(1, 2 * p.n / p.t * u / 1.5), dedans = Math.min(1, l / p.t);
    return (e * (.3 + .7 * net)) ** 2 * aire ** .62 * epais * epais * p.s * (1.15 - .3 * dedans);
  }
  function fusions(G, u) {
    const T = tas(), ordre = [], couts = []; G.forEach((g, i) => { g.id = i; g.vif = true; });
    const pousse = (a, b) => T.met({ v: perte(a, b, u), a: a.id, b: b.id, ga: a.g, gb: b.g });
    for (const g of G) for (const j of g.v.keys()) if (j > g.id) pousse(g, G[j]);
    while (T.n) {
      const e = T.prend(); let a = G[e.a], b = G[e.b]; if (!a.vif || !b.vif || a.g !== e.ga || b.g !== e.gb) continue;
      if (a.n < b.n) [a, b] = [b, a];
      const t = a.n + b.n, commun = a.v.get(b.id)[0]; a.c = a.c.map((c, k) => (c * a.n + b.c[k] * b.n) / t); a.s = (a.s * a.n + b.s * b.n) / t; a.n = t; a.t += b.t - 2 * commun; a.g++; b.vif = false; ordre.push([a.id, b.id]); couts.push(e.v);
      a.v.delete(b.id); b.v.delete(a.id);
      for (const [j, [l, d, t]] of b.v) { const o = G[j], x = a.v.get(j); o.v.delete(b.id); const m = x ? [x[0] + l, x[1] + d, x[2] + t] : [l, d, t]; a.v.set(j, m); o.v.set(a.id, m); }
      for (const j of a.v.keys()) pousse(a, G[j]);
    }
    return [ordre, couts];
  }

  const peau = (L, a, b) => { const c = Math.hypot(a, b), t = Math.atan2(b, a); return L > 42 && c > 11 && c < 46 && t > .45 && t < 1.45; };
  // Où regarder : près de la peau (un visage) et vers le milieu, les détails comptent plus.
  function regard(S, W, H, n) {
    let P = new Float32Array(n); for (let i = 0; i < n; i++) P[i] = peau(S[0][i], S[1][i], S[2][i]) ? 1 : 0;
    const flou = (A, pas, long, autre, saut, r) => { const B = new Float32Array(n); for (let l = 0; l < autre; l++) { let s = 0; const o = l * saut; for (let k = -r; k < long; k++) { if (k + r < long) s += A[o + (k + r) * pas]; if (k - r - 1 >= 0) s -= A[o + (k - r - 1) * pas]; if (k >= 0) B[o + k * pas] = s / (2 * r + 1); } } return B; };
    for (let t = 0; t < 2; t++) P = flou(flou(P, 1, W, H, W, 13), W, H, W, 1, 13);
    for (let i = 0; i < n; i++) { const x = (i % W + .5) / W - .5, y = ((i / W | 0) + .5) / H - .5; P[i] = (1 + 5 * Math.min(1, P[i] * 1.6)) * (1.15 - .9 * (x * x + y * y)); } return P;
  }

  // Tout ce qui ne dépend pas du niveau.
  function prepare(img) {
    if (!img?.width || !img.height || !img.data) throw Error('image vide');
    // Ce qui est repris en gros plan s'efface de l'image : les grandes formes passent dessous, sans rien en deviner.
    let I = reduit(img), net = img; const zones = []; for (const z of reperes(I, img)) { const g = gros(net, z); if (!g) continue; if (net === img) net = { width: img.width, height: img.height, data: img.data.slice() }; bouche(net, g); zones.push(g); }
    const visage = traitsDuVisage(reduit(net), net, zones);
    if (zones.length) I = reduit(net); return Object.assign(analyse(I), { zones, visage, grand: Math.max(img.width, img.height) });
  }
  function analyse(I, pres = false) {
    const { W, H, n, vide } = I, u = 100 / Math.max(W, H), { S: net, noir } = sansContours(I), brut = pres ? I.C : net, S = lisse(lisse(brut, W, H, vide, 90), W, H, vide, 60), interet = pres ? milieu(W, H) : regard(S, W, H, n), { E, k } = morceaux(pres ? majorite(palette(S, vide, n), W, n) : palette(S, vide, n), W, n);
    const J = { ...I, u, noir, S, interet, E, k, pres }; [J.ordre, J.couts] = fusions(graphe(E, k, J), u); return J;
  }
  const milieu = (W, H) => Float32Array.from({ length: W * H }, (_, i) => { const x = (i % W + .5) / W - .5, y = ((i / W | 0) + .5) / H - .5; return 5 * (1.15 - 1.6 * (x * x + y * y)); });

  // En gros plan, les bords agrandis font des centaines de miettes : chacune prend la couleur la plus fréquente autour d'elle.
  function majorite(A, W, n) {
    for (let tour = 0; tour < 3; tour++) { const B = A.slice(); for (let i = W + 1; i < n - W - 1; i++) { const a = A[i]; if (a < 0) continue; let m = a, nm = 0; for (let dy = -W; dy <= W; dy += W) for (let dx = -1; dx < 2; dx++) { const c = A[i + dy + dx]; if (c < 0) continue; let q = c === a ? .5 : 0; for (let ey = -W; ey <= W; ey += W) for (let ex = -1; ex < 2; ex++) if (A[i + ey + ex] === c) q++; if (q > nm) { nm = q; m = c; } } B[i] = m; } A = B; }
    return A;
  }

  /* ---------- Les gros plans : les yeux, et tout ce qui est petit et chargé ---------- */
  // Un œil, une bouche : une petite tache chargée, au milieu d'une couleur unie. On compare un disque à l'anneau qui l'entoure, à toutes les tailles.
  // Rend des carrés de l'image d'origine, du plus utile au moins utile.
  function reperes({ W, H, n, C, vide, k: morceauxVus }, img) {
    const [L, A, B] = C, K = Math.max(img.width, img.height) / COTE, bons = [], med = v => { v.sort((a, b) => a - b); return v[v.length >> 1]; }, cercle = m => Array.from({ length: m }, (_, i) => [Math.cos(i / m * 2 * Math.PI), Math.sin(i / m * 2 * Math.PI)]), anneau = cercle(20), tours = [.25, .5, .75, .95].map((q, i) => cercle(6 + 5 * i).map(([x, y]) => [x * q, y * q])).flat();
    for (const R of [9, 13, 18, 25, 34]) for (let cy = R >> 1; cy < H - R / 2; cy += Math.max(3, R / 3.5 | 0)) for (let cx = R >> 1; cx < W - R / 2; cx += Math.max(3, R / 3.5 | 0)) {
      const l = [], a = [], b = []; let dehors = 0, pres = 0;
      // D'abord un coup d'œil : huit points de l'anneau, sans grand écart de clarté ? La plupart des endroits s'arrêtent là.
      const vite = []; for (let q = 0; q < 20; q += 2.5) { const [x, y] = anneau[q | 0], X = Math.round(cx + x * R * 1.2), Y = Math.round(cy + y * R * 1.2); if (X >= 0 && Y >= 0 && X < W && Y < H) vite.push(L[Y * W + X]); } if (vite.length < 5) continue; vite.sort((a, b) => a - b); const mi = vite[vite.length >> 1]; for (const v of vite) if (Math.abs(v - mi) < 15) pres++; if (pres < 4) continue;
      for (const q of [1.12, 1.3]) for (const [x, y] of anneau) { const X = Math.round(cx + x * R * q), Y = Math.round(cy + y * R * q); if (X < 0 || Y < 0 || X >= W || Y >= H || vide[Y * W + X]) { dehors++; continue; } const i = Y * W + X; l.push(L[i]); a.push(A[i]); b.push(B[i]); }
      if (dehors > 8) continue; const c = [med(l.slice()), med(a.slice()), med(b.slice())]; let uni = 0; for (let i = 0; i < l.length; i++) if (Math.hypot(l[i] - c[0], a[i] - c[1], b[i] - c[2]) < 13) uni++; uni /= 40; if (uni < .6) continue;
      let s = 0, sombre = 0, claire = 0, vive = 0, m = 0; for (const [x, y] of tours) { const X = Math.round(cx + x * R), Y = Math.round(cy + y * R), i = Y * W + X; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; m++; const dl = L[i] - c[0], dc = Math.hypot(A[i] - c[1], B[i] - c[2]), d = Math.hypot(dl, dc); if (d < 12) continue; s += Math.min(45, d); if (dl < -22) sombre++; else if (dl > 7) claire++; else if (dc > 16) vive++; }
      const t = [sombre, claire, vive].map(v => Math.min(1, v / m * 7)).sort((a, b) => b - a), charge = t[0] * .35 + t[1] + t[2] * .5; if (s / m < 5) continue;
      bons.push({ cx, cy, R, peau: peau(...c) ? c : null, m: s / m * charge * uni * uni * (peau(...c) ? 3 : 1) * Math.sqrt(R / 16) });
    }
    bons.sort((a, b) => b.m - a.m); const pris = [];
    for (const z of bons) { if (pris.length >= ZONES || z.m < SEUIL || z.m < pris[0]?.m * .4) break; if (pris.every(p => Math.hypot(p.cx - z.cx, p.cy - z.cy) > .85 * (p.R + z.R))) pris.push(z); }
    return pris.map(({ cx, cy, R, m, peau }) => { const r = R * 1.35 + 2, x = Math.max(0, Math.floor((cx - r) * K)), y = Math.max(0, Math.floor((cy - r) * K)); return { m, cx, cy, R, peau, x, y, w: Math.min(img.width, Math.ceil((cx + r) * K)) - x, h: Math.min(img.height, Math.ceil((cy + r) * K)) - y }; });
  }
  const ZONES = 6, SEUIL = 15;
  function gros(img, z) {
    const J = analyse(reduit(img, Math.max(150, Math.min(240, Math.max(z.w, z.h) * 2.5)), z), true); J.z = z; J.cadre = z;
    J.utiles = J.couts.filter(v => v > PERTE).length + 1; const p = viser(J, 16, 5); if (!p.total) return null; J.fin = p; return J;
  }
  const PERTE = 60;
  // Le nez, la bouche, les taches de rousseur : trop fins pour faire une forme. Une fois les yeux mis de côté, on regarde de plus près la peau qui les entoure.
  function traitsDuVisage({ W, H, n, C }, img, zones) {
    const K = Math.max(img.width, img.height) / COTE, vu = new Uint8Array(n), out = [];
    for (const { z } of zones.slice(0, 4)) {
      if (!z.peau) continue; const q = []; let x0 = W, y0 = H, x1 = 0, y1 = 0, nb = 0, s = -1;
      for (let a = 0; a < 24 && s < 0; a++) { const x = Math.round(z.cx + z.R * 1.2 * Math.cos(a * Math.PI / 12)), y = Math.round(z.cy + z.R * 1.2 * Math.sin(a * Math.PI / 12)), i = y * W + x; if (x >= 0 && y >= 0 && x < W && y < H && ecart([C[0][i], C[1][i], C[2][i]], z.peau) < 9) s = i; }
      if (s < 0 || vu[s]) continue; vu[s] = 1; q.push(s);
      while (q.length) { const i = q.pop(), x = i % W, y = i / W | 0; nb++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); for (const j of voisins(i, W, n)) if (!vu[j] && ecart([C[0][j], C[1][j], C[2][j]], z.peau) < 15) { vu[j] = 1; q.push(j); } }
      const c = Math.max(x1 - x0, y1 - y0) + 9; if (nb < 400 || c > COTE * .7) continue;
      const x = Math.max(0, Math.floor((x0 - 4) * K)), y = Math.max(0, Math.floor((y0 - 4) * K)), w = Math.min(img.width, Math.ceil((x1 + 5) * K)) - x, h = Math.min(img.height, Math.ceil((y1 + 5) * K)) - y, J = analyse(reduit(img, Math.min(COTE, Math.max(w, h) * 2), { x, y, w, h }), true), { A, G } = carte(J, Math.min(J.k, 14));
      J.z = { x, y, w, h }; J.cadre = J.z; J.petits = details(J, A, G, 12, g => ecart(g.c, z.peau) < 16); if (J.petits.length) out.push(J);
    }
    return out;
  }
  // Peint ce que couvrent les formes du gros plan avec la couleur d'à côté, dans l'image d'origine.
  function bouche({ data, width }, J) {
    const { W, H, n, z } = J, M = J.fin.pris, D = distance(M, W, H), de = new Int32Array(n).fill(-1); let file = [];
    for (let i = 0; i < n; i++) if (D[i] > 26) { de[i] = i; file.push(i); } if (!file.length) return;
    while (file.length) { const suite = []; for (const i of file) for (const j of voisins(i, W, n)) if (de[j] < 0) { de[j] = de[i]; suite.push(j); } file = suite; }
    const src = data.slice ? i => { const x = z.x + Math.min(z.w - 1, (i % W + .5) * z.w / W | 0), y = z.y + Math.min(z.h - 1, ((i / W | 0) + .5) * z.h / H | 0); return 4 * (y * width + x); } : null, copie = new Uint8ClampedArray(4 * n); for (let i = 0; i < n; i++) { const q = src(i); for (let c = 0; c < 4; c++) copie[4 * i + c] = data[q + c]; }
    for (let y = 0; y < z.h; y++) for (let x = 0; x < z.w; x++) { const i = Math.min(H - 1, (y + .5) * H / z.h | 0) * W + Math.min(W - 1, (x + .5) * W / z.w | 0); if (de[i] === i) continue; const q = 4 * ((z.y + y) * width + z.x + x); for (let c = 0; c < 4; c++) data[q + c] = copie[4 * de[i] + c]; }
  }

  /* ---------- Une carte propre de K zones ---------- */
  function carte(I, K) {
    const { W, H, n, E, k, ordre, u, S, interet } = I, pere = Int32Array.from({ length: k }, (_, i) => i), chef = i => { while (pere[i] !== i) i = pere[i] = pere[pere[i]]; return i; };
    for (let i = 0; i < k - K && i < ordre.length; i++) pere[ordre[i][1]] = ordre[i][0];
    let A = new Int32Array(n); for (let i = 0; i < n; i++) A[i] = E[i] < 0 ? -1 : chef(E[i]);
    // Les bords s'adoucissent : chaque pixel suit la majorité autour de lui ; et de plus loin là où la couleur change lentement (un dégradé, du flou), où la limite est arbitraire.
    const vote = new Float32Array(k), vus = [], [pres, large] = [[10, .22], [36, .02]].map(([r2, f]) => { const R = rond(r2); return { ...R, P: Float32Array.from({ length: R.n }, (_, o) => 1 / (1 + f * (R.X[o] ** 2 + R.Y[o] ** 2))) }; });
    const pente = i => { const x = i % W, g = x > 2 ? i - 3 : i, d = x < W - 3 ? i + 3 : i, h = i >= 3 * W ? i - 3 * W : i, b = i + 3 * W < n ? i + 3 * W : i; let p = 0, q = 0; for (const c of S) { p += (c[g] - c[d]) ** 2; q += (c[h] - c[b]) ** 2; } return p + q; };
    for (let tour = 0; tour < 8; tour++) {
      const B = A.slice();
      for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
        const a = A[i]; if (a < 0) continue; voisins(i, W, n); if (A[V[0]] === a && A[V[1]] === a && A[V[2]] === a && A[V[3]] === a) continue; const mou = tour > 2 && pente(i) < 60, fin = !mou && interet[i] > 3, { X: RX, Y: RY, P, n: nb } = mou ? large : pres; if (tour > 2 && !mou) continue;
        for (let o = 0; o < nb; o++) { const X = x + RX[o], Y = y + RY[o], p = P[o]; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const b = A[Y * W + X]; if (b < 0) continue; if (!vote[b]) vus.push(b); vote[b] += fin ? p * p : p; }
        let m = a; for (const b of vus) if (vote[b] > vote[m]) m = b; B[i] = m; while (vus.length) vote[vus.pop()] = 0;
      }
      A = B;
    }
    // Les miettes, et les restes de contour noir là où deux traits se croisent, rejoignent la voisine la plus proche en couleur.
    for (let tour = 0; tour < 6; tour++) {
      const m = morceaux(A, W, n), G = graphe(m.E, m.k, I), vers = Int32Array.from({ length: m.k }, (_, i) => i); let change = false;
      G.forEach((g, i) => { const aire = g.n * u * u, epais = 2 * g.n / g.t * u; let noirceur = 0; for (const [, , t] of g.v.values()) noirceur += t / g.t; if (!g.v.size || aire >= (I.pres ? 4 : 1.6) && epais >= (I.pres ? 1.15 : .55) && !(g.c[0] < 24 && aire < 9 && epais < 1.9 && noirceur > 16)) return; let d = 1e9; for (const [j, [l, , t]] of g.v) { const e = ecart(g.c, G[j].c) * (1 + t / l / 15) / (.3 + l / g.t); if (vers[j] === j && e < d) { d = e; vers[i] = j; change = true; } } });
      A = m.E; if (!change) return { A, G };
      for (let i = 0; i < n; i++) if (A[i] >= 0) A[i] = vers[A[i]];
    }
    const m = morceaux(A, W, n); return { A: m.E, G: graphe(m.E, m.k, I) };
  }

  /* ---------- Des pixels au contour souple ---------- */
  // Carré de la distance au pixel allumé le plus proche.
  function distance(M, w, h) {
    const D = new Float32Array(w * h), l = Math.max(w, h), f = new Float32Array(l), v = new Int32Array(l), z = new Float32Array(l + 1);
    const ligne = (o, pas, n) => {
      for (let i = 0; i < n; i++) f[i] = D[o + i * pas];
      let k = 0; v[0] = 0; z[0] = -1e9; z[1] = 1e9;
      for (let q = 1; q < n; q++) { let s; while ((s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * (q - v[k]))) <= z[k]) k--; v[++k] = q; z[k] = s; z[k + 1] = 1e9; }
      for (let q = k = 0; q < n; q++) { while (z[k + 1] < q) k++; D[o + q * pas] = (q - v[k]) ** 2 + f[v[k]]; }
    };
    for (let i = 0; i < D.length; i++) D[i] = M[i] ? 0 : 1e6;
    for (let x = 0; x < w; x++) ligne(x, w, h); for (let y = 0; y < h; y++) ligne(y * w, 1, w); return D;
  }
  // Le tour du plus grand morceau de M (w×h), au demi-pixel près : [x, y, …]. M est d'abord flouté, pour arrondir les marches.
  function tour(M, w, h, s) {
    const r = Math.ceil(s * 2.5), g = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * s * s))), t = g.reduce((a, b) => a + b); let F = new Float32Array(M);
    for (const [pas, lim, saut, autre] of [[1, w, w, h], [w, h, 1, w]]) {
      const B = new Float32Array(w * h);
      for (let l = 0; l < autre; l++) {
        const o = l * saut; let bouge = -1e9;                            // loin de tout changement, rien à calculer
        for (let p = 1; p < Math.min(r, lim); p++) if (F[o + p * pas] !== F[o + (p - 1) * pas]) bouge = p;
        for (let p = 0; p < lim; p++) {
          const i = o + p * pas, q = p + r; if (q < lim && q && F[o + q * pas] !== F[o + (q - 1) * pas]) bouge = q;
          if (bouge <= p - r && p >= r && q < lim) { B[i] = F[i]; continue; }
          let v = 0; for (let k = Math.max(-r, -p), z = Math.min(r, lim - 1 - p); k <= z; k++) v += g[k + r] * F[i + k * pas]; B[i] = v / t;
        }
      }
      F = B;
    }
    const { E, k } = morceaux(masqueDe(F, v => v > .5), w, w * h, 0); if (!k) return null;
    const nb = new Int32Array(k); for (const e of E) if (e >= 0) nb[e]++; const c = nb.indexOf(Math.max(...nb)), s0 = E.indexOf(c), dans = (x, y) => x >= 0 && y >= 0 && x < w && y < h && E[y * w + x] === c;
    const pts = []; let x = s0 % w, y = s0 / w | 0, d = 0; const x0 = x, y0 = y;
    do {
      const g = d + 3 & 3, X = x + DX[g], Y = y + DY[g], a = F[y * w + x], b = X < 0 || Y < 0 || X >= w || Y >= h ? 0 : F[Y * w + X], q = Math.max(0, Math.min(1, (a - .5) / (a - b || 1)));
      pts.push([x + .5 + DX[g] * q, y + .5 + DY[g] * q]);
      const ax = x + DX[d], ay = y + DY[d];
      if (!dans(ax, ay)) d = d + 1 & 3; else if (!dans(ax + DX[g], ay + DY[g])) { x = ax; y = ay; } else { x = ax + DX[g]; y = ay + DY[g]; d = g; }
    } while (x !== x0 || y !== y0 || d);
    return pts;
  }
  const long = p => p.reduce((l, a, i) => { const b = p[(i + 1) % p.length]; return l + Math.hypot(a[0] - b[0], a[1] - b[1]); }, 0);
  // Des points tous les `pas`, sur une ligne fermée.
  function regulier(p, pas) {
    const L = long(p), n = Math.max(8, Math.round(L / pas)), r = []; let i = 0, l = 0;
    for (let k = 0; k < n; k++) { const but = L * k / n; for (;;) { const a = p[i % p.length], b = p[(i + 1) % p.length], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (l + d >= but && d) { const t = (but - l) / d; r.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); break; } l += d; i++; if (i > 2 * p.length) return r; } }
    return r;
  }

  // Courbes de Bézier au plus près des points (méthode de Schneider), à `tol` près.
  const unit = (x, y) => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
  function courbes(p, t1, t2, tol, sortie) {
    const n = p.length - 1, a = p[0], z = p[n], D = Math.hypot(a[0] - z[0], a[1] - z[1]);
    const droit = k => { const c = [a[0] + t1[0] * k, a[1] + t1[1] * k], d = [z[0] + t2[0] * k, z[1] + t2[1] * k]; sortie.push([c, d, z]); };
    if (n < 2) return droit(D / 3);
    let q = [0]; for (let i = 1; i <= n; i++) q.push(q[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); q = q.map(v => v / q[n]);
    let pire = 0, ou = n >> 1, B;
    for (let essai = 0; essai < 4; essai++) {
      let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0;
      for (let i = 0; i <= n; i++) {
        const t = q[i], s = 1 - t, b1 = 3 * t * s * s, b2 = 3 * t * t * s, b0 = s * s * s + b1, b3 = t * t * t + b2, ax = t1[0] * b1, ay = t1[1] * b1, bx = t2[0] * b2, by = t2[1] * b2, ex = p[i][0] - a[0] * b0 - z[0] * b3, ey = p[i][1] - a[1] * b0 - z[1] * b3;
        c00 += ax * ax + ay * ay; c01 += ax * bx + ay * by; c11 += bx * bx + by * by; x0 += ax * ex + ay * ey; x1 += bx * ex + by * ey;
      }
      const det = c00 * c11 - c01 * c01; let l = (x0 * c11 - x1 * c01) / det, r = (c00 * x1 - c01 * x0) / det, M = long(p) ; if (!(l > D * .05 && r > D * .05 && l < M && r < M)) l = r = D / 3;
      const c1 = [a[0] + t1[0] * l, a[1] + t1[1] * l], c2 = [z[0] + t2[0] * r, z[1] + t2[1] * r]; B = [c1, c2, z]; pire = 0;
      const en = (k, t) => { const s = 1 - t; return s * s * s * a[k] + 3 * t * s * s * c1[k] + 3 * t * t * s * c2[k] + t * t * t * z[k]; };
      const v = (k, t) => { const s = 1 - t; return 3 * (s * s * (c1[k] - a[k]) + 2 * s * t * (c2[k] - c1[k]) + t * t * (z[k] - c2[k])); };
      for (let i = 1; i < n; i++) { const e = (en(0, q[i]) - p[i][0]) ** 2 + (en(1, q[i]) - p[i][1]) ** 2; if (e > pire) { pire = e; ou = i; } }
      if (pire <= tol * tol) return sortie.push(B); if (pire > 16 * tol * tol) break;
      for (let i = 1; i < n; i++) { const X = en(0, q[i]) - p[i][0], Y = en(1, q[i]) - p[i][1], vx = v(0, q[i]), vy = v(1, q[i]), d = vx * vx + vy * vy; if (d) q[i] = Math.max(q[i - 1], Math.min(1, q[i] - (X * vx + Y * vy) / d)); }
    }
    ou = Math.max(1, Math.min(n - 1, ou)); const g = Math.max(0, ou - 5), h = Math.min(n, ou + 5), t = unit(p[g][0] - p[h][0], p[g][1] - p[h][1]);
    courbes(p.slice(0, ou + 1), t1, t, tol, sortie); courbes(p.slice(ou), [-t[0], -t[1]], t2, tol, sortie);
  }
  // Un contour fermé (unités du modèle) → chemin SVG. Les vrais coins restent des coins.
  function chemin(pts, tol, vers) {
    const P = regulier(pts, .3), n = P.length, at = i => P[(i % n + n) % n], K = Math.min(5, n >> 3), angle = [];
    for (let i = 0; i < n; i++) { const a = at(i - K), b = at(i), c = at(i + K), u = unit(b[0] - a[0], b[1] - a[1]), v = unit(c[0] - b[0], c[1] - b[1]); angle.push(Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1])))); }
    const coins = []; for (let i = 0; i < n; i++) if (angle[i] > .95) { let m = true; for (let k = 1; k <= K; k++) if (angle[(i + k) % n] > angle[i] || angle[(i - k + n) % n] >= angle[i]) { m = false; break; } if (m) coins.push(i); }
    const libre = !coins.length; if (libre) coins.push(0); const S = [], t = (i, s) => { const b = at(i + 5 * s), c = at(i - 5 * s), q = Math.min(8, n >> 4), d = at(i + q * s), e = at(i + (q >> 2) * s); return libre ? unit(b[0] - c[0], b[1] - c[1]) : unit(d[0] - e[0], d[1] - e[1]); };
    coins.forEach((c, k) => { const z = k + 1 < coins.length ? coins[k + 1] : coins[0] + n, s = []; for (let i = c; i <= z; i++) s.push(at(i)); courbes(s, t(c, 1), t(z, -1), tol, S); });
    const o = at(coins[0]), g = ecrit(vers); return `M${g(o)}` + S.map(b => `C${b.map(g).join(' ')}`).join('') + 'Z';
  }

  /* ---------- L'empilement ---------- */
  function empile(I, K, traits, petits) {
    const { W, H, n, u, vide, S } = I, { A, G } = carte(I, K), ox = (100 - W * u) / 2, oy = (100 - H * u) / 2, plein = !vide.includes(1);
    G.forEach((g, i) => Object.assign(g, { id: i, x0: W, y0: H, x1: 0, y1: 0 }));
    for (let i = 0; i < n; i++) if (A[i] >= 0) { const g = G[A[i]], x = i % W, y = i / W | 0; g.x0 = Math.min(g.x0, x); g.x1 = Math.max(g.x1, x); g.y0 = Math.min(g.y0, y); g.y1 = Math.max(g.y1, y); }
    // Le masque d'une zone, trous bouchés, dans son cadre élargi de m pixels (au-delà de l'image : 0).
    const masque = (g, m) => {
      const x0 = g.x0 - m, y0 = g.y0 - m, w = g.x1 - g.x0 + 1 + 2 * m, h = g.y1 - g.y0 + 1 + 2 * m, M = new Uint8Array(w * h).fill(1), pile = new Int32Array(w * h);
      for (let y = g.y0; y <= g.y1; y++) for (let x = g.x0, i = (y - y0) * w + x - x0, j = y * W + x; x <= g.x1; x++, i++, j++) if (A[j] === g.id) M[i] = 2;      // 2 : la zone, 1 : pas encore vu du dehors
      let p = 1; M[0] = 0; while (p) { voisins(pile[--p], w, w * h); for (let k = 0; k < 4; k++) { const j = V[k]; if (M[j] === 1) { M[j] = 0; pile[p++] = j; } } }
      for (let i = 0; i < M.length; i++) if (M[i]) M[i] = 1;
      return { x0, y0, w, h, M };
    };
    for (const g of G) { const { M } = g.m = masque(g, 1); g.plein = 0; for (let i = 0; i < M.length; i++) g.plein += M[i]; }

    // L'ordre. Le fond d'abord : un rectangle de la couleur la plus présente au bord. Puis ce qui flotte dessus, les grandes zones (les floues, qui sont au loin, avant les nettes),
    // et chaque détail après sa voisine principale ; une zone posée dans une autre vient toujours après elle.
    const pareil = (g, c) => ecart(g.c, c) < 7, grand = .02 * n, tri = [...G].sort((a, b) => b.plein - a.plein), enfants = new Map(), tete = [], flotte = [];
    const touche = g => !g.x0 || !g.y0 || g.x1 === W - 1 || g.y1 === H - 1;
    // Dans un gros plan, ce qui touche le bord, ou s'en approche trop, est l'affaire des grandes formes : c'est le sol sur lequel les autres se posent.
    const { cadre } = I, sol = cadre ? masqueDe(G, g => touche(g) || Math.hypot((g.x0 + g.x1) / 2 - W / 2, (g.y0 + g.y1) / 2 - H / 2) > .38 * W) : null;
    // Un bout de contour entre deux de ces grandes formes n'est pas un détail non plus.
    if (sol) for (let t = 0; t < 2; t++) for (const g of G) if (!sol[g.id] && 2 * g.n / g.t < .07 * W) { const l = [...g.v].filter(([j]) => sol[j]).map(([, q]) => q[0]).sort((a, b) => b - a); if (l.length > 1 && l.reduce((a, b) => a + b) > .8 * g.t && l[1] > .15 * g.t) sol[g.id] = 1; }
    let fond = null, m = 0; if (plein && !cadre) for (const g of G) if (touche(g)) { let s = 0; for (const h of G) if (touche(h) && ecart(g.c, h.c) < 9) s += Math.sqrt(h.n) * (h.v.size + 1); if (s > m) { m = s; fond = g; } }
    tri.forEach((g, r) => {
      let p = null, l = 0, f = 0, t = 1, d = 0; for (const [j, [q, e]] of g.v) { const o = G[j]; t += q; d += e; if (o.plein > g.plein && q > l) { l = q; p = o; } if (fond && pareil(o, fond.c)) f += q; }
      g.flou = Math.max(1, Math.min(3, 27 * t / (d + 1))); g.rang = g.plein * g.flou ** 2 * (touche(g) ? 1.5 : 1);
      const i = A.indexOf(g.id), x = i % W, y = i / W | 0; for (let k = r - 1; k >= 0 && !g.boite; k--) { const { x0, y0, w, h, M } = tri[k].m; if (x >= x0 && y >= y0 && x < x0 + w && y < y0 + h && M[(y - y0) * w + x - x0]) g.boite = tri[k]; }
      if (g === fond) return; if (f > .7 * t && g.plein < grand) flotte.push(g); else if (g.plein >= grand || !p || p === fond || g.flou > 2 && g.plein > grand / 4) tete.push(g); else (enfants.get(p) ?? enfants.set(p, []).get(p)).push(g);
    });
    const suite = new Set(fond ? [fond] : []), met = g => { if (g.boite) met(g.boite); suite.add(g); }, famille = g => { met(g); for (const e of enfants.get(g) || []) famille(e); };
    flotte.forEach(famille); tete.sort((a, b) => b.rang - a.rang).forEach(met); tete.forEach(famille); if (fond) famille(fond); tri.forEach(met);
    // Une zone de la couleur de ce qui est déjà dessous ne se dessine pas.
    const rang = new Int32Array(G.length).fill(-1), dessus = new Int32Array(n).fill(-1); let formes = [];
    const pose = g => { const { x0, y0, w, M } = g.m; for (let i = 0; i < M.length; i++) if (M[i]) dessus[(y0 + (i / w | 0)) * W + x0 + i % w] = g.id; rang[g.id] = formes.length; formes.push(g); };
    if (fond) dessus.fill(fond.id);
    if (sol) { const file = []; for (let i = 0; i < n; i++) if (A[i] >= 0 && sol[A[i]]) { dessus[i] = A[i]; file.push(i); } for (const i of file) for (const j of voisins(i, W, n)) if (dessus[j] < 0) { dessus[j] = dessus[i]; file.push(j); } }
    for (const g of suite) {
      if (sol?.[g.id]) continue; if (g === fond) { rang[g.id] = 0; formes.push(g); continue; }
      let t = 0; const meme = masqueDe(G, h => pareil(g, h.c)); for (let y = g.y0; y <= g.y1; y++) for (let x = g.x0, i = y * W + x; x <= g.x1; x++, i++) if (A[i] === g.id && dessus[i] >= 0 && meme[dessus[i]]) t++;
      if (t < .9 * g.n) pose(g);
    }

    petits ??= details(I, A, G, traits);
    const pris = new Uint8Array(cadre ? n : 0); if (cadre) { for (const g of formes) { const { x0, y0, w, M } = g.m; for (let i = 0; i < M.length; i++) if (M[i]) pris[(y0 + (i / w | 0)) * W + x0 + i % w] = 1; } for (const t of petits) for (const [x, y] of t.ligne) for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) pris[Math.max(0, Math.min(H - 1, (y | 0) + b)) * W + Math.max(0, Math.min(W - 1, (x | 0) + a))] = 1; }
    return { total: formes.length + petits.length, petits, pris, A, dessine(vers) {
    const el = [];
    // La couleur montrée est celle du cœur de la zone : au bord, les pixels sont déjà mêlés à la voisine.
    for (const g of G) { g.coeur = [0, 0, 0]; g.k = 0; }
    for (let y = 2, i; y < H - 2; y++) for (let x = 2; x < W - 2; x++) { i = y * W + x; const a = A[i]; if (a >= 0 && A[i - 2] === a && A[i + 2] === a && A[i - 2 * W] === a && A[i + 2 * W] === a) { const g = G[a]; g.k++; const c = g.coeur; c[0] += S[0][i]; c[1] += S[1][i]; c[2] += S[2][i]; } }
    for (const g of G) g.teinte = g.k > 12 ? g.coeur.map(v => v / g.k) : g.c;
    formes.forEach((g, r) => {
      if (g === fond) return el.push({ f: hexa(g.teinte), d: `M${[[ox, oy], [100 - ox, oy], [100 - ox, 100 - oy], [ox, 100 - oy]].map(p => p.map(v => +v.toFixed(1)).join(' ')).join('L')}Z` });
      // Un bord flou ou un dégradé n'a pas de vraie ligne à suivre : son contour s'arrondit davantage.
      // Sous les formes posées après elle, la forme continue : d'un peu partout, et de plus loin là où cela arrondit son contour.
      const R = Math.round(Math.min(9, 1.5 + Math.sqrt(g.n) * u * .35) / u), s = Math.max(.7, Math.min(1.7, Math.sqrt(g.n) / 24)) * g.flou, pres = (2.2 + 1.2 * s) ** 2, m = R + (touche(g) ? 14 : 4), { x0, y0, w, h, M } = masque(g, m), D = distance(M, w, h);
      const loin = distance(masqueDe(D, d => d > R * R), w, h), sous = new Uint8Array(w * h);
      for (let y = Math.max(0, -y0); y < h && y + y0 < H; y++) for (let x = Math.max(0, -x0), i = y * w + x, j = (y + y0) * W + x + x0; x < w && x + x0 < W; x++, i++, j++) if (M[i] || A[j] >= 0 && rang[A[j]] > r) sous[i] = 1;
      const marge = distance(masqueDe(sous, v => !v), w, h), R2 = (R - .5) ** 2, N = masqueDe(M, (v, i) => v || sous[i] && marge[i] > 4 && (D[i] <= pres || loin[i] > R2));
      // Au bord de l'image, la forme déborde puis se coupe net.
      if (touche(g)) for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const X = Math.max(0, Math.min(W - 1, x0 + x)) - x0, Y = Math.max(0, Math.min(H - 1, y0 + y)) - y0; if ((X !== x || Y !== y) && X >= 0 && Y >= 0 && X < w && Y < h) N[y * w + x] = N[Y * w + X];
      }
      const c = tour(N, w, h, s); if (!c) return;
      const p = c.map(([x, y]) => [ox + Math.max(0, Math.min(W, x + x0)) * u, oy + Math.max(0, Math.min(H, y + y0)) * u]); ajoute(el, g.teinte, p, vers);
    });
    for (const t of petits) { const p = t.p.map(([x, y]) => [ox + x * u, oy + y * u]); if (t.rond) ajoute(el, t.c, p, vers); else trait(el, t.c, p, t.w * u, vers); }
    return el;
    } };
  }
  // vers : { k, x, y }, pour remettre un gros plan à sa place et à sa taille. Une forme trop petite pour être suivie grandit un peu ; minuscule, elle disparaît.
  function ajoute(el, c, p, vers = { k: 1, x: 0, y: 0 }) {
    const l = long(p) * vers.k, [mini, assez] = vers.k < 1 ? [1.2, 2.2] : [4.5, 7.6]; if (l < mini) return;
    if (l < assez) { const k = assez / l, x = p.reduce((s, q) => s + q[0], 0) / p.length, y = p.reduce((s, q) => s + q[1], 0) / p.length; p = p.map(q => [x + (q[0] - x) * k, y + (q[1] - y) * k]); }
    el.push({ f: hexa(c), d: chemin(p, long(p) < 20 ? .15 : .28, vers) });
  }
  // Un trait : une bouche, un sourcil, un pli. Il se suit comme une ligne, sans se remplir.
  function trait(el, c, p, w, vers = { k: 1, x: 0, y: 0 }) {
    if (long([...p, ...p.slice(1, -1).reverse()]) / 2 * vers.k < (vers.k < 1 ? .4 : 2.5)) return; const S = [], e = Math.min(4, p.length - 1); courbes(p, unit(p[e][0] - p[0][0], p[e][1] - p[0][1]), unit(p.at(-1 - e)[0] - p.at(-1)[0], p.at(-1 - e)[1] - p.at(-1)[1]), .2, S);
    const g = ecrit(vers); el.push({ c: hexa(c), d: `M${g(p[0])}` + S.map(b => `C${b.map(g).join(' ')}`).join(''), w: +Math.max(vers.k < 1 ? .24 : .5, Math.min(1.4, w * vers.k)).toFixed(2) });
  }
  const ecrit = ({ k, x, y }) => { const f = v => +Math.max(0, Math.min(100, v)).toFixed(k < 1 ? 2 : 1); return p => `${f(x + p[0] * k)} ${f(y + p[1] * k)}`; };

  // Les traits isolés au milieu d'une zone (bouche, sourcil, petit œil) : les plus marqués reviennent à la fin, en formes allongées assez larges pour se suivre au doigt.
  // ou : seulement dans les zones qui répondent oui.
  function details({ W, H, n, u, C, noir, interet, vide, cadre }, A, G, combien, ou) {
    const B = new Uint8Array(n); for (let i = 0; i < n; i++) { const a = A[i]; voisins(i, W, n); if (vide[i] || A[V[0]] !== a || A[V[1]] !== a || A[V[2]] !== a || A[V[3]] !== a || i < W || i >= n - W || i % W < 1 || i % W > W - 2) B[i] = 1; }
    // Sur un visage : loin du tour du visage, pour n'en garder que l'intérieur.
    let coeur = null; if (ou) { const P = masqueDe(A, a => a >= 0 && ou(G[a])), F = new Uint8Array(n).fill(1), q = []; for (let i = 0; i < n; i++) if (!P[i] && (i < W || i >= n - W || i % W === 0 || i % W === W - 1)) { F[i] = 0; q.push(i); } while (q.length) for (const j of voisins(q.pop(), W, n)) if (F[j] && !P[j]) { F[j] = 0; q.push(j); } coeur = distance(masqueDe(F, v => !v), W, H); }
    const D = distance(B, W, H), T = masqueDe(noir, (v, i) => v > 9 && D[i] > 5), pris = new Uint8Array(n), L = [];
    const autour = i => { const x = i % W, r = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, j = i + dy * W + dx; if ((dx || dy) && X >= 0 && X < W && j >= 0 && j < n && T[j] > 0) r.push(j); } return r; };
    const parcours = s => { const avant = new Map([[s, -1]]), q = [s]; for (const i of q) for (const j of autour(i)) if (!avant.has(j)) { avant.set(j, i); q.push(j); } return [q, avant]; };
    // Une bouche part souvent du contour : le trait se prolonge de quelques pixels vers le bord de la zone.
    for (let t = 0; t < 4; t++) { const plus = []; for (let i = 0; i < n; i++) if (!T[i] && noir[i] > 9 && D[i] >= 1 && autour(i).some(j => D[j] >= D[i])) plus.push(i); for (const i of plus) T[i] = 1; }
    for (let s = 0; s < n; s++) if (T[s] > 0 && !pris[s]) {
      const [q] = parcours(s); for (const i of q) pris[i] = 1; if (q.length < 5 || ou && !ou(G[A[s]])) continue;
      const [q2, av] = parcours(q.at(-1)), ligne = []; for (let i = q2.at(-1); i >= 0; i = av.get(i)) ligne.push([i % W + .5, (i / W | 0) + .5]);
      const fort = q.toSorted((a, b) => noir[b] - noir[a]).slice(0, Math.ceil(q.length / 2)), moy = f => fort.reduce((t, i) => t + f(i), 0) / fort.length, force = moy(i => noir[i]), l = ligne.length * u;
      if (ou ? moy(i => coeur[i]) < 150 || moy(i => D[i]) < 40 : moy(i => D[i]) < 60 || cadre && l < 5) continue;
      if (force < 13 || !ou && l < 1.7 && (q.length < 8 || q.length * u * u < .6 || force < 24)) continue;      // un petit point : seulement s'il est bien marqué
      if (l < 4 && q.some(i => D[i] <= 2) && !peau(...G[A[s]].c)) continue;      // le bout d'un contour, qui dépasse : on ne le garde que sur un visage
      L.push({ v: force * Math.sqrt(Math.min(l, 9)) * moy(i => interet[i]), c: [0, 1, 2].map(k => moy(i => C[k][i])), ligne, l, larg: q.length / ligne.length * u });
    }
    return L.filter(t => t.v > (ou ? 25 : 45)).sort((a, b) => b.v - a.v).slice(0, combien).map(({ c, ligne, l, larg }) => {
      let p = ligne; for (let t = 0; t < 6; t++) p = p.map((a, i) => i && i < p.length - 1 ? [0, 1].map(k => (p[i - 1][k] + 2 * a[k] + p[i + 1][k]) / 4) : a);
      const N = p.length - 1, r = Math.max(.75, Math.min(1.3, larg / 2)) / u;
      if (l < 1.7 || N < 4) { if (!ou) return null; const [x, y] = p[N >> 1], e = Math.max(1.25 / u, r); return { c, ligne, rond: true, p: Array.from({ length: 24 }, (_, i) => [x + e * Math.cos(i * Math.PI / 12), y + e * Math.sin(i * Math.PI / 12)]) }; }
      return { c, ligne, p, w: larg / u * 1.15 };
    }).filter(Boolean);
  }

  /* ---------- Le bon nombre de formes ---------- */
  function viser(I, vise, traits) {
    let K = vise - (traits >> 1), mieux = null; const k = Math.min(I.k, I.utiles ?? I.k);
    for (let essai = 0, avant = -1; essai < (I.cadre ? 3 : 6); essai++) {
      const p = empile(I, Math.max(1, Math.min(k, Math.round(K))), traits, mieux?.petits), e = Math.abs(p.total - vise);
      if (!mieux || e < Math.abs(mieux.total - vise)) mieux = p;
      if (e <= vise * .07 || K >= k && p.total < vise || p.total <= avant && p.total < vise && !I.cadre) break;
      avant = p.total;      // une image toute simple n'a pas plus de formes à donner
      K += (vise - p.total) * 1.1;
    }
    return mieux;
  }
  // Où va, dans le modèle entier, le carré 100×100 d'un gros plan.
  function versLeTout(I, { z, W, H, u }) { const k = Math.max(z.w, z.h) / I.grand; return { k, x: (100 - I.W * I.u) / 2 + z.x / I.grand * 100 - (100 - W * u) / 2 * k, y: (100 - I.H * I.u) / 2 + z.y / I.grand * 100 - (100 - H * u) / 2 * k }; }
  function niveauDe(I, niveau) {
    const N = NIVEAUX[niveau] ?? NIVEAUX.moyen, tout = viser(I, N.vise, N.traits), el = tout.dessine().slice(0, N.max), { W, H, n } = I;
    for (const J of (I.zones ?? []).slice(0, N.zones)) el.push(...(N.oeil >= 16 ? J.fin : viser(J, N.oeil, N.oeil >> 2)).dessine(versLeTout(I, J)));
    // Un trait qui longe le bord d'une forme n'apporte rien.
    const bord = I.visage?.length ? distance(Uint8Array.from({ length: n }, (_, i) => voisins(i, W, n).some(j => tout.A[j] !== tout.A[i]) ? 1 : 0), W, H) : null, longe = (t, J) => { const k = J.z.w / J.W * COTE / I.grand, x = J.z.x / I.grand * COTE, y = J.z.y / I.grand * COTE; let m = 0; for (const [a, b] of t.ligne) if (bord[Math.min(H - 1, y + b * k | 0) * W + Math.min(W - 1, x + a * k | 0)] < 9) m++; return m > .4 * t.ligne.length || I.zones.some(Z => { const { z, W: w, H: h, fin } = Z, D = Z.D ??= distance(fin.pris, w, h); let m = 0; for (const [a, b] of t.ligne) { const X = ((J.z.x + a * J.z.w / J.W - z.x) * w / z.w) | 0, Y = ((J.z.y + b * J.z.h / J.H - z.y) * h / z.h) | 0; if (X >= 0 && Y >= 0 && X < w && Y < h && D[Y * w + X] < 80) m++; } return m > .5 * t.ligne.length; }); };
    for (const J of I.visage ?? []) { const v = versLeTout(I, J); for (const t of J.petits.filter(t => !longe(t, J)).slice(0, N.traits)) { const p = t.p.map(([x, y]) => [x * J.u + (100 - J.W * J.u) / 2, y * J.u + (100 - J.H * J.u) / 2]); if (t.rond) ajoute(el, t.c, p, v); else trait(el, t.c, p, t.w * J.u, v); } }
    return { el, w: +(I.W * I.u).toFixed(1), h: +(I.H * I.u).toFixed(1) };
  }
  const formes = (img, { niveau = 'moyen' } = {}) => niveauDe(prepare(img), niveau);

  /* ---------- Dans le Worker ---------- */
  const ORDRE = ['moyen', 'simple', 'fin'];                              // le niveau proposé d'abord, pour que l'aperçu arrive vite
  if (typeof document === 'undefined' && typeof importScripts === 'function') {
    root.onmessage = ({ data }) => { try { const I = prepare(data); for (const n of ORDRE) root.postMessage({ n, r: niveauDe(I, n) }); } catch (e) { root.postMessage({ erreur: String(e) }); } };
    return;
  }

  /* ---------- La fenêtre ---------- */
  const moi = typeof document !== 'undefined' ? document.currentScript : null, MAX = 1600;      // un œil doit y garder une centaine de pixels
  // Calcule les trois niveaux et les rend l'un après l'autre : reçoit(niveau, resultat). Rend de quoi arrêter.
  function calcule(img, recoit, rate) {
    let w = null, url = '', arrete = false;
    const fin = () => { arrete = true; w?.terminate(); w = null; if (url) URL.revokeObjectURL(url); url = ''; };
    // Sans Worker : un niveau à la fois, en rendant la main entre deux.
    const ici = () => { let I; const suite = [() => { I = prepare(img); }, ...ORDRE.map(n => () => recoit(n, niveauDe(I, n)))], pas = () => { if (arrete) return; try { suite.shift()(); } catch (e) { console.warn(e); return rate(); } if (suite.length) setTimeout(pas, 30); }; setTimeout(pas, 60); };
    try {
      if (!moi?.src) url = URL.createObjectURL(new Blob([moi.textContent], { type: 'text/javascript' }));
      w = new Worker(moi.src || url); let vu = false;
      w.onmessage = ({ data: d }) => { if (arrete) return; vu = true; if (d.erreur) { console.warn(d.erreur); fin(); rate(); } else { recoit(d.n, d.r); if (d.n === ORDRE.at(-1)) fin(); } };
      w.onerror = e => { e.preventDefault?.(); if (arrete) return; w?.terminate(); w = null; if (vu) rate(); else ici(); };
      w.postMessage({ width: img.width, height: img.height, data: img.data });
    } catch { w = null; ici(); }
    return fin;
  }
  // Le fichier, redressé et réduit dans un petit canvas : c'est le navigateur qui lit le format (HEIC compris sur iPhone) et l'orientation de la photo.
  const clair = t => Object.assign(Error(t), { clair: t });                 // une erreur à dire telle quelle
  async function lis(fichier) {
    if (fichier.type && !fichier.type.startsWith('image/')) throw clair('Ce fichier n’est pas une image. Choisis une photo ou une capture d’écran.');
    const url = URL.createObjectURL(fichier), img = new Image(); img.decoding = 'async'; img.src = url;
    try {
      await img.decode().catch(() => { if (!img.naturalWidth) throw clair('Je n’arrive pas à lire cette image. Essaie avec une capture d’écran.'); });
      const w = img.naturalWidth || 300, h = img.naturalHeight || 300, k = Math.min(1, MAX / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
      if (Math.max(w, h) / Math.min(w, h) > 8) throw clair('Cette image est trop allongée. Choisis-en une plus carrée.');
      const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height); return { c, pixels: g.getImageData(0, 0, c.width, c.height) };
    } finally { URL.revokeObjectURL(url); img.src = ''; }
  }
  const dessin = ({ el, w, h }) => `<svg viewBox="${(100 - w) / 2} ${(100 - h) / 2} ${w} ${h}" role="img" aria-label="Aperçu en formes">${el.map(e => e.f ? `<path d="${e.d}" fill="${e.f}"/>` : `<path d="${e.d}" fill="none" stroke="${e.c}" stroke-width="${e.w}" stroke-linecap="round"/>`).join('')}</svg>`;

  function ouvrir({ fini, annule } = {}) {
    const D = document.createElement('dialog'), $ = s => D.querySelector(s); D.className = 'imp'; D.setAttribute('aria-labelledby', 'impTitre');
    D.innerHTML = `<div class="imp-haut"><h2 id="impTitre">Mode Expert</h2><button class="imp-non" aria-label="Fermer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
      <div class="imp-corps">
        <button class="imp-vide"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v14H4zM4 16l5-5 4 4 2.5-2.5L20 17M15.5 8.2a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 1 0 0-2.6"/></svg><b>Choisir une image</b><span>Une capture de dessin animé, aux couleurs bien nettes, donne le plus beau résultat.</span></button>
        <div class="imp-vues" hidden><figure><div class="imp-avant"></div><figcaption>Ton image</figcaption></figure><figure><div class="imp-apres"></div><figcaption>En formes</figcaption></figure></div>
        <div class="imp-cote">
          <p class="imp-mot" role="status"></p>
          <div class="imp-reglages" hidden>
            <div class="imp-niveaux" role="group" aria-label="Nombre de formes">${[['simple', 'Simple'], ['moyen', 'Moyen'], ['fin', 'Détaillé']].map(([n, t]) => `<button data-niveau="${n}" aria-pressed="${n === 'moyen'}" disabled>${t}<small>…</small></button>`).join('')}</div>
            <label class="imp-nom">Son nom, si tu veux<input type="text" maxlength="24" autocomplete="off" enterkeyhint="done" placeholder="Mon image"></label>
          </div>
          <div class="row"><button class="solid imp-oui" disabled hidden>Dessiner</button><button class="imp-autre" hidden>Changer d’image</button><button class="imp-non">Annuler</button></div>
        </div>
      </div><input class="imp-fichier" type="file" accept="image/*" tabindex="-1" aria-hidden="true">`;
    const champ = $('.imp-fichier'), mot = (t, mal) => { const m = $('.imp-mot'); m.textContent = t; m.classList.toggle('mal', !!mal); }, PRIVE = 'Ton image reste sur ton appareil : elle n’est envoyée nulle part.';
    let R = {}, niveau = 'moyen', stop = null, tour = 0;
    const montre = () => {
      const r = R[niveau]; for (const b of D.querySelectorAll('[data-niveau]')) { const n = R[b.dataset.niveau]; b.disabled = !n; b.setAttribute('aria-pressed', b.dataset.niveau === niveau); b.lastChild.textContent = n ? `${n.el.length} forme${n.el.length > 1 ? 's' : ''}` : '…'; }
      $('.imp-oui').disabled = !r; $('.imp-apres').innerHTML = r ? dessin(r) : '<i></i>';
    };
    // Rien de l'image d'origine ne survit à la fenêtre.
    const oublie = () => { stop?.(); stop = null; const c = $('.imp-avant canvas'); if (c) { c.width = c.height = 0; c.remove(); } champ.value = ''; };
    const ferme = suite => { tour++; oublie(); D.close(); D.remove(); suite?.(); };
    const revient = t => { oublie(); R = {}; $('.imp-vide').hidden = false; for (const s of ['.imp-vues', '.imp-reglages', '.imp-oui', '.imp-autre']) $(s).hidden = true; mot(t, true); };
    champ.onchange = async () => {
      const f = champ.files[0]; if (!f) return; const ici = ++tour; stop?.(); mot('J’ouvre ton image…');
      try {
        const { c, pixels } = await lis(f); if (ici !== tour) { c.width = c.height = 0; return; }
        oublie(); R = {}; niveau = 'moyen'; $('.imp-vide').hidden = true; for (const s of ['.imp-vues', '.imp-reglages', '.imp-oui', '.imp-autre']) $(s).hidden = false;
        D.style.setProperty('--r', Math.max(.4, Math.min(2.6, c.width / c.height))); c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'Ton image'); $('.imp-avant').replaceChildren(c); montre(); mot('Je cherche les formes…');
        stop = calcule(pixels, (n, r) => {
          if (ici !== tour) return; R[n] = r; montre(); if (n !== niveau) return;
          mot(r.el.length < 3 ? 'Je ne vois presque rien à dessiner ici. Essaie une image avec des couleurs plus différentes.' : 'Tu colorieras chaque forme, des plus grandes aux détails.', r.el.length < 3);
        }, () => { if (ici === tour) revient('Cette image n’a pas marché. Essaie avec une autre.'); });
      } catch (e) { if (ici === tour) revient(e.clair ?? 'Cette image est trop lourde pour ton appareil. Essaie avec une capture d’écran.'); }
    };
    const choisir = () => { champ.value = ''; champ.click(); };
    $('.imp-vide').onclick = $('.imp-autre').onclick = choisir; for (const b of D.querySelectorAll('.imp-non')) b.onclick = () => ferme(annule);
    for (const b of D.querySelectorAll('[data-niveau]')) b.onclick = () => { niveau = b.dataset.niveau; montre(); };
    $('.imp-nom input').onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };
    $('.imp-oui').onclick = () => {
      const { el } = R[niveau], name = $('.imp-nom input').value.trim() || 'Mon image';
      ferme(() => fini?.({ id: 'import-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), name, niveau: 4, importe: true, v: 2, el, strokes: el.map(e => e.d), ink: el.map(e => e.f || e.c) }));
    };
    D.addEventListener('cancel', e => { if (e.target !== D) return; e.preventDefault(); ferme(annule); });      // le sélecteur de fichiers envoie aussi « cancel »
    mot(PRIVE); document.body.append(D); D.tabIndex = -1; D.showModal(); D.focus({ preventScroll: true }); return D;
  }

  const api = { formes, ouvrir, NIVEAUX };
  if (typeof module !== 'undefined') module.exports = api; else root.Importer = api;
})(this);
