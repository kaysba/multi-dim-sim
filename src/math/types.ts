/**
 * CONTRAT entre la couche maths (src/math) et la couche rendu (src/render, src/ui).
 *
 * Conventions :
 * - Dimension n ∈ [3, 8]. Axes indexés 0..n-1, nommés X Y Z W V U T S.
 * - Points ND stockés à plat : Float64Array de longueur count * n (point k = [k*n, k*n+n)).
 * - Points 3D stockés à plat : longueur count * 3.
 * - Espace d'arrivée de la projection et de la coupe : dimension targetDim(n), soit 3 pour n ≥ 4 et
 *   2 pour n = 3 (analogie 3D → 2D : résultats dans le plan, troisième coordonnée nulle).
 * - Toutes les formes sont centrées à l'origine, circonrayon 1 (rayon 1 pour l'hypersphère).
 * - Les formes sont FIXES dans le repère « objet ». La rotation R (n×n) les amène dans le
 *   repère « vue » : p_vue = R · p_objet. Projection et coupe opèrent dans le repère vue.
 */

/** Dimension minimale et maximale supportées. */
export const MIN_DIM = 3;
export const MAX_DIM = 8;

/** Dimension de l'espace d'arrivée : on descend d'un cran en 3D (plan), jusqu'à 3 au-delà. */
export function targetDim(n: number): 2 | 3 {
  return n === 3 ? 2 : 3;
}

/** Matrice carrée n×n, stockée en ligne majeure : m[i][j] = data[i*n + j]. */
export interface Matrix {
  readonly n: number;
  readonly data: Float64Array;
}

/** Plan de rotation (i, j) avec 0 ≤ i < j < n. */
export type Plane = readonly [number, number];

export type ShapeKind = 'hypercube' | 'simplex' | 'hypersphere' | 'cell16' | 'cell24';

/** Paramètres de construction d'une forme. */
export interface ShapeSpec {
  kind: ShapeKind;
  /**
   * 4..8 pour hypercube / simplex / hypersphere ; 4 pour cell16 / cell24.
   * 3 (analogie) pour tous sauf cell24 : cube, tétraèdre, sphère, octaèdre.
   */
  dim: number;
}

/** Métadonnées pour l'interface (libellé, dimensions autorisées). */
export interface ShapeInfo {
  kind: ShapeKind;
  /** Libellé français, ex. « Hypercube », « Simplexe », « 16-cell ». */
  label: string;
  /** Dimensions supportées, croissantes. */
  dims: readonly number[];
}

/** Fil de fer ND : sommets + arêtes (segments entre sommets). */
export interface Wireframe {
  readonly dim: number;
  readonly vertexCount: number;
  /** longueur vertexCount * dim */
  readonly vertices: Float64Array;
  readonly edgeCount: number;
  /** paires d'indices de sommets, longueur edgeCount * 2 */
  readonly edges: Uint32Array;
}

/**
 * Représentation par demi-espaces d'un polytope convexe : { x : normals_k · x ≤ offsets_k }.
 * Les normales sont unitaires et sortantes.
 */
export interface HalfSpaces {
  readonly dim: number;
  readonly count: number;
  /** longueur count * dim */
  readonly normals: Float64Array;
  /** longueur count */
  readonly offsets: Float64Array;
}

interface ShapeBase {
  readonly spec: ShapeSpec;
  /** Nom affichable, ex. « Tesseract », « Hypercube 6D », « Simplexe 5D », « 24-cell ». */
  readonly name: string;
  readonly dim: number;
  /** Fil de fer utilisé par la vue projection. */
  readonly wireframe: Wireframe;
}

export interface PolytopeShape extends ShapeBase {
  readonly kind: 'polytope';
  readonly halfSpaces: HalfSpaces;
}

export interface SphereShape extends ShapeBase {
  readonly kind: 'sphere';
  /** Rayon de l'hypersphère (1). Son fil de fer est un ensemble de cercles sur la sphère. */
  readonly radius: number;
}

export type Shape = PolytopeShape | SphereShape;

// ---------------------------------------------------------------------------
// Projection
// ---------------------------------------------------------------------------

export type ProjectionMode = 'perspective' | 'orthographic';

export interface ProjectionOptions {
  mode: ProjectionMode;
  /**
   * Distance de l'œil sur chaque axe projeté (perspective uniquement), > 1 (circonrayon).
   * Pour k = n-1 … targetDim(n) : x_0..x_{k-1} *= d / (d - x_k).
   */
  viewDistance: number;
}

export interface Projected {
  readonly count: number;
  /** Positions 3D, longueur count * 3 (z = 0 pour une projection 3D → 2D). */
  readonly positions: Float32Array;
  /**
   * Coordonnée W (axe 3 ; Z pour n = 3) de chaque point dans le repère vue, AVANT projection, dans [-1, 1].
   * Sert à colorer selon la profondeur 4D (ana / kata).
   */
  readonly depth: Float32Array;
}

// ---------------------------------------------------------------------------
// Coupe
// ---------------------------------------------------------------------------

export interface SliceParams {
  /** Rotation courante (repère objet → repère vue), n×n. */
  rotation: Matrix;
  /**
   * Position de l'espace 3D de coupe sur les axes 3..n-1 (W, V, U, …), dans le repère vue.
   * Longueur n - targetDim(n). offsets[0] est le slider ana/kata (W, ou Z pour n = 3).
   */
  offsets: ArrayLike<number>;
}

export type Slice3D =
  | { readonly kind: 'empty' }
  | {
      readonly kind: 'sphere';
      readonly center: readonly [number, number, number];
      readonly radius: number;
    }
  | {
      /** Coupe d'une sphère 3D par un plan : disque du plan XY. */
      readonly kind: 'disc';
      readonly center: readonly [number, number, number];
      readonly radius: number;
    }
  | {
      readonly kind: 'polytope';
      readonly vertexCount: number;
      /** Sommets 3D, longueur vertexCount * 3. Sans doublons. */
      readonly vertices: Float64Array;
      /**
       * Faces : polygones convexes (indices de sommets), ordonnés dans le sens trigonométrique
       * vu de l'extérieur (normale sortante par la règle de la main droite).
       * Coupe dégénérée : polygone plat → une seule face (à rendre double face) ;
       * point ou segment → aucune face.
       */
      readonly faces: readonly (readonly number[])[];
      readonly edgeCount: number;
      /** Arêtes uniques (paires d'indices), longueur edgeCount * 2. */
      readonly edges: Uint32Array;
    };
