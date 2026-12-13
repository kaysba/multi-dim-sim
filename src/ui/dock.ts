/**
 * Commande signature : le curseur ana/kata (W) ancré en bas du canvas, en vue Coupe.
 * Son rail est le dégradé kata → ivoire → ana ; la plage utile (axisExtent) est en pleine
 * couleur, le reste atténué. Il porte aussi le message « Aucune intersection » avec la direction
 * dans laquelle ramener le curseur.
 */
import * as THREE from 'three';
import { depthColor, depthGradientCss } from '../render/materials';
import { ICON_CENTER, button, fmtOffset, h, range, type Extent, type RangeControl } from './controls';

export interface DockCallbacks {
  onInput(value: number): void;
  onRecenter(): void;
}

export interface Dock {
  readonly element: HTMLElement;
  readonly control: RangeControl;
  setVisible(visible: boolean): void;
  /** Nom de l'axe et des deux extrémités (onglet Analogie). */
  setAxis(label: string, low: string, high: string): void;
  /** Valeur affichée (et teinte du curseur). */
  set(value: number, announce?: boolean): void;
  setExtent(extent: Extent): void;
  /** Message sous le rail (null pour l'effacer). */
  setMessage(text: string | null): void;
}

export function createDock(callbacks: DockCallbacks, extra?: HTMLElement): Dock {
  const scratch = new THREE.Color();
  const root = h('div', 'dock');
  root.hidden = true;
  root.style.setProperty('--rail', depthGradientCss());

  const tint = (v: number): void => {
    root.style.setProperty('--w-color', depthColor(v, scratch).getStyle());
  };

  const control = range({
    label: 'Position en W',
    min: -1,
    max: 1,
    step: 0.005,
    value: 0,
    format: fmtOffset,
    onInput: (v) => {
      tint(v);
      callbacks.onInput(v);
    },
    className: 'field-rail',
  });
  control.input.classList.add('rail');
  tint(0);

  const recenter = button('btn btn-quiet', `${ICON_CENTER}<span>Recentrer</span>`, () => {
    callbacks.onRecenter();
  });
  recenter.setAttribute('aria-label', 'Recentrer la coupe');

  const message = h('p', 'dock-msg', { role: 'status' });
  message.hidden = true;

  const low = h('span', 'end-kata', undefined, ['kata −W']);
  const high = h('span', 'end-ana', undefined, ['+W ana']);

  root.append(
    h('div', 'dock-head', undefined, [control.label, control.output, ...(extra ? [extra] : []), recenter]),
    control.input,
    h('div', 'dock-ends', { 'aria-hidden': 'true' }, [
      low,
      h('span', 'end-mid', undefined, ['0']),
      high,
    ]),
    message,
  );

  return {
    element: root,
    control,
    setVisible(visible) {
      if (root.hidden === !visible) return;
      root.hidden = !visible;
    },
    setAxis(label, lowText, highText) {
      control.label.textContent = label;
      low.textContent = lowText;
      high.textContent = highText;
    },
    set(value, announce) {
      control.set(value, announce);
      tint(value);
    },
    setExtent(extent) {
      control.setBand(extent);
    },
    setMessage(text) {
      const next = text ?? '';
      if (message.textContent === next && message.hidden === !text) return;
      message.textContent = next;
      message.hidden = !text;
    },
  };
}
