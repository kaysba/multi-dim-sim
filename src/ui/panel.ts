/**
 * Panneau de contrôles (DOM natif). Modifie directement l'état et marque ce qui doit être
 * recalculé ; la boucle de rendu fait le reste. Les contrôles dépendant de la forme
 * (sélecteur de dimension, offsets de coupe, plans de rotation) sont reconstruits par setShape.
 */
import {
  axisLabel,
  planeLabel,
  type Plane,
  type ProjectionMode,
  type Shape,
  type ShapeInfo,
  type ShapeKind,
  type ShapeSpec,
} from '../math';
import { depthGradientCss } from '../render/materials';
import { findInfo, nearestDim } from './catalog';
import {
  ANGLE_LIMIT_DEG,
  DEG,
  SPEED_LIMIT_DEG,
  VIEW_DISTANCE_MAX,
  randomSpeeds,
  recenterOffsets,
  resetMotion,
  stopAllSpeeds,
  wrapAngle,
  type AppState,
  type ViewKind,
} from './state';

/** Plage utile d'un axe de coupe ([min, max] dans le repère vue), ou null si inconnue. */
export type Extent = readonly [number, number] | null;

export interface PanelCallbacks {
  /** L'utilisateur a choisi une forme / une dimension (dimension déjà ajustée au catalogue). */
  onSelectShape(spec: ShapeSpec): void;
}

export interface Panel {
  readonly element: HTMLElement;
  /** Remplit le sélecteur de formes. */
  setCatalog(catalog: readonly ShapeInfo[]): void;
  /** Positionne les sélecteurs forme / dimension (sans déclencher de chargement). */
  setSelection(spec: ShapeSpec): void;
  /** Reconstruit en-tête, sélection, sliders d'offsets et plans de rotation pour `shape`. */
  setShape(shape: Shape, planes: readonly Plane[]): void;
  /** Bandes « plage utile » sur les sliders de coupe (index k ↔ axe 3 + k) ; null = aucune. */
  setExtents(extents: readonly Extent[] | null): void;
  /**
   * Recopie les angles courants dans les sliders (animation). Limité à ~10 fois/s sauf si
   * `force` ; aria-valuetext n'est mis à jour qu'à l'arrêt ou si `force`.
   */
  syncAngles(force?: boolean): void;
  /** Recopie tout l'état dans les contrôles. */
  syncAll(): void;
}

const MOBILE_QUERY = '(max-width: 767.98px)';
/** Intervalle minimal entre deux recopies des angles pendant l'animation (ms). */
const ANGLE_SYNC_MS = 100;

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
  /** Affiche une valeur ; `announce` = false ne touche pas à aria-valuetext. */
  set(value: number, announce?: boolean): void;
  setBounds(min: number, max: number): void;
  /** Bande colorée sur le track entre lo et hi (unités du slider) ; null pour l'effacer. */
  setBand(band: Extent): void;
}

function range(o: RangeOptions): RangeControl {
  const id = nextId('rng');
  const label = h('label', 'field-label', { for: id }, [o.label]);
  if (o.srSuffix) label.append(h('span', 'sr-only', undefined, [` ${o.srSuffix}`]));
  // <output> a le rôle implicite « status » (région live) : on coupe les annonces, le slider
  // porte déjà aria-valuetext.
  const output = h('output', 'field-value', { for: id, 'aria-live': 'off' });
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
      h('div', 'field-ends', { 'aria-hidden': 'true' }, [
        h('span', undefined, undefined, [o.ends[0]]),
        h('span', undefined, undefined, [o.ends[1]]),
      ]),
    );
  }

  let min = o.min;
  let max = o.max;
  let isDragging = false;
  input.addEventListener('pointerdown', () => (isDragging = true));
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture', 'change', 'blur']) {
    input.addEventListener(ev, () => (isDragging = false));
  }

  const announce = (v: number): void => input.setAttribute('aria-valuetext', o.format(v));
  const show = (v: number, withAria: boolean): void => {
    const text = o.format(v);
    if (output.textContent !== text) output.textContent = text;
    if (withAria) announce(v);
  };
  input.addEventListener('input', () => {
    const v = input.valueAsNumber;
    if (!Number.isFinite(v)) return;
    show(v, true);
    o.onInput(v);
  });
  // Valeur parlée à jour dès que le slider reçoit le focus (même pendant l'animation).
  input.addEventListener('focus', () => {
    const v = input.valueAsNumber;
    if (Number.isFinite(v)) announce(v);
  });

  const set = (v: number, withAria = true): void => {
    input.value = String(v);
    show(v, withAria);
  };
  const setBounds = (lo: number, hi: number): void => {
    min = lo;
    max = hi;
    input.min = String(lo);
    input.max = String(hi);
  };
  const setBand = (band: Extent): void => {
    const span = max - min;
    if (!band || !(span > 0) || !Number.isFinite(band[0]) || !Number.isFinite(band[1]) || band[1] < band[0]) {
      input.classList.remove('has-band');
      return;
    }
    const lo = Math.min(1, Math.max(0, (band[0] - min) / span));
    const hi = Math.min(1, Math.max(0, (band[1] - min) / span));
    input.style.setProperty('--band-lo', lo.toFixed(4));
    input.style.setProperty('--band-hi', hi.toFixed(4));
    input.classList.add('has-band');
  };
  set(o.value);
  return { root, input, dragging: () => isDragging, set, setBounds, setBand };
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

