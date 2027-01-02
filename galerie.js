// « Mes dessins » : les feuilles posées sur la table ; on en touche une pour la voir en grand, la continuer, l'enregistrer ou la supprimer.
// Ne connaît ni la base ni le moteur : chaque dessin apporte ce qu'il faut.
//   Galerie.rendre(conteneur, dessins, ouvrir, retour)
//   dessins : [{ id, nom,
//     etoiles,                0 à 3 si le modèle est fini ; null sinon
//     etat,                   facultatif : le mot affiché à la place des étoiles (« Commencé » par défaut)
//     ratio,                  largeur / hauteur de la feuille
//     peindre(canvas),        peint la vignette ; le canvas a déjà sa taille en pixels, et un fond blanc
//     image(),                promesse de l'image à enregistrer (Blob PNG), préparée dès qu'on la voit en grand
//     enregistrer(blob),      appelé dans le toucher même, comme le veut le partage d'iOS ; rend un message à montrer, ou rien
//     supprimer() }]          les deux peuvent rendre une promesse ; une erreur est dite à l'écran
//   ouvrir(id) : continuer ce dessin. retour() : le bouton pour quitter.
//   Galerie.vider(conteneur) : rend la mémoire ; fait tout seul avant ouvrir et retour.
(function (root) {
  const esc = t => String(t).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
  const feuille = d => Math.max(.6, Math.min(1.7, d.ratio || .8));
  const fini = d => d.etoiles !== null && d.etoiles !== undefined;
  const dit = d => fini(d) ? `${d.etoiles} étoile${d.etoiles > 1 ? 's' : ''} sur 3` : d.etat ?? 'Commencé';
  const marque = d => fini(d) ? `<span role="img" aria-label="${dit(d)}">${root.Fete.rangee(d.etoiles)}</span>` : esc(dit(d));
  const PLUS_RIEN = '<p class="gal-rien">Il n’y a plus de dessin ici. Choisis un modèle pour en commencer un.</p>';
  const nettoie = new WeakMap();

  function vider(conteneur) { nettoie.get(conteneur)?.(); nettoie.delete(conteneur); }

  function rendre(conteneur, dessins, ouvrir, retour) {
    vider(conteneur); conteneur.classList.add('galerie');
    conteneur.innerHTML = `<div class="gal-haut">${retour ? '<button class="gal-retour" aria-label="Retour aux modèles"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>' : ''}<h2>Mes dessins</h2></div>
      <div class="gal-table">${dessins.map((d, i) => `<button class="gal-feuille" data-i="${i}" style="--r:${feuille(d)}" aria-haspopup="dialog" aria-label="${esc(d.nom)}, ${esc(dit(d))}"><canvas aria-hidden="true"></canvas><b>${esc(d.nom)}</b><small>${marque(d)}</small></button>`).join('') || PLUS_RIEN}</div>
      <dialog class="gal-grand" aria-labelledby="galNom">
        <button class="gal-fermer" aria-label="Fermer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
        <div class="gal-cadre"></div>
        <div class="gal-texte"><h2 id="galNom"></h2><p class="gal-etat"></p></div>
        <div class="gal-choix">
          <div class="row"><button class="solid" data-fait="ouvrir">Continuer</button><button data-fait="enregistrer">Enregistrer l’image</button><button data-fait="demander">Supprimer</button></div>
          <div class="gal-sur" hidden><p>Supprimer ce dessin ? Il ne pourra pas revenir.</p><div class="row"><button class="solid" data-fait="supprimer">Supprimer</button><button data-fait="garder">Garder mon dessin</button></div></div>
          <p class="gal-mot" role="status"></p>
        </div>
      </dialog>`;
    const $ = s => conteneur.querySelector(s), grand = $('.gal-grand'), faire = f => grand.querySelector(`[data-fait=${f}]`), cadre = $('.gal-cadre');
    let vu = null;                                     // le dessin en grand : { d, b (sa feuille), blob, url }

    // Les vignettes se peignent quand elles approchent de l'écran, une par image, pour que la page défile sans à-coup.
    const file = [], peintes = new WeakSet; let raf = 0;
    const peindre = b => {
      if (peintes.has(b)) return; const c = b.querySelector('canvas'), r = Math.min(2, devicePixelRatio || 1); c.width = Math.round(c.clientWidth * r); c.height = Math.round(c.clientHeight * r); if (!c.width || !c.height) return;
      peintes.add(b); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); try { dessins[b.dataset.i].peindre(c); } catch (e) { console.warn(e); }
    };
    const suite = () => { const b = file.shift(); if (b) peindre(b); raf = file.length ? requestAnimationFrame(suite) : 0; };
    const guet = new IntersectionObserver(l => { for (const e of l) if (e.isIntersecting) { guet.unobserve(e.target); file.push(e.target); } if (file.length) raf ||= requestAnimationFrame(suite); }, { rootMargin: '300px' });
    for (const b of conteneur.querySelectorAll('.gal-feuille')) guet.observe(b);

    const mot = t => { $('.gal-mot').textContent = t || ''; };
    const sur = oui => { $('.gal-sur').hidden = !oui; grand.querySelector('.gal-choix>.row').hidden = oui; mot(''); };
    async function voir(b) {
      const d = dessins[b.dataset.i], ici = vu = { d, b, blob: null, url: '' }, petit = b.querySelector('canvas'), c = document.createElement('canvas');
      peindre(b);
      c.width = petit.width || 1; c.height = petit.height || 1; c.getContext('2d').drawImage(petit, 0, 0);      // la vignette d'abord, l'image nette dès qu'elle est prête
      cadre.replaceChildren(c); cadre.style.setProperty('--r', feuille(d)); $('#galNom').textContent = d.nom; $('.gal-etat').innerHTML = marque(d); sur(false); faire('enregistrer').disabled = true;
      grand.showModal(); faire('ouvrir').focus({ preventScroll: true });
      await new Promise(ok => requestAnimationFrame(() => setTimeout(ok)));      // l'écran s'ouvre avant le gros travail
      if (vu !== ici) return;
      const blob = await Promise.resolve().then(() => d.image()).catch(() => null); if (vu !== ici) return;
      if (!blob) return mot('L’image n’a pas pu être créée. Ferme et réessaie.');
      const i = new Image; ici.blob = blob; i.src = ici.url = URL.createObjectURL(blob); i.alt = d.nom; faire('enregistrer').disabled = false;
      await i.decode?.().catch(() => {}); if (vu === ici) { cadre.style.setProperty('--r', i.naturalWidth / i.naturalHeight || feuille(d)); cadre.replaceChildren(i); }      // une vraie image : un appui long l'enregistre aussi
    }
    const lache = () => { if (vu?.url) URL.revokeObjectURL(vu.url); vu = null; cadre.replaceChildren(); };
    const fermer = () => { if (grand.open) grand.close(); lache(); };
    grand.addEventListener('close', lache);
    grand.addEventListener('cancel', e => { if (!$('.gal-sur').hidden) { e.preventDefault(); sur(false); faire('demander').focus(); } });

    const gestes = {
      ouvrir() { const { id } = vu.d; vider(conteneur); ouvrir(id); },
      enregistrer() { const ici = vu; mot(''); return Promise.resolve(ici.d.enregistrer(ici.blob)).then(t => { if (vu === ici && typeof t === 'string') mot(t); }); },
      demander() { sur(true); faire('garder').focus(); },
      garder() { sur(false); faire('demander').focus(); },
      async supprimer() {
        const ici = vu, b = ici.b; faire('supprimer').disabled = true;
        try { await ici.d.supprimer(); } finally { faire('supprimer').disabled = false; }
        const voisine = b.nextElementSibling || b.previousElementSibling; if (vu === ici) fermer(); guet.unobserve(b); b.querySelector('canvas').width = 0; b.remove();
        if (voisine) voisine.focus(); else { const t = $('.gal-table'); if (t) t.innerHTML = PLUS_RIEN; $('.gal-retour')?.focus(); }
      }
    };
    const RATE = { enregistrer: 'L’image n’a pas pu être enregistrée. Réessaie.', supprimer: 'Le dessin n’a pas pu être supprimé. Réessaie.' };
    conteneur.onclick = async e => {
      const b = e.target.closest('button'); if (!b || !conteneur.contains(b)) return;
      if (b.matches('.gal-retour')) { vider(conteneur); return retour(); }
      if (b.matches('.gal-feuille')) return voir(b);
      if (b.matches('.gal-fermer')) return fermer();
      const f = b.dataset.fait; if (!f || !vu) return;
      if (f === 'ouvrir') return gestes.ouvrir();
      try { await gestes[f](); } catch { sur(false); mot(RATE[f]); }
    };
    nettoie.set(conteneur, () => {
      guet.disconnect(); cancelAnimationFrame(raf); file.length = 0; fermer(); conteneur.onclick = null;
      for (const c of conteneur.querySelectorAll('canvas')) c.width = 0;                // iOS ne rend pas vite la mémoire des canvas
      conteneur.replaceChildren();
    });
  }

  const api = { rendre, vider };
  if (typeof module !== 'undefined') module.exports = api; else root.Galerie = api;
})(this);
