/**
 * Noms des axes et plans de rotation.
 */
import type { Plane } from './types';

const AXIS_NAMES = ['X', 'Y', 'Z', 'W', 'V', 'U', 'T', 'S'] as const;

/** Nom de l'axe k : 'X','Y','Z','W','V','U','T','S'. Lève une RangeError hors de [0, 7]. */
export function axisLabel(k: number): string {
  if (!Number.isInteger(k) || k < 0 || k >= AXIS_NAMES.length) {
    throw new RangeError(`axisLabel : axe ${k} hors de [0, ${AXIS_NAMES.length - 1}]`);
  }
  return AXIS_NAMES[k];
}

/** Tous les plans de rotation en dimension n, ordre lexicographique : (0,1),(0,2),…,(n-2,n-1). */
export function rotationPlanes(n: number): Plane[] {
  if (!Number.isInteger(n) || n < 0) {
    throw new RangeError(`rotationPlanes : dimension invalide (${n})`);
  }
  const planes: Plane[] = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) planes.push([i, j]);
  }
  return planes;
}

/** Libellé d'un plan, ex. [0,3] → 'XW'. */
export function planeLabel(plane: Plane): string {
  return axisLabel(plane[0]) + axisLabel(plane[1]);
}
