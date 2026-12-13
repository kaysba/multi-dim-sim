/**
 * API publique de la couche maths. Le rendu n'importe QUE ce fichier.
 *
 * Les signatures sont le contrat (vérifiées à la compilation par api.test.ts) ; les
 * implémentations vivent dans des modules internes ré-exportés ici.
 *
 * Axes et plans
 *   axisLabel(k: number): string                      'X','Y','Z','W','V','U','T','S'
 *   rotationPlanes(n: number): Plane[]                (0,1),(0,2),…,(n-2,n-1)
 *   planeLabel(plane: Plane): string                  [0,3] → 'XW'
 *
 * Matrices et rotations
 *   identity(n: number): Matrix
 *   planeRotation(n, i, j, theta): Matrix             x_i' = cos θ·x_i − sin θ·x_j ; x_j' = sin θ·x_i + cos θ·x_j
 *   multiply(a: Matrix, b: Matrix): Matrix            a · b
 *   transpose(m: Matrix): Matrix
 *   rotationFromAngles(n, angles): Matrix             R = G(p_last) · … · G(p_0)
 *   transformPoints(m, points, count): Float64Array   nouveau tableau
 *
 * Formes
 *   shapeCatalog(): readonly ShapeInfo[]
 *   createShape(spec: ShapeSpec): Shape
 *   supportsDim(kind: ShapeKind, dim: number): boolean
 *
 * Projection et coupe
 *   projectShape(shape, rotation, options): Projected
 *   sliceShape(shape, params): Slice3D
 *
 * Aides pour l'interface (view.ts)
 *   minViewDistance(n: number): number                1.5·√(n−3) : 1.5 en 4D … 3.354 en 8D
 *   axisExtent(shape, rotation, axis): readonly [number, number]
 *                                                     [min, max] de la forme tournée sur un axe
 *
 * Constante : EPS (tolérance numérique de référence, voir constants.ts).
 */
export * from './types';

export { EPS } from './constants';

// Axes et plans
export { axisLabel, rotationPlanes, planeLabel } from './axes';

// Matrices et rotations
export { identity, multiply, transpose, transformPoints } from './linalg';
export { planeRotation, rotationFromAngles } from './rotation';

// Formes
export { shapeCatalog, createShape, supportsDim } from './shapes/catalog';

// Projection et coupe
export { projectShape } from './project';
export { sliceShape } from './slice';

// Analogie 3D → 2D
export { ANALOG_KINDS, createAnalogPair, linkedAngles, scaleShape, solidShape, type AnalogPair } from './analogy';

// Aides pour l'interface (phase 2)
export { minViewDistance, axisExtent } from './view';
