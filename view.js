// Vue et gestes : zoom et déplacement à deux doigts, touchers brefs, et qui a le droit de dessiner.
// La vue v = { k, x, y } est en px CSS relatifs à la scène : écran = page * k + (x, y).
// La feuille peut tourner (a, en radians) : c'est tout l'élément #paper qui pivote autour du milieu de la scène, assez grand pour en couvrir les coins.
// Tout le reste (noyau, app, moteur) travaille dans le repère de la feuille, droit ; seuls scene() et feuille() passent de l'un à l'autre.
// calc (géométrie) et noyau (machine à états) ne touchent pas au DOM ; create les branche sur la scène.
(function (root) {
  const MIN = 0.5, MAX = 40;       // zoom permis, par rapport à l'accueil
  const TOT = 250, COURT = 12;     // un 2e doigt posé avant TOT ms, ou sur un trait de moins de COURT px, lance le zoom
  const JEU = 3, BREF = 400;       // px ignorés avant de bouger la vue ; durée maximale d'un toucher bref (ms)
  const PAUME = 2000;              // après le stylet, un doigt seul ne dessine pas (ms)
  // La main de qui tient un stylet. REPOS : après le stylet, tout ce qui touche est la main, pas un zoom (ms). GROSSE : un contact de cette largeur est une main (px).
  // POSEE : un doigt immobile depuis ce temps est une main posée, le suivant dessine (ms). Un 2e contact n'est un doigt qui zoome que s'il bouge de BOUGE px,
  // au plus tard juste après que le premier en a tracé FRANC ; sinon c'est une main, et le trait continue.
  const REPOS = 500, GROSSE = 75, POSEE = 500, BOUGE = 8, FRANC = 40;
  const JOINT = 500;               // un doigt posé à côté de la feuille depuis moins longtemps que ça peut zoomer (ms) ; au-delà, c'est une main qui tient l'appareil
  const TOURNE = 0.16, DROIT = 0.13;      // on ne tourne qu'au-delà de 9° ; relâchée à moins de 7° d'un quart de tour, la feuille s'y cale
  const AIMANT = 0.1;              // relâché à moins de 10 % de l'accueil : on y retourne
  const entre = (a, n, b) => Math.max(a, Math.min(b, n));
  const ecart = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);

  /* ---------- Géométrie ---------- */
  const calc = {
    // Cadrage d'accueil : le rectangle de page centré dans la zone que le HUD laisse libre.
    // La taille de la feuille tournée de a qui couvre une scène W×H.
    etendue(W, H, a) { const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)); return s < 1e-9 ? { w: W, h: H } : { w: Math.ceil(W * c + H * s), h: Math.ceil(W * s + H * c) }; },
    // Un point de la scène (s : sa taille) dans la feuille (f : sa taille) tournée de a, et l'inverse. Leurs milieux se confondent.
    feuille(p, s, f, a) { const c = Math.cos(a), i = Math.sin(a), x = p.x - s.w / 2, y = p.y - s.h / 2; return a ? { x: f.w / 2 + x * c + y * i, y: f.h / 2 - x * i + y * c } : { x: p.x, y: p.y }; },
    scene(q, s, f, a) { const c = Math.cos(a), i = Math.sin(a), x = q.x - f.w / 2, y = q.y - f.h / 2; return a ? { x: s.w / 2 + x * c - y * i, y: s.h / 2 + x * i + y * c } : { x: q.x, y: q.y }; },
    // Le même cadrage pour la feuille tournée : même échelle d'accueil, le milieu de la zone libre à sa place.
    penche(c, a) {
      if (!a) return c; const f = calc.etendue(c.W, c.H, a), m = calc.feuille({ x: c.cx, y: c.cy }, { w: c.W, h: c.H }, f, a), { k } = c.home, l = Math.min(c.w, c.h);
      return { W: f.w, H: f.h, cx: m.x, cy: m.y, w: l, h: l, home: { k, x: m.x - (c.cx - c.home.x), y: m.y - (c.cy - c.home.y) } };
    },
    cadre(rect, W, H, { top = 0, right = 0, bottom = 0, left = 0 } = {}) {
      const w = Math.max(1, W - left - right), h = Math.max(1, H - top - bottom), cx = left + w / 2, cy = top + h / 2;
      const k = Math.min(w / rect.w, h / rect.h);
      return { W, H, cx, cy, w, h, home: { k, x: cx - (rect.x + rect.w / 2) * k, y: cy - (rect.y + rect.h / 2) * k } };
    },
    echelle: (k, c) => entre(MIN * c.home.k, k, MAX * c.home.k),
    // Le centre de la zone libre reste sur la feuille, c'est-à-dire sur tout ce que l'accueil montre.
    borne(v, c) {
      const k = calc.echelle(v.k, c), { home: a } = c;
      return {
        k,
        x: entre(c.cx - (c.W - a.x) / a.k * k, v.x, c.cx + a.x / a.k * k),
        y: entre(c.cy - (c.H - a.y) / a.k * k, v.y, c.cy + a.y / a.k * k)
      };
    },
    page: (v, x, y) => ({ x: (x - v.x) / v.k, y: (y - v.y) / v.k }),
    // La vue d'échelle k (bornée) qui met le point de page p sous le point d'écran (x, y).
    ancre(p, k, x, y, c) { k = calc.echelle(k, c); return calc.borne({ k, x: x - p.x * k, y: y - p.y * k }, c); },
    // Centre des doigts et distance moyenne à ce centre.
    prise(doigts) {
      const n = doigts.length, x = doigts.reduce((a, d) => a + d.x, 0) / n, y = doigts.reduce((a, d) => a + d.y, 0) / n;
      return { x, y, r: Math.max(12, doigts.reduce((a, d) => a + ecart(d, { x, y }), 0) / n) };
    },
    // Après un changement d'écran : même point de page au centre, même zoom relatif.
    suivre(v, c, neuf) {
      const p = calc.page(v, c.cx, c.cy); return calc.ancre(p, v.k / c.home.k * neuf.home.k, neuf.cx, neuf.cy, neuf);
    },
    // La vue la plus proche de v où le rectangle de page r se voit en entier dans la zone libre, à m px de ses bords : le même zoom s'il y tient, sinon juste assez réduit.
    montre(v, r, c, m = 0) {
      const w = Math.max(1, c.w - 2 * m), h = Math.max(1, c.h - 2 * m), k = Math.min(v.k, w / r.w, h / r.h), p = calc.page(v, c.cx, c.cy), x = c.cx - p.x * k, y = c.cy - p.y * k;
      const cale = (o, a, l, c0, z) => o + Math.max(0, c0 - z / 2 - (o + a * k)) - Math.max(0, o + (a + l) * k - c0 - z / 2);
      return k === v.k && cale(v.x, r.x, r.w, c.cx, w) === v.x && cale(v.y, r.y, r.h, c.cy, h) === v.y ? v : calc.borne({ k, x: cale(x, r.x, r.w, c.cx, w), y: cale(y, r.y, r.h, c.cy, h) }, c);
    },
    chez: (v, c) => Math.abs(v.k / c.home.k - 1) < 1e-3 && ecart(v, c.home) < 0.5,
    proche: (v, c) => Math.abs(v.k / c.home.k - 1) < AIMANT,
    // Étape s (0..1) entre deux vues, autour d'un point fixe.
    mixe(a, b, s) {
      const k = a.k * (b.k / a.k) ** s, u = Math.abs(b.k / a.k - 1) < 1e-6 ? s : (k - a.k) / (b.k - a.k);
      return { k, x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
    }
  };

  /* ---------- Machine à états ---------- */
  // Un pointeur : { id, type, x, y, t, pressure } en px de la scène et en ms. Son rôle :
  // 'trait' dessine ; 'doigt' peut zoomer ; 'mort' (geste interrompu) bloque le dessin jusqu'au lever ; 'paume' est ignoré.
  // env : { raf, stop, calme } (images d'animation et mouvement réduit).
  function noyau(h, env) {
    const pts = new Map();
    let c = calc.cadre({ x: 0, y: 0, w: 1, h: 1 }, 1, 1), v = { ...c.home }, pret = false;
    let stylet = -1e9, geste = null, prise = null, bouge = false, anim = null;
    const avec = role => [...pts.values()].filter(p => p.role === role);
    const trait = () => avec('trait')[0];
    const dit = (w, moving) => { v = w; bouge = moving; h.view({ ...v }, moving); };
    const point = (p, q) => ({ ...calc.page(v, q.x, q.y), pressure: q.pressure, t: q.t, type: p.type });

    function geler() { if (anim) { env.stop(anim.id); anim = null; } }
    // Termine tout de suite un mouvement en cours, avec le dernier appel à h.view.
    function fixer() {
      const but = anim?.but; geler();
      if (but || bouge) dit(but || v, false);
    }
    function aller(but, anime, duree = 200) {
      geler();
      if (!anime || env.calme()) return dit(but, false);
      const de = v; let t0 = null; anim = { but };
      const pas = t => {
        t0 ??= t; const s = Math.min(1, (t - t0) / duree);
        if (s === 1) return fixer();
        anim.id = env.raf(pas); dit(calc.mixe(de, but, 1 - (1 - s) ** 3), true);
      };
      anim.id = env.raf(pas);
    }
    function lacher(anime) {
      prise = null;
      if (bouge && calc.proche(v, c) && !calc.chez(v, c)) aller(c.home, anime); else fixer();
    }

    function commencer(p, sinon) {
      fixer(); p.role = h.start(point(p, p)) === false ? sinon : 'trait';
    }
    // Trait coupé par le système : gardé s'il est déjà tracé, oublié si ce n'est qu'un effleurement.
    function couper(p) { p.role = 'mort'; if (p.loin >= COURT) h.end(); else h.cancel(); }
    function saisir() {                                  // le nombre de doigts a changé
      const d = avec('doigt');
      if (d.length < 2) { if (prise) lacher(true); return; }
      geler();
      geste ??= { t: Math.min(...d.map(p => p.t0)), v: { ...v }, n: 0, loin: d.some(p => p.loin > COURT || p.joint), actif: false };
      geste.n = Math.max(geste.n, d.length);
      const q = calc.prise(d); prise = { p: calc.page(v, q.x, q.y), r: q.r, k: v.k };
    }
    // Un 2e contact attend qu'on sache ce que c'est. oui : deux doigts, le trait à peine commencé s'efface ; non : une main, qu'on oublie jusqu'à ce qu'elle se lève.
    function tranche(oui) {
      const q = avec('attend'), s = trait(); if (!q.length) return;
      if (!oui || !s) { for (const p of q) p.role = 'paume'; return; }
      const l = [s, ...q], ici = l.map(p => [p.x, p.y]); for (const p of l) { p.role = 'doigt'; [p.x, p.y] = p.de; } h.cancel(); saisir();      // le zoom part d'où étaient les doigts quand le 2e s'est posé
      l.forEach((p, i) => { [p.x, p.y] = ici[i]; }); if (l.some(p => p.loin > JEU)) { geste.actif = true; geste.loin ||= l.some(p => p.loin > COURT); suit(); }
    }
    function retirer(p, t) {
      pts.delete(p.id);
      if (p.role !== 'doigt' && p.role !== 'mort') return;
      saisir();
      if (!geste || avec('doigt').length || avec('mort').length) return;
      const g = geste; geste = null;
      if (g.loin || t - g.t > BREF || g.n > 3) return;
      if (g.actif) { fixer(); dit(g.v, false); }         // un toucher bref ne laisse pas la vue décalée
      if (g.n === 2) h.undo(); else h.redo();
    }

    function suit() {
      const q = calc.prise(avec('doigt')), w = calc.ancre(prise.p, prise.k * q.r / prise.r, q.x, q.y, c);
      if (w.k !== v.k || w.x !== v.x || w.y !== v.y) dit(w, true);
    }

    const api = {
      // joint : un doigt déjà posé à côté de la feuille. Il ne dessine pas, mais compte pour le zoom.
      down(e, joint) {
        if (pts.has(e.id)) api.cancel(e);
        if (joint) return void pts.set(e.id, { ...e, t0: e.t, x0: e.x, y0: e.y, loin: 0, joint, role: 'doigt' });
        const p = { ...e, t0: e.t, x0: e.x, y0: e.y, loin: 0, role: 'paume' }, s = trait();
        if (e.type === 'pen') {
          stylet = e.t; if (s?.type === 'pen') return;
          if (s) h.cancel();
          for (const q of pts.values()) q.role = 'paume';
          if (prise) {                                   // la paume s'était prise pour deux doigts
            lacher(false); if (geste.actif && e.t - geste.t < BREF) dit(geste.v, false);
          }
          geste = null; pts.set(e.id, p); commencer(p, 'paume');
        } else if (e.type !== 'touch') {
          const libre = ![...pts.values()].some(q => q.role !== 'paume');
          pts.set(e.id, p); if (libre) commencer(p, 'paume');
        } else if (s) {
          const age = e.t - s.t0, autre = avec('attend').length; pts.set(e.id, p); if (s.type !== 'touch') return;
          if (!autre && s.loin < COURT && (s.taille >= GROSSE && !(p.taille >= GROSSE) || age >= POSEE)) { s.role = 'paume'; h.cancel(); return commencer(p, 'doigt'); }      // la main était là avant le stylet
          if (age >= TOT && s.loin >= COURT || p.taille >= GROSSE) return;
          p.role = 'attend'; p.de = [p.x, p.y]; if (!autre) { s.de = [s.x, s.y]; s.franc = 0; } if (autre) tranche(true);
        } else if (e.t - stylet < REPOS || stylet > 0 && p.taille >= GROSSE) pts.set(e.id, p);
        else {
          const libre = ![...pts.values()].some(q => q.role !== 'paume') && e.t - stylet >= PAUME;
          pts.set(e.id, p); p.role = 'doigt';
          if (libre) commencer(p, 'doigt'); else saisir();
        }
      },
      // suite : les positions intermédiaires de cet événement, la dernière comprise.
      move(e, suite = [e]) {
        if (e.type === 'pen') stylet = e.t;              // même en survol
        const p = pts.get(e.id); if (!p) return;
        p.x = e.x; p.y = e.y; if (e.pressure !== undefined) p.pressure = e.pressure;
        for (const q of suite) p.loin = Math.max(p.loin, Math.hypot(q.x - p.x0, q.y - p.y0));
        if (p.role === 'attend' && p.loin > BOUGE) {
          const s = trait(); if (!avec('paume').length) tranche(true);
          else if (s && s.loin >= COURT) tranche(false);
          else { if (s) { s.role = 'paume'; h.cancel(); } fixer(); p.role = h.start(point(p, { ...p, x: p.x0, y: p.y0 })) === false ? 'doigt' : 'trait'; }      // une main est déjà posée : pas de zoom, c'est celui qui bouge qui dessine
        }
        if (p.role === 'trait') { if (p.loin >= FRANC && avec('attend').length) { p.franc ||= e.t; if (e.t - p.franc >= 60) tranche(false); } return h.move(suite.map(q => point(p, q))); }
        if (p.role !== 'doigt' || !prise) return;
        if (p.loin > JEU) geste.actif = true;
        if (p.loin > COURT) geste.loin = true;
        if (geste.actif) suit();
      },
      // La feuille a tourné sous les doigts : leurs nouvelles places, d'un coup.
      poses(l) { if (!prise) return; for (const q of l) { const p = pts.get(q.id); if (p) { p.x = q.x; p.y = q.y; } } geste.actif = geste.loin = true; suit(); },
      get hesite() { return avec('attend').length ? [...pts.values()].filter(p => p.role === 'trait' || p.role === 'attend').map(p => p.id) : []; },
      get doigts() { return prise ? avec('doigt').map(p => p.id) : []; },
      // Un autre cadrage, avec la vue qui lui correspond : rien ne bouge à l'écran.
      recadre(neuf, w) { geler(); c = neuf; v = calc.borne(w, c); bouge = false; },
      up(e) {
        if (e.type === 'pen') stylet = e.t;
        const p = pts.get(e.id); if (!p) return;
        if (p.role === 'trait' || p.role === 'attend') tranche(trait()?.loin < COURT);      // un toucher à deux doigts
        if (p.role === 'trait') {
          if (e.x !== p.x || e.y !== p.y) h.move([point(p, { ...e, pressure: p.pressure })]);
          pts.delete(e.id); h.end();
        } else retirer(p, e.t);
      },
      cancel(e) {
        if (e.type === 'pen') stylet = Math.max(stylet, e.t);
        const p = pts.get(e.id); if (!p) return;
        if (p.role === 'trait' || p.role === 'attend') tranche(false);
        if (p.role === 'trait') couper(p);
        if (geste) geste.loin = true;
        retirer(p, e.t);
      },
      // L'écran change sous les doigts : on termine proprement et on attend qu'ils se lèvent.
      interrompre() {
        const s = trait(); tranche(false); if (s) couper(s);
        for (const p of pts.values()) if (p.role === 'doigt') p.role = 'mort';
        if (geste) geste.loin = true;
        lacher(false);
      },
      // Pointeurs dont le lever s'est perdu (par défaut, tous).
      oublier(garde = () => false) { for (const p of [...pts.values()]) if (!garde(p)) api.cancel({ ...p, t: p.t0 }); },
      get occupe() { return !!trait() || !!prise; },
      get vide() { return !pts.size; },
      connait: id => pts.has(id),

      // anime : la vue rejoint son nouveau cadrage en douceur.
      setHome(rect, W, H, insets, anime, a = 0) {
        const neuf = calc.penche(calc.cadre(rect, W, H, insets), a);
        if (pret && ['W', 'H', 'cx', 'cy'].every(i => neuf[i] === c[i]) && ['k', 'x', 'y'].every(i => neuf.home[i] === c.home[i])) return;
        if (pret) { api.interrompre(); fixer(); }
        const w = !pret || calc.chez(v, c) ? { ...neuf.home } : calc.suivre(v, c, neuf);
        anime &&= pret; c = neuf; pret = true; aller(w, anime, 350);
      },
      // Fait voir un rectangle de la page, en bougeant le moins possible.
      montre(rect, marge) { if (api.occupe) return; fixer(); const w = calc.montre(v, rect, c, marge); if (w !== v) aller(w, true, 350); return { ...w }; },
      // Met le point de page p au milieu de la zone libre, à l'échelle k.
      centre(p, k) { if (api.occupe) return; fixer(); const w = calc.ancre(p, k, c.cx, c.cy, c); aller(w, true, 450); return { ...w }; },
      reset(anime) {
        if (api.occupe) api.interrompre();
        fixer(); if (!calc.chez(v, c)) aller({ ...c.home }, anime);
      },
      get but() { return { ...(anim?.but || v) }; },      // la vue où l'on va
      zoomAt(f, x = c.cx, y = c.cy) {
        if (api.occupe) api.interrompre();
        fixer(); dit(calc.ancre(calc.page(v, x, y), v.k * f, x, y, c), false);
      },
      // Molette et trackpad : des petits pas, puis poser() quand ça s'arrête.
      pas(dx, dy, f, x, y) {
        if (api.occupe) return;
        geler();
        const p = calc.page(v, x, y); dit(calc.ancre(p, v.k * f, x + dx, y + dy, c), true);
      },
      poser(aimant) { if (!api.occupe && !anim) aimant ? lacher(true) : fixer(); },
      get v() { return { ...v }; },
      get zoom() { return v.k / c.home.k; },
      get home() { return calc.chez(v, c); }
    };
    return api;
  }

  /* ---------- Branchement sur la page ---------- */
  // bord : l'élément autour de la feuille, où se trouvent les barres et la trousse.
  function create(stage, h, bord) {
    const n = noyau(h, { raf: f => requestAnimationFrame(f), stop: i => cancelAnimationFrame(i), calme: () => matchMedia('(prefers-reduced-motion: reduce)').matches });
    const fin = new AbortController(), cadreur = new ResizeObserver(() => taille());
    let boite = mesure(), minuteur = 0, zoome = false, pincement = null, leve = 0;
    // a : l'angle de la feuille, f : sa taille. bruts : les doigts, dans la scène. tour : la rotation en cours. vu : le dernier cadrage demandé.
    let a = 0, f = { w: boite.w, h: boite.h }, tour = null, vu = null; const bruts = new Map, feuille = stage.querySelector('#paper') || stage;
    const sur = (cible, types, f) => { for (const t of types.split(' ')) cible.addEventListener(t, f, { passive: false, signal: fin.signal }); };
    function mesure() { const r = stage.getBoundingClientRect(); return { x: r.left + stage.clientLeft, y: r.top + stage.clientTop, w: stage.clientWidth, h: stage.clientHeight }; }
    function taille() {
      const b = mesure(); if (b.w !== boite.w || b.h !== boite.h) n.interrompre();
      boite = b;
    }
    const lis = e => { const p = { x: e.clientX - boite.x, y: e.clientY - boite.y }; if (e.pointerType === 'touch') bruts.set(e.pointerId, p); return { id: e.pointerId, type: e.pointerType, ...calc.feuille(p, boite, f, a), pressure: e.pressure, taille: Math.max(e.width || 0, e.height || 0), t: e.timeStamp }; };
    // Deux doigts qui pivotent font pivoter la feuille, passé un petit angle pour ne pas gêner le zoom. Pendant le geste elle garde sa taille ; elle couvre de nouveau toute la scène au lever.
    let depart = null;      // l'angle des deux doigts quand le 2e s'est posé, le temps de savoir si c'en est un
    function part() { const l = n.hesite; if (l.length !== 2) return; const [p, q] = l.map(id => bruts.get(id)); if (p && q) depart = { id: l.join(), dir: Math.atan2(q.y - p.y, q.x - p.x) }; }
    function pivote() {
      const l = n.doigts.map(id => [id, bruts.get(id)]).filter(q => q[1]); if (l.length < 2) return void (tour = null);
      const [[i, p], [j, q]] = l, dir = Math.atan2(q.y - p.y, q.x - p.x), id = i + ',' + j; if (tour?.id !== id) { tour = { id, dir: depart?.id === id ? depart.dir : dir, a, actif: false }; depart = null; }
      const ecarte = Math.atan2(Math.sin(dir - tour.dir), Math.cos(dir - tour.dir)); if (!tour.actif) { if (Math.abs(ecarte) < TOURNE || ecart(p, q) < 50) return; tour.actif = true; tour.dir += Math.sign(ecarte) * TOURNE; }
      a = entier(tour.a + dir - tour.dir); incline(); n.poses(l.map(([id, p]) => ({ id, ...calc.feuille(p, boite, f, a) })));
    }
    const entier = x => Math.atan2(Math.sin(x), Math.cos(x));
    function incline(doux) {
      const s = feuille.style; s.transition = doux && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'transform .3s' : ''; s.transform = a ? `rotate(${a}rad)` : '';
      const plein = f.w === boite.w && f.h === boite.h; s.inset = plein ? '' : 'auto'; s.left = plein ? '' : (boite.w - f.w) / 2 + 'px'; s.top = plein ? '' : (boite.h - f.h) / 2 + 'px'; s.width = plein ? '' : f.w + 'px'; s.height = plein ? '' : f.h + 'px';
    }
    // La feuille prend l'angle b et la taille qui va avec. Ce qui est au milieu de l'écran y reste ; l'app repeint (h.tourne).
    function cale(b, doux) {
      const de = a, w = n.v, p = { x: (f.w / 2 - w.x) / w.k, y: (f.h / 2 - w.y) / w.k }; tour = null; if (Math.abs(b) < 1e-6) b = 0;
      a = b; f = calc.etendue(boite.w, boite.h, a); n.recadre(calc.penche(calc.cadre(vu.rect, boite.w, boite.h, vu.insets), a), { k: w.k, x: f.w / 2 - p.x * w.k, y: f.h / 2 - p.y * w.k });
      if (doux) { a = de; incline(); feuille.getBoundingClientRect(); a = b; } incline(doux); h.tourne?.(n.v, a);
    }
    // Les doigts se lèvent : presque droite, la feuille se cale.
    function lache() { if (!tour?.actif || n.doigts.length > 1) { if (!n.doigts.length) tour = null; return; } const q = Math.round(a / (Math.PI / 2)) * Math.PI / 2; Math.abs(a - q) < DROIT ? cale(entier(q), true) : cale(a); }
    // Un bouton posé dans la scène garde son comportement normal.
    const bouton = e => e.target !== stage && !!e.target.closest?.('button,a,input,select,label,dialog');

    Object.assign(stage.style, { touchAction: 'none', userSelect: 'none', webkitUserSelect: 'none', webkitTouchCallout: 'none', webkitTapHighlightColor: 'transparent' });
    sur(stage, 'pointerdown', e => {
      if (e.button > 0 || bouton(e)) return;
      e.preventDefault(); calmer(); taille();
      n.oublier(p => p.type !== 'touch' || p.t0 >= leve);
      try { stage.setPointerCapture(e.pointerId); } catch {}
      if (e.pointerType === 'touch') for (const q of voisins.values()) if (e.timeStamp - q.t < JOINT) { rejoints.add(q.id); n.down(q, true); }
      voisins.clear(); n.down(lis(e)); part(); pivote();      // l'angle de départ des deux doigts
    });
    // Un pincement peut commencer par un doigt sur la trousse ou une barre : posé juste avant l'autre, ce doigt zoome aussi et n'appuie sur rien.
    const voisins = new Map, rejoints = new Set, mains = new Set; let muet = -1e9, crayon = -1e9;      // mains : la main posée sur une barre pendant qu'on dessine au stylet, elle n'appuie sur rien
    if (bord) {
      sur(document, 'pointerdown pointermove pointerup', e => { if (e.pointerType === 'pen' && stage.contains(e.target)) crayon = e.timeStamp; });
      sur(bord, 'pointerdown', e => { if (e.pointerType === 'touch' && !stage.contains(e.target) && e.timeStamp - crayon < 200) { mains.add(e.pointerId); return; } if (e.pointerType === 'touch' && !(Math.max(e.width, e.height) >= GROSSE) && !stage.contains(e.target) && !e.target.closest?.('.menu,.slide,dialog')) voisins.set(e.pointerId, lis(e)); });
      sur(document, 'pointermove', e => { const q = voisins.get(e.pointerId); if (q) Object.assign(q, { x: lis(e).x, y: lis(e).y }); if (rejoints.has(e.pointerId)) { n.move(lis(e)); pivote(); } });
      sur(document, 'pointerup pointercancel', e => { if (mains.delete(e.pointerId)) muet = e.timeStamp; voisins.delete(e.pointerId); if (rejoints.delete(e.pointerId)) { muet = e.timeStamp; e.type === 'pointerup' ? n.up(lis(e)) : n.cancel(lis(e)); } if (!stage.contains(e.target)) bruts.delete(e.pointerId); lache(); });
      bord.addEventListener('click', e => { if (e.timeStamp - muet < 400 && !stage.contains(e.target)) { e.stopPropagation(); e.preventDefault(); } }, { capture: true, signal: fin.signal });
    }
    sur(stage, 'pointermove', e => {
      if (e.pointerType === 'pen' && e.buttons & 1 && !n.connait(e.pointerId) && !bouton(e)) { try { stage.setPointerCapture(e.pointerId); } catch {} return n.down(lis(e)); }      // le système a coupé le trait, mais le stylet est toujours posé : on reprend
      const tous = e.getCoalescedEvents?.() || [];
      const l = (tous.length ? tous : [e]).map(lis); n.move(lis(e), l); if (e.pointerType === 'touch') pivote();
    });
    sur(stage, 'pointerup', e => { n.up(lis(e)); bruts.delete(e.pointerId); lache(); });
    sur(stage, 'pointercancel lostpointercapture', e => { n.cancel(lis(e)); bruts.delete(e.pointerId); lache(); });
    sur(document, 'visibilitychange', () => { if (document.hidden) n.oublier(); });
    sur(window, 'resize', taille); cadreur.observe(stage);

    // iOS : ni défilement, ni loupe, ni zoom de la page (même avec un doigt sur le HUD).
    sur(stage, 'touchend touchcancel', e => { if (!e.touches.length) leve = e.timeStamp; });   // plus aucun doigt sur l'écran
    sur(stage, 'touchstart touchmove touchend', e => { if (!bouton(e) && e.cancelable) e.preventDefault(); });
    sur(stage, 'dblclick contextmenu selectstart', e => { if (!bouton(e)) e.preventDefault(); });
    sur(document, 'gesturestart gesturechange gestureend', e => {
      if (!stage.getClientRects().length) return;
      e.preventDefault();
      // Trackpad sous Safari : le pincement arrive ici, sans aucun doigt sur l'écran.
      if (e.type === 'gesturestart') pincement = n.vide && stage.contains(e.target) ? 1 : null;
      if (!pincement || !n.vide || e.type !== 'gesturechange') return;
      boite = mesure(); rouler(0, 0, e.scale / pincement, e); pincement = e.scale;
    });

    function calmer() { if (!minuteur) return; clearTimeout(minuteur); minuteur = 0; n.poser(zoome); zoome = false; }
    function rouler(dx, dy, z, e) {
      const q = calc.feuille({ x: e.clientX - boite.x, y: e.clientY - boite.y }, boite, f, a), c = Math.cos(a), s = Math.sin(a); n.pas(dx * c + dy * s, dy * c - dx * s, z, q.x, q.y);
      zoome ||= z !== 1; clearTimeout(minuteur); minuteur = setTimeout(calmer, 160);
    }
    sur(stage, 'wheel', e => {
      e.preventDefault(); boite = mesure();
      const u = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? boite.h : 1;
      if (e.ctrlKey) rouler(0, 0, Math.exp(-entre(-25, e.deltaY * u, 25) / 100), e);
      else rouler(-e.deltaX * u, -e.deltaY * u, 1, e);
    });

    return {
      setHome(rect, insets, anime) { boite = mesure(); calmer(); vu = { rect, insets }; f = calc.etendue(boite.w, boite.h, a); incline(); n.setHome(rect, boite.w, boite.h, insets, anime, a); },
      montre(rect, marge) { calmer(); return n.montre(rect, marge) || n.v; },
      centre(p, k) { calmer(); return n.centre(p, k) || n.v; },
      reset(anime) { calmer(); if (a && vu) { n.interrompre(); cale(0, anime); } n.reset(anime); },
      rentre(anime) { calmer(); n.reset(anime); },      // comme reset, mais la feuille reste tournée
      zoomAt(f, x, y) { calmer(); n.zoomAt(f, x, y); },
      // Un point de la feuille dans la scène, et l'inverse.
      scene: q => calc.scene(q, boite, f, a), feuille: p => calc.feuille(p, boite, f, a), get angle() { return a; },
      get v() { return n.v; }, get but() { return n.but; }, get zoom() { return n.zoom; }, get home() { return !a && n.home; },
      destroy() { n.oublier(); clearTimeout(minuteur); n.interrompre(); cadreur.disconnect(); fin.abort(); }
    };
  }

  const api = { create, calc, noyau };
  if (typeof module !== 'undefined') module.exports = api; else root.View = api;
})(this);
