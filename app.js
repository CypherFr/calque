// Calque : relie les modules. Accueil, mode guidé, calques, pot de peinture, couleur Auto, sons, sauvegarde, galerie, fin.
{
const { Drawing, drawStroke, paint, Pile, allege, horsChamp, box, contient, createLive, BRUSHES, fit, aimant, suit, stars, bordDe, surface, colore, aire, couvre } = Engine;
const $ = id => document.getElementById(id);
const PAGE = 1000;                                   // petit côté de la feuille, en unités de page
const BLANK = { id: 'page', name: 'Page blanche', strokes: [], el: [] };
const ALL = [BLANK, ...MODELS];                      // et les modèles tirés des images du joueur, ajoutés au démarrage
const STAR = on => `<svg class="star${on ? ' on' : ''}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.7 5.7 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3 1.2-6.2L3 9.5l6.3-.8z"/></svg>`;
const starRow = n => [1, 2, 3].map(i => STAR(i <= n)).join('');
// Tournée de travers, la feuille déborde de l'écran : un peu moins fine, pour ne pas épuiser la mémoire.
// Deux pixels par point suffisent à l'œil, même sur un écran qui en a trois, et c'est deux fois moins de travail à chaque image.
const dpr = () => { const s = $('stage'), p = $('paper'), q = p.clientWidth * p.clientHeight / (s.clientWidth * s.clientHeight || 1); return Math.min(2, devicePixelRatio || 1) / Math.max(1, Math.sqrt((q || 1) / 1.6)); };

/* ---------- Réglages, gardés d'une fois sur l'autre ---------- */
// sizes : position de la réglette (0..1) pour chaque pinceau, et pour la gomme.
const prefs = { brush: 'stylo', sizes: {}, opacity: 1, color: Couleurs.PALETTE[0][1], auto: true, recent: [], keepLines: true, lissage: .6, dernier: '', loupe: true, sons: true, musique: true, volSons: .8, volMusique: .5, loupeStylet: false, taille: 1 / 3, loupeVue: false, gestesVus: false, bourse: {} };
try {
  const o = JSON.parse(localStorage.getItem('calque')) || {};
  for (const k in prefs) if (typeof o[k] === typeof prefs[k] && Array.isArray(o[k]) === Array.isArray(prefs[k])) prefs[k] = o[k];
  if (!/^#[0-9a-f]{6}$/.test(prefs.color)) prefs.color = Couleurs.PALETTE[0][1];
} catch {}
prefs.bourse = Boutique.saine(prefs.bourse);      // les pièces et les pinceaux achetés : voir boutique.js
const aMoi = id => BRUSHES.some(b => b.id === id && (!b.prix || prefs.bourse.acquis.includes(id))), garePinceau = () => { if (!aMoi(prefs.brush)) prefs.brush = 'stylo'; }; garePinceau();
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
  const d = drawings[id]; if (d.steps.length && prefs.dernier !== id) { prefs.dernier = id; keepSoon(); }
  const base = await ouvrir();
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
      try { const o = JSON.parse(c.value); if (c.key === BOURSE) return secours(o), c.continue(); if (PAGES.test(c.key)) ALL.push(feuille(c.key)); if (String(c.key).startsWith(MODELE)) { const m = importe(o); if (m) ALL.push(m); } else { const d = Drawing.from(o); if (d) drawings[c.key] = d; } } catch {}
      c.continue();
    };
  });
  for (const m of ALL) if (drawings[m.id]) guidesDe(m, drawings[m.id]);
  arrieres();
}
// Un modèle tiré d'une image du joueur est gardé avec les dessins, sous la clé « modele:<id> ».
const MODELE = 'modele:', importe = o => typeof o?.id === 'string' && Array.isArray(o.el) && o.el.length && o.el.every(e => /^#[0-9a-f]{6}$/.test(e.f || e.c) && (e.f || e.w > 0 && e.w < 20) && /^M[\dMLCQAZ .,-]+$/.test(e.d)) ? { id: o.id, name: String(o.name || 'Mon image').slice(0, 24), niveau: 4, importe: true, el: o.el, strokes: o.el.map(e => e.d), ink: o.el.map(e => e.f || e.c), v: o.v } : null;      // v: 2 : un import qui a de vrais petits détails
// Écrit ou retire une valeur ; rend vrai si c'est fait.
async function range(cle, valeur, encore = true) {
  const base = await ouvrir(), fait = base && await new Promise(ok => {
    try { const t = base.transaction('dessins', 'readwrite'); t.onerror = t.onabort = () => ok(false); t.oncomplete = () => ok(true); valeur === null ? t.objectStore('dessins').delete(cle) : t.objectStore('dessins').put(valeur, cle); } catch { ok(false); }
  });
  if (fait || !encore) return !!fait; db = null; return range(cle, valeur, false);
}
async function ajoute(o) {
  const m = importe(o); if (!m) return toast('Cette image n’a pas donné de modèle. Essaie avec une autre.');
  ALL.push(m); openDrawing(m.id); if (!await range(MODELE + m.id, JSON.stringify({ id: m.id, name: m.name, el: m.el, v: m.v }))) lost();
}

/* ---------- Pages blanches : autant qu'on veut, sous les clés page, page-2, page-3… ---------- */
const PAGES = /^page-\d+$/, feuille = id => ({ ...BLANK, id, name: `Page blanche ${id.slice(5)}` });
// Une page neuve, ou celle qui n'a encore rien.
function nouvellePage() {
  const l = ALL.filter(m => !m.el.length); let p = l.find(m => !drawings[m.id] || drawings[m.id].empty);
  if (!p) ALL.push(p = feuille('page-' + (Math.max(1, ...l.map(m => +m.id.slice(5) || 1)) + 1))); openDrawing(p.id);
}

/* ---------- Pièces ---------- */
// La bourse est dans les réglages, avec un double à côté des dessins : si l'un des deux se perd, l'autre le remplace.
const BOURSE = 'bourse', gagnes = {};
const garderBourse = () => { keep(); hud.set({ acquis: prefs.bourse.acquis }); range(BOURSE, JSON.stringify(prefs.bourse)); };
function secours(o) { const b = Boutique.saine(o); if (b.rev > prefs.bourse.rev) { prefs.bourse = b; keepSoon(); } }
const tours = d => d.steps.filter(s => s.t === 'vide').length;
// Le modèle m vient d'être fini : rend ce qu'il rapporte.
function paie(m, d) { const gain = Boutique.paie(prefs.bourse, m.id, { etoiles: stars(d.average), niveau: Boutique.niveau(m), tour: tours(d) }); if (gain) gagnes[m.id] = (gagnes[m.id] || 0) + gain; return gain; }
// Les modèles finis avant les pièces, ou dont la bourse a perdu la trace, sont payés à l'ouverture.
function arrieres() {
  hud.set({ acquis: prefs.bourse.acquis }); let gain = 0;
  for (const m of ALL) { const d = drawings[m.id]; if (d && !prefs.bourse.payes[m.id]) try { if (complete(m, d)) gain += paie(m, d); } catch {} }
  for (const id in gagnes) delete gagnes[id];
  if (gain) { garderBourse(); setTimeout(toast, 700, `Tu as déjà gagné ${Boutique.pieces(gain)} avec tes modèles finis ! Va voir la boutique.`); }
}
function recompense() { const gain = paie(current, doc()); garderBourse(); if (gain) { Boutique.gagne($('stage'), gain); sons.pieces(Math.ceil(gain / 10), .9); } }
function showBoutique() {
  const de = !$('draw').hidden && current?.id; if (de) { end(); job = 0; base.vide(); vide(net); vide(demi); } current = null; Accueil.vider($('home')); show('boutique');
  Boutique.rendre($('boutique'), { bourse: prefs.bourse, pinceaux: BRUSHES.filter(b => b.prix), couleurs: ['Rouge', 'Jaune', 'Vert', 'Bleu', 'Violet', 'Noir'].map(n => Couleurs.PALETTE.find(c => c[0] === n)),
    acheter(id) { const oui = Boutique.achete(prefs.bourse, id, BRUSHES.find(b => b.id === id).prix); if (oui) { garderBourse(); sons.fini(2); } return oui; },
    utiliser(id) { prefs.brush = id; keepSoon(); if (de) openDrawing(de); else nouvellePage(); }, retour: () => de ? openDrawing(de) : showHome() });
}

/* ---------- Rendu ---------- */
// Place le carré 100×100 du modèle au centre de la feuille.
const place = d => { const k = Math.min(d.w, d.h) * 0.88 / 100; return { k, x: (d.w - 100 * k) / 2, y: (d.h - 100 * k) / 2 }; };
// Une vignette : le carré du modèle et toute l'encre.
const carre = d => { const c = Math.min(d.w, d.h); return d.bounds({ x: (d.w - c) / 2, y: (d.h - c) / 2, w: c, h: c }); };
// L'écran de dessin au départ : le modèle au plus près, et toute l'encre, pour profiter de la place dans les deux sens.
function cadre(d) {
  if (!current.strokes.length || (d.ancien && !complete(current, d))) return carre(d);
  if (d.ancien) { const { p: [x, y] } = d.guided[0], m = 5 * place(d).k, b = d.bounds({ x, y, w: 0, h: 0 }); return { x: b.x - m, y: b.y - m, w: b.w + 2 * m, h: b.h + 2 * m }; }
  const p = place(d), marge = 4, b = boites[clef()] ||= current.strokes.reduce((b, s) => {
    guide(s).pts.forEach((v, i) => { const a = i % 2; b[a] = Math.min(b[a], v); b[a + 2] = Math.max(b[a + 2], v); }); return b;
  }, [100, 100, 0, 0]);
  const r = { x: p.x + (b[0] - marge) * p.k, y: p.y + (b[1] - marge) * p.k, w: (b[2] - b[0] + 2 * marge) * p.k, h: (b[3] - b[1] + 2 * marge) * p.k };
  return guiding() ? r : d.bounds(r);      // tant qu'on suit le modèle, lui seul compte : la couleur qui dépasse ne le fait pas rapetisser
}
const boites = {};
// Le dessin seul, tous calques visibles. m place la page dans le canvas.
function compose(ctx, d, m) { const c = d.limite?.(); ctx.save(); if (c) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.beginPath(); ctx.rect(c.x0 * m.k + m.x, c.y0 * m.k + m.y, (c.x1 - c.x0) * m.k, (c.y1 - c.y0) * m.k); ctx.clip(); } for (const id of COUCHES) pose(ctx, d.couches[id], m); ctx.restore(); }
function pose(ctx, list, m) {
  if (!list.length) return; const p = new Pile; p.avance(list, list.length, { ...m, W: ctx.canvas.width, H: ctx.canvas.height });
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(p.canvas, 0, 0); p.vide();
}

