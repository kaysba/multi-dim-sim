/**
 * Hypercube (n-cube) centré à l'origine, circonrayon 1.
 *
 * - Sommets : les 2ⁿ points (±s, …, ±s) avec s = 1/√n (demi-côté ; s = 1/2 pour le tesseract).
 *   Le sommet d'indice v a la coordonnée k égale à +s si le bit k de v vaut 1, −s sinon.
 * - Arêtes : paires de sommets qui diffèrent d'une seule coordonnée (n·2ⁿ⁻¹ arêtes de longueur 2s).
 * - Demi-espaces : ±e_k · x ≤ s pour chaque axe k (2n facettes), dans l'ordre +e_0, −e_0, +e_1, …
 */
import type { PolytopeShape } from '../types';

export function hypercubeName(n: number): string {
  if (n === 3) return 'Cube';
  return n === 4 ? 'Tesseract' : `Hypercube ${n}D`;
}

/** Construit l'hypercube de dimension n (n validé par l'appelant). */
export function createHypercube(n: number): PolytopeShape {
  const s = 1 / Math.sqrt(n);

  const vertexCount = 2 ** n;
  const vertices = new Float64Array(vertexCount * n);
  for (let v = 0; v < vertexCount; v++) {
    for (let k = 0; k < n; k++) vertices[v * n + k] = (v >> k) & 1 ? s : -s;
  }

  const edgeCount = n * (vertexCount / 2);
  const edges = new Uint32Array(edgeCount * 2);
  let e = 0;
  for (let v = 0; v < vertexCount; v++) {
    for (let k = 0; k < n; k++) {
      const bit = 1 << k;
      if ((v & bit) === 0) {
        edges[e++] = v;
        edges[e++] = v | bit;
      }
    }
  }

  const count = 2 * n;
  const normals = new Float64Array(count * n);
  const offsets = new Float64Array(count).fill(s);
  for (let k = 0; k < n; k++) {
    normals[2 * k * n + k] = 1;
    normals[(2 * k + 1) * n + k] = -1;
  }

  return {
    kind: 'polytope',
    spec: { kind: 'hypercube', dim: n },
    name: hypercubeName(n),
    dim: n,
    wireframe: { dim: n, vertexCount, vertices, edgeCount, edges },
    halfSpaces: { dim: n, count, normals, offsets },
  };
}
