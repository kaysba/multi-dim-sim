/**
 * Panneau de contrôles (DOM natif). Modifie directement l'état et marque ce qui doit être
 * recalculé ; la boucle de rendu fait le reste. Les contrôles dépendant de la forme
 * (sélecteur de dimension, axes de coupe, plans de rotation) sont reconstruits par setShape.
 * Le curseur W de la coupe vit dans le dock, ancré en bas du canvas (voir dock.ts).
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
  ICON_PAUSE,
  ICON_PLAY,
  ICON_RANDOM,
  ICON_RESET,
  ICON_STOP,
  button,
  fmtAngle,
  fmtDistance,
  fmtOffset,
  fmtSpeed,
  h,
  nextId,
  range,
  segmented,
  selectField,
  type Extent,
  type RangeControl,
} from './controls';
import { createDock, type Dock } from './dock';
import {
  ANGLE_LIMIT_DEG,
  DEG,
  SPEED_LIMIT_DEG,
  randomSpeeds,
  recenterOffsets,
  resetMotion,
  stopAllSpeeds,
  wrapAngle,
  type AppState,
  type ViewKind,
} from './state';

export type { Extent } from './controls';

export interface PanelCallbacks {
  /** L'utilisateur a choisi une forme / une dimension (dimension déjà ajustée au catalogue). */
  onSelectShape(spec: ShapeSpec): void;
  /** L'utilisateur active ou désactive les effets lumineux. */
  onBloomChange(enabled: boolean): void;
}

