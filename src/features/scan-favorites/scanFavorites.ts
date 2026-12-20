export const SCAN_FAVORITES_LIMIT = 50;
export const SCAN_FAVORITES_PREFERENCE_KEY = 'favorites';

export type ScanFavoriteKind = 'docker' | 'github';

/** The only data persisted for a favorite: a verified scan id and its source kind. */
export type ScanFavorite = {
  readonly id: string;
  readonly kind: ScanFavoriteKind;
};

export const EMPTY_SCAN_FAVORITES: readonly ScanFavorite[] = Object.freeze([]);

const LIVE_SCAN_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Demo fixtures use readable slugs such as "partial-demo" instead of UUIDs.
const DEMO_SCAN_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

export function isScanFavoriteKind(value: unknown): value is ScanFavoriteKind {
  return value === 'docker' || value === 'github';
}

export function isScanFavoriteId(value: unknown, demo: boolean): value is string {
  return typeof value === 'string' && (demo ? DEMO_SCAN_ID : LIVE_SCAN_ID).test(value);
}

export function isScanFavoriteAllowed(favorite: ScanFavorite, demo: boolean) {
  if (!isScanFavoriteId(favorite.id, demo) || !isScanFavoriteKind(favorite.kind)) {
    return false;
  }

  // Demo routes only ship image scans; a GitHub id would lead nowhere.
  return !demo || favorite.kind === 'docker';
}

function isFavoriteRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }

  const keys = Object.keys(value);

  return keys.length === 2 && Object.hasOwn(value, 'id') && Object.hasOwn(value, 'kind');
}

/**
 * Accepts only `{ id, kind }` pairs with a verified id and known kind.
 * Extra fields (target names, repositories, notes) are discarded, so private data never survives.
 */
export function parseScanFavorites(raw: unknown, demo: boolean): readonly ScanFavorite[] {
  if (!Array.isArray(raw)) {
    return EMPTY_SCAN_FAVORITES;
  }

  const seen = new Set<string>();
  const favorites: ScanFavorite[] = [];
  for (const item of raw) {
    if (!isFavoriteRecord(item)) {
      continue;
    }

    if (!isScanFavoriteId(item.id, demo) || !isScanFavoriteKind(item.kind)) {
      continue;
    }

    const favorite: ScanFavorite = { id: item.id, kind: item.kind };

    if (!isScanFavoriteAllowed(favorite, demo) || seen.has(favorite.id)) {
      continue;
    }

    seen.add(favorite.id);
    favorites.push(favorite);

    if (favorites.length === SCAN_FAVORITES_LIMIT) {
      break;
    }
  }

  return favorites.length ? favorites : EMPTY_SCAN_FAVORITES;
}

export function toggleScanFavorite(
  previous: readonly ScanFavorite[],
  favorite: ScanFavorite,
  demo: boolean,
): readonly ScanFavorite[] {
  if (!isScanFavoriteAllowed(favorite, demo)) {
    return previous;
  }

  if (previous.some(({ id }) => id === favorite.id)) {
    return previous.filter(({ id }) => id !== favorite.id);
  }

  if (previous.length >= SCAN_FAVORITES_LIMIT) {
    return previous;
  }

  const next: ScanFavorite = { id: favorite.id, kind: favorite.kind };

  return [next, ...previous].slice(0, SCAN_FAVORITES_LIMIT);
}

export function removeScanFavorite(previous: readonly ScanFavorite[], id: string): readonly ScanFavorite[] {
  const next = previous.filter((favorite) => favorite.id !== id);

  return next.length === previous.length ? previous : next;
}

export function scanFavoriteKind(source: 'image' | 'github'): ScanFavoriteKind {
  return source === 'github' ? 'github' : 'docker';
}

export function scanFavoriteHref(favorite: ScanFavorite, demo: boolean) {
  const path = demo ? '/demo/scans' : favorite.kind === 'github' ? '/scans/github' : '/scans';

  return `${path}/${encodeURIComponent(favorite.id)}`;
}

export function scanFavoriteLabel(kind: ScanFavoriteKind) {
  return kind === 'github' ? 'GitHub' : 'Docker';
}

export function shortScanFavoriteId(id: string) {
  if (id.length <= 14) {
    return id;
  }

  return `${id.slice(0, 8)}…${id.slice(-4)}`;
}
