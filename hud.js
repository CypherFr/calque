// La colonne d'outils, ses panneaux, la ligne du haut et les crayons. Ne connaît ni le dessin ni les gestes : tout passe par set() et les rappels.
// Le jeu se joue à l'horizontale : la largeur abonde, la hauteur manque. Rien n'est posé au-dessus ni au-dessous du modèle tant qu'on le suit.
(function (root) {
  const $ = id => document.getElementById(id);
  const GHOST = ['Modèle visible', 'Modèle estompé', 'Modèle masqué'];
  const GOMME = { id: 'gomme', min: 10, max: 170, size: 45 };
  const FELT = ['feutre', 'surligneur', 'neon'];                       // ceux qui ont une pointe de feutre dans la trousse
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const brushOf = id => id === 'gomme' ? GOMME : Engine.BRUSHES.find(b => b.id === id) || Engine.BRUSHES[0];

  // Position de la réglette (0..1) <-> largeur en unités de page. Progression géométrique : fine et précise à gauche.
  const width = (id, size) => { const b = brushOf(id); return b.min * (b.max / b.min) ** clamp(size, 0, 1); };
  const sizeOf = (id, w = brushOf(id).size) => { const b = brushOf(id); return clamp(Math.log(w / b.min) / Math.log(b.max / b.min), 0, 1); };

  // Un échantillon : une vague tracée par le vrai pinceau. k = px CSS par unité de page.
  function wave(cv, W, H, k, step, under) {
    const r = Math.min(3, devicePixelRatio || 1), g = cv.getContext('2d'), n = 48, p = [], f = [];
    cv.width = Math.round(W * r); cv.height = Math.round(H * r); cv.style.width = W + 'px'; cv.style.height = H + 'px';
    const x0 = Math.min(W * .3, step.w * k / 2 + 5), high = Math.max(0, Math.min(H * .26, H / 2 - step.w * k / 2 - 3, 500 / (step.w * k)));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      p.push((x0 + (W - 2 * x0) * t) / k, (H / 2 - Math.sin(t * 2 * Math.PI) * high) / k);
      f.push(Math.round((.3 + .9 * Math.sin(Math.PI * t) ** .8) * 100) / 100);
    }
    under?.(g, r);
    g.setTransform(r * k, 0, 0, r * k, 0, 0);
    Engine.drawStroke(g, step.t === 'pinceau' ? { ...step, p, f } : { ...step, p });
  }
  const pale = c => { const n = parseInt(c.slice(1), 16); return (n >> 16) * .3 + (n >> 8 & 255) * .59 + (n & 255) * .11 > 215; };

  // Un crayon de la trousse ; le halo blanc le détache de n'importe quel dessin.
  const pencil = (fill, tag = '', tip = fill) => `<svg viewBox="0 0 30 130" aria-hidden="true"><path class="halo" d="M3 140V30L15 3 27 30V140z"/><path class="halo felt" d="M3 140V26Q3 21 10 21V9Q10 4 15 3 20 4 20 9V21Q27 21 27 26V140z"/><path class="wood" d="M3 30L15 3 27 30z"/><path class="tip" fill="${tip}" d="M11 12L15 3 19 12z"/><path class="felt" fill="${tip}" d="M10 22V9Q10 4 15 3 20 4 20 9V22z"/><path class="body" fill="${fill}" d="M3 140V30Q7 25 11 30 15 25 19 30 23 25 27 30V140z"/><path class="felt body" fill="${fill}" d="M3 32V26Q3 21 8 21H22Q27 21 27 26V32z"/>${tag && `<g class="tag"><rect x="${15 - tag.length * 4 - 4}" y="28" width="${tag.length * 8 + 8}" height="16" rx="4"/><text x="15" y="40.5">${tag}</text></g>`}</svg>`;

  const OEIL = on => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12c2.5-4.3 5.7-6.5 9.5-6.5s7 2.2 9.5 6.5c-2.5 4.3-5.7 6.5-9.5 6.5s-7-2.2-9.5-6.5z"/>${on ? '<path class="f" d="M12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6"/>' : '<path d="M4 20L20 4"/>'}</svg>`;
  const PIPETTE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12.5 7.5l4 4M14 9l-8.5 8.5L4 21l3.5-1.5L16 11M14.5 5.5l4 4 1.7-1.7a2.8 2.8 0 0 0-4-4zM11 6l7 7"/></svg>';

  function create(h) {
    // guide : un modèle est en cours. Les crayons et Terminer sont alors rangés.
    const s = { tool: 'pinceau', brush: Engine.BRUSHES[0].id, size: .5, opacity: 1, color: Couleurs.PALETTE[0][1], auto: true, autoColor: Couleurs.PALETTE[0][1],
      recent: [], hasModel: false, free: false, whole: false, guide: false, ghost: 0, keepLines: true, canUndo: false, canRedo: false, canClear: false,
      status: '', bref: '', progress: null, count: '', loupe: true, lissage: .6, sons: true, ancien: false, reel: 1, zoom: 1, atHome: true, drawing: false, scale: 0,
      calques: [{ id: 0, vu: true }], actif: 0, musique: true, volSons: .8, volMusique: .5, loupeStylet: false, taille: 1 / 3, acquis: [] };      // acquis : les pinceaux achetés à la boutique
    const draw = $('draw'), stage = $('stage'), names = new Map(Couleurs.PALETTE.map(([n, c]) => [c, n]));
    const tint = () => s.auto ? s.autoColor : s.color;
    const change = p => { set(p); h.change?.(p); };
    const press = (b, on) => { if (b.getAttribute('aria-pressed') !== String(!!on)) b.setAttribute('aria-pressed', !!on); };

    /* ---------- Les crayons, en bas ---------- */
    $('tray').innerHTML = `<button id="auto" aria-label="Couleur automatique">${pencil('var(--auto)', 'Auto')}</button><div id="pencils">${
      Couleurs.PALETTE.map(([n, c]) => `<button data-c="${c}" aria-label="${n}">${pencil(c)}</button>`).join('')}</div>`;
    const pencils = $('pencils'), choose = c => change({ tool: s.tool === 'pot' ? 'pot' : 'pinceau', color: c, auto: false }), enAuto = () => change({ tool: s.tool === 'pot' ? 'pot' : 'pinceau', auto: true });
    $('auto').onclick = enAuto;
    pencils.onclick = e => { const b = e.target.closest('button'); if (b) choose(b.dataset.c); };
    pencils.addEventListener('wheel', e => { if (!e.ctrlKey && Math.abs(e.deltaY) > Math.abs(e.deltaX)) pencils.scrollLeft += e.deltaY; }, { passive: true });

    /* ---------- Réglettes : tout le rail répond au pouce, l'aperçu est à la taille réelle ---------- */
    function slider(id, name, min, key, debout) {
      const el = document.createElement('div'); el.id = id; el.className = 'slide' + (debout ? ' debout' : '');
      el.innerHTML = `<span class="track"></span><i></i><input type="range" aria-label="${name}" min="${min}" max="100"${debout ? ' aria-orientation="vertical"' : ''}>`;
      const input = el.querySelector('input'), put = v => change({ [key]: Math.round(clamp(v, min / 100, 1) * 100) / 100 });
      let held = null;
      const follow = e => { const r = el.getBoundingClientRect(), m = (debout ? 16 : 22) * r.width / el.offsetWidth; put(min / 100 + (1 - min / 100) * (debout ? (r.bottom - m - e.clientY) / (r.height - 2 * m) : (e.clientX - r.left - m) / (r.width - 2 * m))); preview(el); };
      el.addEventListener('pointerdown', e => { if (held !== null || e.button > 0) return; e.preventDefault(); held = e.pointerId; try { el.setPointerCapture(held); } catch {} follow(e); });
      el.addEventListener('pointermove', e => { if (e.pointerId === held) follow(e); });
      for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, e => { if (e.pointerId === held) { held = null; $('preview').hidden = true; } });
      el.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
      input.addEventListener('input', () => { put(input.value / 100); preview(el); });
      input.addEventListener('blur', () => { $('preview').hidden = true; });
      input.addEventListener('keyup', () => { clearTimeout(slider.t); slider.t = setTimeout(() => { if (held === null) $('preview').hidden = true; }, 900); });
      el.show = v => { input.value = Math.round(v * 100); el.style.setProperty('--v', (v * 100 - min) / (100 - min)); };
      return el;
    }
    // La gomme : un rond à sa vraie taille à l'écran ; s'il ne tient pas, il est réduit et sa taille écrite dedans.
    function rond(cv, d) {
      const H = 170, e = Math.min(1, 150 / d), r = Math.min(3, devicePixelRatio || 1), g = cv.getContext('2d'), h = e < 1 ? H : clamp(d + 34, 62, H);
      cv.width = 190 * r; cv.height = h * r; cv.style.width = '190px'; cv.style.height = h + 'px'; g.scale(r, r);
      g.fillStyle = '#ffdbe5'; g.fillRect(0, 0, 190, h); g.beginPath(); g.arc(95, h / 2, d * e / 2, 0, 7); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#4a0a24'; g.stroke();
      if (e < 1) { g.fillStyle = '#4a0a24'; g.font = '700 20px ui-rounded,system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(Math.round(s.size * 100) + ' %', 95, h / 2); }
    }
    const thick = slider('thick', 'Épaisseur', 0, 'size', true), opac = slider('opac', 'Opacité', 10, 'opacity'), liss = slider('liss', 'Lissage du trait', 0, 'lissage'), vMus = slider('vMus', 'Volume de la musique', 0, 'volMusique'), vSon = slider('vSon', 'Volume des bruitages', 0, 'volSons'), gros = slider('gros', 'Taille des boutons', 0, 'taille');
    $('colorBtn').after(thick); document.querySelector('#menu .reglage').append(liss); $('musiqueBtn').after(vMus); $('sonsBtn').after(vSon); $('tailleHud').append(gros);
    $('brushes').append(Object.assign(document.createElement('div'), { className: 'reglage', innerHTML: '<span aria-hidden="true">Opacité</span>' })); $('brushes').lastChild.append(opac);
    const scale = () => s.scale || Math.min(stage.clientWidth, stage.clientHeight) / 1000 * s.zoom;
    function preview(el) {
      if (![thick, opac].includes(el)) return;
      const box = $('preview'), rub = s.tool === 'gomme', w = width(rub ? 'gomme' : s.brush, s.size) * s.reel, k = rub ? scale() : Math.min(scale(), 140 / w), H = clamp(w * k + 34, 62, 170);
      box.hidden = false;
      if (rub) rond(box.firstChild, w * k); else wave(box.firstChild, 190, H, k, { t: s.brush, c: tint(), w, o: s.opacity }, (g, r) => {
        g.setTransform(r, 0, 0, r, 0, 0);
        if (s.opacity < 1 || pale(tint())) { g.fillStyle = '#c3c7cf'; for (let x = 12; x < 180; x += 22) g.fillRect(x, 0, 7, H); }   // ce qu'on voit au travers
      });
      const r = el.getBoundingClientRect(), v = +el.style.getPropertyValue('--v'), haut = box.offsetHeight;
      if (el === thick) { box.style.left = r.right + 12 + 'px'; box.style.top = clamp(r.bottom - 16 - (r.height - 32) * v - haut / 2, 8, innerHeight - haut - 8) + 'px'; }
      else { box.style.left = clamp(r.left + 22 + (r.width - 44) * v - 99, 8, innerWidth - 212) + 'px'; box.style.top = Math.max(8, r.top - haut - 8) + 'px'; }
    }

    /* ---------- Panneaux, à droite de la colonne ---------- */
    let open = null;                                                   // { menu, btn }
    function closeMenus() {
      if (!open) return;
      const { menu, btn } = open, back = menu.contains(document.activeElement); open = null;
      menu.classList.remove('open'); menu.removeAttribute('style'); btn.setAttribute('aria-expanded', false); $('scrim').hidden = true;
      if (back) btn.focus({ preventScroll: true });
    }
    function toggle(menu, btn, keyboard) {
      if (open?.menu === menu) return closeMenus();
      closeMenus(); open = { menu, btn }; $('scrim').classList.toggle('sombre', menu.id === 'menu');
      menu.classList.add('open'); btn.setAttribute('aria-expanded', true); $('scrim').hidden = false;
      if (menu.id === 'brushes') samples(); else if (menu.id === 'colors') swatches(); else if (menu.id === 'layers') calques(true);
      if (menu.id === 'menu') { menu.scrollTop = 0; (keyboard ? $('reprendre') : menu).focus?.({ preventScroll: true }); return; }      // la pause est au milieu de l'écran
      const c = $('outils').getBoundingClientRect(), b = btn.getBoundingClientRect(), R = Math.max(8, innerWidth - $('top').getBoundingClientRect().right);
      // À côté de la colonne ; sous le bouton s'il est dans la ligne du haut, faute de hauteur.
      const haut = !$('outils').contains(btn), left = haut ? clamp(b.right - menu.offsetWidth, c.right + 8, innerWidth) : c.right + 8, y = haut ? b.bottom + 6 : b.top - 8;
      menu.style.left = left + 'px'; menu.style.maxWidth = innerWidth - R - left + 'px'; menu.style.maxHeight = innerHeight - 12 - (haut ? y - 6 : 0) + 'px';
      menu.style.top = clamp(y, 6, Math.max(6, innerHeight - 6 - menu.offsetHeight)) + 'px';
      if (keyboard) (menu.querySelector('[aria-pressed=true]') || menu.querySelector('button')).focus();
    }
    const opener = (btn, menu, avant) => btn.addEventListener('click', e => { if (!avant?.()) toggle(menu, btn, e.detail === 0); });
    // Depuis la gomme, le pot ou la pipette, le premier toucher rend le pinceau ; le panneau ne s'ouvre que s'il est déjà en main.
    opener($('brushBtn'), $('brushes'), () => s.tool !== 'pinceau' && (change({ tool: 'pinceau' }), closeMenus(), true));
    opener($('menuBtn'), $('menu')); opener($('colorBtn'), $('colors')); opener($('layersBtn'), $('layers'));
    $('scrim').addEventListener('pointerdown', e => { e.preventDefault(); closeMenus(); });
    for (const t of ['touchstart', 'touchmove']) $('scrim').addEventListener(t, e => e.preventDefault(), { passive: false });
    // Toucher un autre bouton ferme le panneau et agit du même coup.
    draw.addEventListener('pointerdown', e => { if (open && !open.menu.contains(e.target) && !open.btn.contains(e.target) && !stage.contains(e.target)) closeMenus(); }, true);
    draw.addEventListener('keydown', e => {
      if (e.key === 'Escape' && open) { e.preventDefault(); return closeMenus(); }
      const d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 1, ArrowUp: -1 }[e.key], g = e.target.closest?.('#pencils,.grid,#outils,#history');
      if (!d || !g || e.target.tagName !== 'BUTTON') return;
      const l = [...g.querySelectorAll('button:not(:disabled)')], i = l.indexOf(e.target);
      let to = l[(i + d + l.length) % l.length];
      if (g.id !== 'outils' && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) to = l.filter(b => b.offsetLeft === e.target.offsetLeft && (b.offsetTop - e.target.offsetTop) * d > 0).sort((a, b) => (a.offsetTop - b.offsetTop) * d)[0];
      if (to) { e.preventDefault(); to.focus(); }
    });

    const grid = $('brushes').firstElementChild;
    let montres = '';
    const garnit = () => { const l = Engine.BRUSHES.filter(b => !b.prix || s.acquis.includes(b.id)), cle = l.map(b => b.id).join(); if (montres === cle) return; montres = cle; grid.innerHTML = l.map(b => `<button data-brush="${b.id}"${b.hint ? ` title="${b.hint}"` : ''}><canvas aria-hidden="true"></canvas>${b.name}</button>`).join(''); }; garnit();
    grid.after(Object.assign(document.createElement('button'), { className: 'vers-boutique', innerHTML: `${root.Boutique?.PIECE || ''}D’autres pinceaux à la boutique`, onclick() { closeMenus(); h.boutique?.(); } }));
    grid.onclick = e => { const b = e.target.closest('button'); if (b) { change({ tool: 'pinceau', brush: b.dataset.brush }); closeMenus(); } };
    function samples() {
      garnit();
      for (const b of grid.children) {
        const id = b.dataset.brush, c = b.firstChild;
        c.classList.toggle('dim', pale(tint())); wave(c, 92, 40, .42, { t: id, c: tint(), w: clamp(brushOf(id).size, 10, 32) });
      }
      roving(grid, b => b.dataset.brush === s.brush);
    }
    const roving = (g, on) => { const l = [...g.querySelectorAll('button')], cur = l.find(on) || l[0]; for (const b of l) { press(b, on(b)); const t = b === cur ? 0 : -1; if (b.tabIndex !== t || !b.hasAttribute('tabindex')) b.tabIndex = t; } };

    function swatches() {
      const dot = (c, n) => `<button data-c="${c}" aria-label="${n}" style="--c:${c}"></button>`;
      $('colors').innerHTML = `<div class="row2"><button data-fait="auto" aria-pressed="${s.auto}"><i class="pastille"></i>Auto</button><button data-tool="pipette" aria-pressed="${s.tool === 'pipette'}">${PIPETTE}Pipette</button><label id="own"><input type="color" value="${s.color}" aria-label="Autre couleur">Autre</label></div>
        ${s.recent.length ? `<div class="grid recentes" role="group" aria-label="Couleurs récentes">${s.recent.slice(0, 6).map(c => dot(c, (names.get(c) || 'Couleur ' + c) + ', récente')).join('')}</div>` : ''}<div class="grid all">${Couleurs.PALETTE.map(([n, c]) => dot(c, n)).join('')}</div>`;
      for (const g of $('colors').querySelectorAll('.grid')) roving(g, b => !s.auto && b.dataset.c === s.color);
    }
    $('colors').onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.c) choose(b.dataset.c); else if (b.dataset.fait) enAuto(); else change({ tool: s.tool === 'pipette' ? 'pinceau' : 'pipette' });
      closeMenus();
    };
    $('colors').addEventListener('input', e => choose(e.target.value));
    $('colors').addEventListener('change', e => { choose(e.target.value); closeMenus(); });

    /* ---------- Calques : le plus haut est en haut de la liste ---------- */
    const MAX = 5, nom = id => id || !s.hasModel ? `Calque ${id + 1}` : 'Modèle';
    let vus = '';
    function calques(tout) {
      const etat = JSON.stringify([s.calques, s.actif, s.hasModel]); if (!tout && vus === etat) return; vus = etat;
      const i = s.calques.findIndex(c => c.id === s.actif), n = s.calques.length, geste = (f, t, d, off) => `<button data-fait="${f}"${off ? ' disabled' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>${t}</button>`;
      $('layers').innerHTML = `<div class="gestes">${geste('ajoute', 'Ajouter', 'M12 5v14M5 12h14', n >= MAX)}${geste('monte', 'Monter', 'M12 19V5M6 11l6-6 6 6', i === n - 1)}${geste('descend', 'Descendre', 'M12 5v14M6 13l6 6 6-6', !i)}${geste('ote', 'Supprimer', 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', n < 2 || (s.hasModel && !s.actif))}</div>${
        s.calques.toReversed().map(({ id, vu }) => `<div class="rang${vu ? '' : ' cache'}"><button data-k="${id}" aria-pressed="${id === s.actif}"><canvas width="132" height="88" aria-hidden="true"></canvas>${nom(id)}</button><button data-oeil="${id}" role="switch" aria-checked="${vu}" aria-label="Voir ${nom(id)}">${OEIL(vu)}</button></div>`).join('')}`;
      for (const b of $('layers').querySelectorAll('[data-k]')) h.vignette?.(b.firstChild, +b.dataset.k);
    }
    $('layers').onclick = e => {
      const b = e.target.closest('button'); if (!b) return; const { fait, k, oeil } = b.dataset;
      if (k !== undefined) h.calque('choisit', +k); else if (oeil !== undefined) h.calque('montre', +oeil); else h.calque(fait, s.actif);
      calques(true); const neuf = $('layers').querySelector(k !== undefined ? `[data-k="${k}"]` : oeil !== undefined ? `[data-oeil="${oeil}"]` : `[data-fait=${fait}]`); if (e.detail === 0) neuf?.focus();
    };

    /* ---------- Boutons simples ---------- */
    for (const t of ['gomme', 'pot']) $('outils').querySelector(`[data-tool=${t}]`).onclick = () => change({ tool: s.tool === t ? 'pinceau' : t });       // retoucher rend le pinceau
    $('guided').onclick = () => { change({ free: false }); closeMenus(); };
    $('free').onclick = () => { change({ free: true }); closeMenus(); };
    $('ghost').onclick = () => change({ ghost: (s.ghost + 1) % 3 });
    for (const [id, cle] of [['keepLines', 'keepLines'], ['loupeBtn', 'loupe'], ['styletBtn', 'loupeStylet'], ['sonsBtn', 'sons'], ['musiqueBtn', 'musique']]) $(id).onclick = () => change({ [cle]: !s[cle] });
    $('reprendre').onclick = closeMenus;
    // Ouvrir son appli de musique, ou dire qu'elle joue déjà, coupe la musique du jeu, et elle seule. L'interrupteur la rallume.
    $('persoBtn').onclick = () => $('perso').showModal(); $('persoNon').onclick = () => $('perso').close();
    for (const e of [...document.querySelectorAll('#perso a'), $('persoDeja')]) e.addEventListener('click', () => { change({ musique: false }); $('perso').close(); });
    for (const a of ['undo', 'redo', 'clear', 'oublie', 'finish', 'suite', 'back', 'resetView']) $(a).onclick = () => { closeMenus(); h[a]?.(); };
    // Quand la hauteur manque, les calques passent dans la ligne du haut, pour que la réglette garde une vraie course.
    // Les boutons à la taille choisie (s.taille, de 0 à 1 : de 0,8 à 1,4 fois), tant que la colonne tient dans la hauteur.
    let echelle = 0;
    const range = tout => { if (!tout && range.taille === s.taille) return; range.taille = s.taille; const H = innerHeight - 12, v = Math.min(.8 + .6 * s.taille, H / 281), serre = H / v < 360; if (echelle === v && !serre === !range.serre) return; echelle = v; range.serre = serre; draw.style.setProperty('--hud', v.toFixed(3)); if (serre) $('resetView').before($('layersBtn')); else $('outils').append($('layersBtn')); };
    addEventListener('resize', () => { closeMenus(); range(true); });

    /* ---------- Affichage ---------- */
    let pourcent = '';
    function loupage() {
      const pct = Math.round(s.zoom * 100) + ' %', cle = pct + s.atHome; if (cle === pourcent) return; pourcent = cle;
      $('resetView').hidden = s.atHome; $('resetView').lastChild.textContent = pct; $('resetView').setAttribute('aria-label', `Zoom ${pct}, recentrer la feuille`);
    }
    let shown = '', seen = '';
    function render() {
      const c = tint(), rub = s.tool === 'gomme', freeModel = s.hasModel && s.free && !s.whole && !s.ancien;
      for (const b of $('outils').querySelectorAll('[data-tool]')) press(b, b.dataset.tool === s.tool);
      draw.dataset.outil = s.tool; draw.classList.toggle('felt', FELT.includes(s.brush)); draw.classList.toggle('busy', s.drawing); draw.classList.toggle('guide', s.guide);
      draw.style.setProperty('--auto', s.autoColor); draw.style.setProperty('--tint', c);
      thick.show(s.size); opac.show(s.opacity); liss.show(s.lissage); vMus.show(s.volMusique); vSon.show(s.volSons); gros.show(s.taille); range();
      $('musiqueBtn').parentNode.classList.toggle('muet', !s.musique); $('sonsBtn').parentNode.classList.toggle('muet', !s.sons);
      for (const [id, on] of [['undo', s.canUndo], ['redo', s.canRedo], ['clear', s.canClear]]) $(id).disabled = !on;
      // Couleurs : une seule est levée, aucune avec la gomme.
      $('colorBtn').classList.toggle('en-auto', s.auto); $('colorBtn').setAttribute('aria-label', `Couleur, ${s.auto ? 'automatique' : names.get(s.color) || s.color}`);
      $('tray').hidden = s.guide; press($('auto'), !rub && s.auto); roving(pencils, b => !rub && !s.auto && b.dataset.c === s.color);
      if (!s.auto && !s.guide && seen !== s.color) {
        seen = s.color; const b = pencils.querySelector('[aria-pressed=true]');
        if (b) { const x = b.offsetLeft - pencils.offsetLeft; pencils.scrollLeft = clamp(pencils.scrollLeft, x + b.offsetWidth - pencils.clientWidth + 12, x - 12); }
      }
      // Terminer est à portée dès que le modèle n'est plus à suivre ; sinon, il attend dans le menu.
      $('suite').hidden = !s.suite; $('suite').classList.toggle('pret', !!s.presque);
      const ici = s.guide ? $('menu').firstElementChild : $('top'); if ($('finish').parentNode !== ici) s.guide ? $('ghost').before($('finish')) : ici.append($('finish'));
      for (const [id, on] of [['loupeBtn', s.loupe], ['styletBtn', s.loupeStylet], ['sonsBtn', s.sons], ['musiqueBtn', s.musique], ['keepLines', s.keepLines]]) $(id).setAttribute('aria-checked', on);
      $('mode').hidden = !s.hasModel || s.whole || s.ancien; $('keepLines').hidden = !(rub && s.ancien);
      $('status').hidden = !s.status || !s.hasModel || freeModel; $('statusText').textContent = s.status; $('statusBref').textContent = s.bref;
      const steps = s.progress !== null && s.progress !== undefined;
      $('bar').hidden = $('count').hidden = !steps; $('count').textContent = s.count; $('status').classList.toggle('steps', steps); $('bar').firstChild.style.width = (s.progress || 0) * 100 + '%';
      $('oublie').hidden = !s.importe; $('ghost').hidden = !freeModel; $('ghost').lastChild.textContent = GHOST[s.ghost]; press($('guided'), !s.free); press($('free'), s.free);
      $('layersBtn').hidden = s.ancien; $('layersBtn').lastChild.textContent = s.calques.length > 1 ? s.calques.findIndex(c => c.id === s.actif) + 1 : ''; $('layersBtn').setAttribute('aria-label', s.calques.length > 1 ? `Calques, ${nom(s.actif)}` : 'Calques');
      if (open?.menu.id === 'layers') calques();
      loupage();
      // L'échantillon n'est retracé que s'il change.
      const name = brushOf(s.brush).name, key = [s.brush, c].join();
      if (shown !== key) {
        shown = key; const cv = $('brushBtn').firstChild;
        cv.classList.toggle('dim', pale(c)); wave(cv, 36, 30, .26, { t: s.brush, c, w: clamp(brushOf(s.brush).size, 14, 34) });
        $('brushBtn').setAttribute('aria-label', `Pinceaux, ${name}`);
      }
    }
    function set(p) { Object.assign(s, p); render(); }
    // La vue bouge, à chaque image : seul le bouton du zoom est à refaire.
    function zoom(p) { Object.assign(s, p); loupage(); }

    // Ce que le HUD recouvre : la colonne à gauche ; en haut, la barre de progression ou le mot de la fin, mais pas les boutons des coins ; en bas, les crayons.
    function insets() {
      const r = stage.getBoundingClientRect(), b = e => e.getBoundingClientRect(), st = $('status');
      return { top: st.hidden ? 12 : (st.classList.contains('steps') ? b(st) : b($('top'))).bottom - r.top + 2, left: b($('outils')).right - r.left + 8, right: Math.max(8, innerWidth - $('top').getBoundingClientRect().right), bottom: s.guide ? 6 : r.bottom - b($('tray')).top + 4 };
    }

    range(true); render();
    return { set, zoom, insets, closeMenus, get menuOpen() { return !!open; } };
  }

  const api = { create, width, sizeOf };
  if (typeof module !== 'undefined') module.exports = api; else root.Hud = api;
})(this);
