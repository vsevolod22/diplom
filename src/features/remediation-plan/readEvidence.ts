import { pinnedTarget, vulnerabilityReportAccessLost } from '@/features/saved-report';
import { cveMetadataIdentity } from '@/shared/api/scans/cveDbMetadata';
import { ScanHttpError } from '@/shared/api/scans/httpScanTransport';
import {
  normalizeReportQuery,
  reportViewIdentity,
  type ReportKind,
  type ReportPage,
} from '@/shared/api/scans/reportView';
import {
  isComparisonFindingId,
  type ScanStatus,
  type ScanTransport,
  type VulnFinding,
} from '@/shared/api/scans/scanTransport';

const PAGE_LIMIT = 50;
const MAX_PAGES = 3;
const query = { view: 'report-v1', limit: PAGE_LIMIT } as const;

export type SecretEvidence = { findingId: string | null; rule: string | null; line: number | null };
export type Evidence<Row> =
  | { state: 'complete' | 'limited'; total: number; rows: Row[]; refreshFailed?: boolean }
  | { state: 'unavailable' | 'error' };

export type PlanEvidence = { vuln: Evidence<VulnFinding>; secrets: Evidence<SecretEvidence> };

function assertEvidence(condition: unknown): asserts condition {
  if (!condition) {
    throw new Error('Несогласованные данные отчёта');
  }
}

async function readPages<Row extends { findingId: string }>({
  check,
  total,
  signal,
  paged,
  read,
}: {
  check: Extract<ReportKind, 'vuln' | 'secret'>;
  total: number;
  signal: AbortSignal;
  paged: boolean;
  read: (cursor?: string) => Promise<{
    rows: Row[];
    nextCursor: string | null;
    page?: ReportPage;
    identity: string;
  }>;
}): Promise<Extract<Evidence<Row>, { rows: Row[] }>> {
  const rows: Row[] = [];
  const ids = new Set<string>();
  const cursors = new Set<string>();
  const expected = normalizeReportQuery(check, query);
  let identity: string | undefined;
  let cursor: string | undefined;
  for (let index = 0; index < MAX_PAGES; index++) {
    signal.throwIfAborted();
    const { rows: batch, page, nextCursor, identity: stamp } = await read(cursor);
    signal.throwIfAborted();

    if (paged) {
      assertEvidence(
        page?.version === 1 &&
          page.limit === PAGE_LIMIT &&
          page.sort === expected.sort &&
          JSON.stringify(page.filters) === JSON.stringify(expected.filters) &&
          page.totalCount === total &&
          page.matchedCount === total &&
          page.offset === rows.length &&
          page.returnedCount === batch.length &&
          batch.length === Math.min(PAGE_LIMIT, total - rows.length),
      );
    } else {
      // The demo transport can expose one unfiltered page instead of report-v1.
      assertEvidence(batch.length === total && total <= PAGE_LIMIT && nextCursor === null);
    }

    const batchIdentity = JSON.stringify([stamp, reportViewIdentity(page)]);
    identity ??= batchIdentity;
    assertEvidence(identity === batchIdentity);
    for (const row of batch) {
      assertEvidence(isComparisonFindingId(row.findingId) && !ids.has(row.findingId));
      ids.add(row.findingId);
      rows.push(row);
    }

    if (rows.length === total) {
      assertEvidence(nextCursor === null);

      return { state: 'complete', total, rows };
    }

    assertEvidence(nextCursor && nextCursor.length <= 512 && !cursors.has(nextCursor));
    cursors.add(nextCursor);
    cursor = nextCursor;
  }

  return { state: 'limited', total, rows };
}

function checkedCount(status: ScanStatus, check: 'vuln' | 'secret') {
  const saved = status.perCheck?.[check];
  const count = saved?.findingCount;

  return saved?.check === check &&
    saved.outcome === 'checked' &&
    count != null &&
    Number.isSafeInteger(count) &&
    count >= 0
    ? count
    : null;
}

