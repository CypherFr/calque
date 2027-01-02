// Le pot de peinture : trouve la zone d'un seul tenant sous le doigt, dans l'image de ce qu'on voit, et en rend les contours. Ne touche pas au DOM.
//   Pot.zone({ data, width, height }, x, y, { e })     x, y et e (pixels d'image par pixel d'écran) ; l'image est opaque ; clos : null si rien ne ferme la zone
//     rend [[x0, y0, x1, y1…], …] en pixels d'image, à remplir en evenodd (le premier tour, puis les trous), ou null si le doigt est hors de l'image
(function (root) {
  const SEUIL = 16;            // écart de couleur (0..255) à partir duquel c'est un bord : deux formes d'une teinte voisine restent séparées
  const TROU = 4;              // un passage ou une tache plus étroits que ça (px d'écran) ne comptent pas
  const MARGE = 6;             // la zone qui touche le bord de l'image le dépasse d'autant : pas de coin rond, pas de liseré
  const LOIN = 250;            // distances en tiers de pixel, plafonnées

  // La distance de chaque case à la plus proche case de M : 3 par pas droit, 4 en diagonale (chanfrein), en deux passages.
  function distances(M, W, H) {
    const D = new Uint8Array(W * H); for (let i = 0; i < D.length; i++) D[i] = M[i] ? 0 : LOIN;
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
      let d = D[i]; if (!d) continue;
      if (x && D[i - 1] + 3 < d) d = D[i - 1] + 3;
      if (y) { const u = i - W; if (D[u] + 3 < d) d = D[u] + 3; if (x && D[u - 1] + 4 < d) d = D[u - 1] + 4; if (x < W - 1 && D[u + 1] + 4 < d) d = D[u + 1] + 4; }
      D[i] = d;
    }
    for (let y = H - 1, i = W * H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--, i--) {
      let d = D[i]; if (!d) continue;
      if (x < W - 1 && D[i + 1] + 3 < d) d = D[i + 1] + 3;
      if (y < H - 1) { const u = i + W; if (D[u] + 3 < d) d = D[u] + 3; if (x && D[u - 1] + 4 < d) d = D[u - 1] + 4; if (x < W - 1 && D[u + 1] + 4 < d) d = D[u + 1] + 4; }
      D[i] = d;
    }
    return D;
  }

  // Remplit Z à partir de la case i, par lignes, partout où libre(case).
  function repand(Z, W, H, i, libre) {
    const pile = [i], faites = [];
    while (pile.length) {
      let k = pile.pop(); if (Z[k] || !libre(k)) continue;
      const y = k / W | 0, g = y * W; let a = k, b = k; while (a > g && !Z[a - 1] && libre(a - 1)) a--; while (b < g + W - 1 && !Z[b + 1] && libre(b + 1)) b++;
      for (k = a; k <= b; k++) { Z[k] = 1; faites.push(k); }
      for (const u of [-W, W]) if (a + u >= 0 && a + u < Z.length) for (let dedans = false, k = a + u; k <= b + u; k++) { const ok = !Z[k] && libre(k); if (ok && !dedans) pile.push(k); dedans = ok; }
    }
    return faites;
  }

  // Où l'on peut aller sans passer par un trou du trait : on répand là où il y a de la place, puis on redescend dans les recoins.
  function region(M, D, W, H, i, r) {
    const Z = new Uint8Array(W * H); let depart = i;
    if (D[i] <= r) {                                   // le doigt est tout près d'un trait : on part de la place libre la plus proche
      let front = [i]; const vu = new Set(front); depart = -1;
      for (let n = 0; n < r && depart < 0 && front.length; n++) { const suite = []; for (const k of front) for (const q of voisins(k, W, H)) if (!vu.has(q) && !M[q]) { vu.add(q); if (D[q] > r) { depart = q; break; } suite.push(q); } front = suite; }
      if (depart < 0) { repand(Z, W, H, i, k => !M[k]); return Z; }      // un endroit étroit partout : tant pis pour les trous
    }
    let front = repand(Z, W, H, depart, k => D[k] > r);
    // On redescend : toujours plus près du bord, avec trois pas à plat permis, pour suivre le fond d'un angle aigu.
    const reste = new Uint8Array(W * H).fill(4); for (const k of front) reste[k] = 3;
    while (front.length) {
      const suite = [];
      for (const k of front) { const a = reste[k], x = k % W; for (let c = 0; c < 4; c++) { const q = c === 0 ? (x ? k - 1 : -1) : c === 1 ? (x < W - 1 ? k + 1 : -1) : c === 2 ? k - W : k + W; if (q < 0 || q >= M.length || Z[q] || M[q] || D[q] > D[k] || (D[q] === D[k] && !a)) continue; Z[q] = 1; reste[q] = D[q] === D[k] ? a - 1 : a; suite.push(q); } }
      front = suite;
    }
    return Z;
  }
  // clos : la zone doit être fermée. Les recoins que la tolérance aux trous a laissés vont au dedans ou au dehors, selon celui des deux qui les atteint d'abord. Faux si rien ne ferme.
  function partage(Z, M, D, W, H, jeu) {
    if (Z[0] || M[0]) return false; const O = region(M, D, W, H, 0, jeu); let front = []; for (let k = 0; k < Z.length; k++) { if (Z[k]) O[k] = 0; if (Z[k] || O[k]) front.push(k); }
    while (front.length) { const suite = []; for (const k of front) for (const q of voisins(k, W, H)) if (!M[q] && !Z[q] && !O[q]) { (Z[k] ? Z : O)[q] = 1; suite.push(q); } front = suite; }
    return true;
  }
  const voisins = (k, W, H) => { const x = k % W, l = []; if (x) l.push(k - 1); if (x < W - 1) l.push(k + 1); if (k >= W) l.push(k - W); if (k < W * (H - 1)) l.push(k + W); return l; };

  // Les bords de Z, en suivant les arêtes des cases, la zone à main droite. Chaque tour passe par le milieu des arêtes : les escaliers s'adoucissent.
  function bords(Z, W, H) {
    const vu = new Uint8Array(W * H), out = [], en = (x, y) => x >= 0 && y >= 0 && x < W && y < H && Z[y * W + x] === 1, DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
      if (!Z[i] || vu[i] || (y && Z[i - W])) continue;
      const p = []; let X = x, Y = y, d = 0;
      do {
        if (d === 0) vu[Y * W + X] = 1;
        p.push(X + DX[d] / 2, Y + DY[d] / 2); X += DX[d]; Y += DY[d];
        // Les deux cases devant, à droite et à gauche du sens de la marche.
        const dr = d === 0 ? en(X, Y) : d === 1 ? en(X - 1, Y) : d === 2 ? en(X - 1, Y - 1) : en(X, Y - 1), ga = d === 0 ? en(X, Y - 1) : d === 1 ? en(X, Y) : d === 2 ? en(X - 1, Y) : en(X - 1, Y - 1);
        d = !dr ? (d + 1) % 4 : ga ? (d + 3) % 4 : d;
      } while (X !== x || Y !== y || d !== 0);
      out.push(p);
    }
    return out;
  }
  const aire = p => { let a = 0; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) a += p[j] * p[i + 1] - p[i] * p[j + 1]; return Math.abs(a / 2); };
  const moyenne = p => { const n = p.length, q = new Array(n); for (let i = 0; i < n; i++) q[i] = (p[(i + n - 2) % n] + 2 * p[i] + p[(i + 2) % n]) / 4; return q; };

  function zone({ data, width: W, height: H }, x, y, { e = 1, clos = false } = {}) {
    x = Math.floor(x); y = Math.floor(y); if (!(x >= 0 && y >= 0 && x < W && y < H)) return null;
    const i = y * W + x, r = data[4 * i], v = data[4 * i + 1], b = data[4 * i + 2], M = new Uint8Array(W * H);
    for (let k = 0, o = 0; k < M.length; k++, o += 4) { const a = data[o] - r, c = data[o + 1] - v, d = data[o + 2] - b; if (a > SEUIL || a < -SEUIL || c > SEUIL || c < -SEUIL || d > SEUIL || d < -SEUIL) M[k] = 1; }
    // Une case de plus sous les traits : leur bord est adouci, il resterait un liseré.
    const D = distances(M, W, H), jeu = Math.round(TROU * e / 2 * 3), Z = region(M, D, W, H, i, jeu); if (clos && !partage(Z, M, D, W, H, jeu)) return null; const G = Z.slice();
    for (let k = 0; k < Z.length; k++) if (Z[k]) { const x = k % W; if (x) G[k - 1] = 1; if (x < W - 1) G[k + 1] = 1; if (k >= W) G[k - W] = 1; if (k < W * (H - 1)) G[k + W] = 1; }
    // Une marge autour, où le bord de l'image est recopié.
    const L = W + 2 * MARGE, K = H + 2 * MARGE, P = new Uint8Array(L * K);
    for (let Y = 0; Y < K; Y++) { const de = Math.max(0, Math.min(H - 1, Y - MARGE)) * W, a = Y * L; P.set(G.subarray(de, de + W), a + MARGE); if (G[de]) P.fill(1, a, a + MARGE); if (G[de + W - 1]) P.fill(1, a + MARGE + W, a + L); }
    const tours = bords(P, L, K).map(p => [p, aire(p)]).sort((a, b) => b[1] - a[1]), petit = (TROU * e) ** 2;
    return tours.filter(([, a], i) => !i || a >= petit).map(([p]) => { let q = p; if (p.length > 24) for (let n = 0; n < 16; n++) q = moyenne(q); return q.map(v => v - MARGE); });
  }

  const api = { zone };
  if (typeof module !== 'undefined') module.exports = api; else root.Pot = api;
})(this);