function selectField(labelText: string, className: string): { root: HTMLElement; select: HTMLSelectElement } {
  const id = nextId('sel');
  const select = h('select', 'select', { id });
  const root = h('div', `select-field ${className}`, undefined, [
    h('label', 'field-label', { for: id }, [labelText]),
    select,
  ]);
  return { root, select };
}

function button(className: string, html: string, onClick: () => void): HTMLButtonElement {
  const b = h('button', className, { type: 'button' });
  b.innerHTML = html;
  b.addEventListener('click', onClick);
  return b;
}

const svg = (path: string): string =>
  `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="${path}"/></svg>`;
const ICON_PLAY = svg('M8 5v14l11-7z');
const ICON_PAUSE = svg('M7 5h4v14H7zM13 5h4v14h-4z');
const ICON_RESET = svg('M12 5V2L7 6l5 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z');
const ICON_STOP = svg('M7 7h10v10H7z');
const ICON_RANDOM = svg(
  'M10.6 9.2 5.4 4 4 5.4l5.2 5.2 1.4-1.4zM14.5 4l2 2L4 18.6 5.4 20 18 7.5l2 2V4h-5.5zm.3 9.4-1.4 1.4 3.1 3.1L14.5 20H20v-5.5l-2 2-3.2-3.1z',
);
const ICON_CENTER = svg(
  'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm8.9 3A9 9 0 0 0 13 3.1V1h-2v2.1A9 9 0 0 0 3.1 11H1v2h2.1a9 9 0 0 0 7.9 7.9V23h2v-2.1a9 9 0 0 0 7.9-7.9H23v-2h-2.1zM12 19a7 7 0 1 1 0-14 7 7 0 0 1 0 14z',
);

// ---------------------------------------------------------------------------
// Panneau
// ---------------------------------------------------------------------------

