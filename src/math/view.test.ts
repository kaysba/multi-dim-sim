import { describe, expect, it } from 'vitest';
import {
  axisExtent,
  createShape,
  identity,
  minViewDistance,
  planeRotation,
  projectShape,
  rotationFromAngles,
  shapeCatalog,
  sliceShape,
  transformPoints,
} from './index';
import type { Matrix, PolytopeShape, Shape } from './index';
import { MIN_EFFECTIVE_VIEW_DISTANCE } from './view';
import { randomAngles, rng } from './test-helpers';

const DIMS = [4, 5, 6, 7, 8];
/** Borne de position à la distance minimale : D/√(D² − 1) avec D = 1.5, soit 3/√5. */
const MAX_RADIUS = 3 / Math.sqrt(5);
/** Facteur de perspective total maximal à la distance minimale : D/(D − 1) = 3. */
const MAX_FACTOR = 3;

function allShapes(): Shape[] {
  return shapeCatalog().flatMap((info) => info.dims.map((dim) => createShape({ kind: info.kind, dim })));
}

function polytope(kind: 'hypercube' | 'simplex' | 'cell16' | 'cell24', dim: number): PolytopeShape {
  const shape = createShape({ kind, dim });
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

/** Points de la boule unité : directions gaussiennes, rayons dans [0, 1] (dont la sphère). */
function ballPoints(n: number, count: number, random: () => number): number[] {
  const out: number[] = [];
  for (let c = 0; c < count; c++) {
    const g = Array.from({ length: n }, () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random()));
    const len = Math.hypot(...g);
    const r = c % 3 === 0 ? 1 : random();
    out.push(...g.map((x) => (x / len) * r));
  }
  return out;
}

/** Point de vue (R · p). */
function view(R: Matrix, p: ArrayLike<number>): number[] {
  return Array.from(transformPoints(R, Float64Array.from(p), 1));
}

describe('minViewDistance', () => {
  it('vaut 1.5·√(n − 3) : 1.5 en 4D … 3.354 en 8D (≥ 2.5)', () => {
    const expected = [1.5, 1.5 * Math.SQRT2, 1.5 * Math.sqrt(3), 3, 1.5 * Math.sqrt(5)];
    DIMS.forEach((n, k) => expect(minViewDistance(n)).toBeCloseTo(expected[k], 15));
    expect(minViewDistance(4)).toBe(1.5);
    expect(minViewDistance(8)).toBeGreaterThanOrEqual(2.5);
    expect(MIN_EFFECTIVE_VIEW_DISTANCE).toBe(1.5);
  });

  it('dépasse la borne de singularité √(n − 3) avec la même marge relative (×1.5), croît avec n, ≥ 1.5', () => {
    let previous = 0;
    for (const n of DIMS) {
      const d = minViewDistance(n);
      expect(d).toBeGreaterThanOrEqual(1.5);
      expect(d).toBeGreaterThan(Math.sqrt(n - 3));
      expect(d / Math.sqrt(n - 3)).toBeCloseTo(1.5, 15);
      expect(d).toBeGreaterThan(previous);
      previous = d;
    }
  });

  it('refuse une dimension hors de [3, 8] ou non entière (RangeError)', () => {
    for (const n of [2, 9, 0, -4, 4.5, Number.NaN, Infinity]) {
      expect(() => minViewDistance(n), String(n)).toThrow(RangeError);
    }
  });
});

