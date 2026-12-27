# Calque : conception

**But.** Un jeu de dessin pour iPhone, sans pub : on choisit un modèle, on repasse dessus, on garde le dessin.

**Décidé par le client :** page blanche + modèle affiché dessus ; sans pub ; appli web.
**Proposé et non contesté :** calque gris clair (et non quadrillage), 20 modèles + page blanche, crayon / feutre / gomme,
12 couleurs, 4 épaisseurs, annuler / rétablir, tout effacer avec confirmation, modèle visible / estompé / masqué,
écran final sans le modèle, enregistrement automatique, hors ligne.
**Exclus :** pub, compte, achat, suivi, chrono, jeu avec d'autres personnes.

**Révision après la référence du client (« un peu comme ArtWorkout, mais pas en duo avec un inconnu ») :**
- Mode **Guidé** par défaut : le modèle se dessine trait par trait. Le trait à suivre est en bleu, les suivants en gris.
- Chaque trait est noté sur 100. Sous 40, il ne compte pas et on recommence. Annuler permet de refaire un trait.
- À la fin : moyenne et 1 à 3 étoiles, puis coloriage libre, sous les contours pour ne pas les recouvrir.
- Mode **Libre** à tout moment, sans note.
- Tout est débloqué : les verrous et l'absence de correction sont les reproches faits à ArtWorkout.

**Approches.** Appli web installable (retenue : ni Mac ni frais, testable ici ; pas d'App Store) ; appli native SwiftUI
(App Store, mais Mac + Xcode + 99 $/an).

**Choix techniques.** HTML/CSS/JS sans dépendance ni compilation. Les traits sont des vecteurs (page logique de 1000 de large),
donc nets à toute taille et annulables. Un dessin conservé par modèle, dans IndexedDB. Service worker pour le hors-ligne.
Pas d'historique de navigation : le balayage depuis le bord gauche ne doit pas faire quitter un dessin.
