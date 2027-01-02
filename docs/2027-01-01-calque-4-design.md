# Calque 4 : formes pleines, calques, pot de peinture, sons et galerie

Suite de `2027-01-01-calque-2-design.md` (mêmes contraintes : HTML/CSS/JS sans dépendance, Safari iOS 17+, français simple, cibles ≥ 44 px, commentaires en français, code concis, **dessins déjà enregistrés toujours lisibles**, pas de nouvelle clé ni version IndexedDB).

## Ce que le client a dit et choisi
- « Au lieu de tout dessiner avec des traits, on peut le faire avec des formes qu'on remplit et quand ça se superpose ça fait un dessin. »
- Formes : **on suit le contour, et dès qu'il est fermé la forme se remplit toute seule** ; la suivante se pose par-dessus.
- **Les 20 modèles passent en formes** ; les petits détails (moustaches, bouche) restent des traits.
- Aide à suivre la ligne : **un peu** (attraction douce près de la ligne).
- À ajouter aussi : plus de modèles, modèles plus beaux, calques et pot de peinture, sons et récompenses (bruits de crayon, animation de fin, galerie).
- Rappel de ses retours : **ne jamais supprimer un trait à sa place** ; il aime les traits lisses ; il joue surtout à l'horizontale sur iPhone ; référence : ArtWorkout, sans adversaires.

## 1. Modèles (`models.js`)
`MODELS = [{ id, name, niveau: 1|2|3, el: [{ f?, c?, d, w? }], strokes, ink, avant? }]`
- `el` : du fond vers l'avant. `f` = forme remplie (chemin fermé, un seul M), sinon trait de couleur `c` et de largeur `w` (2,2 par défaut), en unités du modèle (0..100).
- `strokes = el.map(e => e.d)`, `ink = el.map(e => e.f || e.c)` pour le reste du code. `zones` disparaît : la zone sous le doigt est la dernière forme qui la contient.
- `avant` : nombre de traits de l'ancien modèle de même id (coeur 2, chat 13…, à relever dans la version git actuelle).
- 30 modèles : les 20 ids existants refaits, et 10 nouveaux. Rangés sur l'accueil par niveau.

## 2. Dessins anciens et nouveaux
- Un pas guidé nouveau porte `v: 2`. `drawing.ancien` (en cache) : un pas guidé visible n'a pas `v: 2`. Un dessin ancien s'affiche comme avant (coloriage dessous, traits guidés dessus), s'ouvre sans guide ni modèle, se continue en dessin libre, garde ses étoiles (`guided.length >= avant`). Après « Tout effacer », le modèle en formes reprend.
- Un dessin nouveau est **à plat** : tous les pas d'un calque se superposent dans l'ordre, sans la séparation `ink` / `lines`.
- Forme terminée : le pas qui l'achève porte `n`, `m: 1` et `r`, les contours à remplir (`r: [[x0,y0,…], …]`, unités de page, règle evenodd). `drawStroke` remplit `r` de `c`, puis trace le trait par-dessus. `r` est déduit de l'encre de l'enfant : chaque point du guide est ramené sur l'encre la plus proche si elle est dans la tolérance, sinon il reste sur le guide, et le décalage est adouci ; cela marche donc en plusieurs morceaux et dans les deux sens. Annuler retire le remplissage avec ce pas.
- En guidé, l'épaisseur vient du modèle (contour fin ≈ 1,6 pour une forme, `w` pour un trait), multipliée par (épaisseur choisie / épaisseur par défaut du pinceau), et la bande a exactement cette épaisseur.
- La bande et les contours gris des formes à venir se voient **au-dessus** des formes déjà remplies et restent lisibles sur toutes les couleurs (liseré clair) ; le trait en cours passe au-dessus de la bande ; la partie déjà couverte de la bande disparaît. La loupe montre le même empilement.
- Gomme : porte `l: 1` tant que le modèle n'est pas fini ; une fois fini, elle efface l'encre sans rouvrir le modèle. « Garder les contours » ne sert plus que pour un dessin ancien.
- Couleur Auto : en guidé, celle de l'élément ; modèle fini, une nuance plus foncée de la forme touchée, pour ombrer.
- Accueil : un modèle pas commencé montre son illustration finie, en couleurs ; commencé, son avancement et le reste en gris clair.

