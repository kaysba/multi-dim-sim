/**
 * Scène Three.js : renderer, caméra perspective, OrbitControls, fond, axes, post-traitement
 * (rendu multi-échantillonné → halo → tone mapping et sRGB) et boucle.
 * La rotation 3D de la caméra est indépendante des rotations ND.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Background } from './background';
import { PALETTE, sharedUniforms } from './materials';

/** Zones du canvas recouvertes par l'interface (px CSS) : la forme est centrée dans le reste. */
export interface Insets {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface BloomControl {
  readonly enabled: boolean;
  /** Choix de l'utilisateur : définitif, la désactivation automatique ne s'applique plus ensuite. */
  setEnabled(on: boolean): void;
  /** Appelé à chaque changement ; `auto` = désactivé automatiquement (rendu trop lent). */
  onChange(listener: (enabled: boolean, auto: boolean) => void): void;
}

export interface SceneContext {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  readonly bloom: BloomControl;
  /** Centre la forme dans la zone libre (hors panneaux). */
  setInsets(insets: Insets): void;
  /** Lance la boucle ; onFrame reçoit dt (s, borné à MAX_DT) avant chaque rendu. */
  start(onFrame: (dt: number) => void): void;
  dispose(): void;
}

const MAX_DT = 0.1;

/** Réglage du halo : modéré, pour ne pas noyer la géométrie. */
const BLOOM_STRENGTH = 0.38;
const BLOOM_RADIUS = 0.5;
const BLOOM_THRESHOLD = 0.6;

/** Désactivation automatique du halo : moyenne sous 30 i/s pendant deux fenêtres de 2,5 s. */
const FPS_WINDOW_MS = 2500;
const FPS_MIN = 30;
const FPS_WARMUP_MS = 3000;
const FPS_BAD_WINDOWS = 2;

/** Taille (unités monde) à toujours voir dans la plus petite dimension de la zone libre. */
const FIT_EXTENT = 3.7;
const NOMINAL_DISTANCE = 6.5;

export function createScene(container: HTMLElement): SceneContext {
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.setClearColor(PALETTE.bgDeep, 1);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.classList.add('gl-canvas');
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const background = new Background();
  scene.add(background.mesh);

  const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 100);
  camera.position.set(3.6, 2.6, 4.6);
  scene.add(camera);

