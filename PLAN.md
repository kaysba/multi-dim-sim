# simu-4d — plan

Simulateur web de formes en 4D et plus (TypeScript, Vite, Three.js, sans backend).

## Architecture

```
src/
  math/            ← agent maths-nd : géométrie ND pure, testée (Vitest), sans three ni DOM
    types.ts       ← CONTRAT entre maths et rendu (écrit en premier, figé)
    index.ts       ← seul point d'entrée public
    *.test.ts
  render/          ← agent rendu-3d : scène Three.js, vues projection et coupe
  ui/              ← agent rendu-3d : panneau de contrôles, responsive
  main.ts          ← assemblage
```

Règle de dépendance : `render/` et `ui/` → `math/index.ts` uniquement. `math/` ne dépend de rien.

## Choix mathématiques

- **Coordonnées** : axes X, Y, Z, W, V, U, T, S (indices 0 à 7). Toutes les formes sont centrées à l'origine, circonrayon 1.
- **Rotations** : un angle par plan (i, j), i < j, soit n(n−1)/2 plans (6 en 4D, 28 en 8D).
  R = G(pₖ)·…·G(p₁) (rotations de Givens appliquées dans l'ordre lexicographique des plans).
  Mode manuel : l'utilisateur règle les angles. Mode animé : θ += ω·dt par plan.
- **Projection** (vue projection) : sommets tournés, puis ND → 3D.
  - orthographique : on garde (x, y, z) ;
  - perspective : divisions successives, pour k = n−1 … 3 : x₀…ₖ₋₁ *= d / (d − xₖ).
  Les formes sont stockées en fil de fer (sommets + arêtes) ; l'hypersphère est un fil de fer de cercles.
- **Coupe** (vue coupe) : intersection de la forme tournée avec l'espace 3D {x₃ = w, x₄ = v, …}.
  - polytopes : représentation par demi-espaces n·x ≤ b. Après rotation, la coupe est le polyèdre 3D
    {y ∈ ℝ³ : (Rn)₀..₂ · y ≤ b − (Rn)₃.. · w}. Sommets = intersections de triplets de plans valides,
    faces = sommets sur chaque plan triés angulairement. Marche pour toute dimension et toute forme convexe.
  - hypersphère de rayon R : sphère de rayon √(R² − Σwᵢ²), vide si Σwᵢ² > R².

## Étapes (un commit par étape)

1. Socle : Vite + TS + Three.js + Vitest, agents `.claude/agents/`, ce plan.
2. **Interface** maths ↔ rendu : `src/math/types.ts` + `src/math/index.ts` (signatures, stubs).
3. **Tesseract 4D** — en parallèle :
   - maths-nd : algèbre linéaire, rotations, projection, coupe par demi-espaces, hypercube, tests ;
   - rendu-3d : scène, vue projection (persp./ortho.), vue coupe (slider ana/kata), 6 rotations
     manuelles/animées, interface mobile + desktop.
   Puis verificateur.
4. Corrections issues de la vérification.
5. **Reste des formes** — en parallèle :
   - maths-nd : simplexe, 16-cell, 24-cell, hypersphère, dimensions 4 à 8 ;
   - rendu-3d : sélecteur de forme et de dimension, un slider par axe supplémentaire en coupe,
     rendu de sphère, rotations dans les 28 plans en 8D.
   Puis verificateur.
6. Corrections finales.
