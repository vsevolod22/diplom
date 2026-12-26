import { isActiveScanState } from '@/features/scan-status/state';
import {
  ScanListIdentityError,
  type ScanListPage,
  type ScanStatus,
  type ScanSummary,
} from '@/shared/api/scans/scanTransport';

export type Snapshot = ScanListPage & { cursors: string[]; updatedAt: string };

export function snapshotWithPage(
  previous: Snapshot | null,
  cursor: string | undefined,
  page: ScanListPage,
): Snapshot {
  if (cursor !== undefined && (!previous || previous.nextCursor !== cursor)) {
    throw new ScanListIdentityError();
  }

  const ids = new Set(previous?.scans.map((scan) => scan.scanId));
  for (const scan of page.scans) {
    if (ids.has(scan.scanId)) {
      throw new ScanListIdentityError();
    }

    ids.add(scan.scanId);
  }
  const cursors = [...(previous?.cursors ?? []), ...(cursor === undefined ? [] : [cursor])];

  if (page.nextCursor !== null && (!page.scans.length || cursors.includes(page.nextCursor))) {
    throw new ScanListIdentityError();
  }

  return {
    scans: [...(previous?.scans ?? []), ...page.scans],
    nextCursor: page.nextCursor,
    cursors,
    updatedAt: new Date().toISOString(),
  };
}

export function refreshedScan(scan: ScanSummary, incoming: ScanStatus) {
  if (
    incoming.scanId !== scan.scanId ||
    (incoming.digest !== undefined && incoming.digest !== scan.digest) ||
    (incoming.platform !== undefined && incoming.platform !== scan.platform)
  ) {
    throw new ScanListIdentityError();
  }

  return { ...scan, ...incoming, targetLabel: scan.targetLabel };
}

export function snapshotWithUpdates(current: Snapshot, updates: readonly ScanSummary[]): Snapshot {
  const byId = new Map(updates.map((scan) => [scan.scanId, scan]));

  return {
    ...current,
    scans: current.scans.map((scan) => byId.get(scan.scanId) ?? scan),
    updatedAt: new Date().toISOString(),
  };
}

const ACTIVE_BATCH_SIZE = 5;
export const isActive = ({ state }: ScanSummary) => isActiveScanState(state);

// Rotate over loaded rows only, even when the previous batch failed.
export function activeBatch(snapshot: Snapshot, offset: number) {
  const active = snapshot.scans.filter(isActive);
  const start = offset % active.length;
  const batch = Array.from(
    { length: Math.min(ACTIVE_BATCH_SIZE, active.length) },
    (_, index) => active[(start + index) % active.length],
  );

  return { batch, nextOffset: (start + batch.length) % active.length };
}
