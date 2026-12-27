{
const { Drawing, drawStroke, extendStroke, fit, score, stars, PASS } = Engine;
const $ = id => document.getElementById(id);
const PAGE = 1000;                                   // largeur logique de la feuille
const BLANK = { id: 'page', name: 'Page blanche', strokes: [] };
const ALL = [BLANK, ...MODELS];
const COLORS = [['Noir', '#1e1e24'], ['Marron', '#7d4a2b'], ['Beige', '#f0b58a'], ['Rouge', '#e2302b'], ['Orange', '#ff861c'], ['Jaune', '#ffc914'],
  ['Vert clair', '#7fc442'], ['Vert', '#1c8a4c'], ['Turquoise', '#16b1c0'], ['Bleu', '#1d43d8'], ['Violet', '#7a3dc2'], ['Rose', '#ff6cad']];
const SIZES = [['Fin', 6, 5], ['Moyen', 13, 10], ['Épais', 28, 17], ['Très épais', 58, 26]];   // nom, trait, pastille
const GHOST = [['Modèle visible', ''], ['Modèle estompé', 'faint'], ['Modèle masqué', 'off']];
const STAR = on => `<svg class="star${on ? ' on' : ''}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.7 5.7 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3 1.2-6.2L3 9.5l6.3-.8z"/></svg>`;
const starRow = n => [1, 2, 3].map(i => STAR(i <= n)).join('');

/* ---------- Sauvegarde : un dessin par modèle ---------- */
const drawings = {};
const db = new Promise(ok => {
  try {
    const r = indexedDB.open('calque', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('dessins');
    r.onsuccess = () => ok(r.result); r.onerror = r.onblocked = () => ok(null);
  } catch { ok(null); }
});
let warned = false;
function lost() { if (!warned) { warned = true; toast('Cet appareil refuse de garder les dessins. Enregistre-les avant de quitter.'); } }
async function save(id) {
  const base = await db, d = drawings[id];
  if (!base) return lost();
  try {
    const t = base.transaction('dessins', 'readwrite');
    t.onerror = t.onabort = lost;
    if (d.steps.length) t.objectStore('dessins').put(JSON.stringify(d), id); else t.objectStore('dessins').delete(id);
  } catch { lost(); }
}
async function loadAll() {
  const base = await db; if (!base) return;
  await new Promise(ok => {
    const r = base.transaction('dessins').objectStore('dessins').openCursor();
    r.onerror = ok;
    r.onsuccess = () => {
      const c = r.result; if (!c) return ok();
      try { const d = Drawing.from(JSON.parse(c.value)); if (d) drawings[c.key] = d; } catch {}
      c.continue();
    };
  });
}

/* ---------- Rendu ---------- */
// Place le carré 100×100 du modèle au centre de la feuille.
const place = d => { const k = Math.min(d.w, d.h) * 0.88 / 100; return { k, x: (d.w - 100 * k) / 2, y: (d.h - 100 * k) / 2 }; };
const isLine = s => s.g !== undefined;
function paint(ctx, d, scale, keep) {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  for (const s of d.visible()) if (keep(s)) drawStroke(ctx, s);
}
function layer(d, scale, keep) {
  const c = document.createElement('canvas'); c.width = Math.round(d.w * scale); c.height = Math.round(d.h * scale);
  paint(c.getContext('2d'), d, scale, keep); return c;
}
// Le dessin seul, sur fond blanc : le coloriage dessous, les contours dessus.
function compose(ctx, d, scale, x = 0, y = 0) {
  ctx.drawImage(layer(d, scale, s => !isLine(s)), x, y); ctx.drawImage(layer(d, scale, isLine), x, y);
}

/* ---------- Accueil ---------- */
const shelves = [['Pour commencer', [BLANK, ...MODELS.slice(0, 8)]], ['Un peu plus long', MODELS.slice(8, 14)], ['Avec des détails', MODELS.slice(14)]];
function showHome() {
  show('home'); current = null; remember('');
  $('shelves').innerHTML = shelves.map(([t, l]) => `<h2>${t}</h2><div class="shelf">${l.map(m =>
    `<button class="sheet" data-id="${m.id}"><canvas></canvas><b>${m.name}</b><small></small></button>`).join('')}</div>`).join('');
  for (const b of document.querySelectorAll('.sheet')) thumb(b, ALL.find(m => m.id === b.dataset.id));
}
function thumb(b, m) {
  const c = b.querySelector('canvas'), r = Math.min(3, devicePixelRatio || 1), g = c.getContext('2d'), info = b.querySelector('small');
  const W = c.width = Math.round(c.clientWidth * r), H = c.height = Math.round(c.clientHeight * r), d = drawings[m.id];
  const started = d && !d.empty, f = started ? fit(d.w, d.h, W, H) : null;
  const x = f ? (W - f.w) / 2 : 0, y = f ? (H - f.h) / 2 : 0;
  const q = f ? place(d) : { k: W * .8 / 100, x: W * .1, y: (H - W * .8) / 2 }, k = f ? f.scale : 1;
  if (!(started && complete(m, d))) {
    g.setTransform(q.k * k, 0, 0, q.k * k, x + q.x * k, y + q.y * k);
    g.lineCap = g.lineJoin = 'round'; g.lineWidth = 1.9; g.strokeStyle = started ? '#d3d6dc' : '#4a0a24';
    for (const s of m.strokes) g.stroke(new Path2D(s));
    g.setTransform(1, 0, 0, 1, 0, 0);
  }
  if (started) compose(g, d, f.scale, x, y);
  if (started && m.strokes.length && complete(m, d)) {
    info.innerHTML = starRow(stars(d.average)); b.setAttribute('aria-label', `${m.name}, réussi à ${d.average} %`);
  } else if (started) info.textContent = 'Commencé';
}

/* ---------- Écran de dessin ---------- */
let current = null, view = null, tool = 'crayon', color = 0, size = 1, ghost = 0, live = null, lastPen = -1e9;
const remember = id => { try { sessionStorage.setItem('ouvert', id); } catch {} };
const complete = (m, d) => m.strokes.length > 0 && d.guided.length >= m.strokes.length;
const guiding = () => current.strokes.length > 0 && !drawings[current.id].free && !complete(current, drawings[current.id]);
const layers = () => [[$('ink').getContext('2d'), s => !isLine(s)], [$('lines').getContext('2d'), isLine]];

function show(id) { $('note').className = ''; $('toast').classList.remove('show'); for (const m of ['home', 'draw', 'done']) $(m).hidden = m !== id; scrollTo(0, 0); }

function openDrawing(id) {
  current = ALL.find(m => m.id === id); if (!current) return showHome();
  remember(id); show('draw'); ghost = 0;
  $('strip').hidden = !current.strokes.length;
  const box = $('stage').getBoundingClientRect();
  if (!drawings[id] || !drawings[id].steps.length) {
    const free = !!drawings[id]?.free;
    drawings[id] = new Drawing(PAGE, Math.round(PAGE * box.height / box.width)); drawings[id].free = free;
  }
  if (tool === 'gomme') tool = 'crayon';
  layout(); picks();
}
// Ajuste la feuille à l'écran ; le dessin garde ses proportions quand on tourne le téléphone.
function layout() {
  if (!current || $('draw').hidden) return;
  finishStroke();
  const d = drawings[current.id], box = $('stage').getBoundingClientRect();
  view = fit(d.w, d.h, box.width, box.height);
  $('paper').style.width = view.w + 'px'; $('paper').style.height = view.h + 'px';
  view.r = view.scale * Math.min(3, devicePixelRatio || 1);
  for (const c of $('paper').querySelectorAll('canvas')) { c.width = Math.round(d.w * view.r); c.height = Math.round(d.h * view.r); }
  refresh(true);
}
function refresh(repaint) {
  const d = drawings[current.id], on = guiding(), total = current.strokes.length, n = d.guided.length;
  if (repaint) for (const [ctx, keep] of layers()) paint(ctx, d, view.r, keep);
  $('undo').disabled = !d.canUndo; $('redo').disabled = !d.canRedo; $('clear').disabled = !d.visible().length;
  $('guided').setAttribute('aria-pressed', !d.free); $('free').setAttribute('aria-pressed', d.free);
  const whole = complete(current, d);
  $('statusText').textContent = whole ? `Réussi à ${d.average} %. Ajoute des couleurs !` : on ? `Trait ${n + 1} sur ${total}` : 'À toi de dessiner';
  $('bar').hidden = !on; $('bar').firstChild.style.width = n / total * 100 + '%';
  $('ghost').hidden = on || whole; $('status').hidden = !$('ghost').hidden; $('ghost').textContent = GHOST[ghost][0];
  $('mode').hidden = whole;
  document.querySelector('[data-tool=gomme]').disabled = on;
  if (on && tool === 'gomme') { tool = 'crayon'; picks(); }
  // Le modèle, sous l'encre
  const p = place(d), key = [current.id, d.w, d.h, on, n, whole].join();
  $('model').setAttribute('class', on ? '' : GHOST[ghost][1]);
  if ($('model').dataset.key !== key) {
    $('model').dataset.key = key; $('model').setAttribute('viewBox', `0 0 ${d.w} ${d.h}`);
    $('model').innerHTML = `<g transform="translate(${p.x} ${p.y}) scale(${p.k})">${current.strokes.map((s, i) =>
      `<path d="${s}" ${on && i === n ? 'pathLength="1"' : ''} class="${whole || (on && i < n) ? 'past' : on && i === n ? 'now' : ''}"/>`).join('')}</g>`;
    if (on) {
      const [, x, y] = current.strokes[n].match(/M(\S+) ([-\d.]+)/);
      $('model').firstChild.insertAdjacentHTML('beforeend', `<circle cx="${x}" cy="${y}" r="2.2"/>`);
    }
  }
}
function picks() {
  for (const b of $('tool').children) b.setAttribute('aria-pressed', b.dataset.tool === tool);
  [...$('size').children].forEach((b, i) => b.setAttribute('aria-pressed', i === size));
  [...$('tray').children].forEach((b, i) => b.setAttribute('aria-pressed', tool !== 'gomme' && i === color));
  $('kit').className = 'is-' + tool;
}

/* ---------- Le geste ---------- */
// La feuille ne suit qu'un doigt ; le stylet a priorité sur la paume.
const spot = e => { const r = $('paper').getBoundingClientRect(); return [(e.clientX - r.left) / view.scale, (e.clientY - r.top) / view.scale]; };
$('paper').addEventListener('pointerdown', e => {
  if (e.button > 0) return;
  e.preventDefault();
  if (e.pointerType === 'pen') { if (live && live.type !== 'pen') cancelStroke(); lastPen = performance.now(); }
  else if (performance.now() - lastPen < 2000) return;
  if (live) return;
  const [x, y] = spot(e);
  live = { id: e.pointerId, type: e.pointerType, s: { t: tool, c: COLORS[color][1], w: SIZES[size][1] * (tool === 'gomme' ? 1.6 : 1), p: [Math.round(x * 10) / 10, Math.round(y * 10) / 10] } };
  try { $('paper').setPointerCapture(e.pointerId); } catch {}
  drawLive();
});
$('paper').addEventListener('pointermove', e => {
  if (!live || e.pointerId !== live.id) return;
  if (e.pointerType === 'pen') lastPen = performance.now();
  const all = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
  let moved = false;
  for (const q of all.length ? all : [e]) moved = extendStroke(live.s, ...spot(q)) || moved;
  if (moved && !live.frame) live.frame = requestAnimationFrame(() => { if (live) { live.frame = 0; drawLive(); } });
});
for (const t of ['pointerup', 'pointercancel']) $('paper').addEventListener(t, e => { if (live && e.pointerId === live.id) finishStroke(); });
function drawLive() {
  const ctx = live.s.t === 'gomme' ? $('ink').getContext('2d') : $('live').getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (live.s.t !== 'gomme') ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.setTransform(view.r, 0, 0, view.r, 0, 0); drawStroke(ctx, live.s);
}
function wipeLive() { const c = $('live'), g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); }
function cancelStroke() { const erased = live.s.t === 'gomme'; live = null; wipeLive(); if (erased) refresh(true); }

const guides = {};
function guidePoints(d) {                               // le trait du modèle, en points
  if (!guides[d]) {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d);
    const l = p.getTotalLength(), out = [];
    for (let i = 0; i <= 120; i++) { const q = p.getPointAtLength(l * i / 120); out.push(q.x, q.y); }
    guides[d] = out;
  }
  return guides[d];
}
const praise = n => n >= 90 ? 'Superbe' : n >= 75 ? 'Très bien' : n >= 60 ? 'Bien' : 'Pas mal';
function finishStroke() {
  if (!live) return;
  const { s } = live, d = drawings[current.id];
  live = null; wipeLive();
  if (guiding()) {
    const p = place(d), n = score(s.p.map((v, i) => (v - (i % 2 ? p.y : p.x)) / p.k), guidePoints(current.strokes[d.guided.length]));
    if (n < PASS) return note(s.p, 'Suis la ligne bleue', true);
    s.g = d.guided.length; s.n = n; note(s.p, `${n} ${praise(n)}`);
  }
  d.add(s);
  const ctx = $(isLine(s) ? 'lines' : 'ink').getContext('2d');
  if (s.t !== 'gomme') { ctx.setTransform(view.r, 0, 0, view.r, 0, 0); drawStroke(ctx, s); }
  refresh(false); save(current.id);
}
function note(p, text, miss) {
  const o = $('note'), half = 95, x = p[p.length - 2] * view.scale, y = p[p.length - 1] * view.scale - 42;
  o.textContent = text; o.className = ''; void o.offsetWidth; o.className = 'show' + (miss ? ' miss' : '');
  o.style.left = Math.max(half, Math.min(view.w - half, x)) + 'px'; o.style.top = Math.max(24, Math.min(view.h - 24, y)) + 'px';
}
// iOS : ni défilement, ni zoom, ni loupe pendant qu'on dessine.
for (const t of ['touchstart', 'touchmove']) $('stage').addEventListener(t, e => e.preventDefault(), { passive: false });
for (const t of ['gesturestart', 'dblclick', 'contextmenu']) $('draw').addEventListener(t, e => e.preventDefault());

