/**
 * Analogie 3D → 2D : paires de formes (solide 3D ↔ forme 4D) et outils propres au solide.
 * Les rotations liées envoient l'axe Z du solide sur l'axe W de la forme 4D (XZ ↔ XW, YZ ↔ YW).
 */
import { assertRotation } from './linalg';
import { createShape } from './shapes/catalog';
import { slicePolytope } from './slice';
import type { Matrix, Shape, ShapeKind, Slice3D } from './types';

/** Formes ayant un analogue 3D exact (le 24-cell n'en a pas), dans l'ordre d'affichage. */
export const ANALOG_KINDS: readonly ShapeKind[] = ['hypercube', 'hypersphere', 'simplex', 'cell16'];

export interface AnalogPair {
  readonly kind: ShapeKind;
  /** Cube, sphère, tétraèdre ou octaèdre. */
  readonly solid: Shape;
  /** Tesseract, hypersphère, 5-cell ou 16-cell. */
  readonly hyper: Shape;
}

/** Homothétie de rapport k > 0 (le circonrayon devient k). */
export function scaleShape(shape: Shape, k: number): Shape {
  if (!(Number.isFinite(k) && k > 0)) throw new RangeError(`scaleShape : rapport invalide (${k})`);
  const wireframe = { ...shape.wireframe, vertices: shape.wireframe.vertices.map((x) => x * k) };
  if (shape.kind === 'sphere') return { ...shape, wireframe, radius: shape.radius * k };
  const halfSpaces = { ...shape.halfSpaces, offsets: shape.halfSpaces.offsets.map((x) => x * k) };
  return { ...shape, wireframe, halfSpaces };
}

/**
 * Paire solide 3D ↔ forme 4D. Le cube est ramené à l'arête du tesseract (circonrayon √3/2) : la
 * coupe du tesseract en W = h est alors exactement celle du cube en Z = h, étirée le long de Z.
 * Le disque et la boule ont le même rayon ; l'octaèdre est la section Z = 0 du 16-cell. Pour
 * le tétraèdre et le 5-cell aucune échelle ne convient : seules leurs pointes (+1) coïncident.
 */
export function createAnalogPair(kind: ShapeKind): AnalogPair {
  if (!ANALOG_KINDS.includes(kind)) throw new RangeError(`createAnalogPair : « ${kind} » n'a pas d'analogue 3D exact`);
  const solid = createShape({ kind, dim: 3 });
  return {
    kind,
    solid: kind === 'hypercube' ? scaleShape(solid, Math.sqrt(3) / 2) : solid,
    hyper: createShape({ kind, dim: 4 }),
  };
}

/** Angles 4D (ordre de rotationPlanes(4)) liés aux angles 3D [XY, XZ, YZ] : XY, XZ → XW, YZ → YW. */
export function linkedAngles(angles: ArrayLike<number>): Float64Array {
  if (angles.length !== 3) throw new RangeError(`linkedAngles : 3 angles attendus, reçu ${angles.length}`);
  return Float64Array.of(angles[0], 0, angles[1], 0, angles[2], 0);
}

/** Le solide 3D tourné, entier, avec ses faces (pour le montrer traversé par le plan de coupe). */
export function solidShape(shape: Shape, rotation: Matrix): Slice3D {
  if (shape.dim !== 3) throw new RangeError(`solidShape : dimension 3 attendue, reçu ${shape.dim}`);
  assertRotation(rotation, 3, 'solidShape');
  if (shape.kind === 'sphere') return { kind: 'sphere', center: [0, 0, 0], radius: shape.radius };
  return slicePolytope(shape.halfSpaces, rotation.data, []);
}
