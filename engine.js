// Moteur de dessin : une page logique de 1000 unités de large et une liste de pas { t, c, w, p, f?, o?, g?, n?, l? }.
// « Tout effacer » est un pas { t: 'vide' }, ce qui permet de l'annuler.
(function (root) {
  const TAU = Math.PI * 2, { min, max, ceil, floor, hypot } = Math;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const pente = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };   // 0 avant a, 1 après b

  const BRUSHES = [
    ['stylo', 'Stylo', 2, 90, 26, 'Un trait lisse et net'],
    ['pinceau', 'Pinceau', 6, 120, 34, 'Épais quand tu vas doucement, fin quand tu vas vite'],
    ['feutre', 'Feutre', 10, 140, 40, 'Large et bien plein'],
    ['plume', 'Plume', 6, 100, 30, 'Pour de belles lettres, avec des pleins et des déliés'],
    ['crayon', 'Crayon', 3, 60, 12, 'Le grain fin d’une vraie mine'],
    ['pastel', 'Pastel', 10, 160, 50, 'Doux et poudré, pour remplir'],
    ['surligneur', 'Surligneur', 16, 160, 56, 'Transparent, on voit le dessin dessous'],
    ['aquarelle', 'Aquarelle', 16, 220, 80, 'De l’eau colorée, aux bords doux'],
    ['aerographe', 'Aérographe', 20, 300, 110, 'Un nuage de couleur'],
    ['neon', 'Néon', 4, 60, 16, 'Un trait qui brille'],
    ['pointille', 'Pointillé', 4, 70, 16, 'Des petits points bien rangés'],
    ['arcenciel', 'Arc-en-ciel', 4, 120, 30, 'La couleur change en route'],
  ].map(([id, name, min, max, size, hint]) => ({ id, name, min, max, size, hint }));

  // Comment chaque pinceau se dessine. « champ » : voir la classe Champ. r : rayon réel / demi-largeur ; a : opacité propre ;
  // f : largeur variable selon la vitesse ou, au stylet, la pression ; n : largeur en pixels au-delà de laquelle le champ devient plus grossier.
  const RENDU = {
    stylo: { draw: plein }, feutre: { draw: plein }, gomme: { draw: plein }, surligneur: { draw: plein, a: 0.38 },
    pinceau: { draw: ruban, f: 'vitesse' }, plume: { draw: plume, f: 'pression' },
    pointille: { draw: points }, arcenciel: { draw: arc, multi: true },
    crayon: { champ: mine, n: 160, f: 'pression' }, pastel: { champ: craie, n: 80, r: 1.05, f: 'pression' },
    aquarelle: { champ: eau, n: 40, r: 1.12 }, aerographe: { champ: nuage, n: 30 }, neon: { champ: tube, n: 90, r: 3.2 },
  };
  const rendu = s => Object.hasOwn(RENDU, s.t) ? RENDU[s.t] : RENDU.stylo;
  // Demi-épaisseur réelle d'un trait, et le rectangle qu'il occupe (gardé : un pas ajouté ne change plus).
  const reach = s => s.w / 2 * (rendu(s).r || 1) * (s.f && rendu(s).f ? max(1, ...s.f) : 1);
  const boxes = new WeakMap();
  function box(s) {
    let b = boxes.get(s);
    if (!b || b.n !== s.p.length) {
      const r = reach(s); b = { n: s.p.length, x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
      for (let i = 0; i < s.p.length; i += 2) {
        b.x0 = min(b.x0, s.p[i] - r); b.x1 = max(b.x1, s.p[i] + r); b.y0 = min(b.y0, s.p[i + 1] - r); b.y1 = max(b.y1, s.p[i + 1] + r);
      }
      boxes.set(s, b);
    }
    return b;
  }

  class Drawing {
    #vu;   // ce qui se calcule à partir de steps, gardé tant que steps ne change pas
    constructor(w, h) { this.w = w; this.h = h; this.steps = []; this.undone = []; this.free = false; }
    add(step) { this.steps.push(step); this.undone = []; }
    clear() { if (this.visible().length) this.add({ t: 'vide' }); }
    undo() { if (this.steps.length) this.undone.push(this.steps.pop()); }
    redo() { if (this.undone.length) this.steps.push(this.undone.pop()); }
    get canUndo() { return this.steps.length > 0; }
    get canRedo() { return this.undone.length > 0; }
    visible() { return this.steps.slice(this.steps.findLastIndex(s => s.t === 'vide') + 1); }
    get empty() { return !this.visible().some(s => s.t !== 'gomme' && s.g === undefined) && !this.guided.length; }
    #cache() {
      const { steps } = this, n = steps.length, last = steps[n - 1];
      if (this.#vu?.steps !== steps || this.#vu.n !== n || this.#vu.last !== last) this.#vu = { steps, n, last };
      return this.#vu;
    }
    // Traits guidés vivants : ils portent g (numéro du trait du modèle) et n (note). Le dernier de chaque g compte seul,
    // et seulement si les gommes l:1 passées après lui en ont effacé moins de la moitié.
    lines() {
      const c = this.#cache(); if (c.lines) return c.lines;
      const vis = this.visible(), out = [];
      vis.forEach((s, i) => { if (s.g !== undefined) out[s.g] = i; });
      out.forEach((i, g) => { if (partEffacee(vis[i], vis.slice(i + 1).filter(s => s.t === 'gomme' && s.l)) >= 0.5) delete out[g]; else out[g] = vis[i]; });
      return c.lines = out;
    }
    next(total) { const l = this.lines(); for (let g = 0; g < total; g++) if (!l[g]) return g; return -1; }
    get guided() { return this.lines().filter(Boolean); }
    get average() { const g = this.guided; return g.length ? Math.round(g.reduce((a, s) => a + s.n, 0) / g.length) : 0; }
    // La page et toute l'encre, même dessinée hors de la page. r remplace la page (pour cadrer au plus près).
    bounds(r = { x: 0, y: 0, w: this.w, h: this.h }) {
      const c = this.#cache(), id = [r.x, r.y, r.w, r.h].join(); if (c[id]) return { ...c[id] };
      let x0 = r.x, y0 = r.y, x1 = r.x + r.w, y1 = r.y + r.h; const live = new Set(this.guided);
      for (const s of this.visible()) {
        if (s.t === 'gomme' || (s.g !== undefined && !live.has(s))) continue;
        const b = box(s); x0 = min(x0, b.x0); y0 = min(y0, b.y0); x1 = max(x1, b.x1); y1 = max(y1, b.y1);
      }
      return { ...(c[id] = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }) };
    }
    toJSON() { return { w: this.w, h: this.h, s: this.steps, free: this.free }; }
    static from(o) {
      if (!o || !(o.w > 0) || !(o.h > 0) || !Array.isArray(o.s)) return null;
      const d = new Drawing(o.w, o.h); d.steps = o.s; d.free = !!o.free; return d;
    }
  }

  // Part (0..1) de la longueur d'un trait passée sous des gommes.
  function partEffacee(s, gommes) {
    if (!gommes.length || !s.p.length) return 0;
    const q = resample(s.p, 64), n = q.length / 2; let k = 0;
    const touche = (x, y, { p, w }) => {
      const r2 = w * w / 4;
      for (let i = 0; i < p.length; i += 2) {
        const j = max(0, i - 2), dx = p[i] - p[j], dy = p[i + 1] - p[j + 1], l = dx * dx + dy * dy;
        const t = l ? clamp(((x - p[j]) * dx + (y - p[j + 1]) * dy) / l, 0, 1) : 0;
        if ((x - p[j] - t * dx) ** 2 + (y - p[j + 1] - t * dy) ** 2 <= r2) return true;
      }
      return false;
    };
    const near = gommes.filter(g => { const a = box(g), b = box(s); return a.x0 <= b.x1 && a.x1 >= b.x0 && a.y0 <= b.y1 && a.y1 >= b.y0; });
    for (let i = 0; i < n; i++) if (near.some(g => touche(q[2 * i], q[2 * i + 1], g))) k++;
    return k / n;
  }

  // Ajoute un point s'il s'éloigne assez du précédent.
  function extendStroke(s, x, y) {
    const n = s.p.length;
    if (Math.hypot(x - s.p[n - 2], y - s.p[n - 1]) < 1.5) return false;
    s.p.push(Math.round(x * 10) / 10, Math.round(y * 10) / 10);
    return true;
  }

  // Lissage du geste (filtre One Euro) : calme le tremblement quand on va lentement, ne traîne pas quand on va vite.
  // k : pixels CSS par unité de page. Rend { x, y, v (px/s), dt (ms) }.
  function Filtre(k) {
    let o, vx = 0, vy = 0, debut = true;
    const part = (hz, dt) => 1 / (1 + 1000 / (TAU * hz * dt));
    return ({ x, y, t }) => {
      if (!o) { o = { x, y, t, rx: x, ry: y }; return { x, y, v: 0, dt: 0 }; }
      const dt = Number.isFinite(t - o.t) ? clamp(t - o.t, 4, 60) : 8;
      const ux = (x - o.rx) * k / dt * 1000, uy = (y - o.ry) * k / dt * 1000, a = debut ? 1 : part(6, dt);
      vx += (ux - vx) * a; vy += (uy - vy) * a; debut = false;
      const v = hypot(vx, vy), b = part(4 + 0.05 * max(v, hypot(ux, uy) - 500), dt);
      o = { x: o.x + (x - o.x) * b, y: o.y + (y - o.y) * b, t, rx: x, ry: y };
      return { x: o.x, y: o.y, v, dt };
    };
  }

  // Le geste devient s.p (et s.f) : des positions lissées, sauf aux vrais coins, où le point touché par le doigt est remis à sa place
  // et écrit deux fois. Ce doublon coupe la courbe en deux : rien n'est adouci à travers lui. k : pixels CSS par unité de page.
  function Saisie(s, k) {
    const b = rendu(s), dmin = clamp(1.2 / k, 0.05, 3), bras = 7 / k, net = s.t !== 'gomme'; s.p ||= [];
    let filtre = Filtre(k), f = b.f === 'vitesse' ? 0.8 : 1, R = [];      // R : les dernières positions brutes { pt, l (longueur), n (points de s avant elle), f }
    if (b.f) s.f = Array.from({ length: s.p.length / 2 }, (_, i) => s.f?.[i] ?? f); else delete s.f;
    for (let i = 0; i < s.p.length; i += 2) filtre({ x: s.p[i], y: s.p[i + 1], t: undefined });
    const ecart = (x, y) => { const p = s.p, n = p.length; return n ? hypot(x - p[n - 2], y - p[n - 1]) : Infinity; };
    function ajoute(x, y, d) {
      if (ecart(x, y) < d) return;
      s.p.push(Math.round(x * 100) / 100, Math.round(y * 100) / 100); if (b.f) s.f.push(Math.round(f * 100) / 100);
    }
    function pose(pt) {
      const q = filtre(pt), debut = s.p.length <= 2;
      if (b.f) {
        const stylet = pt.type === 'pen' && pt.pressure > 0;
        const but = stylet ? (b.f === 'vitesse' ? 0.2 + 1.05 * pt.pressure ** 0.8 : 0.55 + 0.6 * pt.pressure) : b.f === 'vitesse' ? 1.15 - 0.75 * min(1, q.v / 1500) : 1;
        f += (but - f) * (stylet && debut ? 1 : 1 - Math.exp(-max(q.dt, 4) / (stylet ? 25 : 60)));
        if (stylet && s.f.length === 1) s.f[0] = Math.round(f * 100) / 100;
      }
      ajoute(q.x, q.y, dmin);
    }
    const loin = (i, j) => hypot(R[i].pt.x - R[j].pt.x, R[i].pt.y - R[j].pt.y);
    const angle = (i, j, u, v) => { const a = R[i].pt, c = R[j].pt, e = R[u].pt, g = R[v].pt, x = c.x - a.x, y = c.y - a.y, X = g.x - e.x, Y = g.y - e.y; return Math.abs(Math.atan2(x * Y - y * X, x * X + y * Y)); };
    const voisin = (j, sens) => { let i = j + sens; while (i >= 0 && i < R.length && loin(i, j) < bras) i += sens; return i; };
    // Un coin : plus de 55° d'un coup, entre deux bouts presque droits. Une petite boucle, elle, tourne partout.
    function coin() {
      const fin = R.length - 1;
      for (let j = fin - 2; j > 0; j--) {
        const b = voisin(j, 1); if (b >= fin) continue;
        const c = voisin(b, 1); if (c > fin) continue;
        if (c < fin) break;                                            // déjà vu au point précédent
        const a = voisin(j, -1); if (a < 0) break;
        const z = voisin(a, -1), vire = angle(a, j, j, b); if (vire < 0.95 || angle(j, b, b, c) + (z < 0 ? 0 : angle(z, a, a, j)) > vire / 2.5) continue;
        // La pointe : la position la plus écartée de la corde.
        const A = R[a].pt, B = R[b].pt; let best = j, h = 0;
        for (let i = a + 1; i < b; i++) { const { x, y } = R[i].pt, d = Math.abs((x - A.x) * (B.y - A.y) - (y - A.y) * (B.x - A.x)); if (d > h) { h = d; best = i; } }
        return best;
      }
      return -1;
    }
    function prend(pt) {
      const a = R.at(-1), l = a ? a.l + hypot(pt.x - a.pt.x, pt.y - a.pt.y) : 0;
      if (net && (!a || l - a.l > 0.4 / k)) R.push({ pt, l, n: s.p.length / 2, f });
      pose(pt);
    }
    return {
      ajoute, ecart,
      prend(pt) {
        const n = R.length; prend(pt); if (!net || R.length === n) return;
        const j = coin();
        if (j > 0) {
          const [c, ...suite] = R.slice(j), { x, y } = c.pt; s.p.length = 2 * c.n; f = c.f; if (b.f) s.f.length = c.n;
          filtre = Filtre(k); filtre(c.pt); ajoute(x, y, 0); ajoute(x, y, 0); R = [{ ...c, n: s.p.length / 2 }]; for (const q of suite) prend(q.pt);
        }
        while (R.length > 6 && R.at(-1).l - R[1].l > 5 * bras) R.shift();
      },
      get sur() { return net && R.length ? max(1, R[0].n) : s.p.length / 2; }   // les premiers points de s, que plus aucun coin ne déplacera
    };
  }

  // Le trait en courbe : lissée, puis réduite aux échantillons { x, y, f, l (longueur) } utiles à l'œil.
  // Ce qui est stable ne bouge plus quand le trait s'allonge : grow() l'ajoute à out, tail() donne le bout provisoire.
  // La largeur f, arrondie dans les données, est adoucie au fil du trait. tol : écart permis en pixels, k : pixels par unité, pas : distance maximale entre échantillons.
  class Courbe {
    constructor(s, k, tol, pas) { this.s = s; this.doux = s.w * 0.35; this.tol = tol / k; this.pas = pas; this.out = []; this.n = 0; this.avance = s.t === 'gomme' ? 1 : 3; }
    brut(i) { const { p, f } = this.s; return 2 * i < p.length ? { x: p[2 * i], y: p[2 * i + 1], f: f?.[i] ?? 1 } : { ...this.tip, f: f?.at(-1) ?? 1 }; }
    // Le point i parmi n, adouci par ses voisins quand ils sont serrés par rapport à la largeur : un trait épais trahit le moindre tremblement.
    at(i, n) {
      const P = this.brut(i), m = min(2, i, n - 1 - i), w = this.s.w; if (m < 1 || this.avance === 1) return P;
      const A = this.brut(i - 1), B = this.brut(i + 1); if ((A.x === P.x && A.y === P.y) || (B.x === P.x && B.y === P.y)) return P;      // un coin
      const part = 1 - pente(0.25 * w + 6, 0.8 * w + 14, max(hypot(A.x - P.x, A.y - P.y), hypot(B.x - P.x, B.y - P.y)));
      if (!part) return P;
      const C = m > 1 ? this.brut(i - 2) : P, D = m > 1 ? this.brut(i + 2) : P, doux = v => m > 1 ? (C[v] + D[v] + 4 * (A[v] + B[v]) + 6 * P[v]) / 16 : (A[v] + B[v] + 2 * P[v]) / 4;
      return { x: P.x + (doux('x') - P.x) * part, y: P.y + (doux('y') - P.y) * part, f: P.f };
    }
    // Garde le point en attente seulement si l'on ne peut pas s'en passer (cône de directions permises depuis le dernier gardé).
    push(e, out, x, y, f) {
      const l = e.l + hypot(x - e.x, y - e.y); if (l === e.l) return;
      if (this.s.f) f = e.f += (f - e.f) * (1 - Math.exp((e.l - l) / this.doux));
      const look = () => { e.d = hypot(x - e.k.x, y - e.k.y); e.a = Math.atan2(y - e.k.y, x - e.k.x) - e.c; e.a -= Math.round(e.a / TAU) * TAU; };
      const reset = k => { e.k = k; e.far = 0; e.lo = -9; e.hi = 9; e.c = 0; };
      if (!e.k) reset(e.q); else {
        look();
        if (e.d > this.pas || e.d < e.far - this.tol || (e.d > this.tol && (e.a < e.lo || e.a > e.hi))) { out.push(e.q); reset(e.q); }
      }
      look();
      if (e.d > this.tol) {
        if (e.lo === -9) { e.c += e.a; e.a = 0; }
        const w = Math.asin(min(1, this.tol / e.d)); e.lo = max(e.lo, e.a - w); e.hi = min(e.hi, e.a + w);
      }
      e.far = max(e.far, e.d); e.x = x; e.y = y; e.l = l; e.q = { x, y, f, l };
    }
    // Ajoute la courbe de b à c (a et d : leurs voisins), en Catmull-Rom centripète : elle passe par les points, sans boucle parasite.
    arc(e, out, a, b, c, d) {
      const u = Math.sqrt(hypot(b.x - a.x, b.y - a.y)), v = Math.sqrt(hypot(c.x - b.x, c.y - b.y)), w = Math.sqrt(hypot(d.x - c.x, d.y - c.y));
      const bras = (p, q, o, k) => k ? (k * k * o - v * v * p + (2 * k * k + 3 * k * v + v * v) * q) / (3 * k * (k + v)) : q;
      const x1 = bras(a.x, b.x, c.x, u), y1 = bras(a.y, b.y, c.y, u), x2 = bras(d.x, c.x, b.x, w), y2 = bras(d.y, c.y, b.y, w);
      const plat = max(hypot(b.x - 2 * x1 + x2, b.y - 2 * y1 + y2), hypot(x1 - 2 * x2 + c.x, y1 - 2 * y2 + c.y));
      const n = ceil(max(Math.sqrt(0.75 * plat / this.tol), v * v / this.pas)) || 1;
      for (let i = 1; i <= n; i++) {
        const t = i / n, s = 1 - t, A = s * s * s, B = 3 * s * s * t, C = 3 * s * t * t, D = t * t * t;
        this.push(e, out, A * b.x + B * x1 + C * x2 + D * c.x, A * b.y + B * y1 + C * y2 + D * c.y, b.f + (c.f - b.f) * t);
      }
    }
    bout(e, out, i, n) { this.arc(e, out, this.at(max(0, i - 2), n), this.at(i - 1, n), this.at(i, n), this.at(min(i + 1, n - 1), n)); }
    // Le morceau qui mène au point i n'est stable qu'une fois connus les quelques points suivants dont il dépend.
    grow(n) {
      if (!this.n && n) { const a = this.brut(0); this.out.push({ ...a, l: 0 }); this.e = { ...a, l: 0, q: this.out[0] }; this.n = 1; }
      for (; this.n + this.avance < n; this.n++) this.bout(this.e, this.out, this.n, n);
    }
    tail(n, tip) {
      const out = [], e = { ...this.e }; this.tip = tip; if (tip) n++;
      for (let i = this.n; i < n; i++) this.bout(e, out, i, n);
      if (e.l) out.push(e.q);
      return out;
    }
    all(n) { this.grow(n); return n ? this.out.concat(this.tail(n)) : []; }
  }

  // ——— Dessin direct : chaque fonction trace les échantillons S[i..j] d'un trait de longueur total. ———
  const rond = (ctx, x, y, r) => { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU); };

  function plein(ctx, s, S, i, j) {
    ctx.beginPath();
    if (S.length === 1) { ctx.arc(S[0].x, S[0].y, s.w / 2, 0, TAU); ctx.fill(); return; }
    ctx.lineWidth = s.w; ctx.lineCap = ctx.lineJoin = 'round';
    ctx.moveTo(S[i].x, S[i].y);
    for (let a = i + 1; a <= j; a++) ctx.lineTo(S[a].x, S[a].y);
    ctx.stroke();
  }

  // Largeur variable, bouts effilés : un seul contour rempli, pour que rien ne fonce aux jonctions.
  const effile = s => s.w * 1.5;
  function ruban(ctx, s, S, i, j, total) {
    ctx.beginPath();
    if (S.length === 1) { ctx.arc(S[0].x, S[0].y, s.w / 2 * S[0].f * 0.8, 0, TAU); ctx.fill(); return; }
    const T = min(effile(s), total * 0.45), mini = 0.08 + 0.7 * (1 - pente(0, effile(s) / 0.45, total));   // très court, le trait reste une touche ronde
    const bout = l => mini + (1 - mini) * Math.sin(min(1, max(0, l) / T) * Math.PI / 2);
    const r = a => s.w / 2 * S[a].f * bout(S[a].l) * bout(total - S[a].l);
    let L = [], R = [], p;
    const bord = (q, a, x, y, k) => { const h = k / (hypot(x, y) || 1); q.push(S[a].x + x * h, S[a].y + y * h); };
    const pose = (a, k) => {
      bord(L, a, p.lx, p.ly, k); bord(R, a, p.rx, p.ry, k);
      ctx.moveTo(L[0], L[1]);
      for (let a = 2; a < L.length; a += 2) ctx.lineTo(L[a], L[a + 1]);
      for (let a = R.length - 2; a >= 0; a -= 2) ctx.lineTo(R[a], R[a + 1]);
      ctx.closePath(); L = []; R = []; rond(ctx, S[a].x, S[a].y, k);
    };
    let k = r(i); rond(ctx, S[i].x, S[i].y, k);
    for (let a = i; a < j; a++) {
      const A = S[a], B = S[a + 1], d = B.l - A.l, x = (B.x - A.x) / d, y = (B.y - A.y) / d, k2 = r(a + 1);
      // Bords tangents aux deux ronds de rayons k et k2.
      const c = clamp((k - k2) / d, -0.95, 0.95), h = Math.sqrt(1 - c * c), q = { x, y, lx: x * c + y * h, ly: y * c - x * h, rx: x * c - y * h, ry: y * c + x * h };
      // Virage trop serré pour la largeur : on ferme ce morceau par un rond et on repart.
      if (p && (x * p.x + y * p.y < 0.9 || hypot(x - p.x, y - p.y) * k > 0.8 * d)) { pose(a, k); p = null; }
      if (p) { bord(L, a, p.lx + q.lx, p.ly + q.ly, k); bord(R, a, p.rx + q.rx, p.ry + q.ry, k); } else { bord(L, a, q.lx, q.ly, k); bord(R, a, q.rx, q.ry, k); }
      p = q; k = k2;
    }
    if (p) pose(j, k);
    ctx.fill();
  }

  // Calligraphie : un bec en ellipse inclinée à 40°, balayé le long du trait.
  const becs = {}, bec = N => becs[N] ||= Array.from({ length: N }, (_, i) => {
    const a = i / N * TAU, x = Math.cos(a), y = Math.sin(a) * 0.16, c = Math.cos(-0.7), n = Math.sin(-0.7);
    return [x * c - y * n, x * n + y * c];
  });
  function plume(ctx, s, S, i, j, total, k) {
    const W = s.w / 2, N = W * k < 14 ? 12 : W * k < 50 ? 20 : 40, B0 = bec(N); ctx.beginPath();
    for (let a = i; a < max(j, i + 1); a++) {
      const A = S[a], B = S[min(a + 1, j)], dx = B.x - A.x, dy = B.y - A.y;
      let hi = 0, lo = 0, H = -Infinity, M = Infinity;
      B0.forEach(([x, y], q) => { const v = dx * y - dy * x; if (v > H) { H = v; hi = q; } if (v < M) { M = v; lo = q; } });
      if (hi === lo) hi = lo + N / 2;
      let first = true;
      const pt = (P, q) => { const x = P.x + B0[q % N][0] * W * P.f, y = P.y + B0[q % N][1] * W * P.f; if (first) ctx.moveTo(x, y); else ctx.lineTo(x, y); first = false; };
      for (let q = lo; ; q = (q + 1) % N) { pt(B, q); if (q === hi) break; }
      for (let q = hi; ; q = (q + 1) % N) { pt(A, q); if (q === lo) break; }
      ctx.closePath();
    }
    ctx.fill();
  }

  // Des ronds tous les 1,7 diamètres, comptés depuis le début du trait.
  function points(ctx, s, S, i, j) {
    const pas = s.w * 1.7; let q = S[i].l ? floor(S[i].l / pas) + 1 : 0;
    ctx.beginPath();
    for (let a = i; a <= j; a++) for (; q * pas <= S[a].l; q++) {
      const B = S[a], A = S[a - 1] || B, t = B.l > A.l ? (q * pas - A.l) / (B.l - A.l) : 0;
      rond(ctx, A.x + (B.x - A.x) * t, A.y + (B.y - A.y) * t, s.w / 2);
    }
    ctx.fill();
  }

  // Un tour de teintes toutes les 700 unités, en partant de la couleur choisie.
  const ton = l => floor(l / 700 * 120) * 3, teinte0 = c => {
    const [R, V, B] = rgb(c), M = max(R, V, B), d = M - min(R, V, B);
    return !d ? 0 : 60 * (M === R ? (V - B) / d : M === V ? 2 + (B - R) / d : 4 + (R - V) / d);
  };
  const tour = (h0, h) => Math.round(h0 + h + 360) % 360;
  // La même couleur, en hexadécimal, à la longueur l d'un trait parti de c.
  function arcenciel(c, l) {
    const h = tour(teinte0(c), ton(l)), a = 0.92 * 0.44;
    return '#' + [0, 8, 4].map(n => { const k = (n + h / 30) % 12; return Math.round(255 * (0.56 - a * max(-1, min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }).join('');
  }
  function arc(ctx, s, S, i, j) {
    const h0 = teinte0(s.c), col = h => `hsl(${tour(h0, h)} 92% 56%)`;
    if (S.length === 1) { ctx.fillStyle = col(0); ctx.beginPath(); ctx.arc(S[0].x, S[0].y, s.w / 2, 0, TAU); ctx.fill(); return; }
    ctx.lineWidth = s.w; ctx.lineCap = ctx.lineJoin = 'round';
    for (let a = i; a < j;) {
      const h = ton(S[a].l); ctx.strokeStyle = col(h); ctx.beginPath(); ctx.moveTo(S[a].x, S[a].y);
      do ctx.lineTo(S[++a].x, S[a].y); while (a < j && ton(S[a].l) === h);
      ctx.stroke();
    }
  }

  const rgb = c => { const n = parseInt(c.length === 4 ? c.replace(/[^#]/g, '$&$&').slice(1) : c.slice(1, 7), 16) || 0; return [n >> 16 & 255, n >> 8 & 255, n & 255]; };

  // ——— Pinceaux à matière ou à bords doux ———
  // Un champ garde, pour chaque case, la proximité v du trait (1 au cœur, 0 au bord) : le maximum sur tous les segments.
  // La couleur se lit ensuite dans v : un trait qui se recoupe ne fonce donc jamais, et le direct égale le final.
  const BANDE = 64;
  class Champ {
    constructor() { this.buf = new Uint16Array(0); this.w = this.h = 0; }
    // c : côté d'une case en pixels ; (x, y) : coin du champ, en cases, dans le canvas.
    reset(c, x, y, w, h) {
      if (this.w) for (let b = 0; b < this.lo.length; b++) if (this.hi[b] > this.lo[b])
        for (let r = b * BANDE; r < min(this.h, (b + 1) * BANDE); r++) this.buf.fill(0, r * this.w + this.lo[b], r * this.w + this.hi[b]);
      if (this.buf.length < w * h) this.buf = new Uint16Array(w * h);
      Object.assign(this, { c, x, y, w, h }); const n = ceil(h / BANDE); this.lo = new Int32Array(n).fill(w); this.hi = new Int32Array(n);
    }
    rect(ax, ay, bx, by, r) { return [max(0, floor(min(ax, bx) - r)), max(0, floor(min(ay, by) - r)), min(this.w, ceil(max(ax, bx) + r)), min(this.h, ceil(max(ay, by) + r))]; }
    segment(ax, ay, ar, bx, by, br) {
      const [x0, y0, x1, y1] = this.rect(ax, ay, bx, by, max(ar, br)); if (x0 >= x1 || y0 >= y1) return;
      for (let b = floor(y0 / BANDE); b * BANDE < y1; b++) { this.lo[b] = min(this.lo[b], x0); this.hi[b] = max(this.hi[b], x1); }
      const { buf, w } = this, dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, il = l2 ? 1 / l2 : 0, dr = br - ar, L = Math.sqrt(l2), iL = L ? 1 / L : 0, large = max(ar, br) * L / Math.abs(dy), pt = dx * il, pn = dy * iL;
      for (let y = y0; y < y1; y++) {
        const Y = y + 0.5 - ay; let u = x0, z = x1;
        if (dy) { const q = ax - 0.5 + Y * dx / dy; u = max(u, floor(q - large)); z = min(z, ceil(q + large) + 1); }      // la bande oblique, sans ses coins vides
        // t : place du point projeté sur le segment ; n : distance à la droite (sans racine carrée entre les deux bouts).
        let X = u + 0.5 - ax, t = (X * dx + Y * dy) * il, n = (X * dy - Y * dx) * iL;
        for (let i = y * w + u, fin = y * w + z; i < fin; i++, X++, t += pt, n += pn) {
          let d, r;
          if (t <= 0) { d = Math.sqrt(X * X + Y * Y); r = ar; }
          else if (t >= 1) { const a = X - dx, b = Y - dy; d = Math.sqrt(a * a + b * b); r = br; }
          else { d = n < 0 ? -n : n; r = ar + dr * t; }
          if (d < r) { const v = (1 - d / r) * 65535 | 0; if (v > buf[i]) buf[i] = v; }
        }
      }
    }
    // Trace S[i..j] : m place la page dans le canvas, R est le rayon en unités de page.
    trace(S, i, j, m, R) {
      const k = m.k / this.c, ox = m.x / this.c - this.x, oy = m.y / this.c - this.y;
      for (let a = i; a < max(j, i + 1); a++) {
        const A = S[a], B = S[min(a + 1, j)]; this.segment(A.x * k + ox, A.y * k + oy, R * A.f * k, B.x * k + ox, B.y * k + oy, R * B.f * k);
      }
    }
    // Met en couleur les cases [x0, x1[ × [y0, y1[ et les pose dans ctx en (px, py). T : table de couleurs, G : grain.
    couleur(ctx, px, py, x0, y0, x1, y1, { T, G }, m) {
      const w = x1 - x0, h = y1 - y0, n = w * h; if (w <= 0 || h <= 0) return;
      if (pixels.length < n) pixels = new Uint32Array(n * 1.5 | 0);
      const { buf } = this, e = this.c / m.k; let o = 0;
      for (let y = y0; y < y1; y++) {
        let i = y * this.w + x0;
        if (!G) { for (const z = i + w; i < z; i++) pixels[o++] = T[buf[i] >> 7]; continue; }
        const { d, N, u } = G, M = N - 1, gy = (((y + 0.5 + this.y) * this.c - m.y) / m.k) / u, Y = floor(gy), fy = gy - Y, A = (Y & M) * N, B = (Y + 1 & M) * N, dx = e / u;
        for (let x = 0, gx = (((x0 + 0.5 + this.x) * this.c - m.x) / m.k) / u; x < w; x++, i++, gx += dx) {
          const v = buf[i]; if (!v) { pixels[o++] = 0; continue; }
          const X = Math.floor(gx), fx = gx - X, a = X & M, b = X + 1 & M, g = (d[A + a] * (1 - fx) + d[A + b] * fx) * (1 - fy) + (d[B + a] * (1 - fx) + d[B + b] * fx) * fy;
          pixels[o++] = T[(v >> 7) * NIV + (g * (NIV - 1) + 0.5 | 0)];
        }
      }
      ctx.putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer, 0, n * 4), w, h), px, py);
    }
  }
  const NIV = 64;      // niveaux de grain dans les tables de couleurs
  let pixels = new Uint32Array(0), fond;      // partagés : couleurs à poser, champ du dessin final
  // De petits canvas réutilisés, rangés par taille : relire un canvas qu'on vient de modifier le recopie en entier, autant qu'il soit petit.
  let tampons = {};
  function tampon(w, h) {
    const [W, H] = [w, h].map(v => v > 1024 ? ceil(v / 512) * 512 : max(128, 2 ** ceil(Math.log2(v)))), id = W + 'x' + H;
    if (!tampons[id]) { if (Object.keys(tampons).length > 15) tampons = {}; const c = tampons[id] = document.createElement('canvas'); c.width = W; c.height = H; }
    return tampons[id];
  }

  // Un bruit lisse et toujours pareil, attaché à la page. Chaque grain est une carte répétée de N × N cases de u unités,
  // somme de couches [cases de bruit L, direction p, q, poids] ; de biais, leur grille ne se voit pas.
  const grains = {};
  function grain(id, N, u, couches) {
    if (grains[id]) return grains[id];
    const R = new Float32Array(65536), d = new Float32Array(N * N); for (let i = 0, r = 7; i < 65536; i++) { r = r * 16807 % 2147483647; R[i] = r / 2147483647; }
    couches.forEach(([L, p, q, poids], n) => {
      for (let y = 0, o = 0; y < N; y++) for (let x = 0; x < N; x++, o++) {
        const a = (p * x - q * y) * L / N, b = (q * x + p * y) * L / N, X = floor(a), Y = floor(b), s = a - X, t = b - Y, M = L - 1, c = n * 9999;
        const at = (i, j) => R[c + (Y + j & M) * L + (X + i & M) & 65535];
        d[o] += poids * ((at(0, 0) * (1 - s) + at(1, 0) * s) * (1 - t) + (at(0, 1) * (1 - s) + at(1, 1) * s) * t);
      }
    });
    return grains[id] = { d, N, u };
  }

  // Chaque matière donne son grain et l'opacité d'une case selon p (proximité du cœur) et g (grain), tous deux de 0 à 1.
  // R : rayon en unités ; e : une case en unités.
  function mine(R, e) {
    const flou = e / R, mord = min(0.25, 0.9 / R + 0.05);
    return { G: grain('mine', 512, 0.5, [[128, 2, 1, 0.6], [64, 1, 2, 0.4]]), a: (p, g) => clamp((p - mord * g) / flou, 0, 1) * (0.7 + 0.4 * (g - 0.1)) };
  }
  function craie(R, e) {
    const flou = max(e / R, 0.1), mord = min(0.5, 4.5 / R + 0.15);
    return { G: grain('craie', 512, 1, [[64, 2, 1, 0.34], [128, 2, 1, 0.44], [16, 2, 1, 0.22]]), a: (p, g) => clamp((p - mord * 1.6 * g * g) / flou, 0, 1) * (0.6 + 0.34 * pente(0.2, 0.78, g)) };
  }
  function eau() {
    return { G: grain('eau', 256, 4, [[16, 1, 1, 0.65], [32, 2, 1, 0.35]]), a: (p, g) => { const q = p - 0.16 * g; return pente(0, 0.13, q) * (0.34 + 0.15 * (1 - pente(0.08, 0.38, q)) + 0.2 * (g - 0.5)); } };
  }
  function nuage() { return { a: p => 0.8 * p * p * (3 - 2 * p) }; }
  function tube(R, e) {      // cœur blanc, tube coloré, halo
    const f = 1.9 * e / R;
    return {
      a: p => { const q = (1 - p) * 3.2, t = 1 - pente(1 - f, 1 + f, q); return t + (1 - t) * 0.5 * (1 - clamp((q - 0.9) / 2.3, 0, 1)) ** 2; },
      blanc: p => 0.86 * (1 - pente(0.15, 0.8, (1 - p) * 3.2)),
    };
  }

  // Table des couleurs d'un trait : une ligne par niveau de p, une colonne par niveau de grain. Les dernières servent encore.
  const tables = new Map();
  function matiere(s, k) {
    const b = rendu(s), R = s.w / 2 * (b.r || 1), e = maille(s, k) / k, id = [s.t, s.c, s.w, e].join(); let t = tables.get(id);
    if (!t) {
      const { G, a, blanc } = b.champ(R, e), n = G ? NIV : 1, c = rgb(s.c), T = new Uint32Array(512 * n);
      for (let i = 0, o = 0; i < 512; i++) {
        const p = (i + 0.5) / 512, [r, v, l] = blanc ? c.map(z => Math.round(z + (255 - z) * blanc(p))) : c, mot = (l << 16 | v << 8 | r) >>> 0;
        for (let g = 0; g < n; g++, o++) T[o] = i ? (mot | clamp(a(p, g / (n - 1 || 1)) * 255 + 0.5, 0, 255) << 24) >>> 0 : 0;
      }
      t = { T, G }; if (tables.size > 40) tables.clear(); tables.set(id, t);
    }
    return t;
  }

  // Taille d'une case : les traits larges, flous ou grossis se contentent d'un champ plus grossier.
  const maille = (s, k) => { const d = s.w * (rendu(s).r || 1) * k / rendu(s).n; return d <= 1 ? 1 : max(2, ceil(d / 2)); };
  const courbe = (s, k) => {
    const b = rendu(s), R = s.w / 2 * (b.r || 1);
    if (b.champ) return new Courbe(s, k, 0.25 * maille(s, k), max((s.f ? 0.5 : 2.5) * R, 1 / k));
    return new Courbe(s, k, 0.08, b.draw === ruban ? max(s.w * 0.15, 1 / k) : b.draw === arc ? 5 : 1e9);
  };

  // Dessine un pas entier. Le repère courant peut déplacer et agrandir, pas tourner.
  function drawStroke(ctx, s) {
    if (!s.p?.length) return;
    const T = ctx.getTransform?.(), m = T ? { k: hypot(T.a, T.b), x: T.e, y: T.f } : { k: 1, x: 0, y: 0 }; if (!m.k) return;
    const b = rendu(s), o = (s.t === 'gomme' ? 1 : s.o ?? 1) * (b.a || 1), C = courbe(s, m.k), S = C.all(s.p.length / 2), n = S.length - 1;
    ctx.save();
    ctx.globalCompositeOperation = s.t === 'gomme' ? 'destination-out' : 'source-over'; ctx.globalAlpha *= o;
    if (b.champ) champ(ctx, s, S, m);
    else if (b.multi && o < 1) calque(ctx, s, m, g => b.draw(g, s, S, 0, n, S[n].l, m.k));
    else { ctx.fillStyle = ctx.strokeStyle = s.c || '#000'; b.draw(ctx, s, S, 0, n, S[n].l, m.k); }
    ctx.restore();
  }

  // La partie du canvas touchée par un trait, en cases de c pixels.
  function zone(ctx, s, m, c) {
    const b = box(s), W = ceil(ctx.canvas.width / c), H = ceil(ctx.canvas.height / c);
    const x = clamp(floor((b.x0 * m.k + m.x) / c) - 2, 0, W), y = clamp(floor((b.y0 * m.k + m.y) / c) - 2, 0, H);
    return { x, y, w: clamp(ceil((b.x1 * m.k + m.x) / c) + 2, 0, W) - x, h: clamp(ceil((b.y1 * m.k + m.y) / c) + 2, 0, H) - y };
  }

  function champ(ctx, s, S, m) {
    const c = maille(s, m.k), { x, y, w, h } = zone(ctx, s, m, c); if (w <= 0 || h <= 0) return;
    const F = fond ||= new Champ(); F.reset(c, x, y, w, h); F.trace(S, 0, S.length - 1, m, s.w / 2 * (rendu(s).r || 1));
    etale(ctx, F, matiere(s, m.k), m, [0, 0, w, h]);
  }
  // Pose un champ, mis en couleur, dans ctx : les cases du rectangle [x0, y0, x1, y1[.
  function etale(ctx, F, teinte, m, [x0, y0, x1, y1]) {
    const { c } = F, w = x1 - x0, h = y1 - y0;
    // Au pixel près, seules les bandes touchées sont copiées ; empilées, elles tiennent dans un petit canvas.
    let B = c > 1 ? [[x0, y0, x1, y1]] : [...F.lo].map((a, i) => [max(a, x0), max(i * BANDE, y0), min(F.hi[i], x1), min((i + 1) * BANDE, y1)]).filter(a => a[2] > a[0] && a[3] > a[1]);
    if (!B.length) return;
    const feuille = tampon(max(...B.map(a => a[2] - a[0])) + 2, B.reduce((a, r) => a + r[3] - r[1], 2));
    const g = feuille.getContext('2d'); let q = 0; if (c > 1) g.clearRect(0, 0, w + 2, h + 2);      // rien ne déborde de l'ancien contenu
    for (const r of B) { F.couleur(g, 0, q, ...r, teinte, m); q += r[3] - r[1]; }
    ctx.setTransform(1, 0, 0, 1, 0, 0); q = 0;
    for (const [a, b, d, e] of B) { const W = d - a, H = e - b; ctx.drawImage(feuille, 0, q, W, H, (a + F.x) * c, (b + F.y) * c, W * c, H * c); q += H; }
  }

  // Passe par un petit canvas, pour qu'un trait de plusieurs couleurs reste transparent d'un seul tenant.
  function calque(ctx, s, m, draw) {
    const { x, y, w, h } = zone(ctx, s, m, 1); if (w <= 0 || h <= 0) return;
    const feuille = tampon(w, h), g = feuille.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); g.setTransform(m.k, 0, 0, m.k, m.x - x, m.y - y); draw(g);
    g.setTransform(1, 0, 0, 1, 0, 0); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(feuille, 0, 0, w, h, x, y, w, h);
  }

  const horsChamp = (s, m, W, H) => { const b = box(s); return b.x1 * m.k + m.x < 0 || b.y1 * m.k + m.y < 0 || b.x0 * m.k + m.x > W || b.y0 * m.k + m.y > H; };
  // Repeint une couche : 'ink' (coloriage) ou 'lines' (traits guidés vivants).
  function paint(ctx, drawing, m, which) {
    const W = ctx.canvas.width, H = ctx.canvas.height, ink = which !== 'lines', live = ink ? null : new Set(drawing.guided);
    ctx.save(); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H); ctx.setTransform(m.k, 0, 0, m.k, m.x, m.y);
    let vide = true;
    for (const s of drawing.visible()) {
      const gomme = s.t === 'gomme';
      if (gomme ? vide || !(ink || s.l) : ink ? s.g !== undefined : !live.has(s)) continue;
      if (!horsChamp(s, m, W, H)) { drawStroke(ctx, s); vide = false; }
    }
    ctx.restore();
  }

  // La partie stable d'un trait en cours, en tuiles : on ne relit jamais le grand canvas, ce qui le recopierait à chaque image.
  const TUILE = 512;
  class Tuiles {
    constructor() { this.map = new Map(); this.libres = []; }
    reset() { this.libres.push(...this.map.values()); this.map.clear(); }
    sous({ x, y, w, h }, f) { if (w > 0 && h > 0) for (let Y = floor(y / TUILE); Y * TUILE < y + h; Y++) for (let X = floor(x / TUILE); X * TUILE < x + w; X++) f(X * TUILE, Y * TUILE, X + ',' + Y); }
    trace(cad, m, draw) {
      this.sous(cad, (X, Y, id) => {
        let c = this.map.get(id);
        if (!c) {
          this.map.set(id, c = this.libres.pop() || document.createElement('canvas'));
          if (c.width !== TUILE) c.width = c.height = TUILE; else { const g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, TUILE, TUILE); }
        }
        const g = c.getContext('2d'); g.setTransform(m.k, 0, 0, m.k, m.x - X, m.y - Y); draw(g);
      });
    }
    pose(ctx, cad) {
      this.sous(cad, (X, Y, id) => {
        const c = this.map.get(id); if (!c) return;
        const x = max(X, cad.x), y = max(Y, cad.y), w = min(X + TUILE, cad.x + cad.w) - x, h = min(Y + TUILE, cad.y + cad.h) - y;
        ctx.drawImage(c, x - X, y - Y, w, h, x, y, w, h);
      });
    }
  }
  const union = (a, b) => { if (!a || !b) return a || b; const x = min(a.x, b.x), y = min(a.y, b.y); return { x, y, w: max(a.x + a.w, b.x + b.w) - x, h: max(a.y + a.h, b.y + b.h) - y }; };

  // Le trait en cours. Les parties stables s'ajoutent une fois pour toutes ; seul le bout provisoire est refait, dans son petit rectangle.
  function createLive({ ink, lines, live }) {
    let s, m, b, C, saisie, tip, raf = 0, faits, F, teinte, dernier, css, bec, copie, copier, dessus, pret;
    const tuiles = new Tuiles(), g2 = cv => { const g = cv.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; return g; };
    const cadre = (T, r) => {      // rectangle en pixels entiers autour d'échantillons, dans le canvas
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const a of T) { x0 = min(x0, a.x); x1 = max(x1, a.x); y0 = min(y0, a.y); y1 = max(y1, a.y); }
      const X = clamp(floor((x0 - r) * m.k + m.x) - 2, 0, live.width), Y = clamp(floor((y0 - r) * m.k + m.y) - 2, 0, live.height);
      return { x: X, y: Y, w: clamp(ceil((x1 + r) * m.k + m.x) + 2, 0, live.width) - X, h: clamp(ceil((y1 + r) * m.k + m.y) + 2, 0, live.height) - Y };
    };

    // loupe : le trait sera montré par peek(). La gomme garde alors une copie de ce qu'elle va effacer. haut : le trait passe au-dessus de lines.
    function begin(step, vue, loupe, haut) {
      if (s) cancel();
      s = step; m = { ...vue }; b = rendu(s); pret = null; dessus = !!haut;
      css = m.k * (live.clientWidth || live.width) / live.width;      // px CSS par unité
      saisie = Saisie(s, css); tip = null; faits = 0; C = courbe(s, m.k);
      dernier = bec = null; tuiles.reset(); copier = !!loupe && s.t === 'gomme';
      if (copier) {
        copie ||= document.createElement('canvas'); if (copie.width !== ink.width || copie.height !== ink.height) { copie.width = ink.width; copie.height = ink.height; }
        const g = g2(copie); g.clearRect(0, 0, copie.width, copie.height); g.drawImage(ink, 0, 0); if (s.l) g.drawImage(lines, 0, 0);
      }
      if (s.t !== 'gomme') { net(); live.style.opacity = (s.o ?? 1) * (b.a || 1); }
      if (b.champ) {
        const c = maille(s, m.k); F ||= new Champ(); F.reset(c, 0, 0, ceil(live.width / c), ceil(live.height / c)); teinte = matiere(s, m.k);
      }
      plan();
    }
    const net = () => { g2(live).clearRect(0, 0, live.width, live.height); };
    const plan = () => { raf ||= requestAnimationFrame(image); };

    function extend(points) {
      if (!s) return;
      for (const pt of points) { saisie.prend(pt); tip = { x: pt.x, y: pt.y }; }
      plan();
    }

    function image() {
      raf = 0; if (!s?.p.length) return;
      const n = s.p.length / 2; C.grow(saisie.sur);
      if (s.t === 'gomme') return efface();
      const bout = C.tail(n, tip && saisie.ecart(tip.x, tip.y) > 0.01 ? tip : null);
      if (b.champ) champDirect(bout); else direct(bout);
    }

    // La gomme ne peut pas revenir en arrière : elle suit le trait filtré jusqu'au doigt, mais pas sa position brute, et repasse sur le bout provisoire.
    function efface() {
      const S = C.out.slice(faits).concat(C.tail(s.p.length / 2)); if (S.length < 2 && C.out.length > 1) return;
      for (const cv of s.l ? [ink, lines] : [ink]) {
        const g = g2(cv); g.save(); g.setTransform(m.k, 0, 0, m.k, m.x, m.y); g.globalCompositeOperation = 'destination-out'; g.fillStyle = g.strokeStyle = '#000';
        plein(g, s, S, 0, S.length - 1); g.restore();
      }
      if (copier) tuiles.trace(cadre(S, s.w / 2), m, g => { g.fillStyle = g.strokeStyle = '#000'; plein(g, s, S, 0, S.length - 1); });
      faits = C.out.length - 1;
    }

    function direct(bout) {
      const S = C.out, total = (bout.at(-1) || S.at(-1)).l, r = reach1(); let fin = S.length - 1, sale = dernier;
      if (b.draw === ruban) { const T = effile(s), marge = total < T / 0.45 + 4 / m.k ? Infinity : T + 4 / m.k; while (fin > faits && S[fin].l > total - marge) fin--; }
      const trace = (g, L, i, j) => { g.fillStyle = g.strokeStyle = s.c || '#000'; b.draw(g, s, L, i, j, total, m.k); };
      // On ne fixe le stable que par morceaux assez longs : des jonctions trop serrées épaissiraient les bords.
      if (fin > faits && (fin - faits >= 24 || (S[fin].l - S[faits].l) * m.k > 256)) {
        const cad = cadre(S.slice(faits, fin + 1), r), de = faits; tuiles.trace(cad, m, g => trace(g, S, de, fin)); sale = union(sale, cad); faits = fin;
      }
      const T = S.slice(faits).concat(bout), g = g2(live);
      if (sale) { g.clearRect(sale.x, sale.y, sale.w, sale.h); tuiles.pose(g, sale); }
      bec = { T, total }; dernier = cadre(T, r); g.save(); g.setTransform(m.k, 0, 0, m.k, m.x, m.y); trace(g, T, 0, T.length - 1); g.restore();
    }
    const reach1 = () => s.w / 2 * (b.r || 1) * (b.f ? 1.25 : 1);

    const recule = () => { if (!dernier) return; const [x0, y0, x1, y1] = dernier.r, w = x1 - x0; for (let y = y0; y < y1; y++) F.buf.set(dernier.v.subarray((y - y0) * w, (y - y0 + 1) * w), y * F.w + x0); };
    // Au lever, le champ du direct est complété : pose() n'a plus qu'à le mettre en couleur.
    function acheve(bout) { recule(); const L = C.out.slice(faits).concat(bout); F.trace(L, 0, L.length - 1, m, s.w / 2 * (b.r || 1)); }
    // Pose dans ctx le trait que end() vient de rendre, comme le ferait drawStroke, sans tout recalculer.
    function pose(ctx, step) {
      ctx.setTransform(m.k, 0, 0, m.k, m.x, m.y); if (pret !== step) return drawStroke(ctx, step);
      const z = zone(ctx, step, m, F.c); if (z.w <= 0 || z.h <= 0) return;
      ctx.save(); ctx.globalAlpha *= (step.o ?? 1) * (b.a || 1); etale(ctx, F, teinte, m, [z.x, z.y, z.x + z.w, z.y + z.h]); ctx.restore();
    }

    function champDirect(bout) {
      const S = C.out, R = s.w / 2 * (b.r || 1), c = F.c, neuf = S.slice(faits), T = [S.at(-1), ...bout];
      const cases = L => { const r = cadre(L, reach1()); return [max(0, floor(r.x / c) - 1), max(0, floor(r.y / c) - 1), min(F.w, ceil((r.x + r.w) / c) + 1), min(F.h, ceil((r.y + r.h) / c) + 1)]; };
      const sale = cases(neuf.concat(bout));
      if (dernier) {
        recule(); const [x0, y0, x1, y1] = dernier.r;
        sale[0] = min(sale[0], x0); sale[1] = min(sale[1], y0); sale[2] = max(sale[2], x1); sale[3] = max(sale[3], y1);
      }
      if (neuf.length > 1 || S.length === 1) F.trace(neuf, 0, neuf.length - 1, m, R);
      faits = S.length - 1;
      const r = cases(T), w = max(0, r[2] - r[0]), h = max(0, r[3] - r[1]), v = new Uint16Array(w * h);
      for (let y = 0; y < h; y++) { const i = (r[1] + y) * F.w + r[0]; v.set(F.buf.subarray(i, i + w), y * w); }
      dernier = w && h ? { r, v } : null;
      if (bout.length) F.trace(T, 0, T.length - 1, m, R);
      const [x0, y0, x1, y1] = sale, g = g2(live); if (x1 <= x0 || y1 <= y0) return;
      if (c === 1) return F.couleur(g, x0, y0, x0, y0, x1, y1, teinte, m);
      // On recolorie le rectangle sali, avec une case de marge pour que l'agrandissement se raccorde.
      const a = max(0, x0 - 1), e = max(0, y0 - 1), W = min(F.w, x1 + 1) - a, H = min(F.h, y1 + 1) - e, feuille = tampon(W + 2, H + 2), q = feuille.getContext('2d');
      q.clearRect(0, 0, W + 2, H + 2); F.couleur(q, 0, 0, a, e, a + W, e + H, teinte, m);
      g.save(); g.beginPath(); g.rect(x0 * c, y0 * c, (x1 - x0) * c, (y1 - y0) * c); g.clip();
      g.clearRect(x0 * c, y0 * c, (x1 - x0) * c, (y1 - y0) * c); g.drawImage(feuille, 0, 0, W, H, a * c, e * c, W * c, H * c); g.restore();
    }

    // Pour la loupe : ce qu'on voit dans le carré de côté w à partir de (x, y), en pixels entiers du canvas, agrandi z fois dans g (repère neutre).
    // Le canvas du trait en cours n'est jamais relu (le navigateur le recopierait en entier) : on repart des tuiles et du bout.
    function peek(g, x, y, w, z) {
      const X = clamp(x, 0, live.width), Y = clamp(y, 0, live.height), W = clamp(x + w, 0, live.width) - X, H = clamp(y + w, 0, live.height) - Y; if (W <= 0 || H <= 0) return;
      const pose = (g, cv) => g.drawImage(cv, X, Y, W, H, (X - x) * z, (Y - y) * z, W * z, H * z), N = ceil(w * z);
      const feuille = draw => {      // un petit calque, pour que le trait reste transparent d'un seul tenant
        const c = tampon(N, N), q = c.getContext('2d'); q.save(); q.setTransform(1, 0, 0, 1, 0, 0); q.clearRect(0, 0, N, N); q.beginPath(); q.rect(0, 0, N, N); q.clip(); draw(q); q.restore(); g.drawImage(c, 0, 0, N, N, 0, 0, N, N);
      };
      const tuile = q => { q.setTransform(z, 0, 0, z, -x * z, -y * z); tuiles.pose(q, { x: X, y: Y, w: W, h: H }); };
      if (copier && s) {
        feuille(q => { pose(q, copie); q.globalCompositeOperation = 'destination-out'; tuile(q); });
        if (!s.l) pose(g, lines);
        return;
      }
      pose(g, ink); if (dessus) pose(g, lines);
      if (s && s.t !== 'gomme') {
        g.save(); g.globalAlpha = (s.o ?? 1) * (b.a || 1);
        if (b.champ) {
          const c = F.c, a = max(0, floor(X / c) - 1), e = max(0, floor(Y / c) - 1), A = min(F.w, ceil((X + W) / c) + 1), E = min(F.h, ceil((Y + H) / c) + 1), cv = tampon(A - a + 2, E - e + 2), q = cv.getContext('2d');
          q.setTransform(1, 0, 0, 1, 0, 0); q.clearRect(0, 0, A - a + 2, E - e + 2); F.couleur(q, 0, 0, a, e, A, E, teinte, m);
          g.drawImage(cv, 0, 0, A - a, E - e, (a * c - x) * z, (e * c - y) * z, (A - a) * c * z, (E - e) * c * z);
        } else if (bec) feuille(q => {
          tuile(q); q.setTransform(m.k * z, 0, 0, m.k * z, (m.x - x) * z, (m.y - y) * z);
          q.fillStyle = q.strokeStyle = s.c || '#000'; b.draw(q, s, bec.T, 0, bec.T.length - 1, bec.total, m.k * z);
        });
        g.restore();
      }
      if (!dessus) pose(g, lines);
    }

    function stop() { cancelAnimationFrame(raf); raf = 0; if (s && s.t !== 'gomme') { net(); live.style.opacity = ''; } s = null; dernier = null; }
    function end() {
      if (!s) return null;
      if (tip) { saisie.ajoute(tip.x, tip.y, 0.3 / css); tip = null; }
      if (s.t === 'gomme' && s.p.length) { C.grow(s.p.length / 2); efface(); }
      if (b.champ && s.p.length) { const n = s.p.length / 2; C.grow(n); acheve(C.tail(n)); pret = s; }
      const r = s; stop(); return r.p.length ? r : null;
    }
    function cancel() { stop(); }
    return { begin, extend, end, cancel, pose, peek };
  }

  function fit(w, h, maxW, maxH) {
    const scale = Math.min(maxW / w, maxH / h);
    return { w: w * scale, h: h * scale, scale };
  }

  // Longueur d'une suite de points, et la même suite en n points régulièrement espacés.
  const pathLength = p => { let l = 0; for (let i = 2; i < p.length; i += 2) l += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); return l; };
  function resample(p, n) {
    const step = pathLength(p) / (n - 1), out = [p[0], p[1]];
    if (!step) return out;
    let next = step, done = 0;
    for (let i = 2; i < p.length; i += 2) {
      const l = Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
      for (; l && next <= done + l + 1e-9; next += step) {
        const k = (next - done) / l;
        out.push(p[i - 2] + (p[i] - p[i - 2]) * k, p[i - 1] + (p[i + 1] - p[i - 1]) * k);
      }
      done += l;
    }
    return out;
  }

  // Note sur 100 : écart moyen entre le trait et son guide, dans le repère 100×100 du modèle.
  // Mesuré dans les deux sens (tout le guide est couvert, rien ne dépasse), donc sans sens de tracé imposé.
  const PASS = 40;
  function score(user, guide) {
    const pts = p => [resample(p, 64), resample(p, 256)];          // points mesurés, ligne de référence
    const [a, A] = pts(user), [b, B] = pts(guide);
    const gap = (p, q) => {
      let sum = 0;
      for (let i = 0; i < p.length; i += 2) {
        let best = Infinity;
        for (let j = 0; j < q.length; j += 2) best = Math.min(best, Math.hypot(p[i] - q[j], p[i + 1] - q[j + 1]));
        sum += best;
      }
      return sum / (p.length / 2);
    };
    const lg = pathLength(guide), ratio = pathLength(user) / lg;
    let n = 100 - 14 * Math.max(0, Math.max(gap(a, B), gap(b, A)) - 0.1);
    if (lg > 20 && ratio < 0.7) n *= ratio / 0.7;     // trait incomplet (un petit rond peut n'être qu'un point)
    if (lg > 20 && ratio > 1.6) n *= 1.6 / ratio;     // gribouillage
    return Math.round(Math.min(100, Math.max(0, n)));
  }
  const stars = n => n >= 85 ? 3 : n >= 65 ? 2 : 1;

  const api = { score, stars, PASS, resample, Drawing, drawStroke, extendStroke, fit, BRUSHES, paint, horsChamp, createLive, Filtre, Saisie, Courbe, arcenciel };
  if (typeof module !== 'undefined') module.exports = api; else root.Engine = api;
})(this);
