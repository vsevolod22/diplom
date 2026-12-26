import { useCallback, useMemo, useSyncExternalStore, type SetStateAction } from 'react';
import { useScanSession } from '@/shared/api/auth/useScanSession';
import { workspacePreferenceStorageKey } from '@/shared/hooks/useWorkspacePreference';
import { readStoredPreference } from '@/shared/hooks/preferenceStorage';
import { favoritePreferenceStore as store, type Favorites } from './favoritePreferenceStore';
import { SCAN_FAVORITES_PREFERENCE_KEY } from './scanFavorites';

export function useFavoritePreferences(demo: boolean) {
  const session = useScanSession();
  const generation = demo ? -1 : session.generation;
  const key = workspacePreferenceStorageKey(SCAN_FAVORITES_PREFERENCE_KEY, demo, session.subject);
  const getPending = useCallback(() => store.getPending(demo, generation), [demo, generation]);
  const raw = useSyncExternalStore(
    store.subscribe,
    () => readStoredPreference(key),
    () => null,
  );
  const pending = useSyncExternalStore(store.subscribe, getPending, () => undefined);
  const favorites = useMemo(() => store.snapshot(raw, demo, pending), [raw, demo, pending]);
  const update = useCallback(
    (action: SetStateAction<Favorites>) => store.update(key, demo, generation, action),
    [demo, generation, key],
  );
  const retry = useCallback(() => {
    if (getPending()) {
      update((value) => value);
    }
  }, [getPending, update]);

  return [favorites, update, { failed: Boolean(pending), retry }] as const;
}
