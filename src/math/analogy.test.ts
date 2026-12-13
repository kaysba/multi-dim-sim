import { describe, expect, it } from 'vitest';
import {
  ANALOG_KINDS,
  axisExtent,
  createAnalogPair,
  createShape,
  identity,
  linkedAngles,
  minViewDistance,
  planeRotation,
  projectShape,
  rotationFromAngles,
  scaleShape,
  sliceShape,
  solidShape,
  transformPoints,
  type Matrix,
  type Shape,
  type ShapeKind,
  type Slice3D,
} from './index';

const I3 = identity(3);
type Poly = Extract<Slice3D, { kind: 'polytope' }>;
const cut = (s: Shape, z: number, R: Matrix = I3): Slice3D => sliceShape(s, { rotation: R, offsets: [z] });
const poly = (s: Slice3D): Poly => {
  if (s.kind !== 'polytope') throw new Error(`polytope attendu, reçu ${s.kind}`);
  return s;
};
const counts = (s: Slice3D): number[] => [poly(s).vertexCount, poly(s).edgeCount, poly(s).faces.length];

/** Angles pseudo-aléatoires reproductibles. */
function randomAngles(count: number): number[][] {
  let seed = 12345;
  const next = (): number => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648 - 0.5) * 6;
  return Array.from({ length: count }, () => [next(), next(), next()]);
}

describe('solides 3D', () => {
  it.each([
    ['hypercube', 'Cube', 8, 12, 6],
    ['simplex', 'Tétraèdre', 4, 6, 4],
    ['cell16', 'Octaèdre', 6, 12, 8],
  ] as const)('%s en 3D : %s (%i sommets, %i arêtes, %i faces)', (kind, name, v, e, f) => {
    const s = createShape({ kind, dim: 3 });
    expect(s.name).toBe(name);
    expect([s.wireframe.vertexCount, s.wireframe.edgeCount]).toEqual([v, e]);
    expect(counts(solidShape(s, rotationFromAngles(3, [0.4, 0.7, -1.1])))).toEqual([v, e, f]);
    for (let i = 0; i < v; i++) expect(Math.hypot(...s.wireframe.vertices.slice(3 * i, 3 * i + 3))).toBeCloseTo(1, 12);
  });

  it('tous les points du fil de fer de la sphère 3D sont sur la sphère', () => {
    const s = createShape({ kind: 'hypersphere', dim: 3 });
    expect(s.name).toBe('Sphère');
    for (let i = 0; i < s.wireframe.vertexCount; i++) {
      expect(Math.hypot(...s.wireframe.vertices.slice(3 * i, 3 * i + 3))).toBeCloseTo(1, 12);
    }
  });

  it('le 24-cell n’a pas d’analogue 3D', () => {
    expect(ANALOG_KINDS).not.toContain('cell24');
    expect(() => createShape({ kind: 'cell24', dim: 3 })).toThrow(RangeError);
    expect(() => createAnalogPair('cell24')).toThrow(RangeError);
  });
});

describe('coupe par un plan', () => {
  const cube = createShape({ kind: 'hypercube', dim: 3 });

  it('sphère : disque de rayon √(1 − z²), vide au-delà', () => {
    const s = createShape({ kind: 'hypersphere', dim: 3 });
    for (const z of [-1, -0.6, 0, 0.3, 1]) {
      const c = cut(s, z, rotationFromAngles(3, [1, 2, 3]));
      if (c.kind !== 'disc') throw new Error(c.kind);
      expect(c.radius).toBeCloseTo(Math.sqrt(1 - z * z), 12);
    }
    expect(cut(s, 1.01).kind).toBe('empty');
  });

  it('cube à plat : même carré à toute hauteur, vide au-delà de la face', () => {
    for (const z of [-0.5, 0, 0.5]) expect(counts(cut(cube, z))).toEqual([4, 4, 1]);
    expect(cut(cube, 0.58).kind).toBe('empty');
  });

  it('cube sur la pointe : hexagone au milieu, puis triangle, puis point', () => {
    const R = rotationFromAngles(3, [Math.PI / 4, 0, Math.atan(Math.SQRT2)]);
    expect(counts(cut(cube, 0, R))).toEqual([6, 6, 1]);
    expect(counts(cut(cube, 0.6, R))).toEqual([3, 3, 1]);
    expect(counts(cut(cube, 1, R))).toEqual([1, 0, 0]);
  });

  it('tétraèdre : triangle qui rétrécit de la base (−1/3) à la pointe (1)', () => {
    const t = createShape({ kind: 'simplex', dim: 3 });
    const [lo, hi] = axisExtent(t, I3, 2);
    expect(lo).toBeCloseTo(-1 / 3, 12);
    expect(hi).toBe(1);
    const size = (z: number): number => Math.hypot(...poly(cut(t, z)).vertices.slice(0, 2));
    for (const z of [-0.3, 0, 0.5]) expect(counts(cut(t, z))).toEqual([3, 3, 1]);
    expect(size(0.5)).toBeLessThan(size(0));
    expect(counts(cut(t, 1))).toEqual([1, 0, 0]);
  });

  it('octaèdre à plat : carré de demi-diagonale 1 − |z|', () => {
    const o = createShape({ kind: 'cell16', dim: 3 });
    const c = poly(cut(o, 0.25));
    expect(counts(c)).toEqual([4, 4, 1]);
    for (let i = 0; i < 4; i++) expect(Math.hypot(c.vertices[3 * i], c.vertices[3 * i + 1])).toBeCloseTo(0.75, 12);
  });

  it('le résultat est dans le plan z = 0', () => {
    for (const a of randomAngles(30)) {
      const c = cut(cube, 0.2, rotationFromAngles(3, a));
      if (c.kind === 'polytope') for (let i = 2; i < c.vertices.length; i += 3) expect(c.vertices[i]).toBe(0);
    }
  });
});

