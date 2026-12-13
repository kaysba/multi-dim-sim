/**
 * Film de savon : matière de la coupe (facettes des polytopes et sphère de coupe).
 *
 * Interférence en couche mince (couleur qui varie avec l'angle de vue et une épaisseur douce
 * dépendant de la position), Fresnel marqué, intérieur translucide, faces avant et arrière
 * distinctes. La teinte d'ensemble reste dominée par la couleur de W (uniform uW).
 * Matériau additif : aucun tri nécessaire, double face.
 */
import * as THREE from 'three';
import { GLSL_DEPTH_CUE, GLSL_W_RAMP, additiveDefaults, sharedUniforms } from './materials';

const VERTEX = /* glsl */ `
uniform float uW;
uniform float uByZ;
varying float vW;
varying vec3 vView;
varying vec3 vWorld;
#ifdef SMOOTH
varying vec3 vNormal;
#endif
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vView = mv.xyz;
  vW = uW + uByZ * position.z;
  vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
#ifdef SMOOTH
  vNormal = normalMatrix * normal;
#endif
  gl_Position = projectionMatrix * mv;
}
`;

const FRAGMENT = /* glsl */ `
varying float vW;
uniform float uTime;
uniform float uIntensity;
uniform float uBody;
varying vec3 vView;
varying vec3 vWorld;
#ifdef SMOOTH
varying vec3 vNormal;
#endif
${GLSL_W_RAMP}
${GLSL_DEPTH_CUE}

void main() {
  vec3 V = normalize(-vView);
#ifdef SMOOTH
  vec3 N = normalize(vNormal);
#else
  vec3 N = normalize(cross(dFdx(vView), dFdy(vView)));
#endif
  bool front = gl_FrontFacing;
  float ndv = dot(N, V);
  if (ndv < 0.0) { N = -N; ndv = -ndv; }
  ndv = clamp(ndv, 0.0, 1.0);

  // Épaisseur (nm) : champ doux de la position, qui dérive lentement.
  vec3 q = vWorld * vec3(2.3, 2.9, 2.0) + uTime * vec3(0.09, 0.06, -0.07);
  float thick = 330.0 + 120.0 * sin(q.x + 1.6 * sin(q.y * 0.9 + q.z)) + 85.0 * sin(q.y * 1.4 - q.z * 0.8 + 1.2);
  thick += front ? 0.0 : 70.0;

  // Interférence : phase = 4 pi n e cos(theta_t) / lambda, par canal.
  const float n = 1.33;
  float cosT = sqrt(max(1.0 - (1.0 - ndv * ndv) / (n * n), 0.0));
  vec3 lambda = vec3(640.0, 530.0, 450.0);
  vec3 phase = 12.5664 * n * thick * cosT / lambda;
  vec3 film = 0.5 - 0.5 * cos(phase);
  float luma = dot(film, vec3(0.34, 0.45, 0.21));

  // Fresnel (Schlick) : le film réfléchit surtout en incidence rasante.
  float fres = 0.06 + 0.94 * pow(1.0 - ndv, 3.5);

  vec3 w = wRamp(vW);
  // Réflexion colorée par W ; l'interférence module la luminance et décale légèrement la teinte.
  vec3 refl = w * (0.45 + 1.1 * luma) + (film - luma) * 0.32 * mix(w, vec3(1.0), 0.35);
  refl = max(refl, vec3(0.0));

  // Reflets doux de deux lumières de studio.
  vec3 R = reflect(-V, N);
  float s1 = pow(max(dot(R, normalize(vec3(-0.4, 0.7, 0.6))), 0.0), 40.0);
  float s2 = pow(max(dot(R, normalize(vec3(0.6, -0.3, 0.5))), 0.0), 24.0);
  vec3 spec = mix(vec3(1.0, 0.95, 0.88), w, 0.25) * (s1 * 0.9 + s2 * 0.35);

  float body = uBody;                       // intérieur translucide
  float sideTint = front ? 1.0 : 0.78;      // face arrière un peu plus sombre
  vec3 col = (w * body + refl * (0.12 + 1.15 * fres) * sideTint + spec * (0.4 + fres)) * uIntensity;
  col *= depthCue(vView.z);
  gl_FragColor = vec4(col, 1.0);
}
`;

export interface FilmOptions {
  smooth: boolean;
  intensity?: number;
  /** Part de couleur unie (W) ; plus forte pour une coupe plate, vue de face. */
  body?: number;
  /** Couleur selon la coordonnée z locale (solide 3D) au lieu d'une teinte uniforme. */
  byHeight?: boolean;
}

/** Crée un matériau de film. `smooth` : normales du maillage (sphère) ; sinon facettes (dérivées). */
export function createFilmMaterial(options: FilmOptions): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    ...additiveDefaults(),
    side: THREE.DoubleSide,
    defines: options.smooth ? { SMOOTH: '' } : {},
    uniforms: {
      uTime: sharedUniforms.uTime,
      uFocus: sharedUniforms.uFocus,
      uW: { value: 0 },
      uByZ: { value: options.byHeight ? 1 : 0 },
      uBody: { value: options.body ?? 0.07 },
      uIntensity: { value: options.intensity ?? 0.68 },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
  });
}
