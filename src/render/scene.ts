/**
 * Scène Three.js : renderer, caméra perspective, OrbitControls, lumières, axes, boucle.
 * La rotation 3D de la caméra est indépendante des rotations ND.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export interface SceneContext {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  /** Lance la boucle ; onFrame reçoit dt (s, borné à MAX_DT) avant chaque rendu. */
  start(onFrame: (dt: number) => void): void;
  dispose(): void;
}

const MAX_DT = 0.1;
const BACKGROUND = 0x0a0d14;

export function createScene(container: HTMLElement): SceneContext {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(BACKGROUND, 1);
  renderer.domElement.classList.add('gl-canvas');
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 100);
  camera.position.set(3.6, 2.6, 4.6);
  scene.add(camera);

  // Éclairage simple qui suit la caméra.
  scene.add(new THREE.AmbientLight(0xffffff, 0.7));
  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(1.5, 2, 3);
  camera.add(key);

  // Axes 3D discrets.
  const axes = new THREE.AxesHelper(1.4);
  const axesMaterial = axes.material as THREE.LineBasicMaterial;
  axesMaterial.transparent = true;
  axesMaterial.opacity = 0.3;
  axesMaterial.depthWrite = false;
  scene.add(axes);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 1.5;
  controls.maxDistance = 25;
  controls.target.set(0, 0, 0);
  controls.update();

  const resize = (): void => {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();

  let raf = 0;
  let last = -1;

  const start = (onFrame: (dt: number) => void): void => {
    cancelAnimationFrame(raf);
    last = -1;
    const frame = (t: number): void => {
      raf = requestAnimationFrame(frame);
      const dt = last < 0 ? 0 : Math.min(Math.max((t - last) / 1000, 0), MAX_DT);
      last = t;
      try {
        onFrame(dt);
      } catch (err) {
        // Ne jamais tuer la boucle de rendu.
        console.error(err);
      }
      controls.update();
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(frame);
  };

  const dispose = (): void => {
    cancelAnimationFrame(raf);
    observer.disconnect();
    controls.dispose();
    axes.geometry.dispose();
    axesMaterial.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  };

  return { renderer, scene, camera, controls, start, dispose };
}
