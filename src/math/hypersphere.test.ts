import { describe, expect, it } from 'vitest';
import { createShape, identity, projectShape, rotationFromAngles, sliceShape } from './index';
import type { SphereShape } from './index';
import {
  hypersphereCircles,
  parallelsPerPole,
  PARALLEL_HEIGHT,
  SPHERE_SEGMENTS,
  SPHERE_VERTEX_BUDGET,
} from './shapes/hypersphere';
import { pointsOf, randomAngles, rank, rng } from './test-helpers';

const DIMS = [4, 5, 6, 7, 8];
const SEG = SPHERE_SEGMENTS;
const R_PARALLEL = Math.sqrt(3) / 2;

function sphere(n: number): SphereShape {
  const shape = createShape({ kind: 'hypersphere', dim: n });
  if (shape.kind !== 'sphere') throw new Error('sphère attendue');
  return shape;
}

/** Ensemble des sommets, arrondis, pour comparer des nuages de points à 1e-12 près. */
function pointKeys(points: number[][]): string[] {
  return points.map((p) => p.map((x) => (Math.abs(x) < 5e-13 ? 0 : x).toFixed(12)).join(',')).sort();
}

describe('hypersphère — forme', () => {
  it.each(DIMS)('est une SphereShape de rayon 1 en %iD', (n) => {
    const s = sphere(n);
    expect(s.kind).toBe('sphere');
    expect(s.radius).toBe(1);
    expect(s.dim).toBe(n);
    expect(s.spec).toEqual({ kind: 'hypersphere', dim: n });
    expect(s.name).toBe(`Hypersphère ${n}D`);
    expect(s.wireframe.dim).toBe(n);
  });

  it('respecte le budget : ≤ 3072 sommets et arêtes, 64 segments par cercle', () => {
    const expected: Record<number, [number, number]> = { 4: [30, 3], 5: [40, 3], 6: [39, 2], 7: [35, 1], 8: [44, 1] };
    for (const n of DIMS) {
      const wf = sphere(n).wireframe;
      const [circles, m] = expected[n];
      expect(parallelsPerPole(n)).toBe(m);
      expect(hypersphereCircles(n)).toHaveLength(circles);
      expect(wf.vertexCount).toBe(circles * SEG);
      expect(wf.edgeCount).toBe(wf.vertexCount);
      expect(wf.vertices).toHaveLength(wf.vertexCount * n);
      expect(wf.edges).toHaveLength(2 * wf.edgeCount);
      expect(wf.vertexCount).toBeLessThanOrEqual(SPHERE_VERTEX_BUDGET);
    }
    expect(sphere(8).wireframe.vertexCount).toBe(2816);
  });

  it.each(DIMS)('a tous ses sommets sur la sphère unité en %iD', (n) => {
    const pts = pointsOf(sphere(n).wireframe.vertices, n);
    const worst = Math.max(...pts.map((p) => Math.abs(Math.hypot(...p) - 1)));
    expect(worst).toBeLessThan(1e-15 * 4);
  });

  it.each(DIMS)('est formé de cercles fermés de 64 segments réguliers, plans, de rayon 1 ou √3/2, en %iD', (n) => {
    const wf = sphere(n).wireframe;
    const pts = pointsOf(wf.vertices, n);
    const circles = wf.vertexCount / SEG;
    const issues: string[] = [];
    for (let c = 0; c < circles; c++) {
      const first = c * SEG;
      const ring = pts.slice(first, first + SEG);
      // Centre = moyenne des points ; tous à la même distance (rayon) du centre.
      const center = Array.from({ length: n }, (_, k) => ring.reduce((s, p) => s + p[k], 0) / SEG);
      const radii = ring.map((p) => Math.hypot(...p.map((x, k) => x - center[k])));
      const r = radii[0];
      if (!(Math.abs(r - 1) < 1e-12 || Math.abs(r - R_PARALLEL) < 1e-12)) issues.push(`cercle ${c} : rayon ${r}`);
      if (!(Math.max(...radii) - Math.min(...radii) < 1e-12)) issues.push(`cercle ${c} : points non cocycliques`);
      // |centre|² + r² = 1 : le cercle est sur la sphère, centre ⟂ plan.
      if (!(Math.abs(Math.hypot(...center) ** 2 + r * r - 1) < 1e-12)) issues.push(`cercle ${c} : hors de la sphère`);
      // Plan : les points engendrent un plan affine de dimension 2.
      if (rank(ring.map((p) => p.map((x, k) => x - ring[0][k]))) !== 2) issues.push(`cercle ${c} : non plan`);
      // Arêtes du cercle : (first + q, first + q + 1 mod 64), de longueur 2r·sin(π/64).
      const chord = 2 * r * Math.sin(Math.PI / SEG);
      for (let q = 0; q < SEG; q++) {
        const e = first + q;
        if (wf.edges[2 * e] !== first + q || wf.edges[2 * e + 1] !== first + ((q + 1) % SEG)) {
          issues.push(`arête ${e} : (${wf.edges[2 * e]}, ${wf.edges[2 * e + 1]})`);
        }
        const a = ring[q];
        const b = ring[(q + 1) % SEG];
        const len = Math.hypot(...a.map((x, k) => x - b[k]));
        if (!(Math.abs(len - chord) < 1e-12)) issues.push(`cercle ${c} : segment ${q} de longueur ${len} ≠ ${chord}`);
      }
    }
    expect(issues).toEqual([]);
  });

  it.each(DIMS)('contient le grand cercle de chaque plan de coordonnées, puis les parallèles ±½·e_k, en %iD', (n) => {
    const circles = hypersphereCircles(n);
    const P = (n * (n - 1)) / 2;
    const great = circles.slice(0, P);
    expect(great.every((c) => c.axis === -1 && c.radius === 1)).toBe(true);
    const planes = great.map((c) => `${c.i},${c.j}`);
    const expected: string[] = [];
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) expected.push(`${i},${j}`);
    expect(planes).toEqual(expected);

    const parallels = circles.slice(P);
    const m = parallelsPerPole(n);
    expect(parallels).toHaveLength(2 * n * m);
    for (const c of parallels) {
      // Plan (i, j) avec i < j, orthogonal à e_axis ; rayon √3/2.
      expect(c.axis >= 0 && c.i < c.j && c.i !== c.axis && c.j !== c.axis, JSON.stringify(c)).toBe(true);
      expect(c.radius).toBeCloseTo(R_PARALLEL, 15);
    }
    // Chaque pôle ±e_k porte exactement m parallèles, dans des plans distincts.
    for (let k = 0; k < n; k++) {
      for (const sign of [1, -1]) {
        const mine = parallels.filter((c) => c.axis === k && c.sign === sign);
        expect(mine).toHaveLength(m);
        expect(new Set(mine.map((c) => `${c.i},${c.j}`)).size).toBe(m);
      }
    }
    // Les sommets des parallèles sont bien à ±½ sur leur axe.
    const pts = pointsOf(sphere(n).wireframe.vertices, n);
    parallels.forEach((c, idx) => {
      const ring = pts.slice((P + idx) * SEG, (P + idx + 1) * SEG);
      expect(ring.every((p) => p[c.axis] === c.sign * PARALLEL_HEIGHT)).toBe(true);
    });
  });

  it.each(DIMS)('atteint les deux pôles de chaque axe en %iD', (n) => {
    const pts = pointsOf(sphere(n).wireframe.vertices, n);
    for (let k = 0; k < n; k++) {
      for (const s of [1, -1]) {
        const pole = Array.from({ length: n }, (_, i) => (i === k ? s : 0));
        expect(pts.some((p) => p.every((x, i) => x === pole[i])), `pôle ${s}e_${k}`).toBe(true);
      }
    }
  });

  it('4D : fil de fer invariant par toutes les symétries du tesseract (générateurs du groupe)', () => {
    const pts = pointsOf(sphere(4).wireframe.vertices, 4);
    const ref = pointKeys(pts);
    // Échange de deux axes, permutation circulaire, changement de signe : engendrent les 384 symétries.
    const swap01 = (p: number[]) => [p[1], p[0], p[2], p[3]];
    const cycle = (p: number[]) => [p[3], p[0], p[1], p[2]];
    const flip0 = (p: number[]) => [-p[0], p[1], p[2], p[3]];
    for (const g of [swap01, cycle, flip0]) expect(pointKeys(pts.map(g))).toEqual(ref);
  });

  it.each([5, 6, 7, 8])('%iD : invariant par permutation circulaire des axes et changements de signe', (n) => {
    const pts = pointsOf(sphere(n).wireframe.vertices, n);
    const ref = pointKeys(pts);
    const cycle = (p: number[]) => p.map((_, i) => p[(i + n - 1) % n]);
    expect(pointKeys(pts.map(cycle))).toEqual(ref);
    for (let k = 0; k < n; k++) {
      const flip = (p: number[]) => p.map((x, i) => (i === k ? -x : x));
      expect(pointKeys(pts.map(flip))).toEqual(ref);
    }
  });

  it('aucune coordonnée −0 ni NaN', () => {
    for (const n of DIMS) {
      const coords = Array.from(sphere(n).wireframe.vertices);
      expect(coords.every((x) => Number.isFinite(x) && !Object.is(x, -0))).toBe(true);
    }
  });
});