export interface Panel {
  readonly element: HTMLElement;
  /** Curseur W ancré en bas du canvas (vue Coupe). */
  readonly dockElement: HTMLElement;
  /** Remplit le sélecteur de formes. */
  setCatalog(catalog: readonly ShapeInfo[]): void;
  /** Positionne les sélecteurs forme / dimension (sans déclencher de chargement). */
  setSelection(spec: ShapeSpec): void;
  /** Reconstruit en-tête, sélection, axes de coupe et plans de rotation pour `shape`. */
  setShape(shape: Shape, planes: readonly Plane[]): void;
  /** Plages utiles des axes de coupe (index k ↔ axe 3 + k) ; null = aucune. */
  setExtents(extents: readonly Extent[] | null): void;
  /** Message d'aide quand la coupe est vide (null pour l'effacer). */
  setEmptyHint(text: string | null): void;
  /** Reflète l'état des effets lumineux ; `auto` : désactivés automatiquement (rendu lent). */
  setBloom(enabled: boolean, auto: boolean): void;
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

export function createPanel(host: HTMLElement, state: AppState, callbacks: PanelCallbacks): Panel {
  const isMobile = window.matchMedia(MOBILE_QUERY).matches;

  const panel = h('aside', 'panel', { 'aria-label': 'Contrôles' });
  if (isMobile) panel.classList.add('collapsed');

  // Poignée de la feuille du bas (mobile uniquement, masquée en CSS sur desktop).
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

  // En-tête : nom de la forme, dimension, légende de la couleur W.
  const shapeName = h('h1', 'shape-name', undefined, ['—']);
  const dimBadge = h('span', 'dim-badge', undefined, ['']);
  const legendBar = h('span', 'legend-bar', { 'aria-hidden': 'true' });
  legendBar.style.background = depthGradientCss();
  const legend = h('div', 'legend', { role: 'img', 'aria-label': 'Couleur selon W : cuivre = kata (−W), glace = ana (+W)' }, [
    legendBar,
    h('div', 'legend-ends', { 'aria-hidden': 'true' }, [
      h('span', 'end-kata', undefined, ['kata −W']),
      h('span', 'end-mid', undefined, ['W = 0']),
      h('span', 'end-ana', undefined, ['+W ana']),
    ]),
  ]);
  const header = h('header', 'panel-head', undefined, [h('div', 'title-row', undefined, [shapeName, dimBadge]), legend]);

  // --- Forme et dimension -------------------------------------------------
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
  const shapeSection = h('section', 'block', undefined, [h('div', 'select-row', undefined, [kindField.root, dimField.root])]);

  // --- Vue ----------------------------------------------------------------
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
  const viewSection = h('section', 'block', undefined, [h('h2', 'block-title', undefined, ['Vue']), viewSeg.root]);

  // --- Réglages de projection ----------------------------------------------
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
  modeSeg.root.classList.add('seg-soft');
  const distance = range({
    label: 'Distance de vue',
    min: state.viewDistanceMin,
    max: state.viewDistanceMax,
    step: 0.05,
    value: state.viewDistance,
    format: fmtDistance,
    onInput: (v) => {
      state.viewDistance = Math.max(v, state.viewDistanceMin);
      state.dirty.projection = true;
    },
  });
  const projSection = h('section', 'block', { 'data-view': 'projection' }, [
    h('h2', 'block-title', undefined, ['Projection']),
    modeSeg.root,
    distance.root,
  ]);

  // --- Réglages de coupe : axes au-delà de W (V, U, T, S), construits par setShape ----------
  const offsetsBox = h('div', 'offsets');
  const bandHint = h('p', 'hint', undefined, [
    'La partie pleine du rail indique la plage où la forme tournée rencontre l’espace de coupe.',
  ]);
  const sliceSection = h('section', 'block', { 'data-view': 'slice' }, [
    h('h2', 'block-title', undefined, ['Autres axes de coupe']),
    offsetsBox,
    bandHint,
  ]);
  let offsetControls: RangeControl[] = [];

  const dock: Dock = createDock({
    onInput: (v) => {
      state.offsets[0] = v;
      state.dirty.slice = true;
    },
    onRecenter: () => {
      recenterOffsets(state);
      syncOffsets();
    },
  });

  // --- Lecture ------------------------------------------------------------
  const playBtn = button('btn btn-primary', '', () => {
    state.playing = !state.playing;
    syncPlay();
    if (!state.playing) syncAngles(true); // valeurs exactes et annoncées à la pause
  });
  const resetBtn = button('btn', `${ICON_RESET}<span>Réinitialiser</span>`, () => {
    resetMotion(state);
    syncAll();
  });
  const stopBtn = button('btn btn-quiet', `${ICON_STOP}<span>Tout arrêter</span>`, () => {
    stopAllSpeeds(state);
    syncSpeeds();
  });
  const randomBtn = button('btn btn-quiet', `${ICON_RANDOM}<span>Rotation aléatoire</span>`, () => {
    randomSpeeds(state);
    state.playing = true;
    syncSpeeds();
    syncPlay();
  });
  const playSection = h('section', 'block', undefined, [
    h('h2', 'block-title', undefined, ['Lecture']),
    h('div', 'btn-row', undefined, [playBtn, resetBtn]),
    h('div', 'btn-row btn-row-quiet', undefined, [stopBtn, randomBtn]),
  ]);

  // --- Rotations (repliées par défaut, jusqu'à 28 plans en 8D) -----------------------------
  const rotSummaryText = h('span', undefined, undefined, ['Rotations']);
  const rotDetails = h('details', 'rotations block', undefined, [
    h('summary', 'rot-summary', undefined, [rotSummaryText]),
  ]);
  const rotHint = h('p', 'hint', undefined, [
    'Angle : réglage manuel. Vitesse : utilisée quand la lecture est active.',
  ]);

  const makeGroup = (): { details: HTMLDetailsElement; title: HTMLElement; box: HTMLElement } => {
    const title = h('span');
    const box = h('div', 'planes');
    const head = h('div', 'planes-head', { 'aria-hidden': 'true' }, [
      h('span'),
      h('span', undefined, undefined, ['Angle']),
      h('span', undefined, undefined, ['Vitesse']),
    ]);
    const details = h('details', 'plane-group', undefined, [h('summary', 'group-summary', undefined, [title]), head, box]);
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

  // --- Affichage : effets lumineux ---------------------------------------
  const bloomId = nextId('bloom');
  const bloomInput = h('input', 'switch-input', { id: bloomId, type: 'checkbox', role: 'switch' });
  bloomInput.checked = true;
  const bloomNote = h('p', 'hint bloom-note', { role: 'status' });
  bloomNote.hidden = true;
  bloomInput.addEventListener('change', () => {
    bloomNote.hidden = true;
    callbacks.onBloomChange(bloomInput.checked);
  });
  const displaySection = h('section', 'block', undefined, [
    h('label', 'switch', { for: bloomId }, [
      bloomInput,
      h('span', 'switch-track', { 'aria-hidden': 'true' }),
      h('span', 'switch-text', undefined, ['Effets lumineux']),
    ]),
    bloomNote,
  ]);

  const body = h('div', 'panel-body', { id: bodyId }, [
    shapeSection,
    viewSection,
    projSection,
    sliceSection,
    playSection,
    rotDetails,
    displaySection,
  ]);

  panel.append(handle, header, body);
  host.append(panel, dock.element);

  // -------------------------------------------------------------------------

  function applyView(): void {
    for (const s of [projSection, sliceSection]) {
      s.hidden = s.dataset.view !== state.view;
    }
    // La section « autres axes » n'existe qu'à partir de la 5D.
    if (state.view === 'slice') sliceSection.hidden = offsetControls.length < 2;
    dock.setVisible(state.view === 'slice');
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

  function syncOffsets(): void {
    offsetControls.forEach((c, k) => {
      if (k === 0) dock.set(state.offsets[0] ?? 0);
      else c.set(state.offsets[k] ?? 0);
    });
  }

  function syncAll(): void {
    applyView();
    modeSeg.sync();
    distance.setBounds(state.viewDistanceMin, state.viewDistanceMax);
    distance.set(state.viewDistance);
    syncDistanceEnabled();
    syncOffsets();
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
    offsetControls.forEach((c, k) => {
      const band = extents?.[k] ?? null;
      if (k === 0) dock.setExtent(band);
      else c.setBand(band);
    });
    const anyBand = offsetControls.slice(1).some((c) => c.input.classList.contains('has-band'));
    if (bandHint.hidden === anyBand) bandHint.hidden = !anyBand;
  }

  function setShape(shape: Shape, planes: readonly Plane[]): void {
    const n = shape.dim;
    shapeName.textContent = shape.name;
    dimBadge.textContent = `${n}D`;
    // « Hypersphère 4D » : le nom porte déjà la dimension, inutile de la répéter.
    dimBadge.hidden = shape.name.includes(`${n}D`);
    dimBadge.setAttribute('aria-label', `dimension ${n}`);
    setSelection(shape.spec);

    // Axes de coupe : W dans le dock, puis un curseur par axe supplémentaire (V, U, T, S).
    offsetsBox.replaceChildren();
    offsetControls = [dock.control];
    for (let k = 1; k < n - 3; k++) {
      const axis = axisLabel(3 + k);
      const c = range({
        label: `Axe ${axis}`,
        min: -1,
        max: 1,
        step: 0.005,
        value: state.offsets[k] ?? 0,
        format: fmtOffset,
        ends: [`−${axis}`, `+${axis}`],
        className: 'field-offset',
        onInput: (v) => {
          state.offsets[k] = v;
          state.dirty.slice = true;
        },
      });
      offsetControls.push(c);
      offsetsBox.append(c.root);
    }
    bandHint.hidden = true;

    // Rotations : une ligne par plan (angle + vitesse), répartis en deux familles.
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
        inline: true,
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
        inline: true,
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
    lowGroup.title.textContent = 'Dans l’espace 3D';
    highGroup.title.textContent = `Vers les dimensions supérieures (${planes.length - lowCount})`;
    lowGroup.details.hidden = lowCount === 0;
    highGroup.details.hidden = planes.length - lowCount === 0;

    syncAll();
  }

  function setBloom(enabled: boolean, auto: boolean): void {
    bloomInput.checked = enabled;
    bloomNote.textContent = auto ? 'Désactivés automatiquement : le rendu était trop lent sur cet appareil.' : '';
    bloomNote.hidden = !auto;
  }

  syncAll();

  return {
    element: panel,
    dockElement: dock.element,
    setCatalog,
    setSelection,
    setShape,
    setExtents,
    setEmptyHint: (text) => dock.setMessage(text),
    setBloom,
    syncAngles,
    syncAll,
  };
}
