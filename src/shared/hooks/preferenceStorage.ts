import { scanSession } from '@/shared/api/auth/scanSession';

type Listener = () => void;

export function canWritePreference(key: string, demo: boolean, generation: number) {
  return Boolean(key) && (demo || scanSession().generation === generation);
}

export function readStoredPreference(key: string) {
  try {
    return key ? window.localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

export function decodePreference<T>(raw: string | null, initial: T, parse: (raw: unknown) => T): T {
  try {
    return raw === null ? initial : parse(JSON.parse(raw));
  } catch {
    return initial;
  }
}

// Each store owns its storage event policy and its own first/last subscription lifecycle.
export function createPreferenceSubscriptions(storageChanged: (event: StorageEvent) => void) {
  const listeners = new Map<string, Set<Listener>>();

  function notifyGroup(group: Set<Listener> | undefined) {
    group?.forEach((listener) => listener());
  }

  function notify(key: string | null) {
    if (key === null) {
      listeners.forEach(notifyGroup);
    } else {
      notifyGroup(listeners.get(key));
    }
  }

  function subscribe(key: string, listener: Listener) {
    if (!listeners.size) {
      window.addEventListener('storage', storageChanged);
    }

    const group = listeners.get(key) ?? new Set<Listener>();
    group.add(listener);
    listeners.set(key, group);

    return () => {
      group.delete(listener);

      if (!group.size) {
        listeners.delete(key);
      }

      if (!listeners.size) {
        window.removeEventListener('storage', storageChanged);
      }
    };
  }

  return { subscribe, notify };
}
