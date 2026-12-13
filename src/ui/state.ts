/**
 * État de l'application (vue, angles, vitesses, offsets de coupe, projection, lecture).
 * Aucune géométrie ici : uniquement des nombres réglés par l'interface et l'animation.
 */
import { targetDim, type Plane, type ProjectionMode } from '../math';

export type ViewKind = 'projection' | 'slice';

export const DEG = Math.PI / 180;

/**
 * Distance de vue : l'effet de perspective dépend du rapport d / minViewDistance(n). Défaut :
 * 2 × le minimum (3 en 4D), maximum du curseur : 4 × le minimum. Au changement de dimension,
 * ce rapport est conservé.
 */
export const VIEW_DISTANCE_MIN = 1.5;
export const VIEW_RATIO_DEFAULT = 2;
export const VIEW_RATIO_MAX = 4;
export const VIEW_DISTANCE_DEFAULT = VIEW_RATIO_DEFAULT * VIEW_DISTANCE_MIN;

/** Vrai si l'utilisateur demande moins de mouvement : pas de lecture automatique. */
export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Bornes des sliders, en degrés et degrés par seconde. */
export const ANGLE_LIMIT_DEG = 180;
export const SPEED_LIMIT_DEG = 90;

/** Préréglage : animation lente dans XW et YW (vitesses en °/s). */
const PRESET_SPEEDS_DEG: ReadonlyArray<{ plane: Plane; speed: number }> = [
  { plane: [0, 3], speed: 14 },
  { plane: [1, 3], speed: 9 },
];

export interface DirtyFlags {
  /** Les angles ont changé : R doit être recalculée (ce qui invalide projection et coupe). */
  rotation: boolean;
  /** Mode ou distance de projection changés, ou nouvelle R. */
  projection: boolean;
  /** Offsets de coupe changés, ou nouvelle R. */
  slice: boolean;
}

export interface AppState {
  view: ViewKind;
  mode: ProjectionMode;
  viewDistance: number;
  /** Minimum sûr de la distance de vue pour la dimension courante (minViewDistance). */
  viewDistanceMin: number;
  /** Maximum du curseur de distance de vue (4 × le minimum). */
  viewDistanceMax: number;
  playing: boolean;
  /** Dimension de la forme courante (0 tant qu'aucune forme n'est chargée). */
  dim: number;
  /** Plans de rotation, dans l'ordre de rotationPlanes(dim). */
  planes: readonly Plane[];
  /** Un angle par plan, en radians, dans [−π, π). */
  angles: Float64Array;
  /** Une vitesse par plan, en rad/s. */
  speeds: Float64Array;
  /** Position de l'espace de coupe sur les axes 3..dim-1, ou sur Z en 3D. */
  offsets: Float64Array;
  dirty: DirtyFlags;
}

export function createState(): AppState {
  return {
    view: 'projection',
    mode: 'perspective',
    viewDistance: VIEW_DISTANCE_DEFAULT,
    viewDistanceMin: VIEW_DISTANCE_MIN,
    viewDistanceMax: VIEW_RATIO_MAX * VIEW_DISTANCE_MIN,
    playing: !prefersReducedMotion(),
    dim: 0,
    planes: [],
    angles: new Float64Array(0),
    speeds: new Float64Array(0),
    offsets: new Float64Array(0),
    dirty: { rotation: true, projection: true, slice: true },
  };
}

/** Vitesses du préréglage pour une liste de plans (rad/s). */
export function presetSpeeds(planes: readonly Plane[]): Float64Array {
  const speeds = new Float64Array(planes.length);
  // En 3D (trois plans), les mêmes vitesses une dimension plus bas : XZ et YZ.
  const shift = planes.length === 3 ? 1 : 0;
  planes.forEach((p, k) => {
    const preset = PRESET_SPEEDS_DEG.find((s) => s.plane[0] === p[0] && s.plane[1] === p[1] + shift);
    if (preset) speeds[k] = preset.speed * DEG;
  });
  return speeds;
}

/**
 * Redimensionne l'état pour une nouvelle forme de dimension `dim`.
 * Si la dimension ne change pas (changement de forme à dimension égale), angles, vitesses
 * et offsets sont conservés.
 */
