/**
 * Vue coupe : affiche le Slice3D fourni par sliceShape (aucun calcul de coupe ici).
 * - 'polytope' : faces triangulées en éventail (semi-transparentes) + arêtes + sommets ;
 *   les cas dégénérés (polygone plat, segment, point) passent par le même chemin.
 * - 'sphere'   : sphère unité réutilisée (semi-transparente + cercles de latitude et méridiens),
 *                translatée et mise à l'échelle ; rayon (quasi) nul → un point, comme le point
 *                d'un polytope tangent.
 * - 'empty'    : rien.
 * Un fantôme du cube [−1, 1]³ sert de repère.
 */
import * as THREE from 'three';
import type { Slice3D } from '../math';
import { depthColor, dotTexture } from './materials';

export type SliceOutcome = Slice3D['kind'];

const INITIAL_VERTICES = 64;
const INITIAL_TRI_INDICES = 384;
const INITIAL_EDGE_INDICES = 192;

/** En dessous de ce rayon, la sphère de coupe est aussi marquée d'un point (sinon invisible). */
const SPHERE_POINT_RADIUS = 0.02;
const LATITUDES_DEG = [-60, -30, 0, 30, 60];
const MERIDIANS = 6;
const CIRCLE_SEGMENTS = 64;

/** Cercles de latitude et méridiens de la sphère unité (segments de droite indépendants). */
function sphereGuidesGeometry(): THREE.BufferGeometry {
  const pts: number[] = [];
  const push = (a: THREE.Vector3, b: THREE.Vector3): void => {
    pts.push(a.x, a.y, a.z, b.x, b.y, b.z);
  };
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  for (const latDeg of LATITUDES_DEG) {
    const lat = (latDeg * Math.PI) / 180;
    const r = Math.cos(lat);
    const y = Math.sin(lat);
    for (let i = 0; i < CIRCLE_SEGMENTS; i++) {
      const t0 = (i / CIRCLE_SEGMENTS) * Math.PI * 2;
      const t1 = ((i + 1) / CIRCLE_SEGMENTS) * Math.PI * 2;
      push(a.set(r * Math.cos(t0), y, r * Math.sin(t0)), b.set(r * Math.cos(t1), y, r * Math.sin(t1)));
    }
  }
  for (let m = 0; m < MERIDIANS; m++) {
    const phi = (m / MERIDIANS) * Math.PI;
    const c = Math.cos(phi);
    const s = Math.sin(phi);
    for (let i = 0; i < CIRCLE_SEGMENTS; i++) {
      const t0 = (i / CIRCLE_SEGMENTS) * Math.PI * 2;
      const t1 = ((i + 1) / CIRCLE_SEGMENTS) * Math.PI * 2;
      push(
        a.set(Math.cos(t0) * c, Math.sin(t0), Math.cos(t0) * s),
        b.set(Math.cos(t1) * c, Math.sin(t1), Math.cos(t1) * s),
      );
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return geometry;
}

export class SliceView {
  readonly group = new THREE.Group();

  private readonly fillMaterial = new THREE.MeshPhongMaterial({
    transparent: true,
    opacity: 0.4,
    side: THREE.DoubleSide,
    flatShading: true,
    depthWrite: false,
    shininess: 40,
    specular: 0x222222,
  });
  private readonly edgeMaterial = new THREE.LineBasicMaterial();
  private readonly pointMaterial = new THREE.PointsMaterial({
    size: 0.08,
    sizeAttenuation: true,
    map: dotTexture(),
    alphaTest: 0.5,
  });
  private readonly sphereMaterial = new THREE.MeshPhongMaterial({
    transparent: true,
    opacity: 0.5,
    shininess: 60,
    specular: 0x333333,
    depthWrite: false,
  });
  private readonly sphereGeometry = new THREE.SphereGeometry(1, 48, 32);
  private readonly sphere = new THREE.Mesh(this.sphereGeometry, this.sphereMaterial);
  private readonly guidesGeometry = sphereGuidesGeometry();
  private readonly guidesMaterial = new THREE.LineBasicMaterial({
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
  });
  /** Point unique pour une sphère de coupe de rayon (quasi) nul. */
  private readonly sphereDotGeometry = new THREE.BufferGeometry();
  private readonly sphereDot: THREE.Points;

  private readonly ghostGeometry: THREE.EdgesGeometry;
  private readonly ghostMaterial = new THREE.LineBasicMaterial({
    color: 0x8a94a6,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });

  // Buffers du polytope (capacité croissante, partagés entre les trois géométries).
  private capVertices = 0;
  private capTriIndices = 0;
  private capEdgeIndices = 0;
  private positionAttr!: THREE.BufferAttribute;
  private triIndexAttr!: THREE.BufferAttribute;
  private edgeIndexAttr!: THREE.BufferAttribute;
  private meshGeometry!: THREE.BufferGeometry;
  private edgeGeometry!: THREE.BufferGeometry;
  private pointGeometry!: THREE.BufferGeometry;
  private readonly mesh: THREE.Mesh;
  private readonly edges: THREE.LineSegments;
  private readonly points: THREE.Points;

  private readonly scratch = new THREE.Color();
  private readonly white = new THREE.Color(0xffffff);

  constructor() {
    this.group.name = 'slice';

    const box = new THREE.BoxGeometry(2, 2, 2);
    this.ghostGeometry = new THREE.EdgesGeometry(box);
    box.dispose();
    const ghost = new THREE.LineSegments(this.ghostGeometry, this.ghostMaterial);
    ghost.renderOrder = -1;

    this.allocate(INITIAL_VERTICES, INITIAL_TRI_INDICES, INITIAL_EDGE_INDICES);
    this.mesh = new THREE.Mesh(this.meshGeometry, this.fillMaterial);
    this.edges = new THREE.LineSegments(this.edgeGeometry, this.edgeMaterial);
    this.points = new THREE.Points(this.pointGeometry, this.pointMaterial);
    for (const o of [this.mesh, this.edges, this.points]) {
      o.frustumCulled = false;
      o.visible = false;
    }
    this.mesh.renderOrder = 1;
    this.sphere.visible = false;
    this.sphere.renderOrder = 1;
    const guides = new THREE.LineSegments(this.guidesGeometry, this.guidesMaterial);
    guides.renderOrder = 2;
    this.sphere.add(guides); // suit la translation et l'échelle de la sphère

    this.sphereDotGeometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3));
    this.sphereDot = new THREE.Points(this.sphereDotGeometry, this.pointMaterial);
    this.sphereDot.frustumCulled = false;
    this.sphereDot.visible = false;

    this.group.add(ghost, this.mesh, this.edges, this.points, this.sphere, this.sphereDot);
    this.setTint(0);
  }

  /** Teinte de la coupe selon sa position W (même dégradé ana/kata que la projection). */
  setTint(w: number): void {
    const c = depthColor(w, this.scratch);
    this.fillMaterial.color.copy(c);
    this.sphereMaterial.color.copy(c);
    this.pointMaterial.color.copy(c).lerp(this.white, 0.5);
    this.edgeMaterial.color.copy(c).lerp(this.white, 0.45);
    this.guidesMaterial.color.copy(c).lerp(this.white, 0.55);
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
        // Coupe tangente (rayon 0) ou presque : un point, comme pour un polytope.
        this.sphereDot.position.set(cx, cy, cz);
        this.sphereDot.visible = r < SPHERE_POINT_RADIUS;
        break;
      }
      case 'polytope':
        this.sphere.visible = false;
        this.sphereDot.visible = false;
        this.showPolytope(slice);
        break;
    }
    return slice.kind;
  }

  /** Masque tout le contenu (le fantôme reste). */
  hideAll(): void {
    this.hidePolytope();
    this.sphere.visible = false;
    this.sphereDot.visible = false;
  }

  private hidePolytope(): void {
    this.mesh.visible = false;
    this.edges.visible = false;
    this.points.visible = false;
  }

  private showPolytope(slice: Extract<Slice3D, { kind: 'polytope' }>): void {
    const vertexCount = slice.vertexCount;
    const edgeIndexCount = slice.edgeCount * 2;
    let triIndexCount = 0;
    for (const face of slice.faces) {
      if (face.length >= 3) triIndexCount += (face.length - 2) * 3;
    }
    this.ensureCapacity(vertexCount, triIndexCount, edgeIndexCount);

    const positions = this.positionAttr.array as Float32Array;
    const src = slice.vertices;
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

    const edgeIdx = this.edgeIndexAttr.array as Uint32Array;
    edgeIdx.set(slice.edges.subarray(0, edgeIndexCount));

    this.positionAttr.needsUpdate = true;
    this.triIndexAttr.needsUpdate = true;
    this.edgeIndexAttr.needsUpdate = true;
    this.meshGeometry.setDrawRange(0, triIndexCount);
    this.edgeGeometry.setDrawRange(0, edgeIndexCount);
    this.pointGeometry.setDrawRange(0, vertexCount);

    this.mesh.visible = triIndexCount > 0;
    this.edges.visible = edgeIndexCount > 0;
    this.points.visible = vertexCount > 0;
  }

  private ensureCapacity(vertices: number, triIndices: number, edgeIndices: number): void {
    if (vertices <= this.capVertices && triIndices <= this.capTriIndices && edgeIndices <= this.capEdgeIndices) {
      return;
    }
    const grow = (need: number, cap: number): number => (need <= cap ? cap : Math.max(need, cap * 2));
    const v = grow(vertices, this.capVertices);
    const ti = grow(triIndices, this.capTriIndices);
    const ei = grow(edgeIndices, this.capEdgeIndices);
    this.meshGeometry.dispose();
    this.edgeGeometry.dispose();
    this.pointGeometry.dispose();
    this.allocate(v, ti, ei);
    this.mesh.geometry = this.meshGeometry;
    this.edges.geometry = this.edgeGeometry;
    this.points.geometry = this.pointGeometry;
  }

  /** Crée des géométries neuves (les anciennes doivent déjà être libérées). */
  private allocate(vertices: number, triIndices: number, edgeIndices: number): void {
    this.capVertices = vertices;
    this.capTriIndices = triIndices;
    this.capEdgeIndices = edgeIndices;
    this.positionAttr = new THREE.BufferAttribute(new Float32Array(vertices * 3), 3).setUsage(
      THREE.DynamicDrawUsage,
    );
    this.triIndexAttr = new THREE.BufferAttribute(new Uint32Array(triIndices), 1).setUsage(THREE.DynamicDrawUsage);
    this.edgeIndexAttr = new THREE.BufferAttribute(new Uint32Array(edgeIndices), 1).setUsage(
      THREE.DynamicDrawUsage,
    );

    this.meshGeometry = new THREE.BufferGeometry();
    this.meshGeometry.setAttribute('position', this.positionAttr);
    this.meshGeometry.setIndex(this.triIndexAttr);
    this.meshGeometry.setDrawRange(0, 0);

    this.edgeGeometry = new THREE.BufferGeometry();
    this.edgeGeometry.setAttribute('position', this.positionAttr);
    this.edgeGeometry.setIndex(this.edgeIndexAttr);
    this.edgeGeometry.setDrawRange(0, 0);

    this.pointGeometry = new THREE.BufferGeometry();
    this.pointGeometry.setAttribute('position', this.positionAttr);
    this.pointGeometry.setDrawRange(0, 0);
  }

  dispose(): void {
    this.meshGeometry.dispose();
    this.edgeGeometry.dispose();
    this.pointGeometry.dispose();
    this.sphereGeometry.dispose();
    this.guidesGeometry.dispose();
    this.guidesMaterial.dispose();
    this.sphereDotGeometry.dispose();
    this.ghostGeometry.dispose();
    this.fillMaterial.dispose();
    this.edgeMaterial.dispose();
    this.pointMaterial.dispose();
    this.sphereMaterial.dispose();
    this.ghostMaterial.dispose();
  }
}
