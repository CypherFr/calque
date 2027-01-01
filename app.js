// Calque : relie les modules. Accueil, mode guidé, couleur Auto, sauvegarde, fin.
{
const { Drawing, drawStroke, paint, horsChamp, box, createLive, BRUSHES, fit, couverture, suit, FAIT, stars } = Engine;
const $ = id => document.getElementById(id);
const PAGE = 1000;                                   // petit côté de la feuille, en unités de page
const BLANK = { id: 'page', name: 'Page blanche', strokes: [] };
const ALL = [BLANK, ...MODELS];
const STAR = on => `<svg class="star${on ? ' on' : ''}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.7 5.7 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3 1.2-6.2L3 9.5l6.3-.8z"/></svg>`;
const starRow = n => [1, 2, 3].map(i => STAR(i <= n)).join('');
const dpr = () => Math.min(3, devicePixelRatio || 1);

/* ---------- Réglages, gardés d'une fois sur l'autre ---------- */
// sizes : position de la réglette (0..1) pour chaque pinceau, et pour la gomme.
const prefs = { brush: 'stylo', sizes: {}, opacity: 1, color: Couleurs.PALETTE[0][1], auto: true, recent: [], keepLines: true, lissage: .6, loupe: true, loupeVue: false, gestesVus: false };
try {
  const o = JSON.parse(localStorage.getItem('calque')) || {};
  for (const k in prefs) if (typeof o[k] === typeof prefs[k] && Array.isArray(o[k]) === Array.isArray(prefs[k])) prefs[k] = o[k];
  if (!BRUSHES.some(b => b.id === prefs.brush)) prefs.brush = 'stylo';
  if (!/^#[0-9a-f]{6}$/.test(prefs.color)) prefs.color = Couleurs.PALETTE[0][1];
} catch {}
let later = 0;
function keep() { clearTimeout(later); later = 0; try { localStorage.setItem('calque', JSON.stringify(prefs)); } catch {} }
const keepSoon = () => { later ||= setTimeout(keep, 300); };

/* ---------- Sauvegarde : un dessin par modèle ---------- */
const drawings = {};
let db = null;
// La base s'ouvre au premier besoin, et de nouveau si le système a coupé la connexion (fréquent sur iOS au retour d'arrière-plan).
const ouvrir = () => db ||= new Promise(ok => {
  try {
    const r = indexedDB.open('calque', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('dessins');
    r.onsuccess = () => { r.result.onclose = () => { db = null; }; r.result.onversionchange = () => { r.result.close(); db = null; }; ok(r.result); };
    r.onerror = r.onblocked = () => ok(null);
  } catch { ok(null); }
});
let warned = false;
function lost() { if (!warned) { warned = true; toast('Cet appareil refuse de garder les dessins. Enregistre-les avant de quitter.'); } }
// Le dessin entier est écrit à chaque fois : un essai réussi rattrape ceux qui ont échoué.
async function save(id, encore = true) {
  const base = await ouvrir(), d = drawings[id];
  const rate = () => { db = null; if (encore) save(id, false); else lost(); };
  if (!base) return rate();
  try {
    const t = base.transaction('dessins', 'readwrite'); let dit = false;
    t.onerror = t.onabort = () => { if (!dit) { dit = true; rate(); } };
    t.oncomplete = () => { warned = false; };
    if (d.steps.length) t.objectStore('dessins').put(JSON.stringify(d), id); else t.objectStore('dessins').delete(id);
    t.commit?.();                                      // l'appli peut être fermée juste après
  } catch { rate(); }
}
async function loadAll() {
  const base = await ouvrir(); if (!base) return;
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
// Une vignette : le carré du modèle et toute l'encre.
const carre = d => { const c = Math.min(d.w, d.h); return d.bounds({ x: (d.w - c) / 2, y: (d.h - c) / 2, w: c, h: c }); };
// L'écran de dessin au départ : le modèle au plus près, et toute l'encre, pour profiter de la place dans les deux sens.
function cadre(d) {
  if (!current.strokes.length) return carre(d);
  const p = place(d), marge = 5, b = boites[current.id] ||= current.strokes.reduce((b, s) => {
    guide(s).pts.forEach((v, i) => { const a = i % 2; b[a] = Math.min(b[a], v); b[a + 2] = Math.max(b[a + 2], v); }); return b;
  }, [100, 100, 0, 0]);
  return d.bounds({ x: p.x + (b[0] - marge) * p.k, y: p.y + (b[1] - marge) * p.k, w: (b[2] - b[0] + 2 * marge) * p.k, h: (b[3] - b[1] + 2 * marge) * p.k });
}
const boites = {};
// Le dessin seul : le coloriage dessous, les contours dessus. m place la page dans le canvas.
function compose(ctx, d, m) {
  for (const which of ['ink', 'lines']) {
    const c = document.createElement('canvas'); c.width = ctx.canvas.width; c.height = ctx.canvas.height;
    paint(c.getContext('2d'), d, m, which); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(c, 0, 0); c.width = 0;
  }
}

/* ---------- Accueil ---------- */
const shelves = [['Pour commencer', [BLANK, ...MODELS.slice(0, 8)]], ['Un peu plus long', MODELS.slice(8, 14)], ['Avec des détails', MODELS.slice(14)]];
function showHome() {
  end(); job = 0; for (const p of [base, net, netLignes, demi, demiLignes]) p.vide(); show('home'); current = null; remember('');
  $('shelves').innerHTML = shelves.map(([t, l]) => `<h2>${t}</h2><div class="shelf">${l.map(m =>
    `<button class="sheet" data-id="${m.id}"><canvas></canvas><b>${m.name}</b><small></small></button>`).join('')}</div>`).join('');
  for (const b of document.querySelectorAll('.sheet')) thumb(b, ALL.find(m => m.id === b.dataset.id));
}
function thumb(b, m) {
  const c = b.querySelector('canvas'), r = dpr(), g = c.getContext('2d'), info = b.querySelector('small');
  const W = c.width = Math.round(c.clientWidth * r), H = c.height = Math.round(c.clientHeight * r), d = drawings[m.id];
  const started = d && !d.empty, whole = started && complete(m, d);
  let v = { k: 1, x: 0, y: 0 }, q = { k: W * .8 / 100, x: W * .1, y: (H - W * .8) / 2 };
  if (started) {
    const a = carre(d), { scale: k } = fit(a.w, a.h, W, H);
    v = { k, x: (W - a.w * k) / 2 - a.x * k, y: (H - a.h * k) / 2 - a.y * k }; q = place(d);
  }
  if (!whole) {
    g.setTransform(q.k * v.k, 0, 0, q.k * v.k, v.x + q.x * v.k, v.y + q.y * v.k);
    g.lineCap = g.lineJoin = 'round'; g.lineWidth = 1.9; g.strokeStyle = started ? '#d3d6dc' : '#4a0a24';
    for (const s of m.strokes) g.stroke(new Path2D(s));
  }
  if (started) compose(g, d, v);
  if (whole) {
    info.innerHTML = starRow(stars(d.average)); b.setAttribute('aria-label', `${m.name}, réussi à ${d.average} %`);
  } else if (started) info.textContent = 'Commencé';
}

/* ---------- Écran de dessin ---------- */
let current = null, ghost = 0, tool = 'pinceau', autoColor = prefs.color, geste = null, reveal = 0;
const remember = id => { try { sessionStorage.setItem('ouvert', id); } catch {} };
const doc = () => drawings[current.id];
const complete = (m, d) => m.strokes.length > 0 && guidesDe(m, d).next(m.strokes.length) < 0;
// Donne au dessin les traits de son modèle, à leur place sur la page, pour qu'il sache où il en est.
function guidesDe(m, d) {
  let g; d.guides ||= () => g ||= (({ k, x, y }) => m.strokes.map(s => ({ u: k, p: guide(s).pts.map((a, i) => a * k + (i % 2 ? y : x)) })))(place(d)); return d;
}
const guiding = () => current.strokes.length > 0 && !doc().free && !complete(current, doc());
const sizeKey = () => tool === 'gomme' ? 'gomme' : prefs.brush;
const size = () => prefs.sizes[sizeKey()] ?? Hud.sizeOf(sizeKey());
const width = () => Hud.width(sizeKey(), size());
const tint = () => prefs.auto ? autoColor : prefs.color;

function show(id) { $('note').className = ''; $('toast').classList.remove('show'); loupe?.end(); loupe?.taire(); for (const m of ['home', 'draw', 'done']) $(m).hidden = m !== id; scrollTo(0, 0); }

function openDrawing(id) {
  current = ALL.find(m => m.id === id); if (!current) return showHome();
  remember(id); show('draw'); ghost = 0; tool = 'pinceau';
  hud.closeMenus(); hud.set({ hasModel: current.strokes.length > 0 });      // la bande d'état compte dans la place laissée à la feuille
  if (!drawings[id]?.steps.length) {
    const i = hud.insets(), w = $('stage').clientWidth - i.left - i.right, h = $('stage').clientHeight - i.top - i.bottom, c = Math.max(1, Math.min(w, h));
    const d = new Drawing(Math.round(PAGE * Math.min(1.5, w / c)), Math.round(PAGE * h / c)); d.free = !!drawings[id]?.free; drawings[id] = d;
  }
  guidesDe(current, doc()); layout(); view.reset(false); refresh();
  if (!prefs.gestesVus && navigator.maxTouchPoints > 0) { prefs.gestesVus = true; keep(); loupe.dire('Écarte deux doigts pour zoomer. Touche à deux doigts pour annuler.', hud.insets()); }
}

/* La vue. Les canvas ont la taille de l'écran ; m = { k, x, y, r, W, H, v } est la vue, en pixels de canvas, pour laquelle ils sont peints.
   Tant qu'ils ne sont pas repeints pour la vue v (trouble), on déplace leur image, et #loin montre autour le dessin entier en plus grossier :
   il n'y a donc jamais de blanc. Le repeint net se fait à l'abri, par petits bouts, puis tout est échangé d'un coup.
   S'il promet d'être long, une image à demi-définition, quatre fois plus vite prête, prend d'abord la place. */
let m = null, v = null, cost = 0, last = 0, laying = false, job = 0, trouble = false, autour = false, bouge = false, vu = 0, presque = null;
const COUCHES = ['ink', 'lines'], pen = $('ink').getContext('2d'), g2 = id => { const g = $(id).getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); return g; };
function layout() {
  if (!current || $('draw').hidden) return;
  laying = true; view.setHome(cadre(doc()), hud.insets()); laying = false;  // peut terminer le trait en cours : avant de toucher aux canvas
  v = view.v; bouge = false; repaint(); zoomed();
}
function onView(w, moving) {
  v = w; bouge = moving; vu = performance.now(); if (laying || !current) return;
  const cost = duree();
  // Un petit dessin se repeint tout de suite, même en route.
  if (moving ? cost < 14 && vu - last > 130 : cost < 24) repaint();
  else { trouble = true; $('paper').dataset.flou = ''; if (!autour) deplie(); glisse(); veille(); }
  zoomed();
}
const target = () => { const r = dpr(), s = $('stage'); return { k: v.k * r, x: v.x * r, y: v.y * r, r, v, W: Math.max(1, Math.round(s.clientWidth * r)), H: Math.max(1, Math.round(s.clientHeight * r)) }; };
const inkOf = d => d.visible().filter(s => s.g === undefined), linesOf = d => d.visible().filter(s => s.g !== undefined || (s.t === 'gomme' && s.l));
// Ce que coûterait un repeint complet, en ms : mesuré au dernier, et réévalué quand des traits s'ajoutent.
const duree = () => Math.max(cost, base.n ? base.ms / base.n * inkOf(doc()).length : 0);
// Repeint la feuille, nette, pour la vue actuelle, tout de suite.
function repaint() {
  const t = performance.now(); m = target(); prepare(m); taille('live');
  for (const id of COUCHES) { taille(id); layer(id); }
  last = performance.now(); if (base.neuf || !base.canvas) cost = last - t; base.neuf = false; clair(); veille();
}
function taille(id) { const c = $(id); if (c.width !== m.W) c.width = m.W; if (c.height !== m.H) c.height = m.H; c.style.transform = ''; }
function clair() { trouble = false; delete $('paper').dataset.flou;      // data-flou : pas encore net, pour les tests
  presque = null; for (const p of [net, netLignes, demi, demiLignes]) p.vide(); replie(); }
function replie() { autour = false; $('loin').style.visibility = 'hidden'; }

// Une couche peinte pas à pas dans son propre canvas : les n premiers pas d'une liste, pour une vue. Elle ne repart de zéro que si la vue ou le passé change.
class Pile {
  n = 0; ms = 0;
  // depuis : une pile plus courte de la même liste, d'où partir. Rend faux si l'heure fin est passée avant la fin.
  avance(list, n, to, fin = Infinity, depuis) {
    const key = [to.k, to.x, to.y, to.W, to.H].join(), c = this.canvas ||= document.createElement('canvas');
    if (this.key !== key || this.n > list.length || (this.n && this.pas !== list[this.n - 1])) {
      if (c.width !== to.W || c.height !== to.H) { c.width = to.W; c.height = to.H; }
      const g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, to.W, to.H);
      Object.assign(this, { key, n: 0, ms: 0, neuf: true }); if (depuis?.key === key) { g.drawImage(depuis.canvas, 0, 0); this.n = depuis.n; this.pas = depuis.pas; }
    }
    if (this.n >= n) return true;
    const g = c.getContext('2d'), t = performance.now(); let u = t; g.setTransform(to.k, 0, 0, to.k, to.x, to.y);
    do {                                                 // au moins un trait par tranche, même en retard : on finit toujours
      const s = this.pas = list[this.n++]; if (horsChamp(s, to, to.W, to.H)) continue;
      drawStroke(g, s); u = performance.now();
    } while (this.n < n && u <= fin);
    this.ms += u - t; return this.n >= n;
  }
  vide() { if (this.canvas) this.canvas.width = this.canvas.height = 0; this.canvas = null; this.key = ''; this.n = this.ms = 0; }
}
// base : tout le coloriage sauf les derniers pas ; annuler ne redessine ainsi que quelques traits. loin.base : pareil, pour l'image grossière.
// net, netLignes : les couches nettes en préparation. demi, demiLignes : les mêmes à demi-définition.
const LAST = 12, base = new Pile, net = new Pile, netLignes = new Pile, demi = new Pile, demiLignes = new Pile, loin = { base: new Pile, ink: new Pile, lines: new Pile, to: null };
function prepare(to, fin) { const list = inkOf(doc()), n = list.length - LAST; if (n >= LAST) return base.avance(list, n, to, fin); base.vide(); return true; }
function layer(which) {
  if (which === 'lines') return paint($('lines').getContext('2d'), doc(), m, which);
  prepare(m); if (!base.canvas) return paint(pen, doc(), m, which);
  pen.setTransform(1, 0, 0, 1, 0, 0); pen.clearRect(0, 0, m.W, m.H); pen.drawImage(base.canvas, 0, 0);
  pen.setTransform(m.k, 0, 0, m.k, m.x, m.y); for (const s of inkOf(doc()).slice(base.n)) if (!horsChamp(s, m, m.W, m.H)) drawStroke(pen, s);
}

// Le travail de fond, par tranches : la feuille nette d'abord, l'image grossière ensuite. Rien tant que les doigts bougent la vue.
// Pendant un geste, une courte tranche par image. Sinon les tranches s'enchaînent, assez courtes pour qu'un doigt posé n'attende pas.
const relais = new MessageChannel; relais.port1.onmessage = () => { if (job === 2) tranche(); };
function veille() {
  if (job) return;
  if (geste || bouge) { job = 1; requestAnimationFrame(() => { if (job === 1) tranche(); }); } else { job = 2; relais.port2.postMessage(0); }
}
function tranche() {
  job = 0; if (!current || $('draw').hidden) return;
  const t = performance.now(), fin = t + (geste ? 4 : 10), d = doc();
  if (bouge && t - vu < 100) return veille();
  if (!trouble) { if (!geste && !grossir(fin)) veille(); return; }
  const to = target(), ink = inkOf(d), lines = linesOf(d), gomme = geste?.tool === 'gomme';      // la gomme travaille dans ink et lines : on attend qu'elle ait fini
  if (presque !== v && !gomme && duree() > 150) {
    const moitie = { k: to.k / 2, x: to.x / 2, y: to.y / 2, W: Math.ceil(to.W / 2), H: Math.ceil(to.H / 2) };
    if (demi.avance(ink, ink.length, moitie, fin) && demiLignes.avance(lines, lines.length, moitie, fin)) { echange(to, demi, demiLignes, 2); presque = v; replie(); demi.vide(); demiLignes.vide(); }
    return veille();
  }
  const fini = prepare(to, fin) && net.avance(ink, ink.length, to, fin, base.canvas && base) && netLignes.avance(lines, lines.length, to, fin);
  if (!fini || gomme) return veille();
  echange(to, net, netLignes, 1); base.neuf = false; clair(); veille();
}
// Les couches préparées, agrandies z fois, prennent la place de celles qu'on voit.
function echange(to, encre, lignes, z) {
  m = to; for (const [id, { canvas: c }] of [['ink', encre], ['lines', lignes]]) { taille(id); const g = g2(id); g.clearRect(0, 0, m.W, m.H); g.drawImage(c, 0, 0, c.width * z, c.height * z); }
  if (!geste) taille('live');
}
// Tout le dessin dans une petite image, avec de la marge pour qu'un trait qui dépasse ne la fasse pas refaire.
function grossir(fin) {
  const d = doc(), b = d.bounds(); let to = loin.to;
  if (!to || to.d !== d || b.x < to.a.x || b.y < to.a.y || b.x + b.w > to.a.x + to.a.w || b.y + b.h > to.a.y + to.a.h || to.a.w * to.a.h > 4 * b.w * b.h) {
    const a = { x: b.x - b.w * .15, y: b.y - b.h * .15, w: b.w * 1.3, h: b.h * 1.3 }, k = 1100 / Math.max(a.w, a.h); loin.to = to = { d, a, k, x: -a.x * k, y: -a.y * k, W: Math.ceil(a.w * k), H: Math.ceil(a.h * k) };
  }
  const ink = inkOf(d), lines = linesOf(d), n = ink.length - LAST;
  return (n < LAST || loin.base.avance(ink, n, to, fin)) && loin.ink.avance(ink, ink.length, to, fin, n < LAST ? null : loin.base) && loin.lines.avance(lines, lines.length, to, fin);
}
// Un pas annulé ou rétabli avant que la feuille soit nette : seule sa place est refaite, d'après l'image grossière. Le repeint net suit.
function retouche(s) {
  if (!grossir(performance.now() + 250)) return repaint();
  fige(); if (s.g !== undefined || s.l || s.t === 'vide') layer('lines');
  if (s.g !== undefined) return;
  const g = g2('ink'), { to } = loin, k = m.k / to.k, b = s.t === 'vide' ? null : box(s);
  g.save(); g.beginPath(); if (b) g.rect(Math.floor(b.x0 * m.k + m.x) - 2, Math.floor(b.y0 * m.k + m.y) - 2, Math.ceil((b.x1 - b.x0) * m.k) + 5, Math.ceil((b.y1 - b.y0) * m.k) + 5); else g.rect(0, 0, m.W, m.H);
  g.clip(); g.clearRect(0, 0, m.W, m.H); if (loin.ink.canvas) g.drawImage(loin.ink.canvas, m.x - to.x * k, m.y - to.y * k, to.W * k, to.H * k); g.restore();
}
// Prépare #loin au début d'un mouvement : tout le dessin, moins ce que l'image nette montre déjà.
function deplie() {
  autour = true; const c = $('loin'), { to } = loin; if (!to || to.d !== doc()) return;
  if (c.width !== to.W || c.height !== to.H) { c.width = to.W; c.height = to.H; }
  const g = g2('loin'), k = to.k / m.k; g.clearRect(0, 0, to.W, to.H);
  for (const id of COUCHES) if (loin[id].canvas) g.drawImage(loin[id].canvas, 0, 0);
  g.clearRect(to.x - m.x * k, to.y - m.y * k, m.W * k, m.H * k); c.style.visibility = 'visible';
}
// Montre les images déjà peintes à la place qu'elles ont dans la vue v.
function glisse() {
  const mat = (k, x, y) => `matrix(${k},0,0,${k},${x},${y})`, s = v.k / m.v.k, { to } = loin;
  for (const id of COUCHES) $(id).style.transform = mat(s, v.x - m.v.x * s, v.y - m.v.y * s);
  if (to) $('loin').style.transform = mat(v.k / to.k, v.x - to.x * v.k / to.k, v.y - to.y * v.k / to.k);
}
// On dessine avant que la feuille soit nette : les images sont recopiées telles quelles à la vue v, et le repeint continue pendant le trait.
function fige() {
  if (!trouble || m.v === v) return;
  const de = m, s = v.k / de.v.k, X = (v.x - de.v.x * s) * de.r, Y = (v.y - de.v.y * s) * de.r, { to } = loin, copie = document.createElement('canvas'); m = target(); copie.width = m.W; copie.height = m.H;      // un canvas dessiné sur lui-même : Safari n'est pas sûr
  for (const id of COUCHES) {
    const c = $(id), g = g2(id), q = copie.getContext('2d'); q.clearRect(0, 0, m.W, m.H); q.drawImage(c, 0, 0); g.clearRect(0, 0, m.W, m.H); g.setTransform(s, 0, 0, s, X, Y); g.drawImage(copie, 0, 0); g.setTransform(1, 0, 0, 1, 0, 0); c.style.transform = '';
    if (!to || to.d !== doc() || !loin[id].canvas) continue;
    const k = m.k / to.k; g.save(); g.beginPath(); g.rect(0, 0, m.W, m.H); g.rect(X, Y, de.W * s, de.H * s); g.clip('evenodd');
    g.setTransform(k, 0, 0, k, m.x - to.x * k, m.y - to.y * k); g.drawImage(loin[id].canvas, 0, 0); g.restore();
  }
  copie.width = 0; replie();
}
function zoomed() {
  $('model').firstElementChild?.setAttribute('transform', `translate(${v.x} ${v.y}) scale(${v.k})`);
  hud.set({ zoom: view.zoom, atHome: view.home, scale: v.k });
}

function refresh() {
  const d = doc(), on = guiding(), total = current.strokes.length, whole = complete(current, d), n = d.guided.length;
  if (on && prefs.auto) autoColor = Couleurs.trait(current, d.next(total));
  hud.set({
    tool, brush: prefs.brush, size: size(), opacity: prefs.opacity, color: prefs.color, auto: prefs.auto, autoColor, recent: prefs.recent, loupe: prefs.loupe, lissage: prefs.lissage,
    hasModel: total > 0, free: d.free, whole, ghost, keepLines: prefs.keepLines, canUndo: d.canUndo, canRedo: d.canRedo, canClear: d.visible().length > 0,
    status: whole ? `Réussi à ${d.average} %. Ajoute des couleurs !` : on ? `Trait ${n + 1} sur ${total}` : 'À toi de dessiner', bref: whole ? `${d.average} %, colorie` : '', progress: on ? (n + Math.min(.95, d.suivi(d.next(total)).part)) / total : null, count: `${n + 1}/${total}`
  });
  drawModel(d, on, whole);
}

/* ---------- Le modèle, sous l'encre ---------- */
const svgPath = d => { const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d); return p; };
const paths = {}, path = d => paths[d] ||= new Path2D(d), guides = {};
function guide(d) {                                     // un trait du modèle : sa longueur, et 121 points
  if (!guides[d]) {
    const p = svgPath(d), l = p.getTotalLength(), pts = [];
    for (let i = 0; i <= 120; i++) { const q = p.getPointAtLength(l * i / 120); pts.push(q.x, q.y); }
    guides[d] = { l, pts };
  }
  return guides[d];
}
// La bande rayée à recouvrir : aussi large que le pinceau, sans noyer un petit détail, et d'une autre teinte que l'encre.
const HUES = [['#a9c1ff', '#4b74ee'], ['#ffd0a1', '#f58a1f']];      // clair, foncé
const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const near = (a, b) => Math.hypot(...rgb(a).map((x, i) => x - rgb(b)[i])) < 120;
function bandOf(d, w) {
  const { l, pts } = guide(d), wide = Math.max(1.5, Math.min(w, 5.5, l * .13)), hue = HUES.find(h => !h.some(c => near(c, tint()))) || HUES[0];
  const n = Math.max(1, Math.round(l / (wide * 1.3) / 2) * 2 + 1), seg = l / n;      // n impair : un segment clair à chaque bout
  return { d, l, w: wide, seg, clair: hue[0], fonce: hue[1], x: pts[0], y: pts[1] };
}
let scene = null;                          // ce que montre le modèle, aussi pour la loupe
function drawModel(d, on, whole) {
  const p = place(d), next = on ? d.next(current.strokes.length) : -1, alive = d.lines(), mode = on ? '' : ['', 'faint', 'off'][ghost];
    const band = on ? bandOf(current.strokes[next], Hud.width(prefs.brush, prefs.sizes[prefs.brush] ?? Hud.sizeOf(prefs.brush)) / p.k) : null;
  const ou = on && d.suivi(next).ou; if (ou) { band.x = +((ou[0] - p.x) / p.k).toFixed(1); band.y = +((ou[1] - p.y) / p.k).toFixed(1); }      // la pastille : là où reprendre
  const past = i => whole || (on && !!alive[i]);
  const shape = [current.id, d.w, d.h, next, current.strokes.map((_, i) => +past(i)).join('')].join(), key = band ? [shape, band.w, band.clair, band.x, band.y].join() : shape;
  scene = { p, band, grey: mode === 'off' ? [] : current.strokes.filter((_, i) => !past(i) && i !== next), alpha: mode === 'faint' ? .4 : 1 };
  $('model').setAttribute('class', mode);
  if ($('model').dataset.key === key) return;
  const fresh = $('model').dataset.shape !== shape;    // un nouveau trait à suivre : la bande se déroule dans l'ordre du tracé
  Object.assign($('model').dataset, { key, shape });
  $('model').innerHTML = `<g transform="translate(${v.x} ${v.y}) scale(${v.k})"><g transform="translate(${p.x} ${p.y}) scale(${p.k})">${current.strokes.map((s, i) =>
    `<path d="${s}" class="${past(i) || i === next ? 'past' : ''}"/>`).join('')}${band ? `<g class="band" stroke-width="${band.w}"><path d="${band.d}" style="stroke:${band.clair}"/><path d="${band.d}" style="stroke:${band.fonce}"/><circle cx="${band.x}" cy="${band.y}" r="${Math.max(1.5, band.w * .5) + .5}" style="fill:${band.fonce}"/></g>` : ''}</g></g>`;
  cancelAnimationFrame(reveal); if (!band) return;
  const [light, dark] = $('model').querySelectorAll('.band path'), t0 = performance.now(), T = Math.min(900, 250 + band.l * 9);
  const unroll = () => {
    const t = Math.min(1, (performance.now() - t0) / T), e = fresh && !matchMedia('(prefers-reduced-motion: reduce)').matches && t < 1 ? 1 - (1 - t) ** 2 : 1;
    if (e < 1) light.setAttribute('stroke-dasharray', `${band.l * e} ${band.l * 2}`); else light.removeAttribute('stroke-dasharray');
    dark.setAttribute('stroke-dasharray', stripes(band, band.l * e).join(' '));
    if (e < 1) reveal = requestAnimationFrame(unroll);
  };
  unroll();
}
// Tirets foncés jusqu'à la longueur fin : un vide, un plein, un vide…
function stripes({ seg, l }, fin) {
  const out = [0]; let x = 0;
  for (; x + seg < fin; x += 2 * seg) out.push(seg, Math.min(seg, fin - x - seg));
  out.push(l * 2); if (out.length % 2) out.push(0);
  return out;
}
// Le même modèle, tracé dans un canvas dont le repère est celui de la page.
function modelOn(g) {
  const { p, band, grey, alpha } = scene; g.save(); g.translate(p.x, p.y); g.scale(p.k, p.k); g.lineCap = g.lineJoin = 'round';
  g.lineWidth = 1.1; g.strokeStyle = '#c3c7cf'; g.globalAlpha = alpha; for (const d of grey) g.stroke(path(d));
  if (band) {
    g.lineWidth = band.w; g.strokeStyle = band.clair; g.stroke(path(band.d));
    g.lineCap = 'butt'; g.strokeStyle = band.fonce; g.setLineDash(stripes(band, band.l)); g.stroke(path(band.d));
  }
  g.restore();
}

/* ---------- Couleurs ---------- */
// L'encre sous le doigt, ou juste à côté : un trait fin est difficile à viser.
function inkAt({ x, y }, reach) {
  const d = doc(); let c = Couleurs.encre(d, x, y);
  for (let i = 0; !c && i < 8; i++) c = Couleurs.encre(d, x + Math.cos(i * Math.PI / 4) * reach / v.k, y + Math.sin(i * Math.PI / 4) * reach / v.k);
  return c;
}
const onModel = ({ x, y }) => { const p = place(doc()); return [(x - p.x) / p.k, (y - p.y) / p.k]; };
const zoneAt = pt => Couleurs.zone(current, ...onModel(pt));
// La couleur Auto d'un trait qui commence là. Dans le vide, elle ne change pas.
function autoAt(pt) {
  if (guiding()) return Couleurs.trait(current, doc().next(current.strokes.length));
  if (!current.strokes.length) return inkAt(pt, 6) || autoColor;
  return zoneAt(pt) || (doc().free && lineAt(pt)) || autoColor;
}
// En libre, une moustache ou un rayon n'est dans aucune zone : la couleur du trait du modèle le plus proche.
function lineAt(pt) {
  const g = $('live').getContext('2d'), at = onModel(pt); g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
  let i = -1; for (const w of [2, 4, 8]) if (i < 0) { g.lineWidth = w; i = current.strokes.findIndex(s => g.isPointInStroke(path(s), ...at)); }
  g.restore(); return i < 0 ? null : Couleurs.trait(current, i);
}

/* ---------- Le geste ---------- */
const live = createLive({ ink: $('ink'), lines: $('lines'), live: $('live') });
const onScreen = p => ({ x: p.x * v.k + v.x, y: p.y * v.k + v.y });
function start(pt) {
  if (!current || geste || $('ask').open) return false;
  if (hud.menuOpen) { hud.closeMenus(); return false; }
  const d = doc(), eye = pt.type === 'touch' && prefs.loupe;
  geste = { tool, pt, auto: autoColor };
  if (tool === 'pipette') geste.c = inkAt(pt, 8) || zoneAt(pt);
  else {
    const s = geste.s = { t: 'gomme', c: '#000000', w: Math.round(width() * 10) / 10, p: [] };
    if (tool === 'gomme') { if (!(prefs.keepLines && complete(current, d))) s.l = 1; }
    else {
      if (prefs.auto) autoColor = autoAt(pt);
      s.t = prefs.brush; s.c = tint(); if (prefs.opacity < 1) s.o = prefs.opacity;
    }
    const suit = tool !== 'gomme' && guiding();                // un trait à suivre finit dans lines : il passe déjà par-dessus
    fige(); $('live').classList.toggle('dessus', suit); live.begin(s, m, { loupe: eye, haut: suit, force: prefs.lissage }); live.extend([pt]);
  }
  hud.set({ drawing: true, autoColor });
  if (eye) loupe.start(onScreen(pt), hud.insets(), magnify, () => {
    if (!prefs.loupeVue && !loupe.parle) { prefs.loupeVue = true; keep(); loupe.dire(`La loupe montre ce que ton doigt cache. À régler dans ${hud.menuName}.`, hud.insets()); }
  });
}
function move(pts) {
  if (!geste) return;
  geste.pt = pts.at(-1);
  if (geste.s) live.extend(pts); else geste.c = inkAt(geste.pt, 8) || zoneAt(geste.pt);
  loupe.move(onScreen(geste.pt));
}
// Ce que voit la loupe : n px de côté autour de p, agrandis z fois.
function magnify(g, p, n, z) {
  const w = n / z, x = Math.round(p.x * m.r - w / 2), y = Math.round(p.y * m.r - w / 2);
  g.setTransform(z * m.k, 0, 0, z * m.k, (m.x - x) * z, (m.y - y) * z); modelOn(g);
  g.setTransform(1, 0, 0, 1, 0, 0); live.peek(g, x, y, w, z);
  return geste.tool === 'gomme' ? { rayon: geste.s.w / 2 * v.k } : { c: geste.s ? geste.s.c : geste.c };
}
function cancel() {
  if (!geste) return;
  const { s, auto } = geste; geste = null; loupe.end(); live.cancel(); autoColor = auto;
  if (s?.t === 'gomme') {
    if (trouble) veille(); else { layer('ink'); layer('lines'); }          // le repeint en cours rendra ce qu'elle a effacé
  }
  hud.set({ drawing: false, autoColor });
}
const praise = n => n >= 90 ? 'Superbe' : n >= 75 ? 'Très bien' : n >= 60 ? 'Bien' : 'Pas mal';
function end() {
  if (!geste) return;
  const { c, pt, s: begun } = geste, d = doc(); geste = null; loupe.end();
  hud.set({ drawing: false });
  if (!begun) {
    if (!c) return toast('Il n’y a pas de couleur ici.');
    prefs.color = c; prefs.auto = false; tool = 'pinceau'; keepSoon(); return refresh();
  }
  const s = live.end(); if (!s) return;
  if (s.t === 'gomme') {
    d.add(s);      // déjà effacé à l'écran
  } else {
    if (guiding()) {
      // Le trait est toujours gardé. S'il suit la bande, c'est un morceau du trait du modèle, qu'on peut faire en plusieurs fois ; sinon, un dessin à part.
      const g = d.next(current.strokes.length);
      if (suit(s.p, d.guides()[g])) {
        s.g = g; d.add(s); const { part, n } = d.suivi(g);
        if (part >= FAIT) { s.n = n; s.m = 1; d.steps = d.steps.slice(); note(pt, `${n} ${praise(n)}`); }
      } else { d.add(s); note(pt, 'Suis la bande rayée'); }
    } else d.add(s);
    live.pose($(s.g === undefined ? 'ink' : 'lines').getContext('2d'), s);
    if (!prefs.auto && prefs.recent[0] !== s.c) { prefs.recent = [s.c, ...prefs.recent.filter(c => c !== s.c)].slice(0, 6); keepSoon(); }
  }
  refresh(); save(current.id); if (!trouble) prepare(m); veille();
}
function note(at, text) {
  const o = $('note'), { x, y } = onScreen(at), i = hud.insets(), W = $('stage').clientWidth, H = $('stage').clientHeight, half = text.length * 4.6 + 20, put = (a, b, c) => Math.max(a, Math.min(c, b));
  o.textContent = text; o.className = ''; void o.offsetWidth; o.className = 'show';
  o.style.left = put(half + i.left, x, W - half - i.right) + 'px'; o.style.top = put(i.top + 24, y - 42, H - i.bottom - 24) + 'px';
}

/* ---------- Boutons ---------- */
function change(f) { if (geste) return; f(doc()); refresh(); save(current.id); veille(); }
// Seule la couche touchée par le pas annulé ou rétabli est repeinte.
function step(back, said) {
  const d = doc(), s = (back ? d.steps : d.undone).at(-1); if (geste || !s) return;
  change(() => { if (back) d.undo(); else d.redo(); });
  if (trouble) retouche(s);
  else { if (s.g === undefined) layer('ink'); if (s.g !== undefined || s.l || s.t === 'vide') layer('lines'); }
  if (said) { const i = hud.insets(), W = $('stage').clientWidth; note({ x: (W / 2 - v.x) / v.k, y: (i.top + 80 - v.y) / v.k }, back ? 'Annulé' : 'Rétabli'); }
}
const calls = {
  undo: () => step(true), redo: () => step(false), clear: () => $('ask').showModal(), back: showHome, finish, resetView: () => view.reset(true),
  change(p) {
    if (p.auto && !prefs.auto && !guiding()) autoColor = prefs.color;      // on quitte une couleur choisie à la main : Auto part d'elle
    if (p.size !== undefined) prefs.sizes[sizeKey()] = p.size;
    if (p.tool) tool = p.tool;
    for (const k of ['brush', 'opacity', 'color', 'auto', 'keepLines', 'loupe', 'lissage']) if (p[k] !== undefined) prefs[k] = p[k];
    if (p.ghost !== undefined) ghost = p.ghost;
    keepSoon();
    if (p.free !== undefined) change(d => { d.free = p.free; }); else refresh();
  }
};
const hud = Hud.create(calls);
$('no').onclick = () => $('ask').close();
$('yes').onclick = () => { $('ask').close(); change(d => d.clear()); repaint(); };
$('shelves').onclick = e => { const b = e.target.closest('.sheet'); if (b) openDrawing(b.dataset.id); };
addEventListener('keydown', e => {
  if (!current || $('draw').hidden || $('ask').open || !(e.ctrlKey || e.metaKey) || e.altKey) return;
  const k = e.key.toLowerCase(); if (k !== 'z' && k !== 'y') return;
  e.preventDefault(); step(k === 'z' && !e.shiftKey);
});

let hush;
function toast(t) { $('toast').textContent = t; $('toast').classList.add('show'); clearTimeout(hush); hush = setTimeout(() => $('toast').classList.remove('show'), 3500); }

/* ---------- Fin et enregistrement ---------- */
let picture = null, downloads = null;
window.claude?.use?.('downloads').then(d => { downloads = d; }, () => {});
const framed = (() => { try { return self !== top; } catch { return true; } })();
async function finish() {
  end(); const d = doc(), model = current;
  if (d.empty) return toast('Fais d’abord un trait sur la feuille.');
  const a = d.bounds(), k = Math.min(1.6, 4000 / Math.max(a.w, a.h)), c = document.createElement('canvas'); c.width = Math.round(a.w * k); c.height = Math.round(a.h * k);
  const g = c.getContext('2d'); compose(g, d, { k, x: -a.x * k, y: -a.y * k });
  if (d.visible().some(s => s.t === 'gomme') && !g.getImageData(0, 0, c.width, c.height).data.some((a, i) => i % 4 === 3 && a)) return toast('Tout est gommé. Fais d’abord un trait sur la feuille.');
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  const blob = await new Promise(ok => c.toBlob(ok, 'image/png'));
  if (current !== model || $('draw').hidden) return;      // on est parti entre-temps
  if (!blob) return toast('L’image n’a pas pu être créée. Réessaie.');
  if (picture) URL.revokeObjectURL(picture.url);
  picture = { blob, url: URL.createObjectURL(blob), name: `calque-${model.id}.png` };
  $('result').src = picture.url;
  const whole = complete(model, d);
  $('doneTitle').innerHTML = whole ? `<span role="img" aria-label="${stars(d.average)} étoiles sur 3">${starRow(stars(d.average))}</span>` : 'C’est fini !';
  $('doneText').textContent = whole ? `Tes traits suivent le modèle à ${d.average} %.` : 'Le modèle s’efface, il ne reste que ton dessin.';
  show('done');
}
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
// L'appli part en arrière-plan : le trait en cours est gardé (avant que la vue n'y touche), les réglages aussi.
const pause = () => { end(); keep(); };
addEventListener('pagehide', pause);
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
const loupe = Loupe.create($('stage'));
const view = View.create($('stage'), { start, move, end, cancel, view: onView, undo: () => step(true, true), redo: () => step(false, true) }, $('draw'));
const sizer = new ResizeObserver(layout); sizer.observe($('stage')); sizer.observe($('top'));      // après celui de la vue

const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
$('install').hidden = framed || standalone || navigator.standalone === undefined;
if (!framed && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
navigator.storage?.persist?.().catch(() => {});
loadAll().then(() => { let id = ''; try { id = sessionStorage.getItem('ouvert'); } catch {} if (id) openDrawing(id); else showHome(); });
}
