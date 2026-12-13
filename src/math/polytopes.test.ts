import { describe, expect, it } from 'vitest';
import { createShape } from './index';
import type { PolytopeShape, ShapeKind } from './index';
import { simplexVertices } from './shapes/simplex';
import { halfSpaceVertices, pointsOf, rank, sameNdPointSet } from './test-helpers';

const DIMS = [4, 5, 6, 7, 8];

function polytope(kind: ShapeKind, dim: number): PolytopeShape {
  const shape = createShape({ kind, dim });
  if (shape.kind !== 'polytope') throw new Error(`${kind} ${dim}D : polytope attendu`);
  return shape;
}

const dot = (a: ArrayLike<number>, b: ArrayLike<number>): number => {
  let s = 0;
  for (let k = 0; k < a.length; k++) s += a[k] * b[k];
  return s;
};
const dist = (a: ArrayLike<number>, b: ArrayLike<number>): number => {
  let s = 0;
  for (let k = 0; k < a.length; k++) s += (a[k] - b[k]) ** 2;
  return Math.sqrt(s);
};

/** Caractéristiques attendues d'un polytope régulier de circonrayon 1. */
interface Expected {
  readonly kind: ShapeKind;
  readonly dim: number;
  readonly vertices: number;
  readonly edges: number;
  readonly facets: number;
  readonly edgeLength: number;
  /** Inrayon = second membre commun des demi-espaces. */
  readonly inradius: number;
  /** Nombre de facettes passant par chaque sommet. */
  readonly facetsPerVertex: number;
  /** Nombre de sommets sur chaque facette. */
  readonly verticesPerFacet: number;
  /** Degré de chaque sommet dans le graphe des arêtes. */
  readonly degree: number;
}

const CASES: Expected[] = [
  ...DIMS.map(
    (n): Expected => ({
      kind: 'simplex',
      dim: n,
      vertices: n + 1,
      edges: (n * (n + 1)) / 2,
      facets: n + 1,
      edgeLength: Math.sqrt((2 * (n + 1)) / n),
      inradius: 1 / n,
      facetsPerVertex: n,
      verticesPerFacet: n,
      degree: n,
    }),
  ),
  {
    kind: 'cell16',
    dim: 4,
    vertices: 8,
    edges: 24,
    facets: 16,
    edgeLength: Math.SQRT2,
    inradius: 0.5,
    facetsPerVertex: 8,
    verticesPerFacet: 4,
    degree: 6,
  },
  {
    kind: 'cell24',
    dim: 4,
    vertices: 24,
    edges: 96,
    facets: 24,
    edgeLength: 1,
    inradius: Math.SQRT1_2,
    facetsPerVertex: 6,
    verticesPerFacet: 6,
    degree: 8,
  },
  ...DIMS.map(
    (n): Expected => ({
      kind: 'hypercube',
      dim: n,
      vertices: 2 ** n,
      edges: n * 2 ** (n - 1),
      facets: 2 * n,
      edgeLength: 2 / Math.sqrt(n),
      inradius: 1 / Math.sqrt(n),
      facetsPerVertex: n,
      verticesPerFacet: 2 ** (n - 1),
      degree: n,
    }),
  ),
];

const label = (c: Expected) => `${c.kind} ${c.dim}D`;

