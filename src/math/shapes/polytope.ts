/**
 * Assemblage commun des polytopes (interne à src/math/shapes).
 */
import type { PolytopeShape, ShapeKind } from '../types';

export interface PolytopeData {
  readonly kind: ShapeKind;
  readonly dim: number;
  readonly name: string;
  /** Sommets à plat (vertexCount · dim). */
  readonly vertices: Float64Array;
  /** Arêtes : paires d'indices de sommets, à plat. */
  readonly edges: Uint32Array;
  /** Normales unitaires sortantes des facettes, à plat (count · dim). */
  readonly normals: Float64Array;
  /** Seconds membres : normals_k · x ≤ offsets_k. */
  readonly offsets: Float64Array;
}

/** Construit l'objet PolytopeShape du contrat (fil de fer = sommets + arêtes du polytope). */
export function makePolytope(d: PolytopeData): PolytopeShape {
  const n = d.dim;
  return {
    kind: 'polytope',
    spec: { kind: d.kind, dim: n },
    name: d.name,
    dim: n,
    wireframe: {
      dim: n,
      vertexCount: d.vertices.length / n,
      vertices: d.vertices,
      edgeCount: d.edges.length / 2,
      edges: d.edges,
    },
    halfSpaces: { dim: n, count: d.offsets.length, normals: d.normals, offsets: d.offsets },
  };
}