export function createPanel(host: HTMLElement, state: AppState, callbacks: PanelCallbacks): Panel {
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
  handle.append(
    h('span', 'grip', { 'aria-hidden': 'true' }),
    h('span', 'sr-only', undefined, ['Afficher ou masquer les contrôles']),
  );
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

  // --- Section forme ------------------------------------------------------
  let catalog: readonly ShapeInfo[] = [];
  let selection: ShapeSpec | null = null;
  const kindField = selectField('Forme', 'select-kind');
  const dimField = selectField('Dimension', 'select-dim');
  const kindSelect = kindField.select;
  const dimSelect = dimField.select;
  kindSelect.addEventListener('change', () => {
    const info = findInfo(catalog, kindSelect.value as ShapeKind);
    if (!info) return;
    // Conserve la dimension si elle est supportée, sinon la plus proche.
    const wanted = selection?.dim ?? state.dim;
    callbacks.onSelectShape({ kind: info.kind, dim: nearestDim(info.dims, wanted) });
  });
  dimSelect.addEventListener('change', () => {
    const info = findInfo(catalog, kindSelect.value as ShapeKind);
    const dim = Number(dimSelect.value);
    if (!info || !info.dims.includes(dim)) return;
    callbacks.onSelectShape({ kind: info.kind, dim });
  });
  const shapeSection = h('section', 'section', undefined, [
    h('h2', 'section-title', undefined, ['Objet']),
    h('div', 'select-row', undefined, [kindField.root, dimField.root]),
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
      syncDistanceEnabled();
    },
  );
  const distance = range({
    label: 'Distance de vue',
    min: state.viewDistanceMin,
    max: VIEW_DISTANCE_MAX,
    step: 0.05,
    value: state.viewDistance,
    format: fmtDistance,
    onInput: (v) => {
      state.viewDistance = Math.max(v, state.viewDistanceMin);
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
  const recenterBtn = button('btn', `${ICON_CENTER}<span>Recentrer</span>`, () => {
    recenterOffsets(state);
    offsetControls.forEach((c, k) => c.set(state.offsets[k]));
  });
  const bandHint = h('p', 'hint', undefined, [
    'Bande colorée : plage où la forme tournée peut rencontrer l’espace de coupe.',
  ]);
  bandHint.hidden = true;
  const sliceSection = h('section', 'section', { 'data-view': 'slice' }, [
    h('h2', 'section-title', undefined, ['Position de la coupe']),
    bandHint,
    offsetsBox,
    h('div', 'btn-row btn-row-top', undefined, [recenterBtn]),
  ]);
  let offsetControls: RangeControl[] = [];

  // --- Animation ----------------------------------------------------------
  const playBtn = button('btn btn-primary', '', () => {
    state.playing = !state.playing;
    syncPlay();
    if (!state.playing) syncAngles(true); // valeurs exactes et annoncées à la pause
  });
  const resetBtn = button('btn', `${ICON_RESET}<span>Réinitialiser</span>`, () => {
    resetMotion(state);
    syncAll();
  });
  const stopBtn = button('btn', `${ICON_STOP}<span>Tout arrêter</span>`, () => {
    stopAllSpeeds(state);
    syncSpeeds();
  });
  const randomBtn = button('btn', `${ICON_RANDOM}<span>Rotation aléatoire</span>`, () => {
    randomSpeeds(state);
    state.playing = true;
    syncSpeeds();
    syncPlay();
  });
  const animSection = h('section', 'section', undefined, [
    h('h2', 'section-title', undefined, ['Animation']),
    h('div', 'btn-row', undefined, [playBtn, resetBtn]),
    h('div', 'btn-row btn-row-top', undefined, [stopBtn, randomBtn]),
  ]);

  // --- Rotations (repliable, en deux groupes) ----------------------------
  const rotSummaryText = h('span', undefined, undefined, ['Rotations']);
  const rotDetails = h('details', 'rotations section', undefined, [
    h('summary', 'rot-summary', undefined, [rotSummaryText]),
  ]);
  if (!isMobile) rotDetails.open = true;
  const rotHint = h('p', 'hint', undefined, [
    'Angle : réglage manuel. Vitesse : utilisée quand l’animation est en lecture.',
  ]);

  const makeGroup = (): { details: HTMLDetailsElement; title: HTMLElement; box: HTMLElement } => {
    const title = h('span');
    const box = h('div', 'planes');
    const details = h('details', 'plane-group', undefined, [h('summary', 'group-summary', undefined, [title]), box]);
    details.open = true;
    details.addEventListener('toggle', () => {
      if (details.open) syncAngles(true);
    });
    return { details, title, box };
  };
  const lowGroup = makeGroup();
  const highGroup = makeGroup();
  rotDetails.append(rotHint, lowGroup.details, highGroup.details);
  rotDetails.addEventListener('toggle', () => {
    if (rotDetails.open) syncAngles(true);
  });
  let angleControls: RangeControl[] = [];
  let speedControls: RangeControl[] = [];
  let lastAngleSync = -Infinity;

  const body = h('div', 'panel-body', { id: bodyId }, [shapeSection, projSection, sliceSection, animSection, rotDetails]);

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

  function syncDistanceEnabled(): void {
    const enabled = state.mode === 'perspective';
    distance.input.disabled = !enabled;
    distance.root.classList.toggle('disabled', !enabled);
  }

  const angleDeg = (k: number): number => Math.round((wrapAngle(state.angles[k]) / DEG) * 2) / 2;

  function syncAngles(force = false): void {
    if (!rotDetails.open) return;
    const now = performance.now();
    if (!force && now - lastAngleSync < ANGLE_SYNC_MS) return;
    lastAngleSync = now;
    const announce = force || !state.playing;
    for (let k = 0; k < angleControls.length; k++) {
      const c = angleControls[k];
      if (!c.dragging()) c.set(angleDeg(k), announce);
    }
  }

  function syncSpeeds(): void {
    speedControls.forEach((c, k) => c.set(Math.round(state.speeds[k] / DEG)));
  }

  function syncAll(): void {
    applyView();
    modeSeg.sync();
    distance.setBounds(state.viewDistanceMin, Math.max(VIEW_DISTANCE_MAX, state.viewDistanceMin + 0.5));
    distance.set(state.viewDistance);
    syncDistanceEnabled();
    offsetControls.forEach((c, k) => c.set(state.offsets[k]));
    syncSpeeds();
    angleControls.forEach((c, k) => c.set(angleDeg(k)));
    lastAngleSync = performance.now();
    syncPlay();
  }

  function setCatalog(next: readonly ShapeInfo[]): void {
    catalog = next;
    kindSelect.replaceChildren(...next.map((info) => h('option', undefined, { value: info.kind }, [info.label])));
    kindSelect.disabled = next.length <= 1;
    if (selection) setSelection(selection);
  }

  function setSelection(spec: ShapeSpec): void {
    selection = { kind: spec.kind, dim: spec.dim };
    kindSelect.value = spec.kind;
    const info = findInfo(catalog, spec.kind);
    const dims = info ? info.dims : [spec.dim];
    dimSelect.replaceChildren(...dims.map((d) => h('option', undefined, { value: String(d) }, [`${d}D`])));
    dimSelect.value = String(spec.dim);
    // Une seule dimension (16-cell, 24-cell) : sélecteur visible mais désactivé.
    dimSelect.disabled = dims.length <= 1;
    dimField.root.classList.toggle('disabled', dims.length <= 1);
  }

  function setExtents(extents: readonly Extent[] | null): void {
    offsetControls.forEach((c, k) => c.setBand(extents?.[k] ?? null));
    const anyBand = offsetControls.some((c) => c.input.classList.contains('has-band'));
    if (bandHint.hidden === anyBand) bandHint.hidden = !anyBand;
  }

  function setShape(shape: Shape, planes: readonly Plane[]): void {
    const n = shape.dim;
    shapeName.textContent = shape.name;
    dimBadge.textContent = `${n}D`;
    dimBadge.setAttribute('aria-label', `dimension ${n}`);
    setSelection(shape.spec);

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
        className: isW ? 'field-main field-offset' : 'field-offset',
        onInput: (v) => {
          state.offsets[k] = v;
          state.dirty.slice = true;
        },
      });
      offsetControls.push(c);
      offsetsBox.append(c.root);
    }
    recenterBtn.hidden = n - 3 < 1;

    // Rotations : un groupe par plan (angle + vitesse), répartis en deux familles.
    lowGroup.box.replaceChildren();
    highGroup.box.replaceChildren();
    angleControls = [];
    speedControls = [];
    rotSummaryText.textContent = `Rotations (${planes.length} plans)`;
    let lowCount = 0;
    planes.forEach((plane, k) => {
      const name = planeLabel(plane);
      const titleId = nextId('plane');
      const angle = range({
        label: 'Angle',
        srSuffix: name,
        min: -ANGLE_LIMIT_DEG,
        max: ANGLE_LIMIT_DEG,
        step: 0.5,
        value: angleDeg(k),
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
      // Plans de l'espace 3D : les deux axes < 3 ; sinon vers les dimensions supérieures.
      const isLow = plane[1] < 3;
      if (isLow) lowCount++;
      (isLow ? lowGroup : highGroup).box.append(
        h('div', 'plane', { role: 'group', 'aria-labelledby': titleId }, [
          h('div', 'plane-name', { id: titleId }, [name]),
          angle.root,
          speed.root,
        ]),
      );
    });
    lowGroup.title.textContent = 'Plans de l’espace 3D (XY, XZ, YZ)';
    highGroup.title.textContent = `Plans vers les dimensions supérieures (${planes.length - lowCount})`;
    lowGroup.details.hidden = lowCount === 0;
    highGroup.details.hidden = planes.length - lowCount === 0;

    syncAll();
  }

  syncAll();

  return { element: panel, setCatalog, setSelection, setShape, setExtents, syncAngles, syncAll };
}
