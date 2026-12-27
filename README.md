# Calque

Un jeu de dessin pour iPhone et iPad, en solo et sans pub. On choisit un modèle, on repasse dessus trait par trait, chaque trait est noté, puis on colorie.

**Installer sur iPhone :** ouvrir https://cypherfr.github.io/calque/ dans Safari, toucher Partager, puis « Sur l'écran d'accueil ».

Les dessins restent sur l'appareil : rien n'est envoyé.

## Développer

HTML, CSS et JavaScript, sans dépendance ni compilation.

- `engine.js` : traits, annulation, notation
- `models.js` : les 20 modèles
- `app.js` : écrans, gestes, sauvegarde
- Tests : `node --test tests/engine.test.js tests/models.test.js`, et `node tests/e2e.js` (demande Playwright)
- À chaque mise en ligne, changer `VERSION` dans `sw.js` pour que les appareils reçoivent la nouvelle version.

Police Playwrite France Moderne, licence OFL (`playwrite-OFL.txt`).
