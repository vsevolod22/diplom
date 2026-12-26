import { scanSession } from '@/shared/api/auth/scanSession';
import type { ImageSuggestion } from '../scanCreateSchema';
import type { ScanImageDiscoveryProps } from './viewTypes';

type CatalogSearch = {
  identity: string;
  query: string;
  repository: string | null;
};

type CatalogSession = CatalogSearch & {
  generation: string;
  cursor: string | null;
  pages: number;
  items: ImageSuggestion[];
  loadedAt: number;
};

export type CatalogSnapshot = {
  session: CatalogSession;
  state: NonNullable<ScanImageDiscoveryProps['pageState']>;
};

// The server retires an idle search after five minutes.
const CATALOG_IDLE_MS = 300_000;

function newDiscoveryGeneration() {
  // The catalog accepts an opaque token. getRandomValues is also available on HTTP origins.
  return (
    crypto.randomUUID?.() ??
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join(
      '',
    )
  );
}

export function emptyCatalogSession(
  { identity, query, repository }: CatalogSearch,
  generation: string = newDiscoveryGeneration(),
): CatalogSession {
  return { identity, query, repository, generation, cursor: null, pages: 0, items: [], loadedAt: 0 };
}

export function prepareCatalogRead(
  current: CatalogSession,
  search: CatalogSearch,
  pageRequest: number,
  restarting: boolean,
) {
  const sameSearch =
    current.identity === search.identity &&
    current.query === search.query &&
    current.repository === search.repository;

  if (sameSearch && pageRequest > 0 && current.cursor !== null) {
    return { session: current, mode: 'append' } as const;
  }

  // An explicit restart has already allocated its token in the click handler.
  if (sameSearch && restarting) {
    return { session: current, mode: 'restart' } as const;
  }

  return { session: emptyCatalogSession(search), mode: 'first' } as const;
}

export function canRestoreRepositories({ session }: CatalogSnapshot, identity: string, query: string) {
  return (
    session.identity === identity &&
    session.query === query &&
    Date.now() - session.loadedAt < CATALOG_IDLE_MS
  );
}

// Edits retire a read synchronously, before React runs the effect cleanup.
// The server generation may stay the same across several consecutive pages.
export function catalogReadGuard(version: { current: number }, subject: string | null, epoch: number) {
  const expected = ++version.current;

  return (signal: AbortSignal) => {
    const session = scanSession();

    return (
      version.current === expected &&
      !signal.aborted &&
      session.generation === epoch &&
      session.subject === subject
    );
  };
}
