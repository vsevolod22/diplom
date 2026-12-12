import { z } from 'zod';

const observation = z.object({
  scanId: z.uuid(),
  source: z.enum(['image', 'github']).default('image'),
  state: z.enum(['queued', 'running', 'cancelling', 'completed', 'partial', 'cancelled', 'failed']),
});
const record = observation.extend({ read: z.boolean(), createdAt: z.iso.datetime(), hidden: z.boolean() });
export type Notice = z.infer<typeof record>;
export const empty: Notice[] = [];
export const noticeKey = (row: Pick<Notice, 'source' | 'scanId'>) => `${row.source}:${row.scanId}`;
const pendingStates = ['queued', 'running', 'cancelling'];
const limit = 50;

export function parse(raw: unknown): Notice[] {
  if (!Array.isArray(raw)) return empty;
  const known = new Map<string, Notice>();
  for (const value of raw.slice(-limit)) {
    const item = record.safeParse(value).data;
    if (!item) continue;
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
    if (!row) continue;
    const key = noticeKey(row);
    const prior = known.get(key);
    const step = pendingStates.indexOf(row.state);
    if (prior) {
      const previousStep = pendingStates.indexOf(prior.state);
      if (previousStep < 0) continue;
      if (step >= 0) {
        // A stale list must not undo a newer detail update or reopen a cleared notice.
        if (step > previousStep) known.set(key, { ...prior, state: row.state });
        continue;
      }
    } else if (step < 0) continue;
    known.delete(key);
    known.set(key, { ...row, createdAt: now, read: step >= 0, hidden: false });
  }
  return [...known.values()].slice(-limit);
}

export const launchEvent = 'oci-vision:scan-start';
export function announceLaunch(source: Notice['source'], scanId: string) {
  window.dispatchEvent(new CustomEvent(launchEvent, { detail: { scanId, source, state: 'queued' } }));
}
