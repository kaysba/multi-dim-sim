import { describe, expect, it } from 'vitest';
import { axisExtent, createShape, identity, projectShape, rotationFromAngles, sliceShape, transformPoints } from './index';
import type { Matrix, PolytopeShape, Slice3D } from './index';
import {
  checkPolytopeSlice,
  edgeCrossings4D,
  randomAngles,
  rng,
  samePointSet,
  signedVolume,
  simplexSliceVerticesDual,
  vertexOf,
  type PolytopeSlice,
} from './test-helpers';

const DIMS = [4, 5, 6, 7, 8];
const A = Math.SQRT1_2; // 1/√2

function polytope(kind: 'hypercube' | 'simplex' | 'cell16' | 'cell24', dim = 4): PolytopeShape {
  const shape = createShape({ kind, dim });
  if (shape.kind !== 'polytope') throw new Error('polytope attendu');
  return shape;
}

function solid(s: Slice3D): PolytopeSlice {
  expect(s.kind).toBe('polytope');
  if (s.kind !== 'polytope') throw new Error(`coupe ${s.kind}`);
  return s;
}

function expectValid(s: PolytopeSlice): void {
  expect(checkPolytopeSlice(s)).toEqual([]);
}

const counts = (s: PolytopeSlice): [number, number, number] => [s.vertexCount, s.edgeCount, s.faces.length];
const vertices = (s: PolytopeSlice) => Array.from({ length: s.vertexCount }, (_, k) => vertexOf(s, k));
const faceSizes = (s: PolytopeSlice) => s.faces.map((f) => f.length).sort((a, b) => a - b);

function edgeLengths(s: PolytopeSlice): number[] {
  const out: number[] = [];
  for (let e = 0; e < s.edgeCount; e++) {
    const p = vertexOf(s, s.edges[2 * e]);
    const q = vertexOf(s, s.edges[2 * e + 1]);
    out.push(Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]));
  }
  return out;
}

/** Tétraèdre régulier de centre l'origine et de circonrayon r, à tol près. */
function expectRegularTetrahedron(s: PolytopeSlice, r: number, tol = 1e-12): void {
  expect(counts(s)).toEqual([4, 6, 4]);
  expect(faceSizes(s)).toEqual([3, 3, 3, 3]);
  for (const p of vertices(s)) expect(Math.hypot(...p)).toBeCloseTo(r, -Math.log10(tol));
  const edge = r * Math.sqrt(8 / 3);
  for (const l of edgeLengths(s)) expect(l).toBeCloseTo(edge, -Math.log10(tol));
  expectValid(s);
}

/** W (axe 3) des sommets tournés. */
function rotatedW(shape: PolytopeShape, R: Matrix): number[] {
  const n = shape.dim;
  const p = transformPoints(R, shape.wireframe.vertices, shape.wireframe.vertexCount);
  return Array.from({ length: shape.wireframe.vertexCount }, (_, v) => p[v * n + 3]);
}

describe('16-cell — coupes', () => {
  const c16 = polytope('cell16');

  it('non tourné en w = 0 : octaèdre régulier de sommets ±e_i (6 sommets, 12 arêtes, 8 faces)', () => {
    const s = solid(sliceShape(c16, { rotation: identity(4), offsets: [0] }));
    expect(counts(s)).toEqual([6, 12, 8]);
    expect(faceSizes(s)).toEqual(new Array(8).fill(3));
    const expected: [number, number, number][] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    expect(samePointSet(vertices(s), expected, 1e-12)).toBe(true);
    for (const l of edgeLengths(s)) expect(l).toBeCloseTo(Math.SQRT2, 12);
    expect(signedVolume(s)).toBeCloseTo(4 / 3, 12);
    expectValid(s);
  });

  it.each([0.5, -0.25, 0.9])('non tourné en w = %f : octaèdre de rayon 1 − |w|', (w) => {
    const s = solid(sliceShape(c16, { rotation: identity(4), offsets: [w] }));
    const r = 1 - Math.abs(w);
    expect(counts(s)).toEqual([6, 12, 8]);
    const expected: [number, number, number][] = [[r, 0, 0], [-r, 0, 0], [0, r, 0], [0, -r, 0], [0, 0, r], [0, 0, -r]];
    expect(samePointSet(vertices(s), expected, 1e-12)).toBe(true);
    expectValid(s);
  });

  it('en w = ±1 : le sommet ±e_W ; au-delà : vide', () => {
    for (const w of [1, -1]) {
      const s = solid(sliceShape(c16, { rotation: identity(4), offsets: [w] }));
      expect(counts(s)).toEqual([1, 0, 0]);
      expect(Math.hypot(...vertexOf(s, 0))).toBeLessThan(1e-12);
    }
    expect(sliceShape(c16, { rotation: identity(4), offsets: [1 + 1e-6] }).kind).toBe('empty');
    expect(sliceShape(c16, { rotation: identity(4), offsets: [-1 - 1e-6] }).kind).toBe('empty');
  });
});