/* ---------- Accueil ---------- */
function showHome() {
  end(); job = 0; base.vide(); vide(net); vide(demi); show('home'); current = null; remember('');
  Accueil.rendre($('home'), { modeles: ALL.filter(m => m.el.length), page: nouvellePage, boutique: showBoutique, pieces: prefs.bourse.pieces, etat, peindre, dernier: prefs.dernier, nbDessins: gardes().length, ouvrir: openDrawing, galerie: showGalerie, importer: () => Importer.ouvrir({ fini: ajoute }) });
}
// Où en est un modèle, pour l'accueil.
function etat(id) {
  const m = ALL.find(m => m.id === id), d = drawings[id]; if (!d || d.empty) return null; const fini = complete(m, d);
  return { commence: true, fini, part: fini ? 1 : m.strokes.length && !d.ancien ? guidesDe(m, d).guided.length / m.strokes.length : 0, etoiles: fini ? stars(d.average) : 0, reussite: d.average };
}
// Un dessin commencé : l'œuvre ; en libre, aussi le modèle qu'on a sous les yeux, en gris clair.
function peindre(c, id) {
  const m = ALL.find(m => m.id === id), d = drawings[id], g = c.getContext('2d'), a = carre(d), { scale: k } = fit(a.w, a.h, c.width, c.height), v = { k, x: (c.width - a.w * k) / 2 - a.x * k, y: (c.height - a.h * k) / 2 - a.y * k }, q = place(d);
  compose(g, d, v); if (d.ancien || !d.free || complete(m, d)) return; const faits = guidesDe(m, d).lines();
  g.setTransform(q.k * k, 0, 0, q.k * k, v.x + q.x * k, v.y + q.y * k); contours(g, m.strokes.filter((_, i) => !faits[i]), 1.5, '#c6cad2');
}

/* ---------- Écran de dessin ---------- */
let current = null, ghost = 0, tool = 'pinceau', autoColor = prefs.color, geste = null;
const remember = id => { try { sessionStorage.setItem('ouvert', id); } catch {} };
const doc = () => drawings[current.id], clef = () => current.cle || current.id;
const complete = (m, d) => m.strokes.length > 0 && (d.ancien ? d.guided.length >= m.avant : guidesDe(m, d).next(m.strokes.length) < 0);
// Donne au dessin les éléments de son modèle, à leur place sur la page, pour qu'il sache où il en est.
// Un modèle aux formes refaites (m.neuf) : un dessin neuf les prend, un dessin commencé avant garde les anciennes. m.cle : pour ne pas confondre ce qu'on a mesuré sur les unes et les autres.
function epoque(m, d) {
  if (!m.neuf) return; d.mv ??= d.steps.length || d.undone.length ? 1 : 2; const el = d.mv === 2 ? m.neuf : m.vieux; m.cle = m.id + (d.mv === 2 ? '' : '~');
  if (m.el !== el) { m.el = el; m.strokes = el.map(e => e.d); m.ink = el.map(e => e.f || e.c); }
}
function guidesDe(m, d) {
  epoque(m, d); let g; if (d.guides) return d; d.guides = () => g ||= (({ k, x, y }) => m.el.map((e, j, l, c = d.limite?.()) => ({ limite: c, u: k * (m.v === 2 ? Math.min(1, guide(e.d).l / 26) : 1), plein: !!e.f, marge: e.f ? k * marge(guide(e.d).l) : 0, p: guide(e.d).pts.map((a, i) => a * k + (i % 2 ? y : x)) })))(place(d)); let f; d.fond ||= () => f === undefined ? f = aFond(m) ? { ...(({ p, u }) => { const vif = coins(m.el[0].d), { k, x, y } = place(d), q = vif ? vif.map((a, i) => a * k + (i % 2 ? y : x)) : p; return { t: 'stylo', c: m.el[0].f, w: CONTOUR * u, p: q, r: [q] }; })(d.guides()[0]), g: 0, v: 2, n: 100, m: 1, fond: true } : null : f; let c; d.limite = () => c === undefined ? c = aFond(m) ? bordure(m, place(d)) : null : c; d.relie(); return d;
}
// Le bord du tableau, en unités de page : rien ne se peint au-delà.
const bordure = (m, { k, x, y }) => { const { pts } = guide(m.el[0].d), e = CONTOUR / 2; let x0 = 100, y0 = 100, x1 = 0, y1 = 0; for (let i = 0; i < pts.length; i += 2) { x0 = Math.min(x0, pts[i]); x1 = Math.max(x1, pts[i]); y0 = Math.min(y0, pts[i + 1]); y1 = Math.max(y1, pts[i + 1]); } return { x0: (x0 - e) * k + x, y0: (y0 - e) * k + y, x1: (x1 + e) * k + x, y1: (y1 + e) * k + y }; };
// Les points d'un contour fait de droites, doublés : au moteur, un point double est un angle vif. Sinon null.
const coins = d => { if (/[^MLZ\d\s.,-]/.test(d)) return null; const n = d.match(/-?[\d.]+/g).map(Number), l = []; for (let i = 0; i < n.length; i += 2) l.push(n[i], n[i + 1], n[i], n[i + 1]); return [...l, n[0], n[1]]; };
// Le premier élément est-il un grand rectangle sous tous les autres ? Le suivre n'a rien d'amusant : il est rempli d'avance.
const fonds = {};
function aFond(m) {
  return fonds[m.id] ??= m.el.length > 1 && !!m.el[0].f && (() => {
    const cadre = e => guide(e.d).pts.reduce((b, v, i) => { const a = i % 2; b[a] = Math.min(b[a], v); b[a + 2] = Math.max(b[a + 2], v); return b; }, [100, 100, 0, 0]), { pts } = guide(m.el[0].d), [x0, y0, x1, y1] = cadre(m.el[0]); let s = 0;
    for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) s += pts[j] * pts[i + 1] - pts[i] * pts[j + 1];
    return Math.max(x1 - x0, y1 - y0) > 90 && Math.abs(s) / 2 > .97 * (x1 - x0) * (y1 - y0) && m.el.every(e => { const b = cadre(e); return b[0] > x0 - 1 && b[1] > y0 - 1 && b[2] < x1 + 1 && b[3] < y1 + 1; });
  })();
}
// Un dessin ancien suivait un autre modèle : il se continue librement.
const guiding = () => current.strokes.length > 0 && !doc().free && !doc().ancien && !complete(current, doc());
const sizeKey = () => tool === 'gomme' ? 'gomme' : prefs.brush;
const size = () => prefs.sizes[sizeKey()] ?? Hud.sizeOf(sizeKey());
// Un tableau Expert ou une image importée a de tout petits détails : la vue s'en approche toute seule, et le pinceau s'affine pour ne pas en faire des boules.
const detaille = () => current.niveau > 3;
// La largeur d'un pinceau pour colorier la forme i : environ celle de la forme si elle est mince, et jamais énorme.
const larges = {}, marge = l => Math.min(CONTOUR / 2, l * .011);      // marge : de combien les formes coloriées dans les versions 8 à 12 dépassaient le modèle
const large = i => larges[clef() + i] ??= (() => { const { pts, l } = guide(current.strokes[i]); const a = aire(pts); return .62 * Math.min(15, a / l * Math.min(3.4, 1.4 + .25 * l * l / (4 * Math.PI * a)) + 2 * marge(l)); })();      // un rond demande quelques passages ; une mèche, un seul
// La réglette est à l'échelle de ce qu'on dessine. Au milieu, l'épaisseur qui convient (base) ; en haut, un pinceau presque aussi gros que la forme ; en bas, un trait
// de moins d'un pixel à l'écran : plus on zoome, plus il est fin. Rend l'épaisseur, dans l'unité de bas, base et haut.
function calibre(cle, bas, base, haut) { const s = prefs.sizes[cle] ?? Hud.sizeOf(cle), s0 = Hud.sizeOf(cle); return s < s0 ? bas * (base / bas) ** (s / s0) : base * (haut / base) ** ((s - s0) / (1 - s0)); }
const width = () => { const c = sizeKey(), min = Hud.width(c, 0), max = Hud.width(c, 1); return calibre(c, Math.min(min, .5 / v.k), Hud.width(c, Hud.sizeOf(c)), Math.max(max, .35 * Math.min($('stage').clientWidth, $('stage').clientHeight) / v.k)); };
const CONTOUR = 1.6, TRAIT = 2.2, cotes = {};
const petitCote = i => cotes[clef() + i] ??= (() => { const { pts } = guide(current.strokes[i]); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (let j = 0; j < pts.length; j += 2) { x0 = Math.min(x0, pts[j]); x1 = Math.max(x1, pts[j]); y0 = Math.min(y0, pts[j + 1]); y1 = Math.max(y1, pts[j + 1]); } return Math.min(x1 - x0, y1 - y0); })();
// Changer de pinceau à chaque forme serait agaçant : l'élément i garde celui du précédent, sauf s'il est nettement plus petit ou plus gros. Les formes et les traits ont chacun leur suite.
// Rend l'élément qui donne sa taille au pinceau. Toujours le même pour un modèle donné, même si l'on annule ou rouvre le dessin.
const suites = {}, mince = i => current.el[i].f ? large(i) : current.el[i].w || TRAIT;
function modele(i) {
  const l = suites[clef()] ??= (() => { const vu = {}; return current.el.map((e, i) => { const s = e.f ? 'f' : 'c', r = vu[s], bas = e.f && !detaille() ? 4.3 : 0, x = r === undefined ? 0 : Math.max(bas, mince(i)) / Math.max(bas, mince(r));      // bas : vu en entier, un pinceau ne descend pas sous 16 px
      return x >= (e.f ? .5 : .7) && x <= 2.5 ? r : vu[s] = i; }); })();
  return l[i];
}
// En guidé, en unités du modèle : tout vient de la forme, ou du trait, à faire.
function finesse(i) {
  i = modele(i); const { f, d } = current.el[i], px = 1 / place(doc()).k / v.k, base = f ? Math.max(large(i), 16 * px) : mince(i);
  return calibre(prefs.brush, Math.min(base / 3, .6 * px), base, f ? Math.max(2.2 * base, .8 * petitCote(i)) : Math.max(1.5 * base, Math.min(guide(d).l * .25, 8 * base)));
}
const tint = () => prefs.auto ? autoColor : prefs.color;

function show(id) { $('note').className = ''; $('toast').classList.remove('show'); loupe?.end(); loupe?.taire(); if (id !== 'galerie') Galerie.vider($('galerie')); if (id !== 'boutique') Boutique.vider($('boutique')); for (const m of ['home', 'draw', 'done', 'galerie', 'boutique']) $(m).hidden = m !== id; scrollTo(0, 0); }

