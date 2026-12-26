import type { InfiniteData } from '@tanstack/react-query';
import { GitHubScanHttpError } from '@/shared/api/scans/githubScanTransport';
import { ScanHttpError } from '@/shared/api/scans/httpScanTransport';
import { ScanListIdentityError } from '@/shared/api/scans/scanTransport';

type HistoryPage = {
  scans: readonly { scanId: string; state: string }[];
  nextCursor: string | null;
};

type HistoryQuery = { state: { data?: InfiniteData<HistoryPage>; error: unknown } };
type Traversal = { ids: Set<string>; cursors: Set<string | null> };
const traversals = new WeakMap<AbortSignal, Traversal>();

function startTraversal(cached?: InfiniteData<HistoryPage, string | null>): Traversal {
  return {
    ids: new Set(cached?.pages.flatMap(({ scans }) => scans.map(({ scanId }) => scanId))),
    cursors: new Set(cached?.pageParams),
  };
}

export function validateHistoryPage<T extends HistoryPage>(
  page: T,
  cursor: string | null,
  signal: AbortSignal,
  cached: InfiniteData<T, string | null> | undefined,
): T {
  signal.throwIfAborted();
  // An infinite refetch shares one signal across its fresh pages. Only a separate
  // "load more" request starts from the previously accepted pages.
  const traversal = cursor === null ? startTraversal() : (traversals.get(signal) ?? startTraversal(cached));

  if (
    traversal.cursors.has(cursor) ||
    (page.nextCursor !== null && (page.nextCursor === cursor || traversal.cursors.has(page.nextCursor))) ||
    page.scans.some(({ scanId }) => traversal.ids.has(scanId))
  ) {
    throw new ScanListIdentityError();
  }

  traversal.cursors.add(cursor);
  for (const { scanId } of page.scans) {
    traversal.ids.add(scanId);
  }
  traversals.set(signal, traversal);

  return page;
}

function canRefresh(error: unknown) {
  if (!error) {
    return true;
  }

  if (error instanceof ScanHttpError || error instanceof GitHubScanHttpError) {
    return [408, 500, 502, 503, 504].includes(error.status);
  }

  return error instanceof TypeError || (error instanceof DOMException && error.name === 'TimeoutError');
}

export function activeHistoryInterval({ state }: HistoryQuery, previous?: InfiniteData<HistoryPage>) {
  const hasActiveScan = (state.data ?? previous)?.pages.some(({ scans }) =>
    scans.some(({ state }) => state === 'queued' || state === 'running'),
  );

  return canRefresh(state.error) && hasActiveScan ? 10_000 : false;
}

export function refreshHistoryOnReturn({ state }: HistoryQuery): 'always' | false {
  return state.data && canRefresh(state.error) ? 'always' : false;
}
