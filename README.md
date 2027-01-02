# Calque

Un jeu de dessin pour iPhone et iPad, en solo et sans pub. On choisit un des 36 modèles, du cœur tout simple au tableau Expert de 60 formes, ou on en tire un de sa propre image, et on colorie chaque forme : elle s'affiche en damier, on la remplit au pinceau ou au seau, et la suivante se pose par-dessus. Le grand fond d'un tableau est rempli d'avance. À la fin, des étoiles, puis on ajoute ses ombres et ses détails. La page blanche et le mode Libre laissent dessiner sans modèle.

Le jeu se joue **à l'horizontale**. Les outils sont dans la colonne de gauche : menu, couleur, épaisseur, pinceaux, gomme, pot de peinture, calques.

- **Couleur :** elle se choisit toute seule (Auto), dans la palette, ou avec la pipette.
- **Pot de peinture :** on trace d'abord le contour, puis un toucher remplit l'intérieur. Un petit trou dans le trait ne le fait pas déborder.
- **Calques :** jusqu'à cinq, pour dessiner au-dessus ou au-dessous sans abîmer le reste. La gomme n'agit que sur le calque choisi. Un calque supprimé revient avec Annuler.
- **Gestes :** deux doigts pour zoomer, déplacer et tourner la page, un toucher à deux doigts pour annuler, à trois doigts pour rétablir.
- **Mes dessins :** sur l'accueil, pour revoir, continuer, enregistrer ou supprimer ses dessins.
- **Importer une image :** une photo ou une capture d'écran devient un modèle en formes, sans quitter l'appareil. « Supprimer ce modèle » est dans le menu de l'écran de dessin.
- **Pause :** musique et bruitages avec leur volume, taille des boutons, loupe au doigt ou au stylet. « Ma musique » ouvre son appli de musique et coupe celle du jeu.
- **Pièces et boutique :** finir un modèle rapporte des pièces selon les étoiles et le niveau ; elles achètent des pinceaux spéciaux, qu'on essaie avant.
- **Pages blanches :** autant qu'on veut, gardées dans « Mes dessins ».

**Installer sur iPhone :** ouvrir https://cypherfr.github.io/calque/ dans Safari, toucher Partager, puis « Sur l'écran d'accueil ».

Les dessins restent sur l'appareil : rien n'est envoyé.

## Développer

HTML, CSS et JavaScript, sans dépendance ni compilation.

- `engine.js` : pas et calques d'un dessin, douze pinceaux, tracé en direct, annulation, suivi du modèle et notation
- `models.js` : les 36 modèles, en formes pleines empilées
- `couleurs.js` : la palette et la couleur automatique
- `pot.js` : la zone que remplit le pot de peinture
- `view.js` : zoom et déplacement à deux doigts, touchers brefs, priorité au stylet
- `hud.js` : colonne d'outils, panneaux, réglettes et crayons
- `loupe.js` : le disque qui montre ce que le doigt cache
- `sons.js`, `fete.js`, `galerie.js`, `recompenses.css` : bruits de crayon et mélodies, éclats et confettis, « Mes dessins »
- `accueil.js`, `accueil.css` : l'accueil, ses catégories et la carte « Continuer »
- `importer.js`, `importer.css` : une image en formes à suivre, calculée dans un Worker
- `app.js` : relie le tout ; mode guidé, sauvegarde, export
- `sw.js` : le jeu hors ligne ; il liste tous les fichiers de la page
- Conception et contrats entre fichiers : `docs/`
- Tests : `node --test tests/*.test.js`, et `node tests/e2e.js [dossier de captures] [parcours…]` (demande Playwright ; les parcours tournent en parallèle, deux à trois minutes)
- À chaque mise en ligne, changer `VERSION` dans `sw.js` pour que les appareils reçoivent la nouvelle version.

Police Playwrite France Moderne, licence OFL (`playwrite-OFL.txt`).
