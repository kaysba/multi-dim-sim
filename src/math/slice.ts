/**
 * Coupe 3D d'une forme tournée par l'espace { x_3 = w_0, x_4 = w_1, … } du repère vue.
 *
 * Polytope { x : n_h · x ≤ b_h } (toute dimension, toute forme convexe bornée) :
 *  1. Chaque demi-espace devient une contrainte 3D a·y ≤ c avec n' = R·n_h, a = n'[0..2],
 *     c = b_h − Σ_k n'[3+k]·w_k. Si |a| < EPS, l'hyperplan est parallèle à l'espace de coupe :
 *     contrainte 0 ≤ c (coupe vide si c < −EPS, ignorée sinon). Sinon (a, c) est normalisé et
 *     les plans de même normale sont fusionnés (on garde le plus contraignant).
 *  2. Sommets : solutions des triplets de plans indépendants (|det| ≥ DET_EPS) satisfaisant
 *     toutes les contraintes à EPS près, dédupliquées à EPS près.
 *  3. Dimension affine des sommets : point, segment, polygone plat (une seule face, à rendre
 *     double face) ou solide.
 *  4. Solide : une face par plan portant ≥ 3 sommets non alignés, sommets triés angulairement
 *     dans le sens trigonométrique vu de l'extérieur ; faces de même ensemble de sommets
 *     dédupliquées. Arêtes = côtés uniques des faces.
 *
 * Hypersphère de rayon R : sphère de rayon √(R² − Σw²) centrée en (0, 0, 0), vide si Σw² > R² + EPS.
 *
 * Solide 3D (n = 3) coupé par le plan Z = z : même algorithme, avec deux demi-espaces de plus
 * (Z ≤ z et Z ≥ z). Le résultat est un polygone plat (ou segment, point) ramené dans le plan
 * z = 0 ; une sphère donne un disque.
 *
 * Aucune sortie ne contient NaN ni ±Infinity : les entrées sont validées (finies) et toutes
 * les comparaisons sont écrites pour rejeter NaN.
 */
import { DET_EPS, EPS } from './constants';
import { assertRotation } from './linalg';
import { targetDim, type HalfSpaces, type Matrix, type Shape, type Slice3D, type SliceParams } from './types';

type PolytopeSlice = Extract<Slice3D, { kind: 'polytope' }>;

const EMPTY: Slice3D = Object.freeze({ kind: 'empty' as const });

/** Tolérance d'incidence sommet/plan. */
const ON_PLANE_TOL = 2 * EPS;
/** Étendue en dessous de laquelle la coupe est dégénérée dans une direction. */
const FLAT_TOL = 4 * EPS;

/**
 * Intersection de la forme tournée avec l'espace 3D { x_3 = offsets[0], x_4 = offsets[1], … }
 * du repère vue. Résultat exprimé dans les coordonnées (x_0, x_1, x_2) de cet espace.
 * Hypersphère de rayon R : sphère de rayon √(R² − Σ offsets²), 'empty' si Σ offsets² > R².
 *
 * Lève une RangeError si rotation n'est pas n×n à coefficients finis ou si offsets n'a pas
 * exactement n − targetDim(n) valeurs finies.
 */
export function sliceShape(shape: Shape, params: SliceParams): Slice3D {
  const n = shape.dim;
  const { rotation, offsets } = params;
  assertRotation(rotation, n, 'sliceShape');
  const extra = n - targetDim(n);
  if (offsets.length !== extra) {
    throw new RangeError(`sliceShape : ${extra} décalage(s) attendu(s) en dimension ${n}, reçu ${offsets.length}`);
  }
  for (let k = 0; k < extra; k++) {
    if (!Number.isFinite(offsets[k])) {
      throw new RangeError(`sliceShape : décalage ${k} non fini (${offsets[k]})`);
    }
  }
  if (shape.kind === 'sphere') {
    const ball = sliceSphere(shape.radius, offsets, extra);
    return n === 3 && ball.kind === 'sphere' ? { ...ball, kind: 'disc' } : ball;
  }
  if (n === 3) return sliceSolidByPlane(shape.halfSpaces, rotation, offsets[0]);
  return slicePolytope(shape.halfSpaces, rotation.data, offsets);
}

