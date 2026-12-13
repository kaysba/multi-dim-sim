/**
 * Simplexe régulier de dimension n (n + 1 sommets), centré à l'origine, circonrayon 1.
 * En 4D : le 5-cell (pentachore).
 *
 * Orientation choisie (construction récursive « tétraèdre + apex sur chaque axe ») :
 * - v_0 … v_3 : un tétraèdre régulier parallèle à l'espace XYZ, aux sommets alternés du cube :
 *   XYZ = σ_3 · (1, 1, 1)/√3, (1, −1, −1)/√3, (−1, 1, −1)/√3, (−1, −1, 1)/√3 ;
 * - v_k (k = 4 … n) : l'apex du k-simplexe {v_0 … v_k}, posé sur l'axe k − 1 (W pour k = 4).
 * Coordonnée de v_i sur l'axe a ≥ 3 (niveau k = a + 1) :
 *   σ_k si i = k ;  −σ_k / k si i < k ;  0 si i > k,   avec σ_k = √(k(n+1) / (n(k+1))).
 * (σ_n = 1 : v_n = e_{n−1} ; σ_3 = √(3(n+1)/(4n)) est le circonrayon du tétraèdre v_0 … v_3.)
 *
 * Conséquences utiles :
 * - |v_i| = 1 et v_i · v_j = −1/n pour i ≠ j (arête √(2(n+1)/n), toutes les paires sont des arêtes) ;
 * - le tétraèdre v_0 … v_3 est une 3-face parallèle à XYZ : sans rotation, toute coupe non vide
 *   par un espace { x_3 = w_0, … } est un tétraèdre régulier (homothétique de cette 3-face) ou un point.
 *   En 4D : sommets à W = −1/4 (×4) et W = 1 (apex) ; coupe en w ∈ ]−1/4, 1[ = tétraèdre de
 *   circonrayon σ_3 · 4(1 − w)/5.
 *
 * En 3D (analogie), même idée un cran plus bas : triangle parallèle à XY en Z = −1/3 et apex en
 * Z = 1, pour que le tétraèdre traverse le plan comme le 5-cell traverse l'espace.
 *
 * Demi-espaces : la facette opposée à v_i a pour normale sortante −v_i et pour second membre
 * l'inrayon 1/n (facette d'indice i ↔ sommet opposé v_i).
 */
import type { PolytopeShape } from '../types';
import { makePolytope } from './polytope';

/** Tétraèdre régulier de circonrayon 1 (sommets alternés du cube). */
const TETRAHEDRON: readonly (readonly [number, number, number])[] = [
  [1, 1, 1],
  [1, -1, -1],
  [-1, 1, -1],
  [-1, -1, 1],
];

export function simplexName(n: number): string {
  if (n === 3) return 'Tétraèdre';
  return n === 4 ? '5-cell' : `Simplexe ${n}D`;
}

/** Sommets du simplexe régulier de dimension n, à plat ((n + 1) · n). */
export function simplexVertices(n: number): Float64Array {
  if (n === 3) {
    const r = (2 * Math.SQRT2) / 3;
    const h = r * (Math.sqrt(3) / 2);
    return Float64Array.of(0, r, -1 / 3, -h, -r / 2, -1 / 3, h, -r / 2, -1 / 3, 0, 0, 1);
  }
  const vertices = new Float64Array((n + 1) * n);
  const sigma = (k: number): number => Math.sqrt((k * (n + 1)) / (n * (k + 1)));

  const s3 = sigma(3) / Math.sqrt(3);
  for (let i = 0; i < 4; i++) {
    for (let c = 0; c < 3; c++) vertices[i * n + c] = s3 * TETRAHEDRON[i][c];
  }
  for (let a = 3; a < n; a++) {
    const k = a + 1;
    const sk = sigma(k);
    for (let i = 0; i < k; i++) vertices[i * n + a] = -sk / k;
    vertices[k * n + a] = sk;
  }
  return vertices;
}

/** Construit le simplexe régulier de dimension n (n validé par l'appelant). */
export function createSimplex(n: number): PolytopeShape {
  const vertices = simplexVertices(n);
  const count = n + 1;

  // Toutes les paires de sommets sont des arêtes.
  const edges = new Uint32Array(count * (count - 1));
  let e = 0;
  for (let i = 0; i < count; i++) {
    for (let j = i + 1; j < count; j++) {
      edges[e++] = i;
      edges[e++] = j;
    }
  }

  // Facette i : −v_i / |v_i| · x ≤ 1/n.
  const normals = new Float64Array(count * n);
  for (let i = 0; i < count; i++) {
    let len = 0;
    for (let k = 0; k < n; k++) len += vertices[i * n + k] ** 2;
    len = Math.sqrt(len);
    for (let k = 0; k < n; k++) {
      const x = vertices[i * n + k];
      normals[i * n + k] = x === 0 ? 0 : -x / len; // pas de −0
    }
  }
  const offsets = new Float64Array(count).fill(1 / n);

  return makePolytope({ kind: 'simplex', dim: n, name: simplexName(n), vertices, edges, normals, offsets });
}
