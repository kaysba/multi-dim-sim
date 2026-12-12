/**
 * Rotations ND : rotations de Givens dans les plans (i, j) et leur composition.
 */
import { assertDimension, identity } from './linalg';
import type { Matrix } from './types';

/**
 * Rotation de Givens d'angle theta (radians) dans le plan (i, j) :
 * x_i' = cos θ·x_i − sin θ·x_j ;  x_j' = sin θ·x_i + cos θ·x_j.
 * (i > j est accepté et suit la même formule, i.e. la rotation d'angle −θ dans le plan (j, i).)
 */
export function planeRotation(n: number, i: number, j: number, theta: number): Matrix {
  assertDimension(n, 'planeRotation');
  if (!Number.isInteger(i) || !Number.isInteger(j) || i < 0 || j < 0 || i >= n || j >= n || i === j) {
    throw new RangeError(`planeRotation : plan (${i}, ${j}) invalide en dimension ${n}`);
  }
  if (!Number.isFinite(theta)) throw new RangeError(`planeRotation : angle non fini (${theta})`);
  const m = identity(n);
  const d = m.data;
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  d[i * n + i] = c;
  d[i * n + j] = -s;
  d[j * n + i] = s;
  d[j * n + j] = c;
  return m;
}

/**
 * Rotation composée à partir d'un angle par plan.
 * angles[k] s'applique au plan rotationPlanes(n)[k] ; longueur n(n-1)/2.
 * R = G(p_last) · … · G(p_1) · G(p_0)  (G(p_0) appliquée en premier au point).
 *
 * Calcul en O(n³) sans allocation intermédiaire : R ← G(p_k) · R ne modifie que les lignes i et j.
 */
export function rotationFromAngles(n: number, angles: ArrayLike<number>): Matrix {
  assertDimension(n, 'rotationFromAngles');
  const expected = (n * (n - 1)) / 2;
  if (angles.length !== expected) {
    throw new RangeError(`rotationFromAngles : ${expected} angles attendus en dimension ${n}, reçu ${angles.length}`);
  }
  const m = identity(n);
  const d = m.data;
  let k = 0;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++, k++) {
      const theta = angles[k];
      if (!Number.isFinite(theta)) {
        throw new RangeError(`rotationFromAngles : angle ${k} non fini (${theta})`);
      }
      if (theta === 0) continue;
      const c = Math.cos(theta);
      const s = Math.sin(theta);
      const ri = i * n;
      const rj = j * n;
      for (let col = 0; col < n; col++) {
        const xi = d[ri + col];
        const xj = d[rj + col];
        d[ri + col] = c * xi - s * xj;
        d[rj + col] = s * xi + c * xj;
      }
    }
  }
  return m;
}
