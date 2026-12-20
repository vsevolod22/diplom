import { useSyncExternalStore } from 'react';

const key = 'oci-vision:theme';
const listeners = new Set<() => void>();

function currentTheme() {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

function applyTheme(theme: 'dark' | 'light') {
  document.documentElement.dataset.theme = theme;
  listeners.forEach((notify) => notify());
}

function syncTheme(event: StorageEvent) {
  if (event.key === key || event.key === null) {
    applyTheme(event.newValue === 'light' ? 'light' : 'dark');
  }
}

function subscribe(notify: () => void) {
  if (!listeners.size) {
    window.addEventListener('storage', syncTheme);
  }

  listeners.add(notify);

  return () => {
    listeners.delete(notify);

    if (!listeners.size) {
      window.removeEventListener('storage', syncTheme);
    }
  };
}

export function toggleTheme() {
  const next = currentTheme() === 'light' ? 'dark' : 'light';
  applyTheme(next);
  try {
    localStorage.setItem(key, next);
  } catch {
    // Keep the choice for this tab when storage is disabled.
  }
}

export function useTheme() {
  return useSyncExternalStore(subscribe, currentTheme);
}