## 3. Aide au tracé
`createLive().begin(step, m, { …, aimant })` : `aimant(x, y)` rend le point attiré. En guidé : vers le point le plus proche du guide, seulement en travers (jamais le long), d'environ moitié quand il est tout près et de rien au-delà de la tolérance, sans à-coup. Option « Aide au tracé » (active par défaut, mémorisée) à côté de la loupe et du lissage. Jamais en libre.

## 4. Calques et pot de peinture
- `step.k` : numéro du calque (absent = 0). `drawing.calques` : `[{ id, vu }]` du bas vers le haut, enregistré ; absent = un seul calque. Jusqu'à 5. Une gomme n'agit que sur son calque. Ajouter, choisir, cacher, monter/descendre, supprimer (avec retour possible par Annuler). Le modèle guidé se fait sur le calque 0 : suivre un guide y ramène.
- Affichage en trois canvas au plus, quel que soit le nombre de calques : dessous, actif, dessus. Mêmes performances qu'avant (tracé incrémental, zoom, annulation : voir `Pile` dans `app.js`).
- Interface : bouton « Calques » qui ouvre un menu avec vignettes ; à l'horizontale avec les autres menus du haut, à la verticale avec les outils. Un seul calque au départ ; le menu reste simple pour un enfant.
- Pot : outil à côté de la gomme. Un toucher remplit la zone d'un seul tenant sous le doigt (d'après ce qu'on voit, tous calques), jusqu'aux traits et au bord de la feuille visible, en passant un peu sous les traits pour ne pas laisser de liseré, et en ignorant les trous de moins de ~4 px d'écran. Le résultat est un pas vectoriel `{ t: 'pot', c, r, k }`, net à tout zoom, annulable. Moins de 150 ms sur iPhone.