describe.each(CASES.map((c) => [label(c), c] as const))('polytope régulier %s', (_, c) => {
  const shape = polytope(c.kind, c.dim);
  const n = c.dim;
  const { wireframe: wf, halfSpaces: hs } = shape;
  const verts = pointsOf(wf.vertices, n);
  const normals = pointsOf(hs.normals, n);

  it('a les bons comptages et des tableaux de la bonne taille', () => {
    expect(shape.kind).toBe('polytope');
    expect(shape.dim).toBe(n);
    expect(shape.spec).toEqual({ kind: c.kind, dim: n });
    expect(wf.dim).toBe(n);
    expect(wf.vertexCount).toBe(c.vertices);
    expect(wf.vertices).toHaveLength(c.vertices * n);
    expect(wf.edgeCount).toBe(c.edges);
    expect(wf.edges).toHaveLength(2 * c.edges);
    expect(hs.dim).toBe(n);
    expect(hs.count).toBe(c.facets);
    expect(hs.normals).toHaveLength(c.facets * n);
    expect(hs.offsets).toHaveLength(c.facets);
  });

  it('est centré, de circonrayon 1, à sommets distincts', () => {
    const radiusError = Math.max(...verts.map((p) => Math.abs(Math.hypot(...p) - 1)));
    expect(radiusError).toBeLessThan(1e-14);
    for (let k = 0; k < n; k++) {
      expect(Math.abs(verts.reduce((s, p) => s + p[k], 0))).toBeLessThan(1e-13);
    }
    let minDist = Infinity;
    for (let a = 0; a < verts.length; a++) {
      for (let b = a + 1; b < verts.length; b++) minDist = Math.min(minDist, dist(verts[a], verts[b]));
    }
    expect(minDist).toBeGreaterThan(0.1);
  });

  it('a des arêtes uniques, de longueur uniforme, qui sont exactement les paires à distance minimale', () => {
    const keys = new Set<string>();
    const degree = new Array<number>(c.vertices).fill(0);
    let lengthError = 0;
    for (let e = 0; e < wf.edgeCount; e++) {
      const a = wf.edges[2 * e];
      const b = wf.edges[2 * e + 1];
      expect(a < c.vertices && b < c.vertices && a !== b, `arête ${e} (${a}, ${b})`).toBe(true);
      keys.add(`${Math.min(a, b)},${Math.max(a, b)}`);
      degree[a]++;
      degree[b]++;
      lengthError = Math.max(lengthError, Math.abs(dist(verts[a], verts[b]) - c.edgeLength));
    }
    expect(lengthError).toBeLessThan(1e-13);
    expect(keys.size).toBe(c.edges);
    expect(degree.every((d) => d === c.degree)).toBe(true);
    // Paires à distance minimale = arêtes (aucune paire plus proche que l'arête).
    let minDist = Infinity;
    const closest: string[] = [];
    for (let a = 0; a < verts.length; a++) {
      for (let b = a + 1; b < verts.length; b++) {
        const d = dist(verts[a], verts[b]);
        minDist = Math.min(minDist, d);
        if (d < c.edgeLength + 1e-12) closest.push(`${a},${b}`);
      }
    }
    expect(minDist).toBeGreaterThan(c.edgeLength - 1e-12);
    expect(closest).toHaveLength(c.edges);
    expect(closest.every((k) => keys.has(k))).toBe(true);
  });

  it('a des demi-espaces à normales unitaires distinctes et second membre = inrayon', () => {
    for (const nv of normals) expect(Math.hypot(...nv)).toBeCloseTo(1, 14);
    expect(new Set(normals.map((nv) => nv.map((x) => x.toFixed(12)).join(','))).size).toBe(c.facets);
    for (const b of hs.offsets) expect(b).toBeCloseTo(c.inradius, 14);
  });

  it('chaque sommet satisfait toutes les inégalités, avec égalité sur le bon nombre de facettes', () => {
    const onFacet = new Array<number>(c.facets).fill(0);
    let worstExcess = -Infinity;
    const activeCounts = verts.map((p) => {
      let active = 0;
      normals.forEach((nv, h) => {
        const s = dot(nv, p);
        worstExcess = Math.max(worstExcess, s - hs.offsets[h]);
        if (Math.abs(s - hs.offsets[h]) < 1e-12) {
          active++;
          onFacet[h]++;
        }
      });
      return active;
    });
    expect(worstExcess).toBeLessThanOrEqual(1e-12);
    expect(new Set(activeCounts)).toEqual(new Set([c.facetsPerVertex]));
    expect(new Set(onFacet)).toEqual(new Set([c.verticesPerFacet]));
  });

  it('chaque facette est une vraie facette : ses sommets engendrent un hyperplan affine', () => {
    normals.forEach((nv, h) => {
      const on = verts.filter((p) => Math.abs(dot(nv, p) - hs.offsets[h]) < 1e-12);
      expect(rank(on.map((p) => p.map((x, k) => x - on[0][k])))).toBe(n - 1);
    });
  });

  it('demi-espaces ↔ sommets : le polytope { N x ≤ b } a exactement ces sommets', () => {
    expect(sameNdPointSet(halfSpaceVertices(hs), verts, 1e-9)).toBe(true);
  });

  it('arêtes ↔ facettes : deux sommets forment une arête ssi leurs facettes communes sont de rang n − 1', () => {
    const facetsOf = verts.map((p) =>
      normals.map((nv, h) => Math.abs(dot(nv, p) - hs.offsets[h]) < 1e-12).flatMap((on, h) => (on ? [h] : [])),
    );
    const keys = new Set<string>();
    for (let e = 0; e < wf.edgeCount; e++) {
      const a = wf.edges[2 * e];
      const b = wf.edges[2 * e + 1];
      keys.add(`${Math.min(a, b)},${Math.max(a, b)}`);
    }
    const mismatches: string[] = [];
    let edgesFound = 0;
    for (let a = 0; a < verts.length; a++) {
      const fa = new Set(facetsOf[a]);
      for (let b = a + 1; b < verts.length; b++) {
        const common = facetsOf[b].filter((h) => fa.has(h));
        const isEdge = common.length >= n - 1 && rank(common.map((h) => normals[h])) === n - 1;
        if (isEdge) edgesFound++;
        if (isEdge !== keys.has(`${a},${b}`)) mismatches.push(`(${a}, ${b})`);
      }
    }
    expect(mismatches).toEqual([]);
    expect(edgesFound).toBe(c.edges);
  });
});

