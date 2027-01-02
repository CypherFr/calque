// Les pièces gagnées avec les étoiles, et la boutique où elles s'échangent contre des pinceaux.
// La bourse : { pieces, payes: { modèle: [payé, tour] }, acquis: [pinceaux], rev }. Fonctions pures, qui la modifient sur place :
//   Boutique.saine(o)                            une bourse sûre, quoi qu'on ait relu
//   Boutique.niveau(modele)                      1 à 4
//   Boutique.paie(bourse, id, { etoiles, niveau, tour })   ce que rapporte un modèle fini, déjà ajouté ; tour : combien de fois la feuille a été toute effacée avant
//   Boutique.oublie(bourse, id)                  le dessin est supprimé : le refaire comptera comme un nouveau tour
//   Boutique.achete(bourse, id, prix)            vrai si c'est fait
// L'écran :
//   Boutique.rendre(conteneur, { bourse, pinceaux: [{ id, name, hint, prix, min, max, size }], couleurs: [[nom, '#rrggbb']], acheter(id), utiliser(id), retour() })
//     acheter(id) fait l'achat et rend vrai si c'est fait ; utiliser(id) et retour() quittent l'écran
//   Boutique.vider(conteneur)                    rend la mémoire
//   Boutique.gagne(scene, gain)                  des pièces tombent sur la feuille, et le gain s'affiche ; tout s'en va tout seul
//   Boutique.PIECE                               le dessin d'une pièce
(function (root) {
  const entier = v => Number.isFinite(v) && v > 0 ? Math.min(1e6, Math.floor(v)) : 0;
  function saine(o) {
    o = o && typeof o === 'object' && !Array.isArray(o) ? o : {}; const payes = {};
    if (o.payes && typeof o.payes === 'object') for (const [id, v] of Object.entries(o.payes)) if (Array.isArray(v) && entier(v[0])) payes[id] = [entier(v[0]), Number.isInteger(v[1]) ? v[1] : 0];
    return { pieces: entier(o.pieces), payes, acquis: Array.isArray(o.acquis) ? [...new Set(o.acquis.filter(a => typeof a === 'string'))] : [], rev: entier(o.rev) };
  }
  const niveau = m => m.importe ? Math.max(1, Math.min(4, Math.ceil(m.el.length / 15))) : Math.max(1, Math.min(4, m.niveau || 1));
  const valeur = (etoiles, niveau) => 10 * etoiles * niveau;
  function paie(b, id, { etoiles, niveau, tour = 0 }) {
    const v = valeur(etoiles, niveau), [deja, avant] = b.payes[id] || [0, tour], mieux = Math.max(0, v - deja), refait = tour > avant ? Math.ceil(v / 4) : 0, gain = Math.max(mieux, refait);
    b.payes[id] = [Math.max(v, deja), Math.max(tour, avant)]; if (gain || refait) b.rev++; b.pieces = Math.min(1e6, b.pieces + gain); return gain;
  }
  function oublie(b, id) { if (b.payes[id]) { b.payes[id][1] = -1; b.rev++; } }
  function achete(b, id, prix) { if (b.acquis.includes(id) || b.pieces < prix) return false; b.pieces -= prix; b.acquis.push(id); b.rev++; return true; }

  /* ---------- Images ---------- */
  const PIECE = '<svg class="piece" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="21.5" r="17.5" fill="#b8730a"/><circle cx="20" cy="19" r="17.5" fill="#ffc914"/><circle cx="20" cy="19" r="13" fill="#ffb300"/><path fill="#fff3b8" d="M20 9.8l2.8 5.9 6.5.8-4.8 4.5 1.3 6.4-5.8-3.2-5.8 3.2 1.3-6.4-4.8-4.5 6.5-.8z"/></svg>';
  const CROIX = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>', esc = t => String(t).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
  const pieces = n => `${n} pièce${n > 1 ? 's' : ''}`, calme = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  // La couleur qui met le mieux chaque pinceau en valeur sur son carton.
  const TEINTES = { coeurs: '#e8385f', etoiles: '#ffb300', sucre: '#e2302b', confettis: '#1d43d8', herbe: '#2f9e54', bulles: '#16a5d8', pixels: '#7a3dc2', fourrure: '#d97a2b', ecailles: '#16a08f', paillettes: '#e0459a', flammes: '#f0501e', dentelle: '#7a3dc2', metal: '#e8b020', galaxie: '#5a3df0' };
  // Une vague, tracée par le vrai pinceau.
  function vague(c, b, teinte) {
    const r = Math.min(2, root.devicePixelRatio || 1), W = c.clientWidth, H = c.clientHeight; if (!W) return; c.width = Math.round(W * r); c.height = Math.round(H * r);
    const k = H / (b.size * 2 + 70), w = W / k, h = H / k, m = b.size * .8 + 8, p = []; for (let i = 0; i <= 60; i++) { const t = i / 60; p.push(m + (w - 2 * m) * t, h * .54 + Math.sin(t * 2 * Math.PI + .5) * h * .16); }
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.setTransform(r * k, 0, 0, r * k, 0, 0); root.Engine.drawStroke(g, { t: b.id, c: teinte, w: b.size, p });
  }

  /* ---------- L'écran ---------- */
  const menage = new WeakMap(); function vider(conteneur) { menage.get(conteneur)?.(); menage.delete(conteneur); }
  function rendre(conteneur, o) {
    vider(conteneur); conteneur.classList.add('boutique'); const B = o.bourse, de = id => o.pinceaux.find(b => b.id === id), teinte = id => TEINTES[id] || '#1d43d8', a = id => B.acquis.includes(id);
    const prix = b => a(b.id) ? '<span class="bou-prix bou-acquis">À toi</span>' : `<span class="bou-prix${B.pieces < b.prix ? ' bou-loin' : ''}">${PIECE}${b.prix}</span>`;
    const etat = b => a(b.id) ? 'à toi' : B.pieces < b.prix ? `${pieces(b.prix)}, il t’en manque ${b.prix - B.pieces}` : pieces(b.prix);
    conteneur.innerHTML = `<div class="bou-haut"><button class="bou-retour" aria-label="Retour"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button><h2>Boutique</h2><p class="bou-bourse"></p></div>
      <p class="bou-aide">Finis des modèles pour gagner des pièces : plus tu as d’étoiles, plus tu en gagnes. Touche un pinceau pour l’essayer.</p>
      <div class="bou-grille">${o.pinceaux.map(b => `<button class="bou-carte" data-id="${b.id}"><canvas aria-hidden="true"></canvas><span class="bou-nom"><b>${esc(b.name)}</b></span><small>${esc(b.hint)}</small></button>`).join('')}</div>
      <dialog class="bou-essai" aria-labelledby="bouNom"><div class="bou-feuille"><canvas></canvas><canvas></canvas><canvas></canvas><canvas></canvas><p class="bou-vide">Dessine ici avec ton doigt</p></div>
        <button class="bou-fermer" aria-label="Fermer">${CROIX}</button><div class="bou-couleurs" role="group" aria-label="Couleur"></div>
        <div class="bou-bas"><div class="bou-texte"><h2 id="bouNom"></h2><p class="bou-mot" role="status"></p></div><div class="bou-choix"></div></div></dialog>`;
    const $ = s => conteneur.querySelector(s), D = $('.bou-essai'), cartes = [...conteneur.querySelectorAll('.bou-carte')];
    function rafraichit() {
      $('.bou-bourse').innerHTML = PIECE + B.pieces; $('.bou-bourse').setAttribute('aria-label', `Tu as ${pieces(B.pieces)}`); $('.bou-bourse').setAttribute('role', 'img');
      for (const c of cartes) { const b = de(c.dataset.id); c.querySelector('.bou-prix')?.remove(); c.querySelector('.bou-nom').insertAdjacentHTML('beforeend', prix(b)); c.setAttribute('aria-label', `${b.name}, ${etat(b)}. Essayer`); }
    }
    let raf = 0; const file = new Set; const suite = () => { const c = file.values().next().value; if (c) { file.delete(c); vague(c.querySelector('canvas'), de(c.dataset.id), teinte(c.dataset.id)); } raf = file.size ? requestAnimationFrame(suite) : 0; };
    const peint = () => { for (const c of cartes) file.add(c); raf ||= requestAnimationFrame(suite); };
    let large = 0; const taille = new ResizeObserver(() => { if (conteneur.clientWidth && conteneur.clientWidth !== large) { large = conteneur.clientWidth; peint(); } }); taille.observe(conteneur); rafraichit();

    /* L'essai : une feuille, le vrai moteur, rien n'est gardé. */
    const toiles = [...D.querySelectorAll('canvas')], [sous, ink, lines, vif] = toiles; let b = null, couleur = '', live = null, m = null, doigt = null;
    function pose() {
      const r = Math.min(3, root.devicePixelRatio || 1), W = Math.max(1, Math.round(D.clientWidth * r)), H = Math.max(1, Math.round(D.clientHeight * r)); m = { k: r * Math.max(.34, Math.min(D.clientWidth, D.clientHeight) / 1000), x: 0, y: 0, r, W, H };
      for (const c of [ink, vif]) { c.width = W; c.height = H; } sous.width = sous.height = lines.width = lines.height = 1; live ||= root.Engine.createLive({ sous, ink, lines, live: vif });
    }
    function couleurs() { D.querySelector('.bou-couleurs').innerHTML = o.couleurs.map(([n, c]) => `<button data-c="${c}" aria-label="${n}" aria-pressed="${c === couleur}" style="--c:${c}"></button>`).join(''); }
    function choix(sur) {
      const manque = b.prix - B.pieces; $('.bou-mot').innerHTML = a(b.id) ? 'Il est à toi. Tu le trouveras avec tes autres pinceaux.' : sur ? `L’acheter pour ${pieces(b.prix)} ?` : manque > 0 ? `Il te manque ${pieces(manque)}. Finis un modèle pour en gagner.` : esc(b.hint);
      $('.bou-choix').innerHTML = a(b.id) ? '<button class="solid" data-fait="utiliser">Utiliser</button>' : sur ? '<button class="solid" data-fait="oui">Oui, je l’achète</button><button data-fait="non">Non</button>' : `<button class="solid bou-acheter" data-fait="acheter"${manque > 0 ? ' disabled' : ''}>Acheter ${PIECE}${b.prix}</button>`;
    }
    function essaie(id) { b = de(id); couleur = teinte(id); if (!o.couleurs.some(c => c[1] === couleur)) o.couleurs = [['Sa couleur', couleur], ...o.couleurs.filter(c => c[0] !== 'Sa couleur')]; $('#bouNom').textContent = b.name; $('.bou-vide').hidden = false; couleurs(); choix(); D.showModal(); pose(); D.querySelector('.bou-choix button:not(:disabled),.bou-fermer').focus({ preventScroll: true }); }
    function ferme() { if (doigt !== null) { live.cancel(); doigt = null; } if (D.open) D.close(); for (const c of toiles) c.width = c.height = 1; }
    const F = $('.bou-feuille'), lis = e => { const q = F.getBoundingClientRect(); return { x: (e.clientX - q.left) * m.r / m.k, y: (e.clientY - q.top) * m.r / m.k, t: e.timeStamp, type: e.pointerType, pressure: e.pressure }; };
    F.addEventListener('pointerdown', e => { if (doigt !== null || e.button > 0) return; e.preventDefault(); doigt = e.pointerId; try { F.setPointerCapture(doigt); } catch {} $('.bou-vide').hidden = true; live.begin({ t: b.id, c: couleur, w: b.size, p: [] }, m, { force: .6 }); live.extend([lis(e)]); });
    F.addEventListener('pointermove', e => { if (e.pointerId !== doigt) return; const l = e.getCoalescedEvents?.() || []; live.extend((l.length ? l : [e]).map(lis)); });
    const leve = e => { if (e.pointerId !== doigt) return; doigt = null; const s = live.end(); if (s) live.pose(ink.getContext('2d'), s); };
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) F.addEventListener(t, leve);
    F.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
    const tourne = () => { if (D.open) { if (doigt !== null) { live.cancel(); doigt = null; } pose(); } }; root.addEventListener('resize', tourne);
    D.addEventListener('close', () => { for (const c of toiles) c.width = c.height = 1; });

    conteneur.onclick = e => {
      const q = e.target.closest('button'); if (!q || !conteneur.contains(q)) return; const { id, c, fait } = q.dataset;
      if (q.matches('.bou-retour')) { vider(conteneur); return o.retour(); } if (q.matches('.bou-fermer')) { const i = b.id; ferme(); return cartes.find(c => c.dataset.id === i)?.focus({ preventScroll: true }); }
      if (id) return essaie(id); if (c) { couleur = c; return couleurs(); }
      if (fait === 'acheter') { choix(true); return $('[data-fait=oui]').focus(); } if (fait === 'non') return choix();
      if (fait === 'oui') { if (!o.acheter(b.id)) return choix(); rafraichit(); choix(); $('.bou-mot').innerHTML = `Bravo, ${esc(b.name)} est à toi !`; root.Fete?.fini(D, 0); return $('[data-fait=utiliser]').focus(); }
      if (fait === 'utiliser') { const i = b.id; vider(conteneur); o.utiliser(i); }
    };
    menage.set(conteneur, () => { taille.disconnect(); root.removeEventListener('resize', tourne); cancelAnimationFrame(raf); file.clear(); ferme(); conteneur.onclick = null; for (const c of conteneur.querySelectorAll('canvas')) c.width = 0; conteneur.replaceChildren(); });
  }

  let fin = 0, pluie = null;
  function gagne(scene, gain) {
    clearTimeout(fin); pluie?.remove(); if (!(gain > 0)) return; const e = pluie = document.createElement('div'); e.className = 'bou-gain'; e.setAttribute('role', 'status'); e.setAttribute('aria-label', `Tu gagnes ${pieces(gain)}`);
    const n = calme() ? 0 : Math.min(10, 2 + Math.ceil(gain / 10)); e.innerHTML = `<b>+${gain}${PIECE}</b>${Array.from({ length: n }, (_, i) => `<i style="--x:${Math.round((i - (n - 1) / 2) * 30 + (i * 37 % 17) - 8)}px;--d:${(i * .07).toFixed(2)}s">${PIECE}</i>`).join('')}`;
    scene.append(e); fin = setTimeout(() => { e.remove(); if (pluie === e) pluie = null; }, 3600);
  }

  const api = { saine, niveau, valeur, paie, oublie, achete, rendre, vider, gagne, PIECE, pieces };
  if (typeof module !== 'undefined') module.exports = api; else root.Boutique = api;
})(this);
