/**
 * Onglet « Analogie 3D → 2D » : les mêmes mécaniques que le simulateur, une dimension plus bas,
 * seules (monde 2D + vue 3D du plan) ou à côté de la forme 4D (mode Parallèle, tout est lié).
 */
import {
  ANALOG_KINDS,
  axisExtent,
  createAnalogPair,
  linkedAngles,
  minViewDistance,
  planeLabel,
  projectShape,
  rotationFromAngles,
  rotationPlanes,
  sliceShape,
  solidShape,
  transformPoints,
  type AnalogPair,
  type Matrix,
  type Projected,
  type ProjectionMode,
  type ShapeKind,
} from '../math';
import { FlatWorld, HyperWorld, SpaceWorld } from '../render/analogyViews';
import { depthGradientCss } from '../render/materials';
import { createPane, type Pane, type SceneContext } from '../render/scene';
import { PAIR_TEXT, sentence, type PaneKind } from './analogyText';
import {
  ICON_PAUSE,
  ICON_PLAY,
  ICON_RESET,
  button,
  fmtAngle,
  fmtDistance,
  fmtSpeed,
  h,
  nextId,
  range,
  segmented,
} from './controls';
import { createDock } from './dock';
import {
  ANGLE_LIMIT_DEG,
  DEG,
  SPEED_LIMIT_DEG,
  advance,
  configureState,
  createState,
  invalidateAll,
  prefersReducedMotion,
  wrapAngle,
  type ViewKind,
} from './state';

export interface AnalogyTab {
  readonly element: HTMLElement;
  setActive(active: boolean): void;
  frame(dt: number): void;
}

type Layout = 'single' | 'parallel';

/** Cube en équilibre sur un sommet : [XY, XZ, YZ]. Sa coupe centrale est un hexagone régulier. */
const ON_TIP = [Math.PI / 4, 0, Math.atan(Math.SQRT2)];
/** Traversée automatique : aller-retour entre −SWEEP et +SWEEP en Z. */
const SWEEP = 1.06;
const SWEEP_PERIOD = 11;
const PLANES = rotationPlanes(3);
const LINKED_NAMES = ['XY', 'XZ et XW', 'YZ et YW'];
const SYNC_MS = 80;

