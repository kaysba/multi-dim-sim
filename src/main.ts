/**
 * Assemblage : scène, vues projection et coupe, panneau, boucle.
 * Toute la géométrie ND vient de src/math (index.ts).
 */
import '@fontsource-variable/bricolage-grotesque/wght.css';
import './style.css';
import {
  axisExtent,
  createShape,
  minViewDistance,
  projectShape,
  rotationFromAngles,
  rotationPlanes,
  axisLabel,
  sliceShape,
  type Matrix,
  type Shape,
  type ShapeSpec,
} from './math';
import { createScene } from './render/scene';
import { ProjectionView } from './render/projectionView';
import { SliceView } from './render/sliceView';
import { createAnalogy } from './ui/analogy';
import { h } from './ui/controls';
import { createOverlay } from './ui/overlay';
import { initialSpec, loadCatalog } from './ui/catalog';
import { createPanel, type Extent } from './ui/panel';
import { advance, configureState, createState, invalidateAll, setViewDistanceMin } from './ui/state';

const app = document.querySelector<HTMLElement>('#app');
if (!app) throw new Error('#app introuvable');
app.classList.add('app');
const root: HTMLElement = app;

const viewport = document.createElement('div');
viewport.className = 'viewport';
app.append(viewport);

const ctx = createScene(viewport);
const projectionView = new ProjectionView();
const sliceView = new SliceView();
ctx.scene.add(projectionView.group, sliceView.group);

const overlay = createOverlay(viewport);
const state = createState();
const panel = createPanel(app, state, {
  onSelectShape: (spec) => loadShape(spec),
  onBloomChange: (on) => ctx.bloom.setEnabled(on),
});
ctx.bloom.onChange((enabled, auto) => panel.setBloom(enabled, auto));

// ---------------------------------------------------------------------------
// Zone libre : la forme reste centrée hors du panneau, de la feuille et du curseur W.
// ---------------------------------------------------------------------------

const MOBILE = window.matchMedia('(max-width: 767.98px)');

function updateInsets(): void {
  const v = viewport.getBoundingClientRect();
  const p = panel.element.getBoundingClientRect();
  let right = 0;
  let sheet = 0;
  if (MOBILE.matches) sheet = Math.max(0, v.bottom - p.top);
  else right = Math.max(0, v.right - p.left);
  // La variable CSS décale le dock au-dessus de la feuille : à fixer avant de mesurer le dock.
  root.style.setProperty('--sheet-h', `${Math.round(sheet)}px`);
  let bottom = sheet;
  const dockEl = panel.dockElement;
  if (!dockEl.hidden) {
    const d = dockEl.getBoundingClientRect();
    bottom = Math.max(bottom, v.bottom - d.top + 8);
  }
  // Sur mobile, les onglets occupent le haut sur toute la largeur.
  ctx.setInsets({ left: 0, top: MOBILE.matches ? 64 : 0, right: Math.round(right), bottom: Math.round(bottom) });
}
const insetObserver = new ResizeObserver(updateInsets);
insetObserver.observe(viewport);
insetObserver.observe(panel.element);
insetObserver.observe(panel.dockElement);
MOBILE.addEventListener('change', updateInsets);
updateInsets();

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
let lastExtents: readonly Extent[] | null = null;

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
    lastExtents = extents;
    panel.setExtents(extents);
    if (sliceEmpty) refreshEmptyHint();
  } catch (err) {
    warnOnce('Plage utile de la coupe', err);
    lastExtents = null;
    panel.setExtents(null);
  }
}

/** Dit dans quelle direction ramener le curseur quand la coupe est vide. */
function emptyHint(): string {
  const margin = 0.005;
  if (lastExtents) {
    for (let k = 0; k < lastExtents.length; k++) {
      const e = lastExtents[k];
      const v = state.offsets[k] ?? 0;
      if (!e) continue;
      const axis = axisLabel(3 + k);
      if (v > e[1] + margin) {
        return k === 0
          ? 'Aucune intersection : ramenez le curseur vers kata (à gauche).'
          : `Aucune intersection : diminuez l’axe ${axis}, ou utilisez « Recentrer ».`;
      }
      if (v < e[0] - margin) {
        return k === 0
          ? 'Aucune intersection : ramenez le curseur vers ana (à droite).'
          : `Aucune intersection : augmentez l’axe ${axis}, ou utilisez « Recentrer ».`;
      }
    }
  }
  return 'Aucune intersection ici : essayez « Recentrer ».';
}

function refreshEmptyHint(): void {
  panel.setEmptyHint(sliceEmpty ? emptyHint() : null);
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
  lastExtents = null;
  refreshEmptyHint();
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
  if (tab === 'analogy') {
    analogy.frame(dt);
    return;
  }
  const showProjection = state.view === 'projection';
  projectionView.group.visible = showProjection;
  sliceView.group.visible = !showProjection;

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
      refreshEmptyHint();
      clearError('slice');
    } catch (err) {
      reportError('slice', 'Coupe', err);
    }
  }
}

// ---------------------------------------------------------------------------
// Onglets : le simulateur (Explorer) et l'analogie 3D → 2D. L'onglet est gardé dans l'adresse.
// ---------------------------------------------------------------------------

type Tab = 'explore' | 'analogy';
let tab: Tab = 'explore';
const analogy = createAnalogy(app, ctx);
const tabs: { id: Tab; link: HTMLAnchorElement }[] = [
  { id: 'explore', link: h('a', 'tab', { href: '#explorer' }, ['Explorer']) },
  { id: 'analogy', link: h('a', 'tab', { href: '#analogie' }, ['Analogie 3D → 2D']) },
];
app.append(h('nav', 'tabs', { 'aria-label': 'Onglets' }, tabs.map((t) => t.link)));

function openTab(): void {
  tab = location.hash === '#analogie' ? 'analogy' : 'explore';
  for (const t of tabs) {
    if (t.id === tab) t.link.setAttribute('aria-current', 'page');
    else t.link.removeAttribute('aria-current');
  }
  root.classList.toggle('in-analogy', tab === 'analogy');
  analogy.setActive(tab === 'analogy');
}
window.addEventListener('hashchange', openTab);
openTab();

// Catalogue (repli : tesseract seul si shapeCatalog() lève).
const { catalog, error: catalogError } = loadCatalog();
if (catalogError) warnOnce('Catalogue des formes', catalogError);
panel.setCatalog(catalog);
loadShape(initialSpec(catalog));
ctx.start(frame);
