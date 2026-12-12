/**
 * Couleurs et ressources partagées du rendu.
 * Convention : ana = +W (bleu), kata = −W (orange).
 */
import * as THREE from 'three';

export const ANA_HEX = '#4ea8ff';
export const KATA_HEX = '#ff9a3c';

const ana = new THREE.Color(ANA_HEX);
const kata = new THREE.Color(KATA_HEX);

/** Couleur pour une profondeur W ∈ [−1, 1] (−1 = kata, +1 = ana). */
export function depthColor(depth: number, target: THREE.Color): THREE.Color {
  const t = Number.isFinite(depth) ? Math.min(1, Math.max(0, (depth + 1) / 2)) : 0.5;
  return target.copy(kata).lerp(ana, t);
}

/** Dégradé CSS kata → ana (gauche → droite), pour la légende. */
export function depthGradientCss(): string {
  return `linear-gradient(90deg, ${KATA_HEX}, ${ANA_HEX})`;
}

let dot: THREE.Texture | null = null;

/** Texture de disque (sprites ronds pour les sommets). Partagée, jamais libérée. */
export function dotTexture(): THREE.Texture {
  if (dot) return dot;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
    ctx.fill();
  }
  dot = new THREE.CanvasTexture(canvas);
  dot.colorSpace = THREE.SRGBColorSpace;
  return dot;
}
