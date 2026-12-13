/**
 * Fond : dégradé radial pétrole par shader plein écran, avec tramage anti-banding.
 * Triangle plein écran en coordonnées d'écran, tracé en premier, sans test de profondeur.
 */
import * as THREE from 'three';
import { PALETTE } from './materials';

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
uniform vec3 uDeep;
uniform vec3 uLight;
uniform vec2 uCenter;
uniform vec2 uRes;
uniform vec4 uRect;
varying vec2 vUv;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec2 d = (uRect.xy + vUv * uRect.zw - uCenter) * vec2(uRes.x / uRes.y, 1.0);
  float t = smoothstep(0.0, 1.05, length(d));
  vec3 col = mix(uLight, uDeep, t);
  // Tramage triangulaire d'amplitude ±1 niveau 8 bits, appliqué en sRGB approché.
  vec3 srgb = pow(max(col, vec3(0.0)), vec3(1.0 / 2.2));
  float n = hash(gl_FragCoord.xy) + hash(gl_FragCoord.xy + 17.0) - 1.0;
  srgb += n / 255.0;
  gl_FragColor = vec4(pow(max(srgb, vec3(0.0)), vec3(2.2)), 1.0);
}
`;

export class Background {
  readonly mesh: THREE.Mesh;
  private readonly geometry = new THREE.BufferGeometry();
  private readonly material: THREE.ShaderMaterial;

  constructor() {
    this.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.material = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uDeep: { value: new THREE.Color(PALETTE.bgDeep) },
        uLight: { value: new THREE.Color(PALETTE.bgLight) },
        uCenter: { value: new THREE.Vector2(0.5, 0.5) },
        uRect: { value: new THREE.Vector4(0, 0, 1, 1) },
        uRes: { value: new THREE.Vector2(1, 1) },
      },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
    });
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;
  }

  /** Centre du dégradé (fraction de l'écran, origine en bas à gauche) et taille du canvas. */
  setLayout(centerX: number, centerY: number, width: number, height: number): void {
    const u = this.material.uniforms;
    (u.uCenter.value as THREE.Vector2).set(centerX, centerY);
    (u.uRes.value as THREE.Vector2).set(width, height);
  }

  /** Part de l'écran couverte (fractions, origine en bas à gauche) : le dégradé reste continu. */
  setRect(x: number, y: number, width: number, height: number): void {
    (this.material.uniforms.uRect.value as THREE.Vector4).set(x, y, width, height);
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
