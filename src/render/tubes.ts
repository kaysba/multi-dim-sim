/**
 * Arêtes en tubes lumineux : une instance par arête (InstancedBufferGeometry).
 *
 * Chaque instance porte ses deux extrémités 3D et leur profondeur W (deux vec4 mis à jour en
 * place). Le vertex shader oriente un ruban face à la caméra le long de l'arête ; le fragment
 * shader dessine un capsule (cylindre à bouts ronds) : liseré de Fresnel, cœur lumineux, couleur
 * interpolée selon W le long de l'arête. Une arête de longueur nulle devient un disque.
 */
import * as THREE from 'three';
import { GLSL_DEPTH_CUE, GLSL_W_RAMP, screenDefaults, sharedUniforms } from './materials';

export interface TubeStyle {
  /** Rayon du tube, en unités monde (circonrayon de la forme = 1). */
  radius: number;
  /** Largeur minimale à l'écran (px du tampon de dessin) : en dessous, l'intensité baisse. */
  minPx: number;
  /** Facteur de luminosité global. */
  intensity: number;
}

const VERTEX = /* glsl */ `
uniform float uRadius;
uniform float uMinPx;
uniform float uPxPerUnit;
attribute vec4 aA;
attribute vec4 aB;
varying float vS;
varying float vB;
varying float vLen;
varying float vR;
varying float vW;
varying float vFade;
varying float vCue;
${GLSL_DEPTH_CUE}
void main() {
  vec2 corner = position.xy;
  vec3 a = (modelViewMatrix * vec4(aA.xyz, 1.0)).xyz;
  vec3 b = (modelViewMatrix * vec4(aB.xyz, 1.0)).xyz;
  vec3 d = b - a;
  float len = length(d);
  bool degenerate = len < 1e-5;
  vec3 dir = degenerate ? vec3(1.0, 0.0, 0.0) : d / len;
  vec3 mid = 0.5 * (a + b);
  float depthMid = max(-mid.z, 0.05);
  float rMin = uMinPx * depthMid / uPxPerUnit;
  float r = max(uRadius, rMin);
  float s = mix(-r, len + r, corner.x);
  vec3 p = a + dir * s;
  vec3 side = cross(dir, normalize(p));
  float sl = length(side);
  side = sl > 1e-4 ? side / sl : vec3(0.0, 1.0, 0.0);
  vec3 pos = p + side * corner.y * r;
  gl_Position = projectionMatrix * vec4(pos, 1.0);
  vS = s;
  vB = corner.y * r;
  vLen = len;
  vR = r;
  float t = degenerate ? 0.5 : clamp(s / len, 0.0, 1.0);
  vW = mix(aA.w, aB.w, t);
  vFade = uRadius / r;
  vCue = depthCue(mid.z);
}
`;

const FRAGMENT = /* glsl */ `
uniform float uIntensity;
varying float vS;
varying float vB;
varying float vLen;
varying float vR;
varying float vW;
varying float vFade;
varying float vCue;
${GLSL_W_RAMP}
void main() {
  float ds = vS - clamp(vS, 0.0, vLen);
  float d = length(vec2(ds, vB)) / vR;
  if (d >= 1.0) discard;
  float nz = sqrt(1.0 - d * d);
  vec3 base = wRamp(vW);
  float rim = pow(1.0 - nz, 2.0);
  float core = pow(nz, 9.0);
  vec3 hot = mix(base, vec3(1.0, 0.94, 0.86), 0.22);
  vec3 col = base * (0.45 + 1.0 * rim) + hot * core * 0.6;
  float aa = 1.0 - smoothstep(0.78, 1.0, d);
  gl_FragColor = vec4(min(col * uIntensity * vCue * vFade * aa, vec3(0.97)), aa);
}
`;

const INITIAL_CAPACITY = 64;

export class EdgeTubes {
  readonly mesh: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;
  private geometry: THREE.InstancedBufferGeometry;
  private attrA!: THREE.InstancedBufferAttribute;
  private attrB!: THREE.InstancedBufferAttribute;
  private capacity = 0;
  private used = 0;

  constructor(style: TubeStyle) {
    this.material = new THREE.ShaderMaterial({
      ...screenDefaults(),
      side: THREE.DoubleSide,
      uniforms: {
        uPxPerUnit: sharedUniforms.uPxPerUnit,
        uFocus: sharedUniforms.uFocus,
        uRadius: { value: style.radius },
        uMinPx: { value: style.minPx },
        uIntensity: { value: style.intensity },
      },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
    });
    this.geometry = this.allocate(INITIAL_CAPACITY);
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  setStyle(style: Partial<TubeStyle>): void {
    const u = this.material.uniforms;
    if (style.radius !== undefined) u.uRadius.value = style.radius;
    if (style.minPx !== undefined) u.uMinPx.value = style.minPx;
    if (style.intensity !== undefined) u.uIntensity.value = style.intensity;
  }

  /** Nombre d'instances affichées. */
  get count(): number {
    return this.used;
  }

  /** Réserve `count` instances (réalloue si besoin) et fixe le nombre d'instances affichées. */
  resize(count: number): void {
    if (count > this.capacity) {
      const old = this.geometry;
      this.geometry = this.allocate(Math.max(count, this.capacity * 2));
      this.mesh.geometry = this.geometry;
      old.dispose();
    }
    this.used = count;
    this.geometry.instanceCount = count;
    this.mesh.visible = count > 0;
  }

  /** Tampons bruts (4 floats par instance : xyz + W), à remplir puis `commit()`. */
  get dataA(): Float32Array {
    return this.attrA.array as Float32Array;
  }
  get dataB(): Float32Array {
    return this.attrB.array as Float32Array;
  }

  commit(): void {
    this.attrA.needsUpdate = true;
    this.attrB.needsUpdate = true;
  }

  /** Fixe la profondeur W de toutes les extrémités (coupe : W constant). */
  fillW(w: number): void {
    const a = this.dataA;
    const b = this.dataB;
    for (let i = 0; i < this.used; i++) {
      a[i * 4 + 3] = w;
      b[i * 4 + 3] = w;
    }
    this.commit();
  }

  private allocate(capacity: number): THREE.InstancedBufferGeometry {
    const g = new THREE.InstancedBufferGeometry();
    // Quad unité : x = position le long de l'arête (0 | 1), y = côté (−1 | 1).
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 0, 1, 0, 1, -1, 0, 1, 1, 0]), 3));
    g.setIndex([0, 2, 1, 1, 2, 3]);
    this.attrA = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.attrB = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aA', this.attrA);
    g.setAttribute('aB', this.attrB);
    g.instanceCount = 0;
    this.capacity = capacity;
    return g;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
