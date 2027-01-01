# Calque 2 : conception et contrats

**Demandes du client (mot pour mot, résumées) :**
1. Zoom à deux doigts, comme dans tous les logiciels de dessin.
2. Plus de pinceaux.
3. Le tracé n'est pas fluide.
4. Pinceaux de base au trait continu et lisse ; celui d'origine a une texture trouée.
5. À l'horizontale, vue différente : **l'écran entier est le papier**, HUD **transparent** en haut et en bas. Les outils sont en haut, comme des menus (je touche « Pinceaux », je choisis mon pinceau) ; en bas, le sous-menu de l'outil (les couleurs pour un pinceau).
6. La gomme ne marche que lorsque tous les traits sont tracés : elle doit marcher tout le temps.
7. La couleur peut se choisir d'elle-même selon ce qu'il y a sur le calque.
Et « bien plus d'ergonomie ».

**Interprétations retenues**
- Le papier n'a pas de bord : tout l'espace de dessin est blanc, et l'on peut dessiner partout. La page (w × h) ne sert qu'au cadrage de départ, aux vignettes et à l'export (page ∪ encre).
- La verticale garde son organisation (barres opaques rose en haut, trousse de crayons en bas), avec les mêmes nouveautés.
- Couleur **Auto**, active par défaut : en guidé, la couleur du trait à suivre ; en coloriage, celle de la zone du modèle sous le doigt ; sur une page blanche, celle de l'encre sous le doigt, sinon la dernière couleur. Choisir une couleur à la main quitte Auto ; toucher Auto y revient.
- Gomme : efface tout ce que l'enfant a fait, à tout moment. En guidé, un trait du modèle effacé à plus de la moitié est retiré et redevient « à refaire ». Une fois le modèle complet, les contours sont protégés par défaut (interrupteur « Garder les contours »).
- Gestes : deux doigts = zoom + déplacement ; toucher bref à deux doigts = annuler ; à trois doigts = rétablir ; pastille « 120 % » pour recentrer.
- Le HUD s'efface pendant qu'on trace, pour voir et dessiner dessous.

**Hors périmètre :** pot de peinture, calques multiples, rotation de la feuille, texte, compte, réseau.

**Contraintes.** HTML/CSS/JS sans dépendance ni compilation ; scripts classiques (`<script src>`), chacun exporte par `module.exports` si Node, sinon par un global. Cible : Safari iOS 17+ (iPhone et iPad, Apple Pencil), plus Chromium pour les tests. Textes en français simple, tutoiement, cibles tactiles ≥ 44 px, zones sûres (encoche) respectées, clair et sombre, `prefers-reduced-motion`. Commentaires de code en français, code concis comme l'existant. **Les dessins déjà enregistrés doivent s'ouvrir** (pas de changement de clé ni de version IndexedDB).

## Données
Un pas : `{ t, c, w, p, f?, o?, g?, n?, l? }`
- `t` : id de pinceau, `'gomme'` ou `'vide'`. Les anciens `'crayon'` et `'feutre'` restent valides. Un id inconnu se dessine comme `'stylo'`.
- `c` couleur hex ; `w` largeur en unités de page ; `p` `[x0,y0,x1,y1,…]` en unités de page (peut sortir de la page).
- `f` facultatif : un facteur de largeur par point (pression / vitesse), 2 décimales.
- `o` facultatif : opacité 0..1 du trait entier (défaut 1). Le trait ne fonce jamais en se recoupant.
- `g`, `n` : trait guidé et sa note (inchangé).
- `l: 1` sur une gomme : efface aussi les traits guidés. Sans `l` (anciens dessins) : n'efface que le coloriage.

## Contrats entre fichiers

