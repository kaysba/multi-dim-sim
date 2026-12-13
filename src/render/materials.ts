/**
 * Palette et ressources partagées du rendu : la coordonnée W est une matière lumineuse.
 *
 * Source unique des couleurs : le dégradé kata (−W, cuivre) → W = 0 (ivoire) → ana (+W, glace)
 * sert aux shaders (rampe GLSL générée ici), à la légende et au rail du slider W (CSS).
 */
import * as THREE from 'three';

export const PALETTE = {
  kata: '#FF7A45',
  mid: '#F6E7D8',
  ana: '#49D3FF',
  bgDeep: '#03151B',
  bgLight: '#0A3038',
  text: '#EAF3F1',
  muted: '#8FB0B0',
} as const;

/**
 * Gain appliqué à W avant la rampe : les sommets d'un tesseract sont à W = ±0,5, qui resterait
 * à mi-chemin de la teinte pleine sans cette dilatation.
 */
export const W_GAIN = 1.4;

const kata = new THREE.Color(PALETTE.kata);
const mid = new THREE.Color(PALETTE.mid);
const ana = new THREE.Color(PALETTE.ana);

/** Couleur (espace de travail linéaire) pour une profondeur W ∈ [−1, 1] (−1 = kata, +1 = ana). */
export function depthColor(depth: number, target: THREE.Color): THREE.Color {
  const raw = Number.isFinite(depth) ? depth * W_GAIN : 0;
  const t = Math.min(1, Math.max(-1, raw));
  return target.copy(mid).lerp(t < 0 ? kata : ana, Math.abs(t));
}

/** Dégradé CSS kata → ivoire → ana (gauche → droite) : légende et rail du slider W. */
export function depthGradientCss(): string {
  return `linear-gradient(90deg, ${PALETTE.kata}, ${PALETTE.mid}, ${PALETTE.ana})`;
}

const g = (v: number): string => v.toFixed(5);
const vec3 = (c: THREE.Color): string => `vec3(${g(c.r)}, ${g(c.g)}, ${g(c.b)})`;

/** Fonction GLSL `vec3 wRamp(float w)` : même rampe que depthColor, en linéaire. */
export const GLSL_W_RAMP = /* glsl */ `
const vec3 W_KATA = ${vec3(kata)};
const vec3 W_MID = ${vec3(mid)};
const vec3 W_ANA = ${vec3(ana)};
vec3 wRamp(float w) {
  float t = clamp(w * ${W_GAIN.toFixed(3)}, -1.0, 1.0);
  return mix(W_MID, t < 0.0 ? W_KATA : W_ANA, abs(t));
}
`;

/** Uniforms partagés par référence entre tous les matériaux du rendu. */
export const sharedUniforms = {
  /** Temps d'animation des films (s), figé si l'utilisateur demande moins de mouvement. */
  uTime: { value: 0 },
  /** Distance caméra → cible : sert à l'atténuation de profondeur. */
  uFocus: { value: 6.5 },
  /** Pixels (du tampon de dessin) par unité monde à distance 1. */
  uPxPerUnit: { value: 800 },
};

/** Atténuation de profondeur : les parties lointaines un peu plus sombres. */
export const GLSL_DEPTH_CUE = /* glsl */ `
uniform float uFocus;
float depthCue(float viewZ) {
  return 1.0 - 0.2 * clamp((-viewZ - uFocus) / 1.6, -1.0, 1.0);
}
`;

/**
 * Mélange « écran » (src + dst·(1 − src), couleur prémultipliée par l'alpha) : les arêtes qui se
 * superposent s'éclaircissent sans brûler en blanc. La couleur sortie doit rester < 1.
 */
export function screenDefaults(): Partial<THREE.ShaderMaterialParameters> {
  return {
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcColorFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  };
}

/** Matériaux additifs : aucune écriture de profondeur, ordre de tracé sans importance. */
export function additiveDefaults(): Partial<THREE.ShaderMaterialParameters> {
  return {
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
  };
}
