// L'accueil, à l'horizontale : une colonne de boutons à gauche, des étiquettes de catégories, et les modèles sur leurs papiers de couleur.
// Ne connaît ni la base ni le moteur : tout passe par les options. À charger avec accueil.css, après style.css.
//   Accueil.rendre(conteneur, {
//     modeles,                [{ id, name, niveau: 1..4, el: [{ f | c, d, w }], importe? }] ou [id, nom, el, niveau]
//     etat(id),               null si rien n'est commencé ; sinon { part: 0..1, fini, etoiles: 0..3, date }. En plus, facultatifs :
//                             commence: true (pour un dessin sans part ni date, comme la page blanche), reussite: 0..100 (dite aux lecteurs d'écran)
//     peindre(canvas, id),    l'œuvre de l'enfant ; le canvas a déjà sa taille en pixels, et un fond blanc
//     dernier, nbDessins, ouvrir(id), galerie(), importer(),
//     page(), boutique(), pieces })      une page blanche toute neuve ; la boutique de pinceaux, et ce qu'il y a dans la bourse
//   Accueil.vider(conteneur) : rend la mémoire quand on quitte l'accueil. L'élément #install est gardé et reposé en bas.
(function (root) {
  const ENCRE = '#4a0a24', CONTOUR = 1.6, TRAIT = 2.2;
  const NUIT_BLEUE = '#1b2150', PREMIER = 'soleil';                // PREMIER : le modèle conseillé à l'ouverture, tant qu'aucun dessin n'existe
  const NIVEAUX = ['Facile', 'Moyen', 'Détaillé', 'Expert'], CRAYONS = ['#2f9e54', '#1d43d8', '#e2302b'];
  // Le papier posé sous chaque illustration, choisi pour elle et pour ses voisines. Un modèle inconnu prend la couleur la plus éloignée des siennes.
  const PAPIERS = {
    coeur: '#ffd23f', lune: '#c3b2f2', etoile: '#3f58c6', champignon: '#9fdcc0', glace: '#ffb057', soleil: '#7ecbf0', fleur: '#ffe58a', poisson: '#1c7f86', voilier: '#ffc3a3',
    chat: '#1c7f86', chien: '#ffd23f', lapin: '#ffe3b0', panda: '#cf3f33', gateau: '#c3b2f2', cactus: '#ffc04d', maison: '#3f58c6', arbre: '#ffe58a', baleine: '#ffb08f', tortue: '#a5def5', voiture: '#1f4f7f', fusee: '#ffd23f', papillon: '#9fdcc0',
    renard: '#14666b', hibou: '#ffc838', montgolfiere: '#cf3f33', chateau: '#ffab7d', paysage: '#2f4796', visage: '#7fd0c0', licorne: '#ffd23f', dragon: '#c3b2f2'
  };
  // Les thèmes de chaque modèle. Un id inconnu n'en a pas : il se trouve dans « Tous » et dans son niveau.
  const THEMES = {
    lune: 'nature', etoile: 'nature', soleil: 'nature', fleur: 'nature', champignon: 'nature nourriture', glace: 'nourriture', poisson: 'animaux', voilier: 'voyage',
    chat: 'animaux', chien: 'animaux', lapin: 'animaux', panda: 'animaux', gateau: 'nourriture', cactus: 'nature', maison: 'voyage', arbre: 'nature', baleine: 'animaux', tortue: 'animaux', voiture: 'voyage', fusee: 'voyage', papillon: 'animaux nature',
    renard: 'animaux', hibou: 'animaux', montgolfiere: 'voyage', chateau: 'voyage', paysage: 'nature voyage', visage: 'personnages', licorne: 'animaux personnages', dragon: 'animaux personnages',
    lanternes: 'personnages', casque: 'personnages', renardlune: 'animaux', koi: 'animaux nature', pagode: 'voyage', sorciere: 'personnages'
  };
  // Les étiquettes : un niveau montre ses crayons, un thème une petite illustration du jeu.
  const CATEGORIES = [['tous', 'Tous'], ['n1', 'Facile'], ['n2', 'Moyen'], ['n3', 'Détaillé'], ['n4', 'Expert'], ['animaux', 'Animaux', 'chat'], ['nourriture', 'Nourriture', 'glace'], ['nature', 'Nature', 'fleur'], ['voyage', 'Voyage', 'fusee'], ['personnages', 'Personnages', 'visage'], ['images', 'Tes images']];
  const dans = (m, c) => c === 'tous' || (c === 'images' ? !!m.importe : c[0] === 'n' && c.length === 2 ? m.niveau === +c[1] : (THEMES[m.id] || '').split(' ').includes(c));
  const esc = t => String(t).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
  const rvb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  const clarte = c => { const [r, v, b] = rvb(c).map(x => (x /= 255) <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * v + .0722 * b; };
  const contraste = (a, b) => { const x = clarte(a), y = clarte(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const encre = papier => contraste(papier, ENCRE) > contraste(papier, '#ffffff') ? ENCRE : '#ffffff';
  const ecart = (a, b) => { const p = rvb(a), q = rvb(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
  function papier(m) {
    if (PAPIERS[m.id]) return PAPIERS[m.id]; if (m.niveau > 3 && !m.importe) return NUIT_BLEUE;
    const c = m.el.map(e => e.f || e.c), loin = p => Math.min(...c.map(x => ecart(p, x)));
    return [...new Set(Object.values(PAPIERS))].reduce((a, b) => loin(b) > loin(a) ? b : a);
  }
  const PAGE = { id: 'page', name: 'Page blanche', niveau: 0, el: [] };
  const feuille = id => /^page(-\d+)?$/.test(id) ? { ...PAGE, id } : null;      // il peut y avoir plusieurs pages blanches
  const lit = m => Array.isArray(m) ? { id: m[0], name: m[1], el: m[2], niveau: m[3] } : m;
  const commence = e => !!e && (e.commence ?? (e.fini || e.part > 0 || !!e.date));
  const formes = n => `${n} forme${n > 1 ? 's' : ''}`;
  const faites = (m, e) => Math.min(m.el.length - 1, Math.round((e.part || 0) * m.el.length));

  // Ce qu'on propose en grand : le dernier dessin s'il n'est pas fini, sinon le prochain modèle pas commencé, sinon un dessin à finir, sinon la page blanche.
  function vedette(modeles, etat, dernier) {
    const l = modeles.map(lit).sort((a, b) => a.niveau - b.niveau), d = feuille(dernier) || l.find(m => m.id === dernier), e = d && etat(d.id);
    if (d && commence(e) && !e.fini) return { m: d, reprendre: true };
    const i = l.indexOf(d) + 1, suite = [...l.slice(i), ...l.slice(0, i)], libre = m => m && !commence(etat(m.id)), debut = l.find(m => m.id === PREMIER), neuf = !d && libre(debut) ? debut : suite.find(libre);
    if (neuf) return { m: neuf, reprendre: false };
    const reste = suite.find(m => !etat(m.id).fini); return { m: reste || PAGE, reprendre: !!reste };
  }

  /* ---------- Images ---------- */
  const trait = (e, m) => e.f ? m.v === 2 ? .3 : CONTOUR : e.w || TRAIT;      // les petits détails d'une image importée ne grossissent pas
  // Un modèle est découpé aux ciseaux : un bord de papier blanc autour. Un tableau Expert remplit son cadre.
  function illustre(c, m) {
    const g = c.getContext('2d'), plein = m.niveau > 3 && !m.importe, a = plein ? 2.6 : -4, k = c.width / (100 - 2 * a), p = m.el.map(e => new Path2D(e.d));
    g.setTransform(k, 0, 0, k, -a * k, -a * k); g.lineCap = g.lineJoin = 'round';
    if (!plein) { g.strokeStyle = '#fff'; m.el.forEach((e, i) => { g.lineWidth = trait(e, m) + 5.5; g.stroke(p[i]); }); }
    m.el.forEach((e, i) => { g.fillStyle = g.strokeStyle = e.f || e.c; g.lineWidth = trait(e, m); if (e.f) g.fill(p[i]); g.stroke(p[i]); });
  }
  // La même image en SVG, pour la vedette : les formes s'y posent une à une, comme dans le jeu.
  function anime(m) {
    const n = m.el.length, pas = Math.min(.26, 2 / n), t = i => `style="--d:${(.35 + i * pas).toFixed(2)}s"`;
    return `<svg class="acc-image" viewBox="-4 -4 108 108" aria-hidden="true"><g stroke="#fff">${m.el.map((e, i) => `<path d="${esc(e.d)}" stroke-width="${trait(e, m) + 5.5}" ${t(i)}/>`).join('')}</g>${m.el.map((e, i) => `<path d="${esc(e.d)}" stroke="${esc(e.f || e.c)}" stroke-width="${trait(e, m)}"${e.f ? ` fill="${esc(e.f)}"` : ''} ${t(i)}/>`).join('')}</svg>`;
  }
  const ETOILE = on => `<svg class="star${on ? ' on' : ''}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.7 5.7 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3 1.2-6.2L3 9.5l6.3-.8z"/></svg>`;
  const etoiles = n => [1, 2, 3].map(i => ETOILE(i <= n)).join('');
  const crayons = n => `<svg class="acc-crayons" viewBox="0 0 ${n * 13} 30" width="${n * 13}" height="30" aria-hidden="true">${Array.from({ length: n }, (_, i) => `<g transform="translate(${i * 13} 0)"><path fill="#f3d3a4" d="M1 12L6 1l5 11v3H1z"/><path fill="${CRAYONS[i]}" d="M4.2 5L6 1l1.8 4zM1 30V12q1.7-2 3.3 0 1.7-2 3.4 0 1.6-2 3.3 0v18z"/></g>`).join('')}</svg>`;

  /* ---------- Morceaux de page ---------- */
  const ligne = part => `<i class="acc-ligne" aria-hidden="true"><i style="width:${Math.round(part * 100)}%"></i></i>`;
  // Ce que dit un lecteur d'écran : le nom, puis l'état ou le nombre de formes.
  function dit(m, e) {
    if (!commence(e)) return m.el.length ? `${m.name}, ${formes(m.el.length)}` : m.name;
    if (e.fini) return `${m.name}, ${e.reussite === undefined ? 'fini' : `réussi à ${e.reussite} %`}, ${e.etoiles} étoile${e.etoiles > 1 ? 's' : ''} sur 3`;
    return `${m.name}, commencé${e.part > 0 && m.el.length ? `, ${faites(m, e)} sur ${formes(m.el.length)}` : ''}`;
  }
  const toile = (id, plus = '') => `<canvas data-m="${esc(id)}"${plus}></canvas>`;
  function carte(m, e) {
    const oui = commence(e), p = papier(m), n = m.el.length, compte = oui && !e.fini && e.part > 0;
    return `<button class="sheet${oui ? ' acc-dessin' : ''}${m.niveau > 3 && !m.importe ? ' acc-tableau' : ''}" data-id="${esc(m.id)}" aria-label="${esc(dit(m, e))}" style="--p:${p};--t:${encre(p)}">
      <span class="acc-papier"><span class="acc-vue">${toile(m.id)}${oui && e.fini ? `<span class="acc-etoiles">${etoiles(e.etoiles)}</span>` : ''}</span></span>
      <b>${esc(m.name)}</b><span class="acc-info"><small${compte ? ' class="acc-cache"' : ''}>${oui && !e.fini ? 'Commencé' : ''}</small>${compte ? `<span>${faites(m, e)} sur ${n}</span>${ligne(e.part)}` : !oui || e.fini ? `<span>${formes(n)}</span>` : ''}</span></button>`;
  }
  // La première carte, deux fois plus large : continuer, ou un modèle conseillé.
  function grande({ m, reprendre }, e) {
    const p = m.niveau ? papier(m) : '#7ecbf0', n = m.el.length, suivi = reprendre && e.part > 0 && n, mot = reprendre ? 'Continuer' : 'Commencer';
    return `<button class="acc-vedette" data-vedette="${esc(m.id)}" aria-label="${mot} : ${esc(dit(m, reprendre ? e : null))}" style="--p:${p};--t:${encre(p)}">
      <span class="acc-scene"><svg class="acc-fond" viewBox="0 0 100 100" aria-hidden="true"><path d="M3 47C4 20 21 9 40 5c9-2 15 4 24 4 17 1 31 15 33 35 1 11-6 16-8 27-4 17-20 25-37 25-10 0-15-6-25-8C12 84 2 66 3 47z"/></svg>${reprendre ? toile(m.id, ' class="acc-image"') : m.niveau ? anime(m) : '<span class="acc-image acc-vierge"></span>'}</span>
      <span class="acc-texte"><b>${esc(m.name)}</b>${n ? `<span>${suivi ? `Encore ${formes(n - faites(m, e))}` : formes(n)}</span>` : ''}${suivi ? ligne(e.part) : ''}
      <span class="acc-crayon"><span><span>${mot}</span></span></span></span></button>`;
  }
  const LUNE = '<svg class="acc-lune" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#1b2150"/><path fill="#ffd685" d="M11.5 5a7 7 0 1 0 7.5 9.5A6.5 6.5 0 0 1 11.5 5z"/></svg>';
  const etiquette = ([c, nom, id], choix) => `<button class="acc-etiquette" data-cat="${c}" aria-pressed="${c === choix}">${id ? toile(id, ' data-modele') : c === 'n4' ? LUNE : c[0] === 'n' && c.length === 2 ? crayons(+c[1]) : ''}${nom}</button>`;
  const NUIT = '<svg class="acc-bord" viewBox="0 0 400 46" preserveAspectRatio="none" aria-hidden="true"><path fill="#39479a" d="M0 46V24L52 9l60 13 74-20 71 19 66-12 77 17v20z"/><path fill="#1b2150" d="M0 47V36l71-14 58 13 88-17 62 15 59-9 62 14v9z"/></svg><svg class="acc-ciel" viewBox="0 0 150 70" aria-hidden="true"><path fill="#ffd685" d="M118 12a24 24 0 1 0 20 37 20 20 0 0 1-20-37z"/><path fill="#fff3c9" d="M62 16l2 6 6 2-6 2-2 6-2-6-6-2 6-2zM30 42l1.5 4.5 4.5 1.5-4.5 1.5-1.5 4.5-1.5-4.5-4.5-1.5 4.5-1.5z"/><circle cx="82" cy="50" r="2.5" fill="#fff3c9"/></svg>';
  const PHOTO = '<svg viewBox="0 0 84 72" aria-hidden="true"><path fill="#fff" d="M3 8l76-4 2 62-77 3z"/><path fill="#8fd6f2" d="M9 14l64-3.5 2 50L10 63z"/><circle cx="57" cy="25" r="8" fill="#ffcb45"/><path fill="#1c7f86" d="M10 63L9.5 46 29 27l25 34.5z"/><path fill="#5fc08a" d="M33 62l22-22 20 15v5.5z"/></svg>';
  const IMPORTER = `<button class="acc-importer" data-fait="importer">${PHOTO}<span><b>Importer une image</b><span>Ta photo devient un modèle</span></span></button>`;
  const ICONES = {
    modeles: '<svg viewBox="0 0 40 40" aria-hidden="true"><path fill="#1d43d8" d="M19 15l18 2-2 18-18-2z"/><circle cx="14" cy="15" r="10.5" fill="#e8384f"/><path fill="#2f9e54" d="M9 37l8-17 9 16z"/></svg>',
    page: '<svg viewBox="0 0 40 40" aria-hidden="true"><path fill="#fff" d="M6 3l26 1 1 33-27-1z"/><path fill="none" stroke="#1d43d8" stroke-width="2.6" stroke-linecap="round" d="M11 27c4-9 8-10 8-4s4 4 6-1"/><path fill="#f3d3a4" d="M24 23l1.5-7 5 3z"/><path fill="#e2302b" d="M25.5 16L33 3l5 3-7.5 13z"/></svg>'
  };
  ICONES.boutique = '<svg viewBox="0 0 40 40" aria-hidden="true"><path fill="#c9f0dd" d="M6 17h28v19H6z"/><path fill="#1d43d8" d="M21 22h9v14h-9z"/><path fill="#fff" d="M10 22h8v7h-8z"/><path fill="#e8384f" d="M7 5h26l4 12a4.3 4.3 0 0 1-8.5 0 4.3 4.3 0 0 1-8.5 0 4.3 4.3 0 0 1-8.5 0 4.3 4.3 0 0 1-8.5 0z"/><path fill="#fff" d="M13.5 5H20v12a4.3 4.3 0 0 1-8.5 0zM26.5 5H33l4 12a4.3 4.3 0 0 1-8.5 0z"/></svg>';
  // La page blanche, parmi les modèles : des gribouillis, et un crayon qui attend.
  const LIBRE = '<button class="acc-libre" data-fait="page" aria-label="Page blanche : dessine ce que tu veux"><span><svg viewBox="0 0 160 150" preserveAspectRatio="xMidYMid slice" aria-hidden="true" fill="none" stroke-linecap="round" stroke-linejoin="round"><g stroke-width="5"><circle cx="44" cy="46" r="13" stroke="#ffb300"/><path stroke="#ffb300" d="M44 22v-5M44 75v-5M20 46h-5M73 46h-5M27 29l-3-3M61 29l3-3M27 63l-3 3"/><path stroke="#2f9e54" d="M24 118c9-9 15-9 21 0s13 9 21 0 14-9 20-1"/><path stroke="#e8384f" d="M112 42c-5-9-17-6-16 4 1 9 11 13 17 19 5-7 14-11 14-20 0-10-11-12-15-3z"/></g><path fill="#f3d3a4" d="M88 117l4-17 14 9z"/><path fill="#1d43d8" d="M88 117l1.5-6.5 5 3.300zM92 100l25-38 14 9-25 38z"/><path fill="#ff8fb0" d="M117 62l5-7c2-3 16 6 14 9l-5 7z"/></svg></span><b>Page blanche</b><span>Dessine ce que tu veux</span></button>';
  const pile = n => `<svg viewBox="0 0 40 40" aria-hidden="true"><path fill="#9fdcc0" d="M14 3l22 4-5 27-22-5z"/><path fill="#fff" d="M4 9l23-2 2 28-23 2z"/><text x="16.5" y="27">${n > 99 ? 99 : n}</text></svg>`;
  const rond = (attr, image, nom, entier = nom) => `<button ${attr} aria-label="${entier}"><span class="acc-rond">${image}</span><span>${nom}</span></button>`;

  /* ---------- La page ---------- */
  // Les cartes qui prennent deux cases, pour que chaque rangée soit pleine et que la page respire : une par rangée au plus, tantôt à droite, tantôt à gauche.
  // n cartes, cols colonnes, pris : cases déjà prises dans la première rangée. Rend les rangs des cartes larges ; rien si les cartes ne peuvent pas remplir la dernière rangée.
  function larges(n, cols, pris = 0) {
    const rangees = Math.ceil((n + pris) / cols), debut = pris ? 1 : 0, out = []; let trous = rangees * cols - n - pris, i = pris ? cols - pris : 0;
    if (cols < 3 || trous > rangees - debut) return out;
    for (let r = debut; r < rangees; r++) {
      const une = trous > 0 && (r % 2 === 1 || rangees - r <= trous); if (une) { out.push(r % 4 === 1 ? i + cols - 2 : i); trous--; }
      i += cols - une;
    }
    return out;
  }

  const menage = new WeakMap();
  let dejaVu = false, categorie = 'tous', glisse = 0;             // on retrouve l'accueil comme on l'a laissé
  function vider(conteneur) { menage.get(conteneur)?.(); menage.delete(conteneur); }

  function rendre(conteneur, o) {
    vider(conteneur);
    const modeles = o.modeles.map(lit).sort((a, b) => a.niveau - b.niveau), de = new Map([PAGE, feuille(o.dernier), ...modeles].filter(Boolean).map(m => [m.id, m])), etats = new Map([...de.keys()].map(id => [id, o.etat(id)])), etat = id => etats.get(id);
    const v = vedette(modeles, etat, o.dernier), install = conteneur.querySelector('#install') || document.getElementById('install'), n = o.nbDessins | 0;
    const cats = CATEGORIES.filter(([c]) => c === 'tous' || modeles.some(m => dans(m, c))); const icone = ([c, nom, id]) => [c, nom, id && (de.has(id) ? id : modeles.find(m => dans(m, c)).id)]; if (!cats.some(([c]) => c === categorie)) categorie = 'tous';
    conteneur.classList.add('accueil'); conteneur.classList.toggle('acc-arrive', !dejaVu); dejaVu = true;      // le titre et les formes ne se posent qu'à l'ouverture du jeu
    conteneur.innerHTML = `<nav class="acc-colonne" aria-label="Menu">
        ${rond('data-fait="modeles" aria-current="page"', ICONES.modeles, 'Modèles')}${n ? rond('data-fait="galerie"', pile(n), 'Mes dessins', `Mes dessins, ${n}`) : ''}
        ${rond('class="sheet" data-id="page"', ICONES.page, 'Page blanche')}${o.boutique ? rond('data-fait="boutique"', `${ICONES.boutique}<span class="acc-pieces">${root.Boutique?.PIECE || ''}${o.pieces | 0}</span>`, 'Boutique', `Boutique, tu as ${o.pieces | 0} pièce${o.pieces > 1 ? 's' : ''}`) : ''}${rond('data-fait="importer"', PHOTO, 'Importer', 'Importer une image')}</nav>
      <div class="acc-page"><header>
        <h1 aria-label="Calque"><svg viewBox="8 -2 290 126" aria-hidden="true"><text x="12" y="86" class="dash">Calque</text><text x="12" y="86" class="full">Calque</text></svg></h1>
        <div class="acc-etiquettes" role="group" aria-label="Catégories">${cats.map(c => etiquette(icone(c), categorie)).join('')}</div></header>
        <div class="acc-contenu"></div></div>`;
    const contenu = conteneur.querySelector('.acc-contenu'), etiquettes = conteneur.querySelector('.acc-etiquettes'), nav = conteneur.querySelector('nav');

    // D'abord ce qui est à l'écran, puis le reste, une image à la fois : rien n'est blanc quand on fait défiler.
    const attente = new Set, pressees = []; let raf = 0;
    const peint = c => {
      if (!attente.delete(c)) return; const t = Math.round(c.clientWidth * Math.min(2, root.devicePixelRatio || 1)), { m, modele } = c.dataset; if (!t) return;
      c.width = c.height = t; if (modele !== undefined || !commence(etat(m))) return illustre(c, de.get(m));
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, t, t); try { o.peindre(c, m); } catch (e) { console.warn(e); }
    };
    const suite = () => { const fin = performance.now() + 6; while (attente.size && performance.now() < fin) peint(pressees.shift() || attente.values().next().value); raf = attente.size ? requestAnimationFrame(suite) : 0; };
    const guet = new IntersectionObserver(l => { for (const e of l) if (e.isIntersecting) { guet.unobserve(e.target); pressees.push(e.target); } raf ||= requestAnimationFrame(suite); }, { rootMargin: '200px' });
    const prevoit = l => { for (const c of l) { attente.add(c); guet.observe(c); } raf ||= requestAnimationFrame(suite); };

    function ranger() {
      for (const g of contenu.querySelectorAll('.acc-grille')) {
        const cols = getComputedStyle(g).gridTemplateColumns.split(' ').length, l = [...g.querySelectorAll('.sheet')], imp = g.querySelector('.acc-importer'), en = g.closest('.acc-nuit') ? [] : larges(l.length, cols, (g.querySelector('.acc-vedette') ? 2 : 0) + (g.querySelector('.acc-libre') ? 1 : 0));
        l.forEach((b, i) => b.classList.toggle('acc-large', en.includes(i)));
        if (imp) imp.style.gridColumnEnd = `span ${cols - l.length % cols}`;
      }
    }
    function montrer() {
      const c = categorie, tous = c === 'tous', noir = c === 'n4' || c === 'images', l = modeles.filter(m => dans(m, c)), nom = CATEGORIES.find(x => x[0] === c)[1], jour = l.filter(m => m.niveau < 4), nuit = l.filter(m => m.niveau > 3), ajout = tous || c === 'n4' || c === 'images';
      const grille = (titre, liste, genre = '', avant = '', apres = '') => liste.length || avant || apres ? `<section aria-label="${titre}"${genre && ` class="${genre}"`}>${genre === 'acc-nuit' && !noir ? NUIT : ''}<h2${genre === 'acc-premier' ? ' class="acc-cache"' : ''}>${titre}${/^acc-n\d/.test(genre) ? crayons(+genre[5]) : ''}</h2><div class="acc-grille">${avant}${liste.map(m => carte(m, etat(m.id))).join('')}${apres}</div></section>` : '';
      for (const x of contenu.querySelectorAll('canvas')) { attente.delete(x); guet.unobserve(x); x.width = 0; }
      if (install) conteneur.append(install);
      conteneur.classList.toggle('acc-noir', noir);
      contenu.innerHTML = (tous ? grille('Facile', jour.filter(m => m.niveau < 2), 'acc-premier', grande(v, etat(v.m.id)) + (o.page ? LIBRE : '')) + [2, 3].map(i => grille(NIVEAUX[i - 1], jour.filter(m => m.niveau === i), `acc-n${i}`)).join('') : grille(nom, jour, 'acc-premier')) + grille(c === 'images' ? nom : 'Expert', nuit, 'acc-nuit', '', ajout ? IMPORTER : '');
      if (install) (contenu.lastElementChild || contenu).append(install);
      for (const b of etiquettes.children) b.setAttribute('aria-pressed', b.dataset.cat === c);
      ranger(); prevoit(contenu.querySelectorAll('canvas'));
    }
    function choisir(c) {
      categorie = c; montrer(); conteneur.classList.remove('acc-arrive'); root.scrollTo(0, 0);
      const b = etiquettes.querySelector('[aria-pressed=true]'); etiquettes.scrollTo({ left: b.offsetLeft - (etiquettes.clientWidth - b.offsetWidth) / 2, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }
    montrer(); prevoit([...nav.querySelectorAll('canvas'), ...etiquettes.querySelectorAll('canvas')]);
    etiquettes.scrollLeft = glisse; etiquettes.addEventListener('scroll', () => { glisse = etiquettes.scrollLeft; }, { passive: true });

    // L'écran a tourné, ou la fenêtre a changé : on range et on repeint à la bonne taille.
    let large = conteneur.clientWidth; const taille = new ResizeObserver(() => {
      if (!conteneur.clientWidth || conteneur.clientWidth === large) return; large = conteneur.clientWidth;
      ranger(); prevoit(conteneur.querySelectorAll('canvas'));
    }); taille.observe(conteneur);

    conteneur.onclick = e => {
      const b = e.target.closest('button'); if (!b || !conteneur.contains(b)) return; const { fait, cat, id, vedette } = b.dataset;
      if (cat) return choisir(cat); if (fait === 'modeles') return choisir('tous'); if (fait) return o[fait](); if (id === 'page' && o.page) return o.page();
      if (id || vedette) o.ouvrir(id || vedette);
    };
    menage.set(conteneur, () => {
      guet.disconnect(); taille.disconnect(); cancelAnimationFrame(raf); attente.clear(); conteneur.onclick = null;
      for (const c of conteneur.querySelectorAll('canvas')) c.width = 0;                // iOS ne rend pas vite la mémoire des canvas
      if (install) conteneur.replaceChildren(install); else conteneur.replaceChildren();
    });
  }

  const api = { rendre, vider, vedette, papier, encre, contraste, dans, larges };
  if (typeof module !== 'undefined') module.exports = api; else root.Accueil = api;
})(typeof window === 'undefined' ? globalThis : window);
