import { describe, expect, it } from 'vitest';
import { identity, multiply, planeRotation, rotationFromAngles, rotationPlanes, transformPoints, transpose } from './index';
import { determinant } from './linalg';
import { entry, maxAbsDiff, randomAngles, rng } from './test-helpers';
import type { Matrix } from './types';

const DIMS = [4, 5, 6, 7, 8];

function expectOrthogonal(m: Matrix, tol = 1e-13): void {
  expect(maxAbsDiff(multiply(transpose(m), m).data, identity(m.n).data)).toBeLessThan(tol);
  expect(maxAbsDiff(multiply(m, transpose(m)).data, identity(m.n).data)).toBeLessThan(tol);
  expect(determinant(m)).toBeCloseTo(1, 12);
}

describe('planeRotation', () => {
  it('suit la formule x_i′ = cos θ·x_i − sin θ·x_j ; x_j′ = sin θ·x_i + cos θ·x_j', () => {
    const theta = 0.7;
    const m = planeRotation(4, 0, 3, theta);
    const p = transformPoints(m, Float64Array.of(2, 5, 7, 3), 1);
    expect(p[0]).toBeCloseTo(Math.cos(theta) * 2 - Math.sin(theta) * 3, 15);
    expect(p[3]).toBeCloseTo(Math.sin(theta) * 2 + Math.cos(theta) * 3, 15);
    expect(p[1]).toBe(5);
    expect(p[2]).toBe(7);
  });

  it('tourne e_i vers e_j pour θ = π/2 (sens direct dans le plan (i, j))', () => {
    const m = planeRotation(5, 1, 4, Math.PI / 2);
    const e1 = transformPoints(m, Float64Array.of(0, 1, 0, 0, 0), 1);
    expect(maxAbsDiff(e1, [0, 0, 0, 0, 1])).toBeLessThan(1e-15);
  });

  it.each(DIMS)('est orthogonale de déterminant +1 dans tous les plans en %iD', (n) => {
    for (const [i, j] of rotationPlanes(n)) expectOrthogonal(planeRotation(n, i, j, 1.234));
  });

  it('composition dans un même plan : G(a)·G(b) = G(a + b)', () => {
    const ab = multiply(planeRotation(6, 2, 5, 0.4), planeRotation(6, 2, 5, 1.1));
    expect(maxAbsDiff(ab.data, planeRotation(6, 2, 5, 1.5).data)).toBeLessThan(1e-15);
  });

  it('inverse : G(−θ) = G(θ)ᵀ et G(θ)·G(−θ) = I', () => {
    const g = planeRotation(4, 1, 3, 0.9);
    expect(maxAbsDiff(planeRotation(4, 1, 3, -0.9).data, transpose(g).data)).toBe(0);
    expect(maxAbsDiff(multiply(g, planeRotation(4, 1, 3, -0.9)).data, identity(4).data)).toBeLessThan(1e-15);
  });

  it('rotation d’angle 2π = identité (et 0 = identité exacte)', () => {
    for (const n of DIMS) {
      for (const [i, j] of rotationPlanes(n)) {
        expect(maxAbsDiff(planeRotation(n, i, j, 2 * Math.PI).data, identity(n).data)).toBeLessThan(1e-15);
        expect(maxAbsDiff(planeRotation(n, i, j, 0).data, identity(n).data)).toBe(0);
      }
    }
  });

  it('refuse un plan ou un angle invalide', () => {
    expect(() => planeRotation(4, 1, 1, 0.1)).toThrow(RangeError);
    expect(() => planeRotation(4, 0, 4, 0.1)).toThrow(RangeError);
    expect(() => planeRotation(4, -1, 2, 0.1)).toThrow(RangeError);
    expect(() => planeRotation(4, 0, 1, Number.NaN)).toThrow(RangeError);
    expect(() => planeRotation(4, 0, 1, Infinity)).toThrow(RangeError);
  });
});

describe('rotationFromAngles', () => {
  it.each(DIMS)('est cohérente avec le produit explicite G(p_last)·…·G(p_0) en %iD', (n) => {
    const random = rng(10 + n);
    const angles = randomAngles(n, random);
    const planes = rotationPlanes(n);
    let expected = identity(n);
    planes.forEach(([i, j], k) => {
      expected = multiply(planeRotation(n, i, j, angles[k]), expected);
    });
    expect(maxAbsDiff(rotationFromAngles(n, angles).data, expected.data)).toBeLessThan(1e-14);
  });

  it('applique G(p_0) en premier au point (ordre non commutatif)', () => {
    // angles XY = π/2 puis XW = π/2 : e_0 → e_1 (XY), puis e_1 inchangé par XW.
    const angles = [Math.PI / 2, 0, Math.PI / 2, 0, 0, 0];
    const p = transformPoints(rotationFromAngles(4, angles), Float64Array.of(1, 0, 0, 0), 1);
    expect(maxAbsDiff(p, [0, 1, 0, 0])).toBeLessThan(1e-15);
    // L'ordre inverse donnerait e_0 → e_3 → e_3.
    const reversed = multiply(planeRotation(4, 0, 1, Math.PI / 2), planeRotation(4, 0, 3, Math.PI / 2));
    const q = transformPoints(reversed, Float64Array.of(1, 0, 0, 0), 1);
    expect(maxAbsDiff(q, [0, 0, 0, 1])).toBeLessThan(1e-15);
  });

  it('un seul angle non nul = planeRotation de ce plan', () => {
    rotationPlanes(5).forEach(([i, j], k) => {
      const angles = new Array(10).fill(0);
      angles[k] = -0.8;
      expect(maxAbsDiff(rotationFromAngles(5, angles).data, planeRotation(5, i, j, -0.8).data)).toBe(0);
    });
  });

  it.each(DIMS)('est orthogonale de déterminant +1 pour des angles aléatoires en %iD', (n) => {
    const random = rng(100 + n);
    for (let t = 0; t < 20; t++) expectOrthogonal(rotationFromAngles(n, randomAngles(n, random)));
  });

  it('inverse = transposée', () => {
    const r = rotationFromAngles(8, randomAngles(8, rng(7)));
    expect(maxAbsDiff(multiply(r, transpose(r)).data, identity(8).data)).toBeLessThan(1e-14);
  });

  it('angles nuls = identité ; tous les angles à 2π = identité ; grands angles restent orthogonaux', () => {
    for (const n of DIMS) {
      const k = (n * (n - 1)) / 2;
      expect(Array.from(rotationFromAngles(n, new Float64Array(k)).data)).toEqual(Array.from(identity(n).data));
      expect(maxAbsDiff(rotationFromAngles(n, new Array(k).fill(2 * Math.PI)).data, identity(n).data)).toBeLessThan(1e-14);
      expectOrthogonal(rotationFromAngles(n, new Array(k).fill(12345.678)));
    }
  });

  it('accepte un Float64Array et respecte R[i][j] = data[i·n + j]', () => {
    const r = rotationFromAngles(4, Float64Array.of(0, 0, 0.3, 0, 0, 0));
    expect(entry(r, 0, 0)).toBeCloseTo(Math.cos(0.3), 15);
    expect(entry(r, 0, 3)).toBeCloseTo(-Math.sin(0.3), 15);
    expect(entry(r, 3, 0)).toBeCloseTo(Math.sin(0.3), 15);
  });

  it('refuse un nombre d’angles incorrect ou un angle non fini', () => {
    expect(() => rotationFromAngles(4, [0, 0, 0])).toThrow(RangeError);
    expect(() => rotationFromAngles(4, [0, 0, 0, 0, 0, Number.NaN])).toThrow(RangeError);
  });
});
