/**
 * Catalogue des formes et fabrique.
 *
 * Ordre d'affichage : hypercube, simplexe, hypersphère (4D à 8D), puis 16-cell et 24-cell (4D seulement,
 * ces polytopes réguliers n'ayant pas d'analogue direct dans les autres dimensions du simulateur).
 */
import type { Shape, ShapeInfo, ShapeKind, ShapeSpec } from '../types';
import { createCell16 } from './cell16';
import { createCell24 } from './cell24';
import { createHypercube } from './hypercube';
import { createHypersphere } from './hypersphere';
import { createSimplex } from './simplex';

interface CatalogEntry {
  readonly kind: ShapeKind;
  readonly label: string;
  readonly dims: readonly number[];
  readonly build: (dim: number) => Shape;
}

/** Formes constructibles en 3D pour l'analogie ; hors du catalogue, réservé aux dimensions ≥ 4. */
const SOLID_KINDS: readonly ShapeKind[] = ['hypercube', 'simplex', 'hypersphere', 'cell16'];

const ALL_DIMS: readonly number[] = [4, 5, 6, 7, 8];

/** Formes disponibles, dans l'ordre d'affichage du sélecteur. */
const ENTRIES: readonly CatalogEntry[] = [
  { kind: 'hypercube', label: 'Hypercube', dims: ALL_DIMS, build: createHypercube },
  { kind: 'simplex', label: 'Simplexe', dims: ALL_DIMS, build: createSimplex },
  { kind: 'hypersphere', label: 'Hypersphère', dims: ALL_DIMS, build: createHypersphere },
  { kind: 'cell16', label: '16-cell', dims: [4], build: createCell16 },
  { kind: 'cell24', label: '24-cell', dims: [4], build: createCell24 },
];

function entryOf(kind: ShapeKind): CatalogEntry | undefined {
  return ENTRIES.find((e) => e.kind === kind);
}

/** Catalogue des formes, dans l'ordre d'affichage du sélecteur (copie neuve à chaque appel). */
export function shapeCatalog(): readonly ShapeInfo[] {
  return ENTRIES.map((e) => ({ kind: e.kind, label: e.label, dims: [...e.dims] }));
}

/** true si `dim` est supportée pour `kind` : dimensions du catalogue, plus 3 pour les solides. */
export function supportsDim(kind: ShapeKind, dim: number): boolean {
  const entry = entryOf(kind);
  return entry !== undefined && (entry.dims.includes(dim) || (dim === 3 && SOLID_KINDS.includes(kind)));
}

/**
 * Construit une forme (objet neuf, sans partage avec un appel précédent).
 * Lève une Error si le type est inconnu, une RangeError si la dimension n'est pas supportée.
 */
export function createShape(spec: ShapeSpec): Shape {
  const { kind, dim } = spec;
  const entry = entryOf(kind);
  if (entry === undefined) {
    throw new Error(`createShape : type de forme inconnu « ${String(kind)} »`);
  }
  if (!supportsDim(kind, dim)) {
    throw new RangeError(
      `createShape : dimension ${dim} non supportée pour « ${entry.label} » (dimensions possibles : ${entry.dims.join(', ')})`,
    );
  }
  return entry.build(dim);
}