function openDrawing(id) {
  current = ALL.find(m => m.id === id); if (!current) return showHome();
  remember(id); Accueil.vider($('home')); show('draw'); ghost = 0; tool = 'pinceau';
  hud.closeMenus(); const d = guidesDe(current, drawings[id] ||= new Drawing(PAGE, PAGE)); if (guiding()) d.actif = 0;
  v ||= { k: 1, x: 0, y: 0 }; rates.g = -1; refresh(); laying = true; view.reset(false); laying = false; layout(); refresh(); proche = false; if (detaille()) suivante();
  if (!prefs.gestesVus && navigator.maxTouchPoints > 0) { prefs.gestesVus = true; keep(); loupe.dire('Deux doigts : écarte-les pour zoomer, tourne-les pour tourner la page. Touche à deux doigts pour annuler.', hud.insets()); }
}
// Une feuille encore vierge prend la forme de la place libre, et la reprend si l'écran tourne.
function neuve() {
  const d = doc(); if (d.steps.length || d.canRedo) return;
  const i = hud.insets(), w = $('stage').clientWidth - i.left - i.right, h = $('stage').clientHeight - i.top - i.bottom, c = Math.max(1, Math.min(w, h)), n = new Drawing(Math.round(PAGE * Math.min(1.5, w / c)), Math.round(PAGE * h / c));
  if (n.w === d.w && n.h === d.h) return; n.free = d.free; drawings[current.id] = guidesDe(current, n); refresh();
}

/* La vue. Les canvas ont la taille de l'écran ; m = { k, x, y, r, W, H, v } est la vue, en pixels de canvas, pour laquelle ils sont peints.
   #sous : les calques sous celui où l'on dessine ; #ink : lui ; #lines : ceux du dessus (voir Drawing.couches). Une couche sans encre n'occupe pas de mémoire.
   Tant qu'ils ne sont pas repeints pour la vue v (trouble), on déplace leur image, et #loin montre autour le dessin entier en plus grossier :
   il n'y a donc jamais de blanc. Le repeint net se fait à l'abri, par petits bouts, puis tout est échangé d'un coup.
   S'il promet d'être long, une image à demi-définition, quatre fois plus vite prête, prend d'abord la place. */
let m = null, v = null, cost = 0, last = 0, laying = false, job = 0, trouble = false, autour = false, bouge = false, vu = 0, presque = null;
// perime : ce que montre chaque couche a changé, mais pas encore son image (calque choisi, caché…). calee : l'écran pour lequel la feuille est cadrée.
let perime = false, calee = '';
const ecran = () => [$('stage').clientWidth, $('stage').clientHeight, dpr(), JSON.stringify(hud.insets())].join();
const COUCHES = ['sous', 'ink', 'lines'], pen = $('ink').getContext('2d'), g2 = id => { const g = $(id).getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); return g; };
// doux : la vue rejoint son nouveau cadrage en douceur ; le repeint suit, comme pour un zoom.
function layout(doux) {
  if (!current || $('draw').hidden) return;
  end(); neuve();
  const i = hud.insets(), avant = v; marges = JSON.stringify(i);
  laying = true; view.setHome(cadre(doc()), i, doux); laying = false;  // peut terminer le trait en cours : avant de toucher aux canvas
  calee = ecran(); if (doux && v === avant) return;
  v = view.v; bouge = false; repaint(); zoomed();
}
// Ce qui entoure le dessin a changé (modèle fini, mode libre…) : on recadre. Le modèle se suit sur le premier calque : on y revient. Rend vrai si tout est repeint.
let marges = '';
function cale(doux) {
  const d = doc(), ramene = guiding() && (d.actif !== d.pile[0] && d.actif !== 0 || d.caches.includes(0)); if (ramene) { d.actif = 0; d.montre(0); refresh(); }
  if (marges !== JSON.stringify(hud.insets())) { loupe.taire(); if (ramene && doux) repaint(); layout(doux); return true; }
  if (ramene) refait(); return ramene;
}
function onView(w, moving) {
  v = w; bouge = moving; vu = performance.now(); if (laying || !current) return;
  const cost = duree();
  // Un petit dessin se repeint tout de suite, même en route ; mais pas de près, où chaque trait couvre tout l'écran.
  if (moving ? cost < 14 && view.zoom < 4 && vu - last > 130 : cost < 24) repaint();
  else { trouble = true; $('paper').dataset.flou = ''; if (!autour) deplie(); glisse(); veille(); }
  zoomed();
}
// La feuille a pris un autre angle : ses canvas aussi changent de taille, et sont repeints tout de suite (à demi-définition si le dessin est gros).
function tourne(w, a) {
  v = w; bouge = false; vu = performance.now(); document.documentElement.style.setProperty('--angle', a + 'rad'); if (!current || laying) return; calee = ecran(); end();
  if (duree() > 150) { trouble = perime = true; $('paper').dataset.flou = ''; vite(); taille('live'); veille(); } else repaint(); zoomed();
}
// De très près, tout est gros : moins de pixels n'enlèvent rien à l'œil, et le trait reste fluide.
const target = () => { const r = dpr() * (view.zoom > 8 ? .7 : 1), s = $('paper'); return { k: v.k * r, x: v.x * r, y: v.y * r, r, v, W: Math.max(1, Math.round(s.clientWidth * r)), H: Math.max(1, Math.round(s.clientHeight * r)) }; };
const dansLines = s => doc().ancien && s.g !== undefined;
// Ce que coûterait un repeint complet, en ms : mesuré au dernier, et réévalué quand des traits s'ajoutent.
const duree = () => Math.max(cost, base.n ? base.ms / base.n * doc().couches.ink.length : 0);
// Repeint la feuille, nette, pour la vue actuelle, tout de suite.
function repaint() {
  const t = performance.now(); m = target(); prepare(m); taille('live');
  for (const id of COUCHES) { taille(id); layer(id); }
  last = performance.now(); if (base.neuf || !base.canvas) cost = last - t; base.neuf = false; clair(); veille();
}
function taille(id) { const c = $(id), plein = id === 'ink' || id === 'live' || doc().couches[id].length, W = plein ? m.W : 1, H = plein ? m.H : 1; if (c.width !== W) c.width = W; if (c.height !== H) c.height = H; c.style.transform = ''; c.style.width = W / m.r + 'px'; c.style.height = H / m.r + 'px'; }
// Les couches ont changé de contenu, pas la vue. Un petit dessin se repeint tout de suite ; un gros, à l'abri, sans rien figer.
function refait() { if (duree() < 40) return repaint(); trouble = perime = true; presque = null; $('paper').dataset.flou = ''; veille(); }
// On en a besoin maintenant : le travail de fond est fini d'un coup, à demi-définition si le dessin est gros.
function vite() {
  if (duree() <= 150) return repaint(); const to = target(); avance(demi, moitie(to), Infinity); montreDemi(to);
}
const moitie = to => ({ k: to.k / 2, x: to.x / 2, y: to.y / 2, W: Math.ceil(to.W / 2), H: Math.ceil(to.H / 2) }), montreDemi = to => { echange(to, demi, 2); presque = v; perime = false; replie(); vide(demi); };
function clair() { trouble = perime = false; delete $('paper').dataset.flou;      // data-flou : pas encore net, pour les tests
  presque = null; vide(net); vide(demi); replie(); }
function replie() { autour = false; $('loin').style.visibility = 'hidden'; }

