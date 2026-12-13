/**
 * Vue projection : fil de fer ND projeté en 3D (fourni par projectShape). Arêtes en tubes
 * lumineux (une instance par arête), sommets en perles ; tout est coloré selon W.
 * Les buffers sont alloués une fois par forme et mis à jour en place à chaque projection.
 * Hypersphère : son fil de fer est un ensemble de cercles échantillonnés (milliers d'arêtes) ;
 * on n'affiche alors que de fins traits légers (les « sommets » ne sont que des échantillons).
 */
import * as THREE from 'three';
import type { Projected, Shape } from '../math';
import { Beads } from './beads';
import { EdgeTubes } from './tubes';

interface Density {
  radius: number;
  intensity: number;
  bead: number;
}

/** Épaisseur et luminosité des arêtes selon leur nombre (plus fin quand il y en a beaucoup). */
function densityFor(edgeCount: number, vertexCount: number): Density {
  const bead = vertexCount > 120 ? 0.017 : vertexCount > 40 ? 0.02 : 0.026;
  if (edgeCount > 2000) return { radius: 0.0035, intensity: 0.8, bead };
  if (edgeCount > 700) return { radius: 0.0055, intensity: 0.8, bead };
  if (edgeCount > 200) return { radius: 0.007, intensity: 0.85, bead };
  return { radius: 0.0125, intensity: 0.9, bead };
}

export class ProjectionView {
  readonly group = new THREE.Group();

  private readonly tubes = new EdgeTubes({ radius: 0.012, minPx: 1.1, intensity: 1 });
  private readonly beads = new Beads(0.03, 1);
  private edges = new Uint32Array(0);
  private edgeCount = 0;
  private count = 0;
  private showBeads = true;

  constructor() {
    this.group.name = 'projection';
    this.group.add(this.tubes.mesh, this.beads.points);
    this.tubes.mesh.renderOrder = 2;
    this.beads.points.renderOrder = 3;
  }

  /** (Ré)alloue les buffers pour le fil de fer de `shape`. */
  setShape(shape: Shape): void {
    this.clear();
    const wf = shape.wireframe;
    this.count = wf.vertexCount;
    this.edgeCount = wf.edgeCount;
    // Copie des indices (le fil de fer appartient à la forme).
    this.edges = Uint32Array.from(wf.edges.subarray(0, wf.edgeCount * 2));
    this.showBeads = shape.kind === 'polytope';

    const density = densityFor(wf.edgeCount, wf.vertexCount);
    this.tubes.setStyle({ radius: density.radius, intensity: density.intensity });
    this.beads.setRadius(density.bead);

    this.tubes.resize(this.edgeCount);
    this.tubes.mesh.visible = false; // masqué jusqu'à la première projection réussie
    this.beads.resize(this.showBeads ? this.count : 0);
    this.beads.points.visible = false;
  }

  /** Copie une projection dans les buffers. */
  update(projected: Projected): void {
    if (this.count === 0) return;
    const n = Math.min(this.count, projected.count);
    const pos = projected.positions;
    const depth = projected.depth;

    const a = this.tubes.dataA;
    const b = this.tubes.dataB;
    const edges = this.edges;
    for (let e = 0; e < this.edgeCount; e++) {
      const i = edges[e * 2];
      const j = edges[e * 2 + 1];
      if (i >= n || j >= n) continue;
      const o = e * 4;
      a[o] = pos[i * 3];
      a[o + 1] = pos[i * 3 + 1];
      a[o + 2] = pos[i * 3 + 2];
      a[o + 3] = depth[i];
      b[o] = pos[j * 3];
      b[o + 1] = pos[j * 3 + 1];
      b[o + 2] = pos[j * 3 + 2];
      b[o + 3] = depth[j];
    }
    this.tubes.commit();
    this.tubes.mesh.visible = this.edgeCount > 0;

    if (this.showBeads) {
      this.beads.positions.set(pos.subarray(0, n * 3));
      this.beads.depths.set(depth.subarray(0, n));
      this.beads.commit();
      this.beads.points.visible = true;
    }
  }

  /** Masque la forme courante (les buffers sont réutilisés par setShape). */
  clear(): void {
    this.tubes.mesh.visible = false;
    this.beads.points.visible = false;
    this.edges = new Uint32Array(0);
    this.edgeCount = 0;
    this.count = 0;
  }

  dispose(): void {
    this.tubes.dispose();
    this.beads.dispose();
  }
}
