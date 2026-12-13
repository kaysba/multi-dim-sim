/**
 * Utilitaires partagés par les tests de src/math (ne fait pas partie de l'API publique).
 */
import type { HalfSpaces, Matrix, Slice3D } from './types';

export type PolytopeSlice = Extract<Slice3D, { kind: 'polytope' }>;

/** PRNG déterministe (mulberry32), valeurs dans [0, 1). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** n(n-1)/2 angles uniformes dans [−π, π[. */
export function randomAngles(n: number, random: () => number): number[] {
  const out: number[] = [];
  for (let k = 0; k < (n * (n - 1)) / 2; k++) out.push((random() * 2 - 1) * Math.PI);
  return out;
}

export function maxAbsDiff(a: ArrayLike<number>, b: ArrayLike<number>): number {
  if (a.length !== b.length) return Infinity;
  let m = 0;
  for (let k = 0; k < a.length; k++) m = Math.max(m, Math.abs(a[k] - b[k]));
  return m;
}

export function entry(m: Matrix, i: number, j: number): number {
  return m.data[i * m.n + j];
}

type Vec3 = [number, number, number];

export function vertexOf(s: PolytopeSlice, k: number): Vec3 {
  return [s.vertices[3 * k], s.vertices[3 * k + 1], s.vertices[3 * k + 2]];
}

const sub = (p: Vec3, q: Vec3): Vec3 => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
const cross = (p: Vec3, q: Vec3): Vec3 => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
const dot = (p: Vec3, q: Vec3): number => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
const norm = (p: Vec3): number => Math.sqrt(dot(p, p));

/** Normale de Newell (non normalisée, norme = 2 × aire) d'un polygone. */
export function newellNormal(points: Vec3[]): Vec3 {
  const n: Vec3 = [0, 0, 0];
  for (let k = 0; k < points.length; k++) {
    const p = points[k];
    const q = points[(k + 1) % points.length];
    n[0] += (p[1] - q[1]) * (p[2] + q[2]);
    n[1] += (p[2] - q[2]) * (p[0] + q[0]);
    n[2] += (p[0] - q[0]) * (p[1] + q[1]);
  }
  return n;
}

/**
 * Volume signé (> 0 si toutes les faces sont orientées vers l'extérieur), calculé par rapport
 * au centre des sommets pour rester précis sur de très petites coupes éloignées de l'origine.
 */
export function signedVolume(s: PolytopeSlice): number {
  const g: Vec3 = [0, 0, 0];
  for (let k = 0; k < s.vertexCount; k++) {
    const p = vertexOf(s, k);
    for (let a = 0; a < 3; a++) g[a] += p[a] / s.vertexCount;
  }
  let vol = 0;
  for (const f of s.faces) {
    const p0 = sub(vertexOf(s, f[0]), g);
    for (let k = 1; k + 1 < f.length; k++) {
      vol += dot(p0, cross(sub(vertexOf(s, f[k]), g), sub(vertexOf(s, f[k + 1]), g))) / 6;
    }
  }
  return vol;
}

/** Boîte englobante [min, max] par axe. */
export function boundingBox(s: PolytopeSlice): { min: Vec3; max: Vec3 } {
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < s.vertexCount; k++) {
    const p = vertexOf(s, k);
    for (let a = 0; a < 3; a++) {
      min[a] = Math.min(min[a], p[a]);
      max[a] = Math.max(max[a], p[a]);
    }
  }
  return { min, max };
}

/**
 * Oracle structurel d'une coupe polytope. Renvoie la liste des problèmes (vide si tout va bien) :
 * tailles, finitude, sommets distincts, indices valides, arêtes uniques ; puis selon le cas
 * point / segment / polygone plat / solide : arêtes = côtés des faces, faces planes, strictement
 * convexes, orientées vers l'extérieur (CCW vu de l'extérieur), surface fermée et orientée
 * (chaque côté orienté apparaît une fois, son inverse une fois), Euler V − E + F = 2, volume > 0.
 */
