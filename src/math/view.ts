/**
 * Contrat phase 2 : aides géométriques pour l'interface (bornes de sliders).
 * STUBS écrits par l'orchestrateur ; l'agent maths-nd les implémente sans changer les signatures.
 */
import type { Matrix, Shape } from './types';

const todo = (name: string): never => {
  throw new Error(`math: ${name} not implemented`);
};

/**
 * Distance de vue minimale sûre pour la perspective imbriquée en dimension n :
 * garantit d − x_k > 0 pour tout point de la boule unité à chaque étape (d > √(n−3)),
 * avec une marge. Toujours ≥ 1.5. Ex. : 4D → 1.5, 8D → ≥ 2.5.
 */
export function minViewDistance(n: number): number {
  return todo(`minViewDistance(${n})`);
}

/**
 * Étendue [min, max] de la forme tournée le long de l'axe `axis` (0..n-1) du repère vue :
 * min/max des sommets pour un polytope, [−R, R] pour une sphère.
 * Sert à surligner, sur un slider de coupe, la plage utile : en 4D c'est exactement la plage
 * de W où la coupe est non vide ; en dimension > 4 c'est un majorant de cette plage.
 */
export function axisExtent(shape: Shape, rotation: Matrix, axis: number): readonly [number, number] {
  return todo(`axisExtent(${shape.name},${rotation.n},${axis})`);
}