/* ---------- Boutons ---------- */
const change = f => () => { if (live) return; f(drawings[current.id]); refresh(true); save(current.id); };
$('undo').onclick = change(d => d.undo());
$('redo').onclick = change(d => d.redo());
$('clear').onclick = () => $('ask').showModal();
$('no').onclick = () => $('ask').close();
$('yes').onclick = () => { $('ask').close(); change(d => d.clear())(); };
$('guided').onclick = change(d => { d.free = false; });
$('free').onclick = change(d => { d.free = true; });
$('ghost').onclick = () => { ghost = (ghost + 1) % 3; refresh(false); };
$('back').onclick = showHome;
$('shelves').onclick = e => { const b = e.target.closest('.sheet'); if (b) openDrawing(b.dataset.id); };
$('size').innerHTML = SIZES.map(([n, , px]) => `<button aria-label="${n}"><i style="width:${px}px;height:${px}px"></i></button>`).join('');
$('tray').innerHTML = COLORS.map(([n, c]) => `<button aria-label="${n}"><svg viewBox="0 0 30 80" preserveAspectRatio="xMidYMin meet"><path class="wood" d="M3 30L15 3 27 30z"/><path class="tip" fill="${c}" d="M11 12L15 3 19 12z"/><path class="felt" fill="${c}" d="M10 22V9Q10 4 15 3 20 4 20 9V22z"/><path fill="${c}" d="M3 80V30Q7 25 11 30 15 25 19 30 23 25 27 30V80z"/><path class="felt" fill="${c}" d="M3 32V26Q3 21 8 21H22Q27 21 27 26V32z"/></svg></button>`).join('');
$('tool').onclick = e => { const b = e.target.closest('button'); if (b && !b.disabled) { tool = b.dataset.tool; picks(); } };
$('size').onclick = e => { const b = e.target.closest('button'); if (b) { size = [...$('size').children].indexOf(b); picks(); } };
$('tray').onclick = e => { const b = e.target.closest('button'); if (b) { color = [...$('tray').children].indexOf(b); if (tool === 'gomme') tool = 'crayon'; picks(); } };