describe('24-cell — coupes (direction W « cellule d’abord »)', () => {
  const c24 = polytope('cell24');

  it('non tourné en w = 0 : cuboctaèdre (12 sommets, 24 arêtes, 14 faces : 8 triangles + 6 carrés)', () => {
    const s = solid(sliceShape(c24, { rotation: identity(4), offsets: [0] }));
    expect(counts(s)).toEqual([12, 24, 14]);
    expect(faceSizes(s)).toEqual([...new Array(8).fill(3), ...new Array(6).fill(4)]);
    // Sommets : permutations de (±1, ±1, 0)/√2 (les sommets du 24-cell de W nul).
    const expected: [number, number, number][] = [];
    for (const [i, j] of [[0, 1], [0, 2], [1, 2]]) {
      for (const si of [1, -1]) {
        for (const sj of [1, -1]) {
          const p: [number, number, number] = [0, 0, 0];
          p[i] = si * A;
          p[j] = sj * A;
          expected.push(p);
        }
      }
    }
    expect(samePointSet(vertices(s), expected, 1e-12)).toBe(true);
    for (const l of edgeLengths(s)) expect(l).toBeCloseTo(1, 12); // arête = circonrayon
    expect(signedVolume(s)).toBeCloseTo((5 * Math.SQRT2) / 3, 12);
    expectValid(s);
  });

  it.each([0.3, -0.5])('non tourné en w = %f : octaèdre tronqué (24 sommets, 36 arêtes, 6 carrés + 8 hexagones)', (w) => {
    const s = solid(sliceShape(c24, { rotation: identity(4), offsets: [w] }));
    expect(counts(s)).toEqual([24, 36, 14]);
    expect(faceSizes(s)).toEqual([...new Array(6).fill(4), ...new Array(8).fill(6)]);
    // Cube [−a, a]³ ∩ {|x| + |y| + |z| ≤ √2 − |w|} : sommets (±a, ±(c − a), 0) et permutations.
    const c = Math.SQRT2 - Math.abs(w);
    for (const p of vertices(s)) {
      const sorted = p.map(Math.abs).sort((x, y) => y - x);
      expect(sorted[0]).toBeCloseTo(A, 12);
      expect(sorted[1]).toBeCloseTo(c - A, 12);
      expect(sorted[2]).toBeCloseTo(0, 12);
    }
    expectValid(s);
  });

  it('en w = ±1/√2 : la facette octaédrique ; au-delà : vide', () => {
    for (const w of [A, -A]) {
      const s = solid(sliceShape(c24, { rotation: identity(4), offsets: [w] }));
      expect(counts(s)).toEqual([6, 12, 8]);
      const expected: [number, number, number][] = [[A, 0, 0], [-A, 0, 0], [0, A, 0], [0, -A, 0], [0, 0, A], [0, 0, -A]];
      expect(samePointSet(vertices(s), expected, 1e-12)).toBe(true);
      expectValid(s);
    }
    expect(sliceShape(c24, { rotation: identity(4), offsets: [A + 1e-6] }).kind).toBe('empty');
  });
});

