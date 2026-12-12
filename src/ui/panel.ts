/**
 * Panneau de contrôles (DOM natif). Modifie directement l'état et marque ce qui doit être
 * recalculé ; la boucle de rendu fait le reste. Les contrôles dépendant de la dimension
 * (offsets de coupe, plans de rotation) sont reconstruits par setShape.
 */
import { axisLabel, planeLabel, type Plane, type ProjectionMode, type Shape } from '../math';
import { depthGradientCss } from '../render/materials';
import {
  ANGLE_LIMIT_DEG,
  DEG,
  SPEED_LIMIT_DEG,
  VIEW_DISTANCE_MAX,
  VIEW_DISTANCE_MIN,
  resetMotion,
  wrapAngle,
  type AppState,
  type ViewKind,
} from './state';

export interface Panel {
  readonly element: HTMLElement;
  /** Reconstruit en-tête, sliders d'offsets et plans de rotation pour `shape`. */
  setShape(shape: Shape, planes: readonly Plane[]): void;
  /** Recopie les angles courants dans les sliders (animation). */
  syncAngles(): void;
  /** Recopie tout l'état dans les contrôles. */
  syncAll(): void;
}

const MOBILE_QUERY = '(max-width: 767.98px)';

// ---------------------------------------------------------------------------
// Petits utilitaires DOM
// ---------------------------------------------------------------------------

let uid = 0;
const nextId = (prefix: string): string => `${prefix}-${++uid}`;

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  attrs?: Record<string, string>,
  children?: (Node | string)[],
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (attrs) for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (children) el.append(...children);
  return el;
}

const nf2 = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf0 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const sign = (v: number): string => (v > 0 ? '+' : v < 0 ? '−' : '');

const fmtAngle = (deg: number): string => {
  const r = Math.round(deg);
  return `${sign(r)}${nf0.format(Math.abs(r))}°`;
};
const fmtSpeed = (deg: number): string => {
  const r = Math.round(deg);
  return `${sign(r)}${nf0.format(Math.abs(r))}°/s`;
};
const fmtOffset = (v: number): string => {
  const r = Math.round(v * 100) / 100;
  return `${sign(r)}${nf2.format(Math.abs(r))}`;
};
const fmtDistance = (v: number): string => nf2.format(v);

interface RangeOptions {
  label: string;
  /** Complément lu par les lecteurs d'écran seulement (ex. nom du plan). */
  srSuffix?: string;
  min: number;
  max: number;
  step: number;
  value: number;
  format: (v: number) => string;
  onInput: (v: number) => void;
  /** Libellés aux deux extrémités (ex. kata / ana). */
  ends?: [string, string];
  className?: string;
}

interface RangeControl {
  readonly root: HTMLElement;
  readonly input: HTMLInputElement;
  /** true tant que l'utilisateur fait glisser le curseur. */
  readonly dragging: () => boolean;
  set(value: number): void;
}

function range(o: RangeOptions): RangeControl {
  const id = nextId('rng');
  const label = h('label', 'field-label', { for: id }, [o.label]);
  if (o.srSuffix) label.append(h('span', 'sr-only', undefined, [` ${o.srSuffix}`]));
  const output = h('output', 'field-value', { for: id });
  const input = h('input', 'range', {
    id,
    type: 'range',
    min: String(o.min),
    max: String(o.max),
    step: String(o.step),
  });
  const root = h('div', `field ${o.className ?? ''}`.trim(), undefined, [
    h('div', 'field-head', undefined, [label, output]),
    input,
  ]);
  if (o.ends) {
    root.append(
      h('div', 'field-ends', { 'aria-hidden': 'true' }, [h('span', undefined, undefined, [o.ends[0]]), h('span', undefined, undefined, [o.ends[1]])]),
    );
  }

  let isDragging = false;
  input.addEventListener('pointerdown', () => (isDragging = true));
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture', 'change', 'blur']) {
    input.addEventListener(ev, () => (isDragging = false));
  }

  const show = (v: number): void => {
    const text = o.format(v);
    output.textContent = text;
    input.setAttribute('aria-valuetext', text);
  };
  input.addEventListener('input', () => {
    const v = input.valueAsNumber;
    if (!Number.isFinite(v)) return;
    show(v);
    o.onInput(v);
  });

  const set = (v: number): void => {
    input.value = String(v);
    show(v);
  };
  set(o.value);
  return { root, input, dragging: () => isDragging, set };
}

interface Segmented {
  readonly root: HTMLElement;
  sync(): void;
}

function segmented<T extends string>(
  groupLabel: string,
  options: { value: T; text: string }[],
  get: () => T,
  set: (v: T) => void,
): Segmented {
  const root = h('div', 'segmented', { role: 'group', 'aria-label': groupLabel });
  const buttons = options.map((opt) => {
    const b = h('button', 'seg-btn', { type: 'button' }, [opt.text]);
    b.addEventListener('click', () => {
      set(opt.value);
      sync();
    });
    root.append(b);
    return { b, value: opt.value };
  });
  const sync = (): void => {
    const current = get();
    for (const { b, value } of buttons) b.setAttribute('aria-pressed', String(value === current));
  };
  sync();
  return { root, sync };
}