/** Coupe d'un solide 3D par le plan { x_2 = z } du repère vue, en coordonnées (x, y, 0). */
function sliceSolidByPlane(hs: HalfSpaces, rotation: Matrix, z: number): Slice3D {
  // Normale du plan dans le repère objet : troisième ligne de R.
  const [a, b, c] = rotation.data.subarray(6, 9);
  const cut = slicePolytope(
    {
      dim: 3,
      count: hs.count + 2,
      normals: Float64Array.of(...hs.normals, a, b, c, -a, -b, -c),
      offsets: Float64Array.of(...hs.offsets, z, -z),
    },
    rotation.data,
    [],
  );
  if (cut.kind === 'polytope') for (let i = 2; i < cut.vertices.length; i += 3) cut.vertices[i] = 0;
  return cut;
}

// ---------------------------------------------------------------------------
// Hypersphère
// ---------------------------------------------------------------------------

function sliceSphere(radius: number, offsets: ArrayLike<number>, extra: number): Slice3D {
  let sumSq = 0;
  for (let k = 0; k < extra; k++) sumSq += offsets[k] * offsets[k];
  const rest = radius * radius - sumSq;
  if (!(rest >= -EPS)) return EMPTY;
  return { kind: 'sphere', center: [0, 0, 0], radius: rest > 0 ? Math.sqrt(rest) : 0 };
}

// ---------------------------------------------------------------------------
// Polytope
// ---------------------------------------------------------------------------

/** Plans 3D normalisés { y : a·y ≤ c } (a unitaire), stockés à plat. */
interface Planes3D {
  readonly count: number;
  /** longueur ≥ count * 3 */
  readonly a: Float64Array;
  /** longueur ≥ count */
  readonly c: Float64Array;
}

/** Polytope quelconque ; pour un solide 3D sans décalage, rend le solide entier avec ses faces. */
export function slicePolytope(hs: HalfSpaces, R: Float64Array, w: ArrayLike<number>): Slice3D {
  const planes = slicePlanes(hs, R, w);
  if (planes === null) return EMPTY;
  const pts = sliceVertices(planes);
  if (pts.length === 0) return EMPTY;
  return assemble(pts, planes);
}

/** Étape 1 : contraintes 3D normalisées et fusionnées ; null si la coupe est vide. */
function slicePlanes(hs: HalfSpaces, R: Float64Array, w: ArrayLike<number>): Planes3D | null {
  const n = hs.dim;
  const total = hs.count;
  const normals = hs.normals;
  const bounds = hs.offsets;

  // q = Rᵀ·(0, 0, 0, w_0, …) : origine de l'espace de coupe dans le repère objet,
  // de sorte que Σ_k n'[3+k]·w_k = n·q.
  const q = new Float64Array(n);
  for (let k = 3; k < n; k++) {
    const wk = w[k - 3];
    if (wk === 0) continue;
    const row = k * n;
    for (let j = 0; j < n; j++) q[j] += R[row + j] * wk;
  }

  const a = new Float64Array(total * 3);
  const c = new Float64Array(total);
  let count = 0;
  for (let h = 0; h < total; h++) {
    const base = h * n;
    let a0 = 0;
    let a1 = 0;
    let a2 = 0;
    let t = 0;
    for (let j = 0; j < n; j++) {
      const nj = normals[base + j];
      if (nj === 0) continue;
      a0 += R[j] * nj;
      a1 += R[n + j] * nj;
      a2 += R[2 * n + j] * nj;
      t += q[j] * nj;
    }
    const rhs = bounds[h] - t;
    const len = Math.sqrt(a0 * a0 + a1 * a1 + a2 * a2);
    if (!(len >= EPS)) {
      // Hyperplan parallèle à l'espace de coupe : contrainte 0 ≤ c.
      if (rhs < -EPS) return null;
      continue;
    }
    const inv = 1 / len;
    a0 *= inv;
    a1 *= inv;
    a2 *= inv;
    const cn = rhs * inv;
    let same = -1;
    for (let p = 0; p < count; p++) {
      const o = 3 * p;
      if (Math.abs(a[o] - a0) <= EPS && Math.abs(a[o + 1] - a1) <= EPS && Math.abs(a[o + 2] - a2) <= EPS) {
        same = p;
        break;
      }
    }
    if (same >= 0) {
      if (cn < c[same]) c[same] = cn;
      continue;
    }
    a[3 * count] = a0;
    a[3 * count + 1] = a1;
    a[3 * count + 2] = a2;
    c[count] = cn;
    count++;
  }
  return { count, a, c };
}

