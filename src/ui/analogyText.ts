/**
 * Textes de l'onglet Analogie : noms des paires et phrase d'explication sous chaque vue.
 * `flat` : l'axe Z du solide (et W de la forme 4D) est resté droit, la forme est posée à plat.
 */
import type { ProjectionMode, ShapeKind } from '../math';
import type { ViewKind } from './state';

export type PaneKind = 'flat' | 'space' | 'hyper';

export interface PairText {
  /** « Cube », « Tesseract ». */
  readonly solid: string;
  readonly hyper: string;
  /** Avec l'article : « le cube », « du cube ». */
  readonly theSolid: string;
  readonly ofSolid: string;
}

export const PAIR_TEXT: Partial<Record<ShapeKind, PairText>> = {
  hypercube: { solid: 'Cube', hyper: 'Tesseract', theSolid: 'le cube', ofSolid: 'du cube' },
  hypersphere: { solid: 'Sphère', hyper: 'Hypersphère', theSolid: 'la sphère', ofSolid: 'de la sphère' },
  simplex: { solid: 'Tétraèdre', hyper: '5-cell', theSolid: 'le tétraèdre', ofSolid: 'du tétraèdre' },
  cell16: { solid: 'Octaèdre', hyper: '16-cell', theSolid: 'l’octaèdre', ofSolid: 'de l’octaèdre' },
};

export interface SentenceContext {
  readonly kind: ShapeKind;
  readonly pane: PaneKind;
  readonly view: ViewKind;
  readonly mode: ProjectionMode;
  readonly flat: boolean;
}

/** [posé à plat, incliné] */
type Pair = readonly [string, string];
type Table = Partial<Record<ShapeKind, Pair>>;

const SLICE_FLAT: Table = {
  hypercube: [
    'Posé à plat, le cube apparaît d’un coup comme un carré, qui ne change pas, puis disparaît d’un coup.',
    'Incliné, le cube apparaît comme un polygone qui change de forme : de 3 à 6 côtés selon la hauteur.',
  ],
  hypersphere: [
    'La sphère apparaît comme un disque qui grandit puis rétrécit.',
    'La sphère apparaît comme un disque qui grandit puis rétrécit. La tourner n’y change rien.',
  ],
  simplex: [
    'Le tétraèdre apparaît d’un coup comme un grand triangle, sa base, qui rétrécit jusqu’à un point.',
    'Incliné, le tétraèdre apparaît comme un triangle ou un quadrilatère, selon la hauteur.',
  ],
  cell16: [
    'L’octaèdre apparaît comme un point, qui devient un carré, puis redevient un point.',
    'Incliné, l’octaèdre apparaît comme un polygone, en général à 4 ou 6 côtés.',
  ],
};

const SLICE_HYPER: Table = {
  hypercube: [
    'Le tesseract fait pareil : un cube apparaît d’un coup, ne change pas, puis disparaît d’un coup.',
    'Le tesseract fait pareil : un solide qui change de forme. C’est le polygone du cube, étiré en prisme.',
  ],
  hypersphere: [
    'L’hypersphère fait pareil : une boule qui grandit puis rétrécit.',
    'L’hypersphère fait pareil : une boule qui grandit puis rétrécit. La tourner n’y change rien.',
  ],
  simplex: [
    'Le 5-cell fait pareil : un grand tétraèdre, sa base, qui rétrécit jusqu’à un point. Il apparaît un peu plus tard, à −0,25 au lieu de −0,33.',
    'Le 5-cell fait pareil : un tétraèdre ou un prisme à base triangulaire, selon la position en W.',
  ],
  cell16: [
    'Le 16-cell fait pareil : un point, qui devient un octaèdre, puis redevient un point.',
    'Le 16-cell fait pareil : un solide à facettes, qui change de forme selon la position en W.',
  ],
};

const PROJ_FLAT: Table = {
  hypercube: [
    'Vu du dessus, le cube devient un carré dans un carré : la face la plus proche de l’œil paraît plus grande.',
    'L’ombre du cube est plate : des arêtes semblent se croiser, alors qu’elles ne se touchent pas en 3D.',
  ],
  hypersphere: [
    'L’ombre de la sphère remplit un disque : ses deux moitiés se superposent.',
    'L’ombre de la sphère remplit un disque : ses deux moitiés se superposent.',
  ],
  simplex: [
    'Vu du dessus, le tétraèdre devient un triangle avec un point au centre : sa pointe.',
    'L’ombre du tétraèdre est plate : un triangle, ou un quadrilatère avec ses diagonales.',
  ],
  cell16: [
    'Vu du dessus, l’octaèdre devient un carré et ses diagonales : ses deux pointes se superposent au centre.',
    'L’ombre de l’octaèdre est plate : des arêtes semblent se croiser, alors qu’elles ne se touchent pas en 3D.',
  ],
};

const PROJ_HYPER: Table = {
  hypercube: [
    'Le tesseract devient un cube dans un cube : le cube le plus proche en W paraît plus grand.',
    'L’ombre du tesseract est en 3D : ses arêtes semblent se croiser, mais ne se touchent pas en 4D.',
  ],
  hypersphere: [
    'L’ombre de l’hypersphère remplit une boule : ses deux moitiés se superposent.',
    'L’ombre de l’hypersphère remplit une boule : ses deux moitiés se superposent.',
  ],
  simplex: [
    'Le 5-cell devient un tétraèdre avec un point au centre : sa pointe, tournée vers W.',
    'L’ombre du 5-cell est en 3D : chacun de ses 5 sommets est relié à tous les autres.',
  ],
  cell16: [
    'Le 16-cell devient un octaèdre et ses diagonales : ses deux pointes se superposent au centre.',
    'L’ombre du 16-cell est en 3D : ses arêtes semblent se croiser, mais ne se touchent pas en 4D.',
  ],
};

export function sentence(c: SentenceContext): string {
  const text = PAIR_TEXT[c.kind];
  if (!text) return '';
  if (c.pane === 'space') {
    if (c.view === 'slice') {
      return `Vu de l’extérieur, le plan traverse ${text.theSolid}. L’habitant du plan ne connaît que la trace lumineuse.`;
    }
    return c.mode === 'perspective'
      ? `L’œil est en haut : ses rayons passent par ${text.theSolid} et dessinent son ombre sur le plan.`
      : `Les rayons sont parallèles : l’ombre ${text.ofSolid} ne dépend pas de sa hauteur.`;
  }
  // Sans perspective, le cube (et le tesseract) posé à plat se replie sur une seule face.
  if (c.view === 'projection' && c.mode === 'orthographic' && c.flat && c.kind === 'hypercube') {
    return c.pane === 'flat'
      ? 'Sans perspective, le dessus et le dessous du cube se superposent : il ne reste qu’un carré.'
      : 'Sans perspective, les deux cubes extrêmes du tesseract se superposent : il ne reste qu’un cube.';
  }
  const flat = c.pane === 'flat';
  const table = c.view === 'slice' ? (flat ? SLICE_FLAT : SLICE_HYPER) : flat ? PROJ_FLAT : PROJ_HYPER;
  return table[c.kind]?.[c.flat ? 0 : 1] ?? '';
}
