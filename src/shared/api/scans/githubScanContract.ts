import { z } from 'zod';
import { parseScanListCursor, ScanListIdentityError } from './scanTransport';
import { commitUrl, scanId, timestamp } from './githubScanIdentity';
import { report } from './githubScanReportContract';

const state = z.enum(['queued', 'running', 'completed', 'partial', 'failed', 'cancelled']);
const stage = z.enum(['download', 'inspection', 'analysis', 'saving']);
const failureCode = z.enum([
  'GITHUB_NOT_FOUND',
  'GITHUB_UNAVAILABLE',
  'GITHUB_RATE_LIMITED',
  'GITHUB_ARCHIVE_UNSUPPORTED',
  'SOURCE_SCAN_FAILED',
]);

const summary = z.strictObject({ scanId, commitUrl, state, createdAt: timestamp });
const listPage = z
  .strictObject({
    scans: z.array(summary).max(25),
    nextCursor: z.string().nullable(),
  })
  .refine(
    (page) =>
      new Set(page.scans.map((scan) => scan.scanId)).size === page.scans.length &&
      (page.scans.length > 0 || page.nextCursor === null),
  );
const detail = summary
  .extend({
    report: report.optional(),
    failureCode: failureCode.optional(),
    stage: stage.optional(),
    stageUpdatedAt: timestamp.optional(),
  })
  .refine((scan) => {
    if ((scan.stage && scan.state !== 'running') || (scan.stageUpdatedAt && !scan.stage)) {
      return false;
    }

    if (scan.failureCode) {
      return scan.state === 'failed' && !scan.report;
    }

    return (
      !scan.report ||
      (scan.report.commitUrl === scan.commitUrl && (scan.state === 'completed' || scan.state === 'partial'))
    );
  });
export const createIntent = z.strictObject({
  commitUrl,
  authorized: z.literal(true),
  idempotencyKey: scanId,
});
export const receipt = z.strictObject({ scanId });
export const cancellation = z.strictObject({ state: z.literal('cancelled') });

export type GitHubScan = z.infer<typeof detail>;
export type GitHubScanIntent = z.infer<typeof createIntent>;

export function parseGitHubScanPage(value: unknown, previous: ReturnType<typeof parseScanListCursor> | null) {
  const page = listPage.parse(value);

  if (page.nextCursor !== null) {
    const continuation = parseScanListCursor(page.nextCursor);

    if (previous && (continuation.bound !== previous.bound || continuation.last >= previous.last)) {
      throw new ScanListIdentityError();
    }
  }

  return page;
}

export function parseGitHubScan(value: unknown, id: string) {
  const scan = detail.parse(value);

  if (scan.scanId !== id) {
    throw new Error('Получен ответ для другой проверки.');
  }

  return scan;
}