// base : tout le calque actif sauf les derniers pas ; annuler ne redessine ainsi que quelques traits. loin.base : pareil, pour l'image grossière.
// net : les couches nettes en préparation. demi : les mêmes à demi-définition.
const piles = () => ({ sous: new Pile, ink: new Pile, lines: new Pile }), vide = l => { for (const id of COUCHES) l[id].vide(); };
const LAST = 12, base = new Pile, net = piles(), demi = piles(), loin = { base: new Pile, ...piles(), to: null };
function prepare(to, fin) { const list = doc().couches.ink, n = list.length - LAST; if (n >= LAST) return base.avance(list, n, to, fin); base.vide(); return true; }
// Avance toutes les couches de l ; rend vrai quand elles sont prêtes.
const avance = (l, to, fin, depuis) => COUCHES.every(id => { const list = doc().couches[id]; if (list.length) return l[id].avance(list, list.length, to, fin, id === 'ink' ? depuis : null); l[id].vide(); return true; });
function layer(which) {
  if (which !== 'ink') { taille(which); if (doc().couches[which].length) paint($(which).getContext('2d'), doc(), m, which); return; }
  prepare(m); if (!base.canvas) return paint(pen, doc(), m, which);
  pen.setTransform(1, 0, 0, 1, 0, 0); pen.clearRect(0, 0, m.W, m.H); pen.drawImage(base.canvas, 0, 0);
  pen.setTransform(m.k, 0, 0, m.k, m.x, m.y); for (const s of doc().couches.ink.slice(base.n)) if (!horsChamp(s, m, m.W, m.H)) drawStroke(pen, s);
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
  const to = target(), gomme = geste?.tool === 'gomme';      // la gomme travaille dans ink et lines : on attend qu'elle ait fini
  if (presque !== v && !gomme && duree() > 150) {
    if (avance(demi, moitie(to), fin)) montreDemi(to);
    return veille();
  }
  const fini = prepare(to, fin) && avance(net, to, fin, base.canvas && base);
  if (!fini || gomme) return veille();
  echange(to, net, 1); base.neuf = false; clair(); veille();
}
// Les couches préparées, agrandies z fois, prennent la place de celles qu'on voit.
function echange(to, l, z) {
  m = to; for (const id of COUCHES) { taille(id); const c = l[id].canvas, e = $(id), g = g2(id); g.clearRect(0, 0, e.width, e.height); if (c) g.drawImage(c, 0, 0, c.width * z, c.height * z); }
  if (!geste) taille('live');
}
// Tout le dessin dans une petite image, avec de la marge pour qu'un trait qui dépasse ne la fasse pas refaire.
function grossir(fin) {
  const d = doc(), b = d.bounds(); let to = loin.to;
  if (!to || to.d !== d || b.x < to.a.x || b.y < to.a.y || b.x + b.w > to.a.x + to.a.w || b.y + b.h > to.a.y + to.a.h || to.a.w * to.a.h > 4 * b.w * b.h) {
    const a = { x: b.x - b.w * .15, y: b.y - b.h * .15, w: b.w * 1.3, h: b.h * 1.3 }, k = 1100 / Math.max(a.w, a.h); loin.to = to = { d, a, k, x: -a.x * k, y: -a.y * k, W: Math.ceil(a.w * k), H: Math.ceil(a.h * k) };
  }
  const { ink } = d.couches, n = ink.length - LAST;
  return (n < LAST || loin.base.avance(ink, n, to, fin)) && avance(loin, to, fin, n < LAST ? null : loin.base);
}
// Un pas annulé ou rétabli avant que la feuille soit nette : seule sa place est refaite, d'après l'image grossière. Le repeint net suit.
function retouche(s) {
  if (!grossir(performance.now() + 250)) return repaint();
  fige(); const d = doc(); if (d.ancien) { layer('lines'); if (dansLines(s)) return; }
  for (const id of s.t === 'vide' ? COUCHES : [d.coucheDe(s)]) {
    if (id === 'lines' && d.ancien) continue; const c = $(id); if (c.width !== m.W || c.height !== m.H) { c.width = m.W; c.height = m.H; c.style.width = m.W / m.r + 'px'; c.style.height = m.H / m.r + 'px'; }
    const g = g2(id), { to } = loin, k = m.k / to.k, b = s.t === 'vide' ? null : box(s), i = loin[id].canvas;
    g.save(); g.beginPath(); if (b) g.rect(Math.floor(b.x0 * m.k + m.x) - 2, Math.floor(b.y0 * m.k + m.y) - 2, Math.ceil((b.x1 - b.x0) * m.k) + 5, Math.ceil((b.y1 - b.y0) * m.k) + 5); else g.rect(0, 0, m.W, m.H);
    g.clip(); g.clearRect(0, 0, m.W, m.H); if (i) g.drawImage(i, m.x - to.x * k, m.y - to.y * k, to.W * k, to.H * k); g.restore();
  }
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
    const c = $(id); if (c.width !== de.W && id !== 'ink') { c.style.transform = ''; continue; }      // une couche vide
    const g = g2(id), q = copie.getContext('2d'); q.clearRect(0, 0, m.W, m.H); q.drawImage(c, 0, 0); g.clearRect(0, 0, m.W, m.H); g.setTransform(s, 0, 0, s, X, Y); g.drawImage(copie, 0, 0); g.setTransform(1, 0, 0, 1, 0, 0); c.style.transform = '';
    if (!to || to.d !== doc() || !loin[id].canvas) continue;
    const k = m.k / to.k; g.save(); g.beginPath(); g.rect(0, 0, m.W, m.H); g.rect(X, Y, de.W * s, de.H * s); g.clip('evenodd');
    g.setTransform(k, 0, 0, k, m.x - to.x * k, m.y - to.y * k); g.drawImage(loin[id].canvas, 0, 0); g.restore();
  }
  copie.width = 0; replie();
}
const finesseGris = () => 1 / Math.sqrt(Math.max(1, view.zoom));      // les contours à venir grossissent moins vite que le zoom
// Le damier et le cadre suivent la vue. Pendant un geste, on ne fait que déplacer leur image, comme pour les canvas : les retracer à chaque fois coûterait trop.
let tracee = null;                         // la vue pour laquelle ils sont tracés
function zoomed() {
  const s = [$('model'), $('hors')]; if (bouge && tracee && $('model').firstElementChild) { const k = v.k / tracee.k, t = `matrix(${k},0,0,${k},${v.x - tracee.x * k},${v.y - tracee.y * k})`; for (const e of s) e.style.transform = t; }
  else { tracee = { ...v }; for (const e of s) { e.style.transform = ''; e.firstElementChild?.setAttribute('transform', `translate(${v.x} ${v.y}) scale(${v.k})`); } $('model').style.setProperty('--fin', finesseGris()); }
  damier(); hud.zoom({ zoom: view.zoom, atHome: view.home, scale: v.k });
}
// Autour d'un tableau, du papier que rien ne salit : il recouvre ce qui dépasse.
function encadre(d) {
  const c = d.limite?.(), h = c ? `M-1e5-1e5h2e5v2e5h-2e5zM${c.x0} ${c.y0}V${c.y1}H${c.x1}V${c.y0}z` : ''; if ($('hors').dataset.d === h) return; $('hors').dataset.d = h;
  $('hors').innerHTML = h && `<path transform="translate(${(tracee || v).x} ${(tracee || v).y}) scale(${(tracee || v).k})" d="${h}"/>`;
}
const dehors = (d, b) => { const c = d.limite?.(); return !!c && !croise(b, c); };

function refresh() {
  const d = doc(), { ancien } = d, on = guiding(), total = current.strokes.length, whole = complete(current, d), n = d.guided.length, i = on ? d.next(total) : -1;
  if (on && prefs.auto) autoColor = Couleurs.trait(current, i);
  hud.set({
    tool, brush: prefs.brush, size: size(), opacity: prefs.opacity, color: prefs.color, auto: prefs.auto, autoColor, recent: prefs.recent, loupe: prefs.loupe, lissage: prefs.lissage, sons: prefs.sons, musique: prefs.musique, volSons: prefs.volSons, volMusique: prefs.volMusique, loupeStylet: prefs.loupeStylet, taille: prefs.taille, guide: on, calques: d.calques, actif: d.actif,
    hasModel: total > 0, importe: !!current.importe, free: d.free, whole, ancien, ghost, keepLines: prefs.keepLines, canUndo: d.canUndo, canRedo: d.canRedo, canClear: d.touche,
    reel: (on && tool !== 'gomme' ? finesse(i) * place(d).k : width()) / Hud.width(sizeKey(), size()),      // pour que l'aperçu montre la vraie épaisseur
    status: whole ? `Réussi à ${d.average} %. ${ancien ? 'Continue comme tu veux !' : 'Ajoute des ombres et des détails !'}` : on ? `${current.el[i].f ? 'Forme' : 'Trait'} ${n + 1} sur ${total}` : ancien ? 'Ton dessin d’avant. Continue comme tu veux !' : 'À toi de dessiner',
    suite: on && d.suivi(i).part >= ENTAMEE, presque: on && d.suivi(i).part >= PRESQUE,
    bref: whole ? `${d.average} %, bravo` : ancien ? 'Dessin d’avant' : '', progress: on ? (n + Math.min(.95, d.suivi(i).part)) / total : null, count: `${n + 1}/${total}`
  });
  drawModel(d, on, i); encadre(d);
}

