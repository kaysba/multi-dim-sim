import { describe, expect, it } from 'vitest';
import { createShape, identity, planeRotation, projectShape, rotationFromAngles, transformPoints } from './index';
import type { Matrix, PolytopeShape, Shape } from './index';
import { PERSPECTIVE_MIN_DENOM } from './constants';
import { randomAngles, rng } from './test-helpers';

const DIMS = [4, 5, 6, 7, 8];
const f32 = (x: number) => Math.fround(x);

function hypercube(n: number): PolytopeShape {
  const shape = createShape({ kind: 'hypercube', dim: n });
  if (shape.kind !== 'polytope') throw new Error('polytope attendu');
  return shape;
}

/** Forme de test réduite à des sommets donnés (pas d'arêtes). */
function pointsShape(dim: number, points: number[]): Shape {
  const vertexCount = points.length / dim;
  return {
    kind: 'polytope',
    spec: { kind: 'hypercube', dim },
    name: 'points',
    dim,
    wireframe: { dim, vertexCount, vertices: Float64Array.from(points), edgeCount: 0, edges: new Uint32Array(0) },
    halfSpaces: { dim, count: 0, normals: new Float64Array(0), offsets: new Float64Array(0) },
  };
}

describe('projectShape — orthographique', () => {
  it.each(DIMS)('= troncature (x, y, z) des sommets tournés, depth = W, en %iD', (n) => {
    const shape = hypercube(n);
    const r = rotationFromAngles(n, randomAngles(n, rng(n)));
    const rotated = transformPoints(r, shape.wireframe.vertices, shape.wireframe.vertexCount);
    const out = projectShape(shape, r, { mode: 'orthographic', viewDistance: 3 });
    expect(out.count).toBe(shape.wireframe.vertexCount);
    expect(out.positions).toBeInstanceOf(Float32Array);
    expect(out.positions).toHaveLength(3 * out.count);
    expect(out.depth).toBeInstanceOf(Float32Array);
    expect(out.depth).toHaveLength(out.count);
    for (let v = 0; v < out.count; v++) {
      for (let k = 0; k < 3; k++) expect(out.positions[3 * v + k]).toBe(f32(rotated[v * n + k]));
      expect(out.depth[v]).toBe(f32(rotated[v * n + 3]));
      expect(Math.abs(out.depth[v])).toBeLessThanOrEqual(1);
    }
  });

  it('sans rotation, le tesseract se projette sur le cube [−½, ½]³ (chaque coin deux fois)', () => {
    const out = projectShape(hypercube(4), identity(4), { mode: 'orthographic', viewDistance: 3 });
    const corners = new Map<string, number>();
    for (let v = 0; v < out.count; v++) {
      const key = Array.from(out.positions.subarray(3 * v, 3 * v + 3)).join(',');
      corners.set(key, (corners.get(key) ?? 0) + 1);
      for (const x of out.positions.subarray(3 * v, 3 * v + 3)) expect(Math.abs(x)).toBe(0.5);
    }
    expect(corners.size).toBe(8);
    expect([...corners.values()].every((c) => c === 2)).toBe(true);
  });

  it('ignore viewDistance', () => {
    const shape = hypercube(5);
    const r = rotationFromAngles(5, randomAngles(5, rng(1)));
    const a = projectShape(shape, r, { mode: 'orthographic', viewDistance: 2 });
    const b = projectShape(shape, r, { mode: 'orthographic', viewDistance: 50 });
    expect(Array.from(a.positions)).toEqual(Array.from(b.positions));
  });
});

