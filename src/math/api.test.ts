import { describe, expect, expectTypeOf, it } from 'vitest';
import * as api from './index';
import type {
  Matrix,
  Plane,
  Projected,
  ProjectionOptions,
  Shape,
  ShapeInfo,
  ShapeKind,
  ShapeSpec,
  Slice3D,
  SliceParams,
} from './index';

describe('contrat public de src/math/index.ts', () => {
  it('garde exactement les signatures du contrat (vérifié par tsc)', () => {
    expectTypeOf(api.axisLabel).toEqualTypeOf<(k: number) => string>();
    expectTypeOf(api.rotationPlanes).toEqualTypeOf<(n: number) => Plane[]>();
    expectTypeOf(api.planeLabel).toEqualTypeOf<(plane: Plane) => string>();
    expectTypeOf(api.identity).toEqualTypeOf<(n: number) => Matrix>();
    expectTypeOf(api.planeRotation).toEqualTypeOf<(n: number, i: number, j: number, theta: number) => Matrix>();
    expectTypeOf(api.multiply).toEqualTypeOf<(a: Matrix, b: Matrix) => Matrix>();
    expectTypeOf(api.transpose).toEqualTypeOf<(m: Matrix) => Matrix>();
    expectTypeOf(api.rotationFromAngles).toEqualTypeOf<(n: number, angles: ArrayLike<number>) => Matrix>();
    expectTypeOf(api.transformPoints).toEqualTypeOf<(m: Matrix, points: Float64Array, count: number) => Float64Array>();
    expectTypeOf(api.shapeCatalog).toEqualTypeOf<() => readonly ShapeInfo[]>();
    expectTypeOf(api.createShape).toEqualTypeOf<(spec: ShapeSpec) => Shape>();
    expectTypeOf(api.supportsDim).toEqualTypeOf<(kind: ShapeKind, dim: number) => boolean>();
    expectTypeOf(api.projectShape).toEqualTypeOf<(shape: Shape, rotation: Matrix, options: ProjectionOptions) => Projected>();
    expectTypeOf(api.sliceShape).toEqualTypeOf<(shape: Shape, params: SliceParams) => Slice3D>();
    expectTypeOf(api.minViewDistance).toEqualTypeOf<(n: number) => number>();
    expectTypeOf(api.axisExtent).toEqualTypeOf<
      (shape: Shape, rotation: Matrix, axis: number) => readonly [number, number]
    >();
    expectTypeOf(api.EPS).toEqualTypeOf<number>();
  });

  it('exporte les fonctions du contrat, MIN_DIM / MAX_DIM et EPS', () => {
    expect(Object.keys(api).sort()).toEqual(
      [
        'ANALOG_KINDS',
        'EPS',
        'MAX_DIM',
        'MIN_DIM',
        'axisExtent',
        'axisLabel',
        'createAnalogPair',
        'createShape',
        'linkedAngles',
        'scaleShape',
        'solidShape',
        'targetDim',
        'identity',
        'minViewDistance',
        'multiply',
        'planeLabel',
        'planeRotation',
        'projectShape',
        'rotationFromAngles',
        'rotationPlanes',
        'shapeCatalog',
        'sliceShape',
        'supportsDim',
        'transformPoints',
        'transpose',
      ].sort(),
    );
    expect(api.MIN_DIM).toBe(3);
    expect(api.MAX_DIM).toBe(8);
    expect(api.EPS).toBeGreaterThan(0);
    expect(api.EPS).toBeLessThan(1e-6);
  });
});

describe('séparation des couches', () => {
  // Sources de src/math (hors tests), lues brutes.
  const sources = import.meta.glob<string>(['./**/*.ts', '!./**/*.test.ts'], {
    query: '?raw',
    import: 'default',
    eager: true,
  });

  it('trouve les modules de src/math', () => {
    expect(Object.keys(sources)).toEqual(
      expect.arrayContaining([
        './index.ts',
        './types.ts',
        './slice.ts',
        './view.ts',
        './shapes/simplex.ts',
        './shapes/hypersphere.ts',
        './shapes/cell16.ts',
        './shapes/cell24.ts',
      ]),
    );
  });

  it('src/math n’importe que des modules relatifs de src/math (ni three, ni rendu)', () => {
    for (const [file, code] of Object.entries(sources)) {
      const specifiers = [...code.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
      for (const spec of specifiers) {
        expect(spec.startsWith('./') || spec.startsWith('../'), `${file} importe ${spec}`).toBe(true);
        expect(/render|ui\/|main/.test(spec), `${file} importe ${spec}`).toBe(false);
      }
    }
  });

  it('src/math n’utilise pas le DOM', () => {
    for (const [file, code] of Object.entries(sources)) {
      expect(/\b(document|window|navigator|HTMLElement|HTMLCanvasElement|requestAnimationFrame)\b/.test(code), file).toBe(false);
    }
  });
});
