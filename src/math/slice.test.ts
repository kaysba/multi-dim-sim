import { describe, expect, it } from 'vitest';
import {
  createShape,
  EPS,
  identity,
  multiply,
  planeRotation,
  projectShape,
  rotationFromAngles,
  sliceShape,
  transformPoints,
} from './index';
import type { Matrix, PolytopeShape, Slice3D, SphereShape } from './index';
import {
  boundingBox,
  checkPolytopeSlice,
  hypercubeSliceVerticesDual,
  newellNormal,
  randomAngles,
  rng,
  samePointSet,
  signedVolume,
  vertexOf,
  type PolytopeSlice,
} from './test-helpers';

const DIMS = [4, 5, 6, 7, 8];
const H = Math.SQRT1_2; // √2/2

function hypercube(n: number): PolytopeShape {
  const shape = createShape({ kind: 'hypercube', dim: n });
  if (shape.kind !== 'polytope') throw new Error('polytope attendu');
  return shape;
}

function polytope(s: Slice3D): PolytopeSlice {
  expect(s.kind).toBe('polytope');
  if (s.kind !== 'polytope') throw new Error(`coupe ${s.kind}`);
  return s;
}

function expectValid(s: PolytopeSlice): void {
  expect(checkPolytopeSlice(s)).toEqual([]);
}

function counts(s: PolytopeSlice): [number, number, number] {
  return [s.vertexCount, s.edgeCount, s.faces.length];
}

function vertices(s: PolytopeSlice): [number, number, number][] {
  return Array.from({ length: s.vertexCount }, (_, k) => vertexOf(s, k));
}

/** Les 2³ coins d'une boîte [−hx, hx] × [−hy, hy] × [−hz, hz]. */
function boxCorners(hx: number, hy: number, hz: number): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (const x of [-hx, hx]) for (const y of [-hy, hy]) for (const z of [-hz, hz]) out.push([x, y, z]);
  return out;
}

/** w_max = max sur les sommets du W (axe 3) dans le repère vue. */
function maxW(shape: PolytopeShape, r: Matrix): number {
  const n = shape.dim;
  const p = transformPoints(r, shape.wireframe.vertices, shape.wireframe.vertexCount);
  let m = -Infinity;
  for (let v = 0; v < shape.wireframe.vertexCount; v++) m = Math.max(m, p[v * n + 3]);
  return m;
}

describe('sliceShape — tesseract non tourné', () => {
  const t = hypercube(4);
  const R = identity(4);

  it('en w = 0 : cube [−½, ½]³ (8 sommets, 12 arêtes, 6 faces)', () => {
    const s = polytope(sliceShape(t, { rotation: R, offsets: [0] }));
    expect(counts(s)).toEqual([8, 12, 6]);
    expect(samePointSet(vertices(s), boxCorners(0.5, 0.5, 0.5), 1e-12)).toBe(true);
    for (const f of s.faces) expect(f).toHaveLength(4);
    expect(signedVolume(s)).toBeCloseTo(1, 12);
    expectValid(s);
  });

  it.each([0.4, -0.4, 0.25, -0.49])('en w = %f : le même cube', (w) => {
    const s = polytope(sliceShape(t, { rotation: R, offsets: [w] }));
    expect(counts(s)).toEqual([8, 12, 6]);
    expect(samePointSet(vertices(s), boxCorners(0.5, 0.5, 0.5), 1e-12)).toBe(true);
    expectValid(s);
  });

  it.each([0.5001, -0.5001, 0.51, 0.6, -0.75, 1, -1, 3])('en w = %f (|w| > ½) : vide', (w) => {
    expect(sliceShape(t, { rotation: R, offsets: [w] })).toEqual({ kind: 'empty' });
  });

  it('en w = ±½ exactement : la facette cubique elle-même (coupe tangente, pas le vide)', () => {
    for (const w of [0.5, -0.5]) {
      const s = polytope(sliceShape(t, { rotation: R, offsets: [w] }));
      expect(counts(s)).toEqual([8, 12, 6]);
      expectValid(s);
    }
    // Le vide commence au-delà de EPS.
    expect(sliceShape(t, { rotation: R, offsets: [0.5 + 10 * EPS] }).kind).toBe('empty');
  });

  it('chaque face est orientée vers l’extérieur (produit mixte > 0) et CCW vu de l’extérieur', () => {
    const s = polytope(sliceShape(t, { rotation: R, offsets: [0.1] }));
    for (const f of s.faces) {
      const [p0, p1, p2] = [vertexOf(s, f[0]), vertexOf(s, f[1]), vertexOf(s, f[2])];
      const e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
      const e2 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
      const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      // Le centre du cube est l'origine : (e1 × e2) · p0 > 0 ⇔ normale sortante.
      expect(n[0] * p0[0] + n[1] * p0[1] + n[2] * p0[2]).toBeGreaterThan(0);
      // La normale de la face est la direction de l'axe portant la face.
      const nn = newellNormal(f.map((v) => vertexOf(s, v)));
      const axis = nn.map(Math.abs).indexOf(Math.max(...nn.map(Math.abs)));
      expect(Math.sign(nn[axis])).toBe(Math.sign(p0[axis]));
    }
  });
});