describe('projection 3D → 2D', () => {
  const cube = createShape({ kind: 'hypercube', dim: 3 });
  const R = rotationFromAngles(3, [0.3, -0.8, 1.2]);
  const p = transformPoints(R, cube.wireframe.vertices, 8);

  it('orthographique : garde x et y, profondeur = Z', () => {
    const r = projectShape(cube, R, { mode: 'orthographic', viewDistance: 3 });
    for (let i = 0; i < 8; i++) {
      expect(r.positions[3 * i]).toBeCloseTo(p[3 * i], 6);
      expect(r.positions[3 * i + 1]).toBeCloseTo(p[3 * i + 1], 6);
      expect(r.positions[3 * i + 2]).toBe(0);
      expect(r.depth[i]).toBeCloseTo(p[3 * i + 2], 6);
    }
  });

  it('perspective : l’image est sur la droite œil (0, 0, d) – sommet', () => {
    const d = minViewDistance(3);
    expect(d).toBe(1.5);
    const r = projectShape(cube, R, { mode: 'perspective', viewDistance: d });
    for (let i = 0; i < 8; i++) {
      const f = d / (d - p[3 * i + 2]);
      expect(r.positions[3 * i]).toBeCloseTo(p[3 * i] * f, 6);
      expect(r.positions[3 * i + 1]).toBeCloseTo(p[3 * i + 1] * f, 6);
    }
  });
});

describe('analogie 3D ↔ 4D avec rotations liées', () => {
  it('linkedAngles : XY, XZ → XW, YZ → YW', () => {
    expect(Array.from(linkedAngles([1, 2, 3]))).toEqual([1, 0, 2, 0, 3, 0]);
    expect(rotationFromAngles(4, linkedAngles([0, 0.4, 0])).data).toEqual(planeRotation(4, 0, 3, 0.4).data);
    expect(() => linkedAngles([1, 2])).toThrow(RangeError);
  });

  it('scaleShape multiplie sommets et étendue, sans toucher à l’original', () => {
    const c = createShape({ kind: 'hypercube', dim: 3 });
    expect(axisExtent(scaleShape(c, 2), I3, 2)[1]).toBeCloseTo(2 * axisExtent(c, I3, 2)[1], 12);
    expect(() => scaleShape(c, 0)).toThrow(RangeError);
  });

  it('tesseract : sa coupe est exactement celle du cube, étirée en un prisme Z = ±1/2', () => {
    const { solid, hyper } = createAnalogPair('hypercube');
    let seen = 0;
    for (const [k, a] of randomAngles(120).entries()) {
      const z = ((k % 13) - 6) / 9;
      const flat = cut(solid, z, rotationFromAngles(3, a));
      const full = sliceShape(hyper, { rotation: rotationFromAngles(4, linkedAngles(a)), offsets: [z] });
      expect(full.kind).toBe(flat.kind);
      if (flat.kind !== 'polytope' || full.kind !== 'polytope') continue;
      seen++;
      expect(full.vertexCount).toBe(2 * flat.vertexCount);
      for (let v = 0; v < full.vertexCount; v++) {
        const [x, y, h] = full.vertices.slice(3 * v, 3 * v + 3);
        expect(Math.abs(h)).toBeCloseTo(0.5, 9);
        let best = Infinity;
        for (let u = 0; u < flat.vertexCount; u++) {
          best = Math.min(best, Math.hypot(flat.vertices[3 * u] - x, flat.vertices[3 * u + 1] - y));
        }
        expect(best).toBeLessThan(1e-9);
      }
    }
    expect(seen).toBeGreaterThan(60);
  });

  it('hypersphère : la boule a le même rayon que le disque', () => {
    const { solid, hyper } = createAnalogPair('hypersphere');
    for (const z of [-0.9, 0, 0.4]) {
      const disc = cut(solid, z);
      const ball = sliceShape(hyper, { rotation: identity(4), offsets: [z] });
      if (disc.kind !== 'disc' || ball.kind !== 'sphere') throw new Error('types');
      expect(ball.radius).toBe(disc.radius);
    }
  });

  it('16-cell : les sommets de la coupe de l’octaèdre sont dans celle du 16-cell', () => {
    const { solid, hyper } = createAnalogPair('cell16');
    for (const a of randomAngles(40)) {
      const flat = cut(solid, 0.2, rotationFromAngles(3, a));
      const full = sliceShape(hyper, { rotation: rotationFromAngles(4, linkedAngles(a)), offsets: [0.2] });
      if (flat.kind !== 'polytope') continue;
      for (let u = 0; u < flat.vertexCount; u++) {
        const [x, y] = flat.vertices.slice(3 * u, 3 * u + 2);
        let best = Infinity;
        const f = poly(full);
        for (let v = 0; v < f.vertexCount; v++) {
          best = Math.min(best, Math.hypot(f.vertices[3 * v] - x, f.vertices[3 * v + 1] - y, f.vertices[3 * v + 2]));
        }
        expect(best).toBeLessThan(1e-9);
      }
    }
  });

  it.each(['hypercube', 'hypersphere', 'simplex', 'cell16'] as ShapeKind[])('%s : les noms de la paire', (kind) => {
    const pair = createAnalogPair(kind);
    expect([pair.solid.dim, pair.hyper.dim]).toEqual([3, 4]);
  });
});
