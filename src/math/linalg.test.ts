import { describe, expect, it } from 'vitest';
import { identity, multiply, rotationFromAngles, transformPoints, transpose } from './index';
import { determinant } from './linalg';
import { maxAbsDiff, randomAngles, rng } from './test-helpers';
import type { Matrix } from './types';

const mat = (n: number, values: number[]): Matrix => ({ n, data: Float64Array.from(values) });

describe('identity', () => {
  it.each([1, 4, 8])('est la matrice identité %i×%i', (n) => {
    const m = identity(n);
    expect(m.n).toBe(n);
    expect(m.data).toHaveLength(n * n);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) expect(m.data[i * n + j]).toBe(i === j ? 1 : 0);
    }
  });

  it('refuse une dimension invalide', () => {
    expect(() => identity(0)).toThrow(RangeError);
    expect(() => identity(2.5)).toThrow(RangeError);
  });
});

describe('multiply', () => {
  it('calcule un produit connu (ligne majeure)', () => {
    const a = mat(2, [1, 2, 3, 4]);
    const b = mat(2, [5, 6, 7, 8]);
    expect(Array.from(multiply(a, b).data)).toEqual([19, 22, 43, 50]);
    expect(Array.from(multiply(b, a).data)).toEqual([23, 34, 31, 46]);
  });

  it('a l’identité pour élément neutre et est associatif', () => {
    const random = rng(1);
    const r = () => mat(5, Array.from({ length: 25 }, () => random() * 2 - 1));
    const a = r();
    const b = r();
    const c = r();
    expect(maxAbsDiff(multiply(a, identity(5)).data, a.data)).toBe(0);
    expect(maxAbsDiff(multiply(identity(5), a).data, a.data)).toBe(0);
    expect(maxAbsDiff(multiply(multiply(a, b), c).data, multiply(a, multiply(b, c)).data)).toBeLessThan(1e-14);
  });

  it('ne modifie pas ses arguments et refuse des dimensions différentes', () => {
    const a = mat(2, [1, 2, 3, 4]);
    multiply(a, a);
    expect(Array.from(a.data)).toEqual([1, 2, 3, 4]);
    expect(() => multiply(identity(3), identity(4))).toThrow(RangeError);
  });
});

describe('transpose', () => {
  it('échange lignes et colonnes', () => {
    expect(Array.from(transpose(mat(3, [1, 2, 3, 4, 5, 6, 7, 8, 9])).data)).toEqual([1, 4, 7, 2, 5, 8, 3, 6, 9]);
  });

  it('est une involution et vérifie (AB)ᵀ = BᵀAᵀ', () => {
    const random = rng(2);
    const a = mat(4, Array.from({ length: 16 }, () => random()));
    const b = mat(4, Array.from({ length: 16 }, () => random()));
    expect(Array.from(transpose(transpose(a)).data)).toEqual(Array.from(a.data));
    expect(maxAbsDiff(transpose(multiply(a, b)).data, multiply(transpose(b), transpose(a)).data)).toBeLessThan(1e-15);
  });
});

describe('transformPoints', () => {
  it('applique la matrice à chaque point (p ↦ M·p)', () => {
    const m = mat(2, [0, -1, 1, 0]); // rotation de +90°
    const out = transformPoints(m, Float64Array.of(1, 0, 0, 2, 3, 4), 3);
    expect(Array.from(out)).toEqual([0, 1, -2, 0, -4, 3]);
  });

  it('renvoie un nouveau tableau et ne modifie pas l’entrée', () => {
    const pts = Float64Array.of(1, 2, 3, 4);
    const out = transformPoints(identity(4), pts, 1);
    expect(out).not.toBe(pts);
    expect(Array.from(out)).toEqual([1, 2, 3, 4]);
    out[0] = 9;
    expect(pts[0]).toBe(1);
  });

  it('ne transforme que `count` points et accepte count = 0', () => {
    const pts = Float64Array.of(1, 2, 3, 4, 5, 6, 7, 8);
    expect(transformPoints(identity(4), pts, 1)).toHaveLength(4);
    expect(transformPoints(identity(4), pts, 0)).toHaveLength(0);
  });

  it('est cohérent avec multiply et conserve les normes sous rotation', () => {
    const random = rng(3);
    const n = 6;
    const a = rotationFromAngles(n, randomAngles(n, random));
    const b = rotationFromAngles(n, randomAngles(n, random));
    const pts = Float64Array.from({ length: 10 * n }, () => random() * 2 - 1);
    const direct = transformPoints(multiply(a, b), pts, 10);
    const chained = transformPoints(a, transformPoints(b, pts, 10), 10);
    expect(maxAbsDiff(direct, chained)).toBeLessThan(1e-14);
    for (let p = 0; p < 10; p++) {
      let before = 0;
      let after = 0;
      for (let k = 0; k < n; k++) {
        before += pts[p * n + k] ** 2;
        after += direct[p * n + k] ** 2;
      }
      expect(after).toBeCloseTo(before, 12);
    }
  });

  it('refuse un tableau trop court ou un nombre de points invalide', () => {
    expect(() => transformPoints(identity(4), new Float64Array(7), 2)).toThrow(RangeError);
    expect(() => transformPoints(identity(4), new Float64Array(8), -1)).toThrow(RangeError);
    expect(() => transformPoints(identity(4), new Float64Array(8), 1.5)).toThrow(RangeError);
  });
});

describe('determinant (interne)', () => {
  it('donne les valeurs attendues', () => {
    expect(determinant(identity(5))).toBe(1);
    expect(determinant(mat(2, [1, 2, 3, 4]))).toBeCloseTo(-2, 14);
    expect(determinant(mat(3, [0, 1, 0, 1, 0, 0, 0, 0, 1]))).toBe(-1); // permutation impaire
    expect(determinant(mat(3, [2, 0, 0, 0, 3, 0, 0, 0, 4]))).toBe(24);
    expect(determinant(mat(3, [1, 2, 3, 2, 4, 6, 0, 1, 1]))).toBe(0);
  });
});
