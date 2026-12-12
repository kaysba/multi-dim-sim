/**
 * Vue coupe : affiche le Slice3D fourni par sliceShape (aucun calcul de coupe ici).
 * - 'polytope' : faces triangulées en éventail (semi-transparentes) + arêtes + sommets ;
 *   les cas dégénérés (polygone plat, segment, point) passent par le même chemin.
 * - 'sphere'   : sphère unité réutilisée, translatée et mise à l'échelle.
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

    this.group.add(ghost, this.mesh, this.edges, this.points, this.sphere);
    this.setTint(0);
  }

  /** Teinte de la coupe selon sa position W (même dégradé ana/kata que la projection). */
  setTint(w: number): void {
    const c = depthColor(w, this.scratch);
    this.fillMaterial.color.copy(c);
    this.sphereMaterial.color.copy(c);
    this.pointMaterial.color.copy(c).lerp(this.white, 0.5);
    this.edgeMaterial.color.copy(c).lerp(this.white, 0.45);
  }

  /** Affiche une coupe ; renvoie son type. */
  update(slice: Slice3D): SliceOutcome {
    switch (slice.kind) {
      case 'empty':
        this.hideAll();
        break;
      case 'sphere':
        this.hidePolytope();
        this.sphere.position.set(slice.center[0], slice.center[1], slice.center[2]);
        // Rayon nul : on garde une échelle minuscule non nulle (matrice inversible).
        this.sphere.scale.setScalar(Math.max(slice.radius, 1e-6));
        this.sphere.visible = slice.radius > 0;
        break;
      case 'polytope':
        this.sphere.visible = false;
        this.showPolytope(slice);
        break;
    }
    return slice.kind;
  }

  /** Masque tout le contenu (le fantôme reste). */
  hideAll(): void {
    this.hidePolytope();
    this.sphere.visible = false;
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
    this.ghostGeometry.dispose();
    this.fillMaterial.dispose();
    this.edgeMaterial.dispose();
    this.pointMaterial.dispose();
    this.sphereMaterial.dispose();
    this.ghostMaterial.dispose();
  }
}