### `engine.js` → global `Engine`
Garde tout l'existant (`score, stars, PASS, resample, Drawing, drawStroke, extendStroke, fit`) et ajoute :
- `BRUSHES` : `[{ id, name, min, max, size, hint }]` (largeurs en unités de page). Dans l'ordre : `stylo` Stylo (défaut : lisse, continu, bords nets, largeur constante), `pinceau` Pinceau (lisse, pleins et déliés selon pression/vitesse, bouts effilés), `feutre` Feutre (large, plein), `plume` Plume (calligraphie, bec incliné), `crayon` Crayon (grain de graphite fin, **trait continu, sans trous**), `pastel` Pastel (texture douce), `surligneur` Surligneur (transparent), `aquarelle` Aquarelle (transparente, bords doux), `aerographe` Aérographe (halo doux), `neon` Néon (cœur clair + halo coloré), `pointille` Pointillé (points ronds réguliers), `arcenciel` Arc-en-ciel (teinte qui avance le long du trait).
- `drawStroke(ctx, step)` : dessine un pas entier dans le repère courant. Déterministe : même pas ⇒ mêmes pixels (pas de `Math.random`).
- `Drawing` en plus : `lines()` → tableau indexé par `g` du trait guidé vivant (le dernier de ce `g`, s'il n'est pas effacé à ≥ 50 % de sa longueur par des gommes `l:1` postérieures) ; `next(total)` → premier `g` manquant, ou `-1` ; `guided` et `average` ne comptent que les vivants ; `bounds()` → `{x,y,w,h}` page ∪ encre (épaisseur comprise, gommes ignorées). Mettre en cache, invalidé à chaque changement de `steps`. Un trait guidé mort ou remplacé n'est pas dessiné du tout.
- `paint(ctx, drawing, m, which)` : efface `ctx` et y dessine une couche, `which` = `'ink'` (coloriage) ou `'lines'` (traits guidés vivants) ; `m = {k,x,y}` en pixels du canvas (`px = X*k + x`). Les gommes agissent sur `ink`, et sur `lines` seulement avec `l`.
- `createLive({ ink, lines, live })` (trois `<canvas>` de même taille) → `{ begin(step, m), extend(points), end(), cancel() }`. `extend` reçoit `[{x,y,pressure,t,type}]` en unités de page, lisse (filtre type One Euro / streamline léger, sans retard sensible), remplit `step.p` et `step.f`, et dessine **de façon incrémentale** : le coût par image ne doit pas croître avec la longueur du trait (segments stables ajoutés, seul le bout provisoire est refait dans un petit rectangle). Au plus un dessin par `requestAnimationFrame`. `end()` rattrape le dernier point réel, nettoie `live` et renvoie le `step` fini **sans** l'ajouter au dessin. `cancel()` nettoie. Pour la gomme, l'effet se voit en direct sur `ink` (et `lines` si `l`) ; après `cancel()` l'appelant repeint. Ce qu'on voit en traçant et ce qui reste après doivent être identiques à l'œil : pas de saut au lever du doigt.

