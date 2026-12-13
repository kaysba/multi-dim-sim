/**
 * Briques d'interface en HTML natif : curseurs, groupes segmentés, listes, boutons.
 * Utilisées par le panneau et par le curseur W ancré en bas du canvas.
 */

/** Plage utile d'un axe de coupe ([min, max] dans le repère vue), ou null si inconnue. */
export type Extent = readonly [number, number] | null;

let uid = 0;
export const nextId = (prefix: string): string => `${prefix}-${++uid}`;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  attrs?: Record<string, string>,
  children?: (Node | string)[],
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (attrs) for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (children) el.append(...children);
  return el;
}

const nf2 = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf0 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
export const sign = (v: number): string => (v > 0 ? '+' : v < 0 ? '−' : '');

export const fmtAngle = (deg: number): string => {
  const r = Math.round(deg);
  return `${sign(r)}${nf0.format(Math.abs(r))}°`;
};
export const fmtSpeed = (deg: number): string => {
  const r = Math.round(deg);
  return `${sign(r)}${nf0.format(Math.abs(r))}°/s`;
};
export const fmtOffset = (v: number): string => {
  const r = Math.round(v * 100) / 100;
  return `${sign(r)}${nf2.format(Math.abs(r))}`;
};
export const fmtDistance = (v: number): string => nf2.format(v);

export interface RangeOptions {
  label: string;
  /** Complément lu par les lecteurs d'écran seulement (ex. nom du plan). */
  srSuffix?: string;
  min: number;
  max: number;
  step: number;
  value: number;
  format: (v: number) => string;
  onInput: (v: number) => void;
  /** Libellés aux deux extrémités (ex. kata / ana), sous le curseur. */
  ends?: [string, string];
  className?: string;
  /** Une seule ligne : libellé masqué, curseur puis valeur (lignes compactes des plans). */
  inline?: boolean;
}

export interface RangeControl {
  /** Conteneur prêt à l'emploi (libellé, valeur, curseur). */
  readonly root: HTMLElement;
  readonly label: HTMLLabelElement;
  readonly output: HTMLOutputElement;
  readonly input: HTMLInputElement;
  /** true tant que l'utilisateur fait glisser le curseur. */
  readonly dragging: () => boolean;
  /** Affiche une valeur ; `announce` = false ne touche pas à aria-valuetext. */
  set(value: number, announce?: boolean): void;
  setBounds(min: number, max: number): void;
  /** Bande pleine couleur sur le rail entre lo et hi (unités du curseur) ; null pour l'effacer. */
  setBand(band: Extent): void;
}

