/**
 * Catalogue des formes et fabrique.
 *
 * Phase 1 : seul l'hypercube (4D à 8D) est disponible. Les autres types du contrat
 * (simplexe, hypersphère, 16-cell, 24-cell) lèvent une erreur « pas encore disponible ».
 */
import type { Shape, ShapeInfo, ShapeKind, ShapeSpec } from '../types';
import { createHypercube } from './hypercube';

interface CatalogEntry {
  readonly kind: ShapeKind;
  readonly label: string;
  readonly dims: readonly number[];
  readonly build: (dim: number) => Shape;
}

/** Formes disponibles, dans l'ordre d'affichage du sélecteur. */
const ENTRIES: readonly CatalogEntry[] = [
  { kind: 'hypercube', label: 'Hypercube', dims: [4, 5, 6, 7, 8], build: createHypercube },
];

/** Tous les types du contrat (pour distinguer « pas encore disponible » de « inconnu »). */
const KNOWN_KINDS: readonly ShapeKind[] = ['hypercube', 'simplex', 'hypersphere', 'cell16', 'cell24'];

function entryOf(kind: ShapeKind): CatalogEntry | undefined {
  return ENTRIES.find((e) => e.kind === kind);
}

/** Catalogue des formes, dans l'ordre d'affichage du sélecteur (copie neuve à chaque appel). */
export function shapeCatalog(): readonly ShapeInfo[] {
  return ENTRIES.map((e) => ({ kind: e.kind, label: e.label, dims: [...e.dims] }));
}

/** Raccourci : true si `dim` est supportée pour `kind` (cohérent avec shapeCatalog()). */
export function supportsDim(kind: ShapeKind, dim: number): boolean {
  const entry = entryOf(kind);
  return entry !== undefined && entry.dims.includes(dim);
}

/** Construit une forme. Lève une erreur si le type n'est pas disponible ou la dimension non supportée. */
export function createShape(spec: ShapeSpec): Shape {
  const { kind, dim } = spec;
  if (!KNOWN_KINDS.includes(kind)) {
    throw new Error(`createShape : type de forme inconnu « ${String(kind)} »`);
  }
  const entry = entryOf(kind);
  if (entry === undefined) {
    throw new Error(`createShape : la forme « ${kind} » n'est pas encore disponible`);
  }
  if (!entry.dims.includes(dim)) {
    throw new RangeError(
      `createShape : dimension ${dim} non supportée pour « ${entry.label} » (dimensions possibles : ${entry.dims.join(', ')})`,
    );
  }
  return entry.build(dim);
}
