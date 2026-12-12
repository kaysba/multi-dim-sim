/**
 * Vue projection : fil de fer ND projeté en 3D (fourni par projectShape), coloré selon W.
 * Les buffers sont alloués une fois par forme et mis à jour en place à chaque projection.
 * Hypersphère : son fil de fer est un ensemble de cercles échantillonnés (milliers d'arêtes) ;
 * on n'affiche alors que les lignes (les « sommets » ne sont que des échantillons).
 */
import * as THREE from 'three';
import type { Projected, Shape } from '../math';
import { depthColor, dotTexture } from './materials';

export class ProjectionView {
  readonly group = new THREE.Group();

  private readonly lineMaterial = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.92,
  });
  private readonly pointMaterial = new THREE.PointsMaterial({
    vertexColors: true,
    size: 0.07,
    sizeAttenuation: true,
    map: dotTexture(),
    alphaTest: 0.5,
  });

  private lineGeometry: THREE.BufferGeometry | null = null;
  private pointGeometry: THREE.BufferGeometry | null = null;
  private lines: THREE.LineSegments | null = null;
  private points: THREE.Points | null = null;
  private positionAttr: THREE.BufferAttribute | null = null;
  private colorAttr: THREE.BufferAttribute | null = null;
  private count = 0;
  private showPoints = true;
  private readonly scratch = new THREE.Color();

  constructor() {
    this.group.name = 'projection';
  }

  /** (Ré)alloue les buffers pour le fil de fer de `shape`. */
  setShape(shape: Shape): void {
    this.clear();
    const wf = shape.wireframe;
    this.count = wf.vertexCount;
    this.showPoints = shape.kind === 'polytope';
    // Fil de fer dense (hypersphère, hypercube 7D/8D) : lignes plus légères, points plus petits.
    this.lineMaterial.opacity = wf.edgeCount > 1500 ? 0.6 : wf.edgeCount > 400 ? 0.78 : 0.92;
    this.pointMaterial.size = wf.vertexCount > 120 ? 0.045 : 0.07;

    const positions = new Float32Array(wf.vertexCount * 3);
    const colors = new Float32Array(wf.vertexCount * 3);
    const positionAttr = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage);
    const colorAttr = new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage);

    const lineGeometry = new THREE.BufferGeometry();
    lineGeometry.setAttribute('position', positionAttr);
    lineGeometry.setAttribute('color', colorAttr);
    // Copie des indices (le fil de fer appartient à la forme) ; Uint32 : pas de limite à 65 535 sommets.
    lineGeometry.setIndex(new THREE.BufferAttribute(Uint32Array.from(wf.edges.subarray(0, wf.edgeCount * 2)), 1));

    const pointGeometry = new THREE.BufferGeometry();
    pointGeometry.setAttribute('position', positionAttr);
    pointGeometry.setAttribute('color', colorAttr);

    const lines = new THREE.LineSegments(lineGeometry, this.lineMaterial);
    const points = new THREE.Points(pointGeometry, this.pointMaterial);
    // Les positions changent à chaque frame : pas de bounding sphere à entretenir.
    lines.frustumCulled = false;
    points.frustumCulled = false;
    // Masqués jusqu'à la première projection réussie.
    lines.visible = false;
    points.visible = false;

    this.group.add(lines, points);
    this.lineGeometry = lineGeometry;
    this.pointGeometry = pointGeometry;
    this.lines = lines;
    this.points = points;
    this.positionAttr = positionAttr;
    this.colorAttr = colorAttr;
  }

  /** Copie une projection dans les buffers. */
  update(projected: Projected): void {
    if (!this.positionAttr || !this.colorAttr || !this.lines || !this.points) return;
    const n = Math.min(this.count, projected.count);
    const positions = this.positionAttr.array as Float32Array;
    const colors = this.colorAttr.array as Float32Array;
    positions.set(projected.positions.subarray(0, n * 3));
    const c = this.scratch;
    for (let i = 0; i < n; i++) {
      depthColor(projected.depth[i], c);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    this.positionAttr.needsUpdate = true;
    this.colorAttr.needsUpdate = true;
    this.lines.visible = true;
    this.points.visible = this.showPoints;
  }

  /** Retire et libère les objets de la forme courante. */
  clear(): void {
    if (this.lines) this.group.remove(this.lines);
    if (this.points) this.group.remove(this.points);
    this.lineGeometry?.dispose();
    this.pointGeometry?.dispose();
    this.lineGeometry = this.pointGeometry = null;
    this.lines = null;
    this.points = null;
    this.positionAttr = this.colorAttr = null;
    this.count = 0;
  }

  dispose(): void {
    this.clear();
    this.lineMaterial.dispose();
    this.pointMaterial.dispose();
  }
}
