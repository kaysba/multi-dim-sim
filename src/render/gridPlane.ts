/**
 * Plan quadrillé : le « monde 2D ». Un carré de lumière très léger, teinté par sa hauteur Z,
 * avec un quadrillage fin qui s'estompe vers les bords.
 */
import * as THREE from 'three';
import { GLSL_W_RAMP, additiveDefaults } from './materials';

const VERTEX = /* glsl */ `
varying vec2 vP;
uniform float uHalf;
void main() {
  vP = position.xy * uHalf;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vP, position.z, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
uniform float uHalf;
uniform float uW;
uniform float uFill;
uniform float uLine;
uniform float uBorder;
varying vec2 vP;
${GLSL_W_RAMP}
float grid(vec2 p) {
  vec2 w = max(fwidth(p), 1e-4);
  vec2 g = abs(fract(p - 0.5) - 0.5) / w;
  vec2 fade = clamp(0.45 / w, 0.0, 1.0);
  return max((1.0 - min(g.x, 1.0)) * fade.x, (1.0 - min(g.y, 1.0)) * fade.y);
}
void main() {
  float r = length(vP) / uHalf;
  float fade = 1.0 - smoothstep(0.35, 1.15, r);
  vec2 d = (vec2(uHalf) - abs(vP)) / max(fwidth(vP), vec2(1e-4));
  float border = 1.0 - smoothstep(0.6, 1.8, min(d.x, d.y));
  float light = uFill * (0.6 + 0.4 * fade) + uLine * grid(vP * 4.0) * fade + uBorder * border;
  gl_FragColor = vec4(wRamp(uW) * light, 1.0);
}
`;

export interface GridPlaneOptions {
  half: number;
  fill: number;
  line: number;
  border: number;
}

export class GridPlane {
  readonly mesh: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;

  constructor(o: GridPlaneOptions) {
    this.material = new THREE.ShaderMaterial({
      ...additiveDefaults(),
      side: THREE.DoubleSide,
      uniforms: {
        uHalf: { value: o.half },
        uW: { value: 0 },
        uFill: { value: o.fill },
        uLine: { value: o.line },
        uBorder: { value: o.border },
      },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -2;
  }

  setHeight(z: number): void {
    this.material.uniforms.uW.value = z;
  }

  setHalf(half: number): void {
    this.material.uniforms.uHalf.value = half;
  }
}
