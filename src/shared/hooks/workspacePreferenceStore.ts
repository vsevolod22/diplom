import { canWritePreference, createPreferenceSubscriptions, readStoredPreference } from './preferenceStorage';

// An object distinguishes an unsaved value from the identical string after a successful retry.
type PendingWrite = { raw: string };
type PreferenceSnapshot = string | PendingWrite | null;

const fallback = new Map<string, PendingWrite>();
const subscriptions = createPreferenceSubscriptions(storageChanged);

function storageChanged(event: StorageEvent) {
  if (event.key === null) {
    fallback.clear();
  } else {
    fallback.delete(event.key);
  }

  subscriptions.notify(event.key);
}

function read(key: string): PreferenceSnapshot {
  return fallback.get(key) ?? readStoredPreference(key);
}

function isPendingWrite(snapshot: PreferenceSnapshot): snapshot is PendingWrite {
  return snapshot !== null && typeof snapshot === 'object';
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
  subscriptions.notify(key);

  return !fallback.has(key);
}

function update(key: string, demo: boolean, generation: number, change: (raw: string | null) => unknown) {
  if (!canWritePreference(key, demo, generation)) {
    return;
  }

  const current = read(key);
  const serialized = JSON.stringify(change(isPendingWrite(current) ? current.raw : current));

  // Compare to the snapshot itself: an identical unsaved value still needs a write.
  if (current !== serialized && serialized !== undefined) {
    write(key, serialized);
  }
}

function retry(key: string, demo: boolean, generation: number) {
  if (!canWritePreference(key, demo, generation)) {
    return false;
  }

  const pending = fallback.get(key);

  return pending === undefined || write(key, pending.raw);
}

export const workspacePreferenceStore = {
  subscribe: subscriptions.subscribe,
  read,
  isPendingWrite,
  update,
  retry,
};