const ICON_PLAY =
  '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M8 5v14l11-7z"/></svg>';
const ICON_PAUSE =
  '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>';
const ICON_RESET =
  '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 5V2L7 6l5 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z"/></svg>';

// ---------------------------------------------------------------------------
// Panneau
// ---------------------------------------------------------------------------

export function createPanel(host: HTMLElement, state: AppState): Panel {
  const isMobile = window.matchMedia(MOBILE_QUERY).matches;

  const panel = h('aside', 'panel', { 'aria-label': 'Contrôles' });
  if (isMobile) panel.classList.add('collapsed');

  // Poignée de la bottom sheet (mobile uniquement, masquée en CSS sur desktop).
  const bodyId = nextId('panel-body');
  const handle = h('button', 'sheet-handle', {
    type: 'button',
    'aria-controls': bodyId,
    'aria-expanded': String(!isMobile),
  });
  handle.append(h('span', 'grip', { 'aria-hidden': 'true' }), h('span', 'sr-only', undefined, ['Afficher ou masquer les contrôles']));
  handle.addEventListener('click', () => {
    const collapsed = panel.classList.toggle('collapsed');
    handle.setAttribute('aria-expanded', String(!collapsed));
  });

  // En-tête : nom de la forme, dimension, légende ana/kata, choix de la vue.
  const shapeName = h('h1', 'shape-name', undefined, ['—']);
  const dimBadge = h('span', 'dim-badge', undefined, ['']);
  const legendBar = h('span', 'legend-bar', { 'aria-hidden': 'true' });
  legendBar.style.background = depthGradientCss();
  const legend = h('div', 'legend', { 'aria-label': 'Couleur selon W : orange = kata (−W), bleu = ana (+W)' }, [
    h('span', 'legend-end', { 'aria-hidden': 'true' }, ['kata −W']),
    legendBar,
    h('span', 'legend-end', { 'aria-hidden': 'true' }, ['+W ana']),
  ]);

  const viewSeg = segmented<ViewKind>(
    'Vue',
    [
      { value: 'projection', text: 'Projection' },
      { value: 'slice', text: 'Coupe' },
    ],
    () => state.view,
    (v) => {
      state.view = v;
      applyView();
    },
  );
  viewSeg.root.classList.add('view-switch');

  const header = h('header', 'panel-head', undefined, [
    h('div', 'title-row', undefined, [shapeName, dimBadge]),
    legend,
    viewSeg.root,
  ]);

  // --- Section projection -------------------------------------------------
  const modeSeg = segmented<ProjectionMode>(
    'Mode de projection',
    [
      { value: 'perspective', text: 'Perspective' },
      { value: 'orthographic', text: 'Orthographique' },
    ],
    () => state.mode,
    (m) => {
      state.mode = m;
      state.dirty.projection = true;
      distance.input.disabled = m !== 'perspective';
      distance.root.classList.toggle('disabled', m !== 'perspective');
    },
  );
  const distance = range({
    label: 'Distance de vue',
    min: VIEW_DISTANCE_MIN,
    max: VIEW_DISTANCE_MAX,
    step: 0.05,
    value: state.viewDistance,
    format: fmtDistance,
    onInput: (v) => {
      state.viewDistance = v;
      state.dirty.projection = true;
    },
  });
  const projSection = h('section', 'section', { 'data-view': 'projection' }, [
    h('h2', 'section-title', undefined, ['Projection']),
    modeSeg.root,
    distance.root,
  ]);

  // --- Section coupe (n − 3 sliders, construits par setShape) -------------
  const offsetsBox = h('div', 'offsets');
  const sliceSection = h('section', 'section', { 'data-view': 'slice' }, [
    h('h2', 'section-title', undefined, ['Position de la coupe']),
    offsetsBox,
  ]);
  let offsetControls: RangeControl[] = [];

  // --- Animation ----------------------------------------------------------
  const playBtn = h('button', 'btn btn-primary', { type: 'button' });
  playBtn.addEventListener('click', () => {
    state.playing = !state.playing;
    syncPlay();
  });
  const resetBtn = h('button', 'btn', { type: 'button' });
  resetBtn.innerHTML = `${ICON_RESET}<span>Réinitialiser</span>`;
  resetBtn.addEventListener('click', () => {
    resetMotion(state);
    syncAll();
  });
  const animSection = h('section', 'section', undefined, [
    h('h2', 'section-title', undefined, ['Animation']),
    h('div', 'btn-row', undefined, [playBtn, resetBtn]),
  ]);

  // --- Rotations (repliable) ---------------------------------------------
  const rotSummaryText = h('span', undefined, undefined, ['Rotations']);
  const rotDetails = h('details', 'rotations section', undefined, [
    h('summary', 'rot-summary', undefined, [rotSummaryText]),
  ]);
  if (!isMobile) rotDetails.open = true;
  const rotHint = h('p', 'hint', undefined, [
    'Angle : réglage manuel. Vitesse : utilisée quand l’animation est en lecture.',
  ]);
  const planesBox = h('div', 'planes');
  rotDetails.append(rotHint, planesBox);
  rotDetails.addEventListener('toggle', () => {
    if (rotDetails.open) syncAngles();
  });
  let angleControls: RangeControl[] = [];
  let speedControls: RangeControl[] = [];

  const body = h('div', 'panel-body', { id: bodyId }, [projSection, sliceSection, animSection, rotDetails]);

  panel.append(handle, header, body);
  host.append(panel);

  // -------------------------------------------------------------------------

  function applyView(): void {
    for (const s of [projSection, sliceSection]) {
      s.hidden = s.dataset.view !== state.view;
    }
    viewSeg.sync();
  }

  function syncPlay(): void {
    playBtn.innerHTML = state.playing ? `${ICON_PAUSE}<span>Pause</span>` : `${ICON_PLAY}<span>Lecture</span>`;
    playBtn.setAttribute('aria-pressed', String(state.playing));
  }

  function syncAngles(): void {
    if (!rotDetails.open) return;
    for (let k = 0; k < angleControls.length; k++) {
      const c = angleControls[k];
      if (!c.dragging()) c.set(Math.round((wrapAngle(state.angles[k]) / DEG) * 2) / 2);
    }
  }

  function syncAll(): void {
    applyView();
    modeSeg.sync();
    distance.set(state.viewDistance);
    distance.input.disabled = state.mode !== 'perspective';
    distance.root.classList.toggle('disabled', state.mode !== 'perspective');
    offsetControls.forEach((c, k) => c.set(state.offsets[k]));
    speedControls.forEach((c, k) => c.set(Math.round(state.speeds[k] / DEG)));
    angleControls.forEach((c, k) => c.set(Math.round((wrapAngle(state.angles[k]) / DEG) * 2) / 2));
    syncPlay();
  }

  function setShape(shape: Shape, planes: readonly Plane[]): void {
    const n = shape.dim;
    shapeName.textContent = shape.name;
    dimBadge.textContent = `${n}D`;
    dimBadge.setAttribute('aria-label', `dimension ${n}`);

    // Offsets : un slider par axe supplémentaire (W, V, U, …).
    offsetsBox.replaceChildren();
    offsetControls = [];
    for (let k = 0; k < n - 3; k++) {
      const axis = axisLabel(3 + k);
      const isW = k === 0;
      const c = range({
        label: isW ? `${axis} · ana / kata` : `${axis}`,
        min: -1,
        max: 1,
        step: 0.005,
        value: state.offsets[k] ?? 0,
        format: fmtOffset,
        ends: isW ? ['kata', 'ana'] : [`−${axis}`, `+${axis}`],
        className: isW ? 'field-main' : undefined,
        onInput: (v) => {
          state.offsets[k] = v;
          state.dirty.slice = true;
        },
      });
      offsetControls.push(c);
      offsetsBox.append(c.root);
    }

    // Rotations : un groupe par plan (angle + vitesse).
    planesBox.replaceChildren();
    angleControls = [];
    speedControls = [];
    rotSummaryText.textContent = `Rotations (${planes.length} plans)`;
    planes.forEach((plane, k) => {
      const name = planeLabel(plane);
      const titleId = nextId('plane');
      const angle = range({
        label: 'Angle',
        srSuffix: name,
        min: -ANGLE_LIMIT_DEG,
        max: ANGLE_LIMIT_DEG,
        step: 0.5,
        value: (state.angles[k] ?? 0) / DEG,
        format: fmtAngle,
        onInput: (deg) => {
          state.angles[k] = wrapAngle(deg * DEG);
          state.dirty.rotation = true;
        },
      });
      const speed = range({
        label: 'Vitesse',
        srSuffix: name,
        min: -SPEED_LIMIT_DEG,
        max: SPEED_LIMIT_DEG,
        step: 1,
        value: Math.round((state.speeds[k] ?? 0) / DEG),
        format: fmtSpeed,
        onInput: (deg) => {
          state.speeds[k] = deg * DEG;
        },
      });
      angleControls.push(angle);
      speedControls.push(speed);
      planesBox.append(
        h('div', 'plane', { role: 'group', 'aria-labelledby': titleId }, [
          h('div', 'plane-name', { id: titleId }, [name]),
          angle.root,
          speed.root,
        ]),
      );
    });

    syncAll();
  }

  syncAll();

  return { element: panel, setShape, syncAngles, syncAll };
}
