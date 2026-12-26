import { useLayoutEffect } from 'react';
import { useScanSession } from '@/shared/api/auth/useScanSession';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';
import type { ScanFavorite } from '../../scanFavorites';

export type FavoriteRow = {
  scanId: string;
  source: 'image' | 'github';
  target: string;
  imageTag?: string;
  state: ScanStatus['state'];
  createdAt?: string | null;
};

const favoriteKey = (source: FavoriteRow['source'], id: string) => `${source}:${id}`;
// Keep only displayed favorite metadata in memory, scoped to the current login.
// The saved preference still contains only { id, kind }.
let remembered = { generation: -1, rows: new Map<string, FavoriteRow>() };

export function useFavoriteRows(
  favorites: readonly ScanFavorite[],
  scans: readonly FavoriteRow[],
  demo: boolean,
  metadataAllowed: boolean,
) {
  const { generation, subject } = useScanSession();
  const currentRows = new Map(scans.map((row) => [favoriteKey(row.source, row.scanId), row]));
  const canRemember = !demo && !!subject && metadataAllowed;
  const cachedRows = canRemember && remembered.generation === generation ? remembered.rows : null;
  const rows = new Map<string, FavoriteRow>();
  const items = favorites.map((favorite) => {
    const key = favoriteKey(favorite.kind === 'github' ? 'github' : 'image', favorite.id);
    const row = metadataAllowed ? (currentRows.get(key) ?? cachedRows?.get(key)) : undefined;

    if (row) {
      rows.set(key, row);
    }

    return { favorite, row, current: currentRows.has(key) };
  });

  // Commit only rows from the rendered list. Denial also forgets the previous snapshot.
  useLayoutEffect(() => {
    if (canRemember || (!demo && !metadataAllowed)) {
      remembered = { generation, rows };
    }
  });

  return items;
}