### `view.js` → global `View`
`View.create(stage, h)` gère tous les pointeurs sur `stage`. Vue `v = {k,x,y}` en px CSS relatifs à `stage` : `écran = page*k + (x,y)`.
- `h.start(pt)` (renvoyer `false` refuse le trait), `h.move(pts)`, `h.end()`, `h.cancel()` ; `pt = {x,y,pressure,t,type}` en unités de page ; événements coalescés utilisés.
- `h.view(v, moving)` : à chaque changement ; `moving: true` pendant le geste, puis un dernier appel avec `false`.
- `h.undo()`, `h.redo()` : touchers brefs à 2 et 3 doigts.
- Méthodes : `setHome(rect, insets)` (rectangle de page à cadrer, marges `{top,right,bottom,left}` en px occupées par le HUD), `reset(animé)`, `zoomAt(facteur, x, y)`, `get v`, `get zoom` (k / k d'accueil), `get home` (est-on au cadrage d'accueil ?), `destroy()`.
- Règles : un doigt ou le stylet dessine. Un 2ᵉ doigt posé tôt (< 250 ms ou trait < ~12 px à l'écran) annule le trait et passe au zoom ; posé plus tard, il est ignoré (paume). Après un zoom, rien ne se dessine tant que tous les doigts ne sont pas levés. Le stylet a priorité sur la paume (règle des 2 s existante), et deux doigts zooment toujours quand le stylet ne trace pas. Souris/trackpad : molette = déplacer, ctrl+molette (pincement) = zoom. Zoom borné de 0,5× à 12× l'accueil ; la feuille ne peut pas se perdre hors de l'écran ; accrochage doux à l'accueil quand on relâche près de 1×. iOS : neutraliser défilement, zoom de page, loupe, double-toucher.

### `models.js` → global `MODELS`, et `couleurs.js` → global `Couleurs`
- Chaque modèle gagne `ink: [hex par trait]` et `zones: [[chemin, hex], …]` (repère 100×100, du fond vers l'avant, la dernière zone qui contient le point gagne). Chaque couleur vient de la palette.
- `Couleurs.PALETTE` : 24 `[nom, hex]`, en commençant par les 12 actuelles, dans le même ordre et avec les mêmes valeurs.
- `Couleurs.trait(model, i)` → hex ; `Couleurs.zone(model, x, y)` → hex ou `null` ; `Couleurs.encre(drawing, x, y)` → couleur du trait visible le plus haut sous ce point (unités de page, gommes et « vide » compris) ou `null`.

### `index.html`, `style.css`, `hud.js` → global `Hud`
`Hud.create(h)` construit menus et trousse, et ne connaît ni le dessin ni les gestes.
- `hud.set(état)` (fusion partielle) : `{ tool: 'pinceau'|'gomme'|'pipette', brush: id, size (0..1), opacity (0.1..1), color: hex, auto: bool, autoColor: hex, recent: [hex], hasModel, free, whole, ghost: 0|1|2, keepLines, canUndo, canRedo, canClear, status: texte, progress: 0..1|null, zoom: nombre, atHome: bool, drawing: bool }`.
- Rappels : `h.change(partiel)` (outil, pinceau, taille, opacité, couleur, auto, free, ghost, keepLines), `h.undo() h.redo() h.clear() h.finish() h.back() h.resetView()`.
- `hud.insets()` → `{top,right,bottom,left}` en px recouverts par le HUD sur `#stage` (0 à la verticale, où les barres sont à côté de la feuille).
- `hud.closeMenus()` ; un toucher sur la feuille ferme le menu ouvert sans dessiner (`hud.menuOpen`).
- **Identifiants à garder** (tests et app) : `home shelves install draw back undo redo clear finish statusText bar ghost guided free stage paper model ink live lines note tool size tray done result doneTitle doneText share resume other ask yes no toast`. `#paper` remplit `#stage` ; `#model`, `#ink`, `#live`, `#lines` remplissent `#paper`.
- **Vertical** : barre du haut ; bande d'état ; feuille ; en bas une ligne d'outils (bouton Pinceau qui montre le pinceau actuel et ouvre la grille, Gomme, Pipette, réglette d'épaisseur) et les crayons de couleur défilables, Auto en premier.
- **Horizontal** (`orientation: landscape`, téléphone, tablette et ordinateur) : `#stage` couvre tout l'écran ; HUD flottant transparent, sans bandeau plein ; en haut les menus Pinceaux, Gomme, Modèle, et annuler, rétablir, effacer, Terminer ; en bas le sous-menu de l'outil actif : pinceau ⇒ couleurs (Auto en premier) et épaisseur/opacité ; gomme ⇒ épaisseur et « Garder les contours ». Une grille de pinceaux s'ouvre sous le bouton Pinceaux, avec un échantillon réel de chaque pinceau (`Engine.drawStroke`).
- `drawing: true` ⇒ HUD presque invisible et non tactile, sans bouger la mise en page.

### `app.js`
Relie le tout : accueil, sauvegarde, modèle SVG, mode guidé et notes, couleur Auto, export (`bounds()`), préférences (pinceau, taille par pinceau, opacité) en `localStorage`. Les canvas ont la taille de `#stage` × min(3, dpr) : pendant un zoom, on les transforme en CSS ; à la fin du geste, on repeint net.

## Ajout du client (capture d'une appli de référence, « Prends exemple sur ça »)
Arrivé pendant la construction des modules : **à réaliser à l'étape d'assemblage**, et à contrôler à la relecture. On reprend les idées, pas les dessins, personnages ni textes. Ni adversaires ni barres de concurrents : le jeu reste en solo. Les outils restent en haut et les couleurs en bas à l'horizontale, comme le client l'a demandé.

1. **Loupe** (`loupe.js` → global `Loupe`, chargé avant `app.js`, ajouté à `sw.js`). Pendant un trait au doigt, un disque blanc d'environ 150 px (110 px sur petit écran), à ombre douce, montre la zone sous le doigt agrandie environ 2× : guide, encre déjà posée, trait en cours, et un petit point cerclé à l'endroit exact du tracé. Elle est dans le coin haut gauche, sous la barre du haut, et passe à droite dès que le doigt s'approche, sans sauter sans cesse d'un côté à l'autre (hystérésis). Elle apparaît après un court mouvement, pas sur un simple toucher, et disparaît au lever. Aussi pour la gomme. Pas avec le stylet ni la souris, où rien n'est caché. Réglage « Loupe » dans le menu Modèle / Options, actif par défaut et mémorisé, accessible aussi sur la page blanche. À la première apparition seulement, une courte bulle l'explique et dit où la désactiver. Coût par image faible et constant : copier un petit rectangle des canvas avec `drawImage`, et dessiner le guide au trait ; jamais repeindre le dessin.
2. **Guide en bande rayée.** Le trait à suivre est une bande large, de l'épaisseur du pinceau actuel (bornée pour que les petits détails, comme un œil, restent lisibles), à bouts ronds, faite de segments alternés clair / foncé dans une même teinte bleue, que le trait vient recouvrir. Le départ reste visible (pastille), et la bande se dessine dans l'ordre du tracé à l'apparition. Elle doit rester distincte de la couleur Auto choisie : si celle-ci est proche du bleu du guide, prendre une autre teinte de guide. Les traits suivants restent en gris fin.
3. **Progression.** Une vraie barre, épaisse et arrondie, qui se remplit en vert, et un compteur « 1/13 » en gros chiffres, à l'horizontale en haut (la barre s'étire dans la place libre) comme à la verticale. `#statusText` garde la phrase complète (« Trait 1 sur 13 ») pour les lecteurs d'écran et les tests. Les touches annuler et rétablir sont juste à côté du bouton retour.
4. **Trait très lisse et plein** : bouts ronds, bords nets, épaisseur franche par défaut pour le stylo, comme un gros feutre.

## Précisions ajoutées à la relecture
- **Coins.** Un point écrit deux fois de suite dans `p` marque un vrai coin : la courbe n'est pas adoucie à travers lui. `Saisie` (dans `engine.js`) les repère sur les positions brutes.
- **`createLive`** : `begin(step, m, loupe, haut)`, où `haut` place le trait au-dessus de `lines` dans la loupe ; `pose(ctx, step)` pose le pas rendu par `end()` sans le recalculer, avec le résultat de `drawStroke`.
- **Zoom d'un gros dessin.** `#loin`, sous `#ink`, montre le dessin entier en plus grossier autour de l'image nette pendant un geste : jamais de blanc. Le repeint net se fait par tranches dans `app.js`, même pendant un trait ; la gomme le fait attendre.
- **`View.create(stage, h, bord)`** : un doigt posé sur `bord` (barres, trousse) moins de 500 ms avant un autre sur la feuille compte pour le zoom.
- **Accueil du cadrage** : la boîte réelle des traits du modèle, et non plus son carré. Le repère des données (`place`) ne change pas.
- **Hud** : `bref`, état court pour les barres étroites. Depuis la gomme ou la pipette, le premier toucher sur Pinceaux rend le pinceau sans ouvrir le menu.
- **Couleurs** en variables CSS simples, sans `light-dark()`, que Safari ne connaît que depuis iOS 17.5.

## Version 3, après l'essai du client sur iPhone
- **Aucun trait n'est jamais retiré d'office.** En guidé, un trait du modèle se fait en plusieurs morceaux : `Drawing.suivi(g)` mesure ce qui est couvert (`part`), l'endroit où reprendre (`ou`) et la note (`n`). À 85 % il est fait ; gommé sous 70 %, il se complète. Un trait qui ne suit pas la bande devient un dessin à part. Cela remplace « retiré et redevient à refaire » plus haut, ainsi que `score` et `PASS`. Le pas qui achève un trait porte `m: 1`.
- **Lissage** : `Saisie` efface les tremblements sans rétrécir les courbes, garde les vrais coins et les petites boucles. Réglette « Lissage du trait » (`lissage`, 0..1, 0,6 par défaut). `createLive().begin(step, m, { loupe, haut, force })`.
- **Gros dessins** : après un zoom, une image à demi-définition précède l'image nette ; annuler avant qu'elle soit nette ne refait que l'endroit touché.