describe('hypersphère — coupe via createShape', () => {
  it.each(DIMS)('rayon √(1 − Σw²) pour toute rotation, vide au-delà, en %iD', (n) => {
    const shape = sphere(n);
    const random = rng(300 + n);
    for (let trial = 0; trial < 25; trial++) {
      const R = trial === 0 ? identity(n) : rotationFromAngles(n, randomAngles(n, random));
      const offsets = Array.from({ length: n - 3 }, () => (random() * 2 - 1) * (0.9 / Math.sqrt(n - 3)));
      const sumSq = offsets.reduce((s, w) => s + w * w, 0);
      const out = sliceShape(shape, { rotation: R, offsets });
      expect(out.kind).toBe('sphere');
      if (out.kind !== 'sphere') continue;
      expect(out.radius).toBeCloseTo(Math.sqrt(1 - sumSq), 14);
      expect(out.center).toEqual([0, 0, 0]);
    }
    // Σw² > 1 : vide ; Σw² = 1 : point (rayon 0).
    const big = new Array<number>(n - 3).fill(1.01 / Math.sqrt(n - 3));
    expect(sliceShape(shape, { rotation: identity(n), offsets: big })).toEqual({ kind: 'empty' });
    const unit = new Array<number>(n - 3).fill(0);
    unit[n - 4] = 1;
    const touching = sliceShape(shape, { rotation: identity(n), offsets: unit });
    expect(touching).toEqual({ kind: 'sphere', center: [0, 0, 0], radius: 0 });
  });

  it('4D : w = 0 → sphère unité ; w = ±½ → rayon √3/2 ; |w| > 1 → vide', () => {
    const s = sphere(4);
    const R = identity(4);
    expect(sliceShape(s, { rotation: R, offsets: [0] })).toEqual({ kind: 'sphere', center: [0, 0, 0], radius: 1 });
    for (const w of [0.5, -0.5]) {
      const out = sliceShape(s, { rotation: R, offsets: [w] });
      expect(out.kind === 'sphere' && out.radius).toBeCloseTo(R_PARALLEL, 15);
    }
    expect(sliceShape(s, { rotation: R, offsets: [1.0001] }).kind).toBe('empty');
  });

  it('4D sans rotation : les parallèles centrés en ±½·e_W sont des grands cercles des sphères de coupe w = ±½', () => {
    const circles = hypersphereCircles(4);
    const pts = pointsOf(sphere(4).wireframe.vertices, 4);
    const onW = circles.map((c, idx) => ({ c, idx })).filter(({ c }) => c.axis === 3);
    // Plans XY, XZ, YZ, pour chaque signe.
    expect(onW.map(({ c }) => `${c.sign}:${c.i}${c.j}`).sort()).toEqual(['-1:01', '-1:02', '-1:12', '1:01', '1:02', '1:12']);
    for (const { c, idx } of onW) {
      const ring = pts.slice(idx * SEG, (idx + 1) * SEG);
      expect(ring.every((p) => p[3] === c.sign * 0.5)).toBe(true);
      expect(Math.max(...ring.map((p) => Math.abs(Math.hypot(p[0], p[1], p[2]) - R_PARALLEL)))).toBeLessThan(1e-15);
    }
  });
});

