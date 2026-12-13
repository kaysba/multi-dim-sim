/**
 * Vue coupe : affiche le Slice3D fourni par sliceShape (aucun calcul de coupe ici).
 * Matière : film de savon pour les faces et la sphère, tubes lumineux pour les arêtes, perles
 * pour les sommets. La couleur d'ensemble vient de W (la position du curseur ana/kata).
 * - 'polytope' : faces triangulées en éventail + arêtes + sommets ; les cas dégénérés (polygone
 *   plat, segment, point) passent par le même chemin.
 * - 'sphere'   : sphère unité réutilisée, translatée et mise à l'échelle ; rayon (quasi) nul →
 *                une perle, comme le point d'un polytope tangent.
 * - 'empty'    : rien.
 * Un fantôme du cube [−1, 1]³ sert de repère.
 */
import * as THREE from 'three';
import type { Slice3D } from '../math';
import { Beads } from './beads';
import { createFilmMaterial } from './film';
import { PALETTE } from './materials';
import { EdgeTubes } from './tubes';

export type SliceOutcome = Slice3D['kind'];

const INITIAL_VERTICES = 64;
const INITIAL_TRI_INDICES = 384;

/** En dessous de ce rayon, la sphère de coupe est aussi marquée d'une perle (sinon invisible). */
const SPHERE_POINT_RADIUS = 0.02;
const LATITUDES_DEG = [-60, -30, 0, 30, 60];
const MERIDIANS = 6;
const CIRCLE_SEGMENTS = 64;

/** Le disque (coupe d'une sphère 3D) est dessiné comme un polygone à grand nombre de côtés. */
const DISC_SIDES = 128;

export interface SliceViewOptions {
  /** Cube repère [−1, 1]³. */
  ghost?: boolean;
  /** Arêtes, sommets et cercles repères. */
  lines?: boolean;
  /** Film coloré selon la hauteur z locale (solide 3D entier). */
  byHeight?: boolean;
  filmIntensity?: number;
  filmBody?: number;
}

function discPolygon(cx: number, cy: number, r: number): Extract<Slice3D, { kind: 'polytope' }> {
  const vertices = new Float64Array(DISC_SIDES * 3);
  const edges = new Uint32Array(DISC_SIDES * 2);
  for (let i = 0; i < DISC_SIDES; i++) {
    const t = (2 * Math.PI * i) / DISC_SIDES;
    vertices.set([cx + r * Math.cos(t), cy + r * Math.sin(t), 0], 3 * i);
    edges.set([i, (i + 1) % DISC_SIDES], 2 * i);
  }
  const faces = [Array.from({ length: DISC_SIDES }, (_, i) => i)];
  return { kind: 'polytope', vertexCount: DISC_SIDES, vertices, faces, edgeCount: DISC_SIDES, edges };
}

/** Remplit un EdgeTubes avec les cercles de latitude et méridiens de la sphère unité. */
function fillSphereGuides(tubes: EdgeTubes): void {
  const segments: number[] = [];
  const push = (ax: number, ay: number, az: number, bx: number, by: number, bz: number): void => {
    segments.push(ax, ay, az, bx, by, bz);
  };
  for (const latDeg of LATITUDES_DEG) {
    const lat = (latDeg * Math.PI) / 180;
    const r = Math.cos(lat);
    const y = Math.sin(lat);
    for (let i = 0; i < CIRCLE_SEGMENTS; i++) {
      const t0 = (i / CIRCLE_SEGMENTS) * Math.PI * 2;
      const t1 = ((i + 1) / CIRCLE_SEGMENTS) * Math.PI * 2;
      push(r * Math.cos(t0), y, r * Math.sin(t0), r * Math.cos(t1), y, r * Math.sin(t1));
    }
  }
  for (let m = 0; m < MERIDIANS; m++) {
    const phi = (m / MERIDIANS) * Math.PI;
    const c = Math.cos(phi);
    const s = Math.sin(phi);
    for (let i = 0; i < CIRCLE_SEGMENTS; i++) {
      const t0 = (i / CIRCLE_SEGMENTS) * Math.PI * 2;
      const t1 = ((i + 1) / CIRCLE_SEGMENTS) * Math.PI * 2;
      push(Math.cos(t0) * c, Math.sin(t0), Math.cos(t0) * s, Math.cos(t1) * c, Math.sin(t1), Math.cos(t1) * s);
    }
  }
  const count = segments.length / 6;
  tubes.resize(count);
  const a = tubes.dataA;
  const b = tubes.dataB;
  for (let i = 0; i < count; i++) {
    a[i * 4] = segments[i * 6];
    a[i * 4 + 1] = segments[i * 6 + 1];
    a[i * 4 + 2] = segments[i * 6 + 2];
    b[i * 4] = segments[i * 6 + 3];
    b[i * 4 + 1] = segments[i * 6 + 4];
    b[i * 4 + 2] = segments[i * 6 + 5];
  }
  tubes.commit();
}

