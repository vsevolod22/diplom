import { z } from 'zod';

const observation = z.object({
  scanId: z.uuid(),
  source: z.enum(['image', 'github']).default('image'),
  state: z.enum(['queued', 'running', 'cancelling', 'completed', 'partial', 'cancelled', 'failed']),
});
const record = observation.extend({ read: z.boolean(), createdAt: z.iso.datetime(), hidden: z.boolean() });
export type Notice = z.infer<typeof record>;
export const empty: Notice[] = [];
export const parse = (raw: unknown) => z.array(record).max(50).safeParse(raw).data ?? empty;
export const noticeKey = (row: Pick<Notice, 'source' | 'scanId'>) => `${row.source}:${row.scanId}`;
const pending = (state: Notice['state']) => ['queued', 'running', 'cancelling'].includes(state);

// Opening old reports should never generate new completion alerts.
export function observe(previous: Notice[], rows: unknown[], now: string) {
  const known = new Map(previous.map((item) => [noticeKey(item), item]));
  for (const raw of rows) {
    const row = observation.safeParse(raw).data;
    if (!row) continue;
    const key = noticeKey(row);
    const prior = known.get(key);
    const active = pending(row.state);
    if (prior ? !pending(prior.state) || active : !active) continue;
    known.delete(key);
    known.set(key, { ...row, createdAt: now, read: active, hidden: false });
  }
  return [...known.values()].slice(-50);
}

export const launchEvent = 'oci-vision:scan-start';
export function announceLaunch(source: Notice['source'], scanId: string) {
  window.dispatchEvent(new CustomEvent(launchEvent, { detail: { scanId, source, state: 'queued' } }));
}
