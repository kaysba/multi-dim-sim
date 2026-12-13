/**
 * 16-cell (hexadécachore, polytope croisé 4D), centré à l'origine, circonrayon 1.
 * Avec n = 3, la même construction donne l'octaèdre (6 sommets, 12 arêtes, 8 faces, inrayon 1/√3).
 *
 * - Sommets : ±e_i (i = 0 … 3), dans l'ordre +e_0, −e_0, +e_1, −e_1, … (sommet 2i = +e_i, 2i+1 = −e_i).
 * - Arêtes : toutes les paires sauf les 4 paires antipodales {+e_i, −e_i} : 28 − 4 = 24 arêtes,
 *   de longueur √2.
 * - Demi-espaces : 16 facettes tétraédriques (s/2) · x ≤ 1/2 pour s ∈ {±1}⁴ ; s_k = +1 si le bit k de
 *   l'indice de facette vaut 1. Normale s/2 unitaire ; second membre = max des (s/2)·(±e_i) = 1/2
 *   (inrayon du 16-cell de circonrayon 1).
 *
 * Coupe sans rotation en w ∈ ]−1, 1[ : octaèdre régulier de sommets ±(1 − |w|) e_i (i < 3).
 */
import type { PolytopeShape } from '../types';
import { makePolytope } from './polytope';

export function createCell16(N = 4): PolytopeShape {
  const s = 1 / Math.sqrt(N); // coordonnées des normales unitaires, et inrayon
  const vertexCount = 2 * N;
  const vertices = new Float64Array(vertexCount * N);
  for (let i = 0; i < N; i++) {
    vertices[2 * i * N + i] = 1;
    vertices[(2 * i + 1) * N + i] = -1;
  }

  const edgeList: number[] = [];
  for (let a = 0; a < vertexCount; a++) {
    for (let b = a + 1; b < vertexCount; b++) {
      if (a >> 1 !== b >> 1) edgeList.push(a, b); // même axe ⇔ antipodaux
    }
  }

  const count = 1 << N;
  const normals = new Float64Array(count * N);
  for (let m = 0; m < count; m++) {
    for (let k = 0; k < N; k++) normals[m * N + k] = (m >> k) & 1 ? s : -s;
  }
  const offsets = new Float64Array(count).fill(s);

  return makePolytope({
    kind: 'cell16',
    dim: N,
    name: N === 3 ? 'Octaèdre' : '16-cell',
    vertices,
    edges: Uint32Array.from(edgeList),
    normals,
    offsets,
  });
}