/* ---------- Le modèle, au-dessus de l'encre et sous le trait en cours ---------- */
const svgPath = d => { const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d); return p; };
const paths = {}, path = d => paths[d] ||= new Path2D(d), guides = {};
function guide(d) {                                     // un élément du modèle : sa longueur, et ses points, à pas réguliers
  if (!guides[d]) {
    const p = svgPath(d), l = p.getTotalLength(), n = Math.max(120, Math.min(600, Math.ceil(l / .3))), pts = [];
    for (let i = 0; i <= n; i++) { const q = p.getPointAtLength(l * i / n); pts.push(q.x, q.y); }
    guides[d] = { l, n, pts };
  }
  return guides[d];
}
// Le chemin du guide entre deux longueurs ; b peut dépasser la fin d'un contour fermé.
function bout({ l, n, pts }, a, b) {
  const at = x => { const k = x / l * n, i = Math.floor(k), t = k - i, j = (i % n + n) % n * 2; return `${(pts[j] + (pts[j + 2] - pts[j]) * t).toFixed(2)} ${(pts[j + 1] + (pts[j + 3] - pts[j + 1]) * t).toFixed(2)}`; }, out = [at(a)];
  for (let i = Math.floor(a / l * n) + 1; i < b / l * n - 1e-6; i++) out.push(at(i * l / n)); if (b >= l && b < l + 1e-6) out.push(`${pts.at(-2)} ${pts.at(-1)}`); else out.push(at(b));
  return 'M' + out.join('L');
}
// Les contours du modèle, en libre seulement : en guidé, chaque forme se découvre à son tour. Gris, avec un liseré clair pour se lire sur toutes les couleurs.
const GRIS = '#8f95a3';
function contours(g, l, w = .9, gris = GRIS) {
  g.lineCap = g.lineJoin = 'round';
  for (const [c, e] of [['#ffffffb3', w * 2.4], [gris, w]]) { g.strokeStyle = c; g.lineWidth = e; for (const d of l) g.stroke(path(d)); }
}
// Ce qui est à faire se montre en deux bleus (ou une autre teinte, s'ils se confondent avec la couleur à mettre ou avec ce qu'il y a dessous) :
// une forme en damier, une ligne en rayures de l'épaisseur du trait. Ce qui est déjà couvert n'y est plus.
const HUES = [['#a9c1ff', '#2f5fe8'], ['#ffd0a1', '#ef7c0a'], ['#8fe3d8', '#0b8f86'], ['#ffc2e0', '#d8368f']];      // clair, foncé
const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const ecart = (a, b) => Math.hypot(...rgb(a).map((x, i) => x - rgb(b)[i]));
// La première teinte assez loin de toutes ces couleurs, sinon la plus lointaine.
const teinte = l => { const d = HUES.map(h => Math.min(...h.flatMap(c => l.map(e => ecart(c, e))))), i = d.findIndex(x => x > 95); return HUES[i < 0 ? d.indexOf(Math.max(...d)) : i]; };
let dessous = { id: '', l: [] };           // les couleurs sous la forme à faire, prises une fois
function bandOf(i, d) {
  const g = guide(current.strokes[i]), { l } = g, w = current.el[i].w || TRAIT, k = place(d).k, p = place(d), { f } = current.el[i], id = [clef(), i, d.w, d.h].join();
  if (dessous.id !== id) { const q = f ? surface(d.guides()[i]).P : d.guides()[i].p, n = q.length / 2; dessous = { id, l: [.12, .3, .5, .7, .88].map(t => 2 * Math.floor(t * n)).map(j => Couleurs.encre(d, q[j], q[j + 1]) || '#ffffff') }; }
  const hue = teinte([tint(), ...dessous.l]), commun = { i, g, l, w, clair: hue[0], fonce: hue[1] };
  if (f) {
    const faits = d.visible().filter(s => s.g === i && !s.fond || s.t === 'gomme' && s.l).filter(s => s.p.length || s.r), c = Math.sqrt(aire(g.pts)) / 7;
    return { ...commun, plein: current.strokes[i], case: Math.max(.12, Math.min(4, Math.round(c * 20) / 20)), faits };
  }
  const { reste } = d.suivi(i), entier = reste.length === 1 && reste[0][1] - reste[0][0] > l * k * .999, n = Math.max(1, Math.round(l / (w * 1.3) / 2) * 2 + 1);      // n impair : un segment clair à chaque bout
  return { ...commun, seg: l / n, reste: entier ? [[0, l]] : reste.map(([a, b]) => [a / k, b / k]).map(([a, b]) => [a + Math.min(w / 2, (b - a) / 2.1), b - Math.min(w / 2, (b - a) / 2.1)]) };      // les bouts ronds touchent l'encre sans la cacher
}
// Les chemins de la bande, clair et foncé, jusqu'à la longueur fin.
function rayures({ g, l, seg, reste }, fin = 2 * l) {
  const clair = [], fonce = [];
  for (const [a, z] of reste) {
    const b = Math.min(z, a + fin); if (b <= a) continue; clair.push(bout(g, a, b));
    for (let i = Math.floor(a / seg); i * seg < b; i++) { const j = i < 0 ? i + Math.round(l / seg) : i % Math.round(l / seg); if (j % 2) { const u = Math.max(a, i * seg), v = Math.min(b, (i + 1) * seg); if (v > u) fonce.push(bout(g, u, v)); } }
  }
  return [clair.join(''), fonce.join('')];
}
const VOILE = .88;
let scene = null;                          // ce que montre le modèle, aussi pour la loupe
function drawModel(d, on, next) {
  const total = current.strokes.length, faits = d.ancien || !total ? [] : d.lines(), cache = d.ancien || (total && complete(current, d));
  const p = place(d), mode = on ? '' : ['', 'faint', 'off'][ghost], band = on ? bandOf(next, d) : null, grey = cache || on ? [] : current.strokes.filter((_, i) => !faits[i] && i !== next);
  const key = [clef(), d.w, d.h, next, grey.length, band?.w, band?.clair, band?.faits?.length, d.steps.length, band?.reste].join();
  scene = { p, band, grey: mode === 'off' ? [] : grey, alpha: mode === 'faint' ? .4 : 1 };
  $('model').setAttribute('class', mode);
  if ($('model').dataset.key === key) return damier(); $('model').dataset.key = key;
  const gris = grey.join('');
  const o = bouge && tracee || v; $('model').innerHTML = `<g transform="translate(${o.x} ${o.y}) scale(${o.k})"><g transform="translate(${p.x} ${p.y}) scale(${p.k})"><g class="avenir"><path d="${gris}"/><path d="${gris}"/></g>${
    band?.plein ? `<path class="damier" fill="#0000" d="${band.plein}"/>` : ''}${
    band && !band.plein ? `<g class="band" stroke-width="${band.w}"><path style="stroke:${band.clair}"/><path style="stroke:${band.fonce}"/></g>` : ''}</g></g>`;
  if (band && !band.plein) { const [clair, fonce] = $('model').querySelectorAll('.band path'), [a, b] = rayures(band); clair.setAttribute('d', a); fonce.setAttribute('d', b); }
  damier();
}
// Le damier de la forme à faire, moins ce qui est déjà colorié : un canvas, jamais plus grand que l'écran. En SVG, avec un masque, Safari le calculait à la taille
// de la forme entière, énorme de près. La loupe le recopie. peint : la vue M pour laquelle il est tracé, sa place (x, y), et s'il est coupé par le bord de l'écran.
let peint = { cle: '' };
function voile(band, p, M) {
  const cle = [$('model').dataset.key, M.k, M.x, M.y, M.W, M.H].join(); if (peint.cle === cle) return peint;
  const q = band.g.pts; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let i = 0; i < q.length; i += 2) { x0 = Math.min(x0, q[i]); x1 = Math.max(x1, q[i]); y0 = Math.min(y0, q[i + 1]); y1 = Math.max(y1, q[i + 1]); }
  const X = a => (a * p.k + p.x) * M.k + M.x, Y = a => (a * p.k + p.y) * M.k + M.y, x = Math.max(0, Math.floor(X(x0)) - 1), y = Math.max(0, Math.floor(Y(y0)) - 1), c = $('voile'), h = c.getContext('2d'), W = Math.max(1, Math.min(M.W, Math.ceil(X(x1)) + 1) - x), H = Math.max(1, Math.min(M.H, Math.ceil(Y(y1)) + 1) - y);
  if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } else { h.setTransform(1, 0, 0, 1, 0, 0); h.globalCompositeOperation = 'source-over'; h.clearRect(0, 0, W, H); }
  const t = document.createElement('canvas'), s = t.getContext('2d'); t.width = t.height = 2; s.fillStyle = band.clair; s.fillRect(0, 0, 2, 2); s.fillStyle = band.fonce; s.fillRect(0, 0, 1, 1); s.fillRect(1, 1, 1, 1);
  h.setTransform(p.k * M.k, 0, 0, p.k * M.k, X(0) - x, Y(0) - y); const f = h.createPattern(t, 'repeat'); f.setTransform(new DOMMatrix([band.case, 0, 0, band.case, 0, 0])); h.imageSmoothingEnabled = false; h.fillStyle = f; h.fill(path(band.plein));
  // Ce qui est colorié s'enlève ; là où la gomme est passée depuis, le damier revient : il faut alors préparer les traits à part.
  const l = band.faits, part = l.some(s => s.t === 'gomme') && document.createElement('canvas'), g = part ? part.getContext('2d') : h; if (part) { part.width = W; part.height = H; }
  g.setTransform(M.k, 0, 0, M.k, M.x - x, M.y - y); g.lineCap = g.lineJoin = 'round'; g.fillStyle = g.strokeStyle = '#000';
  for (const s of l) {
    g.globalCompositeOperation = part && s.t !== 'gomme' ? 'source-over' : 'destination-out'; g.beginPath();
    if (s.t === 'pot') { for (const p of s.r) { g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); } g.fill('evenodd'); continue; }
    g.lineWidth = s.t === 'gomme' ? s.w : couvre(s); g.moveTo(s.p[0], s.p[1]); for (let i = 0; i < s.p.length; i += 2) g.lineTo(s.p[i], s.p[i + 1]); g.stroke();
  }
  if (part) { h.setTransform(1, 0, 0, 1, 0, 0); h.globalCompositeOperation = 'destination-out'; h.drawImage(part, 0, 0); part.width = 0; }
  const coupe = X(x0) < 0 || Y(y0) < 0 || X(x1) > M.W || Y(y1) > M.H; return peint = { cle, c, x, y, M, coupe, quand: performance.now() };
}
// Pose le damier à l'écran. Pendant un geste, son image suit la vue ; on ne le retrace, de temps en temps, que s'il en manque un bout ou s'il devient flou.
function damier() {
  const c = $('voile'), { p, band } = scene, oui = !!band?.plein; c.hidden = !oui; if (!oui) { peint = { cle: '' }; return; }
  const e = $('paper'), r = (bouge ? .5 : 1) * target().r, M = { k: v.k * r, x: v.x * r, y: v.y * r, W: Math.round(e.clientWidth * r), H: Math.round(e.clientHeight * r) };
  const { x, y, M: o, r: q } = peint, suit = bouge && o && peint.cle.startsWith($('model').dataset.key + ','), z = suit ? v.k * q / o.k : 1;
  if (!suit || ((peint.coupe || z > 1.5) && performance.now() - peint.quand > 200)) { voile(band, p, M).r = r; Object.assign(c.style, { left: peint.x / r + 'px', top: peint.y / r + 'px', width: c.width / r + 'px', height: c.height / r + 'px', transform: '' }); return; }
  c.style.transform = `matrix(${z},0,0,${z},${v.x + (x - o.x) / q * z - x / q},${v.y + (y - o.y) / q * z - y / q})`;
}
// Le même modèle, tracé dans un canvas dont le repère est celui de la page.
function modelOn(g) {
  const { p, band, grey, alpha } = scene; g.save(); g.translate(p.x, p.y); g.scale(p.k, p.k); g.globalAlpha = alpha; contours(g, grey, .9 * finesseGris()); g.globalAlpha = 1;
  if (band?.plein) {      // le damier, préparé une fois pour tout le trait
    if (!peint.cle) damier(); const { c, x, y, M } = peint, T = g.getTransform(), e = T.a / (p.k * M.k); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = VOILE; g.drawImage(c, T.e - (p.x * M.k + M.x - x) * e, T.f - (p.y * M.k + M.y - y) * e, c.width * e, c.height * e);
  } else if (band) { const [a, b] = band.traces ||= rayures(band).map(d => new Path2D(d)); for (const [c, q] of [[band.clair, a], [band.fonce, b]]) { g.lineCap = q === b ? 'butt' : 'round'; g.strokeStyle = c; g.lineWidth = band.w; g.stroke(q); } }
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
// La couleur du modèle sous le doigt : un détail au trait, s'il passe juste là, sinon la forme, sinon le trait le plus proche.
function modelAt(pt) {
  const at = onModel(pt), pres = (l, w) => current.el.findLast(e => l(e) && traverse(e.d, w(e), at));
  const e = pres(e => e.c, e => (e.w || TRAIT) + 1); if (e) return e.c;
  const zone = Couleurs.zone(current, ...at); if (zone) return zone;
  for (const w of [4, 8]) { const e = pres(() => true, () => w); if (e) return e.f || e.c; }
  return null;
}
function traverse(d, w, at) { const g = $('live').getContext('2d'); g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.lineWidth = w; const oui = g.isPointInStroke(path(d), ...at); g.restore(); return oui; }
// La couleur Auto d'un trait qui commence là. Dans le vide, elle ne change pas.
function autoAt(pt) {
  const d = doc(); if (guiding()) return Couleurs.trait(current, d.next(current.strokes.length));
  if (!current.strokes.length || d.ancien) return inkAt(pt, 6) || autoColor;
  const c = modelAt(pt); return !c ? autoColor : complete(current, d) ? Couleurs.ombre(c) : c;      // modèle fini : on ombre
}

/* ---------- Le geste ---------- */
const live = createLive({ sous: $('sous'), ink: $('ink'), lines: $('lines'), live: $('live') });
const prise = pt => inkAt(pt, 8) || (doc().ancien ? null : modelAt(pt));      // ce que prend la pipette
const surFeuille = (p, w = v) => ({ x: p.x * w.k + w.x, y: p.y * w.k + w.y }), onScreen = (p, w) => view.scene(surFeuille(p, w));      // un point de la page, dans la feuille ; et à l'écran, où la feuille est peut-être tournée
// Un doigt n'est pas plus précis que ça, quelle que soit la taille du modèle à l'écran (px). Après deux essais manqués sur le même élément, on est plus large.
const ECART = 14, rates = { g: -1, n: 0 };
const permis = g => Math.round(ECART * (rates.g === g && rates.n > 1 ? 1.5 : 1) / v.k * 2) / 2;
function start(pt) {
  if (!current || geste || $('ask').open || $('oter').open || $('perso').open) return false;
  if (hud.menuOpen) { hud.closeMenus(); return false; }
  $('note').className = ''; Fete.range(); if (perime && tool !== 'pipette') vite();
  const d = doc(), eye = pt.type === 'pen' ? prefs.loupeStylet : pt.type === 'touch' && prefs.loupe; $('toast').classList.remove('show');
  geste = { tool, pt, auto: autoColor };
  if (d.caches.includes(d.actif) && tool !== 'pipette') { geste.cache = true; d.montre(d.actif); presque = null; vite(); refresh(); }      // on ne dessine pas sur un calque caché
  if (tool === 'pipette') geste.c = prise(pt);
  else if (tool === 'pot') { if (prefs.auto) autoColor = autoPot(pt); geste.c = tint(); }
  else {
    const s = geste.s = { t: 'gomme', c: '#000000', w: Math.max(.02, Math.round(width() * 100) / 100), p: [], ...(d.actif ? { k: d.actif } : {}) };
    // Tant que le modèle n'est pas fini, ce qu'on gomme est à refaire. Ensuite, la gomme n'enlève que de l'encre. Dans un dessin ancien, on choisit.
    if (tool === 'gomme') { if (d.ancien ? !prefs.keepLines : !s.k && !complete(current, d)) s.l = 1; }
    else {
      if (prefs.auto) autoColor = autoAt(pt);
      s.t = prefs.brush; s.c = tint(); if (prefs.opacity < 1) s.o = prefs.opacity;
    }
    let force = prefs.lissage;
    if (tool !== 'gomme' && guiding()) {
      const i = d.next(current.strokes.length), { k } = place(d), plein = !!current.el[i].f; s.w = Math.max(.02, Math.round(finesse(i) * k * 100) / 100); if (plein) { if (BRUSHES.find(b => b.id === s.t)?.prix) s.u = 1; } else s.e = permis(i); if (!plein) geste.aimant = aimant(d.guide(i, s.e));
      force *= Math.min(1, guide(current.strokes[i]).l * k * v.k / 220);      // un petit sourire ne doit pas devenir tout plat
    }
    fige(); live.begin(s, m, { loupe: eye, force, aimant: geste.aimant, lignes: d.ancien && s.l }); live.extend([pt]);
  }
  hud.set({ drawing: true, autoColor });
  if (eye) loupe.start(onScreen(pt), hud.insets(), magnify, { vue: view.zoom, trait: geste.s ? geste.s.w * v.k : 0 }, () => {
    if (!prefs.loupeVue && !loupe.parle) { prefs.loupeVue = true; keep(); loupe.dire(`La loupe montre ce que ton doigt cache. À régler dans le menu.`, hud.insets()); }
  });
}
function move(pts) {
  if (!geste) return;
  geste.pt = pts.at(-1);
  if (geste.s) live.extend(pts); else if (geste.tool === 'pipette') geste.c = prise(geste.pt);
  const { aimant: a, pt } = geste; if (a) [pt.x, pt.y] = a(pt.x, pt.y);      // la loupe montre où passe le trait
  const ici = onScreen(pt), t = performance.now(), { pas } = geste; if (pas && geste.s) sons.trace(Sons.allure(Math.hypot(ici.x - pas.x, ici.y - pas.y), t - pas.t), geste.s.t); geste.pas = { ...ici, t };
  loupe.move(ici);
}
// Ce que voit la loupe : n px de côté autour de p, agrandis z fois.
function magnify(g, p, n, z) {
  p = view.feuille(p); const w = n / z, x = Math.round(p.x * m.r - w / 2), y = Math.round(p.y * m.r - w / 2);
  g.setTransform(1, 0, 0, 1, 0, 0); live.peek(g, x, y, w, z, () => { g.setTransform(z * m.k, 0, 0, z * m.k, (m.x - x) * z, (m.y - y) * z); modelOn(g); g.setTransform(1, 0, 0, 1, 0, 0); });
  const c = doc().limite?.(); if (c) { const X = a => (a * m.k + m.x - x) * z, Y = a => (a * m.k + m.y - y) * z; g.fillStyle = '#fff'; g.beginPath(); g.rect(0, 0, n, n); g.rect(X(c.x0), Y(c.y0), X(c.x1) - X(c.x0), Y(c.y1) - Y(c.y0)); g.fill('evenodd'); }
  return geste.tool === 'gomme' ? { rayon: geste.s.w / 2 * v.k } : { c: geste.s ? geste.s.c : geste.c };
}
function cancel() {
  if (!geste) return;
  const { s, auto, cache } = geste; geste = null; sons.silence(); loupe.end(); live.cancel(); autoColor = auto;
  if (s?.t === 'gomme') {
    if (trouble) veille(); else { layer('ink'); layer('lines'); }          // le repeint en cours rendra ce qu'elle a effacé
  }
  if (cache) { const d = doc(); d.montre(d.actif, false); refait(); refresh(); }      // ce n'était qu'un zoom : le calque reste caché
  hud.set({ drawing: false, autoColor });
}
const praise = n => n >= 90 ? 'Superbe' : n >= 75 ? 'Très bien' : n >= 60 ? 'Bien' : 'Pas mal';
function end() {
  if (!geste) return;
  const { c, pt, s: begun, tool: outil } = geste, d = doc(); geste = null; sons.silence(); loupe.end();
  hud.set({ drawing: false });
  if (outil === 'pot') return verse(pt, c);
  if (!begun) {
    if (!c) return toast('Il n’y a pas de couleur ici.');
    prefs.color = c; prefs.auto = false; tool = 'pinceau'; keepSoon(); return refresh();
  }
  const s = live.end(); let reussi = null, rate = false; if (!s) return; if (dehors(d, box(s))) return refresh();
  if (s.t === 'gomme') {
    d.add(s);      // déjà effacé à l'écran
    const sur = id => d.couches[id].some(q => q !== s && q.t !== 'gomme' && croise(box(q), box(s))); if (d.pile.length > 1 && !sur('ink') && (sur('sous') || sur('lines'))) toast('La gomme n’efface que le calque choisi. Touche Calques pour en changer.');
  } else {
    if (guiding()) {
      // Le trait est toujours gardé. S'il suit la bande, c'est un morceau de la forme, qu'on peut faire en plusieurs fois ; sinon, un dessin à part.
      const g = d.next(current.strokes.length), avant = d.suivi(g).part; if (rates.g !== g) Object.assign(rates, { g, n: 0 });
      if (current.el[g].f) {
        if (colore(s, d.guides()[g])) { const { fini, n } = d.suivre(s, g); if (fini) reussi = { g, n, s }; }
        else { d.add(s); rate = true; }
      } else if (suit(s.p, d.guide(g, s.e))) {
        const { fini, n, part } = d.suivre(s, g); if (fini) reussi = { g, n, s }; if (fini || part > avant + .1) rates.n = 0; else rates.n++;
      } else { delete s.e; rates.n++; d.add(s); rate = true; }
    } else d.add(s);
    live.pose(pen, s);
    if (!prefs.auto) recente(s.c);
  }
  bilan(reussi, rate, pt);
}
// « Suivant » : le joueur a décidé que cette forme lui va, même s'il reste du blanc. Rien n'est rempli ni retouché.
function passer() {
  const d = doc(), g = d.next(current.strokes.length); if (geste || !guiding() || g < 0 || d.suivi(g).part < ENTAMEE) return;
  const b = box({ p: d.guides()[g].p, w: 0 }), c = d.visible().findLast(s => s.g === g && s.c)?.c || current.el[g].c || '#000', s = d.passe(g); if (s.h) { pen.setTransform(m.k, 0, 0, m.k, m.x, m.y); drawStroke(pen, s); }
  bilan({ g, n: s.n, s: { c } }, false, { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 });
}
const ENTAMEE = .03, PRESQUE = .96;        // à partir de quand « Suivant » se propose, puis se met en avant
// Le seau a rempli la forme g.
function pose1(s, pt, g) {
  const d = doc(), { n, fini } = d.suivre(s, g); pen.setTransform(m.k, 0, 0, m.k, m.x, m.y); drawStroke(pen, s); if (!prefs.auto) recente(s.c); bilan(fini ? { g, n, s } : null, false, pt);
}
// Après un pas : enregistrer, montrer la suite, fêter ce qui vient d'être fini.
function bilan(reussi, rate, pt) {
  const d = doc();
  const fini = reussi && complete(current, d); refresh(); save(current.id); if (!cale(fini) && !trouble) prepare(m); veille();
  if (rate) note(pt, current.el[d.next(current.strokes.length)]?.f ? 'Colorie la forme en damier' : 'Suis la ligne');
  if (fini) { const e = stars(d.average); sons.fini(e); Fete.acheve($('stage'), e); suivante(); recompense(); }      // la dernière forme : la fête commence tout de suite, même sans toucher Terminer
  else if (reussi) {
    const { g, n, s } = reussi, b = box({ p: d.guides()[g].p, w: 0 }), ici = onScreen({ x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 });
    sons.forme(g, current.strokes.length); if (current.el[g].f) Fete.forme($('stage'), { ...ici, couleur: s.c });
    note(pt, `${n} ${praise(n)}`, suivante());
  }
}
// Un détail plus petit que PETIT à l'écran vient au milieu, assez grand pour être suivi ; quand la forme suivante est grande, la vue revient.
const PETIT = 62, LARGE = 240, CRANS = [2.5, 5, 9, 14];      // tailles à l'écran (px) ; zooms possibles, peu nombreux pour ne pas bouger à chaque forme
function approche(d, i, anime = true) {
  const { p } = d.guides()[i], b = box({ p, w: 0 }), t = Math.max(b.x1 - b.x0, b.y1 - b.y0, 1), k0 = v.k / view.zoom, ins = hud.insets(), libre = Math.min($('stage').clientHeight - ins.top - ins.bottom, $('stage').clientWidth - ins.left - ins.right);
  if (t * k0 >= PETIT) return null; const vu = t * v.k, gros = current.el[i].f ? 0 : finesse(i) * place(d).k, k = vu >= PETIT && vu <= Math.min(LARGE, libre * .8) && gros * v.k < 15 ? v.k : k0 * (CRANS.find(z => t * k0 * z >= 90 || gros * k0 * z >= 8) ?? CRANS.at(-1));
  proche = true; return view.centre({ x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 }, k);
}
let proche = false;                        // la vue s'est approchée d'elle-même
// Zoomé, l'élément suivant peut être hors de l'écran, sans que rien le dise : la vue s'y déplace. Rend la vue où l'on arrive.
function suivante() {
  const d = doc(), i = d.next(current.strokes.length); if (!guiding()) { if (proche) { proche = false; view.rentre(true); } return v; }
  if (detaille()) { const w = approche(d, i); if (w) return w; if (proche) { proche = false; view.rentre(true); return view.but; } }
  if (view.home) return v;
  const { p, u } = d.guides()[i], r = 2 * u, b = box({ p, w: 2 * r }); return view.montre({ x: b.x0, y: b.y0, w: b.x1 - b.x0, h: b.y1 - b.y0 }, 8);
}
const croise = (a, b) => a.x0 <= b.x1 && a.x1 >= b.x0 && a.y0 <= b.y1 && a.y1 >= b.y0;

/* ---------- Le pot de peinture ---------- */
// En Auto, la couleur de la forme à remplir ; en libre, celle de la forme touchée ; sur la page blanche, la dernière, car celle qui est sous le doigt ne changerait rien.
const autoPot = pt => guiding() ? Couleurs.trait(current, doc().next(current.strokes.length)) : !current.strokes.length || doc().ancien ? autoColor : autoAt(pt);
// En guidé, le seau ne remplit que l'intérieur d'un contour qu'on a tracé soi-même. On dessine à part les traits faits sur cette forme, et l'on remplit ce qu'ils entourent :
// la couleur va jusqu'au trait de la main, qu'il passe un peu dedans ou un peu dehors. Un petit trou dans le contour ne laisse rien fuir.
const BORDE = 'Trace d’abord le contour au pinceau, puis touche l’intérieur avec le seau.';
function remplit(pt, c) {
  const d = doc(), i = d.next(current.strokes.length), q = d.guides()[i]; refresh();
  if (!q.plein) { tool = 'pinceau'; refresh(); return toast('Cette ligne se trace au pinceau.'); }
  const ring = bordDe(q), { fait, part, traits, trous, tol } = d.tour(i, 10 / v.k); if (!fait) { tool = 'pinceau'; refresh(); return toast(part > .5 ? 'Il manque un bout de contour. Ferme-le, puis reprends le seau.' : BORDE); }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const { p, R } of [{ p: ring, R: 0 }, ...traits]) for (let j = 0; j < p.length; j += 2) { x0 = Math.min(x0, p[j] - R); x1 = Math.max(x1, p[j] + R); y0 = Math.min(y0, p[j + 1] - R); y1 = Math.max(y1, p[j + 1] + R); }
  const marge = 3 * tol, k = 560 / (Math.max(x1 - x0, y1 - y0) + 2 * marge), X = x => (x - x0 + marge) * k, Y = y => (y - y0 + marge) * k, cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true }); cv.width = Math.ceil(X(x1 + marge)); cv.height = Math.ceil(Y(y1 + marge));
  g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.lineCap = g.lineJoin = 'round'; const ligne = (p, w) => { g.lineWidth = w; g.beginPath(); g.moveTo(X(p[0]), Y(p[1])); for (let j = 0; j < p.length; j += 2) g.lineTo(X(p[j]), Y(p[j + 1])); g.stroke(); };
  for (const { p, R } of traits) ligne(p, 2 * R * k); for (const p of trous) ligne(p, 2);
  const im = g.getImageData(0, 0, cv.width, cv.height), blanc = (x, y) => x >= 0 && y >= 0 && x < cv.width && y < cv.height && im.data[4 * ((y | 0) * cv.width + (x | 0))] > 200; let x = X(pt.x), y = Y(pt.y);
  if (!blanc(x, y)) { const { reste } = d.suivi(i); let m = Infinity, px = x, py = y; for (let j = 0; j < reste.length; j += 2) { const a = Math.hypot(reste[j] - pt.x, reste[j + 1] - pt.y); if (a < m && blanc(X(reste[j]), Y(reste[j + 1]))) { m = a; px = X(reste[j]); py = Y(reste[j + 1]); } } x = px; y = py; }      // le doigt est sur le trait : on part de l'endroit vide le plus proche
  const tours = contient([ring], pt.x, pt.y) || blanc(X(pt.x), Y(pt.y)) ? Pot.zone(im, x, y, { e: Math.max(1, tol * k / 2), clos: true }) : null, n = 100;
  if (!tours) return toast('Touche l’intérieur de ton contour.');
  const r = tours.map(p => allege(p.map((a, j) => a / k + (j % 2 ? y0 : x0) - marge), .3 / k).map(a => Math.round(a * n) / n)).filter(p => p.length > 5);
  pose1({ t: 'pot', c, w: 0, p: [], r, ...(d.actif ? { k: d.actif } : {}) }, pt, i);
}
// La zone touche-t-elle le bord de l'image ? Alors rien ne la ferme.
const ouverte = (tours, W, H) => tours[0].some((a, i) => a < -1 || a > (i % 2 ? H : W) + 1);
// Remplit la zone sous le doigt, d'après ce qu'on voit, tous calques compris : elle s'arrête aux traits. Sur un modèle en libre, il faut que la zone soit fermée par son propre trait.
function verse(pt, c) {
  if (dehors(doc(), { x0: pt.x, y0: pt.y, x1: pt.x, y1: pt.y })) return refresh();
  if (guiding()) return remplit(pt, c);
  if (trouble && (perime || presque !== v)) vite();
  const d = doc(), { r } = m, W = m.W / r, H = m.H / r, e = Math.min(r, Math.sqrt(5.5e5 / (W * H))), cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true }), ici = surFeuille(pt);
  cv.width = Math.round(W * e); cv.height = Math.round(H * e); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
  for (const id of COUCHES) if ($(id).width > 1) g.drawImage($(id), 0, 0, cv.width, cv.height);
  const X = ici.x * e, Y = ici.y * e, N = Math.round(9 * e), coin = [Math.floor(X) - N, Math.floor(Y) - N], lit = (q = g) => q.getImageData(...coin, 2 * N + 1, 2 * N + 1).data, traits = d.ancien && $('lines').width > 1 ? contoursDe(cv) : null;
  let x = Math.floor(X), y = Math.floor(Y);
  if (traits) {      // le doigt est sur un trait d'un dessin ancien, toujours au-dessus du remplissage : on part du point libre le plus proche
    const vu = lit(), dur = lit(traits), n = 2 * N + 1; let d0 = Infinity; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = 4 * (j * n + i), q = (i - N) ** 2 + (j - N) ** 2; if (vu[o + 3] && q < d0 && dur[o + 3] < 12) { d0 = q; x = coin[0] + i; y = coin[1] + j; } }
    if (d0 === Infinity) return toast('Touche à côté du trait.');
  }
  const im = g.getImageData(0, 0, cv.width, cv.height), o = 4 * (y * cv.width + x), tours = Pot.zone(im, x, y, { e }); if (!tours) return refresh();
  if (d.free && current.strokes.length && !d.ancien && !complete(current, d) && ouverte(tours, cv.width, cv.height)) { refresh(); return toast('Ferme d’abord un contour : le seau remplit l’intérieur.'); }
  if (rgb(c).every((a, i) => Math.abs(a - im.data[o + i]) < 6)) { refresh(); return toast('C’est déjà cette couleur.'); }
  const fin = v.k < .2 ? 10 : 100, s = { t: 'pot', c, w: Math.round(30 / v.k) / 10, r: tours.map(p => allege(p.map((a, i) => (a / e - (i % 2 ? v.y : v.x)) / v.k), .09 / e / v.k).map(a => Math.round(a * fin) / fin)).filter(p => p.length > 5), ...(d.actif ? { k: d.actif } : {}) };
  d.add(s); pen.setTransform(m.k, 0, 0, m.k, m.x, m.y); drawStroke(pen, s); sons.forme(0, 1);
  if (!prefs.auto) recente(c); refresh(); save(current.id); if (!trouble) prepare(m); veille();
}
function contoursDe({ width, height }) { const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = width; c.height = height; g.drawImage($('lines'), 0, 0, width, height); return g; }
function recente(c) { if (prefs.recent[0] !== c) { prefs.recent = [c, ...prefs.recent.filter(x => x !== c)].slice(0, 6); keepSoon(); } }
// Un mot près de at, là où il cache le moins la bande à suivre, dans la vue w.
function note(at, text, w = v) {
  const o = $('note'), { x, y } = onScreen(at, w), i = hud.insets(), W = $('stage').clientWidth, H = $('stage').clientHeight, half = text.length * 4.6 + 20, put = (a, b, c) => Math.max(a, Math.min(c, b));
  const places = [[x, y - 42], [x, y + 46], [x - half - 34, y], [x + half + 34, y], [x - half - 34, y - 60], [x + half + 34, y - 60], [0, 0], [W, 0], [0, H], [W, H]].map(([a, b]) => [put(half + i.left, a, W - half - i.right), put(i.top + 24, b, H - i.bottom - 24)]);
  const { p, band } = scene, pts = band ? guide(current.strokes[band.i]).pts : [], l = []; if (band) for (let j = 0; j < pts.length; j += 6) { const q = onScreen({ x: pts[j] * p.k + p.x, y: pts[j + 1] * p.k + p.y }, w); l.push([q.x, q.y, 1]); }
  const gene = ([a, b]) => l.reduce((n, [q, r, z]) => n + (Math.abs(q - a) < half + 8 && Math.abs(r - b) < 24 ? z : 0), 0);
  const [a, b] = places.map(q => [q, gene(q)]).reduce((u, q) => q[1] < u[1] ? q : u)[0];
  o.textContent = text; o.className = ''; void o.offsetWidth; o.className = 'show'; o.style.left = a + 'px'; o.style.top = b + 'px';
}

