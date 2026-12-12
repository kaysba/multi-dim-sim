/**
 * Assemblage : scène, vues projection et coupe, panneau, boucle.
 * Toute la géométrie ND vient de src/math (index.ts).
 */
import './style.css';
import {
  axisExtent,
  createShape,
  minViewDistance,
  projectShape,
  rotationFromAngles,
  rotationPlanes,
  sliceShape,
  type Matrix,
  type Shape,
  type ShapeSpec,
} from './math';
import { createScene } from './render/scene';
import { ProjectionView } from './render/projectionView';
import { SliceView } from './render/sliceView';
import { createOverlay } from './ui/overlay';
import { initialSpec, loadCatalog } from './ui/catalog';
import { createPanel, type Extent } from './ui/panel';
import { advance, configureState, createState, invalidateAll, setViewDistanceMin } from './ui/state';

const app = document.querySelector<HTMLElement>('#app');
if (!app) throw new Error('#app introuvable');
app.classList.add('app');

const viewport = document.createElement('div');
viewport.className = 'viewport';
app.append(viewport);

const ctx = createScene(viewport);
const projectionView = new ProjectionView();
const sliceView = new SliceView();
ctx.scene.add(projectionView.group, sliceView.group);

const overlay = createOverlay(viewport);
const state = createState();
const panel = createPanel(app, state, { onSelectShape: (spec) => loadShape(spec) });

// ---------------------------------------------------------------------------
// Erreurs de l'API maths : affichées discrètement, jamais fatales pour la boucle.
// ---------------------------------------------------------------------------

const errors = new Map<string, string>();
const logged = new Set<string>();

function reportError(channel: string, context: string, err: unknown): void {
  const message = `${context} : ${err instanceof Error ? err.message : String(err)}`;
  if (!logged.has(message)) {
    logged.add(message);
    console.error(err);
  }
  errors.set(channel, message);
  refreshError();
}

function clearError(channel: string): void {
  if (errors.delete(channel)) refreshError();
}

function refreshError(): void {
  const first = errors.values().next();
  overlay.setError(first.done ? null : first.value);
}

/** Aides d'interface (bornes de sliders) : erreurs journalisées une fois, sans bandeau. */
const warned = new Set<string>();
function warnOnce(context: string, err: unknown): void {
  const message = `${context} : ${err instanceof Error ? err.message : String(err)}`;
  if (warned.has(message)) return;
  warned.add(message);
  console.warn(message);
}

/** Distance de vue minimale (repli 2.5 si l'API lève ou renvoie une valeur invalide). */
const FALLBACK_MIN_VIEW_DISTANCE = 2.5;
function safeMinViewDistance(n: number): number {
  try {
    const d = minViewDistance(n);
    if (Number.isFinite(d) && d > 1) return d;
    warnOnce('Distance de vue minimale', new Error(`valeur invalide ${d}`));
  } catch (err) {
    warnOnce('Distance de vue minimale', err);
  }
  return FALLBACK_MIN_VIEW_DISTANCE;
}

// ---------------------------------------------------------------------------
// Forme courante
// ---------------------------------------------------------------------------

let shape: Shape | null = null;
let rotation: Matrix | null = null;
let sliceEmpty = false;

/** Plages utiles des sliders de coupe : recalculées quand R change, au plus ~10 fois/s. */
const EXTENT_INTERVAL_MS = 100;
let extentsDirty = true;
let lastExtentsAt = -Infinity;

function updateExtents(now: number): void {
  if (!extentsDirty || !shape || !rotation || now - lastExtentsAt < EXTENT_INTERVAL_MS) return;
  extentsDirty = false;
  lastExtentsAt = now;
  const extents: Extent[] = [];
  try {
    for (let k = 0; k < shape.dim - 3; k++) extents.push(axisExtent(shape, rotation, 3 + k));
    panel.setExtents(extents);
  } catch (err) {
    warnOnce('Plage utile de la coupe', err);
    panel.setExtents(null);
  }
}

/** Installe une forme : état, buffers et contrôles reconstruits. */
function setShape(next: Shape): void {
  // Si une étape échoue, on n'affiche rien plutôt qu'un mélange ancienne/nouvelle forme.
  shape = null;
  rotation = null;
  projectionView.clear();
  panel.setExtents(null);
  const planes = rotationPlanes(next.dim);
  configureState(state, next.dim, planes);
  setViewDistanceMin(state, safeMinViewDistance(next.dim));
  projectionView.setShape(next);
  sliceView.hideAll();
  sliceEmpty = false;
  rotation = null;
  panel.setShape(next, planes);
  shape = next;
  invalidateAll(state);
  extentsDirty = true;
  lastExtentsAt = -Infinity;
  clearError('shape');
}

function loadShape(spec: ShapeSpec): void {
  try {
    setShape(createShape(spec));
  } catch (err) {
    reportError('shape', 'Forme', err);
    // Les sélecteurs reflètent la forme réellement affichée.
    panel.setSelection(shape ? shape.spec : spec);
  }
}

// ---------------------------------------------------------------------------
// Boucle
// ---------------------------------------------------------------------------

function frame(dt: number): void {
  const showProjection = state.view === 'projection';
  projectionView.group.visible = showProjection;
  sliceView.group.visible = !showProjection;
  overlay.setEmpty(!showProjection && sliceEmpty && shape !== null);

  if (!shape) return;

  if (advance(state, dt)) panel.syncAngles();

  if (state.dirty.rotation) {
    state.dirty.rotation = false;
    try {
      rotation = rotationFromAngles(shape.dim, state.angles);
      state.dirty.projection = true;
      state.dirty.slice = true;
      extentsDirty = true;
      clearError('rotation');
    } catch (err) {
      reportError('rotation', 'Rotation', err);
    }
  }
  if (!rotation) return;

  if (showProjection) {
    if (state.dirty.projection) {
      state.dirty.projection = false;
      try {
        projectionView.update(
          projectShape(shape, rotation, { mode: state.mode, viewDistance: state.viewDistance }),
        );
        clearError('projection');
      } catch (err) {
        reportError('projection', 'Projection', err);
      }
    }
    return;
  }

  updateExtents(performance.now());
  if (state.dirty.slice) {
    state.dirty.slice = false;
    try {
      const slice = sliceShape(shape, { rotation, offsets: state.offsets });
      sliceView.setTint(state.offsets[0] ?? 0);
      sliceEmpty = sliceView.update(slice) === 'empty';
      clearError('slice');
    } catch (err) {
      reportError('slice', 'Coupe', err);
    }
  }
}

// Catalogue (repli : tesseract seul si shapeCatalog() lève).
const { catalog, error: catalogError } = loadCatalog();
if (catalogError) warnOnce('Catalogue des formes', catalogError);
panel.setCatalog(catalog);
loadShape(initialSpec(catalog));
ctx.start(frame);
