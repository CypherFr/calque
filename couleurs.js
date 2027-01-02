// Les couleurs : la palette, et la couleur qui se choisit d'elle-même selon le modèle ou l'encre sous le doigt.
(function (root) {
  const PALETTE = [['Noir', '#1e1e24'], ['Marron', '#7d4a2b'], ['Beige', '#f0b58a'], ['Rouge', '#e2302b'], ['Orange', '#ff861c'], ['Jaune', '#ffc914'],
    ['Vert clair', '#7fc442'], ['Vert', '#1c8a4c'], ['Turquoise', '#16b1c0'], ['Bleu', '#1d43d8'], ['Violet', '#7a3dc2'], ['Rose', '#ff6cad'],
    ['Blanc', '#ffffff'], ['Gris clair', '#cdd2da'], ['Gris', '#747b8a'], ['Peau', '#ffdcc2'], ['Chocolat', '#4a2b1b'], ['Ocre', '#c47a08'],
    ['Bordeaux', '#8e1538'], ['Rose pâle', '#ffc2da'], ['Lilas', '#c6acf0'], ['Bleu ciel', '#a3dcf8'], ['Bleu nuit', '#16225e'], ['Vert sapin', '#0d5238']];

  // La couleur du i-ième élément d'un modèle.
  const trait = (model, i) => model.ink?.[i] ?? PALETTE[0][1];

  // La couleur à mettre au point (x, y) du modèle, dans son repère 100×100 : la forme la plus en avant gagne.
  const paths = {}; let ctx;
  function zone(model, x, y) {
    ctx ??= document.createElement('canvas').getContext('2d');
    return model.el?.findLast(e => e.f && ctx.isPointInPath(paths[e.d] ??= new Path2D(e.d), x, y))?.f ?? null;
  }
  // Une nuance plus foncée, pour ombrer ; une plus claire quand la couleur est déjà presque noire.
  function ombre(c) {
    const v = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), nuit = [43, 16, 74], clair = v[0] * .3 + v[1] * .59 + v[2] * .11 < 62;
    return '#' + v.map((a, i) => Math.round(clair ? a + (255 - a) * .22 : a * .84 + nuit[i] * .08).toString(16).padStart(2, '0')).join('');
  }

  // Le trait passe-t-il sous ce point ? Sa demi-largeur suit les facteurs f, s'il en a. Rend la longueur tracée jusque-là (au dernier passage), ou -1.
  function touche({ p, w, f }, x, y) {
    let l = 0, vu = -1;
    const half = (i, t) => w / 2 * (f ? f[i] + (f[Math.min(i + 1, f.length - 1)] - f[i]) * t : 1);
    for (let i = 0, last = p.length / 2 - 1; i <= last; i++) {
      const j = Math.min(i + 1, last), ax = p[2 * i], ay = p[2 * i + 1], dx = p[2 * j] - ax, dy = p[2 * j + 1] - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      const r = half(i, t), d = Math.hypot(ax + dx * t - x, ay + dy * t - y), L = Math.hypot(dx, dy);
      if (d <= r) vu = l + Math.min(L, L * t + Math.sqrt(r * r - d * d));      // le bout rond du trait avance d'un rayon : c'est le dernier passage qui se voit
      l += L;
    }
    return vu;
  }

  // La couleur d'un pas à cet endroit, ou null s'il n'y passe pas.
  function teinte(s, x, y) {
    const E = root.Engine || require('./engine.js'); for (const q of (s.h || []).toReversed()) { const c = !(q.z || []).some(e => touche(e, x, y) >= 0) && teinte(q, x, y); if (c) return c; }
    if (s[E.BORD] && !E.contient([s[E.BORD]], x, y)) return null;
    const l = s.p ? touche(s, x, y) : -1; if (l >= 0) return s.t === 'arcenciel' ? E.arcenciel(s.c, l) : s.c;      // l'arc-en-ciel change en route
    return s.r && E.contient(s.r, x, y, E.regle(s)) ? s.c : null;
  }
  // La couleur de l'encre visible au point (x, y) de la page : sur le calque le plus haut qui en a là, le dernier pas passé, si ce n'est pas une gomme.
  // Un dessin ancien a deux couches : les contours d'abord, puis le coloriage dessous.
  function encre(drawing, x, y) {
    const vus = drawing.visible().map(s => [s, teinte(s, x, y)]).filter(a => a[1]), haut = f => { const a = vus.findLast(([s]) => f(s)); return a && a[0].t !== 'gomme' ? a[1] : null; };
    if (drawing.ancien) return haut(s => s.t === 'gomme' ? s.l : s.g !== undefined) || haut(s => s.g === undefined);
    for (const { id, vu } of drawing.calques.toReversed()) { const c = vu && haut(s => (s.k || 0) === id); if (c) return c; }
    return null;
  }

  const api = { PALETTE, trait, zone, ombre, encre };
  if (typeof module !== 'undefined') module.exports = api; else root.Couleurs = api;
})(this);