/* ---------- Boutons ---------- */
function change(f) { if (geste) return; f(doc()); refresh(); save(current.id); veille(); }
function step(back, said) {
  const d = doc(), s = (back ? d.steps : d.undone).at(-1), { ancien, actif } = d; if (geste || !s) return; const avant = d.next(current.strokes.length);
  change(() => {
    const pile = d.pile; if (back) d.undo(); else d.redo();
    if (s.libre) { d.free = !back; d.actif = back ? d.pile.includes(0) ? 0 : d.pile[0] : d.pile.find(id => !pile.includes(id)); }      // ajouter ce calque avait quitté le guide : l'annuler y ramène
  });
  const cache = s.t !== 'calques' && d.caches.includes(s.k || 0); if (cache) { d.montre(s.k || 0); refresh(); }      // ce qui change doit se voir
  if (ancien !== d.ancien) layout();      // l'ancien dessin laisse la place au nouveau modèle, ou revient
  else if (cale()); else if (cache || s.t === 'calques' || actif !== d.actif) refait();
  else if (perime) { presque = null; veille(); }
  else if (trouble) retouche(s);
  else if (ancien) { if (!dansLines(s)) layer('ink'); layer('lines'); }
  else if (s.t === 'vide') COUCHES.forEach(layer);
  else { const id = d.coucheDe(s); if (id === 'ink' || duree() < 40) layer(id); else { trouble = true; $('paper').dataset.flou = ''; retouche(s); veille(); } }      // un autre calque, et un gros dessin : vite et grossier d'abord
  if (detaille() && !ancien && avant !== d.next(current.strokes.length)) suivante();
  if (said) { const i = hud.insets(), W = $('stage').clientWidth; const q = view.feuille({ x: W / 2, y: i.top + 80 }); note({ x: (q.x - v.x) / v.k, y: (q.y - v.y) / v.k }, back ? 'Annulé' : 'Rétabli'); }
}
// Le panneau des calques. Dessiner sur un autre calque que celui du modèle, c'est dessiner librement.
function calque(f, id) {
  if (geste) return; const d = doc();
  if (f === 'choisit') { d.actif = id; d.montre(id); } else if (f === 'montre') d.montre(id, d.caches.includes(id));
  else if (f === 'ajoute') d.ajouteCalque(); else if (f === 'ote') d.oteCalque(id); else d.deplaceCalque(id, f === 'monte' ? 1 : -1);
  if (guiding() && d.actif) { d.free = true; if (f === 'ajoute') d.steps.at(-1).libre = 1; toast('Ici, tu dessines librement. « Guidé », dans le menu, te ramène au modèle.'); }
  refresh(); if (!cale()) refait(); save(current.id); veille();
}
function vignette(c, id) {
  const d = doc(), a = carre(d), { width: W, height: H } = c, { scale: k } = fit(a.w, a.h, W, H), g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  pose(g, d.visible().filter(s => (s.k || 0) === id), { k, x: (W - a.w * k) / 2 - a.x * k, y: (H - a.h * k) / 2 - a.y * k });
}
const calls = {
  boutique: showBoutique,
  calque, vignette,
  undo: () => step(true), redo: () => step(false), clear: () => $('ask').showModal(), oublie: () => $('oter').showModal(), back: showHome, finish, suite: passer, resetView: () => view.reset(true),
  change(p) {
    if (p.auto && !prefs.auto && !guiding()) autoColor = prefs.color;      // on quitte une couleur choisie à la main : Auto part d'elle
    if (p.size !== undefined) prefs.sizes[sizeKey()] = p.size;
    if (p.tool) { tool = p.tool; if (tool === 'pot' && guiding()) { const i = doc().next(current.strokes.length); if (current.el[i].f && !doc().tour(i, 10 / v.k).fait) toast(BORDE); } }
    for (const k of ['brush', 'opacity', 'color', 'auto', 'keepLines', 'loupe', 'lissage', 'sons', 'musique', 'volSons', 'volMusique', 'loupeStylet', 'taille']) if (p[k] !== undefined) prefs[k] = p[k];
    if (p.ghost !== undefined) ghost = p.ghost; if (p.sons !== undefined) sons.actif = p.sons; if (p.musique !== undefined) musique.actif = p.musique; if (p.volSons !== undefined) { sons.volume = p.volSons; essaie(); } if (p.volMusique !== undefined) musique.volume = p.volMusique;
    keepSoon();
    if (p.taille !== undefined) { refresh(); cale(); return; }
    if (p.free !== undefined) { $('toast').classList.remove('show'); change(d => { d.free = p.free; }); if (!cale()) refait(); if (detaille()) suivante(); } else refresh();
  }
};
// Régler le volume des bruitages en fait entendre un.
let essai = 0; const essaie = () => { const t = performance.now(); if (t - essai > 220) { essai = t; sons.forme(4, 0); } };
const sons = Sons.create({ actif: prefs.sons, volume: prefs.volSons }), musique = Musique.create({ actif: prefs.musique, volume: prefs.volMusique }), hud = Hud.create(calls);
$('no').onclick = () => $('ask').close();
$('yes').onclick = () => { $('ask').close(); change(d => d.clear()); layout(); if (detaille()) suivante(); };
$('oteNon').onclick = () => $('oter').close();
$('oteOui').onclick = async () => {
  $('oter').close(); const { id } = current; if (!await range(MODELE + id, null)) return toast('Le modèle n’a pas pu être supprimé. Réessaie.');
  ALL.splice(ALL.indexOf(current), 1); delete drawings[id]; await range(id, null); showHome();
};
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
// Le dessin entier sur fond blanc, pour l'enregistrer ; null s'il n'en reste rien.
function imageDe(d) {
  const a = d.bounds(), k = Math.min(1.6, 4000 / Math.max(a.w, a.h)), c = document.createElement('canvas'); c.width = Math.round(a.w * k); c.height = Math.round(a.h * k);
  const g = c.getContext('2d'); compose(g, d, { k, x: -a.x * k, y: -a.y * k });
  if ((d.caches.length || d.visible().some(s => s.t === 'gomme')) && !g.getImageData(0, 0, c.width, c.height).data.some((a, i) => i % 4 === 3 && a)) return null;
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); return c;
}
async function finish() {
  end(); const d = doc(), model = current;
  if (d.empty) return toast('Fais d’abord un trait sur la feuille.');
  const c = imageDe(d); if (!c) return toast('Tout est gommé. Fais d’abord un trait sur la feuille.');
  const blob = await new Promise(ok => c.toBlob(ok, 'image/png'));
  if (current !== model || $('draw').hidden) return;      // on est parti entre-temps
  if (!blob) return toast('L’image n’a pas pu être créée. Réessaie.');
  if (picture) URL.revokeObjectURL(picture.url);
  picture = { blob, url: URL.createObjectURL(blob), name: `calque-${model.id}.png` };
  $('result').src = picture.url;
  const whole = complete(model, d);
  $('doneTitle').innerHTML = whole ? `<span role="img" aria-label="${stars(d.average)} étoiles sur 3">${starRow(stars(d.average))}</span>` : 'C’est fini !';
  $('doneText').textContent = whole ? `Tu as suivi le modèle à ${d.average} %.` : 'Le modèle s’efface, il ne reste que ton dessin.';
  const gain = whole && gagnes[model.id]; $('doneGain').hidden = !whole; $('doneGain').innerHTML = gain ? `+${gain} ${Boutique.PIECE} Tu as ${Boutique.pieces(prefs.bourse.pieces)}` : `${Boutique.PIECE} Tu as ${Boutique.pieces(prefs.bourse.pieces)}`; delete gagnes[model.id];
  show('done'); const n = whole ? stars(d.average) : 0; Fete.fini($('done'), n); sons.fini(n);
}
$('share').onclick = async () => { const t = await garde(picture.blob, picture.name); if (t) toast(t); };
// Enregistre une image, et rend ce qu'il faut en dire.
async function garde(blob, name) {
  const file = new File([blob], name, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try { return void await navigator.share({ files: [file] }); } catch (e) { if (e.name === 'AbortError') return; }
  }
  if (downloads) { try { await downloads.save({ filename: name, data: blob }); return 'Dessin enregistré'; } catch { return; } }
  if (framed) return 'Garde le doigt appuyé sur le dessin, puis choisis « Enregistrer dans Photos ».';
  const a = document.createElement('a'), url = URL.createObjectURL(blob); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000); return 'Dessin enregistré';
}
$('resume').onclick = () => openDrawing(current.id);
$('other').onclick = showHome;

