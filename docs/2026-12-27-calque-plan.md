# Calque : plan

| Fichier | Rôle |
|---|---|
| `engine.js` | Dessin (traits, annuler, rétablir, effacer, sérialiser) et tracé sur canvas |
| `models.js` | Les 20 modèles, en chemins SVG 100×100 |
| `app.js` | Écrans, gestes, sauvegarde, partage |
| `index.html`, `style.css`, `sw.js`, `manifest.json` | Page, habillage, hors-ligne, installation |

1. Moteur, testé par `node --test tests/`
2. Modèles, vérifiés à l'œil sur une planche
3. Écrans et gestes, testés par `node tests/e2e.js` (Chromium, gabarit iPhone)
4. Installation et hors-ligne, testés dans le même script

**Cas à couvrir :** point simple sans glisser ; deuxième doigt ou paume pendant un trait ; geste interrompu par iOS ;
rotation en cours de dessin ; annuler après « tout effacer » ; fermeture puis réouverture ; stockage indisponible.