export function createAnalogy(host: HTMLElement, ctx: SceneContext): AnalogyTab {
  const state = createState();
  configureState(state, 3, PLANES);
  state.view = 'slice';
  state.playing = false;
  state.angles.set(ON_TIP);

  let layout: Layout = 'single';
  let left: 'flat' | 'space' = 'flat';
  let sweeping = !prefersReducedMotion();
  let sweepPhase = -Math.PI / 2;
  let active = false;
  let pair: AnalogPair = createAnalogPair('hypercube');
  let rotation3: Matrix | null = null;
  let lastSync = -Infinity;

  // ---- Zones ------------------------------------------------------------------------------
  const flat = new FlatWorld();
  const space = new SpaceWorld();
  const hyper = new HyperWorld();

  const makeView = (kind: PaneKind) => {
    const hit = h('div', 'ana-hit');
    const title = h('h2', 'ana-title');
    const view = h('div', `ana-view${kind === 'flat' ? '' : ' can-orbit'}`, undefined, [hit, title]);
    const caption = h('figcaption', 'ana-caption');
    const root = h('figure', 'ana-pane', { 'data-pane': kind }, [view, caption]);
    return { hit, title, view, caption, root };
  };
  const views = { flat: makeView('flat'), space: makeView('space'), hyper: makeView('hyper') };
  const panes: Record<PaneKind, Pane> = {
    flat: createPane(views.flat.hit, flat, [2.5, 2.5], false),
    space: createPane(views.space.hit, space, [4.2, 3.2], true),
    hyper: createPane(views.hyper.hit, hyper, [2.5, 2.5], true),
  };

  // Bascule 2D / 3D de la vue de gauche (mode Parallèle) : placée dans la vue affichée.
  const leftSeg = segmented<'flat' | 'space'>(
    'Vue de gauche',
    [
      { value: 'flat', text: 'Monde 2D' },
      { value: 'space', text: 'Vue 3D' },
    ],
    () => left,
    (v) => {
      left = v;
      applyLayout();
    },
  );
  leftSeg.root.classList.add('ana-left-switch');

  const stage = h('div', 'ana-stage', undefined, [views.flat.root, views.space.root, views.hyper.root]);

  // ---- Panneau ----------------------------------------------------------------------------
  const mobile = window.matchMedia('(max-width: 767.98px)').matches;
  const panel = h('aside', 'panel ana-panel', { 'aria-label': 'Contrôles de l’analogie' });
  if (mobile) panel.classList.add('collapsed');
  const bodyId = nextId('ana-body');
  const handle = h('button', 'sheet-handle', {
    type: 'button',
    'aria-controls': bodyId,
    'aria-expanded': String(!mobile),
  });
  handle.append(
    h('span', 'grip', { 'aria-hidden': 'true' }),
    h('span', 'sr-only', undefined, ['Afficher ou masquer les contrôles']),
  );
  handle.addEventListener('click', () => {
    handle.setAttribute('aria-expanded', String(!panel.classList.toggle('collapsed')));
  });

  const title = h('h1', 'shape-name');
  const legendBar = h('span', 'legend-bar', { 'aria-hidden': 'true' });
  legendBar.style.background = depthGradientCss();
  const legendLow = h('span', 'end-kata');
  const legendHigh = h('span', 'end-ana');
  const legend = h('div', 'legend', undefined, [
    legendBar,
    h('div', 'legend-ends', undefined, [legendLow, h('span', undefined, undefined, ['0']), legendHigh]),
  ]);

  const layoutSeg = segmented<Layout>(
    'Affichage',
    [
      { value: 'single', text: 'Analogie seule' },
      { value: 'parallel', text: 'Parallèle' },
    ],
    () => layout,
    (v) => {
      layout = v;
      applyLayout();
    },
  );
  const shapeSeg = segmented<ShapeKind>(
    'Forme',
    ANALOG_KINDS.map((kind) => ({ value: kind, text: PAIR_TEXT[kind]?.solid ?? kind })),
    () => pair.kind,
    (kind) => setPair(kind),
  );
  shapeSeg.root.classList.add('ana-shapes');
  const viewSeg = segmented<ViewKind>(
    'Vue',
    [
      { value: 'projection', text: 'Projection' },
      { value: 'slice', text: 'Coupe' },
    ],
    () => state.view,
    (v) => {
      state.view = v;
      applyLayout();
    },
  );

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
      syncDistance();
    },
  );
  modeSeg.root.classList.add('seg-soft');
  // Même minimum en 3D et en 4D : un seul axe est projeté dans les deux cas.
  const dMin = Math.max(minViewDistance(3), minViewDistance(4));
  const distance = range({
    label: 'Hauteur de l’œil',
    min: dMin,
    max: 4 * dMin,
    step: 0.05,
    value: state.viewDistance,
    format: fmtDistance,
    onInput: (v) => {
      state.viewDistance = v;
      state.dirty.projection = true;
    },
  });
  const projSection = h('section', 'block', undefined, [modeSeg.root, distance.root]);

  const playBtn = button('btn btn-primary', '', () => {
    state.playing = !state.playing;
    syncControls();
  });
  const resetBtn = button('btn', `${ICON_RESET}<span>Poser à plat</span>`, () => setAngles([0, 0, 0]));
  const tipBtn = button('btn', '<span>Sur la pointe</span>', () => setAngles(ON_TIP));

  const rows = PLANES.map((plane, k) => {
    const name = h('div', 'plane-name', { id: nextId('ana-plane') });
    const angle = range({
      label: 'Angle',
      srSuffix: planeLabel(plane),
      min: -ANGLE_LIMIT_DEG,
      max: ANGLE_LIMIT_DEG,
      step: 0.5,
      value: 0,
      format: fmtAngle,
      inline: true,
      onInput: (deg) => {
        state.angles[k] = wrapAngle(deg * DEG);
        state.dirty.rotation = true;
      },
    });
    const speed = range({
      label: 'Vitesse',
      srSuffix: planeLabel(plane),
      min: -SPEED_LIMIT_DEG,
      max: SPEED_LIMIT_DEG,
      step: 1,
      value: Math.round(state.speeds[k] / DEG),
      format: fmtSpeed,
      inline: true,
      onInput: (deg) => {
        state.speeds[k] = deg * DEG;
      },
    });
    const root = h('div', 'plane', { role: 'group', 'aria-labelledby': name.id }, [name, angle.root, speed.root]);
    return { name, angle, root };
  });

  const body = h('div', 'panel-body', { id: bodyId }, [
    h('section', 'block', undefined, [layoutSeg.root]),
    h('section', 'block', undefined, [
      h('h2', 'block-title', undefined, ['Forme']),
      shapeSeg.root,
      h('p', 'hint', undefined, ['Le 24-cell n’est pas proposé : aucun solide 3D ne lui correspond exactement.']),
    ]),
    h('section', 'block', undefined, [h('h2', 'block-title', undefined, ['Vue']), viewSeg.root]),
    projSection,
    h('section', 'block', undefined, [
      h('h2', 'block-title', undefined, ['Rotations']),
      h('div', 'btn-row', undefined, [playBtn, resetBtn, tipBtn]),
      h('div', 'planes-head ana-planes-head', { 'aria-hidden': 'true' }, [
        h('span'),
        h('span', undefined, undefined, ['Angle']),
        h('span', undefined, undefined, ['Vitesse']),
      ]),
      ...rows.map((r) => r.root),
    ]),
  ]);
  panel.append(
    handle,
    h('header', 'panel-head', undefined, [h('div', 'title-row', undefined, [title]), legend]),
    body,
  );

  // ---- Curseur Z (et W) -------------------------------------------------------------------
  const sweepBtn = button('btn btn-quiet ana-sweep', '', () => setSweep(!sweeping));
  const dock = createDock(
    {
      onInput: (v) => {
        setSweep(false);
        state.offsets[0] = v;
        state.dirty.slice = true;
      },
      onRecenter: () => {
        setSweep(false);
        setOffset(0);
      },
    },
    sweepBtn,
  );

  const root = h('div', 'ana', undefined, [stage, dock.element, panel]);
  root.hidden = true;
  host.append(root);

  // ---- État → interface -------------------------------------------------------------------

  function setOffset(v: number): void {
    state.offsets[0] = v;
    state.dirty.slice = true;
    dock.set(v, !sweeping);
  }

  /** Démarre ou arrête la traversée, en repartant de la position actuelle du plan. */
  function setSweep(on: boolean): void {
    if (on && !sweeping) sweepPhase = Math.asin(Math.max(-1, Math.min(1, state.offsets[0] / SWEEP)));
    sweeping = on;
    sweepBtn.innerHTML = on ? `${ICON_PAUSE}<span>Arrêter</span>` : `${ICON_PLAY}<span>Traverser</span>`;
    state.dirty.slice = true;
  }

  function setAngles(angles: readonly number[]): void {
    state.playing = false;
    state.angles.set(angles);
    state.dirty.rotation = true;
    syncControls();
  }

  function syncAngles(): void {
    rows.forEach((r, k) => {
      if (!r.angle.dragging()) r.angle.set(Math.round((wrapAngle(state.angles[k]) / DEG) * 2) / 2, !state.playing);
    });
  }

  function syncDistance(): void {
    const off = state.mode !== 'perspective';
    distance.input.disabled = off;
    distance.root.classList.toggle('disabled', off);
  }

  function syncControls(): void {
    playBtn.innerHTML = state.playing ? `${ICON_PAUSE}<span>Pause</span>` : `${ICON_PLAY}<span>Faire tourner</span>`;
    playBtn.setAttribute('aria-pressed', String(state.playing));
    syncAngles();
  }

  const visiblePanes = (): PaneKind[] => (layout === 'single' ? ['flat', 'space'] : [left, 'hyper']);

  function applyLayout(): void {
    const parallel = layout === 'parallel';
    const slice = state.view === 'slice';
    const shown = visiblePanes();
    for (const kind of ['flat', 'space', 'hyper'] as const) views[kind].root.hidden = !shown.includes(kind);
    if (parallel) views[left].view.append(leftSeg.root);
    else leftSeg.root.remove();
    root.classList.toggle('parallel', parallel);
    for (const seg of [layoutSeg, viewSeg, leftSeg, shapeSeg]) seg.sync();

    const text = PAIR_TEXT[pair.kind];
    const solidName = text?.solid ?? pair.solid.name;
    const hyperName = text?.hyper ?? pair.hyper.name;
    title.textContent = parallel ? `${solidName} et ${hyperName.toLowerCase()}` : solidName;
    views.flat.title.textContent = parallel ? `${solidName}, 3D → 2D` : 'Monde 2D';
    views.space.title.textContent = parallel ? `${solidName}, 3D → 2D` : 'Vue 3D du plan';
    views.hyper.title.textContent = `${hyperName}, 4D → 3D`;

    legendLow.textContent = parallel ? '−Z et −W' : 'dessous −Z';
    legendHigh.textContent = parallel ? '+Z et +W' : '+Z dessus';
    dock.setAxis(
      parallel ? 'Position en Z et en W' : 'Position en Z',
      parallel ? 'dessous −Z, kata −W' : 'dessous −Z',
      parallel ? '+Z dessus, +W ana' : '+Z dessus',
    );
    rows.forEach((r, k) => (r.name.textContent = parallel ? LINKED_NAMES[k] : planeLabel(PLANES[k])));

    projSection.hidden = slice;
    tipBtn.hidden = pair.kind !== 'hypercube';
    dock.setVisible(slice);
    syncDistance();

    // Cadrage : même échelle à gauche et à droite, pour pouvoir comparer les tailles.
    panes.flat.fit = panes.hyper.fit = slice ? [2.5, 2.5] : [2.9, 2.9];
    panes.space.fit = slice ? [4.2, 3.2] : [4.9, 6];
    const orbit = panes.space.controls;
    if (orbit) {
      const delta = (slice ? 0 : 0.55) - orbit.target.y;
      orbit.target.y += delta;
      panes.space.camera.position.y += delta;
    }
    if (active) ctx.setPanes(shown.map((k) => panes[k]));
    invalidateAll(state);
  }

  function setPair(kind: ShapeKind): void {
    pair = createAnalogPair(kind);
    flat.setShape(pair.solid);
    space.setShape(pair.solid);
    hyper.setShape(pair.hyper);
    rotation3 = null;
    applyLayout();
  }

  /** Z (donc W) est resté sur un axe de la forme : elle est « posée à plat ». */
  function isFlat(r: Matrix): boolean {
    const row = [r.data[6], r.data[7], r.data[8]];
    if (pair.kind === 'simplex') return row[2] > 0.9995;
    return Math.max(...row.map(Math.abs)) > 0.9995;
  }

  function syncCaptions(r: Matrix): void {
    const isFlatNow = isFlat(r);
    for (const pane of visiblePanes()) {
      const next = sentence({ kind: pair.kind, pane, view: state.view, mode: state.mode, flat: isFlatNow });
      const caption = views[pane].caption;
      if (caption.textContent !== next) caption.textContent = next;
    }
  }

  // ---- Boucle -----------------------------------------------------------------------------

  function frame(dt: number): void {
    const now = performance.now();
    if (sweeping && state.view === 'slice') {
      sweepPhase += (2 * Math.PI * dt) / SWEEP_PERIOD;
      setOffset(SWEEP * Math.sin(sweepPhase));
    }
    if (advance(state, dt) && now - lastSync > SYNC_MS) {
      lastSync = now;
      syncAngles();
    }

    if (state.dirty.rotation || !rotation3) {
      state.dirty.rotation = false;
      state.dirty.projection = state.dirty.slice = true;
      rotation3 = rotationFromAngles(3, state.angles);
    }
    const slice = state.view === 'slice';
    if (!(slice ? state.dirty.slice : state.dirty.projection)) return;
    state.dirty.slice = state.dirty.projection = false;

    const r3 = rotation3;
    const { solid, hyper: form } = pair;
    const r4 = layout === 'parallel' ? rotationFromAngles(4, linkedAngles(state.angles)) : null;

    // Le solide tourné, pour la vue extérieure : sommets 3D, profondeur = Z.
    let points: Projected | null = null;
    if (visiblePanes().includes('space')) {
      const count = solid.wireframe.vertexCount;
      const p = transformPoints(r3, solid.wireframe.vertices, count);
      points = { count, positions: Float32Array.from(p), depth: new Float32Array(count) };
      for (let i = 0; i < count; i++) points.depth[i] = p[3 * i + 2];
      space.setSolid(points, solidShape(solid, r3));
    }

    if (slice) {
      const z = state.offsets[0];
      const cut = sliceShape(solid, { rotation: r3, offsets: [z] });
      flat.showSlice(cut, z);
      if (points) space.showSlice(cut, z);
      if (r4) hyper.showSlice(sliceShape(form, { rotation: r4, offsets: [z] }), z);

      const extent = axisExtent(solid, r3, 2);
      dock.setExtent(extent);
      dock.setMessage(
        sweeping || cut.kind !== 'empty'
          ? null
          : `Le plan passe ${z > extent[1] ? 'au-dessus' : 'en dessous'} : il ne touche pas la forme.`,
      );
    } else {
      const options = { mode: state.mode, viewDistance: state.viewDistance };
      const image = projectShape(solid, r3, options);
      flat.showProjection(image);
      if (points) space.showProjection(points, image, state.mode, state.viewDistance);
      if (r4) hyper.showProjection(projectShape(form, r4, options));
    }
    syncCaptions(r3);
  }

  const observer = new ResizeObserver(() => {
    if (active) ctx.layoutPanes();
  });
  observer.observe(stage);
  for (const v of Object.values(views)) observer.observe(v.view);

  setSweep(sweeping);
  setPair('hypercube');
  syncControls();

  return {
    element: root,
    setActive(on) {
      active = on;
      root.hidden = !on;
      if (on) applyLayout();
      else ctx.setPanes(null);
    },
    frame,
  };
}