describe('perspective imbriquée à d ≥ minViewDistance(n)', () => {
  it.each(DIMS)('se télescope en une seule division : position = xyz · d / (d − Σ_{k≥3} x_k), en %iD', (n) => {
    const random = rng(500 + n);
    const pts = ballPoints(n, 200, random);
    const shape = pointsShape(n, pts);
    const dMin = minViewDistance(n);
    for (const d of [dMin, 1.3 * dMin, 6]) {
      const R = rotationFromAngles(n, randomAngles(n, random));
      const out = projectShape(shape, R, { mode: 'perspective', viewDistance: d });
      let worst = 0;
      for (let v = 0; v < out.count; v++) {
        const x = view(R, pts.slice(v * n, v * n + n));
        let S = 0;
        for (let k = 3; k < n; k++) S += x[k];
        const f = d / (d - S);
        for (let c = 0; c < 3; c++) worst = Math.max(worst, Math.abs(out.positions[3 * v + c] - x[c] * f));
      }
      expect(worst).toBeLessThan(1e-6); // précision Float32
    }
  });

  it.each(DIMS)('chaque dénominateur reste ≥ d/5 pour tout point de la boule unité, en %iD', (n) => {
    // Réimplémentation indépendante de la boucle imbriquée, pour mesurer les dénominateurs.
    const d = minViewDistance(n);
    const random = rng(600 + n);
    const pts = ballPoints(n, 2000, random);
    // Cas extrêmes : ±diagonale des axes 3…n−1, et sommes partielles opposées.
    const u = Array.from({ length: n }, (_, k) => (k >= 3 ? 1 / Math.sqrt(n - 3) : 0));
    pts.push(...u, ...u.map((x) => -x));
    if (n >= 5) {
      const alt = Array.from({ length: n }, (_, k) => (k >= 3 ? (k === n - 1 ? -1 : 1) : 0));
      const len = Math.hypot(...alt);
      pts.push(...alt.map((x) => x / len));
    }
    let minRatio = Infinity;
    for (let v = 0; v < pts.length / n; v++) {
      const p = pts.slice(v * n, v * n + n);
      for (let k = n - 1; k >= 3; k--) {
        const denom = d - p[k];
        minRatio = Math.min(minRatio, denom / d);
        const f = d / denom;
        for (let i = 0; i < k; i++) p[i] *= f;
      }
    }
    expect(minRatio).toBeGreaterThanOrEqual(1 / 5);
  });

  it.each(DIMS)('bornes atteintes en %iD : facteur total 3 près de la diagonale, |position| = 3/√5', (n) => {
    const d = minViewDistance(n);
    const D = d / Math.sqrt(n - 3);
    // Presque sur la diagonale u des axes 3…n−1 : facteur → D/(D − 1) = 3.
    const eps = 1e-4;
    const near = Array.from({ length: n }, (_, k) => (k === 0 ? eps : k >= 3 ? Math.sqrt((1 - eps * eps) / (n - 3)) : 0));
    // Point le plus défavorable pour la norme : composante 1/D sur u, le reste sur X.
    const b = 1 / D;
    const worst = Array.from({ length: n }, (_, k) => (k === 0 ? Math.sqrt(1 - b * b) : k >= 3 ? b / Math.sqrt(n - 3) : 0));
    const out = projectShape(pointsShape(n, [...near, ...worst]), identity(n), { mode: 'perspective', viewDistance: d });
    expect(out.positions[0] / eps).toBeCloseTo(MAX_FACTOR, 3);
    expect(Math.hypot(out.positions[3], out.positions[4], out.positions[5])).toBeCloseTo(MAX_RADIUS, 6);
  });

  it('pour toutes les formes et des rotations aléatoires : positions finies, |p| ≤ 3/√5, facteur ∈ [0.6, 3]', () => {
    const random = rng(2024);
    for (const shape of allShapes()) {
      const n = shape.dim;
      const d = minViewDistance(n);
      for (let trial = 0; trial < 8; trial++) {
        const R = trial === 0 ? identity(n) : rotationFromAngles(n, randomAngles(n, random));
        const out = projectShape(shape, R, { mode: 'perspective', viewDistance: d });
        const rotated = transformPoints(R, shape.wireframe.vertices, shape.wireframe.vertexCount);
        let maxRadius = 0;
        let maxFactor = 0;
        let minFactor = Infinity;
        let finite = true;
        for (let v = 0; v < out.count; v++) {
          const px = out.positions[3 * v];
          const py = out.positions[3 * v + 1];
          const pz = out.positions[3 * v + 2];
          finite &&= Number.isFinite(px) && Number.isFinite(py) && Number.isFinite(pz);
          const r = Math.hypot(px, py, pz);
          maxRadius = Math.max(maxRadius, r);
          const xyz = Math.hypot(rotated[v * n], rotated[v * n + 1], rotated[v * n + 2]);
          if (xyz > 1e-3) {
            maxFactor = Math.max(maxFactor, r / xyz);
            minFactor = Math.min(minFactor, r / xyz);
          }
        }
        const what = `${shape.name}, essai ${trial}`;
        expect(finite, what).toBe(true);
        expect(maxRadius, what).toBeLessThanOrEqual(MAX_RADIUS + 1e-6);
        expect(maxFactor, what).toBeLessThanOrEqual(MAX_FACTOR + 1e-5);
        expect(minFactor, what).toBeGreaterThanOrEqual(0.6 - 1e-5);
      }
    }
  });
});

