/**
 * Aides géométriques pour l'interface (bornes de sliders) — contrat phase 2.
 */
import { assertRotation } from './linalg';
import { MAX_DIM, MIN_DIM, targetDim, type Matrix, type Shape } from './types';

/**
 * Distance effective minimale de la perspective (voir minViewDistance) : D = d / √(n−3) ≥ 1.5,
 * soit la même marge qu'en 4D avec d = 1.5.
 */
export const MIN_EFFECTIVE_VIEW_DISTANCE = 1.5;

/**
 * Distance de vue minimale sûre pour la perspective imbriquée en dimension n :
 * minViewDistance(n) = 1.5 · √(n − 3), soit 1.5 (4D), 2.121 (5D), 2.598 (6D), 3 (7D), 3.354 (8D).
 *
 * Analyse. La perspective de projectShape (pour k = n−1 … 3 : x_0..x_{k−1} *= d / (d − x_k)) se
 * télescope : si G_j est l'inverse du facteur cumulé après j divisions, G_j = G_{j−1} − x_{n−j}/d,
 * d'où un facteur total d / (d − S) avec S = x_3 + … + x_{n−1}, et le dénominateur de l'étape j vaut
 * d · G_j / G_{j−1}. C'est une perspective unique depuis l'œil placé à la distance D = d/√(n−3) sur la
 * diagonale (e_3 + … + e_{n−1})/√(n−3). Pour |x| ≤ 1, |S| ≤ √(n−3) : tous les dénominateurs sont
 * positifs dès que d > √(n−3) (D > 1), et le facteur devient non borné quand D → 1.
 *
 * Marge : on impose D ≥ 1.5 (d = 1.5 en 4D). Alors, pour tout point de la boule unité et toute
 * rotation, en toute dimension :
 * - G_j ∈ [1/3, 5/3] : chaque dénominateur d − x_k vaut au moins d/5 (le garde-fou
 *   PERSPECTIVE_MIN_DENOM n'intervient jamais) ;
 * - facteur total d / (d − S) ∈ [D/(D+1), D/(D−1)] = [0.6, 3] ;
 * - position 3D de norme ≤ D / √(D² − 1) = 3/√5 ≈ 1.342 (bornes atteintes).
 * L'aspect de la perspective à la distance minimale est donc le même dans toutes les dimensions.
 *
 * En 3D (projection vers le plan), un seul axe est projeté comme en 4D : 1.5 aussi.
 *
 * Lève une RangeError si n n'est pas un entier de [MIN_DIM, MAX_DIM].
 */
export function minViewDistance(n: number): number {
  if (!Number.isInteger(n) || n < MIN_DIM || n > MAX_DIM) {
    throw new RangeError(`minViewDistance : dimension ${n} hors de [${MIN_DIM}, ${MAX_DIM}]`);
  }
  return MIN_EFFECTIVE_VIEW_DISTANCE * Math.sqrt(n - targetDim(n));
}

/**
 * Étendue [min, max] de la forme tournée le long de l'axe `axis` (0..n-1) du repère vue :
 * min/max des sommets pour un polytope (sommets du fil de fer = sommets du polytope),
 * [−R, R] pour une sphère.
 * Sert à surligner, sur un slider de coupe, la plage utile : en 4D c'est exactement la plage
 * de W où la coupe est non vide (au EPS de sliceShape près) ; en dimension > 4 c'est un majorant
 * de cette plage (pour chaque décalage, quels que soient les autres).
 *
 * Lève une RangeError si rotation n'est pas n×n à coefficients finis ou si axis n'est pas un
 * entier de [0, n − 1].
 */
export function axisExtent(shape: Shape, rotation: Matrix, axis: number): readonly [number, number] {
  const n = shape.dim;
  assertRotation(rotation, n, 'axisExtent');
  if (!Number.isInteger(axis) || axis < 0 || axis >= n) {
    throw new RangeError(`axisExtent : axe ${axis} hors de [0, ${n - 1}]`);
  }
  if (shape.kind === 'sphere') return [-shape.radius, shape.radius];

  const { vertexCount, vertices } = shape.wireframe;
  if (vertexCount === 0) return [0, 0];
  const R = rotation.data;
  const row = axis * n;
  let lo = Infinity;
  let hi = -Infinity;
  for (let v = 0; v < vertexCount; v++) {
    const base = v * n;
    let s = 0;
    for (let j = 0; j < n; j++) s += R[row + j] * vertices[base + j];
    if (s < lo) lo = s;
    if (s > hi) hi = s;
  }
  return [lo, hi];
}
