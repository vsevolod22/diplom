import { useCallback } from 'react';
import {
  EMPTY_SCAN_FAVORITES,
  SCAN_FAVORITES_LIMIT,
  removeScanFavorite,
  toggleScanFavorite,
  type ScanFavorite,
} from './scanFavorites';
import { useFavoritePreferences } from './useFavoritePreferences';

export type ScanFavoritesState = {
  favorites: readonly ScanFavorite[];
  atLimit: boolean;
  persistenceFailed: boolean;
  retryPersistence: () => void;
  isFavorite: (id: string) => boolean;
  toggle: (favorite: ScanFavorite) => void;
  remove: (favorite: ScanFavorite) => void;
  clear: () => void;
};

export function useScanFavorites(demo: boolean): ScanFavoritesState {
  const [favorites, setFavorites, persistence] = useFavoritePreferences(demo);

  const toggle = useCallback(
    (favorite: ScanFavorite) => {
      setFavorites((previous: readonly ScanFavorite[]) => toggleScanFavorite(previous, favorite, demo));
    },
    [demo, setFavorites],
  );

  const remove = useCallback(
    (favorite: ScanFavorite) => {
      setFavorites((previous: readonly ScanFavorite[]) => removeScanFavorite(previous, favorite.id));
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
    persistenceFailed: persistence.failed,
    retryPersistence: persistence.retry,
    isFavorite,
    toggle,
    remove,
    clear,
  };
}
