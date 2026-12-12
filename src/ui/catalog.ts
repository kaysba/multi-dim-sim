/**
 * Catalogue des formes côté interface : lecture tolérante de shapeCatalog() et choix de la
 * dimension la plus proche lors d'un changement de forme. Aucune géométrie ici.
 */
import { MAX_DIM, MIN_DIM, shapeCatalog, type ShapeInfo, type ShapeKind, type ShapeSpec } from '../math';

/** Repli si shapeCatalog() lève (stub) ou renvoie un catalogue inutilisable : tesseract seul. */
export const FALLBACK_CATALOG: readonly ShapeInfo[] = [{ kind: 'hypercube', label: 'Hypercube', dims: [4] }];

export interface CatalogResult {
  readonly catalog: readonly ShapeInfo[];
  /** Erreur rencontrée (le catalogue est alors le repli). */
  readonly error: unknown;
}

/** Appelle shapeCatalog() sans jamais lever ; ne garde que des entrées exploitables. */
export function loadCatalog(): CatalogResult {
  try {
    const raw = shapeCatalog();
    const catalog = raw
      .map((info) => ({
        kind: info.kind,
        label: info.label || info.kind,
        dims: [...info.dims]
          .filter((d) => Number.isInteger(d) && d >= MIN_DIM && d <= MAX_DIM)
          .sort((a, b) => a - b),
      }))
      .filter((info) => info.dims.length > 0);
    if (catalog.length === 0) return { catalog: FALLBACK_CATALOG, error: new Error('catalogue vide') };
    return { catalog, error: null };
  } catch (error) {
    return { catalog: FALLBACK_CATALOG, error };
  }
}

/** Dimension de `dims` la plus proche de `dim` (à égalité, la plus petite). */
export function nearestDim(dims: readonly number[], dim: number): number {
  let best = dims[0];
  for (const d of dims) {
    if (Math.abs(d - dim) < Math.abs(best - dim)) best = d;
  }
  return best;
}

export function findInfo(catalog: readonly ShapeInfo[], kind: ShapeKind): ShapeInfo | undefined {
  return catalog.find((info) => info.kind === kind);
}

/** Forme initiale : le tesseract s'il est au catalogue, sinon la première entrée. */
export function initialSpec(catalog: readonly ShapeInfo[]): ShapeSpec {
  const cube = findInfo(catalog, 'hypercube');
  if (cube) return { kind: 'hypercube', dim: nearestDim(cube.dims, 4) };
  const first = catalog[0] ?? FALLBACK_CATALOG[0];
  return { kind: first.kind, dim: first.dims[0] };
}