/* ---------- Mes dessins ---------- */
const gardes = () => ALL.filter(m => drawings[m.id] && !drawings[m.id].empty);
function showGalerie() {
  Accueil.vider($('home')); show('galerie');
  Galerie.rendre($('galerie'), gardes().map(m => {
    const d = guidesDe(m, drawings[m.id]), a = d.bounds();
    return { id: m.id, nom: m.name, etoiles: complete(m, d) ? stars(d.average) : null, etat: m.strokes.length && !d.free ? 'Commencé' : 'Dessin libre', ratio: a.w / a.h,
      peindre(c) { const { scale: k } = fit(a.w, a.h, c.width, c.height); compose(c.getContext('2d'), d, { k, x: (c.width - a.w * k) / 2 - a.x * k, y: (c.height - a.h * k) / 2 - a.y * k }); },
      image: () => new Promise(ok => { const c = imageDe(d); if (c) c.toBlob(ok, 'image/png'); else ok(null); }),
      enregistrer: blob => garde(blob, `calque-${m.id}.png`),
      async supprimer() { d.steps = []; await save(m.id); delete drawings[m.id]; Boutique.oublie(prefs.bourse, m.id); garderBourse(); if (PAGES.test(m.id)) ALL.splice(ALL.indexOf(m), 1); } };
  }), openDrawing, showHome);
}

