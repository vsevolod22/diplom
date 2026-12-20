import { useCallback, useMemo, useSyncExternalStore, type SetStateAction } from 'react';
import { useScanSession } from '@/shared/api/auth/useScanSession';
import { scanSession } from '@/shared/api/auth/scanSession';

// An object distinguishes an unsaved value from the identical string after a successful retry.
const fallback = new Map<string, { raw: string }>();
const listeners = new Map<string, Set<() => void>>();

export type WorkspacePreferencePersistence = {
  readonly failed: boolean;
  readonly retry: () => boolean;
};

export function workspacePreferenceStorageKey(name: string, demo: boolean, subject = scanSession().subject) {
  const owner = demo ? 'demo' : subject ? `user:${encodeURIComponent(subject)}` : '';

  return owner && `oci-vision:v1:${owner}:${encodeURIComponent(name)}`;
}

function read(key: string) {
  if (!key) {
    return null;
  }

  const cached = fallback.get(key);

  if (cached !== undefined) {
    return cached;
  }

  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, raw: string) {
  try {
    window.localStorage.setItem(key, raw);
    fallback.delete(key);
  } catch {
    if (fallback.get(key)?.raw === raw) {
      return false;
    }

    fallback.set(key, { raw });
  }
  listeners.get(key)?.forEach((listener) => listener());

  return !fallback.has(key);
}

function storageChanged(event: StorageEvent) {
  if (event.key === null) {
    fallback.clear();
    listeners.forEach((group) => group.forEach((notify) => notify()));
  } else {
    fallback.delete(event.key);
    listeners.get(event.key)?.forEach((notify) => notify());
  }
}

function subscribe(key: string, notify: () => void) {
  if (!listeners.size) {
    window.addEventListener('storage', storageChanged);
  }

  const group = listeners.get(key) ?? new Set<() => void>();
  group.add(notify);
  listeners.set(key, group);

  return () => {
    group.delete(notify);

    if (!group.size) {
      listeners.delete(key);
    }

    if (!listeners.size) {
      window.removeEventListener('storage', storageChanged);
    }
  };
}

export function useWorkspacePreference<T>(
  name: string,
  demo: boolean,
  initial: T,
  parse: (raw: unknown) => T,
) {
  const { subject, generation } = useScanSession();
  const key = workspacePreferenceStorageKey(name, demo, subject);
  const subscribeKey = useCallback((notify: () => void) => subscribe(key, notify), [key]);
  const snapshot = useSyncExternalStore(
    subscribeKey,
    () => read(key),
    () => null,
  );
  const failed = snapshot !== null && typeof snapshot === 'object';
  const raw = failed ? snapshot.raw : snapshot;
  const decode = useCallback(
    (value: string | null) => {
      try {
        return value === null ? initial : parse(JSON.parse(value));
      } catch {
        return initial;
      }
    },
    [initial, parse],
  );
  const value = useMemo(() => decode(raw), [raw, decode]);
  const update = useCallback(
    (action: SetStateAction<T>) => {
      if (!key || (!demo && scanSession().generation !== generation)) {
        return;
      }

      const current = read(key);
      const previous = typeof current === 'string' ? current : (current?.raw ?? null);
      const next = typeof action === 'function' ? (action as (current: T) => T)(decode(previous)) : action;
      const serialized = JSON.stringify(next);

      if (current === serialized || serialized === undefined) {
        return;
      }

      write(key, serialized);
    },
    [decode, demo, generation, key],
  );
  const retry = useCallback(() => {
    if (!key || (!demo && scanSession().generation !== generation)) {
      return false;
    }

    const pending = fallback.get(key);

    return pending === undefined || write(key, pending.raw);
  }, [demo, generation, key]);
  const persistence = useMemo<WorkspacePreferencePersistence>(() => ({ failed, retry }), [failed, retry]);

  return [value, update, persistence] as const;
}
