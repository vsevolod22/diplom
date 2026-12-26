import type { useScanListPages } from '@/features/scan-history';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import { ScanListIdentityError } from '@/shared/api/scans/scanTransport';

type HistoryPages = ReturnType<typeof useScanListPages>;

export function canLoadHistoryPage(
  list: Pick<HistoryPages, 'error' | 'firstPageFailed'>,
  hasNextPage: boolean,
) {
  return hasNextPage && !list.firstPageFailed && !(list.error instanceof ScanListIdentityError);
}

export function historyPageState(list: HistoryPages, canList: boolean) {
  const canRead = canList && !(list.error instanceof ScanAccessError);
  const snapshot = canRead ? list.snapshot : null;
  const hasNextPage = snapshot ? Boolean(snapshot.nextCursor) : undefined;

  return { canRead, snapshot, hasNextPage };
}
