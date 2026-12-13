import { describe, expect, it } from 'vitest';
import { createShape, MAX_DIM, MIN_DIM, shapeCatalog, supportsDim } from './index';
import type { PolytopeShape, Shape, ShapeKind } from './index';

const DIMS = [4, 5, 6, 7, 8];

function hypercube(n: number): PolytopeShape {
  const shape: Shape = createShape({ kind: 'hypercube', dim: n });
  if (shape.kind !== 'polytope') throw new Error('hypercube attendu polytope');
  return shape;
}

function vertex(shape: PolytopeShape, v: number): number[] {
  const n = shape.dim;
  return Array.from(shape.wireframe.vertices.subarray(v * n, v * n + n));
}

describe('hypercube', () => {
  it.each(DIMS)('compte 2ⁿ sommets et n·2ⁿ⁻¹ arêtes en %iD', (n) => {
    const { wireframe } = hypercube(n);
    expect(wireframe.dim).toBe(n);
    expect(wireframe.vertexCount).toBe(2 ** n);
    expect(wireframe.vertices).toHaveLength(2 ** n * n);
    expect(wireframe.edgeCount).toBe(n * 2 ** (n - 1));
    expect(wireframe.edges).toHaveLength(n * 2 ** n);
  });

  it('tesseract : 16 sommets, 32 arêtes, demi-côté 1/2', () => {
    const t = hypercube(4);
    expect(t.wireframe.vertexCount).toBe(16);
    expect(t.wireframe.edgeCount).toBe(32);
    for (const x of t.wireframe.vertices) expect(Math.abs(x)).toBe(0.5);
  });

  it.each(DIMS)('a un circonrayon 1 et des sommets distincts à coordonnées ±1/√n en %iD', (n) => {
    const shape = hypercube(n);
    const s = 1 / Math.sqrt(n);
    const seen = new Set<string>();
    for (let v = 0; v < shape.wireframe.vertexCount; v++) {
      const p = vertex(shape, v);
      expect(Math.hypot(...p)).toBeCloseTo(1, 14);
      for (const x of p) expect(Math.abs(x)).toBe(s);
      seen.add(p.map(Math.sign).join(','));
    }
    expect(seen.size).toBe(2 ** n);
  });

  it.each(DIMS)('a des arêtes uniques, de longueur uniforme 2/√n, entre sommets différant d’une coordonnée, en %iD', (n) => {
    const shape = hypercube(n);
    const { edges, edgeCount, vertexCount } = shape.wireframe;
    const keys = new Set<string>();
    const degree = new Array<number>(vertexCount).fill(0);
    for (let e = 0; e < edgeCount; e++) {
      const a = edges[2 * e];
      const b = edges[2 * e + 1];
      expect(a).toBeLessThan(vertexCount);
      expect(b).toBeLessThan(vertexCount);
      keys.add(`${Math.min(a, b)},${Math.max(a, b)}`);
      degree[a]++;
      degree[b]++;
      const pa = vertex(shape, a);
      const pb = vertex(shape, b);
      expect(pa.filter((x, k) => x !== pb[k])).toHaveLength(1);
      expect(Math.hypot(...pa.map((x, k) => x - pb[k]))).toBeCloseTo(2 / Math.sqrt(n), 14);
    }
    expect(keys.size).toBe(edgeCount);
    expect(degree.every((d) => d === n)).toBe(true);
  });

  it.each(DIMS)('a 2n demi-espaces ±e_i·x ≤ 1/√n, normales unitaires sortantes, cohérents avec les sommets en %iD', (n) => {
    const shape = hypercube(n);
    const hs = shape.halfSpaces;
    const s = 1 / Math.sqrt(n);
    expect(hs.dim).toBe(n);
    expect(hs.count).toBe(2 * n);
    expect(hs.normals).toHaveLength(2 * n * n);
    expect(hs.offsets).toHaveLength(2 * n);
    const axes = new Set<string>();
    for (let h = 0; h < hs.count; h++) {
      const normal = Array.from(hs.normals.subarray(h * n, h * n + n));
      expect(Math.hypot(...normal)).toBe(1);
      expect(normal.filter((x) => x !== 0)).toHaveLength(1);
      axes.add(normal.join(','));
      expect(hs.offsets[h]).toBe(s);
    }
    expect(axes.size).toBe(2 * n);
    // Chaque sommet satisfait toutes les contraintes, avec égalité sur exactement n d'entre elles.
    for (let v = 0; v < shape.wireframe.vertexCount; v++) {
      const p = vertex(shape, v);
      let active = 0;
      for (let h = 0; h < hs.count; h++) {
        let dot = 0;
        for (let k = 0; k < n; k++) dot += hs.normals[h * n + k] * p[k];
        expect(dot).toBeLessThanOrEqual(hs.offsets[h] + 1e-15);
        if (Math.abs(dot - hs.offsets[h]) < 1e-12) active++;
      }
      expect(active).toBe(n);
    }
  });

  it('porte le bon nom, la bonne spec et la bonne dimension', () => {
    expect(hypercube(4).name).toBe('Tesseract');
    for (const n of [5, 6, 7, 8]) expect(hypercube(n).name).toBe(`Hypercube ${n}D`);
    const shape = hypercube(6);
    expect(shape.kind).toBe('polytope');
    expect(shape.dim).toBe(6);
    expect(shape.spec).toEqual({ kind: 'hypercube', dim: 6 });
  });

  it('renvoie des objets neufs à chaque appel (pas d’état partagé)', () => {
    const spec = { kind: 'hypercube' as const, dim: 4 };
    const a = hypercube(4);
    const b = createShape(spec);
    expect(a).not.toBe(b);
    expect(a.wireframe.vertices).not.toBe(b.wireframe.vertices);
    expect(a.spec).not.toBe(spec);
  });
});