## 5. Sons et récompenses (`sons.js` → `Sons`, `fete.js` → `Fete`, `galerie.js` → `Galerie`)
- `Sons.create()` → `{ actif (get/set), trace(vitesse 0..1, pinceau), silence(), forme(), fini(etoiles), clic() }`. Tout est synthétisé par Web Audio, aucun fichier. Bruit de crayon doux qui suit la vitesse ; petite note à chaque forme remplie, qui monte au fil du modèle ; courte mélodie à la fin. Le son démarre au premier toucher (règle iOS), se tait en arrière-plan. Option « Sons », active par défaut, mémorisée.
- `Fete.forme(stage, { x, y, couleur })` : petit éclat discret quand une forme se remplit (400 ms au plus, n'empêche jamais de dessiner). `Fete.fini(conteneur, etoiles)` : étoiles et confettis de papier. Respecte `prefers-reduced-motion`.
- `Galerie.rendre(conteneur, dessins, ouvrir)` : « Mes dessins », tous les dessins commencés ou finis, en grand, avec nom, étoiles, et au toucher : continuer, enregistrer l'image, supprimer (avec confirmation). Accessible depuis l'accueil par un bouton, absente tant qu'il n'y a aucun dessin.
- Seuls `sons.js`, `fete.js`, `galerie.js` et `recompenses.css` sont écrits à l'étape 1 ; l'assemblage les branche.

## 6. Un seul format : l'horizontale (décision du client, captures d'ArtWorkout à l'appui ; à faire à l'assemblage, prioritaire)
« ArtWorkout est forcé à l'horizontale, ce serait peut-être mieux de faire pareil. » L'organisation verticale disparaît : code, styles et tests propres à la verticale sont retirés, ce qui simplifie tout. On reprend l'ergonomie, jamais les visuels, personnages ou barres d'adversaires.
- **Téléphone debout** (portrait et largeur < 600 px) : iOS ne permet pas à une page web de bloquer l'orientation. Un écran simple, avec un dessin de téléphone qui pivote, dit « Tourne ton téléphone », et en petit « Rien ne bouge ? Désactive le verrouillage de l'orientation dans le centre de contrôle. » Il couvre l'accueil comme le dessin, ne perd rien (un trait en cours est gardé) et s'en va dès qu'on tourne. Essayer `screen.orientation.lock('landscape')` là où il existe, et `"orientation": "landscape"` dans le manifeste. Un iPad debout a la place : il garde l'organisation horizontale, sans cet écran.
- **Écran de dessin** : la largeur abonde, la hauteur manque. Le papier remplit l'écran. **Colonne d'outils flottante à gauche**, du haut vers le bas : menu (retour, Guidé / Libre, options, tout effacer, terminer), pastille de la couleur actuelle (ouvre les couleurs, Auto en premier, pipette dedans), réglette d'épaisseur verticale, pinceau actuel (ouvre les pinceaux et l'opacité), gomme, pot, calques. Les panneaux s'ouvrent à droite de la colonne. Pastilles de 44 px ; à 667×375 et 568×320, tout tient sans défiler (regrouper si besoin).
- **En haut, une ligne légère** à droite de la colonne : annuler, rétablir, barre de progression verte qui s'étire, compteur « 3/20 ». Terminer s'y montre aussi dès que le modèle est fini, sur la page blanche et en libre.
- **En bas, rien en guidé avec Auto** : le modèle profite de toute la hauteur. En libre, sur la page blanche, ou modèle fini, la rangée de crayons de couleur revient en bas, comme le client l'avait demandé, transparente.
- `hud.insets()` suit : marge à gauche surtout, peu en haut, et en bas seulement quand les crayons sont là. La loupe se place à droite de la colonne, et passe de l'autre côté si le doigt approche.
- But mesurable : à 844×390, un modèle guidé occupe au moins 80 % de la hauteur de l'écran.
- **Forme à remplir** : en plus de la bande à suivre sur son contour, l'intérieur de la forme en cours est montré en damier clair / foncé de la teinte du guide, à demi transparent, pour qu'on voie d'un coup d'œil ce qui va se remplir. Le damier disparaît quand la forme se remplit.

## 7. Nouvel accueil et mode Expert
Fait. Contrat :
- `accueil.js` et `accueil.css` : `#home` ne garde que `#install` ; `accueil.css` après `style.css` et `recompenses.css`, `accueil.js` avant `app.js`, les deux dans `sw.js`. `showHome()` appelle `Accueil.rendre($('home'), { modeles, etat, peindre, dernier, nbDessins, ouvrir, galerie, importer })` après `show('home')` ; `openDrawing` et l'ouverture de la galerie appellent `Accueil.vider($('home'))`. `etat(id)` : `null` sans dessin, sinon `{ commence: true, part, fini, etoiles, reussite: d.average, date }`. `peindre` reprend la branche « commencé » de `thumb`. `dernier` est à mémoriser par `app.js`. Deviennent inutiles : `shelves`, `illustre`, `thumb`, `$('shelves').onclick`, le bloc « Accueil » de `style.css` (sauf `h1 svg`, `h1 text`, `.dash`, `.full`, `@keyframes trace`) et `#mesDessins` de `recompenses.css`.
- Six modèles Expert (niveau 4, fond plein, 60 formes) sont dans `models.js`.
- `importer.js` et `importer.css` : `Importer.ouvrir({ fini(modele), annule() })`. Le modèle rendu est enregistré avec les dessins, dans le même magasin IndexedDB, sous la clé `modele:<id>`, et s'ajoute aux modèles au démarrage ; supprimer un modèle importé supprime aussi son dessin, après confirmation.

