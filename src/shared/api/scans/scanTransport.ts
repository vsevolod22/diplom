import { z } from 'zod';
import type { ScanCheck } from './types';
import type { AnalystReviewTransport } from './analystReview';
import type { ScanDependencies } from './scanDependencies';
import type { SecretReportQuery, SbomReportQuery, VulnReportQuery } from './reportView';
import { assertPlainWire } from './vulnAdvisory';
import { wireStatus, type ScanStatus } from './scanStatusContract';
import type { ScanResults, ScanSbom } from './scanResultsContract';
import type { ScanVuln } from './scanVulnContract';

export { scanChecks } from './types';
export type { ScanCheck, ScanOutcome, ScanProgress } from './types';
export {
  parseCurrentStatus,
  parseScanStatus,
  parseScanEventHint,
  reconcileSnapshot,
  type ScanStatus,
} from './scanStatusContract';
export {
  parseCurrentResults,
  parseScanResults,
  parseCurrentSbom,
  type ScanResults,
  type ScanFinding,
  type ScanCoverage,
  type ScanSbom,
} from './scanResultsContract';
export { parseCurrentVuln, type ScanVuln, type VulnFinding } from './scanVulnContract';

export const BROWSER_SCANS_PATH = '/api/v1/browser/scans';

export type ScanIntent = {
  imageReference: string;
  scope: 'image';
  checks: ScanCheck[];
  idempotencyKey: string;
};

export type ScanCapabilities = { list: boolean; create: boolean; cancel: boolean; events: boolean };
export type ScanTransport = {
  kind: 'fixture' | 'live';
  capabilities: ScanCapabilities;
  list(signal?: AbortSignal): Promise<ScanSummary[]>;
  /** One bounded page. Optional for legacy injected transports; list() keeps its complete-array contract. */
  listPage?(cursor?: string, signal?: AbortSignal): Promise<ScanListPage>;
  get(scanId: string, signal?: AbortSignal): Promise<ScanStatus>;
  results(
    scanId: string,
    cursor?: string,
    signal?: AbortSignal,
    query?: SecretReportQuery,
  ): Promise<ScanResults>;
  sbom(scanId: string, cursor?: string, signal?: AbortSignal, query?: SbomReportQuery): Promise<ScanSbom>;
  dependencies?(scanId: string, signal?: AbortSignal): Promise<ScanDependencies>;
  vuln(scanId: string, cursor?: string, signal?: AbortSignal, query?: VulnReportQuery): Promise<ScanVuln>;
  analystReview?: AnalystReviewTransport;
  create(intent: ScanIntent): Promise<ScanReceipt>;
  cancel(scanId: string): Promise<void>;
  subscribeEvents?(scanId: string, onHint: () => void, onError: () => void, onOpen: () => void): () => void;
};

// Receipt URLs may refer to the internal API. Only the ID crosses into browser navigation.
const receipt = z.object({ scanId: z.string().uuid() });
export type ScanReceipt = z.infer<typeof receipt>;
export const parseScanReceipt = (value: unknown): ScanReceipt => receipt.parse(value);

export type ScanSummary = ScanStatus & { targetLabel: string; imageTag?: string; createdAt?: string };
export type ScanListPage = { scans: ScanSummary[]; nextCursor: string | null };

export class ScanListIdentityError extends Error {
  constructor() {
    super('История изменилась или сервер вернул несогласованную страницу. Загрузите список сначала.');
  }
}

export function parseScanListCursor(cursor: string): { bound: number; last: number } {
  if (!/^[1-9]\d{0,14}:[1-9]\d{0,14}$/.test(cursor)) {
    throw new ScanListIdentityError();
  }

  const [bound, last] = cursor.split(':').map(Number);

  if (!Number.isSafeInteger(bound) || !Number.isSafeInteger(last) || last > bound + 1) {
    throw new ScanListIdentityError();
  }

  return { bound, last };
}

const wireList = z.object({
  scans: z.array(
    z.object({
      scanId: z.string().uuid(),
      state: wireStatus.shape.state,
      digest: wireStatus.shape.digest.unwrap(),
      platform: wireStatus.shape.platform.unwrap(),
      targetLabel: z.string(),
      imageTag: z
        .string()
        .regex(/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$/)
        .optional(),
      createdAt: z.iso.datetime().optional(),
    }),
  ),
  nextCursor: z
    .string()
    .regex(/^[1-9]\d{0,14}:[1-9]\d{0,14}$/)
    .nullable(),
});

export function parseCurrentList(value: unknown): ScanListPage {
  assertPlainWire(value);
  const page = wireList.parse(value);

  if (
    page.scans.length > 100 ||
    new Set(page.scans.map((scan) => scan.scanId)).size !== page.scans.length ||
    (page.nextCursor !== null && !page.scans.length)
  ) {
    throw new ScanListIdentityError();
  }

  if (page.nextCursor !== null) {
    parseScanListCursor(page.nextCursor);
  }

  return {
    scans: page.scans.map(({ scanId, state, digest, platform, targetLabel, imageTag, createdAt }) => ({
      scanId,
      state,
      digest,
      platform,
      targetLabel,
      percent: null,
      ...(imageTag === undefined ? {} : { imageTag }),
      ...(createdAt === undefined ? {} : { createdAt }),
    })),
    nextCursor: page.nextCursor,
  };
}

export const isComparisonFindingId = (id: string) =>
  id.length > 0 && id.length <= 69 && Array.from(id).every((char) => char >= ' ' && char !== '\u007f');

export function sameOriginScanUrl(
  raw: string,
  scanId: string,
  suffix: '' | '/results' | '/sbom' | '/sbom/dependencies' | '/vuln' | '/events' = '',
): string {
  const expected = `${BROWSER_SCANS_PATH}/${encodeURIComponent(scanId)}${suffix}`;
  const url = new URL(raw, window.location.origin);

  if (
    raw !== expected ||
    url.origin !== window.location.origin ||
    url.pathname !== expected ||
    url.search ||
    url.hash
  ) {
    throw new Error('Недопустимый адрес скана');
  }

  return expected;
}
