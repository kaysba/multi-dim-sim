/**
 * Hypersphère S^{n−1} ⊂ ℝⁿ de rayon 1, centrée à l'origine (n = 4 … 8).
 *
 * La coupe (vue coupe) est exacte : sphère de rayon √(1 − Σw²), voir slice.ts. Le fil de fer
 * ci-dessous ne sert qu'à la vue projection : c'est un ensemble de cercles tracés SUR la sphère,
 * chacun discrétisé en SPHERE_SEGMENTS = 64 segments (cercle fermé : 64 sommets, 64 arêtes).
 *
 * 1. Squelette : les grands cercles des n(n−1)/2 plans de coordonnées (i, j), i < j, dans l'ordre
 *    de rotationPlanes : x = cos t·e_i + sin t·e_j. Chaque pôle ±e_k est sur les n − 1 grands cercles
 *    des plans contenant l'axe k. Ensemble invariant par toutes les symétries de l'hypercube
 *    (permutations et changements de signe des axes).
 * 2. Parallèles : cercles de rayon √3/2 centrés en ±½·e_k (à 60° du pôle ±e_k), dans un plan de
 *    coordonnées (i, j) orthogonal à e_k : x = ±½·e_k + (√3/2)(cos t·e_i + sin t·e_j).
 *    Pour l'axe k, les plans candidats sont ceux des 3 axes qui le suivent cycliquement
 *    a = k+1, b = k+2, c = k+3 (mod n), dans l'ordre (a, b), (b, c), (a, c) ; on en garde
 *    m = parallelsPerPole(n) par pôle : le plus grand m ≤ 3 tel que le fil de fer tienne dans
 *    SPHERE_VERTEX_BUDGET = 3072 sommets (48 cercles de 64 segments). Boucles : k croissant, puis
 *    signe + puis −, puis plans dans l'ordre ci-dessus.
 *
 *      n   grands cercles   parallèles (m)   cercles   sommets = arêtes
 *      4          6             24 (3)          30          1920
 *      5         10             30 (3)          40          2560
 *      6         15             24 (2)          39          2496
 *      7         21             14 (1)          35          2240
 *      8         28             16 (1)          44          2816
 *
 *    En 4D, les 3 axes qui suivent k sont tous les autres axes : on a TOUS les parallèles ±½·e_k
 *    des plans ⟂ e_k, et le fil de fer entier est invariant par les 384 symétries du tesseract
 *    (comme une sphère armillaire à trois axes, étendue à quatre). Au-delà, le budget impose un
 *    sous-ensemble, invariant par permutation circulaire des axes et par changements de signe.
 *
 * Pourquoi ce choix (comparé sur des rendus des vues projection, perspective et orthographique) :
 * - les grands cercles seuls sont trop clairsemés en 4D (6 cercles) et concentrent le dessin sur
 *   les pôles ; les parallèles, décentrés, remplissent le volume : en 4D et 5D la silhouette reste
 *   ronde et la densité régulière quelle que soit la rotation, et chaque rotation (i, j) déplace
 *   visiblement des cercles (ceux des plans qui partagent un seul axe avec (i, j)). De 6D à 8D,
 *   certaines rotations projettent plusieurs axes presque dans un même plan et aplatissent des
 *   faisceaux de cercles : c'est inévitable avec quelques dizaines de cercles liés aux axes (le
 *   même effet existe pour l'hypercube) ;
 * - sans rotation, les parallèles centrés en ±½·e_W des plans XY, XZ, YZ sont des grands cercles
 *   des sphères de coupe en w = ±½ (rayon √3/2) : lien direct avec la vue coupe ;
 * - écartés : fibres de Hopf (4D seulement, pelote peu lisible en perspective d ≥ 1.5), empilement de
 *   tranches selon W (joli sans rotation, déformé et bosselé dès qu'on tourne dans XW), grands
 *   cercles aléatoires (aucune structure).
 * Les sommets du fil de fer sont des points d'échantillonnage, pas des sommets géométriques.
 */
import type { SphereShape } from '../types';

/** Nombre de segments (et de sommets) par cercle ; multiple de 4 (table de cosinus symétrique). */
export const SPHERE_SEGMENTS = 64;

/** Budget de sommets du fil de fer (≈ 3000, voir le tableau ci-dessus). */
export const SPHERE_VERTEX_BUDGET = 3072;

/** Hauteur des parallèles le long de leur axe (cercles de rayon √(1 − h²) = √3/2). */
export const PARALLEL_HEIGHT = 0.5;