describe('hypersphère — projection', () => {
  it.each(DIMS)('positions finies, depth = W du repère vue dans [−1, 1], en %iD', (n) => {
    const shape = sphere(n);
    const R = rotationFromAngles(n, randomAngles(n, rng(40 + n)));
    for (const mode of ['perspective', 'orthographic'] as const) {
      const out = projectShape(shape, R, { mode, viewDistance: 4 });
      expect(out.count).toBe(shape.wireframe.vertexCount);
      expect(Array.from(out.positions).every(Number.isFinite)).toBe(true);
      expect(Math.max(...Array.from(out.depth, Math.abs))).toBeLessThanOrEqual(1 + 1e-6);
    }
  });

  it('orthographique sans rotation : chaque point projeté reste dans la boule unité, la silhouette est atteinte', () => {
    for (const n of DIMS) {
      const out = projectShape(sphere(n), identity(n), { mode: 'orthographic', viewDistance: 3 });
      let maxNorm = 0;
      for (let v = 0; v < out.count; v++) {
        const r = Math.hypot(out.positions[3 * v], out.positions[3 * v + 1], out.positions[3 * v + 2]);
        maxNorm = Math.max(maxNorm, r);
      }
      expect(maxNorm).toBeLessThanOrEqual(1 + 1e-6);
      expect(maxNorm).toBeGreaterThan(1 - 1e-6);
    }
  });
});