describe('sliceShape — tesseract tourné de 45° dans XW', () => {
  const t = hypercube(4);
  const R = planeRotation(4, 0, 3, Math.PI / 4);

  it('en w = 0 : prisme rectangulaire √2 × 1 × 1', () => {
    const s = polytope(sliceShape(t, { rotation: R, offsets: [0] }));
    expect(counts(s)).toEqual([8, 12, 6]);
    // x : |x·cos 45°| ≤ ½ et |x·sin 45°| ≤ ½ ⇒ |x| ≤ ½/cos 45° = √2/2 ; y, z inchangés.
    expect(samePointSet(vertices(s), boxCorners(H, 0.5, 0.5), 1e-12)).toBe(true);
    const { min, max } = boundingBox(s);
    expect(max[0] - min[0]).toBeCloseTo(Math.SQRT2, 12);
    expect(max[1] - min[1]).toBeCloseTo(1, 12);
    expect(max[2] - min[2]).toBeCloseTo(1, 12);
    expect(signedVolume(s)).toBeCloseTo(Math.SQRT2, 12);
    expectValid(s);
  });

  it.each([0.1, -0.2, 0.5, -0.6])('en w = %f : prisme (√2 − 2|w|) × 1 × 1', (w) => {
    const s = polytope(sliceShape(t, { rotation: R, offsets: [w] }));
    expect(counts(s)).toEqual([8, 12, 6]);
    expect(samePointSet(vertices(s), boxCorners(H - Math.abs(w), 0.5, 0.5), 1e-12)).toBe(true);
    expect(signedVolume(s)).toBeCloseTo(Math.SQRT2 - 2 * Math.abs(w), 12);
    expectValid(s);
  });

  it('en w = √2/2 : coupe tangente à une 2-face → carré plat (1 face, 4 sommets, 4 arêtes)', () => {
    const s = polytope(sliceShape(t, { rotation: R, offsets: [H] }));
    expect(counts(s)).toEqual([4, 4, 1]);
    expect(samePointSet(vertices(s), [[0, -0.5, -0.5], [0, -0.5, 0.5], [0, 0.5, -0.5], [0, 0.5, 0.5]], 1e-12)).toBe(true);
    expectValid(s);
  });

  it('au-delà de √2/2 : vide', () => {
    expect(sliceShape(t, { rotation: R, offsets: [H + 1e-6] }).kind).toBe('empty');
    expect(sliceShape(t, { rotation: R, offsets: [-0.8] }).kind).toBe('empty');
  });
});