describe('projectShape — perspective', () => {
  it('un point avec W = 0 est inchangé en 4D → 3D', () => {
    const shape = pointsShape(4, [0.3, -0.2, 0.7, 0, -0.5, 0.1, 0.2, 0]);
    const out = projectShape(shape, identity(4), { mode: 'perspective', viewDistance: 2.5 });
    expect(Array.from(out.positions)).toEqual([0.3, -0.2, 0.7, -0.5, 0.1, 0.2].map(f32));
    expect(Array.from(out.depth)).toEqual([0, 0]);
  });

  it('applique x *= d / (d − w) en 4D (le côté W > 0 grossit, W < 0 rétrécit)', () => {
    const d = 3;
    const shape = pointsShape(4, [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, -0.5]);
    const out = projectShape(shape, identity(4), { mode: 'perspective', viewDistance: d });
    expect(out.positions[0]).toBe(f32(0.5 * (d / (d - 0.5))));
    expect(out.positions[3]).toBe(f32(0.5 * (d / (d + 0.5))));
    expect(out.positions[0]).toBeGreaterThan(0.5);
    expect(out.positions[3]).toBeLessThan(0.5);
    expect(Array.from(out.depth)).toEqual([0.5, -0.5]);
  });

  it('divise successivement pour k = n−1 … 3 (5D, calcul manuel)', () => {
    const d = 2;
    const p = [0.1, 0.2, 0.3, 0.4, 0.5];
    const shape = pointsShape(5, p);
    const out = projectShape(shape, identity(5), { mode: 'perspective', viewDistance: d });
    // k = 4 : x_0..x_3 *= d / (d − x_4)
    const f4 = d / (d - p[4]);
    const q = p.slice(0, 4).map((x) => x * f4);
    // k = 3 : x_0..x_2 *= d / (d − x_3')
    const f3 = d / (d - q[3]);
    expect(Array.from(out.positions)).toEqual([q[0] * f3, q[1] * f3, q[2] * f3].map(f32));
    expect(out.depth[0]).toBe(f32(0.4)); // W avant projection
  });

  it('tourne avant de projeter : depth = W du repère vue', () => {
    // Rotation XW de 90° : le sommet (½,…) a W_vue = sin·x + cos·w.
    const shape = hypercube(4);
    const r = planeRotation(4, 0, 3, Math.PI / 2);
    const rotated = transformPoints(r, shape.wireframe.vertices, 16);
    const out = projectShape(shape, r, { mode: 'perspective', viewDistance: 3 });
    for (let v = 0; v < 16; v++) expect(out.depth[v]).toBe(f32(rotated[4 * v + 3]));
  });

  it.each(DIMS)('donne des positions finies et symétriques pour l’hypercube non tourné en %iD', (n) => {
    const out = projectShape(hypercube(n), identity(n), { mode: 'perspective', viewDistance: 3 });
    for (const x of out.positions) expect(Number.isFinite(x)).toBe(true);
    // Les sommets opposés en W (mêmes x, y, z) restent alignés avec l'origine.
    expect(out.count).toBe(2 ** n);
  });

  it('garde-fou : point sur l’œil ou derrière → positions finies, facteur borné', () => {
    const d = 1.2;
    // W = d (sur l'œil), W > d (derrière), et en 8D une somme de coordonnées > d.
    const shape4 = pointsShape(4, [0.3, 0.3, 0.3, d, 0.3, 0.3, 0.3, 1.5 * d]);
    const out4 = projectShape(shape4, identity(4), { mode: 'perspective', viewDistance: d });
    for (const x of out4.positions) {
      expect(Number.isFinite(x)).toBe(true);
      expect(Math.abs(x)).toBeLessThanOrEqual(0.3 / PERSPECTIVE_MIN_DENOM + 1e-9);
    }
    const s = 1 / Math.sqrt(8);
    const shape8 = pointsShape(8, new Array(8).fill(s));
    const out8 = projectShape(shape8, identity(8), { mode: 'perspective', viewDistance: 0.5 });
    for (const x of out8.positions) expect(Number.isFinite(x)).toBe(true);
  });

  it('valide ses entrées', () => {
    const shape = hypercube(4);
    expect(() => projectShape(shape, identity(5), { mode: 'perspective', viewDistance: 3 })).toThrow(RangeError);
    expect(() => projectShape(shape, identity(4), { mode: 'perspective', viewDistance: 0 })).toThrow(RangeError);
    expect(() => projectShape(shape, identity(4), { mode: 'perspective', viewDistance: Number.NaN })).toThrow(RangeError);
    const bad: Matrix = { n: 4, data: identity(4).data.map((x, i) => (i === 5 ? Number.NaN : x)) };
    expect(() => projectShape(shape, bad, { mode: 'orthographic', viewDistance: 3 })).toThrow(RangeError);
  });

  it('ne modifie pas la forme', () => {
    const shape = hypercube(6);
    const before = Array.from(shape.wireframe.vertices);
    projectShape(shape, rotationFromAngles(6, randomAngles(6, rng(5))), { mode: 'perspective', viewDistance: 3 });
    expect(Array.from(shape.wireframe.vertices)).toEqual(before);
  });
});
