import { useCallback, useMemo, useSyncExternalStore, type SetStateAction } from 'react';
import { scanSession } from '@/shared/api/auth/scanSession';
import { useScanSession } from '@/shared/api/auth/useScanSession';
import { workspacePreferenceStorageKey } from '@/shared/hooks/useWorkspacePreference';
import {
  EMPTY_SCAN_FAVORITES,
  parseScanFavorites,
  SCAN_FAVORITES_LIMIT,
  SCAN_FAVORITES_PREFERENCE_KEY,
  type ScanFavorite,
} from './scanFavorites';

type Favorites = readonly ScanFavorite[];
type Pending = { generation: number; added: Favorites; removed: Set<string> };

// Keep only this tab's uncommitted changes. A storage event can replace the
// saved list, but must not overwrite those changes or trigger a write.
const listeners = new Set<() => void>();
let livePending: Pending | undefined;
let demoPending: Pending | undefined;

function notify() {
  listeners.forEach((listener) => listener());
}

function storageChanged(event: StorageEvent) {
  if (!event.key || event.key.endsWith(`:${SCAN_FAVORITES_PREFERENCE_KEY}`)) {
    notify();
  }
}

function subscribe(listener: () => void) {
  if (!listeners.size) {
    window.addEventListener('storage', storageChanged);
  }

  listeners.add(listener);

  return () => {
    listeners.delete(listener);

    if (!listeners.size) {
      window.removeEventListener('storage', storageChanged);
    }
  };
}

function read(key: string) {
  try {
    return key ? window.localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function decode(raw: string | null, demo: boolean) {
  try {
    return raw ? parseScanFavorites(JSON.parse(raw), demo) : EMPTY_SCAN_FAVORITES;
  } catch {
    return EMPTY_SCAN_FAVORITES;
  }
}

function pendingChanges(saved: Favorites, next: Favorites, generation: number): Pending | undefined {
  const savedIds = new Set(saved.map(({ id }) => id));
  const nextIds = new Set(next.map(({ id }) => id));
  const added = next.filter(({ id }) => !savedIds.has(id));
  const removed = new Set([...savedIds].filter((id) => !nextIds.has(id)));

  return added.length || removed.size ? { generation, added, removed } : undefined;
}

function merge(saved: Favorites, pending?: Pending) {
  if (!pending) {
    return saved;
  }

  const added = new Set(pending.added.map((item) => item.id));

  return [...pending.added, ...saved.filter(({ id }) => !added.has(id) && !pending.removed.has(id))];
}

export function useFavoritePreferences(demo: boolean) {
  const session = useScanSession();
  const generation = demo ? -1 : session.generation;
  const key = workspacePreferenceStorageKey(SCAN_FAVORITES_PREFERENCE_KEY, demo, session.subject);
  const getPending = useCallback(() => {
    const pending = demo ? demoPending : livePending;

    return pending?.generation === generation ? pending : undefined;
  }, [demo, generation]);
  const raw = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => null,
  );
  const pending = useSyncExternalStore(subscribe, getPending, () => undefined);
  const favorites = useMemo(() => merge(decode(raw, demo), pending), [raw, demo, pending]);

  const update = useCallback(
    (action: SetStateAction<Favorites>) => {
      if (!key || (!demo && generation !== scanSession().generation)) {
        return;
      }

      const saved = decode(read(key), demo);
      const current = merge(saved, getPending());
      const next = typeof action === 'function' ? action(current) : action;
      let remaining: Pending | undefined;
      try {
        // Another tab may have filled the last slot. Never evict its entries.
        if (next.length > SCAN_FAVORITES_LIMIT) {
          return;
        }

        window.localStorage.setItem(key, JSON.stringify(next));
      } catch {
        remaining = pendingChanges(saved, next, generation);
      }

      if (demo) {
        demoPending = remaining;
      } else {
        livePending = remaining;
      }

      notify();
    },
    [demo, generation, getPending, key],
  );

  const retry = useCallback(() => {
    if (getPending()) {
      update((value) => value);
    }
  }, [getPending, update]);

  return [favorites, update, { failed: Boolean(pending), retry }] as const;
}
