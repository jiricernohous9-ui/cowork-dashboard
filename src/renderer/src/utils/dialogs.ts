export function confirmDialog(message: string, danger = false): Promise<boolean> {
  return new Promise(resolve => {
    window.dispatchEvent(new CustomEvent('show-confirm', { detail: { message, danger, resolve }}));
  });
}

export function promptDialog(message: string, defaultValue = ''): Promise<string | null> {
  return new Promise(resolve => {
    window.dispatchEvent(new CustomEvent('show-prompt', { detail: { message, defaultValue, resolve }}));
  });
}

export function showToast(message: string, type: 'success' | 'error' | 'info' = 'info') {
  window.dispatchEvent(new CustomEvent('show-toast', { detail: { message, type }}));
}