describe('simplexe', () => {
  it.each(DIMS)('v_i · v_j = −1/n pour i ≠ j, facette i de normale −v_i, en %iD', (n) => {
    const shape = polytope('simplex', n);
    const verts = pointsOf(shape.wireframe.vertices, n);
    for (let i = 0; i < verts.length; i++) {
      for (let j = i + 1; j < verts.length; j++) expect(dot(verts[i], verts[j])).toBeCloseTo(-1 / n, 14);
      const normal = Array.from(shape.halfSpaces.normals.subarray(i * n, i * n + n));
      for (let k = 0; k < n; k++) expect(normal[k]).toBeCloseTo(-verts[i][k], 14);
    }
    expect(simplexVertices(n)).toEqual(shape.wireframe.vertices);
  });

  it('5-cell : 4 sommets à W = −1/4 formant un tétraèdre régulier, apex en (0, 0, 0, 1)', () => {
    const verts = pointsOf(polytope('simplex', 4).wireframe.vertices, 4);
    expect(verts[4]).toEqual([0, 0, 0, 1]);
    const base = verts.slice(0, 4);
    for (const p of base) expect(p[3]).toBeCloseTo(-0.25, 15);
    // Tétraèdre aux sommets alternés du cube, de circonrayon √15/4.
    const s = Math.sqrt(15) / 4 / Math.sqrt(3);
    const expected = [
      [s, s, s, -0.25],
      [s, -s, -s, -0.25],
      [-s, s, -s, -0.25],
      [-s, -s, s, -0.25],
    ];
    expect(sameNdPointSet(base, expected, 1e-15)).toBe(true);
  });

  it.each([5, 6, 7, 8])('en %iD : apex v_n = e_{n−1}, et v_0 … v_3 forment une 3-face parallèle à XYZ', (n) => {
    const verts = pointsOf(polytope('simplex', n).wireframe.vertices, n);
    expect(verts[n]).toEqual(Array.from({ length: n }, (_, k) => (k === n - 1 ? 1 : 0)));
    for (let k = 3; k < n; k++) {
      for (let i = 1; i < 4; i++) expect(verts[i][k]).toBe(verts[0][k]);
    }
    // Les apex v_4 … v_n n'ont pas de composante XYZ.
    for (let i = 4; i <= n; i++) expect(verts[i].slice(0, 3)).toEqual([0, 0, 0]);
  });

  it('aucune coordonnée −0 dans les sommets et les normales', () => {
    for (const n of DIMS) {
      const shape = polytope('simplex', n);
      for (const x of shape.wireframe.vertices) expect(Object.is(x, -0)).toBe(false);
      for (const x of shape.halfSpaces.normals) expect(Object.is(x, -0)).toBe(false);
    }
  });
});