describe('sliceShape — coupes dégénérées (tangentes)', () => {
  const t = hypercube(4);

  it('tangente à un sommet → un point', () => {
    const R = rotationFromAngles(4, [0.3, -0.5, 0.7, 0.2, 0.9, -0.4]);
    const w = maxW(t, R);
    const s = polytope(sliceShape(t, { rotation: R, offsets: [w] }));
    expect(counts(s)).toEqual([1, 0, 0]);
    // Le point est la projection 3D du sommet le plus haut en W.
    const p = transformPoints(R, t.wireframe.vertices, 16);
    let top = 0;
    for (let v = 1; v < 16; v++) if (p[4 * v + 3] > p[4 * top + 3]) top = v;
    expect(Math.hypot(s.vertices[0] - p[4 * top], s.vertices[1] - p[4 * top + 1], s.vertices[2] - p[4 * top + 2])).toBeLessThan(1e-9);
    expectValid(s);
    // Juste en dessous : petit tétraèdre ; juste au-dessus : vide.
    const below = polytope(sliceShape(t, { rotation: R, offsets: [w - 1e-3] }));
    expect(counts(below)).toEqual([4, 6, 4]);
    expectValid(below);
    expect(sliceShape(t, { rotation: R, offsets: [w + 1e-6] }).kind).toBe('empty');
  });

  it('tangente à une arête → un segment de longueur 1', () => {
    // Rotations XW et YW seulement : W_vue ne dépend pas de z, le maximum est atteint sur une arête en z.
    const R = rotationFromAngles(4, [0, 0, 0.6, 0, 0.35, 0]);
    const w = maxW(t, R);
    const s = polytope(sliceShape(t, { rotation: R, offsets: [w] }));
    expect(counts(s)).toEqual([2, 1, 0]);
    const [a, b] = vertices(s);
    expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeCloseTo(1, 9);
    expect(Math.abs(a[2] - b[2])).toBeCloseTo(1, 9); // le long de z
    expectValid(s);
    // Juste en dessous : prisme triangulaire fin (6 sommets, 9 arêtes, 5 faces).
    const below = polytope(sliceShape(t, { rotation: R, offsets: [w - 1e-3] }));
    expect(counts(below)).toEqual([6, 9, 5]);
    expectValid(below);
  });

  it('tangente à une 2-face dans une rotation générique de la face → polygone plat', () => {
    const R = multiply(planeRotation(4, 0, 1, 0.4), planeRotation(4, 0, 3, Math.PI / 4));
    const s = polytope(sliceShape(t, { rotation: R, offsets: [maxW(t, R)] }));
    expect(counts(s)).toEqual([4, 4, 1]);
    expectValid(s);
  });

  it('coupe exactement par une facette d’un tesseract tourné dans XY → cube tourné complet', () => {
    const R = planeRotation(4, 0, 1, 0.5);
    const s = polytope(sliceShape(t, { rotation: R, offsets: [0.5] }));
    expect(counts(s)).toEqual([8, 12, 6]);
    expect(signedVolume(s)).toBeCloseTo(1, 12);
    expectValid(s);
  });
});

describe('sliceShape — hypercubes 5D à 8D', () => {
  it.each(DIMS)('non tourné, décalages intérieurs : cube de demi-côté 1/√n en %iD', (n) => {
    const s = 1 / Math.sqrt(n);
    const offsets = Array.from({ length: n - 3 }, (_, k) => (k % 2 ? -0.5 : 0.5) * s);
    const out = polytope(sliceShape(hypercube(n), { rotation: identity(n), offsets }));
    expect(counts(out)).toEqual([8, 12, 6]);
    expect(samePointSet(vertices(out), boxCorners(s, s, s), 1e-12)).toBe(true);
    expectValid(out);
  });

  it.each(DIMS)('non tourné, un décalage au-delà de 1/√n : vide en %iD', (n) => {
    const s = 1 / Math.sqrt(n);
    for (let k = 0; k < n - 3; k++) {
      const offsets = new Array<number>(n - 3).fill(0);
      offsets[k] = s * 1.01;
      expect(sliceShape(hypercube(n), { rotation: identity(n), offsets }).kind).toBe('empty');
      offsets[k] = -s * 1.01;
      expect(sliceShape(hypercube(n), { rotation: identity(n), offsets }).kind).toBe('empty');
    }
  });

  it('une rotation dans le plan WV (5D) ne change pas la coupe passant par l’origine', () => {
    const out = polytope(sliceShape(hypercube(5), { rotation: planeRotation(5, 3, 4, 0.7), offsets: [0, 0] }));
    const s = 1 / Math.sqrt(5);
    expect(samePointSet(vertices(out), boxCorners(s, s, s), 1e-12)).toBe(true);
  });

  it('une rotation dans XYZ seulement donne le cube tourné', () => {
    const R = multiply(planeRotation(6, 0, 1, 0.3), planeRotation(6, 1, 2, -1.1));
    const out = polytope(sliceShape(hypercube(6), { rotation: R, offsets: [0.1, 0, -0.2] }));
    const s = 1 / Math.sqrt(6);
    const expected = boxCorners(s, s, s).map(([x, y, z]) => {
      const p = transformPoints(R, Float64Array.of(x, y, z, 0, 0, 0), 1);
      return [p[0], p[1], p[2]] as [number, number, number];
    });
    expect(samePointSet(vertices(out), expected, 1e-12)).toBe(true);
    expect(signedVolume(out)).toBeCloseTo((2 * s) ** 3, 12);
    expectValid(out);
  });
});

