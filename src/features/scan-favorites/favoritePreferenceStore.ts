import type { SetStateAction } from 'react';
import {
  canWritePreference,
  createPreferenceSubscriptions,
  decodePreference,
  readStoredPreference,
} from '@/shared/hooks/preferenceStorage';
import {
  EMPTY_SCAN_FAVORITES,
  parseScanFavorites,
  SCAN_FAVORITES_LIMIT,
  SCAN_FAVORITES_PREFERENCE_KEY,
  type ScanFavorite,
} from './scanFavorites';

export type Favorites = readonly ScanFavorite[];
type Pending = { generation: number; added: Favorites; removed: Set<string> };

// Keep only this tab's uncommitted changes. A storage event can replace the
// saved list, but must not overwrite those changes or trigger a write.
const subscriptions = createPreferenceSubscriptions(storageChanged);
let livePending: Pending | undefined;
let demoPending: Pending | undefined;

function storageChanged(event: StorageEvent) {
  if (!event.key || event.key.endsWith(`:${SCAN_FAVORITES_PREFERENCE_KEY}`)) {
    subscriptions.notify(SCAN_FAVORITES_PREFERENCE_KEY);
  }
}

function subscribe(listener: () => void) {
  return subscriptions.subscribe(SCAN_FAVORITES_PREFERENCE_KEY, listener);
}

function getPending(demo: boolean, generation: number) {
  const pending = demo ? demoPending : livePending;

  return pending?.generation === generation ? pending : undefined;
}

function decode(raw: string | null, demo: boolean) {
  return decodePreference(raw || null, EMPTY_SCAN_FAVORITES, (value) => parseScanFavorites(value, demo));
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

function snapshot(raw: string | null, demo: boolean, pending?: Pending) {
  return merge(decode(raw, demo), pending);
}

function update(key: string, demo: boolean, generation: number, action: SetStateAction<Favorites>) {
  if (!canWritePreference(key, demo, generation)) {
    return;
  }

  // Re-read before applying an action, including a retry after a cross-tab change.
  const saved = decode(readStoredPreference(key), demo);
  const current = merge(saved, getPending(demo, generation));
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

  subscriptions.notify(SCAN_FAVORITES_PREFERENCE_KEY);
}

export const favoritePreferenceStore = { subscribe, getPending, snapshot, update };