/** Étape 2 : sommets (x, y, z à plat), sans doublons. */
function sliceVertices(planes: Planes3D): number[] {
  const { count: m, a, c } = planes;
  const pts: number[] = [];
  if (m < 3) return pts;

  // Produits vectoriels a_i × a_j (i < j), à l'indice (i·m + j)·3.
  const x = new Float64Array(m * m * 3);
  for (let i = 0; i < m; i++) {
    const ia = 3 * i;
    for (let j = i + 1; j < m; j++) {
      const ja = 3 * j;
      const o = (i * m + j) * 3;
      x[o] = a[ia + 1] * a[ja + 2] - a[ia + 2] * a[ja + 1];
      x[o + 1] = a[ia + 2] * a[ja] - a[ia] * a[ja + 2];
      x[o + 2] = a[ia] * a[ja + 1] - a[ia + 1] * a[ja];
    }
  }

  const tol2 = EPS * EPS;
  for (let i = 0; i < m - 2; i++) {
    const ai0 = a[3 * i];
    const ai1 = a[3 * i + 1];
    const ai2 = a[3 * i + 2];
    const ci = c[i];
    for (let j = i + 1; j < m - 1; j++) {
      const oij = (i * m + j) * 3;
      const cj = c[j];
      for (let k = j + 1; k < m; k++) {
        const ojk = (j * m + k) * 3;
        const det = ai0 * x[ojk] + ai1 * x[ojk + 1] + ai2 * x[ojk + 2];
        if (!(Math.abs(det) >= DET_EPS)) continue;
        // Cramer : y = (c_i·(a_j×a_k) + c_j·(a_k×a_i) + c_k·(a_i×a_j)) / det, avec a_k×a_i = −(a_i×a_k).
        const oik = (i * m + k) * 3;
        const ck = c[k];
        const inv = 1 / det;
        const y0 = (ci * x[ojk] - cj * x[oik] + ck * x[oij]) * inv;
        const y1 = (ci * x[ojk + 1] - cj * x[oik + 1] + ck * x[oij + 1]) * inv;
        const y2 = (ci * x[ojk + 2] - cj * x[oik + 2] + ck * x[oij + 2]) * inv;

        let inside = true;
        for (let p = 0; p < m; p++) {
          const o = 3 * p;
          if (!(a[o] * y0 + a[o + 1] * y1 + a[o + 2] * y2 - c[p] <= EPS)) {
            inside = false;
            break;
          }
        }
        if (!inside) continue;

        let duplicate = false;
        for (let v = 0; v < pts.length; v += 3) {
          const dx = pts[v] - y0;
          const dy = pts[v + 1] - y1;
          const dz = pts[v + 2] - y2;
          if (dx * dx + dy * dy + dz * dz <= tol2) {
            duplicate = true;
            break;
          }
        }
        if (!duplicate) pts.push(y0, y1, y2);
      }
    }
  }
  return pts;
}

