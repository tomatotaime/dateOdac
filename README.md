# Au Même Moment dans le Monde (version compétitive)

Ouvrez `index.html` par double-clic. Une connexion Internet est nécessaire pour Tailwind et les polices.

| Fichier | Rôle |
|---|---|
| `index.html`, `app.js` | écrans et déroulement |
| `moteur.js` | tirage, Elo, codes de défi, analyse des erreurs |
| `depot.js` | comptes, classement, stockage local |
| `monde.js`, `carte.js` | cartes SVG, globe, cartes à collectionner |
| `donnees/niveau-1..5.json` | les 1000 questions, par niveau de difficulté |
| `donnees/niveau-1..5.js` | les mêmes lots, chargés par le jeu (évite un serveur local) |
| `data/*.txt` | événements sources, un par ligne ; `regions.txt` contient les coordonnées |
| `build.mjs`, `validate.mjs` | assemblage et contrôle de la base |

Modifier la base : éditez `data/*.txt`, puis `node build.mjs && node validate.mjs`.
Changer la base change aussi les séries : les codes de défi déjà envoyés ne donneront plus les mêmes questions.

## Elo
Chance estimée = 25 % + 75 % / (1 + 10^((cote − elo) / 400)), avec les cotes 800, 1000, 1200, 1450 et 1700 (niveaux 1 à 5).
Gain = 36 × (1 − chance), perte = 36 × chance. La mise multiplie le gain par 1,5 et la perte par 2.

## Passer en ligne
Écrivez une classe avec les mêmes méthodes que `DepotLocal` (`session`, `connecter`, `renommer`, `enregistrer`, `deconnecter`, `classement`)
et changez la dernière ligne de `depot.js`. Il faudra aussi une vraie authentification et un calcul de l'Elo côté serveur : ici, un pseudo n'a pas de mot de passe et les scores sont modifiables par le joueur.