describe('simplexe — coupes', () => {
  const sigma3 = (n: number) => Math.sqrt((3 * (n + 1)) / (4 * n)); // circonrayon de la 3-face v_0 … v_3

  it.each([0, 0.5, -0.2, 0.9])('5-cell non tourné en w = %f : tétraèdre régulier centré, de circonrayon √15·(1 − w)/5', (w) => {
    const s = solid(sliceShape(polytope('simplex', 4), { rotation: identity(4), offsets: [w] }));
    expectRegularTetrahedron(s, (Math.sqrt(15) * (1 - w)) / 5);
  });

  it('5-cell non tourné : facette de base en w = −1/4, sommet en w = 1, vide au-delà', () => {
    const s5 = polytope('simplex', 4);
    const at = (w: number) => sliceShape(s5, { rotation: identity(4), offsets: [w] });
    expectRegularTetrahedron(solid(at(-0.25)), Math.sqrt(15) / 4);
    expect(at(-0.25 - 1e-6).kind).toBe('empty');
    const apex = solid(at(1));
    expect(counts(apex)).toEqual([1, 0, 0]);
    expect(Math.hypot(...vertexOf(apex, 0))).toBeLessThan(1e-12);
    expect(at(1 + 1e-6).kind).toBe('empty');
  });

  it.each(DIMS)('non tourné, décalages nuls : tétraèdre régulier centré de circonrayon 4σ₃/(n+1), en %iD', (n) => {
    const s = solid(sliceShape(polytope('simplex', n), { rotation: identity(n), offsets: new Array(n - 3).fill(0) }));
    expectRegularTetrahedron(s, (4 / (n + 1)) * sigma3(n));
  });

  it.each(DIMS)('non tourné, près de l’apex v_n = e_{n−1} : petit tétraèdre régulier, en %iD', (n) => {
    const delta = 0.01;
    const offsets = new Array<number>(n - 3).fill(0);
    offsets[n - 4] = 1 - delta;
    const s = solid(sliceShape(polytope('simplex', n), { rotation: identity(n), offsets }));
    expectRegularTetrahedron(s, ((4 * delta) / (n + 1)) * sigma3(n), 1e-11);
  });

  it('5-cell tourné aléatoirement, coupe juste sous le sommet le plus haut en W : tétraèdre', () => {
    const s5 = polytope('simplex', 4);
    const random = rng(55);
    for (let trial = 0; trial < 20; trial++) {
      const R = rotationFromAngles(4, randomAngles(4, random));
      const top = Math.max(...rotatedW(s5, R));
      const s = solid(sliceShape(s5, { rotation: R, offsets: [top - 1e-3] }));
      expect(counts(s)).toEqual([4, 6, 4]);
      expect(samePointSet(vertices(s), edgeCrossings4D(s5.wireframe.vertices, s5.wireframe.edges, R, top - 1e-3), 1e-9)).toBe(true);
      expectValid(s);
    }
  });

  it('5-cell : tétraèdre si l’hyperplan sépare 1|4 sommets, prisme triangulaire si 2|3', () => {
    const s5 = polytope('simplex', 4);
    const random = rng(56);
    const seen = new Set<string>();
    for (let trial = 0; trial < 60; trial++) {
      const R = rotationFromAngles(4, randomAngles(4, random));
      const ws = rotatedW(s5, R);
      const lo = Math.min(...ws);
      const hi = Math.max(...ws);
      const w = lo + (hi - lo) * (0.02 + 0.96 * random());
      const above = ws.filter((x) => x > w).length;
      const s = solid(sliceShape(s5, { rotation: R, offsets: [w] }));
      if (above === 1 || above === 4) {
        expect(counts(s)).toEqual([4, 6, 4]);
        seen.add('tétraèdre');
      } else {
        expect(counts(s)).toEqual([6, 9, 5]);
        expect(faceSizes(s)).toEqual([3, 3, 4, 4, 4]);
        seen.add('prisme');
      }
      expectValid(s);
    }
    expect(seen).toEqual(new Set(['tétraèdre', 'prisme']));
  });
});

describe('oracle 4D : sommets de la coupe = traversées des arêtes (position générique)', () => {
  it.each(['simplex', 'cell16', 'cell24', 'hypercube'] as const)('%s', (kind) => {
    const shape = polytope(kind);
    const random = rng(kind.length * 1000 + 4);
    let solids = 0;
    for (let trial = 0; trial < 40; trial++) {
      const R = rotationFromAngles(4, randomAngles(4, random));
      const [lo, hi] = axisExtent(shape, R, 3);
      const w = lo + (hi - lo) * (0.01 + 0.98 * random());
      const out = solid(sliceShape(shape, { rotation: R, offsets: [w] }));
      const expected = edgeCrossings4D(shape.wireframe.vertices, shape.wireframe.edges, R, w);
      expect(samePointSet(vertices(out), expected, 1e-9)).toBe(true);
      expectValid(out);
      if (out.faces.length >= 4) solids++;
    }
    expect(solids).toBe(40);
  });
});

