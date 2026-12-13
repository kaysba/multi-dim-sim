/**
 * Les trois mondes de l'onglet Analogie :
 * - FlatWorld  : le plan vu de face, tout ce qui existe pour un habitant de la 2D ;
 * - SpaceWorld : le solide 3D, le plan qui le traverse (coupe) ou reçoit son ombre (projection) ;
 * - HyperWorld : la forme 4D, coupée ou projetée dans notre espace.
 * Aucune géométrie calculée ici, sauf la mise en place de l'œil et de ses rayons.
 */
import * as THREE from 'three';
import type { Projected, ProjectionMode, Shape, Slice3D } from '../math';
import { Beads } from './beads';
import { GridPlane } from './gridPlane';
import { ProjectionView } from './projectionView';
import { SliceView } from './sliceView';
import { EdgeTubes } from './tubes';

export interface World {
  readonly scene: THREE.Scene;
  /** Position initiale de la caméra et point visé. */
  readonly eye: THREE.Vector3;
  readonly target: THREE.Vector3;
}

export class FlatWorld implements World {
  readonly scene = new THREE.Scene();
  readonly eye = new THREE.Vector3(0, 0, 8);
  readonly target = new THREE.Vector3();
  private readonly plane = new GridPlane({ half: 4, fill: 0.012, line: 0.07, border: 0 });
  private readonly slice = new SliceView({ ghost: false, filmIntensity: 0.9, filmBody: 0.3 });
  private readonly projection = new ProjectionView();

  constructor() {
    this.scene.add(this.plane.mesh, this.slice.group, this.projection.group);
  }

  setShape(shape: Shape): void {
    this.projection.setShape(shape);
    this.slice.hideAll();
  }

  showSlice(slice: Slice3D, z: number): void {
    this.setMode(true);
    this.plane.setHeight(z);
    this.slice.setTint(z);
    this.slice.update(slice);
  }

  showProjection(projected: Projected): void {
    this.setMode(false);
    this.plane.setHeight(0);
    this.projection.update(projected);
  }

  private setMode(slice: boolean): void {
    this.slice.group.visible = slice;
    this.projection.group.visible = !slice;
  }
}

/** Hauteur du plan qui reçoit l'ombre : sous le solide (circonrayon ≤ 1). */
const SCREEN_Z = -1.3;
/** Hauteur d'où partent les rayons parallèles (projection orthographique). */
const PARALLEL_TOP = 1.5;
const SPHERE_RAYS = 12;

export class SpaceWorld implements World {
  readonly scene = new THREE.Scene();
  readonly eye = new THREE.Vector3(3.3, 2.5, 5);
  readonly target = new THREE.Vector3();
  /** Repère des maths (Z vers le haut) dans celui de Three.js (Y vers le haut). */
  private readonly frame = new THREE.Group();
  private readonly plane = new GridPlane({ half: 1.45, fill: 0.045, line: 0.14, border: 0.5 });
  private readonly wire = new ProjectionView();
  private readonly solid = new SliceView({ ghost: false, lines: false, byHeight: true, filmIntensity: 0.3 });
  private readonly section = new SliceView({ ghost: false, filmIntensity: 0.55, filmBody: 0.6 });
  private readonly shadow = new ProjectionView();
  private readonly rays = new EdgeTubes({ radius: 0.0035, minPx: 1, intensity: 0.42 });
  private readonly eyeBead = new Beads(0.07, 1.1);
  private readonly ringRays = new Float32Array(SPHERE_RAYS * 4);
  private shape: Shape | null = null;

  constructor() {
    this.frame.rotation.x = -Math.PI / 2;
    this.rays.mesh.renderOrder = 1;
    this.eyeBead.points.renderOrder = 4;
    this.eyeBead.resize(1);
    this.eyeBead.depths[0] = 0;
    this.frame.add(
      this.plane.mesh,
      this.solid.group,
      this.wire.group,
      this.section.group,
      this.shadow.group,
      this.rays.mesh,
      this.eyeBead.points,
    );
    this.scene.add(this.frame);
  }

  setShape(shape: Shape): void {
    this.shape = shape;
    this.wire.setShape(shape);
    this.shadow.setShape(shape);
    this.solid.hideAll();
    this.section.hideAll();
  }