describe('sliceShape — oracle indépendant (rotations et décalages aléatoires)', () => {
  it.each(DIMS)('sommets = intersections avec les (n−3)-faces, surface fermée bien orientée, en %iD', (n) => {
    const random = rng(1000 + n);
    const shape = hypercube(n);
    const s = 1 / Math.sqrt(n);
    let nonEmpty = 0;
    for (let trial = 0; trial < 40; trial++) {
      const R = rotationFromAngles(n, randomAngles(n, random));
      const offsets = Array.from({ length: n - 3 }, () => (random() * 2 - 1) * 0.6 * s);
      const out = sliceShape(shape, { rotation: R, offsets });
      const expected = hypercubeSliceVerticesDual(n, R, offsets);
      if (out.kind === 'empty') {
        expect(expected).toHaveLength(0);
        continue;
      }
      const p = polytope(out);
      nonEmpty++;
      expect(samePointSet(vertices(p), expected, 1e-9)).toBe(true);
      expectValid(p);
      expect(p.faces.length).toBeGreaterThanOrEqual(4);
      expect(p.faces.length).toBeLessThanOrEqual(2 * n);
      // Chaque sommet relevé en ND et ramené au repère objet est sur le bord de l'hypercube.
      const Rt = Array.from({ length: n * n }, (_, k) => R.data[(k % n) * n + Math.floor(k / n)]);
      for (const [x, y, z] of vertices(p)) {
        const view = [x, y, z, ...offsets];
        const obj = Array.from({ length: n }, (_, i) => view.reduce((acc, vj, j) => acc + Rt[i * n + j] * vj, 0));
        expect(Math.max(...obj.map(Math.abs))).toBeCloseTo(s, 9);
      }
    }
    expect(nonEmpty).toBeGreaterThan(20);
  });
});

describe('sliceShape — robustesse (angles et décalages particuliers)', () => {
  const SPECIAL = [0, Math.PI / 6, Math.PI / 4, Math.PI / 3, Math.PI / 2, Math.PI, -Math.PI / 4, 2 * Math.PI];

  it.each(DIMS)('aucun NaN, structure toujours cohérente en %iD', (n) => {
    const random = rng(77 + n);
    const shape = hypercube(n);
    const s = 1 / Math.sqrt(n);
    const specialOffsets = [0, s, -s, s / 2, H * s * 2, 1e-17, -1e-17];
    const kinds = new Set<string>();
    for (let trial = 0; trial < 150; trial++) {
      // Quelques plans seulement reçoivent un angle « remarquable », les autres 0.
      const angles = Array.from({ length: (n * (n - 1)) / 2 }, () =>
        random() < 0.3 ? SPECIAL[Math.floor(random() * SPECIAL.length)] : 0,
      );
      const R = rotationFromAngles(n, angles);
      const offsets = Array.from({ length: n - 3 }, () =>
        random() < 0.6 ? specialOffsets[Math.floor(random() * specialOffsets.length)] : (random() * 2 - 1) * s,
      );
      const out = sliceShape(shape, { rotation: R, offsets });
      if (out.kind === 'empty') {
        kinds.add('empty');
        continue;
      }
      const p = polytope(out);
      kinds.add(p.faces.length === 0 ? (p.vertexCount === 1 ? 'point' : 'segment') : p.faces.length === 1 ? 'plat' : 'solide');
      const issues = checkPolytopeSlice(p);
      if (issues.length > 0) {
        throw new Error(`angles=${JSON.stringify(angles)} offsets=${JSON.stringify(offsets)} : ${issues.join(' ; ')}`);
      }
    }
    expect(kinds.has('solide')).toBe(true);
  });

  it('w au voisinage immédiat des positions critiques reste cohérent (tesseract)', () => {
    const t = hypercube(4);
    const R = rotationFromAngles(4, [0.2, 0.4, 0.6, 0.8, 1.0, 1.2]);
    const top = maxW(t, R);
    for (const w of [0, 0.5, -0.5, top, -top, top - 1e-9, top - 1e-7, top - 1e-5, top + 1e-9]) {
      const out = sliceShape(t, { rotation: R, offsets: [w] });
      if (out.kind === 'polytope') expect(checkPolytopeSlice(out)).toEqual([]);
    }
  });
});