export function checkPolytopeSlice(s: PolytopeSlice, tol = 1e-7): string[] {
  const issues: string[] = [];
  const V = s.vertexCount;
  if (s.vertices.length !== 3 * V) issues.push(`vertices.length ${s.vertices.length} ≠ 3·${V}`);
  if (s.edges.length !== 2 * s.edgeCount) issues.push(`edges.length ${s.edges.length} ≠ 2·${s.edgeCount}`);
  if (V < 1) issues.push('aucun sommet');
  for (const x of s.vertices) if (!Number.isFinite(x)) issues.push(`coordonnée non finie ${x}`);
  if (issues.length > 0) return issues;

  for (let i = 0; i < V; i++) {
    for (let j = i + 1; j < V; j++) {
      if (norm(sub(vertexOf(s, i), vertexOf(s, j))) <= 1e-9) issues.push(`sommets ${i} et ${j} confondus`);
    }
  }

  const edgeKeys = new Set<string>();
  for (let e = 0; e < s.edgeCount; e++) {
    const p = s.edges[2 * e];
    const q = s.edges[2 * e + 1];
    if (p >= V || q >= V || p === q) issues.push(`arête ${e} invalide (${p}, ${q})`);
    const key = `${Math.min(p, q)},${Math.max(p, q)}`;
    if (edgeKeys.has(key)) issues.push(`arête ${key} en double`);
    edgeKeys.add(key);
  }

  const sides = new Map<string, number>();
  const sideKeys = new Set<string>();
  for (const f of s.faces) {
    if (f.length < 3) issues.push(`face à ${f.length} sommets`);
    if (new Set(f).size !== f.length) issues.push(`face avec sommet répété : ${f.join(',')}`);
    for (const v of f) if (!(Number.isInteger(v) && v >= 0 && v < V)) issues.push(`indice de face invalide ${v}`);
    for (let k = 0; k < f.length; k++) {
      const p = f[k];
      const q = f[(k + 1) % f.length];
      sides.set(`${p}>${q}`, (sides.get(`${p}>${q}`) ?? 0) + 1);
      sideKeys.add(`${Math.min(p, q)},${Math.max(p, q)}`);
    }
  }
  if (issues.length > 0) return issues;

  const F = s.faces.length;
  if (F === 0) {
    if (V === 1 && s.edgeCount !== 0) issues.push('point avec arêtes');
    if (V === 2 && s.edgeCount !== 1) issues.push('segment sans exactement une arête');
    if (V > 2) issues.push(`${V} sommets sans face`);
    return issues;
  }

  // Les arêtes sont exactement les côtés des faces.
  if (sideKeys.size !== edgeKeys.size || [...sideKeys].some((k) => !edgeKeys.has(k))) {
    issues.push('arêtes ≠ côtés des faces');
  }
  // Chaque sommet appartient à une face.
  const inFace = new Set(s.faces.flat());
  if (inFace.size !== V) issues.push(`${V - inFace.size} sommet(s) hors des faces`);

  // Centre (moyenne des sommets), intérieur pour un solide convexe.
  const g: Vec3 = [0, 0, 0];
  for (let k = 0; k < V; k++) {
    const p = vertexOf(s, k);
    g[0] += p[0] / V;
    g[1] += p[1] / V;
    g[2] += p[2] / V;
  }

  for (const f of s.faces) {
    const pts = f.map((v) => vertexOf(s, v));
    const nf = newellNormal(pts);
    const area = norm(nf) / 2;
    if (!(area > 0)) {
      issues.push(`face ${f.join(',')} d'aire nulle`);
      continue;
    }
    const u: Vec3 = [nf[0] / (2 * area), nf[1] / (2 * area), nf[2] / (2 * area)];
    // Planéité et convexité stricte, sens trigonométrique autour de la normale de Newell.
    for (let k = 0; k < pts.length; k++) {
      if (Math.abs(dot(sub(pts[k], pts[0]), u)) > tol) issues.push(`face ${f.join(',')} non plane`);
      const a = pts[k];
      const b = pts[(k + 1) % pts.length];
      const c = pts[(k + 2) % pts.length];
      if (!(dot(cross(sub(b, a), sub(c, b)), u) > 0)) issues.push(`face ${f.join(',')} non convexe en ${f[(k + 1) % f.length]}`);
    }
    if (F > 1) {
      // Orientation sortante (produit mixte) et convexité globale : tous les sommets du côté intérieur.
      if (!(dot(u, sub(pts[0], g)) > 0)) issues.push(`face ${f.join(',')} orientée vers l'intérieur`);
      for (let k = 0; k < V; k++) {
        if (dot(sub(vertexOf(s, k), pts[0]), u) > tol) issues.push(`sommet ${k} au-delà du plan de la face ${f.join(',')}`);
      }
    }
  }

  if (F === 1) {
    if (s.faces[0].length !== V) issues.push('polygone plat ne contenant pas tous les sommets');
    if (s.edgeCount !== V) issues.push('polygone plat : nombre d’arêtes ≠ nombre de sommets');
    return issues;
  }

  for (const [key, count] of sides) {
    const [p, q] = key.split('>');
    if (count !== 1) issues.push(`côté orienté ${key} présent ${count} fois`);
    if (sides.get(`${q}>${p}`) !== 1) issues.push(`côté ${key} sans côté inverse (surface ouverte ou mal orientée)`);
  }
  if (V - s.edgeCount + F !== 2) issues.push(`Euler : V − E + F = ${V - s.edgeCount + F}`);
  if (!(signedVolume(s) > 0)) issues.push(`volume signé ${signedVolume(s)} ≤ 0`);
  return issues;
}

