/**
 * État de l'application (vue, angles, vitesses, offsets de coupe, projection, lecture).
 * Aucune géométrie ici : uniquement des nombres réglés par l'interface et l'animation.
 */
import type { Plane, ProjectionMode } from '../math';

export type ViewKind = 'projection' | 'slice';

export const DEG = Math.PI / 180;

export const VIEW_DISTANCE_MIN = 1.5;
export const VIEW_DISTANCE_MAX = 6;
export const VIEW_DISTANCE_DEFAULT = 3;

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
  playing: boolean;
  /** Dimension de la forme courante (0 tant qu'aucune forme n'est chargée). */
  dim: number;
  /** Plans de rotation, dans l'ordre de rotationPlanes(dim). */
  planes: readonly Plane[];
  /** Un angle par plan, en radians, dans [−π, π). */
  angles: Float64Array;
  /** Une vitesse par plan, en rad/s. */
  speeds: Float64Array;
  /** Position de l'espace de coupe sur les axes 3..dim-1 (longueur dim − 3). */
  offsets: Float64Array;
  dirty: DirtyFlags;
}

export function createState(): AppState {
  return {
    view: 'projection',
    mode: 'perspective',
    viewDistance: VIEW_DISTANCE_DEFAULT,
    playing: true,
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
  planes.forEach((p, k) => {
    const preset = PRESET_SPEEDS_DEG.find((s) => s.plane[0] === p[0] && s.plane[1] === p[1]);
    if (preset) speeds[k] = preset.speed * DEG;
  });
  return speeds;
}

/** Redimensionne l'état pour une nouvelle forme de dimension `dim`. */
export function configureState(state: AppState, dim: number, planes: readonly Plane[]): void {
  state.dim = dim;
  state.planes = planes;
  state.angles = new Float64Array(planes.length);
  state.speeds = presetSpeeds(planes);
  state.offsets = new Float64Array(Math.max(0, dim - 3));
  invalidateAll(state);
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
