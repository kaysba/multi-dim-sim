/**
 * Sommets : petites perles lumineuses. THREE.Points dont le fragment shader dessine une sphère
 * éclairée (imposteur), colorée selon W.
 */
import * as THREE from 'three';
import { GLSL_DEPTH_CUE, GLSL_W_RAMP, screenDefaults, sharedUniforms } from './materials';

const VERTEX = /* glsl */ `
uniform float uRadius;
uniform float uMinPx;
uniform float uPxPerUnit;
attribute float aW;
varying float vW;
varying float vCue;
${GLSL_DEPTH_CUE}
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float depth = max(-mv.z, 0.05);
  gl_PointSize = max(uRadius * 2.0 * uPxPerUnit / depth, uMinPx);
  vW = aW;
  vCue = depthCue(mv.z);
}
`;

const FRAGMENT = /* glsl */ `
uniform float uIntensity;
varying float vW;
varying float vCue;
${GLSL_W_RAMP}
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  c.y = -c.y;
  float r2 = dot(c, c);
  if (r2 > 1.0) discard;
  vec3 n = vec3(c, sqrt(1.0 - r2));
  vec3 light = normalize(vec3(-0.45, 0.6, 0.66));
  float diff = max(dot(n, light), 0.0);
  float fres = pow(1.0 - n.z, 2.4);
  float spec = pow(max(dot(reflect(-light, n), vec3(0.0, 0.0, 1.0)), 0.0), 22.0);
  vec3 base = wRamp(vW);
  vec3 col = base * (0.3 + 0.85 * diff + 0.8 * fres) + vec3(1.0, 0.96, 0.9) * spec * 0.7;
  float aa = 1.0 - smoothstep(0.8, 1.0, sqrt(r2));
  gl_FragColor = vec4(min(col * uIntensity * vCue * aa, vec3(0.97)), aa);
}
`;

const INITIAL_CAPACITY = 32;

export class Beads {
  readonly points: THREE.Points;
  private readonly material: THREE.ShaderMaterial;
  private geometry: THREE.BufferGeometry;
  private positionAttr!: THREE.BufferAttribute;
  private wAttr!: THREE.BufferAttribute;
  private capacity = 0;
  private used = 0;

  constructor(radius: number, intensity = 1, minPx = 3) {
    this.material = new THREE.ShaderMaterial({
      ...screenDefaults(),
      uniforms: {
        uPxPerUnit: sharedUniforms.uPxPerUnit,
        uFocus: sharedUniforms.uFocus,
        uRadius: { value: radius },
        uMinPx: { value: minPx },
        uIntensity: { value: intensity },
      },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
    });
    this.geometry = this.allocate(INITIAL_CAPACITY);
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.visible = false;
  }

  setRadius(radius: number): void {
    this.material.uniforms.uRadius.value = radius;
  }

  get count(): number {
    return this.used;
  }

  /** Réserve `count` sommets (réalloue si besoin) et fixe le nombre de sommets dessinés. */
  resize(count: number): void {
    if (count > this.capacity) {
      const old = this.geometry;
      this.geometry = this.allocate(Math.max(count, this.capacity * 2));
      this.points.geometry = this.geometry;
      old.dispose();
    }
    this.used = count;
    this.geometry.setDrawRange(0, count);
    this.points.visible = count > 0;
  }

  get positions(): Float32Array {
    return this.positionAttr.array as Float32Array;
  }
  get depths(): Float32Array {
    return this.wAttr.array as Float32Array;
  }

  commit(): void {
    this.positionAttr.needsUpdate = true;
    this.wAttr.needsUpdate = true;
  }

  fillW(w: number): void {
    this.depths.fill(w, 0, this.used);
    this.wAttr.needsUpdate = true;
  }

  private allocate(capacity: number): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    this.positionAttr = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.wAttr = new THREE.BufferAttribute(new Float32Array(capacity), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.positionAttr);
    g.setAttribute('aW', this.wAttr);
    g.setDrawRange(0, 0);
    this.capacity = capacity;
    return g;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