export class SliceView {
  readonly group = new THREE.Group();

  private readonly facetMaterial: THREE.ShaderMaterial;
  private readonly sphereMaterial: THREE.ShaderMaterial;
  private readonly sphereGeometry = new THREE.SphereGeometry(1, 64, 48);
  private readonly sphere: THREE.Mesh;
  /** Repères de la sphère : cercles fins, suivent sa translation et son échelle. */
  private readonly guides = new EdgeTubes({ radius: 0.004, minPx: 1, intensity: 0.4 });
  /** Perle unique pour une sphère de coupe de rayon (quasi) nul. */
  private readonly sphereDot = new Beads(0.04, 1);

  private readonly tubes = new EdgeTubes({ radius: 0.011, minPx: 1.1, intensity: 0.85 });
  private readonly beads = new Beads(0.034, 1);

  private readonly ghostGeometry: THREE.EdgesGeometry;
  private readonly ghostMaterial = new THREE.LineBasicMaterial({
    color: new THREE.Color(PALETTE.muted),
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    depthTest: false,
  });

  // Buffers du film (capacité croissante).
  private capVertices = 0;
  private capTriIndices = 0;
  private positionAttr!: THREE.BufferAttribute;
  private triIndexAttr!: THREE.BufferAttribute;
  private meshGeometry!: THREE.BufferGeometry;
  private readonly mesh: THREE.Mesh;

  private w = 0;

  private readonly lines: boolean;

  constructor(options: SliceViewOptions = {}) {
    const { ghost: showGhost = true, lines = true, byHeight = false, filmIntensity = 0.68, filmBody } = options;
    this.lines = lines;
    this.facetMaterial = createFilmMaterial({ smooth: false, intensity: filmIntensity, body: filmBody, byHeight });
    this.sphereMaterial = createFilmMaterial({ smooth: true, intensity: filmIntensity, body: filmBody, byHeight });
    this.sphere = new THREE.Mesh(this.sphereGeometry, this.sphereMaterial);
    this.group.name = 'slice';

    const box = new THREE.BoxGeometry(2, 2, 2);
    this.ghostGeometry = new THREE.EdgesGeometry(box);
    box.dispose();
    const ghost = new THREE.LineSegments(this.ghostGeometry, this.ghostMaterial);
    ghost.renderOrder = -5;
    ghost.visible = showGhost;

    this.allocate(INITIAL_VERTICES, INITIAL_TRI_INDICES);
    this.mesh = new THREE.Mesh(this.meshGeometry, this.facetMaterial);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 1;

    this.sphere.visible = false;
    this.sphere.renderOrder = 1;
    fillSphereGuides(this.guides);
    this.guides.mesh.renderOrder = 2;
    this.guides.mesh.visible = lines;
    this.sphere.add(this.guides.mesh); // suit la translation et l'échelle de la sphère

    this.tubes.mesh.renderOrder = 2;
    this.beads.points.renderOrder = 3;
    this.sphereDot.points.renderOrder = 3;
    this.sphereDot.resize(1);
    this.sphereDot.positions.set([0, 0, 0]);
    this.sphereDot.commit();
    this.sphereDot.points.visible = false;

    this.group.add(ghost, this.mesh, this.sphere, this.tubes.mesh, this.beads.points, this.sphereDot.points);
    this.setTint(0);
  }

  /** Couleur de la coupe selon sa position W (même rampe ana/kata que la projection). */
  setTint(w: number): void {
    const value = Number.isFinite(w) ? w : 0;
    this.w = value;
    this.facetMaterial.uniforms.uW.value = value;
    this.sphereMaterial.uniforms.uW.value = value;
    this.guides.fillW(value);
    this.tubes.fillW(value);
    this.beads.fillW(value);
    this.sphereDot.fillW(value);
  }

  /** Affiche une coupe ; renvoie son type. */
  update(slice: Slice3D): SliceOutcome {
    switch (slice.kind) {
      case 'empty':
        this.hideAll();
        break;
      case 'sphere': {
        this.hidePolytope();
        const [cx, cy, cz] = slice.center;
        const r = Number.isFinite(slice.radius) ? Math.max(slice.radius, 0) : 0;
        this.sphere.position.set(cx, cy, cz);
        // Rayon nul : on garde une échelle minuscule non nulle (matrice inversible).
        this.sphere.scale.setScalar(Math.max(r, 1e-6));
        this.sphere.visible = r > 0;
        // Coupe tangente (rayon 0) ou presque : une perle, comme pour un polytope.
        this.sphereDot.positions.set([cx, cy, cz]);
        this.sphereDot.commit();
        this.sphereDot.points.visible = r < SPHERE_POINT_RADIUS;
        break;
      }
      case 'disc': {
        this.sphere.visible = false;
        const [cx, cy] = slice.center;
        this.showPolytope(discPolygon(cx, cy, slice.radius));
        this.beads.points.visible = false;
        this.sphereDot.positions.set([cx, cy, 0]);
        this.sphereDot.commit();
        this.sphereDot.points.visible = slice.radius < SPHERE_POINT_RADIUS;
        break;
      }
      case 'polytope':
        this.sphere.visible = false;
        this.sphereDot.points.visible = false;
        this.showPolytope(slice);
        break;
    }
    return slice.kind;
  }