const ALL_KINDS: ShapeKind[] = ['hypercube', 'simplex', 'hypersphere', 'cell16', 'cell24'];

describe('catalogue', () => {
  it('liste les cinq formes dans l’ordre du sélecteur, libellés français et dimensions', () => {
    expect(shapeCatalog()).toEqual([
      { kind: 'hypercube', label: 'Hypercube', dims: [4, 5, 6, 7, 8] },
      { kind: 'simplex', label: 'Simplexe', dims: [4, 5, 6, 7, 8] },
      { kind: 'hypersphere', label: 'Hypersphère', dims: [4, 5, 6, 7, 8] },
      { kind: 'cell16', label: '16-cell', dims: [4] },
      { kind: 'cell24', label: '24-cell', dims: [4] },
    ]);
  });

  it('a des dimensions croissantes dans [MIN_DIM, MAX_DIM], toutes constructibles et cohérentes', () => {
    for (const info of shapeCatalog()) {
      expect([...info.dims].sort((a, b) => a - b)).toEqual(info.dims);
      for (const d of info.dims) {
        expect(d).toBeGreaterThanOrEqual(MIN_DIM);
        expect(d).toBeLessThanOrEqual(MAX_DIM);
        expect(supportsDim(info.kind, d)).toBe(true);
        const shape = createShape({ kind: info.kind, dim: d });
        expect(shape.dim).toBe(d);
        expect(shape.spec).toEqual({ kind: info.kind, dim: d });
        expect(shape.wireframe.dim).toBe(d);
        expect(shape.kind).toBe(info.kind === 'hypersphere' ? 'sphere' : 'polytope');
        if (shape.kind === 'polytope') expect(shape.halfSpaces.dim).toBe(d);
      }
    }
  });

  it('donne les noms affichables attendus', () => {
    const name = (kind: ShapeKind, dim: number) => createShape({ kind, dim }).name;
    expect(name('hypercube', 4)).toBe('Tesseract');
    expect(name('simplex', 4)).toBe('5-cell');
    for (const n of [5, 6, 7, 8]) expect(name('simplex', n)).toBe(`Simplexe ${n}D`);
    for (const n of DIMS) expect(name('hypersphere', n)).toBe(`Hypersphère ${n}D`);
    expect(name('cell16', 4)).toBe('16-cell');
    expect(name('cell24', 4)).toBe('24-cell');
  });

  it('renvoie une copie neuve à chaque appel', () => {
    const a = shapeCatalog();
    (a[0].dims as number[]).push(99);
    (a[3].dims as number[]).push(5);
    expect(shapeCatalog()[0].dims).toEqual([4, 5, 6, 7, 8]);
    expect(shapeCatalog()[3].dims).toEqual([4]);
  });

  it.each(ALL_KINDS)('createShape(« %s ») renvoie des objets neufs à chaque appel', (kind) => {
    const a = createShape({ kind, dim: 4 });
    const b = createShape({ kind, dim: 4 });
    expect(a).not.toBe(b);
    expect(a.wireframe.vertices).not.toBe(b.wireframe.vertices);
    expect(a.wireframe.edges).not.toBe(b.wireframe.edges);
    expect(Array.from(a.wireframe.vertices)).toEqual(Array.from(b.wireframe.vertices));
  });
});

describe('supportsDim', () => {
  it('est cohérent avec le catalogue', () => {
    const catalog = shapeCatalog();
    for (const kind of ALL_KINDS) {
      for (let dim = 0; dim <= 10; dim++) {
        const info = catalog.find((i) => i.kind === kind);
        expect(supportsDim(kind, dim)).toBe(
          (info !== undefined && info.dims.includes(dim)) || (dim === 3 && kind !== 'cell24'),
        );
      }
    }
    expect(supportsDim('hypercube', 4.5)).toBe(false);
    expect(supportsDim('cell16', 5)).toBe(false);
    expect(supportsDim('cell24', 8)).toBe(false);
    expect(supportsDim('dodecaplex' as ShapeKind, 4)).toBe(false);
  });
});

describe('createShape (erreurs)', () => {
  it('refuse une dimension non supportée (RangeError, message clair)', () => {
    expect(() => createShape({ kind: 'hypercube', dim: 2 })).toThrow(RangeError);
    expect(() => createShape({ kind: 'hypercube', dim: 9 })).toThrow(/dimension 9 non supportée/);
    expect(() => createShape({ kind: 'hypercube', dim: 4.5 })).toThrow(RangeError);
    expect(() => createShape({ kind: 'simplex', dim: 2 })).toThrow(/dimension 2 non supportée pour « Simplexe »/);
    expect(() => createShape({ kind: 'hypersphere', dim: 9 })).toThrow(RangeError);
  });

  it.each(['cell16', 'cell24'] as const)('« %s » n’existe pas au-delà de la 4D', (kind) => {
    for (const dim of [2, 5, 6, 7, 8]) {
      expect(() => createShape({ kind, dim })).toThrow(RangeError);
    }
    expect(() => createShape({ kind, dim: 5 })).toThrow(/dimension 5 non supportée .*dimensions possibles : 4\)/);
  });

  it('signale un type inconnu', () => {
    expect(() => createShape({ kind: 'dodecaplex' as ShapeKind, dim: 4 })).toThrow(/inconnu/);
    let err: unknown = null;
    try {
      createShape({ kind: 'dodecaplex' as ShapeKind, dim: 4 });
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(RangeError);
  });
});