/** Étapes 3 et 4 : classement selon la dimension affine, puis faces et arêtes. */
function assemble(pts: number[], planes: Planes3D): PolytopeSlice {
  const count = pts.length / 3;
  const x0 = pts[0];
  const y0 = pts[1];
  const z0 = pts[2];

  // Point le plus éloigné du premier sommet.
  let i1 = 0;
  let best = 0;
  for (let v = 1; v < count; v++) {
    const dx = pts[3 * v] - x0;
    const dy = pts[3 * v + 1] - y0;
    const dz = pts[3 * v + 2] - z0;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > best) {
      best = d2;
      i1 = v;
    }
  }
  const d1 = Math.sqrt(best);
  if (d1 <= FLAT_TOL) return pointSlice(x0, y0, z0);

  const ux = (pts[3 * i1] - x0) / d1;
  const uy = (pts[3 * i1 + 1] - y0) / d1;
  const uz = (pts[3 * i1 + 2] - z0) / d1;

  // Point le plus éloigné de la droite (p0, u).
  let i2 = 0;
  best = 0;
  for (let v = 1; v < count; v++) {
    const dx = pts[3 * v] - x0;
    const dy = pts[3 * v + 1] - y0;
    const dz = pts[3 * v + 2] - z0;
    const t = dx * ux + dy * uy + dz * uz;
    const px = dx - t * ux;
    const py = dy - t * uy;
    const pz = dz - t * uz;
    const d2 = px * px + py * py + pz * pz;
    if (d2 > best) {
      best = d2;
      i2 = v;
    }
  }
  if (Math.sqrt(best) <= FLAT_TOL) return segmentSlice(pts, ux, uy, uz);

  // Normale du plan (p0, p1, p2).
  const rx = pts[3 * i2] - x0;
  const ry = pts[3 * i2 + 1] - y0;
  const rz = pts[3 * i2 + 2] - z0;
  let nx = uy * rz - uz * ry;
  let ny = uz * rx - ux * rz;
  let nz = ux * ry - uy * rx;
  const nl = Math.sqrt(nx * nx + ny * ny + nz * nz);
  nx /= nl;
  ny /= nl;
  nz /= nl;
  let thickness = 0;
  for (let v = 1; v < count; v++) {
    const h = Math.abs((pts[3 * v] - x0) * nx + (pts[3 * v + 1] - y0) * ny + (pts[3 * v + 2] - z0) * nz);
    if (h > thickness) thickness = h;
  }
  if (thickness <= FLAT_TOL) return flatSlice(pts, ux, uy, uz, nx, ny, nz);

  return solidSlice(pts, planes);
}

function pointSlice(x: number, y: number, z: number): PolytopeSlice {
  return {
    kind: 'polytope',
    vertexCount: 1,
    vertices: Float64Array.of(x, y, z),
    faces: [],
    edgeCount: 0,
    edges: new Uint32Array(0),
  };
}

/** Coupe réduite à un segment : ses deux extrémités le long de u. */
function segmentSlice(pts: number[], ux: number, uy: number, uz: number): PolytopeSlice {
  let lo = 0;
  let hi = 0;
  let tLo = Infinity;
  let tHi = -Infinity;
  for (let v = 0; v < pts.length; v += 3) {
    const t = pts[v] * ux + pts[v + 1] * uy + pts[v + 2] * uz;
    if (t < tLo) {
      tLo = t;
      lo = v;
    }
    if (t > tHi) {
      tHi = t;
      hi = v;
    }
  }
  return {
    kind: 'polytope',
    vertexCount: 2,
    vertices: Float64Array.of(pts[lo], pts[lo + 1], pts[lo + 2], pts[hi], pts[hi + 1], pts[hi + 2]),
    faces: [],
    edgeCount: 1,
    edges: Uint32Array.of(0, 1),
  };
}

/**
 * Coupe plate : enveloppe convexe 2D des sommets dans le plan de normale n, en une seule face
 * (sens trigonométrique autour de n, n orientée pour que sa plus grande composante soit positive).
 */
