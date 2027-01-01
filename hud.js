// Les menus, les réglettes et la trousse. Ne connaît ni le dessin ni les gestes : tout passe par set() et les rappels.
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

  function create(h) {
    const s = { tool: 'pinceau', brush: Engine.BRUSHES[0].id, size: .5, opacity: 1, color: Couleurs.PALETTE[0][1], auto: true, autoColor: Couleurs.PALETTE[0][1],
      recent: [], hasModel: false, free: false, whole: false, ghost: 0, keepLines: true, canUndo: false, canRedo: false, canClear: false,
      status: '', bref: '', progress: null, count: '', loupe: true, lissage: .6, zoom: 1, atHome: true, drawing: false, scale: 0 };
    const draw = $('draw'), stage = $('stage'), names = new Map(Couleurs.PALETTE.map(([n, c]) => [c, n]));
    const wide = matchMedia('(orientation:landscape)'), roomy = matchMedia('(min-width:700px)');
    const tint = () => s.auto ? s.autoColor : s.color;
    const change = p => { set(p); h.change?.(p); };
    const press = (b, on) => { if (b.getAttribute('aria-pressed') !== String(!!on)) b.setAttribute('aria-pressed', !!on); };

    /* ---------- Trousse ---------- */
    $('tray').innerHTML = `<button id="auto" aria-label="Couleur automatique">${pencil('var(--auto)', 'Auto')}</button><div id="pencils">${
      Couleurs.PALETTE.map(([n, c]) => `<button data-c="${c}" aria-label="${n}">${pencil(c)}</button>`).join('')
    }</div><button id="all" aria-label="Toutes les couleurs" aria-haspopup="true" aria-expanded="false" aria-controls="colors">${pencil('url(#rainbow)', '+', 'var(--own)')}</button>
    <svg width="0" height="0" aria-hidden="true"><linearGradient id="rainbow" x1="0" x2="1" y1="0" y2="0">${['#e2302b', '#ffc914', '#1c8a4c', '#1d43d8'].map((c, i) => `<stop offset="${i / 4}" stop-color="${c}"/><stop offset="${(i + 1) / 4}" stop-color="${c}"/>`).join('')}</linearGradient></svg>`;
    const pencils = $('pencils'), choose = c => change({ tool: 'pinceau', color: c, auto: false });
    $('auto').onclick = () => change({ tool: 'pinceau', auto: true });
    pencils.onclick = e => { const b = e.target.closest('button'); if (b) choose(b.dataset.c); };
    pencils.addEventListener('wheel', e => { if (!e.ctrlKey && Math.abs(e.deltaY) > Math.abs(e.deltaX)) pencils.scrollLeft += e.deltaY; }, { passive: true });

    /* ---------- Réglettes : tout le rail répond au pouce, l'aperçu est à la taille réelle ---------- */
    function slider(id, name, min, key) {
      const el = document.createElement('div'); el.id = id; el.className = 'slide';
      el.innerHTML = `<span class="track"></span><i></i><input type="range" aria-label="${name}" min="${min}" max="100">`;
      const input = el.querySelector('input'), put = v => change({ [key]: Math.round(clamp(v, min / 100, 1) * 100) / 100 });
      let held = null;
      const follow = e => { const r = el.getBoundingClientRect(), m = 22; put(min / 100 + (1 - min / 100) * (e.clientX - r.left - m) / (r.width - 2 * m)); preview(el); };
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
    const thick = slider('thick', 'Épaisseur', 0, 'size'), opac = slider('opac', 'Opacité', 10, 'opacity'), liss = slider('liss', 'Lissage du trait', 0, 'lissage');
    document.querySelector('#modelMenu .reglage').append(liss);
    const scale = () => s.scale || Math.min(stage.clientWidth, stage.clientHeight) / 1000 * s.zoom;
    function preview(el) {
      if (el === liss) return;
      const box = $('preview'), k = scale(), rub = s.tool === 'gomme', w = width(rub ? 'gomme' : s.brush, s.size), H = clamp(w * k + 34, 62, 170);
      box.hidden = false;
      if (rub) rond(box.firstChild, w * k); else wave(box.firstChild, 190, H, k, { t: s.brush, c: tint(), w, o: s.opacity }, (g, r) => {
        g.setTransform(r, 0, 0, r, 0, 0);
        if (s.opacity < 1 || pale(tint())) { g.fillStyle = '#c3c7cf'; for (let x = 12; x < 180; x += 22) g.fillRect(x, 0, 7, H); }   // ce qu'on voit au travers
      });
      const r = el.getBoundingClientRect(), d = draw.getBoundingClientRect(), x = r.left + 22 + (r.width - 44) * +el.style.getPropertyValue('--v');
      box.style.left = clamp(x - 99, 8, d.width - 212) + 'px'; box.style.top = Math.max(8, r.top - H - 26) + 'px';
    }

    /* ---------- Menus ---------- */
    let open = null;                                                   // { menu, btn }
    function closeMenus() {
      if (!open) return;
      const { menu, btn } = open, back = menu.contains(document.activeElement); open = null;
      menu.classList.remove('open'); menu.removeAttribute('style'); btn.setAttribute('aria-expanded', false); $('scrim').hidden = true;
      if (back) btn.focus({ preventScroll: true });
    }
    function toggle(menu, btn, keyboard) {
      if (open?.menu === menu) return closeMenus();
      closeMenus(); open = { menu, btn };
      menu.classList.add('open'); btn.setAttribute('aria-expanded', true); $('scrim').hidden = false;
      if (menu.id === 'brushes') samples(); else if (menu.id === 'colors') swatches();
      // Sous le bouton s'il est en haut, au-dessus de la trousse sinon ; toujours dans la zone sûre.
      const pad = getComputedStyle($('top')), L = parseFloat(pad.paddingLeft), R = parseFloat(pad.paddingRight), b = btn.getBoundingClientRect(), H = innerHeight;
      const below = b.top < H / 2, edge = below ? $('top').getBoundingClientRect().bottom : $('kit').getBoundingClientRect().top;
      menu.style.maxHeight = (below ? H - edge : edge) - 12 + 'px';
      menu.style[below ? 'top' : 'bottom'] = (below ? edge : H - edge + 4) + 'px';
      menu.style.left = clamp(b.left, L, Math.max(L, innerWidth - R - menu.offsetWidth)) + 'px';
      if (keyboard) (menu.querySelector('[aria-pressed=true]') || menu.querySelector('button')).focus();
    }
    const opener = (btn, menu, avant) => btn.addEventListener('click', e => { if (!avant?.()) toggle(menu, btn, e.detail === 0); });
    // Depuis la gomme ou la pipette, le premier toucher rend le pinceau ; le menu ne s'ouvre que s'il est déjà en main.
    opener($('brushBtn'), $('brushes'), () => s.tool !== 'pinceau' && (change({ tool: 'pinceau' }), true));
    opener($('all'), $('colors')); opener($('modelMenuBtn'), $('modelMenu'));
    $('scrim').addEventListener('pointerdown', e => { e.preventDefault(); closeMenus(); });
    for (const t of ['touchstart', 'touchmove']) $('scrim').addEventListener(t, e => e.preventDefault(), { passive: false });
    // Toucher un autre bouton ferme le menu et agit du même coup.
    draw.addEventListener('pointerdown', e => { if (open && !open.menu.contains(e.target) && !open.btn.contains(e.target) && !stage.contains(e.target)) closeMenus(); }, true);
    draw.addEventListener('keydown', e => {
      if (e.key === 'Escape' && open) { e.preventDefault(); return closeMenus(); }
      const d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 1, ArrowUp: -1 }[e.key], g = e.target.closest?.('#pencils,.grid,#tool,#history');
      if (!d || !g || e.target.tagName !== 'BUTTON') return;
      const l = [...g.querySelectorAll('button:not(:disabled)')], i = l.indexOf(e.target);
      let to = l[(i + d + l.length) % l.length];
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') to = l.filter(b => b.offsetLeft === e.target.offsetLeft && (b.offsetTop - e.target.offsetTop) * d > 0).sort((a, b) => (a.offsetTop - b.offsetTop) * d)[0];
      if (to) { e.preventDefault(); to.focus(); }
    });

    const grid = $('brushes').firstElementChild;
    grid.innerHTML = Engine.BRUSHES.map(b => `<button data-brush="${b.id}"${b.hint ? ` title="${b.hint}"` : ''}><canvas aria-hidden="true"></canvas>${b.name}</button>`).join('');
    grid.onclick = e => { const b = e.target.closest('button'); if (b) { change({ tool: 'pinceau', brush: b.dataset.brush }); closeMenus(); } };
    function samples() {
      for (const b of grid.children) {
        const id = b.dataset.brush, c = b.firstChild;
        c.classList.toggle('dim', pale(tint())); wave(c, 92, 40, .42, { t: id, c: tint(), w: clamp(brushOf(id).size, 10, 32) });
      }
      roving(grid, b => b.dataset.brush === s.brush);
    }
    const roving = (g, on) => { const l = [...g.querySelectorAll('button')], cur = l.find(on) || l[0]; for (const b of l) { press(b, on(b)); const t = b === cur ? 0 : -1; if (b.tabIndex !== t || !b.hasAttribute('tabindex')) b.tabIndex = t; } };

    function swatches() {
      const dot = (c, n) => `<button data-c="${c}" aria-label="${n}" style="--c:${c}"></button>`;
      $('colors').innerHTML = `<div class="row2">${s.recent.length ? `<div class="grid" role="group" aria-label="Couleurs récentes">${s.recent.slice(0, 6).map(c => dot(c, (names.get(c) || 'Couleur ' + c) + ', récente')).join('')}</div>` : ''}<label id="own">Autre couleur<input type="color" value="${s.color}"></label></div><div class="grid all">${Couleurs.PALETTE.map(([n, c]) => dot(c, n)).join('')}</div>`;
      for (const g of $('colors').querySelectorAll('.grid')) roving(g, b => !s.auto && b.dataset.c === s.color);
    }
    $('colors').onclick = e => { const b = e.target.closest('button'); if (b) { choose(b.dataset.c); closeMenus(); } };
    $('colors').addEventListener('input', e => choose(e.target.value));
    $('colors').addEventListener('change', e => { choose(e.target.value); closeMenus(); });

    /* ---------- Boutons simples ---------- */
    $('tool').querySelector('[data-tool=gomme]').onclick = () => change({ tool: s.tool === 'gomme' ? 'pinceau' : 'gomme' });       // retoucher rend le pinceau
    $('tool').querySelector('[data-tool=pipette]').onclick = () => change({ tool: s.tool === 'pipette' ? 'pinceau' : 'pipette' });
    $('guided').onclick = () => { change({ free: false }); closeMenus(); };
    $('free').onclick = () => { change({ free: true }); closeMenus(); };
    $('ghost').onclick = () => change({ ghost: (s.ghost + 1) % 3 });
    $('keepLines').onclick = () => change({ keepLines: !s.keepLines });
    $('loupeBtn').onclick = () => change({ loupe: !s.loupe });
    for (const a of ['undo', 'redo', 'clear', 'finish', 'back', 'resetView']) $(a).onclick = () => h[a]?.();

    /* ---------- Vertical ou horizontal : les mêmes éléments, rangés autrement ---------- */
    function place() {
      closeMenus(); $('preview').hidden = true;
      const land = wide.matches;
      draw.classList.toggle('wide', land);
      if (land) { $('history').after($('tool'), $('modelMenuBtn'), $('status')); $('modelMenu').prepend($('mode'), $('ghost')); $('tray').after($('size')); $('size').append(opac, thick); $('kit').prepend($('keepLines')); }
      else {
        $('tools').append($('tool'), $('size')); $('clear').before($('modelMenuBtn')); $('strip').append($('status'), $('ghost'), $('mode'), $('keepLines')); $('size').append(thick);
        if (roomy.matches) $('size').append(opac); else $('brushes').append(opac);
      }
      render();
    }
    wide.addEventListener('change', place); roomy.addEventListener('change', place);
    addEventListener('resize', closeMenus);

    /* ---------- Affichage ---------- */
    const menuName = () => wide.matches && s.hasModel && !s.whole ? 'Modèle' : 'Options';
    let shown = '', seen = '';
    function render() {
      const land = wide.matches, c = tint(), rub = s.tool === 'gomme', guiding = s.hasModel && !s.free && !s.whole, freeModel = s.hasModel && s.free && !s.whole;
      for (const b of $('tool').children) press(b, b.dataset.tool === s.tool);
      draw.dataset.outil = s.tool; draw.classList.toggle('felt', FELT.includes(s.brush)); draw.classList.toggle('busy', s.drawing);
      draw.style.setProperty('--auto', s.autoColor); draw.style.setProperty('--tint', c); draw.style.setProperty('--own', names.has(s.color) ? '#4a0a24' : s.color);
      thick.show(s.size); opac.show(s.opacity); liss.show(s.lissage);
      for (const [id, on] of [['undo', s.canUndo], ['redo', s.canRedo], ['clear', s.canClear]]) $(id).disabled = !on;
      // Couleurs : une seule est levée, aucune avec la gomme.
      press($('auto'), !rub && s.auto); press($('all'), !rub && !s.auto && !names.has(s.color));
      roving(pencils, b => !rub && !s.auto && b.dataset.c === s.color);
      if (!s.auto && seen !== s.color) {
        seen = s.color; const b = pencils.querySelector('[aria-pressed=true]');
        if (b) { const x = b.offsetLeft - pencils.offsetLeft; pencils.scrollLeft = clamp(pencils.scrollLeft, x + b.offsetWidth - pencils.clientWidth + 12, x - 12); }
      }
      // État et modèle
      $('strip').hidden = !s.hasModel; const menu = menuName(), mb = $('modelMenuBtn');
      mb.classList.toggle('of-model', menu === 'Modèle'); mb.querySelector('.txt').textContent = menu; mb.setAttribute('aria-label', menu);
      $('loupeBtn').setAttribute('aria-checked', s.loupe);
      $('status').hidden = !s.status || !s.hasModel || freeModel; $('statusText').textContent = s.status; $('statusBref').textContent = s.bref;
      const steps = s.progress !== null && s.progress !== undefined;
      $('bar').hidden = $('count').hidden = !steps; $('count').textContent = s.count; $('status').classList.toggle('steps', steps); $('bar').firstChild.style.width = (s.progress || 0) * 100 + '%';
      $('ghost').hidden = !freeModel; $('ghost').textContent = GHOST[s.ghost]; $('mode').hidden = s.whole || !s.hasModel;
      press($('guided'), !s.free); press($('free'), s.free);
      $('keepLines').hidden = !(rub && s.whole); $('keepLines').setAttribute('aria-checked', s.keepLines);
      const pct = Math.round(s.zoom * 100) + ' %';
      $('resetView').hidden = s.atHome; $('resetView').lastChild.textContent = pct; $('resetView').setAttribute('aria-label', `Zoom ${pct}, recentrer la feuille`);
      // L'échantillon n'est retracé que s'il change.
      const name = brushOf(s.brush).name, key = [s.brush, c].join();
      if (shown !== key) {
        shown = key; const cv = $('brushBtn').firstChild;
        cv.classList.toggle('dim', pale(c)); wave(cv, 50, 30, .3, { t: s.brush, c, w: clamp(brushOf(s.brush).size, 14, 34) });
        $('brushBtn').setAttribute('aria-label', `Pinceaux, ${name}`);
      }
    }
    function set(p) { Object.assign(s, p); render(); }

    // Ce que le HUD recouvre de la feuille ; rien à la verticale.
    function insets() {
      if (!wide.matches) return { top: 0, right: 0, bottom: 0, left: 0 };
      const r = stage.getBoundingClientRect(), pad = getComputedStyle($('top'));
      return { top: Math.max(0, $('top').getBoundingClientRect().bottom - r.top, $('status').classList.contains('steps') ? $('status').getBoundingClientRect().bottom - r.top : 0), right: parseFloat(pad.paddingRight) || 0,
        bottom: Math.max(0, r.bottom - $('kit').getBoundingClientRect().top), left: parseFloat(pad.paddingLeft) || 0 };
    }

    place();
    return { set, insets, closeMenus, get menuOpen() { return !!open; }, get menuName() { return menuName(); } };
  }

  const api = { create, width, sizeOf };
  if (typeof module !== 'undefined') module.exports = api; else root.Hud = api;
})(this);
