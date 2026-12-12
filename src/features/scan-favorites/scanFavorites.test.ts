import { describe, expect, it } from 'vitest';
import {
  SCAN_FAVORITES_LIMIT,
  scanFavoriteHref,
  scanFavoriteKind,
  parseScanFavorites,
  removeScanFavorite,
  toggleScanFavorite,
  type ScanFavorite,
} from '@/features/scan-favorites';

const uuid = (index: number) =>
  `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;

describe('scan favorites model', () => {
  it('stores only verified id and kind and drops extra private fields', () => {
    const parsed = parseScanFavorites(
      [
        { id: uuid(1), kind: 'docker' },
        { id: uuid(2), kind: 'github' },
        { id: uuid(3), kind: 'docker', targetLabel: 'registry.example/private/app:latest' },
        { id: 'not-a-uuid', kind: 'docker' },
        { id: uuid(4), kind: 'gitlab' },
        { id: uuid(5), kind: 'docker', note: 'secret' },
      ],
      false,
    );

    expect(parsed).toEqual([
      { id: uuid(1), kind: 'docker' },
      { id: uuid(2), kind: 'github' },
    ]);
  });

  it('accepts demo slugs but rejects GitHub demo entries that have no route', () => {
    expect(
      parseScanFavorites(
        [
          { id: 'partial-demo', kind: 'docker' },
          { id: 'running-demo', kind: 'github' },
          { id: '../escape', kind: 'docker' },
        ],
        true,
      ),
    ).toEqual([{ id: 'partial-demo', kind: 'docker' }]);
  });

  it('deduplicates ids and enforces the favorites limit', () => {
    const raw = Array.from({ length: SCAN_FAVORITES_LIMIT + 5 }, (_, index) => ({
      id: uuid(index + 1),
      kind: 'docker',
    }));
    const parsed = parseScanFavorites([...raw, { id: uuid(1), kind: 'docker' }], false);
    expect(parsed).toHaveLength(SCAN_FAVORITES_LIMIT);
    expect(parsed[0]?.id).toBe(uuid(1));
    expect(new Set(parsed.map(({ id }) => id)).size).toBe(SCAN_FAVORITES_LIMIT);
  });

  it('adds newest first, toggles removal and refuses to exceed the limit', () => {
    const first: ScanFavorite = { id: uuid(1), kind: 'docker' };
    const second: ScanFavorite = { id: uuid(2), kind: 'github' };

    const added = toggleScanFavorite([], first, false);
    expect(added).toEqual([first]);
    expect(toggleScanFavorite(added, second, false)).toEqual([second, first]);
    expect(toggleScanFavorite([second, first], second, false)).toEqual([first]);

    const full = Array.from({ length: SCAN_FAVORITES_LIMIT }, (_, index) => ({
      id: uuid(index + 1),
      kind: 'docker' as const,
    }));
    expect(toggleScanFavorite(full, { id: uuid(999), kind: 'docker' }, false)).toBe(full);
    expect(removeScanFavorite(full, uuid(3))).toHaveLength(SCAN_FAVORITES_LIMIT - 1);
    expect(removeScanFavorite(full, uuid(999))).toBe(full);
  });

  it('builds direct internal links for both sources and demo', () => {
    expect(scanFavoriteHref({ id: uuid(1), kind: 'docker' }, false)).toBe(`/scans/${uuid(1)}`);
    expect(scanFavoriteHref({ id: uuid(2), kind: 'github' }, false)).toBe(
      `/scans/github/${uuid(2)}`,
    );
    expect(scanFavoriteHref({ id: 'partial-demo', kind: 'docker' }, true)).toBe(
      '/demo/scans/partial-demo',
    );
  });

  it('maps history sources to the persisted kind', () => {
    expect(scanFavoriteKind('image')).toBe('docker');
    expect(scanFavoriteKind('github')).toBe('github');
  });
});
