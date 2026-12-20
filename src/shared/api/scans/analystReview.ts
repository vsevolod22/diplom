import { z } from 'zod';

const route = z.object({
  scanId: z.uuid(),
  findingId: z.string().regex(/^vuln-[a-f0-9]{64}$/),
});
const snapshotKey = z.string().regex(/^[a-f0-9]{64}$/);
export const analystReviewKeysSchema = z.record(route.shape.findingId, snapshotKey);

export function canonicalAnalystReviewTime(stamp: string): string | undefined {
  // The legacy CVE report returns SQLite CURRENT_TIMESTAMP (UTC without its zone).
  const value = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(stamp)
    ? `${stamp.replace(' ', 'T')}.000Z`
    : stamp;
  const time = Date.parse(value);

  return Number.isFinite(time) && new Date(time).toISOString() === value ? value : undefined;
}
const revision = z.number().int().nonnegative();
const timestamp = z.number().int().nonnegative().max(8_640_000_000_000_000);
const decisionFields = {
  decision: z.enum(['track', 'exception']),
  reason: z.string(),
  reviewOn: z.iso.date(),
};

const targetSchema = route.extend({
  digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  platform: z.string().min(1),
  checkedAt: z.iso.datetime({ offset: true }),
  snapshotKey,
});
const reviewSchema = z.object({
  target: targetSchema,
  evaluatedAt: timestamp,
  revision,
  state: z.enum(['unreviewed', 'current', 'due']),
  history: z.array(
    z.object({
      revision,
      ...decisionFields,
      recordedAt: timestamp,
    }),
  ),
});
const commandSchema = z.object({
  snapshotKey,
  expectedRevision: revision,
  ...decisionFields,
});

export type AnalystReviewTarget = z.infer<typeof targetSchema>;
export type AnalystReview = z.infer<typeof reviewSchema>;
export type AnalystReviewCommand = z.infer<typeof commandSchema>;
export type AnalystReviewTransport = {
  read(scanId: string, findingId: string, signal: AbortSignal): Promise<AnalystReview>;
  save(
    scanId: string,
    findingId: string,
    body: AnalystReviewCommand,
    signal: AbortSignal,
  ): Promise<AnalystReview>;
};

export function assertAnalystReviewRoute(scanId: string, findingId: string): void {
  if (!route.safeParse({ scanId, findingId }).success) {
    throw new Error('Недопустимый адрес решения аналитика');
  }
}

export function parseAnalystReviewCommand(value: unknown): AnalystReviewCommand {
  const parsed = commandSchema.safeParse(value);

  if (!parsed.success) {
    throw new Error('Недопустимые данные решения аналитика');
  }

  return parsed.data;
}

export function parseAnalystReview(
  value: unknown,
  scanId: string,
  findingId: string,
  saved?: Pick<AnalystReviewCommand, 'snapshotKey' | 'expectedRevision'>,
): AnalystReview {
  const parsed = reviewSchema.safeParse(value);

  if (!parsed.success) {
    throw new Error('Недопустимый ответ решения аналитика');
  }

  const review = parsed.data;
  const { target, evaluatedAt, revision, state, history } = review;

  if (target.scanId !== scanId || target.findingId !== findingId) {
    throw new Error('Решение аналитика не соответствует запрошенной находке');
  }

  if (saved && (target.snapshotKey !== saved.snapshotKey || revision !== saved.expectedRevision + 1)) {
    throw new Error('Ответ сохранения не соответствует снимку или ожидаемой ревизии решения аналитика');
  }

  if (revision !== history.length || (state === 'unreviewed') !== (revision === 0)) {
    throw new Error('Несогласованная история решений аналитика');
  }

  let previousTime = Date.parse(target.checkedAt);

  if (!Number.isFinite(previousTime) || evaluatedAt < previousTime) {
    throw new Error('Несогласованное время оценки решения аналитика');
  }

  for (const [index, entry] of history.entries()) {
    if (entry.revision !== index + 1 || entry.recordedAt < previousTime || entry.recordedAt > evaluatedAt) {
      throw new Error('Несогласованная история решений аналитика');
    }

    previousTime = entry.recordedAt;
  }

  return review;
}