  /** Le solide tourné : sommets (x, y, z), profondeur z, et ses faces. */
  setSolid(points: Projected, faces: Slice3D): void {
    this.wire.update(points);
    this.solid.update(faces);
  }

  showSlice(slice: Slice3D, z: number): void {
    this.setMode(true);
    this.plane.mesh.position.z = z;
    this.plane.setHeight(z);
    this.plane.setHalf(1.45);
    this.section.group.position.z = z;
    this.section.setTint(z);
    this.section.update(slice);
  }

  /**
   * Ombre sur le plan Z = SCREEN_Z. Les rayons issus de l'œil (0, 0, d) y donnent l'image de
   * projectShape agrandie de (d − SCREEN_Z) / d ; les rayons parallèles la donnent telle quelle.
   */
  showProjection(points: Projected, image: Projected, mode: ProjectionMode, d: number): void {
    this.setMode(false);
    const perspective = mode === 'perspective';
    const k = perspective ? (d - SCREEN_Z) / d : 1;
    this.plane.mesh.position.z = SCREEN_Z;
    this.plane.setHeight(0);
    this.plane.setHalf(1.08 * (perspective ? (k * d) / Math.sqrt(d * d - 1) : 1) + 0.1);
    this.shadow.group.position.z = SCREEN_Z;
    this.shadow.group.scale.set(k, k, 1);
    this.shadow.update(image);

    this.eyeBead.positions.set([0, 0, d]);
    this.eyeBead.commit();
    this.eyeBead.points.visible = perspective;

    // Un rayon par sommet ; pour la sphère, quelques rayons tangents au contour.
    const ends = this.rayTargets(points, perspective ? d : Infinity);
    const count = ends.length / 4;
    this.rays.resize(count);
    const a = this.rays.dataA;
    const b = this.rays.dataB;
    for (let i = 0; i < count; i++) {
      const [x, y, z, w] = ends.subarray(4 * i, 4 * i + 4);
      const s = perspective ? (d - SCREEN_Z) / (d - z) : 1;
      a.set(perspective ? [0, 0, d, w] : [x, y, PARALLEL_TOP, w], 4 * i);
      b.set([x * s, y * s, SCREEN_Z, w], 4 * i);
    }
    this.rays.commit();
  }

  /** Points (x, y, z, couleur) par lesquels passent les rayons. */
  private rayTargets(points: Projected, d: number): Float32Array {
    if (this.shape?.kind === 'sphere') {
      const z = Number.isFinite(d) ? 1 / d : 0;
      const r = Math.sqrt(1 - z * z);
      for (let i = 0; i < SPHERE_RAYS; i++) {
        const t = (2 * Math.PI * i) / SPHERE_RAYS;
        this.ringRays.set([r * Math.cos(t), r * Math.sin(t), z, z], 4 * i);
      }
      return this.ringRays;
    }
    const out = new Float32Array(points.count * 4);
    for (let i = 0; i < points.count; i++) {
      out.set(points.positions.subarray(3 * i, 3 * i + 3), 4 * i);
      out[4 * i + 3] = points.depth[i];
    }
    return out;
  }

  private setMode(slice: boolean): void {
    this.section.group.visible = slice;
    this.shadow.group.visible = !slice;
    this.rays.mesh.visible = !slice;
    if (slice) this.eyeBead.points.visible = false;
  }
}

export class HyperWorld implements World {
  readonly scene = new THREE.Scene();
  readonly eye = new THREE.Vector3(2.7, 2.1, 5.6);
  readonly target = new THREE.Vector3();
  private readonly slice = new SliceView({ ghost: false });
  private readonly projection = new ProjectionView();

  constructor() {
    this.scene.add(this.slice.group, this.projection.group);
  }

  setShape(shape: Shape): void {
    this.projection.setShape(shape);
    this.slice.hideAll();
  }

  showSlice(slice: Slice3D, w: number): void {
    this.slice.group.visible = true;
    this.projection.group.visible = false;
    this.slice.setTint(w);
    this.slice.update(slice);
  }

  showProjection(projected: Projected): void {
    this.slice.group.visible = false;
    this.projection.group.visible = true;
    this.projection.update(projected);
  }
}
