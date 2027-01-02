// Moteur de dessin : une page logique de 1000 unités de large et une liste de pas { t, c, w, p, f?, o?, g?, n?, l? }.
// « Tout effacer » est un pas { t: 'vide' }, ce qui permet de l'annuler. Un pas guidé porte aussi v: 2 ; celui qui achève une forme porte r, les
// contours à remplir, et h, des copies de ce qui doit rester par-dessus quand une forme est refaite sous d'autres (z : les gommes passées sur une copie).
// e : l'écart permis au doigt quand ce pas a été tracé, s'il dépasse celui de l'élément.
// k : le calque du pas (absent = 0). { t: 'calques', l: [numéros, du bas vers le haut] } change la pile de calques, et s'annule comme le reste.
// { t: 'pot', c, r, w } est un remplissage au pot de peinture ; w : de combien il passe sous les traits voisins.
(function (root) {
  const TAU = Math.PI * 2, { min, max, ceil, floor, hypot } = Math;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const pente = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };   // 0 avant a, 1 après b

  const BRUSHES = [
    ['stylo', 'Stylo', 2, 90, 26, 'Un trait lisse et net'],
    ['pinceau', 'Pinceau', 6, 120, 34, 'Épais quand tu vas doucement, fin quand tu vas vite'],
    ['feutre', 'Feutre', 10, 140, 40, 'Large et bien plein'],
    ['plume', 'Plume', 6, 100, 30, 'Pour de belles lettres, avec des pleins et des déliés'],
    ['crayon', 'Crayon', 3, 60, 12, 'Le grain fin d’une vraie mine'],
    ['pastel', 'Pastel', 10, 160, 50, 'Doux et poudré, pour remplir'],
    ['surligneur', 'Surligneur', 16, 160, 56, 'Transparent, on voit le dessin dessous'],
    ['aquarelle', 'Aquarelle', 16, 220, 80, 'De l’eau colorée, aux bords doux'],
    ['aerographe', 'Aérographe', 20, 300, 110, 'Un nuage de couleur'],
    ['neon', 'Néon', 4, 60, 16, 'Un trait qui brille'],
    ['pointille', 'Pointillé', 4, 70, 16, 'Des petits points bien rangés'],
    ['arcenciel', 'Arc-en-ciel', 4, 120, 30, 'La couleur change en route'],
  ].map(([id, name, min, max, size, hint]) => ({ id, name, min, max, size, hint }));

  // Comment chaque pinceau se dessine. « champ » : voir la classe Champ. r : rayon réel / demi-largeur ; a : opacité propre ;
  // f : largeur variable selon la vitesse ou, au stylet, la pression ; fond : opacité quand il remplit une forme ; n : largeur en pixels au-delà de laquelle le champ devient plus grossier.
  const RENDU = {
    stylo: { draw: plein }, feutre: { draw: plein }, gomme: { draw: plein }, surligneur: { draw: plein, a: 0.38 },
    pinceau: { draw: ruban, f: 'vitesse' }, plume: { draw: plume, f: 'pression' },
    pointille: { draw: points }, arcenciel: { draw: arc, multi: true },
    crayon: { champ: mine, n: 160, f: 'pression' }, pastel: { champ: craie, n: 80, r: 1.05, f: 'pression' },
    aquarelle: { champ: eau, n: 40, r: 1.12, fond: 0.42 }, aerographe: { champ: nuage, n: 30, fond: 0.8 }, neon: { champ: tube, n: 90, r: 3.2, fond: 0.35 },
  };
  // u : ce pas colorie une forme ; un pinceau qui sème des motifs y prend son autre rendu, sans trous.
  const rendu = s => { const b = Object.hasOwn(RENDU, s.t) ? RENDU[s.t] : RENDU.stylo; return s.u && b.u || b; };
  const encre = (s, k) => rendu(s).encre?.(s, k) || s.c || '#000';      // une couleur, ou un motif répété attaché à la page
  // D'autres pinceaux (voir pinceaux.js) : { id, name, min, max, size, hint, prix, rendu }. plein : un trait plein, de son encre. pas : l'écart entre les échantillons, en largeurs de trait.
  function ajoute(liste) { for (const { rendu: r, ...b } of liste) { for (const q of [r, r.u]) if (q?.plein) q.draw = plein; RENDU[b.id] = r; BRUSHES.push(b); } }
  // Demi-épaisseur réelle d'un trait, et le rectangle qu'il occupe (gardé : un pas ajouté ne change plus).
  const reach = s => (s.w || 0) / 2 * (rendu(s).r || 1) * (s.f && rendu(s).f ? max(1, ...s.f) : 1);
  // BORD : le contour d'où ce pas ne sort pas. Seuls des dessins des versions 8 à 12 en ont : depuis, la couleur dépasse librement. Il se déduit du modèle : il n'est pas enregistré, seul s.i, le numéro de l'élément, l'est.
  const BORD = Symbol('bord'), boxes = new WeakMap();
  function box(s) {
    let b = boxes.get(s); const n = s.p?.length || 0;
    if (!b || b.n !== n || b.r !== s.r || b.d !== s[BORD]) {
      b = { n, r: s.r, d: s[BORD], x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
      const prend = (p, r) => { for (let i = 0; i < p.length; i += 2) { b.x0 = min(b.x0, p[i] - r); b.x1 = max(b.x1, p[i] + r); b.y0 = min(b.y0, p[i + 1] - r); b.y1 = max(b.y1, p[i + 1] + r); } };
      if (n) prend(s.p, reach(s)); for (const q of s.r || []) prend(q, s.t === 'pot' ? (s.w || 0) / 2 : 0);
      const d = s[BORD]; if (d) { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (let i = 0; i < d.length; i += 2) { x0 = min(x0, d[i]); x1 = max(x1, d[i]); y0 = min(y0, d[i + 1]); y1 = max(y1, d[i + 1]); } b.x0 = max(b.x0, x0); b.y0 = max(b.y0, y0); b.x1 = min(b.x1, x1); b.y1 = min(b.y1, y1); }
      for (const q of s.h || []) { const a = box(q); prend([a.x0, a.y0, a.x1, a.y1], 0); }
      boxes.set(s, b);
    }
    return b;
  }

  class Drawing {
    #vu;   // ce qui se calcule à partir de steps, gardé tant que steps ne change pas
    // actif : le calque où l'on dessine. caches : les calques qu'on ne voit pas ; cacher n'est pas un pas, pour ne rien perdre de ce qui est annulé.
    constructor(w, h) { this.w = w; this.h = h; this.steps = []; this.undone = []; this.free = false; this.actif = 0; this.caches = []; }
    add(step) { this.steps.push(step); this.undone = []; }
    get touche() { return this.visible().some(s => !s.fond); }      // y a-t-il autre chose que le fond posé d'avance ?
    clear() { if (this.touche) this.add({ t: 'vide' }); }
    undo() { if (this.steps.length) this.undone.push(this.steps.pop()); this.#recale(); }
    redo() { if (this.undone.length) this.steps.push(this.undone.pop()); this.#recale(); }
    #recale() { if (!this.pile.includes(this.actif)) this.actif = this.pile.at(-1); }
    get canUndo() { return this.steps.length > 0; }
    get canRedo() { return this.undone.length > 0; }
    // Les pas qui comptent, dans l'ordre où ils ont été faits : depuis le dernier « Tout effacer », sur les calques qui existent encore.
    visible() {
      const c = this.#cache(); if (c.vis) return c.vis;
      const ids = this.pile, vis = this.steps.slice(this.steps.findLastIndex(s => s.t === 'vide') + 1).filter(s => s.t !== 'calques' && ids.includes(s.k || 0));
      // fond : () => le grand fond du modèle, posé d'avance sous tout le reste, ou null. Ce n'est pas un pas : ni Annuler ni « Tout effacer » ne l'enlèvent, et il n'est pas enregistré.
      // Un fond déjà suivi à la main le remplace, et une feuille prise en Libre dès le début s'en passe.
      const fond = ids.includes(0) && !vis.some(s => s.g === 0) && (!this.free || vis.some(s => s.g !== undefined) || this.steps.some(s => s.libre)) && this.fond?.();
      return c.vis = fond ? [fond, ...vis] : vis;
    }

    /* Les calques, du bas vers le haut. */
    get pile() { return this.#cache().pile ??= this.steps.findLast(s => s.t === 'calques')?.l || [0]; }      // leurs numéros
    get calques() { return this.pile.map(id => ({ id, vu: !this.caches.includes(id) })); }
    empile(l) { this.add({ t: 'calques', l }); }
    ajouteCalque() { const id = max(0, ...this.steps.map(s => max(s.k || 0, ...(s.t === 'calques' ? s.l : [])))) + 1, l = [...this.pile]; l.splice(l.indexOf(this.actif) + 1, 0, id); this.empile(l); this.actif = id; this.montre(id); return id; }      // un numéro ne ressert que si son ajout a été annulé
    oteCalque(id) { const i = this.pile.indexOf(id), l = this.pile.filter(k => k !== id); this.empile(l); if (this.actif === id) this.actif = l[max(0, i - 1)]; }
    deplaceCalque(id, d) { const l = [...this.pile], i = l.indexOf(id), j = i + d; if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; this.empile(l); }
    montre(id, oui = true) { this.caches = this.caches.filter(k => k !== id); if (!oui) this.caches.push(id); }
    // Ce qu'on peint, en trois couches au plus, quel que soit le nombre de calques : sous le calque actif (sous), lui (ink), et au-dessus (lines).
    // Dans un dessin ancien, lines tient les traits guidés, et ink le coloriage. Une liste reste le même objet tant que son contenu ne change pas.
    #avant = {};
    get couches() {
      const c = this.#cache(), { actif } = this, etat = actif + '|' + this.caches; if (c.couches?.etat === etat) return c.couches;
      const vis = this.visible(), l = { sous: [], ink: [], lines: [] };
      if (this.ancien) for (const s of vis) { if (s.g === undefined) l.ink.push(s); if (s.g !== undefined || (s.t === 'gomme' && s.l)) l.lines.push(s); }
      else if (this.pile.length === 1) l.ink = this.caches.includes(this.pile[0]) ? [] : vis;
      else { let ou = 'sous'; for (const { id, vu } of this.calques) { if (id === actif) ou = 'ink'; if (vu) for (const s of vis) if ((s.k || 0) === id) l[ou].push(s); if (id === actif) ou = 'lines'; } }
      for (const n in l) { const v = this.#avant[n]; if (v && v !== l[n] && v.length === l[n].length && v.every((s, i) => s === l[n][i])) l[n] = v; }
      this.#avant = l; return c.couches = { ...l, etat };
    }
    // La couche où se voit ce pas.
    coucheDe(s) { if (this.ancien) return s.g === undefined ? 'ink' : 'lines'; const d = this.pile.indexOf(s.k || 0) - this.pile.indexOf(this.actif); return d < 0 ? 'sous' : d ? 'lines' : 'ink'; }

    // Rien à montrer : aucun trait, ou seulement des traits guidés gommés depuis.
    get empty() { const vis = this.visible(); return !vis.some((s, i) => s.t !== 'gomme' && s.t !== 'suite' && !s.fond && (s.g === undefined || partEffacee(s, gommesSur(vis, i)) < 0.5)); }
    #cache() {
      const { steps, free, fond } = this, n = steps.length, last = steps[n - 1], vu = this.#vu;
      if (vu?.steps !== steps || vu.n !== n || vu.last !== last || vu.free !== free || vu.fond !== fond) this.#vu = { steps, n, last, free, fond };
      return this.#vu;
    }
    // Un dessin des versions 1 à 3, guidé par les anciens modèles, faits de traits : il s'affiche en deux couches, les traits guidés par-dessus le coloriage.
    // Les autres sont à plat : tous les pas se superposent dans l'ordre.
    get ancien() { return this.#cache().ancien ??= this.visible().some(s => s.g !== undefined && s.v !== 2); }
    // Les éléments du modèle déjà faits. Un pas guidé porte g, le numéro de l'élément ; il peut se faire en plusieurs morceaux, et
    // celui qui l'achève porte la note n (et m: 1). Il redevient à faire si la gomme en a trop enlevé. L'encre, elle, n'est jamais retirée d'office.
    // guides : () => [{ p, u, plein? } de chaque élément], en unités de page (voir couverture), pour mesurer ce qui reste à couvrir.
    lines() {
      const c = this.#cache(); if (c.lines) return c.lines;
      const vis = this.visible(), out = [];
      vis.forEach((s, i) => { if (s.n !== undefined) out[s.g] = i; });
      out.forEach((i, g) => {
        const reste = vis[i].fond || (this.guides && vis[i].v === 2 ? this.suivi(g).part >= RESTE * (vis[i].a ?? 1) : partEffacee(vis[i], gommesSur(vis, i)) < 0.5);
        if (reste) out[g] = vis[i]; else delete out[g];
      });
      return c.lines = out;
    }
    // Où en est l'élément g du modèle : voir couverture().
    suivi(g) {
      const c = this.#cache(), vis = this.visible(); c.suivi ||= [];
      if (this.guides()[g].plein) return c.suivi[g] ||= colorie(vis, g, this.guides()[g]);
      return c.suivi[g] ||= couverture(vis.flatMap((s, i) => s.g === g ? restes(s, gommesSur(vis, i)) : []), this.guide(g, vis.reduce((e, s) => s.g === g ? max(e, s.e || 0) : e, 0)));
    }
    // Le tour de la forme g est-il tracé ? e : l'écart permis à la main. Rend { fait, part, traits: [{ p, R }], trous: [[x, y…]] } ; trous : les bouts du modèle où le trait manque.
    tour(g, e = 0) {
      const guide = this.guides()[g], r = bordDe(guide), n = r.length / 2, vis = this.visible(), L = pathLength(r), h = L / n, tol = max(e, 1.5 * guide.u, 0.03 * Math.sqrt(aire(r)));
      const traits = vis.flatMap((s, i) => s.g === g && !s.r && s.p.length ? restes(s, gommesSur(vis, i)).map(p => ({ p, R: couvre(s) / 2 })) : []), ok = Array.from({ length: n }, (_, i) => traits.some(t => auTrait(t.p, r[2 * i], r[2 * i + 1]) <= t.R + tol)), part = ok.filter(Boolean).length / n;
      const trous = []; let long = 0; if (part > 0 && part < 1) { const de = ok.indexOf(true); let a = null; for (let k = 0; k <= n; k++) { const i = (de + k) % n; if (!ok[i]) (a ||= [(i + n - 1) % n]).push(i); else if (a) { a.push(i); long = max(long, (a.length - 2) * h); trous.push(a.flatMap(j => [r[2 * j], r[2 * j + 1]])); a = null; } } }
      return { fait: part >= 0.88 && long <= max(3 * guide.u, 0.06 * L), part, traits, trous, tol };
    }
    // Le guide de l'élément g, avec au moins l'écart e permis au doigt.
    guide(g, e) { return elargi(this.guides()[g], e); }
    // Ajoute un trait qui suit l'élément g, ou qui le colorie si c'est une forme : avec i, sans en sortir. S'il l'achève, il porte la note. Rend où l'on en est.
    relie() { for (const s of this.steps) if (s.q && !s.q.r && s.g !== undefined && this.guides()[s.g]) s.q.r = [...bordDe(this.guides()[s.g])]; for (const s of this.steps) for (const q of [s, ...(s.h || [])]) if (q.i !== undefined) { const g = this.guides()[q.i]; if (g) q[BORD] = bordDe(g); } }
    suivre(s, g) {
      const dessus = this.#dessus(g, s.k || 0); s.g = g; s.v = 2; if (this.guides()[g].plein || this.guide(g, s.e) === this.guides()[g]) delete s.e; if (s.i !== undefined) s[BORD] = bordDe(this.guides()[g]); this.add(s);
      const etat = this.suivi(g), { guide } = etat; if (!etat.fini) return etat;
      this.#acheve(s, guide, etat, dessus); return etat;
    }
    // Passer à la suite sans avoir tout couvert : c'est le joueur qui le décide, et rien n'est rempli à sa place.
    passe(g) { const s = { t: 'suite', p: [], g, v: 2, a: Math.round(this.suivi(g).part * 1000) / 1000 }, dessus = this.#dessus(g, 0); this.add(s); this.#acheve(s, this.guides()[g], this.suivi(g), dessus); return s; }
    #acheve(s, guide, etat, dessus) {
      s.n = etat.n; s.m = 1;
      if (guide.plein) {
        // Une forme gommée puis refaite passerait par-dessus la suite : on repose dessus ce qu'elle cacherait, moins ce que la gomme en avait enlevé.
        const moi = { r: [bordDe(guide)], w: 0 }, caches = [], h = dessus.filter(({ s: q }) => (q.g === undefined ? frole(moi, q) : recouvre(moi, q)) || caches.some(c => recouvre(c, q) || !(c.r && q.r && q.g !== undefined && c.g !== undefined) && croise(box(c), box(q))) ? caches.push(q) : false);
        if (h.length) s.h = h.map(({ s: { g, n, m, v, h, e, ...q }, z }) => z.length ? { ...q, z: z.map(({ t, w, p }) => ({ t, w, p })) } : q);
      }
      this.steps = this.steps.slice();
    }
    // Ce qui est posé au-dessus de l'élément g, du bas vers le haut, s'il a déjà été achevé : [{ s, z: les gommes passées dessus }].
    #dessus(g, k) {
      const l = [], rang = g => l.some(a => a.s.g === g && a.s.n !== undefined) ? l.findLastIndex(a => a.s.g === g) : -1;
      for (const s of this.visible()) {
        if ((s.k || 0) !== k) continue; if (s.t === 'gomme') { for (const a of l) if (gratte(s, a.s)) a.z.push(s); continue; }
        const i = s.g === undefined ? -1 : rang(s.g); l.splice(i < 0 ? l.length : i + 1, 0, { s, z: [] });      // un élément refait reprend sa place, sous ce qui l'avait suivi
      }
      const i = rang(g); return i < 0 ? [] : l.slice(i + 1).filter(({ s }) => s.g === undefined || s.g > g);
    }
    next(total) { const l = this.lines(); for (let g = 0; g < total; g++) if (!l[g]) return g; return -1; }
    get guided() { return this.lines().filter(Boolean); }
    get average() { const g = this.guided.filter(s => !s.fond); return g.length ? Math.round(g.reduce((a, s) => a + s.n, 0) / g.length) : 0; }
    // La page et toute l'encre, même dessinée hors de la page. r remplace la page (pour cadrer au plus près).
    bounds(r = { x: 0, y: 0, w: this.w, h: this.h }) {
      const c = this.#cache(), id = [r.x, r.y, r.w, r.h, this.caches].join(); if (c[id]) return { ...c[id] };
      let x0 = r.x, y0 = r.y, x1 = r.x + r.w, y1 = r.y + r.h;
      const L = this.limite?.();      // limite : () => le cadre du tableau, ou null. L'encre qui en sort n'est pas montrée.
      for (const s of this.visible()) {
        if (s.t === 'gomme' || this.caches.includes(s.k || 0)) continue;
        const b = box(s); if (L && !croise(b, L)) continue; x0 = min(x0, L ? max(b.x0, L.x0) : b.x0); y0 = min(y0, L ? max(b.y0, L.y0) : b.y0); x1 = max(x1, L ? min(b.x1, L.x1) : b.x1); y1 = max(y1, L ? min(b.y1, L.y1) : b.y1);
      }
      return { ...(c[id] = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }) };
    }
    toJSON() { return { w: this.w, h: this.h, s: this.steps, free: this.free, ...(this.mv === 2 ? { mv: 2 } : {}), ...(this.pile.length > 1 || this.caches.length ? { calques: this.calques, actif: this.actif } : {}) }; }
    static from(o) {
      if (!o || !(o.w > 0) || !(o.h > 0) || !Array.isArray(o.s)) return null;
      const d = new Drawing(o.w, o.h); d.steps = o.s; d.free = !!o.free; if (o.s.length) d.mv = o.mv === 2 ? 2 : 1;      // mv : 2, commencé avec les formes arrondies de pointes.js
      d.caches = (o.calques || []).filter(c => !c.vu).map(c => c.id); d.actif = d.pile.includes(o.actif) ? o.actif : d.pile.at(-1); return d;
    }
  }

  // Les gommes passées après le pas i et qui effacent aussi les traits guidés.
  const gommesSur = (vis, i) => vis.slice(i + 1).filter(s => s.t === 'gomme' && s.l);
  const croise = (a, b) => a.x0 <= b.x1 && a.x1 >= b.x0 && a.y0 <= b.y1 && a.y1 >= b.y0;
  // Le point est-il dans les contours r ?
  function contient(r, x, y, regle = 'nonzero') {
    let tours = 0;
    for (const p of r) for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
      const a = p[j + 1], b = p[i + 1]; if ((a > y) !== (b > y) && x < p[j] + (p[i] - p[j]) * (y - a) / (b - a)) tours += b > a ? 1 : -1;
    }
    return regle === 'evenodd' ? tours % 2 !== 0 : tours !== 0;
  }
  // Le remplissage de a passe-t-il sur le pas b ?
  function recouvre(a, b) {
    if (!a.r || !croise(box(a), box(b))) return false; const un = (p, r) => { for (let i = 0; i < p.length; i += 2) if (contient(r, p[i], p[i + 1])) return true; return false; };
    return un(b.r ? b.r[0] : b.p || [], a.r) || (!!b.r && un(a.r[0], b.r));
  }
  // Le trait b passe-t-il sur la forme a, son contour compris ?
  function frole(a, b) {
    if (!croise(box(a), box(b))) return false; if (recouvre(a, b)) return true; const p = b.p || [], l = (a.w + (b.w || 0)) / 2;
    for (let i = 0; i < p.length; i += 2) if (auTrait(a.r[0], p[i], p[i + 1]) <= l) return true; return false;
  }
  // La gomme e enlève-t-elle quelque chose au pas a ?
  function gratte(e, a) {
    if (!croise(box(e), box(a))) return false; const long = pathLength(e.p), q = long ? resample(e.p, clamp(ceil(long / e.w * 3), 1, 600) + 1) : e.p, l = e.w / 2 + reach(a);
    for (let i = 0; i < q.length; i += 2) if (a.r && contient(a.r, q[i], q[i + 1]) || a.p?.length && auTrait(a.p, q[i], q[i + 1]) <= l || a.r?.some(r => auTrait(r, q[i], q[i + 1]) <= l)) return true; return false;
  }
  // Part (0..1) de la longueur d'un trait passée sous des gommes.
  function partEffacee(s, gommes) { return gommes.length && s.p.length ? 1 - restes(s, gommes).reduce((a, m) => a + m.length, 0) / restes(s, gommes).sur : 0; }
  // Ce que des gommes ont laissé d'un trait : des morceaux, en points régulièrement espacés. Le résultat est gardé tant que les gommes qui le touchent sont les mêmes.
  const laisse = new WeakMap(), memes = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  function restes(s, gommes) {
    const pres = gommes.filter(g => croise(box(g), box(s))), vu = laisse.get(s); if (vu && memes(vu.pres, pres)) return vu.out;
    let out = [s.p], coupe = true; out.sur = s.p.length;
    if (pres.length) {
      const q = resample(s.p, clamp(ceil(pathLength(s.p) / 2), 64, 500)); out = []; out.sur = q.length;
      const touche = (x, y, { p, w }) => {
        const r2 = w * w / 4;
        for (let i = 0; i < p.length; i += 2) {
          const j = max(0, i - 2), dx = p[i] - p[j], dy = p[i + 1] - p[j + 1], l = dx * dx + dy * dy;
          const t = l ? clamp(((x - p[j]) * dx + (y - p[j + 1]) * dy) / l, 0, 1) : 0;
          if ((x - p[j] - t * dx) ** 2 + (y - p[j + 1] - t * dy) ** 2 <= r2) return true;
        }
        return false;
      };
      for (let i = 0; i < q.length; i += 2) {
        if (pres.some(g => touche(q[i], q[i + 1], g))) { coupe = true; continue; }
        if (coupe) out.push([]); coupe = false; out.at(-1).push(q[i], q[i + 1]);
      }
    }
    laisse.set(s, { pres, out }); return out;
  }

  /* ---------- Suivre le modèle ----------
     guide = { p, u, plein? } : ses points, la taille d'une unité du modèle (il en fait 100 de côté), et s'il se remplit.
     L'encre peut le suivre en plusieurs morceaux, dans les deux sens, à partir de n'importe où. */
  const FAIT = 0.97, RESTE = 0.7;      // achevé à partir de FAIT ; à refaire si la gomme le ramène sous RESTE
  const tolerance = ({ p, u, large = 0 }) => max(large, clamp(pathLength(p) * 0.15, 2.8 * u, 6.5 * u));      // on passe plus d'écart à un long trait qu'à un détail
  // Le même guide, qui permet au moins l'écart e : sur un petit écran, un détail est plus petit que l'imprécision du doigt. Sert quand e compte vraiment.
  const elargis = new WeakMap(), COURT = 160;
  function elargi(guide, e) {
    const t = tolerance(guide); if (!(e > 0) || e < 0.7 * t && pathLength(guide.p) > COURT * guide.u) return guide; let l = elargis.get(guide); if (!l) elargis.set(guide, l = new Map());
    if (!l.has(e)) l.set(e, { ...guide, large: max(e, t) }); return l.get(e);
  }
  const ecart = (q, x, y) => { let d = Infinity; for (let i = 0; i < q.length; i += 2) { const a = q[i] - x, b = q[i + 1] - y, e = a * a + b * b; if (e < d) d = e; } return Math.sqrt(d); };
  const auTrait = (q, x, y) => {      // la distance à la ligne brisée q, et non plus à ses seuls points
    let d = Infinity; if (q.length < 4) return ecart(q, x, y);
    for (let i = 2; i < q.length; i += 2) { const ax = q[i - 2] - x, ay = q[i - 1] - y, dx = q[i] - x - ax, dy = q[i + 1] - y - ay, l = dx * dx + dy * dy, t = l ? clamp(-(ax * dx + ay * dy) / l, 0, 1) : 0, a = ax + t * dx, b = ay + t * dy, e = a * a + b * b; if (e < d) d = e; }
    return Math.sqrt(d);
  };
  const mod = (a, n) => (a % n + n) % n;
  // Le guide en n points P espacés de h, avec sa normale en chaque point (vers l'extérieur s'il est fermé).
  const reperes = new WeakMap();
  function repere(guide) {
    let R = reperes.get(guide); if (R) return R;
    const { p, u } = guide, L = pathLength(p), ferme = L > 0 && hypot(p[0] - p.at(-2), p[1] - p.at(-1)) < 0.5 * u;
    const P = resample(p, clamp(Math.round(L / (0.8 * u)), 16, 320) + 1); if (ferme) P.length -= 2;
    const n = P.length / 2, h = L / (ferme ? n : n - 1 || 1), N = []; let aire = 0;
    for (let i = 0; i < n; i++) {
      const a = ferme ? mod(i - 1, n) : max(0, i - 1), b = ferme ? mod(i + 1, n) : min(n - 1, i + 1), x = P[2 * b] - P[2 * a], y = P[2 * b + 1] - P[2 * a + 1], l = hypot(x, y) || 1;
      N.push(y / l, -x / l); aire += P[2 * i] * P[2 * b + 1] - P[2 * b] * P[2 * i + 1];
    }
    if (aire < 0) for (let i = 0; i < N.length; i++) N[i] = -N[i];
    reperes.set(guide, R = { P, N, n, h, L, ferme, tol: tolerance(guide) }); return R;
  }

  // À quel point du guide répond chaque point d'un morceau d'encre ? La suite la plus proche du guide où l'on avance pas à pas (programmation
  // dynamique) : sur une forme étroite, l'encre d'un bord n'est donc pas prise pour celle de l'autre.
  const paires = new WeakMap();
  function apparie(m, guide) {
    const vu = paires.get(m); if (vu?.guide === guide) return vu;
    const { h, L, tol } = repere(guide), long = pathLength(m), q = long ? resample(m, clamp(Math.round(long / h), 1, 600) + 1) : [m[0], m[1]];
    let r = aligne(q, guide, long);
    // Un doigt est souvent décalé, toujours du même côté : pour un petit élément, c'est le trait ramené sur le guide qu'on lui compare, si cela va mieux.
    if (guide.large && L < COURT * guide.u && q.length > 8) {
      const { P } = repere(guide), nb = q.length / 2, moy = (p, k) => { let s = 0; for (let i = k; i < p.length; i += 2) s += p[i]; return s / (p.length / 2); }; let x = 0, y = 0;
      const essaie = (X, Y) => {
        const l = hypot(X, Y), k = l > tol ? tol / l : 1; X *= k; Y *= k; if (hypot(X - x, Y - y) < 0.1 * guide.u) return false; const a = aligne(q.map((v, i) => v + (i % 2 ? Y : X)), guide, long);
        if (a.prix >= r.prix) return false; r = a; x = X; y = Y; return true;
      };
      if (long > 0.8 * L && long < 1.3 * L) essaie(moy(P, 0) - moy(q, 0), moy(P, 1) - moy(q, 1));      // tout le tour d'un coup : les deux milieux se répondent
      for (let t = 0; t < 12; t++) { let X = 0, Y = 0; r.idx.forEach((i, j) => { X += (P[2 * i] - q[2 * j]) / nb; Y += (P[2 * i + 1] - q[2 * j + 1]) / nb; }); if (!essaie(X, Y)) break; }
    }
    r = { guide, q, nb: q.length / 2, idx: r.idx, bien: r.bien }; paires.set(m, r); return r;
  }
  function aligne(q, guide, long) {
    const { P, n, h, ferme, tol } = repere(guide), nb = q.length / 2;
    const pas = nb > 1 ? long / (nb - 1) / h : 1, W = ceil(2.5 * max(1, pas)), loin = (1.5 * tol) ** 2, D = (j, i) => (q[2 * j] - P[2 * i]) ** 2 + (q[2 * j + 1] - P[2 * i + 1]) ** 2;
    const prix = Array.from({ length: 2 * W + 1 }, (_, a) => 0.4 * (guide.u * (Math.abs(a - W) - pas) / max(1, pas)) ** 2), de = new Int16Array(nb * n);
    let cout = new Float64Array(n), c = new Float64Array(n); for (let i = 0; i < n; i++) cout[i] = min(D(0, i), loin);
    for (let j = 1; j < nb; j++) {
      const x = q[2 * j], y = q[2 * j + 1];
      for (let i = 0; i < n; i++) {
        let bon = Infinity, ou = i;
        for (let a = -W; a <= W; a++) { let k = i - a; if (k < 0 || k >= n) { if (!ferme) continue; k = mod(k, n); } const v = cout[k] + prix[a + W]; if (v < bon) { bon = v; ou = k; } }
        const dx = x - P[2 * i], dy = y - P[2 * i + 1], d = dx * dx + dy * dy; c[i] = bon + (d < loin ? d : loin); de[j * n + i] = ou;
      }
      [cout, c] = [c, cout];
    }
    const idx = new Int16Array(nb), bien = new Uint8Array(nb), total = min(...cout); let i = cout.indexOf(total);
    for (let j = nb - 1; j >= 0; j--) { idx[j] = i; bien[j] = D(j, i) <= tol * tol; i = de[j * n + i]; }
    return { idx, bien, prix: total };
  }
  // Appelle f(i, j) pour chaque point i du guide atteint par le morceau, à la position j (fractionnaire) de ses points.
  function parcourt(m, guide, f) {
    const { nb, idx, bien } = apparie(m, guide), { n, ferme } = repere(guide);
    for (let j = 0; j < nb; j++) {
      if (!bien[j]) continue; f(idx[j], j); if (j + 1 === nb || !bien[j + 1]) continue;
      let s = idx[j + 1] - idx[j]; if (ferme && Math.abs(s) > n / 2) s -= Math.sign(s) * n;
      for (let a = 1; a < Math.abs(s); a++) f(mod(idx[j] + Math.sign(s) * a, n), j + a / Math.abs(s));
    }
  }

  /* ---------- Colorier une forme ----------
     La forme est découpée en petites cases ; elle est finie quand toutes sont couvertes. */
  const bordes = new WeakMap(), surfaces = new WeakMap(), masques = new WeakMap();
  // Le bord à ne pas dépasser : le contour du modèle, élargi de guide.marge pour que deux formes voisines se touchent.
  function bordDe(guide) {
    let r = bordes.get(guide); if (r) return r; const { p, u, marge = 0 } = guide, n = clamp(Math.round(pathLength(p) / (0.3 * u)), 120, 600), P = resample(p, n + 1); r = []; let a = 0;      // assez de points pour qu'un petit rond, vu de près, reste rond
    for (let i = 0; i < n; i++) a += P[2 * i] * P[2 * i + 3] - P[2 * i + 2] * P[2 * i + 1]; const e = a < 0 ? -marge : marge;
    for (let i = 0; i < n; i++) { const b = i ? i - 1 : n - 1, c = (i + 1) % n, x = P[2 * c] - P[2 * b], y = P[2 * c + 1] - P[2 * b + 1], l = hypot(x, y) || 1; r.push(P[2 * i] + y / l * e, P[2 * i + 1] - x / l * e); }
    bordes.set(guide, r); return r;
  }
  // La largeur que couvre vraiment un trait : un pinceau rapide est plus fin.
  const couvre = s => s.w * min(1.1, rendu(s).r || 1) * (s.f?.length && rendu(s).f ? min(1, s.f.reduce((a, b) => a + b, 0) / s.f.length) : 1);
  const aire = p => { let a = 0; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) a += p[j] * p[i + 1] - p[i] * p[j + 1]; return Math.abs(a / 2); };
  function surface(guide) {
    let S = surfaces.get(guide); if (S) return S; const r = guide.p, cote = Math.sqrt(aire(r) / 2500) || 1, P = []; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < r.length; i += 2) { x0 = min(x0, r[i]); x1 = max(x1, r[i]); y0 = min(y0, r[i + 1]); y1 = max(y1, r[i + 1]); }
    // Rang par rang : on entre et on sort de la forme à chaque fois qu'on croise son bord. T : la case de chaque point de la grille, ou -1.
    const W = max(1, ceil((x1 - x0) / cote)), H = max(1, ceil((y1 - y0) / cote)), T = new Int32Array(W * H).fill(-1);
    for (let b = 0; b < H; b++) {
      const y = y0 + (b + 0.5) * cote, X = []; for (let i = 0, k = r.length - 2; i < r.length; k = i, i += 2) if (r[i + 1] > y !== r[k + 1] > y) X.push(r[i] + (y - r[i + 1]) / (r[k + 1] - r[i + 1]) * (r[k] - r[i])); X.sort((a, b) => a - b);
      for (let q = 0; q + 1 < X.length; q += 2) for (let a = max(0, ceil((X[q] - x0) / cote - 0.5)); a < W && x0 + (a + 0.5) * cote < X[q + 1]; a++) if (T[b * W + a] < 0) { T[b * W + a] = P.length / 2; P.push(x0 + (a + 0.5) * cote, y); }
    }
    if (!P.length) { P.push((x0 + x1) / 2, (y0 + y1) / 2); T[(H >> 1) * W + (W >> 1)] = 0; } surfaces.set(guide, S = { cote, P, n: P.length / 2, T, W, H, x0, y0 }); return S;
  }
  // Les cases touchées par un pas : 1 si elle est couverte en entier (ou, pour la gomme, entamée).
  function masque(s, guide) {
    let l = masques.get(s); if (!l) masques.set(s, l = new WeakMap()); let M = l.get(guide); if (M) return M;
    const { cote, P, n, T, W, H, x0, y0 } = surface(guide), R = couvre(s) / 2, d = s.t === 'gomme' ? R : max(R * 0.7, R - cote * 0.35), p = s.p || []; M = new Uint8Array(n);
    if (s.r && s.t === 'pot') { for (let i = 0; i < n; i++) if (contient(s.r, P[2 * i], P[2 * i + 1], regle(s))) M[i] = 1; } else if (s.r) M.fill(1);
    else for (let i = p.length > 2 ? 2 : 0; i < p.length; i += 2) {      // morceau par morceau, on ne regarde que les cases voisines
      const ax = p[max(0, i - 2)], ay = p[max(0, i - 2) + 1], dx = p[i] - ax, dy = p[i + 1] - ay, l = dx * dx + dy * dy, de = max(0, ceil((min(ax, p[i]) - d - x0) / cote - 0.5)), a1 = min(W - 1, (max(ax, p[i]) + d - x0) / cote - 0.5), b1 = min(H - 1, (max(ay, p[i + 1]) + d - y0) / cote - 0.5);
      for (let b = max(0, ceil((min(ay, p[i + 1]) - d - y0) / cote - 0.5)); b <= b1; b++) for (let a = de; a <= a1; a++) { const q = T[b * W + a]; if (q < 0 || M[q]) continue; const x = x0 + (a + 0.5) * cote - ax, y = y0 + (b + 0.5) * cote - ay, t = l ? clamp((x * dx + y * dy) / l, 0, 1) : 0, u = x - t * dx, v = y - t * dy; if (u * u + v * v <= d * d) M[q] = 1; }
    }
    l.set(guide, M); return M;
  }
  // Ce qui dépasse, en parts de la forme. Un petit débord, du tiers d'un coup de pinceau, ne compte pas.
  function deborde(traits, guide) {
    const { cote, n } = surface(guide), r = bordDe(guide), l = traits.filter(s => !s.r && s.p.length); if (!l.length) return 0;
    const e = max(1.2 * guide.u, 0.35 * min(...l.map(couvre))), B = l.map(s => { const R = couvre(s) / 2, p = s.p; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (let i = 0; i < p.length; i += 2) { x0 = min(x0, p[i]); x1 = max(x1, p[i]); y0 = min(y0, p[i + 1]); y1 = max(y1, p[i + 1]); } return { p, R, x0: x0 - R, y0: y0 - R, x1: x1 + R, y1: y1 + R }; });
    const c = guide.limite, X0 = max(c ? c.x0 : -Infinity, min(...B.map(b => b.x0))), X1 = min(c ? c.x1 : Infinity, max(...B.map(b => b.x1))), Y0 = max(c ? c.y0 : -Infinity, min(...B.map(b => b.y0))), Y1 = min(c ? c.y1 : Infinity, max(...B.map(b => b.y1))), pas = max(1.5 * cote, Math.sqrt((X1 - X0) * (Y1 - Y0) / 2500)); let k = 0;
    for (let y = Y0 + pas / 2; y < Y1; y += pas) for (let x = X0 + pas / 2; x < X1; x += pas) if (B.some(b => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1 && auTrait(b.p, x, y) <= b.R) && !contient([r], x, y) && auTrait(r, x, y) > e) k++;
    return k * pas * pas / (n * cote * cote);
  }
  // Où en est le coloriage de l'élément g ? part : de 0 à 1. reste : les cases encore à couvrir, [x, y…], de côté cote. n : la note, d'après ce qui dépasse.
  // Le résultat est gardé tant que les pas qui comptent sont les mêmes, et la note n'est calculée que si on la demande : chaque trait posé n'interroge ainsi que sa forme.
  const colories = new WeakMap();
  function colorie(vis, g, guide) {
    const utiles = vis.filter(s => s.g === g || s.t === 'gomme' && s.l && croise(box(s), box(guide))), vu = colories.get(guide); if (vu && memes(vu.utiles, utiles)) return vu.r;
    const { cote, P, n } = surface(guide), C = new Uint8Array(n), miens = utiles.filter(s => s.g === g);
    for (const s of utiles) { const M = masque(s, guide), v = s.t === 'gomme' ? 0 : 1; for (let i = 0; i < n; i++) if (M[i]) C[i] = v; }
    const reste = []; let k = 0; for (let i = 0; i < n; i++) if (C[i]) k++; else reste.push(P[2 * i], P[2 * i + 1]);
    const fini = k >= n * (miens.some(s => s.t === 'pot') ? 0.985 : 1);      // finie quand il ne reste rien à couvrir, et pas avant
    let note; const r = { guide, part: k / n, reste, cote, fini, get n() { return note ??= Math.round(clamp(100 - 70 * max(0, deborde(miens, guide) - 0.06) - 90 * max(0, 1 - k / n - 0.02), 10, 100)); } }; colories.set(guide, { utiles, r }); return r;
  }
  // Ce trait colorie-t-il un peu la forme ?
  const touche = (s, guide) => s.p.length > 0 && masque(s, guide).includes(1) || s.p.length > 2 && resample(s.p, 24).some((x, i, p) => !(i % 2) && auTrait(bordDe(guide), x, p[i + 1]) <= couvre(s) / 2 + 0.03 * Math.sqrt(aire(bordDe(guide)))) || (() => { for (let i = 0; i < s.p.length; i += 2) if (contient([bordDe(guide)], s.p[i], s.p[i + 1])) return true; return false; })();

  // part : ce qui est couvert, de 0 à 1. reste : ce qui ne l'est pas, en longueurs [de, à] le long du guide (à peut dépasser le bout d'un guide fermé).
  // ou : le point où reprendre, ou null. fini : achevé, et refermé si c'est une forme. n : la note sur 100, d'après l'écart moyen entre l'encre
  // et le guide, dans les deux sens (tout est couvert, rien ne dépasse), donc sans sens de tracé imposé.
  const suivis = new WeakMap();
  function couverture(morceaux, guide) {
    const vu = suivis.get(guide); if (vu && memes(vu.morceaux, morceaux)) return vu;
    const { p, u } = guide, { P, n, h, L, ferme } = repere(guide), points = morceaux.map(m => apparie(m, guide).q), encre = points.flat(), couvert = new Uint8Array(n);
    for (const m of morceaux) parcourt(m, guide, i => { couvert[i] = 1; });
    const pres = L < 24 * u ? 2.8 * u : 1.2 * u; if (encre.length) for (let i = 0; i < n; i++) if (!couvert[i] && ecart(encre, P[2 * i], P[2 * i + 1]) <= pres) couvert[i] = 1;      // un petit œil se fait d'un toucher
    // Les passages à découvert, sans compter les petits trous entre deux morceaux.
    const trous = () => {
      const l = [], de = ferme ? couvert.indexOf(1) + 1 : 0; if (ferme && !de) return [[0, n]];
      for (let k = 0, a = -1; k <= n; k++) { const libre = k < n && !couvert[(de + k) % n]; if (libre && a < 0) a = k; if (!libre && a >= 0) { l.push([(de + a) % n, k - a]); a = -1; } }
      return l;
    };
    for (const [a, l] of trous()) if (l * h < 2.5 * u && (ferme || (a && a + l < n))) for (let k = 0; k < l; k++) couvert[(a + k) % n] = 1;
    const vides = trous(), reste = vides.map(([a, l]) => l === n ? [0, L] : ferme ? [(a - 0.5) * h, (a + l - 0.5) * h] : [max(0, (a - 0.5) * h), min(L, (a + l - 0.5) * h)]);
    const part = couvert.reduce((a, b) => a + b, 0) / n, long = max(0, ...reste.map(([a, b]) => b - a));
    let ou = null;
    if (reste.length) {      // là où le doigt s'est arrêté, sinon au début du plus long passage
      const [fx, fy] = encre.slice(-2), bouts = encre.length ? vides.flatMap(([a, l]) => [a, (a + l - 1) % n]) : [], d = i => hypot(P[2 * i] - fx, P[2 * i + 1] - fy);
      const proche = bouts.sort((a, b) => d(a) - d(b))[0], i = proche !== undefined && d(proche) < 9 * u ? proche : vides.reduce((a, b) => b[1] > a[1] ? b : a)[0]; ou = [P[2 * i], P[2 * i + 1]];
    }
    const g = resample(p, 64), aise = guide.large ? guide.large / tolerance({ p, u }) : 1; let manque = 0, hors = 0;
    for (let i = 0; i < g.length; i += 2) manque += min(...points.map(q => auTrait(q, g[i], g[i + 1])));
    for (let i = 0; i < encre.length; i += 2) hors += auTrait(p, encre[i], encre[i + 1]);
    let note = encre.length ? 100 - 14 * max(0, max(hors / encre.length, manque / g.length) * 2 / u / aise - 0.1) : 0;
    const ratio = morceaux.reduce((a, m) => a + pathLength(m), 0) / L; if (L > 20 * u && ratio > 1.6) note *= 1.6 / ratio;      // gribouillage
    const r = { guide, morceaux, part, reste, ou, fini: part >= FAIT && (!ferme || long <= max(5 * u, 0.06 * L)), n: Math.round(clamp(note, 0, 100)) };
    suivis.set(guide, r); return r;
  }
  // Ces points suivent-ils le guide, au moins pour moitié ? Sinon c'est un dessin à part, à garder tel quel.
  function suit(points, guide) {
    const q = resample(points, 64), ligne = resample(guide.p, 256), tol = tolerance(guide); let k = 0;
    for (let i = 0; i < q.length; i += 2) if (ecart(ligne, q[i], q[i + 1]) <= tol) k++;
    return k >= q.length / 4;
  }

  // Les points utiles d'une ligne, à tol près (Douglas-Peucker).
  function allege(p, tol) {
    const garde = new Uint8Array(p.length / 2), pile = [[0, garde.length - 1]]; garde[0] = garde[garde.length - 1] = 1;
    while (pile.length) {
      const [a, b] = pile.pop(), ax = p[2 * a], ay = p[2 * a + 1], dx = p[2 * b] - ax, dy = p[2 * b + 1] - ay, l = dx * dx + dy * dy; let pire = tol, c = -1;
      for (let i = a + 1; i < b; i++) { const x = p[2 * i] - ax, y = p[2 * i + 1] - ay, t = l ? clamp((x * dx + y * dy) / l, 0, 1) : 0, d = hypot(x - t * dx, y - t * dy); if (d > pire) { pire = d; c = i; } }
      if (c > 0) { garde[c] = 1; pile.push([a, c], [c, b]); }
    }
    return p.filter((_, i) => garde[i >> 1]);
  }

  // L'aide au tracé : rend (x, y) => [x, y], le point un peu attiré vers le guide. Seulement en travers, jamais le long ; de moitié tout près, de rien
  // au-delà de la tolérance. Près d'un coin ou entre deux bords, les attractions des points voisins se mêlent : rien ne saute.
  function aimant(guide) {
    const { P, N, n, tol } = repere(guide), { u } = guide, D = new Float64Array(n);
    return (x, y) => {
      let d = Infinity; for (let i = 0; i < n; i++) d = min(d, D[i] = hypot(P[2 * i] - x, P[2 * i + 1] - y)); if (d >= tol) return [x, y];
      const t = 0.5 * u + 0.25 * d; let X = 0, Y = 0, Z = 0;
      for (let i = 0; i < n; i++) { const z = Math.exp((d - D[i]) / t); if (z < 1e-3) continue; const e = (P[2 * i] - x) * N[2 * i] + (P[2 * i + 1] - y) * N[2 * i + 1]; X += z * e * N[2 * i]; Y += z * e * N[2 * i + 1]; Z += z; }
      const k = 0.5 * (1 - pente(0.1, 1, d / tol)) / Z; return [x + X * k, y + Y * k];
    };
  }

  // Ajoute un point s'il s'éloigne assez du précédent.
  function extendStroke(s, x, y) {
    const n = s.p.length;
    if (Math.hypot(x - s.p[n - 2], y - s.p[n - 1]) < 1.5) return false;
    s.p.push(Math.round(x * 10) / 10, Math.round(y * 10) / 10);
    return true;
  }

  // Le geste devient s.p (et s.f) : les tremblements de la main sont lissés, pas les formes voulues.
  // force : 0 (le trait suit le doigt tel quel) à 1. k : pixels CSS par unité de page.
  // Les positions brutes sont d'abord réparties tous les PAS pixels dans Q. Chaque point est ensuite la moyenne de ses voisins, avec des
  // poids (deux gaussiennes qui se compensent) qui effacent les ondulations plus courtes que la fenêtre sans rétrécir les courbes. La fenêtre
  // se resserre où le trait tourne vraiment : petite boucle, écriture. Le trait passe toujours par les vrais
  // coins, écrits deux fois dans s.p : rien n'est adouci à travers eux. Près du doigt, le trait reste provisoire ; les sur premiers points de s, non.
  const PAS = 1.5, LARGE = 3.6, BRAS = 14;
  function Saisie(s, k, force = 0.6) {
    const b = rendu(s), h = PAS / k, large = s.t === 'gomme' ? 0 : 32 * force / PAS, net = large > 0;      // large : écart-type de la fenêtre, en pas
    const marge = ceil(LARGE * large) + 2 * BRAS + 2, debut = s.p || []; let Q = [], coins = [0], fixe = 0, pris = 0, tip, v = 0, f = b.f === 'vitesse' ? 0.8 : 1, vus = 0;
    s.p = []; if (b.f) s.f = []; else delete s.f;
    const rond2 = x => Math.round(x * 100) / 100;
    function ecris({ x, y, f }) { s.p.push(rond2(x), rond2(y)); if (b.f) s.f.push(rond2(f)); }

    function largeur(pt) {
      const dt = tip && Number.isFinite(pt.t - tip.t) ? clamp(pt.t - tip.t, 4, 60) : 8, stylet = pt.type === 'pen' && pt.pressure > 0;
      if (tip) v += (hypot(pt.x - tip.x, pt.y - tip.y) * k / dt * 1000 - v) * (1 - Math.exp(-dt / 30));
      const but = stylet ? (b.f === 'vitesse' ? 0.2 + 1.05 * pt.pressure ** 0.8 : 0.55 + 0.6 * pt.pressure) : b.f === 'vitesse' ? 1.15 - 0.75 * min(1, v / 1500) : 1;
      f += (but - f) * (stylet && Q.length < 2 ? 1 : 1 - Math.exp(-dt / (stylet ? 25 : 60)));
    }
    function prend(pt) {
      if (b.f) largeur(pt);
      if (!Q.length) Q.push({ x: pt.x, y: pt.y, f });
      for (let a = Q.at(-1), d; (d = hypot(pt.x - a.x, pt.y - a.y)) >= h;) { const r = h / d; Q.push(a = { x: a.x + (pt.x - a.x) * r, y: a.y + (pt.y - a.y) * r, f: a.f + (f - a.f) * r }); }
      tip = { x: pt.x, y: pt.y, t: pt.t, f };
    }

    // Un vrai coin : le trait, à peine lissé, tourne de plus de 50° d'un coup, entre deux bras presque droits. Un petit rond tourne partout.
    const moyenne = i => { let x = 0, y = 0; for (let j = -2; j <= 2; j++) { x += Q[i + j].x; y += Q[i + j].y; } return [x / 5, y / 5]; };
    const cap = (i, j) => { const a = moyenne(i), c = moyenne(j); return Math.atan2(c[1] - a[1], c[0] - a[0]); };
    const tour = (a, b) => { const d = b - a; return d - Math.round(d / TAU) * TAU; };
    function cherche() {
      for (let i = max(vus, coins.at(-1) + BRAS + 3); i + BRAS + 2 < Q.length; i++) {
        vus = i; const sec = Math.abs(tour(cap(i - 4, i - 1), cap(i + 1, i + 4))); if (sec < 0.6) continue;
        const vire = i => Math.abs(tour(cap(i - 6, i - 1), cap(i + 1, i + 6)));
        if (vire(i) < 0.9 || vire(i) < vire(i - 1) || vire(i) < vire(i + 1)) continue;
        const avant = cap(i - BRAS, i - 8), pres = cap(i - 8, i - 3), apres = cap(i + 3, i + 8), loin = cap(i + 8, i + BRAS), total = Math.abs(tour(pres, apres));
        if (total < 0.87 || sec < total * 0.7 || Math.abs(tour(avant, pres)) + Math.abs(tour(apres, loin)) > total * 0.45) continue;
        // La pointe : la position la plus écartée de la corde.
        const A = Q[i - 6], B = Q[i + 6]; let best = i, e = -1;
        for (let j = i - 5; j < i + 6; j++) { const d = Math.abs((Q[j].x - A.x) * (B.y - A.y) - (Q[j].y - A.y) * (B.x - A.x)); if (d > e) { e = d; best = j; } }
        coins.push(best); vus = best + BRAS;
      }
    }

    // La direction du trait à chaque position de Q, sans sauter d'un tour à l'autre, et sa pente autour de i : combien il tourne vraiment.
    // C'est une droite ajustée sur m pas de chaque côté : un tremblement s'y annule, pas une boucle. Rend [courbure par pas, direction en i].
    const H = [];
    function dirige() { for (let i = H.length; i + 4 < Q.length; i++) { const d = i < 4 ? 0 : cap(i - 2, i + 2); H[i] = i < 5 ? d : H[i - 1] + tour(H[i - 1], d); } }
    function tendance(i, m, a, c) {
      const lo = max(4, a + 3, i - m), hi = min(H.length - 1, c - 3, i + m), n = hi - lo + 1; if (n < 4) return null;
      const mi = (lo + hi) / 2; let moy = 0, k = 0, z = 0; for (let j = lo; j <= hi; j++) moy += H[j] / n;
      for (let j = lo; j <= hi; j++) { k += (j - mi) * (H[j] - moy); z += (j - mi) ** 2; }
      return [k / z, moy + k / z * (i - mi)];
    }
    // Le point i, lissé, dans le morceau [a, c] entre deux coins ou bouts. Au-delà d'un coin, le trait est prolongé par symétrie autour de lui :
    // il y passe donc exactement. Au-delà d'un bout qui tourne, il est prolongé en miroir, dans sa direction : une petite boucle reste ronde.
    function lisse(i, a, c, N, caps) {
      const P = Q[i], coin = e => e > 0 && e < N; if (!net || !i || c - a < 4 || ((i === a || i === c) && coin(i))) return P;
      const at = j => {
        if (j >= a && j <= c) return Q[j];
        const e = j < a ? a : c, E = Q[e], m = Q[clamp(2 * e - j, a, c)], x = m.x - E.x, y = m.y - E.y, T = caps[e] ??= coin(e) ? [] : direction(e, a, c);
        const q = { x: E.x - x, y: E.y - y, f: E.f }; if (!T.length) return q;
        const l = 2 * (x * T[0] + y * T[1]); q.x += (2 * x - l * T[0]) * T[2]; q.y += (2 * y - l * T[1]) * T[2]; return q;
      };
      // De près, un tremblement ressemble à un virage : on n'y croit que s'il est franc.
      const virage = max(1e-6, ...[[ceil(large), 0], [14, 0.06], [7, 0.13]].map(([m, seuil]) => { const k = Math.abs(tendance(i, m, a, c)?.[0] || 0); return k * (seuil ? pente(seuil, 1.6 * seuil, k) : 1); }));
      const e = min(large, (c - a) / 3, 0.5 / virage), n = ceil(LARGE * e); if (e < 0.5) return P;
      let x = 0, y = 0, z = 0, t = 0;
      for (let j = -n; j <= n; j++) { const q = at(i + j), u = j * j / (2 * e * e), g = 2 * Math.exp(-u) - Math.exp(-u / 2) / Math.SQRT2; x += g * q.x; y += g * q.y; z += g * q.f; t += g; }
      return { x: x / t, y: y / t, f: clamp(z / t, 0.1, 1.3) };
    }
    function direction(e, a, c) {
      const k = tendance(e, 12, a, c)?.[0] || 0, d = tendance(e, clamp(Math.round(0.8 / Math.abs(k || 1e-6)), 6, ceil(large) + 3), a, c);
      return d ? [Math.cos(d[1]), Math.sin(d[1]), pente(0.02, 0.07, Math.abs(k))] : [];
    }

    // Réécrit la fin de s.p : ce qui est assez loin du doigt est fixé, le reste est provisoire.
    function refais() {
      if (!Q.length) return;
      if (net) { cherche(); dirige(); }
      s.p.length = 2 * fixe; if (b.f) s.f.length = fixe;
      const fin = Q.length, traine = hypot(tip.x - Q[fin - 1].x, tip.y - Q[fin - 1].y) > 0.05 * h;
      if (traine) Q.push(tip);
      const N = Q.length - 1, C = [...coins.slice(1), N], caps = {}; let a = coins.findLast(c => c <= pris) ?? 0;
      for (let i = pris, j = C.findIndex(c => c >= i); i <= N;) {
        while (C[j] < i) a = C[j++];
        const c = C[j], coin = i === c && c < N; ecris(lisse(i, a, c, N, caps)); if (coin) { ecris(Q[i]); a = c; j++; }
        const suivant = i >= N ? N + 1 : min(i + 2, C[j]);
        if (suivant < N - marge) { pris = suivant; fixe = s.p.length / 2; }
        i = suivant;
      }
      if (traine) Q.pop();
    }
    for (let i = 0; i < debut.length; i += 2) prend({ x: debut[i], y: debut[i + 1] });
    refais();
    return { prend, refais, get sur() { return max(1, fixe); } };
  }

  // Le trait en courbe : lissée, puis réduite aux échantillons { x, y, f, l (longueur) } utiles à l'œil.
  // Ce qui est stable ne bouge plus quand le trait s'allonge : grow() l'ajoute à out, tail() donne le bout provisoire.
  // La largeur f, arrondie dans les données, est adoucie au fil du trait. tol : écart permis en pixels, k : pixels par unité, pas : distance maximale entre échantillons.
  class Courbe {
    constructor(s, k, tol, pas) { this.s = s; this.doux = s.w * 0.35; this.tol = tol / k; this.pas = pas; this.out = []; this.n = 0; this.avance = s.t === 'gomme' ? 1 : 3; }
    brut(i) { const { p, f } = this.s; return { x: p[2 * i], y: p[2 * i + 1], f: f?.[i] ?? 1 }; }
    // Le point i parmi n, adouci par ses voisins quand ils sont serrés par rapport à la largeur : un trait épais trahit le moindre tremblement.
    at(i, n) {
      const P = this.brut(i), m = min(2, i, n - 1 - i), w = this.s.w; if (m < 1 || this.avance === 1) return P;
      const A = this.brut(i - 1), B = this.brut(i + 1); if ((A.x === P.x && A.y === P.y) || (B.x === P.x && B.y === P.y)) return P;      // un coin
      const part = 1 - pente(0.25 * w + 6, 0.8 * w + 14, max(hypot(A.x - P.x, A.y - P.y), hypot(B.x - P.x, B.y - P.y)));
      if (!part) return P;
      const C = m > 1 ? this.brut(i - 2) : P, D = m > 1 ? this.brut(i + 2) : P, doux = v => m > 1 ? (C[v] + D[v] + 4 * (A[v] + B[v]) + 6 * P[v]) / 16 : (A[v] + B[v] + 2 * P[v]) / 4;
      return { x: P.x + (doux('x') - P.x) * part, y: P.y + (doux('y') - P.y) * part, f: P.f };
    }
    // Garde le point en attente seulement si l'on ne peut pas s'en passer (cône de directions permises depuis le dernier gardé).
    push(e, out, x, y, f) {
      const l = e.l + hypot(x - e.x, y - e.y); if (l === e.l) return;
      if (this.s.f) f = e.f += (f - e.f) * (1 - Math.exp((e.l - l) / this.doux));
      const look = () => { e.d = hypot(x - e.k.x, y - e.k.y); e.a = Math.atan2(y - e.k.y, x - e.k.x) - e.c; e.a -= Math.round(e.a / TAU) * TAU; };
      const reset = k => { e.k = k; e.far = 0; e.lo = -9; e.hi = 9; e.c = 0; };
      if (!e.k) reset(e.q); else {
        look();
        if (e.d > this.pas || e.d < e.far - this.tol || (e.d > this.tol && (e.a < e.lo || e.a > e.hi))) { out.push(e.q); reset(e.q); }
      }
      look();
      if (e.d > this.tol) {
        if (e.lo === -9) { e.c += e.a; e.a = 0; }
        const w = Math.asin(min(1, this.tol / e.d)); e.lo = max(e.lo, e.a - w); e.hi = min(e.hi, e.a + w);
      }
      e.far = max(e.far, e.d); e.x = x; e.y = y; e.l = l; e.q = { x, y, f, l };
    }
    // Ajoute la courbe de b à c (a et d : leurs voisins), en Catmull-Rom centripète : elle passe par les points, sans boucle parasite.
    arc(e, out, a, b, c, d) {
      const u = Math.sqrt(hypot(b.x - a.x, b.y - a.y)), v = Math.sqrt(hypot(c.x - b.x, c.y - b.y)), w = Math.sqrt(hypot(d.x - c.x, d.y - c.y));
      const bras = (p, q, o, k) => k ? (k * k * o - v * v * p + (2 * k * k + 3 * k * v + v * v) * q) / (3 * k * (k + v)) : q;
      const x1 = bras(a.x, b.x, c.x, u), y1 = bras(a.y, b.y, c.y, u), x2 = bras(d.x, c.x, b.x, w), y2 = bras(d.y, c.y, b.y, w);
      const plat = max(hypot(b.x - 2 * x1 + x2, b.y - 2 * y1 + y2), hypot(x1 - 2 * x2 + c.x, y1 - 2 * y2 + c.y));
      const n = ceil(max(Math.sqrt(0.75 * plat / this.tol), v * v / this.pas)) || 1;
      for (let i = 1; i <= n; i++) {
        const t = i / n, s = 1 - t, A = s * s * s, B = 3 * s * s * t, C = 3 * s * t * t, D = t * t * t;
        this.push(e, out, A * b.x + B * x1 + C * x2 + D * c.x, A * b.y + B * y1 + C * y2 + D * c.y, b.f + (c.f - b.f) * t);
      }
    }
    bout(e, out, i, n) { this.arc(e, out, this.at(max(0, i - 2), n), this.at(i - 1, n), this.at(i, n), this.at(min(i + 1, n - 1), n)); }
    // Le morceau qui mène au point i n'est stable qu'une fois connus les quelques points suivants dont il dépend.
    grow(n) {
      if (!this.n && n) { const a = this.brut(0); this.out.push({ ...a, l: 0 }); this.e = { ...a, l: 0, q: this.out[0] }; this.n = 1; }
      for (; this.n + this.avance < n; this.n++) this.bout(this.e, this.out, this.n, n);
    }
    tail(n) {
      const out = [], e = { ...this.e };
      for (let i = this.n; i < n; i++) this.bout(e, out, i, n);
      if (e.l) out.push(e.q);
      return out;
    }
    all(n) { this.grow(n); return n ? this.out.concat(this.tail(n)) : []; }
  }

  // ——— Dessin direct : chaque fonction trace les échantillons S[i..j] d'un trait de longueur total. ———
  const rond = (ctx, x, y, r) => { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU); };

  function plein(ctx, s, S, i, j) {
    ctx.beginPath();
    if (S.length === 1) { ctx.arc(S[0].x, S[0].y, s.w / 2, 0, TAU); ctx.fill(); return; }
    ctx.lineWidth = s.w; ctx.lineCap = ctx.lineJoin = 'round';
    ctx.moveTo(S[i].x, S[i].y);
    for (let a = i + 1; a <= j; a++) ctx.lineTo(S[a].x, S[a].y);
    ctx.stroke();
  }

  // Largeur variable, bouts effilés : un seul contour rempli, pour que rien ne fonce aux jonctions.
  const effile = s => s.w * 1.5;
  function ruban(ctx, s, S, i, j, total) {
    ctx.beginPath();
    if (S.length === 1) { ctx.arc(S[0].x, S[0].y, s.w / 2 * S[0].f * 0.8, 0, TAU); ctx.fill(); return; }
    const T = min(effile(s), total * 0.45), mini = 0.08 + 0.7 * (1 - pente(0, effile(s) / 0.45, total));   // très court, le trait reste une touche ronde
    const bout = l => mini + (1 - mini) * Math.sin(min(1, max(0, l) / T) * Math.PI / 2);
    const r = a => s.w / 2 * S[a].f * bout(S[a].l) * bout(total - S[a].l);
    let L = [], R = [], p;
    const bord = (q, a, x, y, k) => { const h = k / (hypot(x, y) || 1); q.push(S[a].x + x * h, S[a].y + y * h); };
    const pose = (a, k) => {
      bord(L, a, p.lx, p.ly, k); bord(R, a, p.rx, p.ry, k);
      ctx.moveTo(L[0], L[1]);
      for (let a = 2; a < L.length; a += 2) ctx.lineTo(L[a], L[a + 1]);
      for (let a = R.length - 2; a >= 0; a -= 2) ctx.lineTo(R[a], R[a + 1]);
      ctx.closePath(); L = []; R = []; rond(ctx, S[a].x, S[a].y, k);
    };
    let k = r(i); rond(ctx, S[i].x, S[i].y, k);
    for (let a = i; a < j; a++) {
      const A = S[a], B = S[a + 1], d = B.l - A.l, x = (B.x - A.x) / d, y = (B.y - A.y) / d, k2 = r(a + 1);
      // Bords tangents aux deux ronds de rayons k et k2.
      const c = clamp((k - k2) / d, -0.95, 0.95), h = Math.sqrt(1 - c * c), q = { x, y, lx: x * c + y * h, ly: y * c - x * h, rx: x * c - y * h, ry: y * c + x * h };
      // Virage trop serré pour la largeur : on ferme ce morceau par un rond et on repart.
      if (p && (x * p.x + y * p.y < 0.9 || hypot(x - p.x, y - p.y) * k > 0.8 * d)) { pose(a, k); p = null; }
      if (p) { bord(L, a, p.lx + q.lx, p.ly + q.ly, k); bord(R, a, p.rx + q.rx, p.ry + q.ry, k); } else { bord(L, a, q.lx, q.ly, k); bord(R, a, q.rx, q.ry, k); }
      p = q; k = k2;
    }
    if (p) pose(j, k);
    ctx.fill();
  }

  // Calligraphie : un bec en ellipse inclinée à 40°, balayé le long du trait.
  const becs = {}, bec = N => becs[N] ||= Array.from({ length: N }, (_, i) => {
    const a = i / N * TAU, x = Math.cos(a), y = Math.sin(a) * 0.16, c = Math.cos(-0.7), n = Math.sin(-0.7);
    return [x * c - y * n, x * n + y * c];
  });
  function plume(ctx, s, S, i, j, total, k) {
    const W = s.w / 2, N = W * k < 14 ? 12 : W * k < 50 ? 20 : 40, B0 = bec(N); ctx.beginPath();
    for (let a = i; a < max(j, i + 1); a++) {
      const A = S[a], B = S[min(a + 1, j)], dx = B.x - A.x, dy = B.y - A.y;
      let hi = 0, lo = 0, H = -Infinity, M = Infinity;
      B0.forEach(([x, y], q) => { const v = dx * y - dy * x; if (v > H) { H = v; hi = q; } if (v < M) { M = v; lo = q; } });
      if (hi === lo) hi = lo + N / 2;
      let first = true;
      const pt = (P, q) => { const x = P.x + B0[q % N][0] * W * P.f, y = P.y + B0[q % N][1] * W * P.f; if (first) ctx.moveTo(x, y); else ctx.lineTo(x, y); first = false; };
      for (let q = lo; ; q = (q + 1) % N) { pt(B, q); if (q === hi) break; }
      for (let q = hi; ; q = (q + 1) % N) { pt(A, q); if (q === lo) break; }
      ctx.closePath();
    }
    ctx.fill();
  }

  // Des ronds tous les 1,7 diamètres, comptés depuis le début du trait.
  function points(ctx, s, S, i, j) {
    const pas = s.w * 1.7; let q = S[i].l ? floor(S[i].l / pas) + 1 : 0;
    ctx.beginPath();
    for (let a = i; a <= j; a++) for (; q * pas <= S[a].l; q++) {
      const B = S[a], A = S[a - 1] || B, t = B.l > A.l ? (q * pas - A.l) / (B.l - A.l) : 0;
      rond(ctx, A.x + (B.x - A.x) * t, A.y + (B.y - A.y) * t, s.w / 2);
    }
    ctx.fill();
  }

  // Un tour de teintes toutes les 700 unités, en partant de la couleur choisie.
  const ton = l => floor(l / 700 * 120) * 3, teinte0 = c => {
    const [R, V, B] = rgb(c), M = max(R, V, B), d = M - min(R, V, B);
    return !d ? 0 : 60 * (M === R ? (V - B) / d : M === V ? 2 + (B - R) / d : 4 + (R - V) / d);
  };
  const tour = (h0, h) => Math.round(h0 + h + 360) % 360;
  // La même couleur, en hexadécimal, à la longueur l d'un trait parti de c.
  function arcenciel(c, l) {
    const h = tour(teinte0(c), ton(l)), a = 0.92 * 0.44;
    return '#' + [0, 8, 4].map(n => { const k = (n + h / 30) % 12; return Math.round(255 * (0.56 - a * max(-1, min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }).join('');
  }
  function arc(ctx, s, S, i, j) {
    const h0 = teinte0(s.c), col = h => `hsl(${tour(h0, h)} 92% 56%)`;
    if (S.length === 1) { ctx.fillStyle = col(0); ctx.beginPath(); ctx.arc(S[0].x, S[0].y, s.w / 2, 0, TAU); ctx.fill(); return; }
    ctx.lineWidth = s.w; ctx.lineCap = ctx.lineJoin = 'round';
    for (let a = i; a < j;) {
      const h = ton(S[a].l); ctx.strokeStyle = col(h); ctx.beginPath(); ctx.moveTo(S[a].x, S[a].y);
      do ctx.lineTo(S[++a].x, S[a].y); while (a < j && ton(S[a].l) === h);
      ctx.stroke();
    }
  }

  const rgb = c => { const n = parseInt(c.length === 4 ? c.replace(/[^#]/g, '$&$&').slice(1) : c.slice(1, 7), 16) || 0; return [n >> 16 & 255, n >> 8 & 255, n & 255]; };

  // ——— Pinceaux à matière ou à bords doux ———
  // Un champ garde, pour chaque case, la proximité v du trait (1 au cœur, 0 au bord) : le maximum sur tous les segments.
  // La couleur se lit ensuite dans v : un trait qui se recoupe ne fonce donc jamais, et le direct égale le final.
  const BANDE = 64;
  class Champ {
    constructor() { this.buf = new Uint16Array(0); this.w = this.h = 0; }
    // c : côté d'une case en pixels ; (x, y) : coin du champ, en cases, dans le canvas.
    reset(c, x, y, w, h) {
      if (this.w) for (let b = 0; b < this.lo.length; b++) if (this.hi[b] > this.lo[b])
        for (let r = b * BANDE; r < min(this.h, (b + 1) * BANDE); r++) this.buf.fill(0, r * this.w + this.lo[b], r * this.w + this.hi[b]);
      if (this.buf.length < w * h) this.buf = new Uint16Array(w * h);
      Object.assign(this, { c, x, y, w, h }); const n = ceil(h / BANDE); this.lo = new Int32Array(n).fill(w); this.hi = new Int32Array(n);
    }
    rect(ax, ay, bx, by, r) { return [max(0, floor(min(ax, bx) - r)), max(0, floor(min(ay, by) - r)), min(this.w, ceil(max(ax, bx) + r)), min(this.h, ceil(max(ay, by) + r))]; }
    segment(ax, ay, ar, bx, by, br) {
      const [x0, y0, x1, y1] = this.rect(ax, ay, bx, by, max(ar, br)); if (x0 >= x1 || y0 >= y1) return;
      for (let b = floor(y0 / BANDE); b * BANDE < y1; b++) { this.lo[b] = min(this.lo[b], x0); this.hi[b] = max(this.hi[b], x1); }
      const { buf, w } = this, dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, il = l2 ? 1 / l2 : 0, dr = br - ar, L = Math.sqrt(l2), iL = L ? 1 / L : 0, large = max(ar, br) * L / Math.abs(dy), pt = dx * il, pn = dy * iL;
      for (let y = y0; y < y1; y++) {
        const Y = y + 0.5 - ay; let u = x0, z = x1;
        if (dy) { const q = ax - 0.5 + Y * dx / dy; u = max(u, floor(q - large)); z = min(z, ceil(q + large) + 1); }      // la bande oblique, sans ses coins vides
        // t : place du point projeté sur le segment ; n : distance à la droite (sans racine carrée entre les deux bouts).
        let X = u + 0.5 - ax, t = (X * dx + Y * dy) * il, n = (X * dy - Y * dx) * iL;
        for (let i = y * w + u, fin = y * w + z; i < fin; i++, X++, t += pt, n += pn) {
          let d, r;
          if (t <= 0) { d = Math.sqrt(X * X + Y * Y); r = ar; }
          else if (t >= 1) { const a = X - dx, b = Y - dy; d = Math.sqrt(a * a + b * b); r = br; }
          else { d = n < 0 ? -n : n; r = ar + dr * t; }
          if (d < r) { const v = (1 - d / r) * 65535 | 0; if (v > buf[i]) buf[i] = v; }
        }
      }
    }
    // Trace S[i..j] : m place la page dans le canvas, R est le rayon en unités de page.
    trace(S, i, j, m, R) {
      const k = m.k / this.c, ox = m.x / this.c - this.x, oy = m.y / this.c - this.y;
      for (let a = i; a < max(j, i + 1); a++) {
        const A = S[a], B = S[min(a + 1, j)]; this.segment(A.x * k + ox, A.y * k + oy, R * A.f * k, B.x * k + ox, B.y * k + oy, R * B.f * k);
      }
    }
    // Met en couleur les cases [x0, x1[ × [y0, y1[ et les pose dans ctx en (px, py). T : table de couleurs, G : grain.
    couleur(ctx, px, py, x0, y0, x1, y1, { T, G }, m) {
      const w = x1 - x0, h = y1 - y0, n = w * h; if (w <= 0 || h <= 0) return;
      if (pixels.length < n) pixels = new Uint32Array(n * 1.5 | 0);
      const { buf } = this, e = this.c / m.k; let o = 0;
      for (let y = y0; y < y1; y++) {
        let i = y * this.w + x0;
        if (!G) { for (const z = i + w; i < z; i++) pixels[o++] = T[buf[i] >> 7]; continue; }
        const { d, N, u } = G, M = N - 1, gy = (((y + 0.5 + this.y) * this.c - m.y) / m.k) / u, Y = floor(gy), fy = gy - Y, A = (Y & M) * N, B = (Y + 1 & M) * N, dx = e / u;
        for (let x = 0, gx = (((x0 + 0.5 + this.x) * this.c - m.x) / m.k) / u; x < w; x++, i++, gx += dx) {
          const v = buf[i]; if (!v) { pixels[o++] = 0; continue; }
          const X = Math.floor(gx), fx = gx - X, a = X & M, b = X + 1 & M, g = (d[A + a] * (1 - fx) + d[A + b] * fx) * (1 - fy) + (d[B + a] * (1 - fx) + d[B + b] * fx) * fy;
          pixels[o++] = T[(v >> 7) * NIV + (g * (NIV - 1) + 0.5 | 0)];
        }
      }
      ctx.putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer, 0, n * 4), w, h), px, py);
    }
  }
  const NIV = 64;      // niveaux de grain dans les tables de couleurs
  let pixels = new Uint32Array(0), fond;      // partagés : couleurs à poser, champ du dessin final
  // De petits canvas réutilisés, rangés par taille : relire un canvas qu'on vient de modifier le recopie en entier, autant qu'il soit petit.
  let tampons = {};
  function tampon(w, h) {
    const [W, H] = [w, h].map(v => v > 1024 ? ceil(v / 512) * 512 : max(128, 2 ** ceil(Math.log2(v)))), id = W + 'x' + H;
    if (!tampons[id]) { if (Object.keys(tampons).length > 15) tampons = {}; const c = tampons[id] = document.createElement('canvas'); c.width = W; c.height = H; }
    return tampons[id];
  }

  // Un bruit lisse et toujours pareil, attaché à la page. Chaque grain est une carte répétée de N × N cases de u unités,
  // somme de couches [cases de bruit L, direction p, q, poids] ; de biais, leur grille ne se voit pas.
  const grains = {};
  function grain(id, N, u, couches) {
    if (grains[id]) return grains[id];
    const R = new Float32Array(65536), d = new Float32Array(N * N); for (let i = 0, r = 7; i < 65536; i++) { r = r * 16807 % 2147483647; R[i] = r / 2147483647; }
    couches.forEach(([L, p, q, poids], n) => {
      for (let y = 0, o = 0; y < N; y++) for (let x = 0; x < N; x++, o++) {
        const a = (p * x - q * y) * L / N, b = (q * x + p * y) * L / N, X = floor(a), Y = floor(b), s = a - X, t = b - Y, M = L - 1, c = n * 9999;
        const at = (i, j) => R[c + (Y + j & M) * L + (X + i & M) & 65535];
        d[o] += poids * ((at(0, 0) * (1 - s) + at(1, 0) * s) * (1 - t) + (at(0, 1) * (1 - s) + at(1, 1) * s) * t);
      }
    });
    return grains[id] = { d, N, u };
  }

  // Chaque matière donne son grain et l'opacité d'une case selon p (proximité du cœur) et g (grain), tous deux de 0 à 1.
  // R : rayon en unités ; e : une case en unités.
  function mine(R, e) {
    const flou = e / R, mord = min(0.25, 0.9 / R + 0.05);
    return { G: grain('mine', 512, 0.5, [[128, 2, 1, 0.6], [64, 1, 2, 0.4]]), a: (p, g) => clamp((p - mord * g) / flou, 0, 1) * (0.7 + 0.4 * (g - 0.1)) };
  }
  function craie(R, e) {
    const flou = max(e / R, 0.1), mord = min(0.5, 4.5 / R + 0.15);
    return { G: grain('craie', 512, 1, [[64, 2, 1, 0.34], [128, 2, 1, 0.44], [16, 2, 1, 0.22]]), a: (p, g) => clamp((p - mord * 1.6 * g * g) / flou, 0, 1) * (0.6 + 0.34 * pente(0.2, 0.78, g)) };
  }
  function eau() {
    return { G: grain('eau', 256, 4, [[16, 1, 1, 0.65], [32, 2, 1, 0.35]]), a: (p, g) => { const q = p - 0.16 * g; return pente(0, 0.13, q) * (0.34 + 0.15 * (1 - pente(0.08, 0.38, q)) + 0.2 * (g - 0.5)); } };
  }
  function nuage() { return { a: p => 0.8 * p * p * (3 - 2 * p) }; }
  function tube(R, e) {      // cœur blanc, tube coloré, halo
    const f = 1.9 * e / R;
    return {
      a: p => { const q = (1 - p) * 3.2, t = 1 - pente(1 - f, 1 + f, q); return t + (1 - t) * 0.5 * (1 - clamp((q - 0.9) / 2.3, 0, 1)) ** 2; },
      blanc: p => 0.86 * (1 - pente(0.15, 0.8, (1 - p) * 3.2)),
    };
  }

  // Table des couleurs d'un trait : une ligne par niveau de p, une colonne par niveau de grain. Les dernières servent encore.
  const tables = new Map();
  function matiere(s, k) {
    const b = rendu(s), R = s.w / 2 * (b.r || 1), e = maille(s, k) / k, id = [s.t, s.c, s.w, e].join(); let t = tables.get(id);
    if (!t) {
      const { G, a, blanc } = b.champ(R, e), n = G ? NIV : 1, c = rgb(s.c), T = new Uint32Array(512 * n);
      for (let i = 0, o = 0; i < 512; i++) {
        const p = (i + 0.5) / 512, [r, v, l] = blanc ? c.map(z => Math.round(z + (255 - z) * blanc(p))) : c, mot = (l << 16 | v << 8 | r) >>> 0;
        for (let g = 0; g < n; g++, o++) T[o] = i ? (mot | clamp(a(p, g / (n - 1 || 1)) * 255 + 0.5, 0, 255) << 24) >>> 0 : 0;
      }
      t = { T, G }; if (tables.size > 40) tables.clear(); tables.set(id, t);
    }
    return t;
  }

  // Taille d'une case : les traits larges, flous ou grossis se contentent d'un champ plus grossier.
  const maille = (s, k) => { const d = s.w * (rendu(s).r || 1) * k / rendu(s).n; return d <= 1 ? 1 : max(2, ceil(d / 2)); };
  const courbe = (s, k) => {
    const b = rendu(s), R = s.w / 2 * (b.r || 1);
    if (b.champ) return new Courbe(s, k, 0.25 * maille(s, k), max((s.f ? 0.5 : 2.5) * R, 1 / k));
    return new Courbe(s, k, 0.08, b.draw === ruban ? max(s.w * 0.15, 1 / k) : b.pas ? s.w * b.pas : b.draw === arc ? 5 : 1e9);
  };

  function serre(ctx, r) { ctx.beginPath(); ctx.moveTo(r[0], r[1]); for (let i = 2; i < r.length; i += 2) ctx.lineTo(r[i], r[i + 1]); ctx.closePath(); ctx.clip(); }
  // Dessine un pas entier : ce qu'il remplit, puis son trait. Le repère courant peut déplacer et agrandir, pas tourner.
  function drawStroke(ctx, s) {
    if (!s.p?.length && !s.r && !s.h) return;
    const bord = s[BORD]; if (bord) ctx.save(), serre(ctx, bord);
    const T = ctx.getTransform?.(), m = T ? { k: hypot(T.a, T.b), x: T.e, y: T.f } : { k: 1, x: 0, y: 0 }; if (!m.k) return;
    const b = rendu(s), o = (s.t === 'gomme' ? 1 : s.o ?? 1) * (b.a || 1), C = s.p?.length && courbe(s, m.k), S = C && C.all(s.p.length / 2), n = S && S.length - 1;
    const tout = g => {
      g.fillStyle = g.strokeStyle = encre(s, m.k);
      if (s.r) { const a = g.globalAlpha; g.globalAlpha *= b.fond ?? 1; remplis(g, s); g.globalAlpha = a; }
      // Le pot passe sous les traits du même calque : il ne reste pas de liseré, et ils gardent leur épaisseur.
      if (s.t === 'pot' && s.w) { g.globalCompositeOperation = 'destination-over'; g.lineWidth = s.w; g.lineJoin = 'round'; g.stroke(); }
      if (s.q) { const e = s.q.c * 1.5; g.save(); if (s.q.r) serre(g, s.q.r); g.beginPath(); for (let i = 0; i < s.q.p.length; i += 2) g.rect(s.q.p[i] - e / 2, s.q.p[i + 1] - e / 2, e, e); g.fill(); g.restore(); }
      if (!S) return;
      if (b.champ) champ(g, s, S, g === ctx ? m : { k: m.k, x: g.getTransform().e, y: g.getTransform().f }); else b.draw(g, s, S, 0, n, S[n].l, m.k);
    };
    ctx.save();
    ctx.globalCompositeOperation = s.t === 'gomme' ? 'destination-out' : 'source-over'; ctx.globalAlpha *= o;
    if (o < 1 && (b.multi || s.r)) calque(ctx, s, m, tout); else tout(ctx);
    ctx.restore(); if (bord) ctx.restore();
    for (const q of s.h || []) q.z || !franc(q) ? recopie(ctx, s, q, m) : drawStroke(ctx, q);
  }
  // Une copie gommée, ou qu'on voit au travers, se prépare à part : la gomme n'enlève rien dessous, et rien n'est posé deux fois hors de la forme refaite.
  const franc = s => (s.o ?? 1) === 1 && !rendu(s).a && !rendu(s).champ;
  function recopie(ctx, s, q, m) {
    const { x, y, w, h } = zone(ctx, q, m, 1); if (w <= 0 || h <= 0) return;
    const feuille = () => { const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = w; c.height = h; g.setTransform(m.k, 0, 0, m.k, m.x - x, m.y - y); return [c, g]; };
    const [c, g] = feuille(); drawStroke(g, q.t === 'pot' ? { ...q, w: 0 } : q); for (const e of q.z || []) drawStroke(g, e);
    if (!franc(q)) {
      const [d, e] = feuille(); e.lineWidth = 2 * reach(s) + 2 / m.k; e.lineCap = e.lineJoin = 'round'; remplis(e, { ...s, g: 0 }); e.stroke();
      if (s.p.length) { e.beginPath(); for (let i = 0; i < s.p.length; i += 2) e.lineTo(s.p[i], s.p[i + 1]); e.stroke(); }
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'destination-in'; g.drawImage(d, 0, 0); d.width = 0;
    }
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(c, x, y); ctx.restore(); c.width = 0;
  }
  // Le contour d'une forme suit la main : s'il se recoupe, il reste plein. Les autres remplissages (pot de peinture) ont de vrais trous.
  const regle = s => s.g === undefined && s.t === 'pot' ? 'evenodd' : 'nonzero';
  function remplis(ctx, s) {
    ctx.beginPath();
    for (const p of s.r) { ctx.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]); ctx.closePath(); }
    ctx.fill(regle(s));
  }

  // La partie du canvas touchée par un trait, en cases de c pixels.
  function zone(ctx, s, m, c) {
    const b = box(s), W = ceil(ctx.canvas.width / c), H = ceil(ctx.canvas.height / c);
    const x = clamp(floor((b.x0 * m.k + m.x) / c) - 2, 0, W), y = clamp(floor((b.y0 * m.k + m.y) / c) - 2, 0, H);
    return { x, y, w: clamp(ceil((b.x1 * m.k + m.x) / c) + 2, 0, W) - x, h: clamp(ceil((b.y1 * m.k + m.y) / c) + 2, 0, H) - y };
  }

  function champ(ctx, s, S, m) {
    const c = maille(s, m.k), { x, y, w, h } = zone(ctx, s, m, c); if (w <= 0 || h <= 0) return;
    const F = fond ||= new Champ(); F.reset(c, x, y, w, h); F.trace(S, 0, S.length - 1, m, s.w / 2 * (rendu(s).r || 1));
    etale(ctx, F, matiere(s, m.k), m, [0, 0, w, h]);
  }
  // Pose un champ, mis en couleur, dans ctx : les cases du rectangle [x0, y0, x1, y1[.
  function etale(ctx, F, teinte, m, [x0, y0, x1, y1]) {
    const { c } = F, w = x1 - x0, h = y1 - y0;
    // Au pixel près, seules les bandes touchées sont copiées ; empilées, elles tiennent dans un petit canvas.
    let B = c > 1 ? [[x0, y0, x1, y1]] : [...F.lo].map((a, i) => [max(a, x0), max(i * BANDE, y0), min(F.hi[i], x1), min((i + 1) * BANDE, y1)]).filter(a => a[2] > a[0] && a[3] > a[1]);
    if (!B.length) return;
    const feuille = tampon(max(...B.map(a => a[2] - a[0])) + 2, B.reduce((a, r) => a + r[3] - r[1], 2));
    const g = feuille.getContext('2d'); let q = 0; if (c > 1) g.clearRect(0, 0, w + 2, h + 2);      // rien ne déborde de l'ancien contenu
    for (const r of B) { F.couleur(g, 0, q, ...r, teinte, m); q += r[3] - r[1]; }
    ctx.setTransform(1, 0, 0, 1, 0, 0); q = 0;
    for (const [a, b, d, e] of B) { const W = d - a, H = e - b; ctx.drawImage(feuille, 0, q, W, H, (a + F.x) * c, (b + F.y) * c, W * c, H * c); q += H; }
  }

  // Passe par un petit canvas, pour qu'un trait de plusieurs couleurs reste transparent d'un seul tenant.
  function calque(ctx, s, m, draw) {
    const { x, y, w, h } = zone(ctx, s, m, 1); if (w <= 0 || h <= 0) return;
    const feuille = tampon(w, h), g = feuille.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); g.setTransform(m.k, 0, 0, m.k, m.x - x, m.y - y); draw(g);
    g.setTransform(1, 0, 0, 1, 0, 0); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(feuille, 0, 0, w, h, x, y, w, h);
  }

  const horsChamp = (s, m, W, H) => { const b = box(s); return b.x1 * m.k + m.x < 0 || b.y1 * m.k + m.y < 0 || b.x0 * m.k + m.x > W || b.y0 * m.k + m.y > H; };
  // Une couche peinte pas à pas dans son propre canvas : les n premiers pas d'une liste, pour une vue. Elle ne repart de zéro que si la vue ou le passé change.
  // Un calque posé sur un autre et gommé se peint d'abord à part (isole) : sa gomme ne doit rien enlever dessous.
  class Pile {
    n = 0; ms = 0;
    // depuis : une pile plus courte de la même liste, d'où partir. Rend faux si l'heure fin est passée avant la fin.
    avance(list, n, to, fin = Infinity, depuis) {
      const key = [to.k, to.x, to.y, to.W, to.H].join(), c = this.canvas ||= document.createElement('canvas');
      if (this.key !== key || this.n > list.length || (this.n && this.pas !== list[this.n - 1]) || (this.mixte && this.liste !== list)) {
        if (c.width !== to.W || c.height !== to.H) { c.width = to.W; c.height = to.H; }
        const g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, to.W, to.H);
        const gommes = new Set(list.filter(s => s.t === 'gomme').map(s => s.k || 0)); this.mixte = !!list.length && (list[0].k || 0) !== (list.at(-1).k || 0);
        Object.assign(this, { key, n: 0, ms: 0, neuf: true, part: null, liste: list, isole: this.mixte ? gommes : null }); if (!this.mixte && depuis?.key === key) { g.drawImage(depuis.canvas, 0, 0); this.n = depuis.n; this.pas = depuis.pas; }
      }
      if (this.n >= n) return true;
      const t = performance.now(); let u = t, g = null, ou = -1;
      do {                                                 // au moins un trait par tranche, même en retard : on finit toujours
        const s = this.pas = list[this.n++], k = s.k || 0;
        if (k !== ou) { ou = k; g = this.#feuille(k, to).getContext('2d'); g.setTransform(to.k, 0, 0, to.k, to.x, to.y); }
        if (!horsChamp(s, to, to.W, to.H)) { drawStroke(g, s); u = performance.now(); }
        if (this.part && (list[this.n]?.k || 0) !== k || this.n === list.length) this.#rends();
      } while (this.n < n && u <= fin);
      this.ms += u - t; return this.n >= n;
    }
    #feuille(k, to) {
      if (!this.isole?.has(k)) return this.canvas;
      if (!this.part) { this.part = document.createElement('canvas'); this.part.width = to.W; this.part.height = to.H; } return this.part;
    }
    #rends() { if (!this.part) return; const g = this.canvas.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(this.part, 0, 0); this.part.width = 0; this.part = null; }
    vide() { for (const c of [this.canvas, this.part]) if (c) c.width = c.height = 0; this.canvas = this.part = this.liste = null; this.key = ''; this.n = this.ms = 0; }
  }

  // Repeint une couche : 'sous', 'ink' (le calque actif) ou 'lines' (voir couches).
  function paint(ctx, drawing, m, which) {
    const W = ctx.canvas.width, H = ctx.canvas.height, list = drawing.couches[which];
    ctx.save(); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H);
    if (which !== 'ink' && !drawing.ancien) { if (list.length) { const p = new Pile; p.avance(list, list.length, { ...m, W, H }); ctx.drawImage(p.canvas, 0, 0); p.vide(); } return ctx.restore(); }
    ctx.setTransform(m.k, 0, 0, m.k, m.x, m.y); let vide = true;
    for (const s of list) if (!(s.t === 'gomme' && vide) && !horsChamp(s, m, W, H)) { drawStroke(ctx, s); vide = false; }
    ctx.restore();
  }

  // La partie stable d'un trait en cours, en tuiles : on ne relit jamais le grand canvas, ce qui le recopierait à chaque image.
  const TUILE = 512;
  class Tuiles {
    constructor() { this.map = new Map(); this.libres = []; }
    reset() { this.libres.push(...this.map.values()); this.map.clear(); }
    sous({ x, y, w, h }, f) { if (w > 0 && h > 0) for (let Y = floor(y / TUILE); Y * TUILE < y + h; Y++) for (let X = floor(x / TUILE); X * TUILE < x + w; X++) f(X * TUILE, Y * TUILE, X + ',' + Y); }
    trace(cad, m, draw) {
      this.sous(cad, (X, Y, id) => {
        let c = this.map.get(id);
        if (!c) {
          this.map.set(id, c = this.libres.pop() || document.createElement('canvas'));
          if (c.width !== TUILE) c.width = c.height = TUILE; else { const g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, TUILE, TUILE); }
        }
        const g = c.getContext('2d'); g.setTransform(m.k, 0, 0, m.k, m.x - X, m.y - Y); draw(g);
      });
    }
    pose(ctx, cad) {
      this.sous(cad, (X, Y, id) => {
        const c = this.map.get(id); if (!c) return;
        const x = max(X, cad.x), y = max(Y, cad.y), w = min(X + TUILE, cad.x + cad.w) - x, h = min(Y + TUILE, cad.y + cad.h) - y;
        ctx.drawImage(c, x - X, y - Y, w, h, x, y, w, h);
      });
    }
  }
  const union = (a, b) => { if (!a || !b) return a || b; const x = min(a.x, b.x), y = min(a.y, b.y); return { x, y, w: max(a.x + a.w, b.x + b.w) - x, h: max(a.y + a.h, b.y + b.h) - y }; };

  // Le trait en cours. Les parties stables s'ajoutent une fois pour toutes ; seul le bout provisoire est refait, dans son petit rectangle.
  function createLive({ sous, ink, lines, live }) {
    let s, m, deux, b, C, saisie, raf = 0, faits, F, teinte, dernier, css, bec, copie, copier, attire, pret;
    const tuiles = new Tuiles(), g2 = cv => { const g = cv.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; return g; };
    const cadre = (T, r) => {      // rectangle en pixels entiers autour d'échantillons, dans le canvas
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const a of T) { x0 = min(x0, a.x); x1 = max(x1, a.x); y0 = min(y0, a.y); y1 = max(y1, a.y); }
      const X = clamp(floor((x0 - r) * m.k + m.x) - 2, 0, live.width), Y = clamp(floor((y0 - r) * m.k + m.y) - 2, 0, live.height);
      return { x: X, y: Y, w: clamp(ceil((x1 + r) * m.k + m.x) + 2, 0, live.width) - X, h: clamp(ceil((y1 + r) * m.k + m.y) + 2, 0, live.height) - Y };
    };

    // force : le lissage, de 0 à 1. loupe : le trait sera montré par peek(). La gomme garde alors une copie de ce qu'elle va effacer.
    // aimant : (x, y) => [x, y], le point attiré vers la ligne à suivre (voir aimant). lignes : la gomme efface aussi dans lines.
    function begin(step, vue, { loupe, force, aimant, lignes } = {}) {
      if (s) cancel(); deux = !!lignes;
      s = step; m = { ...vue }; b = rendu(s); pret = null; attire = aimant;
      css = m.k * (live.clientWidth || live.width) / live.width;      // px CSS par unité
      saisie = Saisie(s, css, force); faits = 0; C = courbe(s, m.k);
      dernier = bec = null; tuiles.reset(); copier = !!loupe && s.t === 'gomme';
      if (copier) {
        copie ||= document.createElement('canvas'); if (copie.width !== ink.width || copie.height !== ink.height) { copie.width = ink.width; copie.height = ink.height; }
        const g = g2(copie); g.clearRect(0, 0, copie.width, copie.height); g.drawImage(ink, 0, 0); if (deux) g.drawImage(lines, 0, 0);
      }
      if (s.t !== 'gomme') { net(); live.style.opacity = (s.o ?? 1) * (b.a || 1); }
      if (b.champ) {
        const c = maille(s, m.k); F ||= new Champ(); F.reset(c, 0, 0, ceil(live.width / c), ceil(live.height / c)); teinte = matiere(s, m.k);
      }
      plan();
    }
    const net = () => { g2(live).clearRect(0, 0, live.width, live.height); };
    const plan = () => { raf ||= requestAnimationFrame(image); };

    function extend(points) {
      if (!s) return;
      for (const pt of points) { const q = attire?.(pt.x, pt.y); saisie.prend(q ? { ...pt, x: q[0], y: q[1] } : pt); }
      plan();
    }

    function image() {
      raf = 0; if (!s) return; saisie.refais(); if (!s.p.length) return;
      const n = s.p.length / 2; C.grow(saisie.sur);
      if (s.t === 'gomme') return efface();
      const bout = C.tail(n);
      if (b.champ) champDirect(bout); else direct(bout);
    }

    // La gomme ne peut pas revenir en arrière : elle suit le trait filtré jusqu'au doigt, mais pas sa position brute, et repasse sur le bout provisoire.
    function efface() {
      const S = C.out.slice(faits).concat(C.tail(s.p.length / 2)); if (S.length < 2 && C.out.length > 1) return;
      for (const cv of deux ? [ink, lines] : [ink]) {
        const g = g2(cv); g.save(); g.setTransform(m.k, 0, 0, m.k, m.x, m.y); g.globalCompositeOperation = 'destination-out'; g.fillStyle = g.strokeStyle = '#000';
        plein(g, s, S, 0, S.length - 1); g.restore();
      }
      if (copier) tuiles.trace(cadre(S, s.w / 2), m, g => { g.fillStyle = g.strokeStyle = '#000'; plein(g, s, S, 0, S.length - 1); });
      faits = C.out.length - 1;
    }

    function direct(bout) {
      const S = C.out, total = (bout.at(-1) || S.at(-1)).l, r = reach1(); let fin = S.length - 1, sale = dernier;
      if (b.draw === ruban) { const T = effile(s), marge = total < T / 0.45 + 4 / m.k ? Infinity : T + 4 / m.k; while (fin > faits && S[fin].l > total - marge) fin--; }
      const trace = (g, L, i, j) => { g.fillStyle = g.strokeStyle = encre(s, m.k); b.draw(g, s, L, i, j, total, m.k); };
      // On ne fixe le stable que par morceaux assez longs : des jonctions trop serrées épaissiraient les bords.
      if (fin > faits && (fin - faits >= 24 || (S[fin].l - S[faits].l) * m.k > 256)) {
        const cad = cadre(S.slice(faits, fin + 1), r), de = faits; tuiles.trace(cad, m, g => trace(g, S, de, fin)); sale = union(sale, cad); faits = fin;
      }
      const T = S.slice(faits).concat(bout), g = g2(live);
      if (sale) { g.clearRect(sale.x, sale.y, sale.w, sale.h); tuiles.pose(g, sale); }
      bec = { T, total }; dernier = cadre(T, r); g.save(); g.setTransform(m.k, 0, 0, m.k, m.x, m.y); trace(g, T, 0, T.length - 1); g.restore();
    }
    const reach1 = () => s.w / 2 * (b.r || 1) * (b.f ? 1.25 : 1);

    const recule = () => { if (!dernier) return; const [x0, y0, x1, y1] = dernier.r, w = x1 - x0; for (let y = y0; y < y1; y++) F.buf.set(dernier.v.subarray((y - y0) * w, (y - y0 + 1) * w), y * F.w + x0); };
    // Au lever, le champ du direct est complété : pose() n'a plus qu'à le mettre en couleur.
    function acheve(bout) { recule(); const L = C.out.slice(faits).concat(bout); F.trace(L, 0, L.length - 1, m, s.w / 2 * (b.r || 1)); }
    // Pose dans ctx le trait que end() vient de rendre, comme le ferait drawStroke, sans tout recalculer.
    function pose(ctx, step) {
      ctx.setTransform(m.k, 0, 0, m.k, m.x, m.y); if (pret !== step || step.r || step.q || step.h) return drawStroke(ctx, step);
      const z = zone(ctx, step, m, F.c); if (z.w <= 0 || z.h <= 0) return;
      ctx.save(); ctx.globalAlpha *= (step.o ?? 1) * (b.a || 1); etale(ctx, F, teinte, m, [z.x, z.y, z.x + z.w, z.y + z.h]); ctx.restore();
    }

    function champDirect(bout) {
      const S = C.out, R = s.w / 2 * (b.r || 1), c = F.c, neuf = S.slice(faits), T = [S.at(-1), ...bout];
      const cases = L => { const r = cadre(L, reach1()); return [max(0, floor(r.x / c) - 1), max(0, floor(r.y / c) - 1), min(F.w, ceil((r.x + r.w) / c) + 1), min(F.h, ceil((r.y + r.h) / c) + 1)]; };
      const sale = cases(neuf.concat(bout));
      if (dernier) {
        recule(); const [x0, y0, x1, y1] = dernier.r;
        sale[0] = min(sale[0], x0); sale[1] = min(sale[1], y0); sale[2] = max(sale[2], x1); sale[3] = max(sale[3], y1);
      }
      if (neuf.length > 1 || S.length === 1) F.trace(neuf, 0, neuf.length - 1, m, R);
      faits = S.length - 1;
      const r = cases(T), w = max(0, r[2] - r[0]), h = max(0, r[3] - r[1]), v = new Uint16Array(w * h);
      for (let y = 0; y < h; y++) { const i = (r[1] + y) * F.w + r[0]; v.set(F.buf.subarray(i, i + w), y * w); }
      dernier = w && h ? { r, v } : null;
      if (bout.length) F.trace(T, 0, T.length - 1, m, R);
      const [x0, y0, x1, y1] = sale, g = g2(live); if (x1 <= x0 || y1 <= y0) return;
      if (c === 1) return F.couleur(g, x0, y0, x0, y0, x1, y1, teinte, m);
      // On recolorie le rectangle sali, avec une case de marge pour que l'agrandissement se raccorde.
      const a = max(0, x0 - 1), e = max(0, y0 - 1), W = min(F.w, x1 + 1) - a, H = min(F.h, y1 + 1) - e, feuille = tampon(W + 2, H + 2), q = feuille.getContext('2d');
      q.clearRect(0, 0, W + 2, H + 2); F.couleur(q, 0, 0, a, e, a + W, e + H, teinte, m);
      g.save(); g.beginPath(); g.rect(x0 * c, y0 * c, (x1 - x0) * c, (y1 - y0) * c); g.clip();
      g.clearRect(x0 * c, y0 * c, (x1 - x0) * c, (y1 - y0) * c); g.drawImage(feuille, 0, 0, W, H, a * c, e * c, W * c, H * c); g.restore();
    }

    // Pour la loupe : ce qu'on voit dans le carré de côté w à partir de (x, y), en pixels entiers du canvas, agrandi z fois dans g (repère neutre).
    // Le canvas du trait en cours n'est jamais relu (le navigateur le recopierait en entier) : on repart des tuiles et du bout.
    // entre : peint ce qui se trouve entre le dessin et le trait en cours (le modèle).
    function peek(g, x, y, w, z, entre) {
      const X = clamp(x, 0, live.width), Y = clamp(y, 0, live.height), W = clamp(x + w, 0, live.width) - X, H = clamp(y + w, 0, live.height) - Y; if (W <= 0 || H <= 0) return;
      const pose = (g, cv) => g.drawImage(cv, X, Y, W, H, (X - x) * z, (Y - y) * z, W * z, H * z), N = ceil(w * z);
      const feuille = draw => {      // un petit calque, pour que le trait reste transparent d'un seul tenant
        const c = tampon(N, N), q = c.getContext('2d'); q.save(); q.setTransform(1, 0, 0, 1, 0, 0); q.clearRect(0, 0, N, N); q.beginPath(); q.rect(0, 0, N, N); q.clip(); draw(q); q.restore(); g.drawImage(c, 0, 0, N, N, 0, 0, N, N);
      };
      const tuile = q => { q.setTransform(z, 0, 0, z, -x * z, -y * z); tuiles.pose(q, { x: X, y: Y, w: W, h: H }); };
      if (sous?.width > 1) pose(g, sous);
      if (copier && s) {
        feuille(q => { pose(q, copie); q.globalCompositeOperation = 'destination-out'; tuile(q); });
        entre?.(); if (!deux && lines.width > 1) pose(g, lines); return;
      }
      pose(g, ink); entre?.();
      if (s && s.t !== 'gomme') {
        g.save(); g.globalAlpha = (s.o ?? 1) * (b.a || 1);
        if (b.champ) {
          const c = F.c, a = max(0, floor(X / c) - 1), e = max(0, floor(Y / c) - 1), A = min(F.w, ceil((X + W) / c) + 1), E = min(F.h, ceil((Y + H) / c) + 1), cv = tampon(A - a + 2, E - e + 2), q = cv.getContext('2d');
          q.setTransform(1, 0, 0, 1, 0, 0); q.clearRect(0, 0, A - a + 2, E - e + 2); F.couleur(q, 0, 0, a, e, A, E, teinte, m);
          g.drawImage(cv, 0, 0, A - a, E - e, (a * c - x) * z, (e * c - y) * z, (A - a) * c * z, (E - e) * c * z);
        } else if (bec) feuille(q => {
          tuile(q); q.setTransform(m.k * z, 0, 0, m.k * z, (m.x - x) * z, (m.y - y) * z);
          q.fillStyle = q.strokeStyle = encre(s, m.k); b.draw(q, s, bec.T, 0, bec.T.length - 1, bec.total, m.k * z);
        });
        g.restore();
      }
      if (lines.width > 1) pose(g, lines);
    }

    function stop() { cancelAnimationFrame(raf); raf = 0; if (s && s.t !== 'gomme') { net(); live.style.opacity = ''; } s = null; dernier = null; }
    function end() {
      if (!s) return null;
      saisie.refais();
      if (s.t === 'gomme' && s.p.length) { C.grow(s.p.length / 2); efface(); }
      if (b.champ && s.p.length) { const n = s.p.length / 2; C.grow(n); acheve(C.tail(n)); pret = s; }
      const r = s; stop(); return r.p.length ? r : null;
    }
    function cancel() { stop(); }
    return { begin, extend, end, cancel, pose, peek };
  }

  function fit(w, h, maxW, maxH) {
    const scale = Math.min(maxW / w, maxH / h);
    return { w: w * scale, h: h * scale, scale };
  }

  // Longueur d'une suite de points, et la même suite en n points régulièrement espacés.
  const pathLength = p => { let l = 0; for (let i = 2; i < p.length; i += 2) l += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); return l; };
  function resample(p, n) {
    const step = pathLength(p) / (n - 1), out = [p[0], p[1]];
    if (!step) return out;
    let next = step, done = 0;
    for (let i = 2; i < p.length; i += 2) {
      const l = Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
      for (; l && next <= done + l + 1e-9; next += step) {
        const k = (next - done) / l;
        out.push(p[i - 2] + (p[i] - p[i - 2]) * k, p[i - 1] + (p[i + 1] - p[i - 1]) * k);
      }
      done += l;
    }
    return out;
  }

  const stars = n => n >= 85 ? 3 : n >= 65 ? 2 : 1;

  const api = { couverture, bordDe, surface, colorie, colore: touche, aire, BORD, couvre, aimant, suit, FAIT, regle, contient, stars, resample, Drawing, drawStroke, extendStroke, fit, BRUSHES, ajoute, paint, Pile, allege, horsChamp, box, createLive, Saisie, Courbe, arcenciel };
  if (typeof module !== 'undefined') module.exports = api; else root.Engine = api;
})(this);
