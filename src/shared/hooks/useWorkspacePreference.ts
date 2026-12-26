import { useCallback, useMemo, useSyncExternalStore, type SetStateAction } from 'react';
import { useScanSession } from '@/shared/api/auth/useScanSession';
import { scanSession } from '@/shared/api/auth/scanSession';
import { decodePreference } from './preferenceStorage';
import { workspacePreferenceStore as store } from './workspacePreferenceStore';

export type WorkspacePreferencePersistence = {
  readonly failed: boolean;
  readonly retry: () => boolean;
};

export function workspacePreferenceStorageKey(name: string, demo: boolean, subject = scanSession().subject) {
  const owner = demo ? 'demo' : subject ? `user:${encodeURIComponent(subject)}` : '';

  return owner && `oci-vision:v1:${owner}:${encodeURIComponent(name)}`;
}

function isUpdater<T>(action: SetStateAction<T>): action is (previous: T) => T {
  return typeof action === 'function';
}

export function useWorkspacePreference<T>(
  name: string,
  demo: boolean,
  initial: T,
  parse: (raw: unknown) => T,
) {
  const { subject, generation } = useScanSession();
  const key = workspacePreferenceStorageKey(name, demo, subject);
  const subscribeKey = useCallback((notify: () => void) => store.subscribe(key, notify), [key]);
  const snapshot = useSyncExternalStore(
    subscribeKey,
    () => store.read(key),
    () => null,
  );
  const failed = store.isPendingWrite(snapshot);
  const raw = failed ? snapshot.raw : snapshot;
  const decode = useCallback(
    (value: string | null) => decodePreference(value, initial, parse),
    [initial, parse],
  );
  const value = useMemo(() => decode(raw), [raw, decode]);
  const update = useCallback(
    (action: SetStateAction<T>) => {
      store.update(key, demo, generation, (previous) =>
        isUpdater(action) ? action(decode(previous)) : action,
      );
    },
    [decode, demo, generation, key],
  );
  const retry = useCallback(() => store.retry(key, demo, generation), [demo, generation, key]);
  const persistence = useMemo<WorkspacePreferencePersistence>(() => ({ failed, retry }), [failed, retry]);

  return [value, update, persistence] as const;
}
