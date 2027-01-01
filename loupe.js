// La loupe : un disque, dans un coin de la feuille, qui montre ce que le doigt cache. Ne connaît ni le dessin ni les gestes.
// Les positions sont en px CSS relatifs à la scène.
(function (root) {
  const ZOOM = 2, BORD = 10, SEUIL = 10;      // grossissement ; marge ; déplacement du doigt avant de paraître (px)

  // De quel côté se mettre ? On ne bouge que si le doigt approche du disque : pas d'aller-retour entre deux zones éloignées.
  // z : { w, h, d, top, left, right } (scène, diamètre, place prise par le HUD).
  function cote(actuel, p, z) {
    const libre = (z.w - z.left - z.right - 2 * z.d) / 2, jeu = Math.max(12, Math.min(50, libre - 8));
    if (p.y > z.top + z.d + jeu) return actuel;
    const pres = actuel === 'gauche' ? p.x < z.left + z.d + jeu : p.x > z.w - z.right - z.d - jeu;
    return pres ? (actuel === 'gauche' ? 'droite' : 'gauche') : actuel;
  }

  function create(stage) {
    const el = document.createElement('div'), cv = el.appendChild(document.createElement('canvas')), g = cv.getContext('2d');
    el.id = 'loupe'; el.setAttribute('aria-hidden', 'true'); stage.append(el);
    let z, p, depart, peindre, paru, ici = 'gauche', raf = 0, bulle = null;

    function place() {
      ici = cote(ici, p, z);
      el.style.transform = `translate(${ici === 'gauche' ? z.left : z.w - z.right - z.d}px,${z.top}px)`;
    }
    function image() {
      raf = 0; if (!p) return;
      place(); el.classList.add('on');
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
      const r = cv.width / z.d, point = peindre(g, p, cv.width, ZOOM) || {};
      // Un point cerclé, là où passe le trait ; un grand cercle pour la taille de la gomme.
      g.setTransform(r, 0, 0, r, z.d / 2 * r, z.d / 2 * r); g.lineWidth = 1.5;
      if (point.rayon) { g.strokeStyle = '#4a0a24'; g.beginPath(); g.arc(0, 0, point.rayon * ZOOM, 0, 7); g.stroke(); }
      g.fillStyle = '#fff'; g.beginPath(); g.arc(0, 0, 6, 0, 7); g.fill();
      g.fillStyle = '#4a0a24'; g.beginPath(); g.arc(0, 0, 4.8, 0, 7); g.fill();
      g.fillStyle = point.c || '#fff'; g.beginPath(); g.arc(0, 0, 3.2, 0, 7); g.fill();
    }
    return {
      // f(g, p, n, zoom) peint le contenu du canvas de n px de côté, centré sur p, et rend { c, rayon }. vue() est appelé quand elle paraît.
      start(point, insets, f, vue) {
        const w = stage.clientWidth, h = stage.clientHeight, d = Math.min(w, h) < 420 ? 110 : 150, n = Math.round(d * Math.min(3, devicePixelRatio || 1));
        z = { w, h, d, top: insets.top + BORD, left: Math.max(insets.left, BORD), right: Math.max(insets.right, BORD) };
        if (cv.width !== n || cv.height !== n) { cv.width = cv.height = n; el.style.width = el.style.height = d + 'px'; }
        p = depart = point; peindre = f; paru = vue; ici = 'gauche'; place();
      },
      move(point) {
        if (!p) return;
        p = point;
        if (depart && Math.hypot(p.x - depart.x, p.y - depart.y) < SEUIL) return;
        if (depart) { depart = null; paru?.(); }
        raf ||= requestAnimationFrame(image);
      },
      end() { p = null; cancelAnimationFrame(raf); raf = 0; el.classList.remove('on'); },
      // Une petite explication en bas de la feuille, quelques secondes. insets : la place prise par le HUD.
      dire(texte, insets) {
        bulle?.remove(); const b = bulle = document.createElement('p'); b.id = 'loupeTip'; b.textContent = texte; b.setAttribute('role', 'status'); b.style.bottom = insets.bottom + BORD + 'px'; b.style.left = Math.max(insets.left, BORD) + 'px'; stage.append(b);
        setTimeout(() => { b.remove(); if (bulle === b) bulle = null; }, 7000);
      },
      get parle() { return !!bulle; },
      taire() { bulle?.remove(); bulle = null; }
    };
  }

  const api = { create, cote };
  if (typeof module !== 'undefined') module.exports = api; else root.Loupe = api;
})(this);
