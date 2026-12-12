import { describe, expect, it } from 'vitest';
import { axisLabel, planeLabel, rotationPlanes } from './index';

describe('axisLabel', () => {
  it('nomme les 8 axes X Y Z W V U T S', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7].map(axisLabel).join('')).toBe('XYZWVUTS');
  });

  it('refuse un axe hors de [0, 7]', () => {
    expect(() => axisLabel(-1)).toThrow(RangeError);
    expect(() => axisLabel(8)).toThrow(RangeError);
    expect(() => axisLabel(1.5)).toThrow(RangeError);
  });
});

describe('rotationPlanes', () => {
  it('donne les 6 plans du 4D dans l’ordre lexicographique', () => {
    expect(rotationPlanes(4)).toEqual([
      [0, 1],
      [0, 2],
      [0, 3],
      [1, 2],
      [1, 3],
      [2, 3],
    ]);
  });

  it.each([4, 5, 6, 7, 8])('donne n(n−1)/2 plans distincts, i < j, triés, en %iD', (n) => {
    const planes = rotationPlanes(n);
    expect(planes).toHaveLength((n * (n - 1)) / 2);
    for (const [i, j] of planes) {
      expect(0 <= i && i < j && j < n).toBe(true);
    }
    for (let k = 1; k < planes.length; k++) {
      const [a, b] = planes[k - 1];
      const [c, d] = planes[k];
      expect(a < c || (a === c && b < d)).toBe(true);
    }
  });

  it('compte 28 plans en 8D et renvoie un tableau neuf à chaque appel', () => {
    expect(rotationPlanes(8)).toHaveLength(28);
    expect(rotationPlanes(4)).not.toBe(rotationPlanes(4));
  });

  it('refuse une dimension invalide', () => {
    expect(() => rotationPlanes(-1)).toThrow(RangeError);
    expect(() => rotationPlanes(2.5)).toThrow(RangeError);
  });
});

describe('planeLabel', () => {
  it('concatène les noms des deux axes', () => {
    expect(planeLabel([0, 3])).toBe('XW');
    expect(planeLabel([0, 1])).toBe('XY');
    expect(planeLabel([6, 7])).toBe('TS');
  });

  it('nomme les 6 plans du 4D', () => {
    expect(rotationPlanes(4).map(planeLabel)).toEqual(['XY', 'XZ', 'XW', 'YZ', 'YW', 'ZW']);
  });
});
