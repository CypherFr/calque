# Calque

Un jeu de dessin pour iPhone et iPad, en solo et sans pub. On choisit un modèle, on repasse dessus trait par trait, chaque trait est noté, puis on colorie. La couleur se choisit toute seule, ou dans la trousse.

**Les gestes :** deux doigts pour zoomer et déplacer, un toucher à deux doigts pour annuler, à trois doigts pour rétablir. À l'horizontale, tout l'écran devient la feuille.

**Installer sur iPhone :** ouvrir https://cypherfr.github.io/calque/ dans Safari, toucher Partager, puis « Sur l'écran d'accueil ».

Les dessins restent sur l'appareil : rien n'est envoyé.

## Développer

HTML, CSS et JavaScript, sans dépendance ni compilation.

- `engine.js` : traits, douze pinceaux, tracé en direct, annulation, notation
- `models.js` : les 20 modèles, leurs couleurs et leurs zones
- `couleurs.js` : la palette et la couleur automatique
- `view.js` : zoom et déplacement à deux doigts, touchers brefs, priorité au stylet
- `hud.js` : menus, réglettes et trousse, à la verticale comme à l'horizontale
- `loupe.js` : le disque qui montre ce que le doigt cache
- `app.js` : relie le tout ; accueil, mode guidé, sauvegarde, export
- Conception et contrats entre fichiers : `docs/`
- Tests : `node --test tests/*.test.js`, et `node tests/e2e.js [dossier de captures] [parcours…]` (demande Playwright ; les parcours tournent en parallèle, environ une minute et demie)
- À chaque mise en ligne, changer `VERSION` dans `sw.js` pour que les appareils reçoivent la nouvelle version.

Police Playwrite France Moderne, licence OFL (`playwrite-OFL.txt`).