async function readVulnerabilities(
  status: ScanStatus,
  transport: ScanTransport,
  signal: AbortSignal,
): Promise<Evidence<VulnFinding>> {
  const total = checkedCount(status, 'vuln');

  if (total === null) {
    return { state: 'unavailable' };
  }

  if (total === 0) {
    return { state: 'complete', total, rows: [] };
  }

  const target = pinnedTarget(status);
  const saved = status.perCheck?.vuln;

  if (!target || !saved?.checkedAt || !saved.scannerVersion) {
    return { state: 'unavailable' };
  }

  const paged = transport.kind !== 'fixture';

  return readPages({
    check: 'vuln',
    total,
    signal,
    paged,
    async read(cursor) {
      const report = await transport.vuln(status.scanId, cursor, signal, paged ? query : undefined);
      assertEvidence(
        report.outcome === 'checked' &&
          report.coverage === saved.coverage &&
          report.findingCount === total &&
          report.image === target.image &&
          report.platform === target.platform &&
          report.profile === status.profile &&
          report.checkedAt === saved.checkedAt &&
          report.scannerVersion === saved.scannerVersion &&
          cveMetadataIdentity(report) === cveMetadataIdentity(saved) &&
          JSON.stringify(report.identifierCounts) === JSON.stringify(status.identifierCounts),
      );

      return {
        rows: report.findings,
        page: report.page,
        nextCursor: report.nextCursor,
        identity: JSON.stringify([report.os, report.node, report.db]),
      };
    },
  });
}

async function readSecrets(
  status: ScanStatus,
  transport: ScanTransport,
  signal: AbortSignal,
): Promise<Evidence<SecretEvidence>> {
  const total = checkedCount(status, 'secret');

  if (total === null) {
    return { state: 'unavailable' };
  }

  if (total === 0) {
    return { state: 'complete', total, rows: [] };
  }

  const saved = status.perCheck?.secret;
  const paged = transport.kind !== 'fixture';
  const report = await readPages({
    check: 'secret',
    total,
    signal,
    paged,
    async read(cursor) {
      const page = await transport.results(status.scanId, cursor, signal, paged ? query : undefined);
      const coverage = page.coverage.find(({ check }) => check === 'Secrets');
      assertEvidence(
        coverage?.status === 'checked' &&
          coverage.findingCount === total &&
          (saved?.scannerVersion == null || coverage.scannerVersion === saved.scannerVersion) &&
          (saved?.checkedAt === undefined || coverage.checkedAt === saved.checkedAt) &&
          page.findings.every(({ category }) => category === 'secret'),
      );

      return {
        rows: page.findings.map(({ findingId, ruleId, line }) => ({ findingId, ruleId, line })),
        page: page.page,
        nextCursor: page.nextCursor,
        identity: JSON.stringify([coverage.scannerVersion, coverage.checkedAt]),
      };
    },
  });

  return {
    ...report,
    rows: report.rows.map(({ findingId, ruleId, line }) => ({
      findingId:
        /^secret-\d{1,6}-\d{1,6}$/.test(findingId) || (!paged && /^demo-\d+$/.test(findingId))
          ? findingId
          : null,
      rule: /^rule-[a-f0-9]{16}$/.test(ruleId) ? ruleId : null,
      line: typeof line === 'number' && Number.isSafeInteger(line) && line >= 0 ? line : null,
    })),
  };
}

export async function readRemediationEvidence(
  status: ScanStatus,
  transport: ScanTransport,
  signal: AbortSignal,
  previous?: PlanEvidence,
): Promise<PlanEvidence> {
  const controller = new AbortController();
  const readSignal = AbortSignal.any([signal, controller.signal]);
  const read = async <Row>(
    loader: (status: ScanStatus, transport: ScanTransport, signal: AbortSignal) => Promise<Evidence<Row>>,
    saved?: Evidence<Row>,
  ): Promise<Evidence<Row>> => {
    try {
      return await loader(status, transport, readSignal);
    } catch (error) {
      readSignal.throwIfAborted();

      if (vulnerabilityReportAccessLost(error)) {
        throw error;
      }

      // Only a transient read failure can reuse a verified section of this exact plan.
      const transient =
        error instanceof TypeError ||
        (error instanceof ScanHttpError && (error.status >= 500 || error.status === 429));

      if (transient && saved && 'rows' in saved) {
        return { ...saved, refreshFailed: true };
      }

      return { state: 'error' } as const;
    }
  };
  try {
    const [vuln, secrets] = await Promise.all([
      read(readVulnerabilities, previous?.vuln),
      read(readSecrets, previous?.secrets),
    ]);

    return { vuln, secrets };
  } finally {
    controller.abort();
  }
}