describe('sliceShape — polytope quelconque (16-cell construit à la main)', () => {
  // 16-cell : sommets ±e_i (circonrayon 1), 16 facettes σ·x ≤ 1, σ ∈ {±1}⁴, normalisées : (σ/2)·x ≤ ½.
  const normals: number[] = [];
  for (let m = 0; m < 16; m++) for (let k = 0; k < 4; k++) normals.push((m >> k) & 1 ? 0.5 : -0.5);
  const cell16: PolytopeShape = {
    kind: 'polytope',
    spec: { kind: 'cell16', dim: 4 },
    name: '16-cell (test)',
    dim: 4,
    wireframe: { dim: 4, vertexCount: 0, vertices: new Float64Array(0), edgeCount: 0, edges: new Uint32Array(0) },
    halfSpaces: { dim: 4, count: 16, normals: Float64Array.from(normals), offsets: new Float64Array(16).fill(0.5) },
  };

  it.each([0, 0.5, -0.25])('en w = %f : octaèdre de rayon 1 − |w| (6 sommets, 12 arêtes, 8 faces)', (w) => {
    const s = polytope(sliceShape(cell16, { rotation: identity(4), offsets: [w] }));
    expect(counts(s)).toEqual([6, 12, 8]);
    const r = 1 - Math.abs(w);
    const expected: [number, number, number][] = [[r, 0, 0], [-r, 0, 0], [0, r, 0], [0, -r, 0], [0, 0, r], [0, 0, -r]];
    expect(samePointSet(vertices(s), expected, 1e-12)).toBe(true);
    for (const f of s.faces) expect(f).toHaveLength(3);
    expect(signedVolume(s)).toBeCloseTo((4 / 3) * r ** 3, 12);
    expectValid(s);
  });

  it('en w = 1 : le sommet e_3 ; au-delà : vide', () => {
    expect(counts(polytope(sliceShape(cell16, { rotation: identity(4), offsets: [1] })))).toEqual([1, 0, 0]);
    expect(sliceShape(cell16, { rotation: identity(4), offsets: [1.001] }).kind).toBe('empty');
  });

  it('tourné aléatoirement : coupes valides', () => {
    const random = rng(16);
    for (let trial = 0; trial < 30; trial++) {
      const out = sliceShape(cell16, { rotation: rotationFromAngles(4, randomAngles(4, random)), offsets: [(random() * 2 - 1) * 0.6] });
      if (out.kind === 'polytope') expectValid(out);
    }
  });
});

