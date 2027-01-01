// Les couleurs : la palette, et la couleur qui se choisit d'elle-même selon le modèle ou l'encre sous le doigt.
(function (root) {
  const PALETTE = [['Noir', '#1e1e24'], ['Marron', '#7d4a2b'], ['Beige', '#f0b58a'], ['Rouge', '#e2302b'], ['Orange', '#ff861c'], ['Jaune', '#ffc914'],
    ['Vert clair', '#7fc442'], ['Vert', '#1c8a4c'], ['Turquoise', '#16b1c0'], ['Bleu', '#1d43d8'], ['Violet', '#7a3dc2'], ['Rose', '#ff6cad'],
    ['Blanc', '#ffffff'], ['Gris clair', '#cdd2da'], ['Gris', '#747b8a'], ['Peau', '#ffdcc2'], ['Chocolat', '#4a2b1b'], ['Ocre', '#c47a08'],
    ['Bordeaux', '#8e1538'], ['Rose pâle', '#ffc2da'], ['Lilas', '#c6acf0'], ['Bleu ciel', '#a3dcf8'], ['Bleu nuit', '#16225e'], ['Vert sapin', '#0d5238']];

  // La couleur du i-ième trait d'un modèle.
  const trait = (model, i) => model.ink?.[i] ?? PALETTE[0][1];

  // La couleur à mettre au point (x, y) du modèle, dans son repère 100×100 : la zone la plus en avant gagne.
  const paths = {}; let ctx;
  function zone(model, x, y) {
    ctx ??= document.createElement('canvas').getContext('2d');
    return model.zones?.findLast(([d]) => ctx.isPointInPath(paths[d] ??= new Path2D(d), x, y))?.[1] ?? null;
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

  // La couleur de l'encre visible au point (x, y) de la page : les contours d'abord, puis le coloriage dessous.
  // Dans chaque couche on remonte le temps : une gomme rencontrée avant un trait l'a effacé à cet endroit.
  function encre(drawing, x, y) {
    const teinte = s => s.t === 'arcenciel' ? (root.Engine || require('./engine.js')).arcenciel(s.c, touche(s, x, y)) : s.c;      // l'arc-en-ciel change en route
    const steps = drawing.visible().filter(s => touche(s, x, y) >= 0), alive = new Set(drawing.lines?.() ?? drawing.guided);
    const line = steps.findLast(s => alive.has(s) || (s.t === 'gomme' && s.l));
    if (line && line.t !== 'gomme') return teinte(line);
    const ink = steps.findLast(s => s.g === undefined);
    return ink && ink.t !== 'gomme' ? teinte(ink) : null;
  }

  const api = { PALETTE, trait, zone, encre };
  if (typeof module !== 'undefined') module.exports = api; else root.Couleurs = api;
})(this);
