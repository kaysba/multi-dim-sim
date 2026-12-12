/**
 * Messages superposés au canvas : « Aucune intersection » et erreurs discrètes.
 */
export interface Overlay {
  setEmpty(visible: boolean): void;
  /** Message d'erreur (null pour effacer). */
  setError(message: string | null): void;
}

export function createOverlay(host: HTMLElement): Overlay {
  const empty = document.createElement('div');
  empty.className = 'notice';
  empty.setAttribute('role', 'status');
  empty.textContent = 'Aucune intersection';
  empty.hidden = true;

  const error = document.createElement('div');
  error.className = 'error-banner';
  error.setAttribute('role', 'status');
  error.setAttribute('aria-live', 'polite');
  error.hidden = true;

  host.append(empty, error);

  return {
    setEmpty(visible) {
      if (empty.hidden === !visible) return;
      empty.hidden = !visible;
    },
    setError(message) {
      const next = message ?? '';
      if (error.textContent === next && error.hidden === !message) return;
      error.textContent = next;
      error.hidden = !message;
    },
  };
}