// Et si un iOS n'écoute pas le style : le deuxième toucher rapproché, et le pincement hors de la feuille, sont arrêtés ici. Sur un bouton, on laisse passer : toucher vite deux fois Annuler doit annuler deux fois.
let dernier = { t: -1e9, x: 0, y: 0 };
document.addEventListener('touchend', e => {
  const q = e.changedTouches[0], vif = e.target.closest?.('button:not(:disabled),a,input,label,select'), deux = e.timeStamp - dernier.t < 400 && Math.hypot(q.clientX - dernier.x, q.clientY - dernier.y) < 60;
  dernier = { t: e.timeStamp, x: q.clientX, y: q.clientY }; if (deux && !vif && !e.touches.length && e.cancelable) e.preventDefault();
}, { passive: false });
for (const n of ['gesturestart', 'dblclick']) document.addEventListener(n, e => e.preventDefault(), { passive: false });

/* ---------- Démarrage ---------- */
// L'appli part en arrière-plan : le trait en cours est gardé (avant que la vue n'y touche), les réglages aussi.
const pause = () => { end(); keep(); };
addEventListener('pagehide', pause);
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
const loupe = Loupe.create($('stage'));
const view = View.create($('stage'), { start, move, end, cancel, view: onView, tourne, undo: () => step(true, true), redo: () => step(false, true) }, $('draw'));
const sizer = new ResizeObserver(() => { if (current && !$('draw').hidden && calee !== ecran()) layout(); }); sizer.observe($('stage')); sizer.observe($('outils'));      // après celui de la vue
// Là où c'est permis (Android, appli installée), l'écran reste couché. iOS ne le permet pas : debout, le jeu passe dans couche.html, qui le couche lui-même.
const verrou = () => { try { screen.orientation.lock('landscape').catch(() => {}); } catch {} }; verrou(); addEventListener('pointerup', verrou, { once: true });
if (self === top) DEBOUT.addEventListener('change', e => { if (e.matches) { pause(); setTimeout(couche, 120); } });      // le dessin en cours est enregistré, et rouvert là-bas
$('retourne').onclick = () => parent.retourne?.();

const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
$('install').hidden = framed || standalone || navigator.standalone === undefined;
if (!framed && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
navigator.storage?.persist?.().catch(() => {});
loadAll().then(() => { let id = ''; try { id = sessionStorage.getItem('ouvert'); } catch {} if (id) openDrawing(id); else showHome(); });
}