/**
 * Calcul indépendant des sommets de la coupe d'un hypercube (demi-côté s) en position générique :
 * intersections de l'espace de coupe avec les (n−3)-faces (3 coordonnées fixées à ±s, les n−3
 * autres libres dans [−s, s]), résolues dans le repère objet par élimination de Gauss.
 */
export function hypercubeSliceVerticesDual(n: number, R: Matrix, w: ArrayLike<number>): Vec3[] {
  const s = 1 / Math.sqrt(n);
  const at = (i: number, j: number) => R.data[i * n + j];
  const out: Vec3[] = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      for (let k = j + 1; k < n; k++) {
        const fixed = [i, j, k];
        const free = [...Array(n).keys()].filter((x) => !fixed.includes(x));
        for (let signs = 0; signs < 8; signs++) {
          const val = fixed.map((_, b) => ((signs >> b) & 1 ? s : -s));
          // (R x)_r = w_{r-3} pour r = 3..n-1 : M z = rhs, z = coordonnées libres.
          const m = n - 3;
          const M = Array.from({ length: m }, (_, r) => free.map((f) => at(r + 3, f)));
          const rhs = Array.from({ length: m }, (_, r) => w[r] - fixed.reduce((acc, f, b) => acc + at(r + 3, f) * val[b], 0));
          const z = solve(M, rhs);
          if (z === null) continue;
          if (z.some((zi) => Math.abs(zi) > s + 1e-12)) continue;
          const x = new Array<number>(n);
          fixed.forEach((f, b) => (x[f] = val[b]));
          free.forEach((f, b) => (x[f] = z[b]));
          const y: Vec3 = [0, 0, 0];
          for (let r = 0; r < 3; r++) for (let c = 0; c < n; c++) y[r] += at(r, c) * x[c];
          out.push(y);
        }
      }
    }
  }
  return out;
}

/** Résout M z = b (Gauss, pivot partiel) ; null si M est (quasi) singulière. */
function solve(M: number[][], b: number[]): number[] | null {
  const m = b.length;
  const A = M.map((row, r) => [...row, b[r]]);
  for (let col = 0; col < m; col++) {
    let piv = col;
    for (let r = col + 1; r < m; r++) if (Math.abs(A[r][col]) > Math.abs(A[piv][col])) piv = r;
    if (Math.abs(A[piv][col]) < 1e-9) return null;
    [A[col], A[piv]] = [A[piv], A[col]];
    for (let r = 0; r < m; r++) {
      if (r === col) continue;
      const f = A[r][col] / A[col][col];
      for (let c = col; c <= m; c++) A[r][c] -= f * A[col][c];
    }
  }
  return A.map((row, r) => row[m] / row[r]);
}

/** Vrai si les deux ensembles de points coïncident (bijection à tol près). */
export function samePointSet(a: Vec3[], b: Vec3[], tol: number): boolean {
  return sameNdPointSet(a, b, tol);
}

