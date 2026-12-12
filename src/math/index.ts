/**
 * API publique de la couche maths. Le rendu n'importe QUE ce fichier.
 *
 * Les signatures ci-dessous sont le contrat ; l'agent maths-nd remplace les stubs par
 * les implémentations (dans des modules internes ré-exportés ici) sans changer les signatures.
 */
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
} from './types';

export * from './types';

const todo = (name: string): never => {
  throw new Error(`math: ${name} not implemented`);
};

// ---------------------------------------------------------------------------
// Axes et plans
// ---------------------------------------------------------------------------

/** Nom de l'axe k : 'X','Y','Z','W','V','U','T','S'. */
export function axisLabel(k: number): string {
  return todo(`axisLabel(${k})`);
}

/** Tous les plans de rotation en dimension n, ordre lexicographique : (0,1),(0,2),…,(n-2,n-1). */
export function rotationPlanes(n: number): Plane[] {
  return todo(`rotationPlanes(${n})`);
}

/** Libellé d'un plan, ex. [0,3] → 'XW'. */
export function planeLabel(plane: Plane): string {
  return todo(`planeLabel(${plane.join(',')})`);
}

// ---------------------------------------------------------------------------
// Matrices et rotations
// ---------------------------------------------------------------------------

export function identity(n: number): Matrix {
  return todo(`identity(${n})`);
}

/**
 * Rotation de Givens d'angle theta (radians) dans le plan (i, j) :
 * x_i' = cos θ·x_i − sin θ·x_j ;  x_j' = sin θ·x_i + cos θ·x_j.
 */
export function planeRotation(n: number, i: number, j: number, theta: number): Matrix {
  return todo(`planeRotation(${n},${i},${j},${theta})`);
}

/** Produit matriciel a · b. */
export function multiply(a: Matrix, b: Matrix): Matrix {
  return todo(`multiply(${a.n},${b.n})`);
}

export function transpose(m: Matrix): Matrix {
  return todo(`transpose(${m.n})`);
}

/**
 * Rotation composée à partir d'un angle par plan.
 * angles[k] s'applique au plan rotationPlanes(n)[k] ; longueur n(n-1)/2.
 * R = G(p_last) · … · G(p_1) · G(p_0)  (G(p_0) appliquée en premier au point).
 */
export function rotationFromAngles(n: number, angles: ArrayLike<number>): Matrix {
  return todo(`rotationFromAngles(${n},${angles.length})`);
}

/** Applique m à `count` points ND stockés à plat ; renvoie un nouveau tableau. */
export function transformPoints(m: Matrix, points: Float64Array, count: number): Float64Array {
  return todo(`transformPoints(${m.n},${points.length},${count})`);
}

// ---------------------------------------------------------------------------
// Formes
// ---------------------------------------------------------------------------

/** Catalogue des formes, dans l'ordre d'affichage du sélecteur. */
export function shapeCatalog(): readonly ShapeInfo[] {
  return todo('shapeCatalog');
}

/** Construit une forme. Lève une erreur si la dimension n'est pas supportée pour ce type. */
export function createShape(spec: ShapeSpec): Shape {
  return todo(`createShape(${spec.kind},${spec.dim})`);
}

/** Raccourci : true si `dim` est supportée pour `kind`. */
export function supportsDim(kind: ShapeKind, dim: number): boolean {
  return todo(`supportsDim(${kind},${dim})`);
}

// ---------------------------------------------------------------------------
// Projection et coupe
// ---------------------------------------------------------------------------

/**
 * Tourne les sommets du fil de fer de `shape` par `rotation`, puis les projette en 3D.
 * Les arêtes sont celles de shape.wireframe.edges (inchangées).
 */
export function projectShape(shape: Shape, rotation: Matrix, options: ProjectionOptions): Projected {
  return todo(`projectShape(${shape.name},${rotation.n},${options.mode})`);
}

/**
 * Intersection de la forme tournée avec l'espace 3D { x_3 = offsets[0], x_4 = offsets[1], … }
 * du repère vue. Résultat exprimé dans les coordonnées (x_0, x_1, x_2) de cet espace.
 * Hypersphère de rayon R : sphère de rayon √(R² − Σ offsets²), 'empty' si Σ offsets² > R².
 */
export function sliceShape(shape: Shape, params: SliceParams): Slice3D {
  return todo(`sliceShape(${shape.name},${params.rotation.n})`);
}