/** Un cercle du fil de fer : centre = sign · height · e_axis (axis = −1 : grand cercle), plan (i, j). */
export interface SphereCircle {
  /** Axe portant le centre, ou −1 pour un grand cercle (centre à l'origine). */
  readonly axis: number;
  /** +1 ou −1 (sans objet pour un grand cercle : +1). */
  readonly sign: 1 | -1;
  /** Plan du cercle, i < j. */
  readonly i: number;
  readonly j: number;
  readonly radius: number;
}

export function hypersphereName(n: number): string {
  return n === 3 ? 'Sphère' : `Hypersphère ${n}D`;
}

/** Nombre de parallèles par pôle en dimension n (3 en 4D et 5D, 2 en 6D, 1 en 7D et 8D). */
export function parallelsPerPole(n: number): number {
  if (n === 3) return 1; // un seul plan de coordonnées est orthogonal à l'axe du pôle
  const great = (n * (n - 1)) / 2;
  for (let m = 3; m >= 1; m--) {
    if ((great + 2 * n * m) * SPHERE_SEGMENTS <= SPHERE_VERTEX_BUDGET) return m;
  }
  return 0;
}

/** Liste des cercles du fil de fer, dans l'ordre de stockage. */
export function hypersphereCircles(n: number): SphereCircle[] {
  const circles: SphereCircle[] = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) circles.push({ axis: -1, sign: 1, i, j, radius: 1 });
  }
  const m = parallelsPerPole(n);
  const r = Math.sqrt(1 - PARALLEL_HEIGHT * PARALLEL_HEIGHT);
  for (let k = 0; k < n; k++) {
    const a = (k + 1) % n;
    const b = (k + 2) % n;
    const c = (k + 3) % n;
    const planes: [number, number][] = [
      [a, b],
      [b, c],
      [a, c],
    ];
    for (const sign of [1, -1] as const) {
      for (let p = 0; p < m; p++) {
        const [x, y] = planes[p];
        circles.push({ axis: k, sign, i: Math.min(x, y), j: Math.max(x, y), radius: r });
      }
    }
  }
  return circles;
}

/**
 * cos et sin de 2πq/seg (q = 0 … seg−1), symétriques à l'arrondi près : les valeurs d'un quadrant
 * sont recopiées dans les autres, de sorte que l'échantillonnage est exactement invariant par
 * t → −t, t → π − t et t → π/2 − t (cos(π/2) vaut exactement 0).
 */
function unitCircleTable(seg: number): { cos: Float64Array; sin: Float64Array } {
  const quarter = seg / 4;
  const base = new Float64Array(quarter + 1);
  for (let q = 0; q < quarter; q++) base[q] = Math.cos((Math.PI / 2) * (q / quarter));
  base[quarter] = 0;
  const neg = (x: number): number => (x === 0 ? 0 : -x);
  const cos = new Float64Array(seg);
  const sin = new Float64Array(seg);
  for (let q = 0; q < seg; q++) {
    const r = q % quarter;
    const quadrant = (q - r) / quarter;
    const c = base[r];
    const s = base[quarter - r];
    if (quadrant === 0) {
      cos[q] = c;
      sin[q] = s;
    } else if (quadrant === 1) {
      cos[q] = neg(s);
      sin[q] = c;
    } else if (quadrant === 2) {
      cos[q] = neg(c);
      sin[q] = neg(s);
    } else {
      cos[q] = s;
      sin[q] = neg(c);
    }
  }
  return { cos, sin };
}

/** Construit l'hypersphère de dimension n (n validé par l'appelant). */
export function createHypersphere(n: number): SphereShape {
  const seg = SPHERE_SEGMENTS;
  const circles = hypersphereCircles(n);
  const { cos, sin } = unitCircleTable(seg);

  const vertexCount = circles.length * seg;
  const vertices = new Float64Array(vertexCount * n);
  const edges = new Uint32Array(vertexCount * 2);
  circles.forEach((circle, ci) => {
    const first = ci * seg;
    const center = circle.axis < 0 ? 0 : circle.sign * PARALLEL_HEIGHT;
    for (let q = 0; q < seg; q++) {
      const v = first + q;
      const base = v * n;
      if (circle.axis >= 0) vertices[base + circle.axis] = center;
      vertices[base + circle.i] = circle.radius * cos[q];
      vertices[base + circle.j] = circle.radius * sin[q];
      edges[2 * v] = v;
      edges[2 * v + 1] = first + ((q + 1) % seg);
    }
  });

  return {
    kind: 'sphere',
    spec: { kind: 'hypersphere', dim: n },
    name: hypersphereName(n),
    dim: n,
    radius: 1,
    wireframe: { dim: n, vertexCount, vertices, edgeCount: vertexCount, edges },
  };
}