let hush;
function toast(t) { $('toast').textContent = t; $('toast').classList.add('show'); clearTimeout(hush); hush = setTimeout(() => $('toast').classList.remove('show'), 3500); }

/* ---------- Fin et enregistrement ---------- */
let picture = null, downloads = null;
window.claude?.use?.('downloads').then(d => { downloads = d; }, () => {});
const framed = (() => { try { return self !== top; } catch { return true; } })();
$('finish').onclick = async () => {
  const d = drawings[current.id], m = current;
  if (d.empty) return toast('Fais d’abord un trait sur la feuille.');
  const c = document.createElement('canvas'), k = 1.6; c.width = Math.round(d.w * k); c.height = Math.round(d.h * k);
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); compose(g, d, k);
  const blob = await new Promise(ok => c.toBlob(ok, 'image/png'));
  if (!blob) return toast('L’image n’a pas pu être créée. Réessaie.');
  if (picture) URL.revokeObjectURL(picture.url);
  picture = { blob, url: URL.createObjectURL(blob), name: `calque-${m.id}.png` };
  $('result').src = picture.url;
  const whole = complete(m, d);
  $('doneTitle').innerHTML = whole ? `<span role="img" aria-label="${stars(d.average)} étoiles sur 3">${starRow(stars(d.average))}</span>` : 'C’est fini !';
  $('doneText').textContent = whole ? `Tes traits suivent le modèle à ${d.average} %.` : 'Le modèle s’efface, il ne reste que ton dessin.';
  show('done');
};
$('share').onclick = async () => {
  const file = new File([picture.blob], picture.name, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try { return await navigator.share({ files: [file] }); } catch (e) { if (e.name === 'AbortError') return; }
  }
  if (downloads) { try { await downloads.save({ filename: picture.name, data: picture.blob }); return toast('Dessin enregistré'); } catch { return; } }
  if (!framed) { const a = document.createElement('a'); a.href = picture.url; a.download = picture.name; return a.click(); }
  toast('Garde le doigt appuyé sur le dessin, puis choisis « Enregistrer dans Photos ».');
};
$('resume').onclick = () => openDrawing(current.id);
$('other').onclick = showHome;

/* ---------- Démarrage ---------- */
addEventListener('resize', () => { layout(); });
addEventListener('pagehide', finishStroke);
document.addEventListener('visibilitychange', () => { if (document.hidden) finishStroke(); });
const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
$('install').hidden = framed || standalone || navigator.standalone === undefined;
if (!framed && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
navigator.storage?.persist?.().catch(() => {});
loadAll().then(() => { let id = ''; try { id = sessionStorage.getItem('ouvert'); } catch {} if (id) openDrawing(id); else showHome(); });
}