  /** Masque tout le contenu (le fantôme reste). */
  hideAll(): void {
    this.hidePolytope();
    this.sphere.visible = false;
    this.sphereDot.points.visible = false;
  }

  private hidePolytope(): void {
    this.mesh.visible = false;
    this.tubes.mesh.visible = false;
    this.beads.points.visible = false;
  }

  private showPolytope(slice: Extract<Slice3D, { kind: 'polytope' }>): void {
    const vertexCount = slice.vertexCount;
    const edgeCount = slice.edgeCount;
    let triIndexCount = 0;
    for (const face of slice.faces) {
      if (face.length >= 3) triIndexCount += (face.length - 2) * 3;
    }
    this.ensureCapacity(vertexCount, triIndexCount);

    const src = slice.vertices;
    const positions = this.positionAttr.array as Float32Array;
    for (let i = 0, m = vertexCount * 3; i < m; i++) positions[i] = src[i];

    // Triangulation en éventail des faces convexes.
    const tris = this.triIndexAttr.array as Uint32Array;
    let t = 0;
    for (const face of slice.faces) {
      const f0 = face[0];
      for (let j = 1; j + 1 < face.length; j++) {
        tris[t++] = f0;
        tris[t++] = face[j];
        tris[t++] = face[j + 1];
      }
    }
    this.positionAttr.needsUpdate = true;
    this.triIndexAttr.needsUpdate = true;
    this.meshGeometry.setDrawRange(0, triIndexCount);
    this.mesh.visible = triIndexCount > 0;

    if (!this.lines) return;

    // Arêtes en tubes : épaisseur selon le nombre d'arêtes.
    this.tubes.setStyle(
      edgeCount > 700
        ? { radius: 0.0055, intensity: 0.42 }
        : edgeCount > 200
          ? { radius: 0.007, intensity: 0.7 }
          : { radius: 0.011, intensity: 0.75 },
    );
    this.tubes.resize(edgeCount);
    const a = this.tubes.dataA;
    const b = this.tubes.dataB;
    const e = slice.edges;
    for (let k = 0; k < edgeCount; k++) {
      const i = e[k * 2] * 3;
      const j = e[k * 2 + 1] * 3;
      const o = k * 4;
      a[o] = src[i];
      a[o + 1] = src[i + 1];
      a[o + 2] = src[i + 2];
      a[o + 3] = this.w;
      b[o] = src[j];
      b[o + 1] = src[j + 1];
      b[o + 2] = src[j + 2];
      b[o + 3] = this.w;
    }
    this.tubes.commit();

    // Sommets en perles.
    this.beads.setRadius(vertexCount > 120 ? 0.017 : vertexCount > 40 ? 0.02 : 0.025);
    this.beads.resize(vertexCount);
    this.beads.positions.set(positions.subarray(0, vertexCount * 3));
    this.beads.fillW(this.w);
    this.beads.commit();
  }

  private ensureCapacity(vertices: number, triIndices: number): void {
    if (vertices <= this.capVertices && triIndices <= this.capTriIndices) return;
    const grow = (need: number, cap: number): number => (need <= cap ? cap : Math.max(need, cap * 2));
    const v = grow(vertices, this.capVertices);
    const ti = grow(triIndices, this.capTriIndices);
    this.meshGeometry.dispose();
    this.allocate(v, ti);
    this.mesh.geometry = this.meshGeometry;
  }

  /** Crée une géométrie neuve (l'ancienne doit déjà être libérée). */
  private allocate(vertices: number, triIndices: number): void {
    this.capVertices = vertices;
    this.capTriIndices = triIndices;
    this.positionAttr = new THREE.BufferAttribute(new Float32Array(vertices * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.triIndexAttr = new THREE.BufferAttribute(new Uint32Array(triIndices), 1).setUsage(THREE.DynamicDrawUsage);
    this.meshGeometry = new THREE.BufferGeometry();
    this.meshGeometry.setAttribute('position', this.positionAttr);
    this.meshGeometry.setIndex(this.triIndexAttr);
    this.meshGeometry.setDrawRange(0, 0);
  }

  dispose(): void {
    this.meshGeometry.dispose();
    this.sphereGeometry.dispose();
    this.sphereMaterial.dispose();
    this.facetMaterial.dispose();
    this.guides.dispose();
    this.tubes.dispose();
    this.beads.dispose();
    this.sphereDot.dispose();
    this.ghostGeometry.dispose();
    this.ghostMaterial.dispose();
  }
}
