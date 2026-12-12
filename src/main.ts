/**
 * Assemblage : scène, vues projection et coupe, panneau, boucle.
 * Toute la géométrie ND vient de src/math (index.ts).
 */
import './style.css';
import {
  createShape,
  projectShape,
  rotationFromAngles,
  rotationPlanes,
  sliceShape,
  type Matrix,
  type Shape,
} from './math';
import { createScene } from './render/scene';
import { ProjectionView } from './render/projectionView';
import { SliceView } from './render/sliceView';
import { createOverlay } from './ui/overlay';
import { createPanel } from './ui/panel';
import { advance, configureState, createState, invalidateAll } from './ui/state';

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
const panel = createPanel(app, state);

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

// ---------------------------------------------------------------------------
// Forme courante
// ---------------------------------------------------------------------------

let shape: Shape | null = null;
let rotation: Matrix | null = null;
let sliceEmpty = false;

/** Installe une forme : état, buffers et contrôles reconstruits (phase 2 : sélecteur). */
function setShape(next: Shape): void {
  // Si une étape échoue, on n'affiche rien plutôt qu'un mélange ancienne/nouvelle forme.
  shape = null;
  rotation = null;
  projectionView.clear();
  const planes = rotationPlanes(next.dim);
  configureState(state, next.dim, planes);
  projectionView.setShape(next);
  sliceView.hideAll();
  sliceEmpty = false;
  rotation = null;
  panel.setShape(next, planes);
  shape = next;
  invalidateAll(state);
  clearError('shape');
}

function loadShape(spec: Parameters<typeof createShape>[0]): void {
  try {
    setShape(createShape(spec));
  } catch (err) {
    reportError('shape', 'Forme', err);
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
      clearError('rotation');
    } catch (err) {
      reportError('rotation', 'Rotation', err);
    }
  }
  if (!rotation) return;

  if (showProjection && state.dirty.projection) {
    state.dirty.projection = false;
    try {
      projectionView.update(
        projectShape(shape, rotation, { mode: state.mode, viewDistance: state.viewDistance }),
      );
      clearError('projection');
    } catch (err) {
      reportError('projection', 'Projection', err);
    }
  } else if (!showProjection && state.dirty.slice) {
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

// Phase 1 : forme fixée au tesseract.
loadShape({ kind: 'hypercube', dim: 4 });
ctx.start(frame);