## 8. Décisions prises à la relecture
- **Écart permis au doigt** : au moins 14 px d'écran, quelle que soit la taille de l'élément, et moitié plus après deux essais manqués. Le pas le garde (`e`, en unités de page) pour que le dessin soit jugé pareil à la réouverture. Pour les éléments courts, un décalage constant du doigt est compensé avant de comparer l'encre au guide (`apparie`) ; le remplissage suit l'encre, pas le guide.
- **Forme suivante** : si l'on est zoomé et qu'elle ne se voit pas en entier, la vue s'y déplace (`View.montre`), au même zoom si elle y tient, sinon juste assez réduit.
- **Dernière forme** : étoiles, mélodie et quelques confettis sur la feuille (`Fete.acheve`), sans note chiffrée ; le trait suivant les range. Les confettis complets restent pour Terminer.
- **Forme refaite** : `h` copie tout ce qui était posé au-dessus (formes, traits libres, pots), chaque copie avec les gommes passées sur elle (`z`).
- **Calque ajouté depuis le guide** : le pas porte `libre: 1` ; l'annuler ramène au guide, le rétablir en sort.
- **Gros dessin** : quand le contenu des couches change sans que la vue bouge (`refait`), le repeint se fait en tâche de fond ; un trait ou le pot l'achève d'abord à demi-définition (`vite`).
- **Grand fond** (demande du client) : si le premier élément est un grand rectangle sous tous les autres (les six tableaux Expert, le paysage, la plupart des images importées), il est rempli d'avance (`Drawing.fond`). Ce n'est pas un pas : ni Annuler ni « Tout effacer » ne l'enlèvent, il ne compte pas dans la note et n'est pas enregistré. Une feuille prise en Libre dès le début s'en passe ; un fond déjà suivi à la main est gardé.
- **Pas de contours à l'avance** (demande du client, qui prime sur la section 2) : en guidé, on ne voit que la forme à faire ; on la remplit, la suivante se pose dessus, et le dessin se découvre peu à peu. Son damier est de la couleur qu'elle va prendre. En libre, les contours gris restent, pour avoir de quoi décalquer.

## 9. Petits détails (retours du client sur l'import)
- **Gros plans à l'import** : réduite à 420 px, l'image ne laisse qu'une trentaine de pixels à un œil. `reperes` cherche donc les petites taches chargées au milieu d'une couleur unie (yeux, bouche), `gros` les redécoupe de près dans l'image d'origine, et `bouche` les efface avant le calcul des grandes formes, qui passent dessous. `traitsDuVisage` reprend ensuite nez, bouche et taches de rousseur. Les lignes sont de vrais traits (`{ c, d, w }`), plus des formes gonflées. Un modèle importé ainsi porte `v: 2` ; les anciens restent tels quels.
- **La vue s'approche** (niveau Expert et imports) : un élément de moins de 62 px à l'écran est centré et agrandi à l'un de quatre crans (`approche`), puis la vue revient pour les grandes formes. L'épaisseur du trait, la bande et le damier suivent la taille de l'élément (`finesse`, `bandOf`).
- **Loupe** : 1,1 fois plus grande, et là dès que le doigt se pose.
- **iOS** : toucher deux fois n'agrandit jamais la page (`touch-action` partout, et un garde-fou dans `app.js`).

