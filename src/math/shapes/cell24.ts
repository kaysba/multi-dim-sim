/**
 * 24-cell (icositétrachore), centré à l'origine, circonrayon 1.
 *
 * - Sommets : les 24 permutations de (±1, ±1, 0, 0)/√2 ; pour chaque paire d'axes i < j (ordre
 *   lexicographique) les signes (+,+), (+,−), (−,+), (−,−) : v = (s_i e_i + s_j e_j)/√2.
 * - Arêtes : paires de sommets à distance minimale 1 (= circonrayon), c.-à-d. v·w = 1/2 :
 *   96 arêtes, 8 par sommet.
 * - Demi-espaces : 24 facettes octaédriques, normales unitaires ±e_i (dans l'ordre +e_0, −e_0, +e_1, …)
 *   puis (±1, ±1, ±1, ±1)/2 (signe + sur l'axe k si le bit k vaut 1). Le maximum de chacune sur les
 *   sommets vaut 1/√2 : c'est le second membre commun (inrayon = circonrayon/√2).
 *   Chaque facette porte 6 sommets (octaèdre), chaque sommet est sur 6 facettes.
 *
 * Coupes sans rotation (direction W « cellule d'abord ») : en w = 0, cuboctaèdre (12 sommets
 * (±1, ±1, 0)/√2) ; pour 0 < |w| < 1/√2, octaèdre tronqué (cube [−1/√2, 1/√2]³ ∩ {|x|+|y|+|z| ≤ √2 − |w|}) ;
 * en |w| = 1/√2, la facette octaédrique ; vide au-delà.
 */
import type { PolytopeShape } from '../types';
import { makePolytope } from './polytope';

const N = 4;

export function createCell24(): PolytopeShape {
  // Motifs entiers (composantes dans {−1, 0, 1}) ; coordonnées = motif / √2.
  const patterns: number[][] = [];
  for (let i = 0; i < N; i++) {
    for (let j = i + 1; j < N; j++) {
      for (const [si, sj] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const p = new Array<number>(N).fill(0);
        p[i] = si;
        p[j] = sj;
        patterns.push(p);
      }
    }
  }

  const vertexCount = patterns.length;
  const vertices = new Float64Array(vertexCount * N);
  patterns.forEach((p, v) => {
    for (let k = 0; k < N; k++) vertices[v * N + k] = p[k] === 0 ? 0 : p[k] * Math.SQRT1_2;
  });

  // Arête ⇔ produit scalaire 1/2 ⇔ produit des motifs = 1 (calcul exact en entiers).
  const edgeList: number[] = [];
  for (let a = 0; a < vertexCount; a++) {
    for (let b = a + 1; b < vertexCount; b++) {
      let dot = 0;
      for (let k = 0; k < N; k++) dot += patterns[a][k] * patterns[b][k];
      if (dot === 1) edgeList.push(a, b);
    }
  }

  const count = 2 * N + (1 << N);
  const normals = new Float64Array(count * N);
  for (let k = 0; k < N; k++) {
    normals[2 * k * N + k] = 1;
    normals[(2 * k + 1) * N + k] = -1;
  }
  for (let m = 0; m < 1 << N; m++) {
    const h = 2 * N + m;
    for (let k = 0; k < N; k++) normals[h * N + k] = (m >> k) & 1 ? 0.5 : -0.5;
  }
  const offsets = new Float64Array(count).fill(Math.SQRT1_2);

  return makePolytope({
    kind: 'cell24',
    dim: N,
    name: '24-cell',
    vertices,
    edges: Uint32Array.from(edgeList),
    normals,
    offsets,
  });
}