describe('axisExtent', () => {
  it('hypersphère : [−1, 1] pour toute rotation et tout axe', () => {
    for (const n of DIMS) {
      const s = createShape({ kind: 'hypersphere', dim: n });
      const R = rotationFromAngles(n, randomAngles(n, rng(n)));
      for (let axis = 0; axis < n; axis++) expect(axisExtent(s, R, axis)).toEqual([-1, 1]);
    }
  });

  it('polytopes : min et max des sommets tournés, pour chaque axe', () => {
    const random = rng(77);
    for (const shape of allShapes()) {
      if (shape.kind !== 'polytope') continue;
      const n = shape.dim;
      const R = rotationFromAngles(n, randomAngles(n, random));
      const rotated = transformPoints(R, shape.wireframe.vertices, shape.wireframe.vertexCount);
      for (let axis = 0; axis < n; axis++) {
        let lo = Infinity;
        let hi = -Infinity;
        for (let v = 0; v < shape.wireframe.vertexCount; v++) {
          lo = Math.min(lo, rotated[v * n + axis]);
          hi = Math.max(hi, rotated[v * n + axis]);
        }
        const [a, b] = axisExtent(shape, R, axis);
        expect(a).toBeCloseTo(lo, 14);
        expect(b).toBeCloseTo(hi, 14);
      }
    }
  });

  it('valeurs connues sans rotation', () => {
    expect(axisExtent(polytope('hypercube', 4), identity(4), 3)).toEqual([-0.5, 0.5]);
    expect(axisExtent(polytope('simplex', 4), identity(4), 3)).toEqual([-0.25, 1]);
    expect(axisExtent(polytope('cell16', 4), identity(4), 3)).toEqual([-1, 1]);
    expect(axisExtent(polytope('cell24', 4), identity(4), 3)).toEqual([-Math.SQRT1_2, Math.SQRT1_2]);
    for (const n of DIMS) {
      const s = 1 / Math.sqrt(n);
      for (let axis = 0; axis < n; axis++) expect(axisExtent(polytope('hypercube', n), identity(n), axis)).toEqual([-s, s]);
      const [lo, hi] = axisExtent(polytope('simplex', n), identity(n), n - 1);
      expect(lo).toBeCloseTo(-1 / n, 15);
      expect(hi).toBe(1);
    }
    // Rotation de 45° dans XW : W du tesseract dans [−√2/2, √2/2].
    const [lo, hi] = axisExtent(polytope('hypercube', 4), planeRotation(4, 0, 3, Math.PI / 4), 3);
    expect(lo).toBeCloseTo(-Math.SQRT1_2, 15);
    expect(hi).toBeCloseTo(Math.SQRT1_2, 15);
  });

  it('4D : c’est exactement la plage de W où la coupe est non vide (toutes formes, rotations aléatoires)', () => {
    const random = rng(4040);
    const shapes = shapeCatalog()
      .filter((info) => info.dims.includes(4))
      .map((info) => createShape({ kind: info.kind, dim: 4 }));
    expect(shapes).toHaveLength(5);
    for (const shape of shapes) {
      for (let trial = 0; trial < 25; trial++) {
        const R = trial === 0 ? identity(4) : rotationFromAngles(4, randomAngles(4, random));
        const [lo, hi] = axisExtent(shape, R, 3);
        const at = (w: number) => sliceShape(shape, { rotation: R, offsets: [w] }).kind;
        const what = `${shape.name}, essai ${trial}`;
        expect(at(hi + 1e-6), what).toBe('empty');
        expect(at(lo - 1e-6), what).toBe('empty');
        expect(at(hi - 1e-6), what).not.toBe('empty');
        expect(at(lo + 1e-6), what).not.toBe('empty');
        expect(at(hi), what).not.toBe('empty'); // coupe tangente : point, segment ou face
        expect(at((lo + hi) / 2), what).not.toBe('empty');
      }
    }
  });

  it.each([5, 6, 7, 8])('%iD : majorant de la plage de chaque décalage, atteint au sommet extrême', (n) => {
    const random = rng(4100 + n);
    const shapes = shapeCatalog()
      .filter((info) => info.dims.includes(n))
      .map((info) => createShape({ kind: info.kind, dim: n }));
    for (const shape of shapes) {
      for (let trial = 0; trial < 6; trial++) {
        const R = rotationFromAngles(n, randomAngles(n, random));
        const rotated = transformPoints(R, shape.wireframe.vertices, shape.wireframe.vertexCount);
        for (let k = 0; k < n - 3; k++) {
          const [lo, hi] = axisExtent(shape, R, 3 + k);
          const offsets = Array.from({ length: n - 3 }, () => (random() * 2 - 1) * 0.3);
          const what = `${shape.name}, essai ${trial}, axe ${3 + k}`;
          offsets[k] = hi + 1e-6;
          expect(sliceShape(shape, { rotation: R, offsets }).kind, what).toBe('empty');
          offsets[k] = lo - 1e-6;
          expect(sliceShape(shape, { rotation: R, offsets }).kind, what).toBe('empty');
          if (shape.kind === 'polytope') {
            // Les autres décalages pris sur le sommet qui réalise le max : la coupe le contient.
            let top = 0;
            for (let v = 1; v < shape.wireframe.vertexCount; v++) {
              if (rotated[v * n + 3 + k] > rotated[top * n + 3 + k]) top = v;
            }
            const through = Array.from({ length: n - 3 }, (_, j) => rotated[top * n + 3 + j]);
            expect(through[k]).toBeCloseTo(hi, 14);
            expect(sliceShape(shape, { rotation: R, offsets: through }).kind, what).not.toBe('empty');
          } else {
            const through = new Array<number>(n - 3).fill(0);
            through[k] = hi;
            expect(sliceShape(shape, { rotation: R, offsets: through }).kind, what).toBe('sphere');
          }
        }
      }
    }
  });

  it('valide ses entrées et ne les modifie pas', () => {
    const t = polytope('hypercube', 4);
    for (const axis of [-1, 4, 1.5, Number.NaN]) {
      expect(() => axisExtent(t, identity(4), axis), String(axis)).toThrow(RangeError);
    }
    expect(() => axisExtent(t, identity(5), 3)).toThrow(RangeError);
    const bad: Matrix = { n: 4, data: identity(4).data.map((x, i) => (i === 7 ? Infinity : x)) };
    expect(() => axisExtent(t, bad, 3)).toThrow(RangeError);
    const sphere = createShape({ kind: 'hypersphere', dim: 6 });
    expect(() => axisExtent(sphere, identity(6), 6)).toThrow(RangeError);

    const R = rotationFromAngles(4, [0.1, 0.2, 0.3, 0.4, 0.5, 0.6]);
    const before = Array.from(R.data);
    const verts = Array.from(t.wireframe.vertices);
    axisExtent(t, R, 3);
    expect(Array.from(R.data)).toEqual(before);
    expect(Array.from(t.wireframe.vertices)).toEqual(verts);
  });
});