describe('oracle simplexe ND : sommets de la coupe = intersections avec les (n−3)-faces', () => {
  it.each(DIMS)('rotations et décalages aléatoires en %iD', (n) => {
    const shape = polytope('simplex', n);
    const random = rng(7000 + n);
    let nonEmpty = 0;
    for (let trial = 0; trial < 40; trial++) {
      const R = rotationFromAngles(n, randomAngles(n, random));
      const offsets = Array.from({ length: n - 3 }, () => (random() * 2 - 1) * (0.5 / Math.sqrt(n - 3)));
      const out = sliceShape(shape, { rotation: R, offsets });
      const expected = simplexSliceVerticesDual(shape.wireframe.vertices, R, offsets);
      if (out.kind === 'empty') {
        expect(expected).toHaveLength(0);
        continue;
      }
      const p = solid(out);
      nonEmpty++;
      expect(samePointSet(vertices(p), expected, 1e-9)).toBe(true);
      expectValid(p);
      // Une coupe de simplexe a au plus n + 1 faces (une par facette).
      expect(p.faces.length).toBeLessThanOrEqual(n + 1);
    }
    expect(nonEmpty).toBeGreaterThan(20);
  });
});

describe('coupes des nouvelles formes — robustesse (angles et décalages particuliers)', () => {
  const SPECIAL = [0, Math.PI / 6, Math.PI / 4, Math.PI / 3, Math.PI / 2, Math.PI, -Math.PI / 4, 2 * Math.PI];
  const cases: [string, PolytopeShape][] = [
    ['16-cell', polytope('cell16')],
    ['24-cell', polytope('cell24')],
    ...DIMS.map((n): [string, PolytopeShape] => [`simplexe ${n}D`, polytope('simplex', n)]),
  ];

  it.each(cases)('%s : structure toujours cohérente, aucun NaN', (_, shape) => {
    const n = shape.dim;
    const random = rng(99 + n + shape.halfSpaces.count);
    const kinds = new Set<string>();
    for (let trial = 0; trial < 120; trial++) {
      const angles = Array.from({ length: (n * (n - 1)) / 2 }, () =>
        random() < 0.3 ? SPECIAL[Math.floor(random() * SPECIAL.length)] : 0,
      );
      const R = rotationFromAngles(n, angles);
      const specialOffsets = [0, 0.5, -0.5, A, -A, 1 / n, -1 / n, 0.25, -0.25, 1e-17];
      const offsets = Array.from({ length: n - 3 }, () =>
        random() < 0.6 ? specialOffsets[Math.floor(random() * specialOffsets.length)] : (random() * 2 - 1) * 0.6,
      );
      const out = sliceShape(shape, { rotation: R, offsets });
      if (out.kind === 'empty') {
        kinds.add('empty');
        continue;
      }
      const p = solid(out);
      kinds.add(p.faces.length === 0 ? (p.vertexCount === 1 ? 'point' : 'segment') : p.faces.length === 1 ? 'plat' : 'solide');
      const issues = checkPolytopeSlice(p);
      if (issues.length > 0) {
        throw new Error(`angles=${JSON.stringify(angles)} offsets=${JSON.stringify(offsets)} : ${issues.join(' ; ')}`);
      }
    }
    expect(kinds.has('solide')).toBe(true);
  });
});

describe('performance (forme la plus lourde par vue)', () => {
  // Mesuré ≈ 0,8 ms (coupe du 24-cell : 24 plans, 2024 triplets) et ≈ 1 ms (projection des 2816
  // sommets de l'hypersphère 8D). Seuil 5 ms : moins d'un tiers d'une frame à 60 fps (16,7 ms),
  // avec de la marge pour une machine chargée.
  it('24-cell : coupe en moins de 5 ms par frame ; hypersphère 8D : projection en moins de 5 ms', () => {
    const c24 = polytope('cell24');
    const sphere8 = createShape({ kind: 'hypersphere', dim: 8 });
    const random = rng(31);
    const R4 = Array.from({ length: 220 }, () => rotationFromAngles(4, randomAngles(4, random)));
    const R8 = Array.from({ length: 220 }, () => rotationFromAngles(8, randomAngles(8, random)));
    for (let k = 0; k < 20; k++) {
      sliceShape(c24, { rotation: R4[k], offsets: [0.1] });
      projectShape(sphere8, R8[k], { mode: 'perspective', viewDistance: 4 });
    }
    let start = performance.now();
    for (let k = 20; k < 220; k++) sliceShape(c24, { rotation: R4[k], offsets: [0.1] });
    const slicePerFrame = (performance.now() - start) / 200;
    start = performance.now();
    for (let k = 20; k < 220; k++) projectShape(sphere8, R8[k], { mode: 'perspective', viewDistance: 4 });
    const projectPerFrame = (performance.now() - start) / 200;
    expect(slicePerFrame).toBeLessThan(5);
    expect(projectPerFrame).toBeLessThan(5);
  });
});
