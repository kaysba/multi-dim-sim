/**
 * Projection ND → 3D (ou 3D → 2D) du fil de fer d'une forme tournée.
 */
import { PERSPECTIVE_MIN_DENOM } from './constants';
import { assertRotation } from './linalg';
import { targetDim, type Matrix, type Projected, type ProjectionOptions, type Shape } from './types';

/**
 * Tourne les sommets du fil de fer de `shape` par `rotation`, puis les projette en 3D.
 * Les arêtes sont celles de shape.wireframe.edges (inchangées).
 *
 * - orthographique : (x, y, z) = (x_0, x_1, x_2) du repère vue (troncature) ;
 * - perspective : pour k = n-1 … 3, x_0..x_{k-1} *= d / (d − x_k), avec d = viewDistance ;
 *   garde-fou : d − x_k est minoré par PERSPECTIVE_MIN_DENOM·d (positions toujours finies).
 * depth = x_3 (W) du repère vue, avant projection.
 * Pour n = 3, la même chose un cran plus bas : on projette sur le plan XY (z = 0), depth = Z.
 */
export function projectShape(shape: Shape, rotation: Matrix, options: ProjectionOptions): Projected {
  const n = shape.dim;
  const m = targetDim(n);
  assertRotation(rotation, n, 'projectShape');
  const perspective = options.mode === 'perspective';
  if (!perspective && options.mode !== 'orthographic') {
    throw new RangeError(`projectShape : mode de projection inconnu « ${String(options.mode)} »`);
  }
  const d = options.viewDistance;
  if (perspective && !(Number.isFinite(d) && d > 0)) {
    throw new RangeError(`projectShape : viewDistance doit être un nombre fini > 0 (reçu ${d})`);
  }
  const minDenom = d * PERSPECTIVE_MIN_DENOM;

  const { vertexCount: count, vertices } = shape.wireframe;
  const R = rotation.data;
  const positions = new Float32Array(count * 3);
  const depth = new Float32Array(count);
  // En orthographique, seules les lignes des axes gardés et du premier axe projeté servent.
  const rows = perspective ? n : m + 1;
  const p = new Float64Array(n);

  for (let v = 0; v < count; v++) {
    const base = v * n;
    for (let i = 0; i < rows; i++) {
      const row = i * n;
      let s = 0;
      for (let j = 0; j < n; j++) s += R[row + j] * vertices[base + j];
      p[i] = s;
    }
    depth[v] = p[m];
    if (perspective) {
      for (let k = n - 1; k >= m; k--) {
        let denom = d - p[k];
        if (!(denom >= minDenom)) denom = minDenom;
        const f = d / denom;
        for (let i = 0; i < k; i++) p[i] *= f;
      }
    }
    positions[3 * v] = p[0];
    positions[3 * v + 1] = p[1];
    if (m === 3) positions[3 * v + 2] = p[2];
  }
  return { count, positions, depth };
}
