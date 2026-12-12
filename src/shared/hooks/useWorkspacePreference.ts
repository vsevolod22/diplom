import { useCallback, useMemo, useSyncExternalStore, type SetStateAction } from 'react';
import { useScanSession } from '@/shared/api/auth/useScanSession';
import { scanSession } from '@/shared/api/auth/scanSession';

const fallback = new Map<string, string>();
const listeners = new Map<string, Set<() => void>>();

export function workspacePreferenceStorageKey(name: string, demo: boolean, subject = scanSession().subject) {
  const owner = demo ? 'demo' : subject ? `user:${encodeURIComponent(subject)}` : '';
  return owner && `oci-vision:v1:${owner}:${encodeURIComponent(name)}`;
}

function read(key: string) {
  if (!key) return null;
  const cached = fallback.get(key);
  if (cached !== undefined) return cached;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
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
  if (!listeners.size) window.addEventListener('storage', storageChanged);
  const group = listeners.get(key) ?? new Set<() => void>();
  group.add(notify);
  listeners.set(key, group);
  return () => {
    group.delete(notify);
    if (!group.size) listeners.delete(key);
    if (!listeners.size) window.removeEventListener('storage', storageChanged);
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
  const raw = useSyncExternalStore(
    useCallback((notify) => subscribe(key, notify), [key]),
    () => read(key),
    () => null,
  );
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
      if (!key || (!demo && scanSession().generation !== generation)) return;
      const previous = read(key);
      const next = typeof action === 'function' ? (action as (current: T) => T)(decode(previous)) : action;
      const serialized = JSON.stringify(next);
      if (previous === serialized || serialized === undefined) return;
      try {
        window.localStorage.setItem(key, serialized);
        fallback.delete(key);
      } catch {
        fallback.set(key, serialized);
      }
      listeners.get(key)?.forEach((notify) => notify());
    },
    [decode, demo, generation, key],
  );
  return [value, update] as const;
}
