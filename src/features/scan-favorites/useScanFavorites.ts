import { useCallback } from 'react';
import { useWorkspacePreference } from '@/shared/hooks/useWorkspacePreference';
import {
  EMPTY_SCAN_FAVORITES,
  SCAN_FAVORITES_LIMIT,
  SCAN_FAVORITES_PREFERENCE_KEY,
  parseScanFavorites,
  removeScanFavorite,
  toggleScanFavorite,
  type ScanFavorite,
} from './scanFavorites';

const parseLiveFavorites = (raw: unknown) => parseScanFavorites(raw, false);
const parseDemoFavorites = (raw: unknown) => parseScanFavorites(raw, true);

export type ScanFavoritesState = {
  favorites: readonly ScanFavorite[];
  atLimit: boolean;
  isFavorite: (id: string) => boolean;
  toggle: (favorite: ScanFavorite) => void;
  remove: (favorite: ScanFavorite) => void;
  clear: () => void;
};

export function useScanFavorites(demo: boolean): ScanFavoritesState {
  const [favorites, setFavorites] = useWorkspacePreference<readonly ScanFavorite[]>(
    SCAN_FAVORITES_PREFERENCE_KEY,
    demo,
    EMPTY_SCAN_FAVORITES,
    demo ? parseDemoFavorites : parseLiveFavorites,
  );

  const toggle = useCallback(
    (favorite: ScanFavorite) => {
      setFavorites((previous: readonly ScanFavorite[]) =>
        toggleScanFavorite(previous, favorite, demo),
      );
    },
    [demo, setFavorites],
  );

  const remove = useCallback(
    (favorite: ScanFavorite) => {
      setFavorites((previous: readonly ScanFavorite[]) =>
        removeScanFavorite(previous, favorite.id),
      );
    },
    [setFavorites],
  );

  const clear = useCallback(() => {
    setFavorites(EMPTY_SCAN_FAVORITES);
  }, [setFavorites]);

  const isFavorite = useCallback(
    (id: string) => favorites.some((favorite) => favorite.id === id),
    [favorites],
  );

  return {
    favorites,
    atLimit: favorites.length >= SCAN_FAVORITES_LIMIT,
    isFavorite,
    toggle,
    remove,
    clear,
  };
}
