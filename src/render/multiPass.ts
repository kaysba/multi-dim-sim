/**
 * Passe de rendu à plusieurs vues : dessine le fond plein cadre, puis chaque zone dans son
 * rectangle du tampon HDR. Le halo et le tone mapping s'appliquent ensuite à l'image entière.
 */
import * as THREE from 'three';
import { Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { sharedUniforms } from './materials';

export interface PassView {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  /** Rectangle dans le tampon (px, origine en bas à gauche). */
  readonly rect: THREE.Vector4;
  pxPerUnit: number;
  focus: number;
}

export class MultiPass extends Pass {
  views: readonly PassView[] = [];

  constructor(private readonly backdrop: THREE.Scene) {
    super();
    this.needsSwap = false;
  }

  private readonly dummy = new THREE.Camera();

  override render(
    renderer: THREE.WebGLRenderer,
    _write: THREE.WebGLRenderTarget,
    target: THREE.WebGLRenderTarget,
  ): void {
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(this.backdrop, this.dummy);

    target.scissorTest = true;
    for (const view of this.views) {
      if (view.rect.z < 1 || view.rect.w < 1) continue;
      target.viewport.copy(view.rect);
      target.scissor.copy(view.rect);
      sharedUniforms.uPxPerUnit.value = view.pxPerUnit;
      sharedUniforms.uFocus.value = view.focus;
      renderer.setRenderTarget(target);
      renderer.render(view.scene, view.camera);
    }
    target.scissorTest = false;
    target.viewport.set(0, 0, target.width, target.height);
    target.scissor.set(0, 0, target.width, target.height);
    renderer.setRenderTarget(target);
    renderer.autoClear = autoClear;
  }
}
