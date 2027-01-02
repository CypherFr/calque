// Les petites fêtes : un éclat quand une forme se remplit, des étoiles et des confettis de papier à la fin.
// Rien ne capte le doigt, tout s'enlève tout seul. Avec « Réduire les animations », les étoiles sont là mais rien ne bouge.
//   Fete.forme(scene, { x, y, couleur })     x, y en px CSS dans la scène (le centre de la forme)
//   Fete.acheve(scene, etoiles)              la dernière forme vient de se remplir : trois étoiles au-dessus du dessin, et quelques confettis
//   Fete.range()                             enlève tout de suite ce que acheve a posé, pour dessiner
//   Fete.fini(conteneur, etoiles)            anime les .star du conteneur, ou en ajoute une rangée s'il n'y en a pas ; 0 étoile : quelques confettis
//   Fete.rangee(n)                           le HTML de trois étoiles, dont n pleines
(function (root) {
  const SVG = 'http://www.w3.org/2000/svg', ECLAT = 400, CHUTE = 3200;
  // Des papiers découpés qui se voient sur la table rose comme sur la sombre : pas de rose.
  const PAPIERS = ['#ffffff', '#ffc914', '#1d43d8', '#35b558', '#16b1c0', '#ff861c', '#7a3dc2'];
  const calme = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const etoile = on => `<svg class="star${on ? ' on' : ''}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.7 5.7 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3 1.2-6.2L3 9.5l6.3-.8z"/></svg>`;
  const rangee = n => [1, 2, 3].map(i => etoile(i <= n)).join('');
  // Une couleur trop pâle pour se voir sur la feuille est remplacée par l'encre.
  const visible = c => { const [r, v, b] = [1, 3, 5].map(i => parseInt(String(c).slice(i, i + 2), 16)); return r * .3 + v * .59 + b * .11 < 205 ? c : '#4a0a24'; };

  let eclat = null;
  function forme(scene, { x, y, couleur = '#ffc914' }) {
    eclat?.remove(); eclat = null; if (calme()) return;
    const s = eclat = document.createElementNS(SVG, 'svg'), de = Math.random() * 40, traits = Array.from({ length: 8 }, (_, i) => `<path d="M0 -17V-${i % 2 ? 23 : 28}" transform="rotate(${de + i * 45})"/>`).join('');
    s.setAttribute('class', 'fete-eclat'); s.setAttribute('viewBox', '-32 -32 64 64'); s.setAttribute('aria-hidden', 'true');
    s.style.left = x + 'px'; s.style.top = y + 'px'; s.innerHTML = `<g stroke="#fff" stroke-width="6.5">${traits}</g><g stroke="${visible(couleur)}" stroke-width="3.2">${traits}</g>`;
    scene.append(s); setTimeout(() => s.remove(), ECLAT);
  }

  let arret = null, bravo = null, pause = 0;
  function range() { clearTimeout(pause); bravo?.remove(); if (bravo) arret?.(); bravo = null; }
  function acheve(scene, etoiles) {
    range(); bravo = document.createElement('div'); bravo.className = 'fete-bravo'; bravo.setAttribute('role', 'img'); bravo.setAttribute('aria-label', `Bravo, ${etoiles} étoile${etoiles > 1 ? 's' : ''} sur 3`);
    bravo.innerHTML = rangee(etoiles); [...bravo.children].forEach((e, i) => { e.style.setProperty('--i', i); e.classList.add('fete-etoile'); });
    scene.append(bravo); if (!calme()) confettis(scene, 34); pause = setTimeout(() => { bravo?.remove(); bravo = null; }, 2600);
  }
  function fini(conteneur, etoiles = 0) {
    range(); arret?.(); conteneur.querySelector('.fete-rangee')?.remove();
    let etoilees = [...conteneur.querySelectorAll('.star')];
    if (!etoilees.length && etoiles > 0) {
      const r = document.createElement('div'); r.className = 'fete-rangee'; r.setAttribute('role', 'img'); r.setAttribute('aria-label', `${etoiles} étoile${etoiles > 1 ? 's' : ''} sur 3`);
      r.innerHTML = rangee(etoiles); conteneur.prepend(r); etoilees = [...r.children];
    }
    // Elles se posent l'une après l'autre, au rythme de Sons.fini.
    etoilees.forEach((e, i) => { e.classList.remove('fete-etoile'); void e.getBoundingClientRect(); e.style.setProperty('--i', i); e.classList.add('fete-etoile'); });
    if (!calme()) confettis(conteneur, [26, 40, 64, 96][Math.max(0, Math.min(3, etoiles | 0))]);
  }

  function confettis(conteneur, n) {
    const c = document.createElement('canvas'), g = c.getContext('2d'), r = Math.min(2, devicePixelRatio || 1), W = innerWidth, H = innerHeight, hasard = (a, b) => a + Math.random() * (b - a);
    c.className = 'fete-confettis'; c.setAttribute('aria-hidden', 'true'); c.width = Math.round(W * r); c.height = Math.round(H * r); conteneur.append(c);
    // Deux poignées lancées des coins du bas ; chaque papier est un quadrilatère coupé aux ciseaux, jamais tout à fait droit.
    const elan = Math.sqrt(2 * 900 * H), bouts = Array.from({ length: n }, (_, i) => {
      const a = i % 2 ? 1 : -1, l = hasard(7, 12), h = hasard(5, 9), j = () => hasard(-1.6, 1.6);
      return { x: a < 0 ? -10 : W + 10, y: H * hasard(.75, 1), vx: -a * hasard(.1, 1.05) * W * .95, vy: -elan * hasard(.55, .95), a: hasard(0, 6), va: hasard(-5, 5), b: hasard(0, 6), vb: hasard(5, 11), t: hasard(0, .25),
        c: PAPIERS[i % PAPIERS.length], coins: [[-l + j(), -h + j()], [l + j(), -h + j()], [l + j(), h + j()], [-l + j(), h + j()]].map(p => p.map(v => v * .62)) };
    });
    let avant = performance.now(), age = 0, raf = 0;
    const fin = arret = () => { cancelAnimationFrame(raf); c.remove(); c.width = 0; if (arret === fin) arret = null; };
    const image = t => {
      const dt = Math.min(.034, (t - avant) / 1000); avant = t; age += Math.max(0, dt) * 1000;
      if (age > CHUTE || !c.isConnected || !c.clientWidth) return fin();                // l'écran a changé : on range
      g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, W, H); g.globalAlpha = Math.min(1, (CHUTE - age) / 500);
      for (const p of bouts) {
        if ((p.t -= dt) > 0) continue;
        // Le papier freine vite dans l'air, puis descend en se balançant.
        p.vx *= 1 - 1.5 * dt; p.vy += 900 * dt; if (p.vy > 0) p.vy *= 1 - 3.4 * dt; p.a += p.va * dt; p.b += p.vb * dt; p.x += (p.vx + Math.sin(p.b * .6) * 34) * dt; p.y += p.vy * dt;
        if (p.y > H + 20) continue;
        const pli = Math.cos(p.b), co = Math.cos(p.a), si = Math.sin(p.a); g.beginPath();
        for (const [x, y] of p.coins) { const v = y * pli; g.lineTo(p.x + x * co - v * si, p.y + x * si + v * co); }
        g.closePath(); g.fillStyle = p.c; g.fill(); if (pli < 0) { g.fillStyle = '#4a0a2433'; g.fill(); }      // le dos du papier est à l'ombre
      }
      raf = requestAnimationFrame(image);
    };
    raf = requestAnimationFrame(image);
  }

  const api = { forme, fini, acheve, range, rangee, visible };
  if (typeof module !== 'undefined') module.exports = api; else root.Fete = api;
})(this);
