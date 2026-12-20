import { z } from 'zod';
import { scanSession, subscribeScanSession } from '@/shared/api/auth/scanSession';
import { ScanAccessError, ScanHttpError } from './httpScanTransport';
import { ScanListIdentityError } from './scanTransport';
import { utf8Bytes } from './vulnAdvisory';

const ENDPOINT = '/api/v1/browser/scan-history';
const PAGE_SIZE = 25;
const REQUEST_TIMEOUT_MS = 15_000;
const sources = ['image', 'github'] as const;

export const MAX_SCAN_HISTORY_SEARCH_BYTES = 256;
export const scanHistorySources = ['all', ...sources] as const;
export const scanHistoryStates = [
  'queued',
  'running',
  'completed',
  'partial',
  'failed',
  'cancelled',
] as const;

const scan = z.strictObject({
  scanId: z.uuid(),
  source: z.enum(sources),
  target: z.string().min(1),
  imageTag: z
    .string()
    .regex(/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$/)
    .optional(),
  state: z.enum(scanHistoryStates),
  createdAt: z.iso.datetime({ offset: true }).nullable(),
});

const page = z.strictObject({
  scans: z.array(scan).max(PAGE_SIZE),
  nextCursor: z.string().min(1).nullable(),
});

export type ScanHistoryPage = z.infer<typeof page>;
export type ScanHistoryRow = z.infer<typeof scan>;
export type ScanHistoryFilters = {
  source: (typeof scanHistorySources)[number];
  state: ScanHistoryRow['state'] | '';
  q: string;
};

type Session = { generation: number; subject: string };

export function isValidScanHistorySearch(value: string) {
  // Match the browser controller's UTF-8 limit and rejection of control characters.
  // eslint-disable-next-line no-control-regex
  return utf8Bytes(value) <= MAX_SCAN_HISTORY_SEARCH_BYTES && !/[\x00-\x1f\x7f-\x9f]/.test(value);
}

export async function readScanHistory(
  session: Session,
  filters: ScanHistoryFilters,
  cursor: string | null,
  callerSignal: AbortSignal,
): Promise<ScanHistoryPage> {
  const current = scanSession();

  if (current.subject !== session.subject || current.generation !== session.generation) {
    throw new DOMException('Сессия изменилась', 'AbortError');
  }

  const search = new URLSearchParams({ source: filters.source });

  if (filters.state) {
    search.set('state', filters.state);
  }

  if (filters.q) {
    search.set('q', filters.q);
  }

  if (cursor !== null) {
    search.set('cursor', cursor);
  }

  const sessionAbort = new AbortController();
  const signal = AbortSignal.any([
    callerSignal,
    sessionAbort.signal,
    AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  ]);
  const unsubscribe = subscribeScanSession(() => sessionAbort.abort());
  try {
    signal.throwIfAborted();
    const response = await fetch(`${ENDPOINT}?${search}`, {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      signal,
    });
    signal.throwIfAborted();

    if (response.status !== 200) {
      void response.body?.cancel().catch(() => undefined);

      if (response.status === 401 || response.status === 403) {
        throw new ScanAccessError(response.status);
      }

      if (cursor !== null && response.status === 400) {
        throw new ScanListIdentityError();
      }

      throw new ScanHttpError(response.status, null);
    }

    const value: unknown = await response.json();
    signal.throwIfAborted();
    const decoded = page.safeParse(value);

    if (!decoded.success) {
      throw new ScanListIdentityError();
    }

    const result = decoded.data;

    if (
      (result.nextCursor !== null && (result.nextCursor === cursor || result.scans.length === 0)) ||
      new Set(result.scans.map(({ scanId }) => scanId)).size !== result.scans.length ||
      result.scans.some(
        (row) =>
          (filters.source !== 'all' && filters.source !== row.source) ||
          (filters.state !== '' && filters.state !== row.state),
      )
    ) {
      throw new ScanListIdentityError();
    }

    return result;
  } finally {
    unsubscribe();
  }
}
