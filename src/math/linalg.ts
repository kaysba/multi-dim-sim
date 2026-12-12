/**
 * Algèbre linéaire n×n sur données plates (ligne majeure : m[i][j] = data[i*n + j]).
 */
import type { Matrix } from './types';

// ---------------------------------------------------------------------------
// Validation (interne)
// ---------------------------------------------------------------------------

/** Dimension de matrice : entier ≥ 1. */
export function assertDimension(n: number, ctx: string): void {
  if (!Number.isInteger(n) || n < 1) {
    throw new RangeError(`${ctx} : dimension invalide (${n})`);
  }
}

/** Matrice bien formée : n entier ≥ 1 et n² coefficients. */
export function assertMatrix(m: Matrix, ctx: string): void {
  assertDimension(m.n, ctx);
  if (m.data.length !== m.n * m.n) {
    throw new RangeError(`${ctx} : matrice ${m.n}×${m.n} mal formée (${m.data.length} coefficients)`);
  }
}

/** Matrice de rotation attendue : n×n, coefficients finis. */
export function assertRotation(m: Matrix, n: number, ctx: string): void {
  assertMatrix(m, ctx);
  if (m.n !== n) {
    throw new RangeError(`${ctx} : rotation ${m.n}×${m.n} incompatible avec la dimension ${n}`);
  }
  const d = m.data;
  for (let k = 0; k < d.length; k++) {
    if (!Number.isFinite(d[k])) throw new RangeError(`${ctx} : coefficient de rotation non fini (${d[k]})`);
  }
}

// ---------------------------------------------------------------------------
// API publique
// ---------------------------------------------------------------------------

export function identity(n: number): Matrix {
  assertDimension(n, 'identity');
  const data = new Float64Array(n * n);
  for (let i = 0; i < n; i++) data[i * n + i] = 1;
  return { n, data };
}

/** Produit matriciel a · b. */
export function multiply(a: Matrix, b: Matrix): Matrix {
  assertMatrix(a, 'multiply');
  assertMatrix(b, 'multiply');
  if (a.n !== b.n) throw new RangeError(`multiply : dimensions incompatibles (${a.n} et ${b.n})`);
  const n = a.n;
  const A = a.data;
  const B = b.data;
  const data = new Float64Array(n * n);
  for (let i = 0; i < n; i++) {
    const row = i * n;
    for (let k = 0; k < n; k++) {
      const aik = A[row + k];
      const brow = k * n;
      for (let j = 0; j < n; j++) data[row + j] += aik * B[brow + j];
    }
  }
  return { n, data };
}

export function transpose(m: Matrix): Matrix {
  assertMatrix(m, 'transpose');
  const n = m.n;
  const src = m.data;
  const data = new Float64Array(n * n);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) data[j * n + i] = src[i * n + j];
  }
  return { n, data };
}

/** Applique m à `count` points ND stockés à plat ; renvoie un nouveau tableau. */
export function transformPoints(m: Matrix, points: Float64Array, count: number): Float64Array {
  assertMatrix(m, 'transformPoints');
  const n = m.n;
  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError(`transformPoints : nombre de points invalide (${count})`);
  }
  if (points.length < count * n) {
    throw new RangeError(`transformPoints : ${count} points de dimension ${n} attendus, tableau de longueur ${points.length}`);
  }
  const M = m.data;
  const out = new Float64Array(count * n);
  for (let p = 0; p < count; p++) {
    const base = p * n;
    for (let i = 0; i < n; i++) {
      const row = i * n;
      let s = 0;
      for (let j = 0; j < n; j++) s += M[row + j] * points[base + j];
      out[base + i] = s;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Interne (tests)
// ---------------------------------------------------------------------------

/** Déterminant par élimination de Gauss avec pivot partiel. */
export function determinant(m: Matrix): number {
  assertMatrix(m, 'determinant');
  const n = m.n;
  const a = Float64Array.from(m.data);
  let det = 1;
  for (let col = 0; col < n; col++) {
    let pivot = col;
    let best = Math.abs(a[col * n + col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(a[r * n + col]);
      if (v > best) {
        best = v;
        pivot = r;
      }
    }
    if (best === 0) return 0;
    if (pivot !== col) {
      for (let j = 0; j < n; j++) {
        const t = a[col * n + j];
        a[col * n + j] = a[pivot * n + j];
        a[pivot * n + j] = t;
      }
      det = -det;
    }
    const p = a[col * n + col];
    det *= p;
    for (let r = col + 1; r < n; r++) {
      const f = a[r * n + col] / p;
      if (f === 0) continue;
      for (let j = col; j < n; j++) a[r * n + j] -= f * a[col * n + j];
    }
  }
  return det;
}