function flatSlice(
  pts: number[],
  ux: number,
  uy: number,
  uz: number,
  nx: number,
  ny: number,
  nz: number,
): PolytopeSlice {
  const ax = Math.abs(nx);
  const ay = Math.abs(ny);
  const az = Math.abs(nz);
  const major = ax >= ay && ax >= az ? nx : ay >= az ? ny : nz;
  if (major < 0) {
    nx = -nx;
    ny = -ny;
    nz = -nz;
  }
  // Base directe (u, v, n) : v = n × u.
  const vx = ny * uz - nz * uy;
  const vy = nz * ux - nx * uz;
  const vz = nx * uy - ny * ux;
  const count = pts.length / 3;
  const s = new Float64Array(count);
  const t = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const px = pts[3 * i];
    const py = pts[3 * i + 1];
    const pz = pts[3 * i + 2];
    s[i] = px * ux + py * uy + pz * uz;
    t[i] = px * vx + py * vy + pz * vz;
  }
  const hull = convexHull2D(s, t);
  if (hull.length < 3) return segmentSlice(pts, ux, uy, uz);

  const vertices = new Float64Array(hull.length * 3);
  const edges = new Uint32Array(hull.length * 2);
  const face: number[] = [];
  for (let k = 0; k < hull.length; k++) {
    const src = 3 * hull[k];
    vertices[3 * k] = pts[src];
    vertices[3 * k + 1] = pts[src + 1];
    vertices[3 * k + 2] = pts[src + 2];
    face.push(k);
    edges[2 * k] = k;
    edges[2 * k + 1] = (k + 1) % hull.length;
  }
  return { kind: 'polytope', vertexCount: hull.length, vertices, faces: [face], edgeCount: hull.length, edges };
}

/**
 * Enveloppe convexe 2D (chaîne monotone d'Andrew), sens trigonométrique, sans points alignés
 * (à EPS près). Renvoie les indices des sommets de l'enveloppe.
 */
