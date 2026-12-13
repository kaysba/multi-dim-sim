/**
 * Messages superposés au canvas : erreurs discrètes. (Le message « Aucune intersection »
 * vit dans le dock du curseur W, voir dock.ts.)
 */
export interface Overlay {
  /** Message d'erreur (null pour effacer). */
  setError(message: string | null): void;
}

export function createOverlay(host: HTMLElement): Overlay {
  const error = document.createElement('div');
  error.className = 'error-banner';
  error.setAttribute('role', 'status');
  error.setAttribute('aria-live', 'polite');
  error.hidden = true;

  host.append(error);

  return {
    setError(message) {
      const next = message ?? '';
      if (error.textContent === next && error.hidden === !message) return;
      error.textContent = next;
      error.hidden = !message;
    },
  };
}
