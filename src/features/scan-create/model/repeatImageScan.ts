import type { QueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { getStatusSnapshotGuard, scanStatusQueryKey } from '@/features/scan-status';
import { isTerminalScanState } from '@/features/scan-status/state';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';
import { formSchema } from '../scanCreateSchema';

export function repeatImageSelection(scan: ScanStatus) {
  if (!isTerminalScanState(scan.state)) {
    return null;
  }

  const parsed = formSchema.safeParse({ imageReference: scan.imageReference, checks: scan.checks });

  return parsed.success ? parsed.data : null;
}

// Only an ID travels in a link. Always obtain the selection from the current owner's status.
export function repeatImageId(search: string) {
  const ids = new URLSearchParams(search).getAll('repeat');

  return ids.length === 1 ? (z.uuid().safeParse(ids[0]).data ?? null) : null;
}

export function readRepeatSelection(client: QueryClient, scope: readonly (string | number)[], id: string) {
  const key = scanStatusQueryKey(false, scope, id);
  const cached = client.getQueryState<ScanStatus>(key);

  if (cached?.status !== 'success' || cached.isInvalidated || cached.data?.scanId !== id) {
    return null;
  }

  const guard = getStatusSnapshotGuard(client, key, id);

  return guard.retainable && !guard.accessFailure ? repeatImageSelection(cached.data) : null;
}
