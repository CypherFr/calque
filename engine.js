// Moteur de dessin : une page logique de 1000 unités de large et une liste de traits.
// Un trait : { t: 'crayon' | 'feutre' | 'gomme', c: couleur, w: épaisseur, p: [x0, y0, x1, y1, …] }
// « Tout effacer » est une étape { t: 'vide' }, ce qui permet de l'annuler.
(function (root) {
  class Drawing {
    constructor(w, h) { this.w = w; this.h = h; this.steps = []; this.undone = []; this.free = false; }
    add(step) { this.steps.push(step); this.undone = []; }
    clear() { if (this.visible().length) this.add({ t: 'vide' }); }
    undo() { if (this.steps.length) this.undone.push(this.steps.pop()); }
    redo() { if (this.undone.length) this.steps.push(this.undone.pop()); }
    get canUndo() { return this.steps.length > 0; }
    get canRedo() { return this.undone.length > 0; }
    visible() { return this.steps.slice(this.steps.findLastIndex(s => s.t === 'vide') + 1); }
    get empty() { return !this.visible().some(s => s.t !== 'gomme'); }
    // Traits guidés : ils portent g (numéro du trait du modèle) et n (note).
    get guided() { return this.visible().filter(s => s.g !== undefined); }
    get average() { const g = this.guided; return g.length ? Math.round(g.reduce((a, s) => a + s.n, 0) / g.length) : 0; }
    toJSON() { return { w: this.w, h: this.h, s: this.steps, free: this.free }; }
    static from(o) {
      if (!o || !(o.w > 0) || !(o.h > 0) || !Array.isArray(o.s)) return null;
      const d = new Drawing(o.w, o.h); d.steps = o.s; d.free = !!o.free; return d;
    }
  }

  // Ajoute un point s'il s'éloigne assez du précédent.
  function extendStroke(s, x, y) {
    const n = s.p.length;
    if (Math.hypot(x - s.p[n - 2], y - s.p[n - 1]) < 1.5) return false;
    s.p.push(Math.round(x * 10) / 10, Math.round(y * 10) / 10);
    return true;
  }

  // Le grain du crayon : des pixels pleins ou vides, pour que les reprises ne foncent pas.
  const grains = {};
  function grain(ctx, color) {
    if (!grains[color]) {
      const N = 192, D = 3, cv = document.createElement('canvas'), g = cv.getContext('2d');
      cv.width = cv.height = N; g.fillStyle = color;
      let r = 7;
      for (let y = 0; y < N; y += D) for (let x = 0; x < N; x += D) {
        r = (r * 16807) % 2147483647;
        if (r % 100 > 26) g.fillRect(x, y, D, D);
      }
      grains[color] = cv;
    }
    return ctx.createPattern(grains[color], 'repeat');
  }

  function style(ctx, s) {
    ctx.globalCompositeOperation = s.t === 'gomme' ? 'destination-out' : 'source-over';
    ctx.strokeStyle = ctx.fillStyle = s.t === 'crayon' ? grain(ctx, s.c) : s.c;
    ctx.lineWidth = s.w; ctx.lineCap = ctx.lineJoin = 'round';
  }

  // Trace le trait entier, lissé par les milieux.
  function drawStroke(ctx, s) {
    const p = s.p, n = p.length / 2;
    ctx.save(); style(ctx, s); ctx.beginPath();
    if (n === 1) { ctx.arc(p[0], p[1], s.w / 2, 0, Math.PI * 2); ctx.fill(); ctx.restore(); return; }
    const mid = i => [(p[2 * i] + p[2 * i - 2]) / 2, (p[2 * i + 1] + p[2 * i - 1]) / 2];
    ctx.moveTo(p[0], p[1]);
    for (let i = 1; i < n; i++) ctx.quadraticCurveTo(p[2 * i - 2], p[2 * i - 1], ...mid(i));
    ctx.lineTo(p[2 * n - 2], p[2 * n - 1]);
    ctx.stroke(); ctx.restore();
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

  const api = { score, stars, PASS, resample, Drawing, drawStroke, extendStroke, fit };
  if (typeof module !== 'undefined') module.exports = api; else root.Engine = api;
})(this);