/** Comme samePointSet, en dimension quelconque (distance euclidienne). */
export function sameNdPointSet(a: readonly ArrayLike<number>[], b: readonly ArrayLike<number>[], tol: number): boolean {
  if (a.length !== b.length) return false;
  const dist = (p: ArrayLike<number>, q: ArrayLike<number>): number => {
    let s = 0;
    for (let k = 0; k < p.length; k++) s += (p[k] - q[k]) ** 2;
    return Math.sqrt(s);
  };
  const usedB = new Array<boolean>(b.length).fill(false);
  for (const p of a) {
    const k = b.findIndex((q, idx) => !usedB[idx] && q.length === p.length && dist(p, q) <= tol);
    if (k < 0) return false;
    usedB[k] = true;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Oracles pour les polytopes (calculs indépendants de slice.ts)
// ---------------------------------------------------------------------------

/** Points ND d'un tableau à plat. */
export function pointsOf(flat: ArrayLike<number>, dim: number): number[][] {
  const out: number[][] = [];
  for (let k = 0; k + dim <= flat.length; k += dim) out.push(Array.from({ length: dim }, (_, i) => flat[k + i]));
  return out;
}

/** Toutes les parties à `size` éléments de {0, …, count − 1}, ordre lexicographique. */
export function combinations(count: number, size: number): number[][] {
  const out: number[][] = [];
  const cur: number[] = [];
  const rec = (start: number): void => {
    if (cur.length === size) {
      out.push(cur.slice());
      return;
    }
    for (let i = start; i <= count - (size - cur.length); i++) {
      cur.push(i);
      rec(i + 1);
      cur.pop();
    }
  };
  rec(0);
  return out;
}

/** Rang d'une famille de vecteurs (élimination de Gauss, pivots < tol considérés nuls). */
export function rank(rows: readonly ArrayLike<number>[], tol = 1e-9): number {
  if (rows.length === 0) return 0;
  const A = rows.map((r) => Array.from(r));
  const cols = A[0].length;
  let r = 0;
  for (let c = 0; c < cols && r < A.length; c++) {
    let piv = r;
    for (let i = r + 1; i < A.length; i++) if (Math.abs(A[i][c]) > Math.abs(A[piv][c])) piv = i;
    if (Math.abs(A[piv][c]) < tol) continue;
    [A[r], A[piv]] = [A[piv], A[r]];
    for (let i = 0; i < A.length; i++) {
      if (i === r) continue;
      const f = A[i][c] / A[r][c];
      for (let k = c; k < cols; k++) A[i][k] -= f * A[r][k];
    }
    r++;
  }
  return r;
}

/**
 * Sommets du polytope { x : N x ≤ b } (représentation par demi-espaces), par force brute :
 * solutions des systèmes formés de n contraintes indépendantes, réalisables à tol près, dédupliquées.
 */
export function halfSpaceVertices(hs: HalfSpaces, tol = 1e-9): number[][] {
  const n = hs.dim;
  const out: number[][] = [];
  for (const subset of combinations(hs.count, n)) {
    const M = subset.map((h) => Array.from(hs.normals.subarray(h * n, h * n + n)));
    const x = solve(M, subset.map((h) => hs.offsets[h]));
    if (x === null) continue;
    let feasible = true;
    for (let h = 0; h < hs.count && feasible; h++) {
      let dot = 0;
      for (let k = 0; k < n; k++) dot += hs.normals[h * n + k] * x[k];
      feasible = dot <= hs.offsets[h] + tol;
    }
    if (!feasible) continue;
    if (out.some((p) => Math.hypot(...p.map((pk, k) => pk - x[k])) <= tol)) continue;
    out.push(x);
  }
  return out;
}

/** Point de vue (R · p) d'un point objet p. */
function toView(R: Matrix, p: ArrayLike<number>): number[] {
  const n = R.n;
  return Array.from({ length: n }, (_, i) => {
    let s = 0;
    for (let j = 0; j < n; j++) s += R.data[i * n + j] * p[j];
    return s;
  });
}

/**
 * Oracle 4D : en position générique (aucun sommet sur l'hyperplan W = w), les sommets de la coupe
 * d'un polytope 4D sont les points où ses arêtes traversent l'hyperplan W = w du repère vue.
 */
export function edgeCrossings4D(vertices: Float64Array, edges: Uint32Array, R: Matrix, w: number): Vec3[] {
  const pts = pointsOf(vertices, 4).map((p) => toView(R, p));
  const out: Vec3[] = [];
  for (let e = 0; e < edges.length; e += 2) {
    const p = pts[edges[e]];
    const q = pts[edges[e + 1]];
    if ((p[3] - w) * (q[3] - w) >= 0) continue;
    const t = (w - p[3]) / (q[3] - p[3]);
    out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1]), p[2] + t * (q[2] - p[2])]);
  }
  return out;
}

/**
 * Oracle simplexe ND : en position générique, les sommets de la coupe sont les intersections de
 * l'espace { x_3 = w_0, … } avec les (n−3)-faces (enveloppes de n − 2 sommets) : on résout en
 * coordonnées barycentriques et on garde les solutions positives.
 */
export function simplexSliceVerticesDual(vertices: Float64Array, R: Matrix, w: ArrayLike<number>): Vec3[] {
  const n = R.n;
  const pts = pointsOf(vertices, n).map((p) => toView(R, p));
  const out: Vec3[] = [];
  for (const face of combinations(pts.length, n - 2)) {
    // Inconnues λ (n − 2) : Σ λ_i p_i[r] = w_{r−3} (r = 3 … n−1) et Σ λ_i = 1.
    const M: number[][] = [];
    const rhs: number[] = [];
    for (let r = 3; r < n; r++) {
      M.push(face.map((i) => pts[i][r]));
      rhs.push(w[r - 3]);
    }
    M.push(face.map(() => 1));
    rhs.push(1);
    const lambda = solve(M, rhs);
    if (lambda === null || lambda.some((l) => l < -1e-12)) continue;
    const y: Vec3 = [0, 0, 0];
    face.forEach((i, b) => {
      for (let c = 0; c < 3; c++) y[c] += lambda[b] * pts[i][c];
    });
    out.push(y);
  }
  return out;
}