export function configureState(state: AppState, dim: number, planes: readonly Plane[]): void {
  const keep = dim === state.dim && planes.length === state.angles.length;
  state.dim = dim;
  state.planes = planes;
  if (!keep) {
    state.angles = new Float64Array(planes.length);
    state.speeds = presetSpeeds(planes);
    state.offsets = new Float64Array(Math.max(0, dim - targetDim(dim)));
  }
  invalidateAll(state);
}

/**
 * Fixe le minimum de la distance de vue (le maximum vaut 4 × le minimum) en conservant le
 * rapport d / minimum : la perspective garde le même aspect d'une dimension à l'autre.
 */
export function setViewDistanceMin(state: AppState, min: number): void {
  const safe = Number.isFinite(min) ? Math.max(VIEW_DISTANCE_MIN, min) : VIEW_DISTANCE_MIN;
  const ratio = state.viewDistance / state.viewDistanceMin;
  state.viewDistanceMin = safe;
  state.viewDistanceMax = VIEW_RATIO_MAX * safe;
  const wanted = Number.isFinite(ratio) && ratio > 0 ? ratio * safe : VIEW_RATIO_DEFAULT * safe;
  const next = Math.min(state.viewDistanceMax, Math.max(safe, wanted));
  if (next !== state.viewDistance) {
    state.viewDistance = next;
    state.dirty.projection = true;
  }
}

/** « Recentrer » : tous les offsets de coupe à 0. */
export function recenterOffsets(state: AppState): void {
  state.offsets.fill(0);
  state.dirty.slice = true;
}

/** « Tout arrêter » : toutes les vitesses à 0 (les angles restent en place). */
export function stopAllSpeeds(state: AppState): void {
  state.speeds.fill(0);
}

/**
 * « Rotation aléatoire » : vitesses douces (6 à 18 °/s, entières, signe aléatoire) sur 2 à 4
 * plans, dont au moins un plan vers W (XW, YW ou ZW). Les autres vitesses passent à 0.
 */
export function randomSpeeds(state: AppState, rand: () => number = Math.random): void {
  const planes = state.planes;
  const speeds = new Float64Array(planes.length);
  const pick = (k: number): void => {
    const magnitude = 6 + Math.floor(rand() * 13);
    speeds[k] = (rand() < 0.5 ? -1 : 1) * magnitude * DEG;
  };
  const toW: number[] = [];
  const others: number[] = [];
  planes.forEach((p, k) => (p[1] === 3 && p[0] < 3 ? toW : others).push(k));
  if (toW.length > 0) pick(toW[Math.floor(rand() * toW.length)]);
  // Mélange partiel de Fisher-Yates sur les autres plans (privilégie la variété).
  const extra = Math.min(others.length, 1 + Math.floor(rand() * 3));
  for (let i = 0; i < extra; i++) {
    const j = i + Math.floor(rand() * (others.length - i));
    [others[i], others[j]] = [others[j], others[i]];
    pick(others[i]);
  }
  state.speeds = speeds;
}

/** « Réinitialiser » : angles et offsets à zéro, vitesses du préréglage. */
export function resetMotion(state: AppState): void {
  state.angles.fill(0);
  state.offsets.fill(0);
  state.speeds = presetSpeeds(state.planes);
  invalidateAll(state);
}

export function invalidateAll(state: AppState): void {
  state.dirty.rotation = true;
  state.dirty.projection = true;
  state.dirty.slice = true;
}

/** Ramène un angle dans [−π, π). */
export function wrapAngle(a: number): number {
  const twoPi = 2 * Math.PI;
  return a - twoPi * Math.floor((a + Math.PI) / twoPi);
}

/**
 * Avance l'animation de dt secondes. Renvoie true si au moins un angle a changé.
 */
export function advance(state: AppState, dt: number): boolean {
  if (!state.playing || dt <= 0) return false;
  let changed = false;
  for (let k = 0; k < state.angles.length; k++) {
    const w = state.speeds[k];
    if (w !== 0) {
      state.angles[k] = wrapAngle(state.angles[k] + w * dt);
      changed = true;
    }
  }
  if (changed) state.dirty.rotation = true;
  return changed;
}
