# Simulateur 4D

Application web pour explorer des formes de 4 à 8 dimensions, en projection ou en coupe.
TypeScript, Vite et Three.js, sans backend.

## Lancer l'application

```
npm install
npm run dev
```

Puis ouvrir http://localhost:5173/. Pour tester sur un téléphone du même réseau :
`npm run dev -- --host`.

| Commande | Effet |
|---|---|
| `npm test` | Tests unitaires des maths (Vitest) |
| `npm run build` | Vérification des types et version de production dans `dist/` |
| `npm run preview` | Sert la version de production en local |

## Formes

| Forme | Dimensions |
|---|---|
| Hypercube (tesseract en 4D) | 4 à 8 |
| Simplexe (5-cell en 4D) | 4 à 8 |
| Hypersphère | 4 à 8 |
| 16-cell | 4 |
| 24-cell | 4 |

## Utilisation

- **Projection** : la forme entière ramenée en 3D, en perspective ou orthographique.
- **Coupe** : l'intersection de la forme avec notre espace 3D. Le slider en bas de l'image la
  déplace le long de W, de kata (−W) à ana (+W). Au-delà de la 4D, chaque axe supplémentaire a
  son slider dans le panneau.
- **Rotations** : un angle et une vitesse par plan, soit 6 plans en 4D et 28 en 8D.
- **Couleur** : elle indique la position en W. Cuivre = kata, ivoire = W proche de 0, bleu = ana.
- **Caméra** : glisser pour tourner, molette ou pincement pour zoomer.

### Onglet « Analogie 3D → 2D »

Les mêmes mécaniques une dimension plus bas : un solide 3D est coupé par un plan, ou projeté dessus.

- **Analogie seule** : à gauche ce qui existe dans le plan, à droite le plan vu de l'extérieur.
- **Parallèle** : le solide et sa forme 4D côte à côte, avec un seul slider (Z et W) et des
  rotations liées (XZ avec XW, YZ avec YW).
- **Paires** : cube et tesseract, sphère et hypersphère, tétraèdre et 5-cell, octaèdre et 16-cell.

Si l'affichage rame, désactiver « Effets lumineux ».

## Organisation du code

```
src/math/     géométrie ND pure et testée, sans Three.js ni DOM
src/render/   scène Three.js et shaders
src/ui/       panneau, sliders, état
src/main.ts   assemblage
```

Le rendu n'importe que `src/math/index.ts`. Les choix mathématiques sont expliqués dans
[PLAN.md](PLAN.md).