function convexHull2D(s: Float64Array, t: Float64Array): number[] {
  const order = Array.from(s, (_, i) => i).sort((i, j) => s[i] - s[j] || t[i] - t[j]);
  // Vrai si o → a → b ne tourne pas strictement à gauche (à EPS près en distance).
  const notLeft = (o: number, a: number, b: number): boolean => {
    const cross = (s[a] - s[o]) * (t[b] - t[o]) - (t[a] - t[o]) * (s[b] - s[o]);
    return cross <= EPS * Math.hypot(s[b] - s[o], t[b] - t[o]);
  };
  const lower: number[] = [];
  for (const p of order) {
    while (lower.length >= 2 && notLeft(lower[lower.length - 2], lower[lower.length - 1], p)) lower.pop();
    lower.push(p);
  }
  const upper: number[] = [];
  for (let k = order.length - 1; k >= 0; k--) {
    const p = order[k];
    while (upper.length >= 2 && notLeft(upper[upper.length - 2], upper[upper.length - 1], p)) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

/** Coupe solide : faces par plan, orientées vers l'extérieur ; arêtes = côtés uniques. */
function solidSlice(pts: number[], planes: Planes3D): PolytopeSlice {
  const { count: m, a, c } = planes;
  const count = pts.length / 3;
  const faces: number[][] = [];
  const faceKeys = new Set<string>();
  const used = new Uint8Array(count);
  const angle = new Float64Array(count);

  for (let p = 0; p < m; p++) {
    const ax = a[3 * p];
    const ay = a[3 * p + 1];
    const az = a[3 * p + 2];
    const cp = c[p];
    const members: number[] = [];
    for (let v = 0; v < count; v++) {
      const r = ax * pts[3 * v] + ay * pts[3 * v + 1] + az * pts[3 * v + 2] - cp;
      if (r >= -ON_PLANE_TOL) members.push(v);
    }
    if (members.length < 3) continue;

    // Base directe (u, v, a) du plan : u ⟂ a, v = a × u.
    let hx = 0;
    let hy = 0;
    let hz = 0;
    const bx = Math.abs(ax);
    const by = Math.abs(ay);
    const bz = Math.abs(az);
    if (bx <= by && bx <= bz) hx = 1;
    else if (by <= bz) hy = 1;
    else hz = 1;
    const dot = hx * ax + hy * ay + hz * az;
    let ux = hx - dot * ax;
    let uy = hy - dot * ay;
    let uz = hz - dot * az;
    const ul = Math.sqrt(ux * ux + uy * uy + uz * uz);
    ux /= ul;
    uy /= ul;
    uz /= ul;
    const vx = ay * uz - az * uy;
    const vy = az * ux - ax * uz;
    const vz = ax * uy - ay * ux;

    // Coordonnées 2D relatives au centroïde des sommets de la face.
    let gx = 0;
    let gy = 0;
    let gz = 0;
    for (const v of members) {
      gx += pts[3 * v];
      gy += pts[3 * v + 1];
      gz += pts[3 * v + 2];
    }
    gx /= members.length;
    gy /= members.length;
    gz /= members.length;
    const su: number[] = [];
    const sv: number[] = [];
    for (const v of members) {
      const dx = pts[3 * v] - gx;
      const dy = pts[3 * v + 1] - gy;
      const dz = pts[3 * v + 2] - gz;
      const pu = dx * ux + dy * uy + dz * uz;
      const pv = dx * vx + dy * vy + dz * vz;
      su.push(pu);
      sv.push(pv);
      angle[v] = Math.atan2(pv, pu);
    }
    if (collinear2D(su, sv)) continue;

    const face = members.slice().sort((i, j) => angle[i] - angle[j]);
    const key = members.join(',');
    if (faceKeys.has(key)) continue;
    faceKeys.add(key);
    faces.push(face);
    for (const v of face) used[v] = 1;
  }

  if (faces.length === 0) {
    // Ne devrait pas arriver pour une coupe d'étendue > FLAT_TOL dans les trois directions.
    return {
      kind: 'polytope',
      vertexCount: count,
      vertices: Float64Array.from(pts),
      faces: [],
      edgeCount: 0,
      edges: new Uint32Array(0),
    };
  }

  // Ne garde que les sommets portés par une face, dans l'ordre d'origine.
  const remap = new Int32Array(count).fill(-1);
  let kept = 0;
  for (let v = 0; v < count; v++) if (used[v]) remap[v] = kept++;
  const vertices = new Float64Array(kept * 3);
  for (let v = 0; v < count; v++) {
    const r = remap[v];
    if (r < 0) continue;
    vertices[3 * r] = pts[3 * v];
    vertices[3 * r + 1] = pts[3 * v + 1];
    vertices[3 * r + 2] = pts[3 * v + 2];
  }
  const outFaces = faces.map((f) => f.map((v) => remap[v]));

  const edgeList: number[] = [];
  const edgeKeys = new Set<number>();
  for (const f of outFaces) {
    for (let k = 0; k < f.length; k++) {
      const p = f[k];
      const q = f[(k + 1) % f.length];
      const lo = p < q ? p : q;
      const hi = p < q ? q : p;
      const key = lo * kept + hi;
      if (edgeKeys.has(key)) continue;
      edgeKeys.add(key);
      edgeList.push(lo, hi);
    }
  }

  return {
    kind: 'polytope',
    vertexCount: kept,
    vertices,
    faces: outFaces,
    edgeCount: edgeList.length / 2,
    edges: Uint32Array.from(edgeList),
  };
}

/** Vrai si les points 2D sont alignés à FLAT_TOL près. */
function collinear2D(su: number[], sv: number[]): boolean {
  const n = su.length;
  let far = 0;
  let best = 0;
  for (let k = 1; k < n; k++) {
    const d2 = (su[k] - su[0]) ** 2 + (sv[k] - sv[0]) ** 2;
    if (d2 > best) {
      best = d2;
      far = k;
    }
  }
  const len = Math.sqrt(best);
  if (len <= FLAT_TOL) return true;
  const dx = (su[far] - su[0]) / len;
  const dy = (sv[far] - sv[0]) / len;
  for (let k = 1; k < n; k++) {
    const h = Math.abs((su[k] - su[0]) * dy - (sv[k] - sv[0]) * dx);
    if (h > FLAT_TOL) return false;
  }
  return true;
}