## 10. Colorier au lieu de suivre (demande du client, qui prime sur les sections 1 à 3)
- Une forme à faire s'affiche en entier, en damier de deux bleus (une autre teinte s'ils se confondent avec la couleur à mettre ou celle du dessous), sans contour. **Rien ne se remplit tout seul** : on la colorie avec n'importe quel pinceau, ou d'un toucher avec le seau.
- « Rester dans la forme » (menu, activé d'office) : le pas porte `i`, le numéro de l'élément, et son bord (`Engine.BORD`, `bordDe`) est déduit du modèle, jamais enregistré. Coupé, la couleur peut déborder et la note en tient compte.
- `surface` découpe la forme en 420 cases environ, `colorie` mesure celles qui sont couvertes. Finie à 90 % ; les miettes qui restent prennent la couleur du dernier trait (`q`).
- Le pinceau a la taille de la forme (`large`), et au moins 24 px à l'écran. Les lignes (`c`) se suivent toujours, en rayures.
- Les dessins des versions 4 à 7 (`r` : rempli d'office) restent finis tels quels.

## 11. Tourner la feuille
- Deux doigts qui pivotent de plus de 9° tournent la feuille autour d'eux, en même temps qu'ils zooment et déplacent. C'est `#paper` qui est incliné en CSS ; le moteur, l'app et le noyau de la vue restent dans le repère droit de la feuille. `View.scene` et `View.feuille` passent de l'un à l'autre (`onScreen` pour la loupe, les mots et les fêtes ; `surFeuille` pour les canvas).
- Au lever, la feuille prend la taille qui couvre la scène à cet angle (`calc.etendue`), et l'app repeint (`tourne`). À moins de 7° d'un quart de tour, elle s'y cale. Le bouton de recadrage la redresse ; `rentre` recadre sans la redresser. Un dessin s'ouvre toujours droit.

## 12. Pause
- Le premier bouton de la colonne ouvre la page Pause (`#menu`, au milieu, dessin assombri) : à gauche ce qu'on fait du dessin, à droite les réglages. Musique et bruitages ont chacun un interrupteur et un volume ; la loupe se règle à part pour le doigt et pour le stylet (coupée d'office au stylet).
- `musique.js` compose une boîte à musique lente dans le ton des bruitages ; `mesure(n)` est déterministe. Elle a son propre contexte audio et s'arrête tout à fait quand on la coupe ou que l'appli passe derrière.
- Taille des boutons : `--hud`, de 0,8 à 1,4 fois, appliquée par `transform` à la colonne, à la ligne du haut et aux crayons ; bornée pour que la colonne tienne en hauteur. Quand la place manque, Calques passe dans la ligne du haut.
- **Ma musique** : le client voulait relier Spotify ; sa politique pour développeurs interdit toute intégration dans un jeu (« do not create a game »). Le bouton ouvre donc seulement l'appli choisie (Spotify, Apple Music, Podcasts, Deezer, YouTube Music) et coupe la musique du jeu. Le son continue dessous, car nos contextes audio sont en mode « ambient ». Aucun compte, aucune donnée.

## 13. Pièces, boutique, pages blanches
- Gain : étoiles × 10 × niveau, la différence si l'on fait mieux, un quart après « Tout effacer » et un modèle refait. Les modèles déjà finis sont payés à l'ouverture. La bourse est dans `prefs.bourse`, avec un double dans IndexedDB (clé `bourse`).
- `pinceaux.js` ajoute les pinceaux à vendre au moteur (`Engine.ajoute`) ; pour colorier une forme, le pas porte `u: 1` et le motif ne laisse pas de trou. `boutique.js` ne connaît que ce qu'on lui donne.
- « Page blanche » ouvre une page neuve (`page`, `page-2`…) ; les autres sont dans « Mes dessins ».

## 14. Dépasser (demande du client, qui prime sur la section 10)
- « J'aime pas du tout le truc où on peut pas dépasser » : la couleur dépasse librement, rien n'est coupé ni retiré. Le réglage qui bloquait au bord a été supprimé à sa demande ; `BORD` ne sert plus qu'aux dessins des versions 8 à 12.
- La note vient de ce qui dépasse vraiment (`deborde`, en parts de la forme) ; un petit débord ne coûte rien.
- Le pinceau est assez fin pour suivre un bord, et fait au moins 16 px à l'écran. Tant qu'on suit un modèle, le cadrage ne tient compte que de lui.

## 15. Le seau demande un contour (demande du client)
- En guidé, le seau ne remplit que l'intérieur d'un contour tracé à la main sur la forme (`Drawing.tour` : au moins 88 % du tour, pas de trou de plus de 6 %). `remplit` dessine ces traits à part et remplit ce qu'ils entourent (`Pot.zone` avec `clos`) : la couleur va jusqu'au trait, un peu dedans ou un peu dehors, et au fond des coins. Sans contour, le jeu le dit et rend le pinceau.
- En libre sur un modèle, la zone doit aussi être fermée par son propre trait. Sur une page blanche, le seau peut encore peindre le fond.
- Les miettes comblées à la fin ne sortent plus de la forme (`q.r`).

## 16. Toujours à l'horizontale (demande du client ; remplace l'écran « Tourne ton téléphone »)
- iOS ne laisse pas un site bloquer la rotation. Sur un téléphone debout (ou à la rotation verrouillée), `index.html` passe à `couche.html`, qui montre le jeu dans un `iframe` de même origine tourné d'un quart de tour : tailles, doigts, styles et requêtes média y sont ceux d'un écran large, sans rien changer au jeu. On y reste ensuite, même si l'écran tourne.
- Les marges de l'encoche sont passées au cadre (`--sh`, `--sd`, `--sb`, `--sg`, avec `env()` par défaut). Le sens (`calque-sens`) se retourne par un bouton, proposé une fois puis rangé dans la pause.

## 17. Fluidité, cadre, pinceaux fins, bruit
- Mesures (processeur ralenti 4 fois, sans carte graphique, tableau Expert à 192 traits) : 27 → 17 ms par image en traçant avec la loupe, 27 → 17 ms en zoomant, 130-430 → moins de 60 ms au lever du doigt. `colorie` garde son résultat par forme et ne note que sur demande ; la loupe recopie un damier préparé (`voile`) ; pendant un geste, le damier et le cadre sont déplacés en CSS ; canvas à 2 pixels par point au plus.
- Autour d'un tableau (modèles à grand fond), rien ne se peint : `Drawing.limite`, et un papier par-dessus (`#hors`).
- La réglette descend à quelques pixels d'écran quelle que soit la forme. Le frottement du pinceau est un bruit brun, grave et bien plus bas.

## 18. Rien ne se fait à la place du joueur (demande du client)
- Une forme n'est finie que lorsqu'elle est couverte en entier (trame de 2 500 cases au lieu de 420) ; une ligne, à 97 %. Plus aucune miette n'est comblée d'office (`s.q` ne sert plus qu'aux dessins déjà faits).
- « Suivant » apparaît en haut dès que la forme est entamée, et passe au vert à 96 %. Il pose un pas `{ t: 'suite', a: part }` : il ne dessine rien, s'annule comme un trait, et la note tient compte du blanc laissé.

## 19. Loupe, zoom profond, taille du pinceau, stylet et main
- **Loupe** : `grossit(vue, trait, d)`. Plus la page est zoomée, moins elle grossit, et le trait n'y prend jamais plus de la moitié du disque.
- **Lissage** : de nouveau celui de la v4 sur les formes (il avait été divisé jusqu'à trois en v8).
- **De près** (jusqu'à 4000 %) : le damier est un canvas limité à l'écran (`#voile`, `damier()`) et non plus un SVG masqué ; rien n'est repeint en route au-delà de 400 % ; 1,4 pixel par point au-delà de 800 %.
- **Réglette** (`calibre`) : au milieu, l'épaisseur qui convient à la forme ; en haut, presque la forme entière ; en bas, 1,5 px à l'écran. `modele(i)` : le pinceau garde sa taille d'une forme à l'autre, sauf si elle est deux fois plus petite ou 2,5 fois plus grosse. La ligne à suivre a toujours l'épaisseur du modèle.
- **Stylet et main** (`view.js`) : pendant un trait, le 2e contact attend qu'on sache ce que c'est ; il ne zoome que s'il bouge vraiment. Une main déjà posée, un gros contact, ou tout toucher moins de 0,5 s après le stylet ne zoome ni n'annule. Marche aussi pour un stylet en mousse, que l'écran voit comme un doigt. Si le système coupe le stylet encore posé, le trait reprend.

## 20. Pointes arrondies, pinceau plus fin (demande du client)
- `pointes.js`, chargé après `models.js` : 420 bouts pointus arrondis dans 25 modèles, sans changer ni l'ordre ni le nombre des éléments. Un dessin neuf les prend (`mv: 2`), un dessin commencé avant garde les anciennes formes (`epoque()` dans `app.js`).
- La réglette descend à 0,6 px d'écran.