export function range(o: RangeOptions): RangeControl {
  const id = nextId('rng');
  const label = h('label', 'field-label', { for: id }, [o.label]);
  if (o.srSuffix) label.append(h('span', 'sr-only', undefined, [` ${o.srSuffix}`]));
  // <output> a le rôle implicite « status » (région live) : on coupe les annonces, le curseur
  // porte déjà aria-valuetext.
  const output = h('output', 'field-value', { for: id, 'aria-live': 'off' });
  const input = h('input', 'range', {
    id,
    type: 'range',
    min: String(o.min),
    max: String(o.max),
    step: String(o.step),
  });
  const root = o.inline
    ? h('div', `field field-inline ${o.className ?? ''}`.trim(), undefined, [
        h('span', 'sr-only', undefined, [label]),
        input,
        output,
      ])
    : h('div', `field ${o.className ?? ''}`.trim(), undefined, [h('div', 'field-head', undefined, [label, output]), input]);
  if (o.ends) {
    root.append(
      h('div', 'field-ends', { 'aria-hidden': 'true' }, [
        h('span', undefined, undefined, [o.ends[0]]),
        h('span', undefined, undefined, [o.ends[1]]),
      ]),
    );
  }

  let min = o.min;
  let max = o.max;
  let isDragging = false;
  input.addEventListener('pointerdown', () => (isDragging = true));
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture', 'change', 'blur']) {
    input.addEventListener(ev, () => (isDragging = false));
  }

  const announce = (v: number): void => input.setAttribute('aria-valuetext', o.format(v));
  const show = (v: number, withAria: boolean): void => {
    const text = o.format(v);
    if (output.textContent !== text) output.textContent = text;
    if (withAria) announce(v);
  };
  input.addEventListener('input', () => {
    const v = input.valueAsNumber;
    if (!Number.isFinite(v)) return;
    show(v, true);
    o.onInput(v);
  });
  // Valeur parlée à jour dès que le curseur reçoit le focus (même pendant l'animation).
  input.addEventListener('focus', () => {
    const v = input.valueAsNumber;
    if (Number.isFinite(v)) announce(v);
  });

  const set = (v: number, withAria = true): void => {
    input.value = String(v);
    show(v, withAria);
  };
  const setBounds = (lo: number, hi: number): void => {
    min = lo;
    max = hi;
    input.min = String(lo);
    input.max = String(hi);
  };
  const setBand = (band: Extent): void => {
    const span = max - min;
    if (!band || !(span > 0) || !Number.isFinite(band[0]) || !Number.isFinite(band[1]) || band[1] < band[0]) {
      input.classList.remove('has-band');
      return;
    }
    const lo = Math.min(1, Math.max(0, (band[0] - min) / span));
    const hi = Math.min(1, Math.max(0, (band[1] - min) / span));
    input.style.setProperty('--band-lo', lo.toFixed(4));
    input.style.setProperty('--band-hi', hi.toFixed(4));
    input.classList.add('has-band');
  };
  set(o.value);
  return { root, label, output, input, dragging: () => isDragging, set, setBounds, setBand };
}

export interface Segmented {
  readonly root: HTMLElement;
  sync(): void;
}

export function segmented<T extends string>(
  groupLabel: string,
  options: { value: T; text: string }[],
  get: () => T,
  set: (v: T) => void,
): Segmented {
  const root = h('div', 'segmented', { role: 'group', 'aria-label': groupLabel });
  const buttons = options.map((opt) => {
    const b = h('button', 'seg-btn', { type: 'button' }, [opt.text]);
    b.addEventListener('click', () => {
      set(opt.value);
      sync();
    });
    root.append(b);
    return { b, value: opt.value };
  });
  const sync = (): void => {
    const current = get();
    for (const { b, value } of buttons) b.setAttribute('aria-pressed', String(value === current));
  };
  sync();
  return { root, sync };
}

export function selectField(labelText: string, className: string): { root: HTMLElement; select: HTMLSelectElement } {
  const id = nextId('sel');
  const select = h('select', 'select', { id });
  const root = h('div', `select-field ${className}`, undefined, [
    h('label', 'field-label', { for: id }, [labelText]),
    select,
  ]);
  return { root, select };
}

export function button(className: string, html: string, onClick: () => void): HTMLButtonElement {
  const b = h('button', className, { type: 'button' });
  b.innerHTML = html;
  b.addEventListener('click', onClick);
  return b;
}

const svg = (path: string): string =>
  `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="${path}"/></svg>`;
export const ICON_PLAY = svg('M8 5v14l11-7z');
export const ICON_PAUSE = svg('M7 5h4v14H7zM13 5h4v14h-4z');
export const ICON_RESET = svg('M12 5V2L7 6l5 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z');
export const ICON_STOP = svg('M7 7h10v10H7z');
export const ICON_RANDOM = svg(
  'M10.6 9.2 5.4 4 4 5.4l5.2 5.2 1.4-1.4zM14.5 4l2 2L4 18.6 5.4 20 18 7.5l2 2V4h-5.5zm.3 9.4-1.4 1.4 3.1 3.1L14.5 20H20v-5.5l-2 2-3.2-3.1z',
);
export const ICON_CENTER = svg(
  'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm8.9 3A9 9 0 0 0 13 3.1V1h-2v2.1A9 9 0 0 0 3.1 11H1v2h2.1a9 9 0 0 0 7.9 7.9V23h2v-2.1a9 9 0 0 0 7.9-7.9H23v-2h-2.1zM12 19a7 7 0 1 1 0-14 7 7 0 0 1 0 14z',
);