describe('16-cell', () => {
  const shape = polytope('cell16', 4);
  const verts = pointsOf(shape.wireframe.vertices, 4);

  it('a pour sommets ±e_i et pour arêtes toutes les paires non antipodales', () => {
    const expected: number[][] = [];
    for (let i = 0; i < 4; i++) {
      for (const s of [1, -1]) expected.push(Array.from({ length: 4 }, (_, k) => (k === i ? s : 0)));
    }
    expect(sameNdPointSet(verts, expected, 0)).toBe(true);
    for (let e = 0; e < shape.wireframe.edgeCount; e++) {
      const a = verts[shape.wireframe.edges[2 * e]];
      const b = verts[shape.wireframe.edges[2 * e + 1]];
      expect(dot(a, b)).toBe(0); // jamais antipodaux (produit −1)
    }
  });

  it('a pour facettes (s/2)·x ≤ 1/2, s ∈ {±1}⁴', () => {
    const normals = pointsOf(shape.halfSpaces.normals, 4);
    const expected: number[][] = [];
    for (let m = 0; m < 16; m++) expected.push(Array.from({ length: 4 }, (_, k) => ((m >> k) & 1 ? 0.5 : -0.5)));
    expect(sameNdPointSet(normals, expected, 0)).toBe(true);
    expect(Array.from(shape.halfSpaces.offsets)).toEqual(new Array(16).fill(0.5));
  });
});

describe('24-cell', () => {
  const shape = polytope('cell24', 4);
  const verts = pointsOf(shape.wireframe.vertices, 4);

  it('a pour sommets les 24 permutations de (±1, ±1, 0, 0)/√2', () => {
    const expected: number[][] = [];
    for (let i = 0; i < 4; i++) {
      for (let j = i + 1; j < 4; j++) {
        for (const si of [1, -1]) {
          for (const sj of [1, -1]) {
            expected.push(Array.from({ length: 4 }, (_, k) => (k === i ? si : k === j ? sj : 0) * Math.SQRT1_2));
          }
        }
      }
    }
    expect(sameNdPointSet(verts, expected, 0)).toBe(true);
  });

  it('a pour facettes ±e_i·x ≤ 1/√2 et ((±1, ±1, ±1, ±1)/2)·x ≤ 1/√2', () => {
    const normals = pointsOf(shape.halfSpaces.normals, 4);
    const expected: number[][] = [];
    for (let i = 0; i < 4; i++) {
      for (const s of [1, -1]) expected.push(Array.from({ length: 4 }, (_, k) => (k === i ? s : 0)));
    }
    for (let m = 0; m < 16; m++) expected.push(Array.from({ length: 4 }, (_, k) => ((m >> k) & 1 ? 0.5 : -0.5)));
    expect(sameNdPointSet(normals, expected, 0)).toBe(true);
    expect(Array.from(shape.halfSpaces.offsets)).toEqual(new Array(24).fill(Math.SQRT1_2));
  });

  it('les 8 voisins de chaque sommet forment un cube (arêtes du cube = arêtes du 24-cell)', () => {
    // Figure de sommet du 24-cell : un cube ; ses 12 arêtes relient des voisins à distance 1.
    const wf = shape.wireframe;
    const adj = verts.map(() => new Set<number>());
    for (let e = 0; e < wf.edgeCount; e++) {
      adj[wf.edges[2 * e]].add(wf.edges[2 * e + 1]);
      adj[wf.edges[2 * e + 1]].add(wf.edges[2 * e]);
    }
    for (let v = 0; v < verts.length; v++) {
      const nb = [...adj[v]];
      let links = 0;
      for (let a = 0; a < nb.length; a++) for (let b = a + 1; b < nb.length; b++) if (adj[nb[a]].has(nb[b])) links++;
      expect(links).toBe(12);
    }
  });
});