describe('sliceShape — hypersphère (forme construite à la main)', () => {
  function sphere(dim: number, radius: number): SphereShape {
    return {
      kind: 'sphere',
      spec: { kind: 'hypersphere', dim },
      name: 'Hypersphère (test)',
      dim,
      radius,
      wireframe: { dim, vertexCount: 0, vertices: new Float64Array(0), edgeCount: 0, edges: new Uint32Array(0) },
    };
  }

  it.each([0, 0.3, -0.6, 0.99])('4D, R = 1, w = %f : sphère de rayon √(1 − w²) centrée à l’origine', (w) => {
    const out = sliceShape(sphere(4, 1), { rotation: identity(4), offsets: [w] });
    expect(out.kind).toBe('sphere');
    if (out.kind !== 'sphere') return;
    expect(out.radius).toBeCloseTo(Math.sqrt(1 - w * w), 14);
    expect(out.center).toEqual([0, 0, 0]);
  });

  it('6D, R = 2 : rayon √(R² − Σw²), indépendant de la rotation', () => {
    const offsets = [0.5, -1, 0.7];
    const expected = Math.sqrt(4 - (0.25 + 1 + 0.49));
    for (const R of [identity(6), rotationFromAngles(6, randomAngles(6, rng(6)))]) {
      const out = sliceShape(sphere(6, 2), { rotation: R, offsets });
      expect(out.kind === 'sphere' && out.radius).toBeCloseTo(expected, 14);
    }
  });

  it('vide si Σw² > R² ; rayon 0 si Σw² = R²', () => {
    expect(sliceShape(sphere(4, 1), { rotation: identity(4), offsets: [1.001] })).toEqual({ kind: 'empty' });
    expect(sliceShape(sphere(4, 1), { rotation: identity(4), offsets: [-1.5] })).toEqual({ kind: 'empty' });
    expect(sliceShape(sphere(5, 1), { rotation: identity(5), offsets: [0.8, 0.7] })).toEqual({ kind: 'empty' });
    const touching = sliceShape(sphere(5, 1), { rotation: identity(5), offsets: [0.6, 0.8] });
    expect(touching.kind).toBe('sphere');
    expect(touching.kind === 'sphere' && touching.radius).toBeLessThan(1e-7);
    const exact = sliceShape(sphere(4, 1), { rotation: identity(4), offsets: [1] });
    expect(exact).toEqual({ kind: 'sphere', center: [0, 0, 0], radius: 0 });
  });

  it.each([4, 8])('8 axes au total en %iD : aucun NaN', (n) => {
    const random = rng(n);
    for (let t = 0; t < 50; t++) {
      const offsets = Array.from({ length: n - 3 }, () => (random() * 2 - 1) * 0.8);
      const out = sliceShape(sphere(n, 1), { rotation: identity(n), offsets });
      if (out.kind === 'sphere') expect(Number.isFinite(out.radius) && out.radius >= 0).toBe(true);
    }
  });
});

describe('sliceShape — validation des entrées', () => {
  const t = hypercube(4);

  it('refuse un nombre de décalages ≠ n − 3', () => {
    expect(() => sliceShape(t, { rotation: identity(4), offsets: [] })).toThrow(RangeError);
    expect(() => sliceShape(t, { rotation: identity(4), offsets: [0, 0] })).toThrow(RangeError);
  });

  it('refuse une rotation de mauvaise taille ou non finie, un décalage non fini', () => {
    expect(() => sliceShape(t, { rotation: identity(5), offsets: [0] })).toThrow(RangeError);
    const bad: Matrix = { n: 4, data: identity(4).data.map((x, i) => (i === 0 ? Number.NaN : x)) };
    expect(() => sliceShape(t, { rotation: bad, offsets: [0] })).toThrow(RangeError);
    expect(() => sliceShape(t, { rotation: identity(4), offsets: [Number.NaN] })).toThrow(RangeError);
    expect(() => sliceShape(t, { rotation: identity(4), offsets: [Infinity] })).toThrow(RangeError);
  });

  it('accepte un Float64Array comme décalages et ne modifie pas ses entrées', () => {
    const R = rotationFromAngles(4, [0.1, 0.2, 0.3, 0.4, 0.5, 0.6]);
    const before = Array.from(R.data);
    const offsets = Float64Array.of(0.1);
    expectValid(polytope(sliceShape(t, { rotation: R, offsets })));
    expect(Array.from(R.data)).toEqual(before);
    expect(offsets[0]).toBe(0.1);
  });
});

describe('performance (8D : 256 sommets, 16 demi-espaces)', () => {
  it('projection + coupe tiennent largement dans une frame', () => {
    const shape = hypercube(8);
    const random = rng(8);
    const frames = 200;
    const rotations = Array.from({ length: frames }, () => rotationFromAngles(8, randomAngles(8, random)));
    const offsets = [0.05, -0.1, 0.02, 0, 0.08];
    // Échauffement (JIT).
    for (let k = 0; k < 20; k++) {
      projectShape(shape, rotations[k], { mode: 'perspective', viewDistance: 3 });
      sliceShape(shape, { rotation: rotations[k], offsets });
    }
    const start = performance.now();
    for (let k = 0; k < frames; k++) {
      const R = rotationFromAngles(8, randomAngles(8, random));
      projectShape(shape, R, { mode: 'perspective', viewDistance: 3 });
      sliceShape(shape, { rotation: R, offsets });
    }
    const perFrame = (performance.now() - start) / frames;
    // Budget d'une frame à 60 fps : 16,7 ms. On exige < 2 ms (marge pour une machine lente).
    expect(perFrame).toBeLessThan(2);
  });
});
