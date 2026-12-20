import { z } from 'zod';
import { canonicalGitHubCommitUrl } from '@/shared/api/scans/githubScanTransport';
import { publicImageReference } from '@/shared/api/scans/publicImageProfile';
import type { ScanHistoryFilters, ScanHistoryPage } from '@/shared/api/scans/scanHistoryTransport';

const observation = z.object({
  scanId: z.uuid(),
  source: z.enum(['image', 'github']).default('image'),
  state: z.enum(['queued', 'running', 'cancelling', 'completed', 'partial', 'cancelled', 'failed']),
  target: z
    .union([publicImageReference, z.string().refine((value) => canonicalGitHubCommitUrl(value) !== null)])
    .optional()
    .catch(undefined),
  detail: z.string().min(1).max(600).optional().catch(undefined),
});
const record = observation.extend({
  read: z.boolean(),
  createdAt: z.iso.datetime(),
  hidden: z.boolean(),
  statusUnconfirmed: z.boolean().optional(),
});
export type Notice = z.infer<typeof record>;
export const empty: Notice[] = [];
export const noticeKey = (row: Pick<Notice, 'source' | 'scanId'>) => `${row.source}:${row.scanId}`;
const pendingStates = ['queued', 'running', 'cancelling'];
const limit = 50;

export function parse(raw: unknown): Notice[] {
  if (!Array.isArray(raw)) {
    return empty;
  }

  const known = new Map<string, Notice>();
  for (const value of raw.slice(-limit)) {
    const item = record.safeParse(value).data;

    if (!item) {
      continue;
    }

    const key = noticeKey(item);
    known.delete(key);
    known.set(key, item);
  }

  return [...known.values()];
}

// Opening old reports should never generate new completion alerts.
export function observe(previous: Notice[], rows: unknown[], now: string) {
  const known = new Map(previous.map((item) => [noticeKey(item), item]));
  for (const raw of rows) {
    const row = observation.safeParse(raw).data;

    if (!row) {
      continue;
    }

    const key = noticeKey(row);
    const prior = known.get(key);
    const step = pendingStates.indexOf(row.state);

    if (prior) {
      const previousStep = pendingStates.indexOf(prior.state);
      const target = row.target ?? prior.target;

      if (previousStep < 0) {
        // A later detail read can explain a terminal status first observed in the list.
        const detail = row.state === prior.state ? (row.detail ?? prior.detail) : prior.detail;

        if (target !== prior.target || detail !== prior.detail) {
          known.set(key, { ...prior, target, detail });
        }

        continue;
      }

      if (step >= 0) {
        // A stale list must not undo a newer detail update or reopen a cleared notice.
        if (
          step > previousStep ||
          target !== prior.target ||
          (step === previousStep && prior.statusUnconfirmed)
        ) {
          known.set(key, {
            ...prior,
            state: step > previousStep ? row.state : prior.state,
            target,
            statusUnconfirmed: step < previousStep ? prior.statusUnconfirmed : undefined,
          });
        }

        continue;
      }

      row.target = target;
    } else if (step < 0) {
      continue;
    }

    known.delete(key);
    known.set(key, { ...row, createdAt: now, read: step >= 0, hidden: false });
  }

  return [...known.values()].slice(-limit);
}

export function reconcileFilteredNotices(
  notices: Notice[],
  pages: ScanHistoryPage[],
  filters: ScanHistoryFilters,
  atRequestStart?: readonly Notice[],
) {
  // Absence from a complete, status-filtered list means the old state is no longer confirmed.
  // A partial page or a text search cannot establish that, and absence never proves completion.
  if (
    !filters.state ||
    !pendingStates.includes(filters.state) ||
    filters.q ||
    pages.at(-1)?.nextCursor !== null
  ) {
    return notices;
  }

  const visible = new Set(pages.flatMap(({ scans }) => scans.map(noticeKey)));
  // A different tab may have confirmed a new state after this request started.
  const candidates =
    atRequestStart && new Set(atRequestStart.filter(({ state }) => state === filters.state).map(noticeKey));

  return notices.map((notice) =>
    notice.state === filters.state &&
    (filters.source === 'all' || notice.source === filters.source) &&
    (!candidates || candidates.has(noticeKey(notice))) &&
    !visible.has(noticeKey(notice))
      ? { ...notice, statusUnconfirmed: true }
      : notice,
  );
}

export const launchEvent = 'oci-vision:scan-start';
export function announceLaunch(source: Notice['source'], scanId: string, target?: string) {
  window.dispatchEvent(new CustomEvent(launchEvent, { detail: { scanId, source, target, state: 'queued' } }));
}