  // Axes 3D très discrets, accordés à la palette.
  const axesGeometry = new THREE.BufferGeometry();
  axesGeometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([0, 0, 0, 1.45, 0, 0, 0, 0, 0, 0, 1.45, 0, 0, 0, 0, 0, 0, 1.45], 3),
  );
  const axesMaterial = new THREE.LineBasicMaterial({
    color: new THREE.Color(PALETTE.muted),
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
    depthTest: false,
  });
  const axes = new THREE.LineSegments(axesGeometry, axesMaterial);
  axes.renderOrder = -10;
  scene.add(axes);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 1.5;
  controls.maxDistance = 25;
  controls.target.set(0, 0, 0);
  controls.update();

  // Post-traitement : cible multi-échantillonnée en demi-flottant (HDR) pour le halo.
  const size = new THREE.Vector2(1, 1);
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  const renderPass = new RenderPass(scene, camera);
  const bloomPass = new UnrealBloomPass(size.clone(), BLOOM_STRENGTH, BLOOM_RADIUS, BLOOM_THRESHOLD);
  const outputPass = new OutputPass();
  composer.addPass(renderPass);
  composer.addPass(bloomPass);
  composer.addPass(outputPass);

  const insets: Insets = { left: 0, right: 0, top: 0, bottom: 0 };

  const layout = (): void => {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    const pr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(pr);
    composer.setSize(w, h);

    // Zone libre et décalage du centre optique : l'origine se projette au centre de cette zone.
    const freeW = Math.max(64, w - insets.left - insets.right);
    const freeH = Math.max(64, h - insets.top - insets.bottom);
    const cx = insets.left + freeW / 2;
    const cy = insets.top + freeH / 2;

    // Champ vertical : assez large pour que la forme tienne dans la plus petite dimension libre.
    const need = (FIT_EXTENT * h) / (2 * NOMINAL_DISTANCE * Math.min(freeW, freeH));
    const fov = THREE.MathUtils.clamp(2 * Math.atan(need) * THREE.MathUtils.RAD2DEG, 40, 100);
    camera.fov = fov;
    camera.aspect = w / h;
    camera.setViewOffset(w, h, w / 2 - cx, h / 2 - cy, w, h);
    camera.updateProjectionMatrix();

    sharedUniforms.uPxPerUnit.value = (h * pr) / (2 * Math.tan((fov * THREE.MathUtils.DEG2RAD) / 2));
    background.setLayout(cx / w, 1 - cy / h, w, h);
  };
  const observer = new ResizeObserver(layout);
  observer.observe(container);
  layout();

  // ---- Halo : interrupteur utilisateur + désactivation automatique ------------------------
  let bloomOn = true;
  let userChoice = false;
  const listeners: Array<(enabled: boolean, auto: boolean) => void> = [];
  const applyBloom = (on: boolean, auto: boolean): void => {
    if (bloomOn === on) return;
    bloomOn = on;
    bloomPass.enabled = on;
    for (const l of listeners) l(on, auto);
  };
  const bloom: BloomControl = {
    get enabled() {
      return bloomOn;
    },
    setEnabled(on) {
      userChoice = true;
      applyBloom(on, false);
    },
    onChange(listener) {
      listeners.push(listener);
    },
  };

  let windowStart = -1;
  let windowFrames = 0;
  let badWindows = 0;
  let born = -1;
  let slowFrame = false;
  const monitor = (t: number, rawDt: number): void => {
    if (born < 0) born = t;
    if (userChoice || !bloomOn) return;
    if (rawDt > 1000) slowFrame = true; // onglet en arrière-plan : fenêtre invalide
    if (t - born < FPS_WARMUP_MS) return;
    if (windowStart < 0) {
      windowStart = t;
      windowFrames = 0;
      slowFrame = false;
      return;
    }
    windowFrames++;
    const elapsed = t - windowStart;
    if (elapsed < FPS_WINDOW_MS) return;
    const fps = (windowFrames * 1000) / elapsed;
    if (slowFrame) badWindows = 0;
    else badWindows = fps < FPS_MIN ? badWindows + 1 : 0;
    windowStart = t;
    windowFrames = 0;
    slowFrame = false;
    if (badWindows >= FPS_BAD_WINDOWS) applyBloom(false, true);
  };

  let raf = 0;
  let last = -1;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  const start = (onFrame: (dt: number) => void): void => {
    cancelAnimationFrame(raf);
    last = -1;
    const frame = (t: number): void => {
      raf = requestAnimationFrame(frame);
      const rawDt = last < 0 ? 0 : t - last;
      const dt = Math.min(Math.max(rawDt / 1000, 0), MAX_DT);
      last = t;
      monitor(t, rawDt);
      if (!reduceMotion.matches) sharedUniforms.uTime.value += dt;
      try {
        onFrame(dt);
      } catch (err) {
        // Ne jamais tuer la boucle de rendu.
        console.error(err);
      }
      controls.update();
      sharedUniforms.uFocus.value = camera.position.distanceTo(controls.target);
      composer.render(dt);
    };
    raf = requestAnimationFrame(frame);
  };

  const setInsets = (next: Insets): void => {
    if (
      next.left === insets.left &&
      next.right === insets.right &&
      next.top === insets.top &&
      next.bottom === insets.bottom
    ) {
      return;
    }
    Object.assign(insets, next);
    layout();
  };

  const dispose = (): void => {
    cancelAnimationFrame(raf);
    observer.disconnect();
    controls.dispose();
    axesGeometry.dispose();
    axesMaterial.dispose();
    background.dispose();
    bloomPass.dispose();
    outputPass.dispose();
    renderPass.dispose();
    composer.dispose();
    target.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  };

  return { renderer, scene, camera, controls, bloom, setInsets, start, dispose };
}
