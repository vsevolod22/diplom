import { cveMetadataIdentity } from '@/shared/api/scans/cveDbMetadata';
import { countVulnerabilityIdentifiers } from '@/shared/api/scans/publicVulnerabilityIdentifiers';
import { normalizeReportQuery, type ReportKind, type ReportPage } from '@/shared/api/scans/reportView';
import type {
  ScanCoverage,
  ScanFinding,
  ScanStatus,
  ScanTransport,
  VulnFinding,
} from '@/shared/api/scans/scanTransport';
import { sbomRowKey } from '../sbom-row';
import { isSavedScan, pinnedTarget } from './savedTarget';
import type {
  CheckedSbom,
  CheckedVuln,
  CheckStatus,
  Dataset,
  SbomMetadata,
  SbomRow,
  VulnMetadata,
} from './types';

const LIMIT = 50;
export const MAX_SAVED_REPORT_ROWS = 1000;
const QUERY = { view: 'report-v1', limit: LIMIT } as const;
const stableCounts = (counts: CheckedVuln['identifierCounts']) =>
  counts && [counts.cve, counts.debianTemp, counts.debianDla ?? 0].join(':');

function assertComplete(condition: unknown): asserts condition {
  if (!condition) {
    throw new Error('Inconsistent saved report');
  }
}

async function collect<Row, Metadata>(options: {
  read: (cursor: string | undefined) => Promise<{
    metadata: Metadata;
    rows: Row[];
    page?: ReportPage;
    nextCursor: string | null;
  }>;
  expected: number;
  check: ReportKind;
  identity: (row: Row) => string;
  /** Optional canonical form for equivalent metadata that differs only in optional zeros. */
  metadataIdentity?: (metadata: Metadata) => string;
  signal: AbortSignal;
}): Promise<Dataset<Metadata, Row>> {
  const { expected, read, signal, identity, check } = options;
  const metadataIdentity = options.metadataIdentity ?? ((metadata: Metadata) => JSON.stringify(metadata));
  assertComplete(Number.isSafeInteger(expected) && expected >= 0 && expected <= MAX_SAVED_REPORT_ROWS);
  const query = normalizeReportQuery(check, QUERY);
  const rows: Row[] = [];
  const ids = new Set<string>();
  const cursors = new Set<string>();
  let firstMetadata: Metadata | undefined;
  let cursor: string | undefined;
  for (let index = 0; index < MAX_SAVED_REPORT_ROWS / LIMIT; index++) {
    signal.throwIfAborted();
    const { metadata, page, nextCursor, rows: batch } = await read(cursor);
    signal.throwIfAborted();
    assertComplete(
      page?.version === 1 &&
        page.limit === LIMIT &&
        page.sort === query.sort &&
        JSON.stringify(page.filters) === JSON.stringify(query.filters) &&
        page.offset === rows.length &&
        page.totalCount === expected &&
        page.matchedCount === expected &&
        page.returnedCount === batch.length &&
        batch.length === Math.min(LIMIT, expected - rows.length),
    );
    firstMetadata ??= metadata;
    assertComplete(metadataIdentity(firstMetadata) === metadataIdentity(metadata));
    for (const row of batch) {
      const key = identity(row);
      assertComplete(!ids.has(key));
      ids.add(key);
      rows.push(row);
    }

    if (rows.length === expected) {
      assertComplete(nextCursor === null);

      return { metadata: firstMetadata, rows };
    }

    assertComplete(nextCursor && nextCursor.length <= 512 && !cursors.has(nextCursor));
    cursors.add(nextCursor);
    cursor = nextCursor;
  }
  throw new Error('Saved report exceeds read limits');
}

function assertPinned(status: ScanStatus, coverage: CheckStatus, page: CheckedVuln | CheckedSbom) {
  const target = pinnedTarget(status);
  assertComplete(
    target &&
      page.image === target.image &&
      page.platform === target.platform &&
      page.profile === status.profile &&
      page.scannerVersion === coverage.scannerVersion &&
      page.coverage === coverage.coverage &&
      Number.isFinite(Date.parse(page.checkedAt)) &&
      page.checkedAt === coverage.checkedAt,
  );
}

export async function loadSavedVulnerabilityReport(
  transport: ScanTransport,
  status: ScanStatus,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  const coverage = status.perCheck?.vuln;

  if (!isSavedScan(status) || !pinnedTarget(status) || coverage?.outcome !== 'checked') {
    return null;
  }

  const result = await collect<VulnFinding, VulnMetadata>({
    check: 'vuln',
    expected: coverage.findingCount ?? -1,
    signal,
    identity: (row) => row.findingId,
    metadataIdentity: (metadata) => {
      const { identifierCounts, ...rest } = metadata;

      return `${JSON.stringify(rest)}:${stableCounts(identifierCounts)}`;
    },
    async read(cursor) {
      const report = await transport.vuln(status.scanId, cursor, signal, QUERY);
      assertComplete(report.outcome === 'checked' && report.findingCount === coverage.findingCount);
      assertPinned(status, coverage, report);
      assertComplete(
        cveMetadataIdentity(report) === cveMetadataIdentity(coverage) &&
          stableCounts(report.identifierCounts) === stableCounts(status.identifierCounts),
      );
      const { findings: rows, page, nextCursor, ...metadata } = report;
      // Analyst review keys describe only the items on this page.
      delete metadata.analystReviewKeys;

      return { rows, page, nextCursor, metadata };
    },
  });

  if (status.identifierCounts) {
    assertComplete(
      stableCounts(countVulnerabilityIdentifiers(result.rows)) === stableCounts(status.identifierCounts),
    );
  }

  return result;
}

export async function loadSavedSbomReport(transport: ScanTransport, status: ScanStatus, signal: AbortSignal) {
  signal.throwIfAborted();
  const coverage = status.perCheck?.sbom;

  if (!isSavedScan(status) || !pinnedTarget(status) || coverage?.outcome !== 'checked') {
    return null;
  }

  return collect<SbomRow, SbomMetadata>({
    check: 'sbom',
    expected: coverage.componentCount ?? -1,
    signal,
    identity: sbomRowKey,
    async read(cursor) {
      const report = await transport.sbom(status.scanId, cursor, signal, QUERY);
      assertComplete(report.outcome === 'checked' && report.componentCount === coverage.componentCount);
      assertPinned(status, coverage, report);
      const { components: rows, page, nextCursor, ...metadata } = report;

      return { rows, page, nextCursor, metadata };
    },
  });
}

export async function loadSavedSecretFindings(
  transport: ScanTransport,
  status: ScanStatus,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  const result = status.perCheck?.secret;
  const count = result?.findingCount;

  if (!isSavedScan(status) || result?.check !== 'secret' || result.outcome !== 'checked' || count == null) {
    return null;
  }

  assertComplete(Number.isSafeInteger(count) && count >= 0 && count <= MAX_SAVED_REPORT_ROWS);

  if (count === 0) {
    return [];
  }

  if (transport.kind === 'fixture') {
    const report = await transport.results(status.scanId, undefined, signal);
    signal.throwIfAborted();
    const coverage = report.coverage.find(({ check }) => check === 'Secrets');
    assertComplete(
      report.nextCursor === null &&
        report.findings.length === count &&
        new Set(report.findings.map(({ findingId }) => findingId)).size === count &&
        coverage?.status === 'checked' &&
        coverage.findingCount === count,
    );

    return report.findings;
  }

  const saved = await collect<ScanFinding, ScanCoverage>({
    check: 'secret',
    expected: count,
    signal,
    identity: (row) => row.findingId,
    async read(cursor) {
      const {
        coverage,
        findings: rows,
        page,
        nextCursor,
      } = await transport.results(status.scanId, cursor, signal, QUERY);
      const metadata = coverage.find(({ check }) => check === 'Secrets');
      assertComplete(
        metadata?.status === 'checked' &&
          metadata.findingCount === count &&
          (result.scannerVersion == null || metadata.scannerVersion === result.scannerVersion) &&
          (result.checkedAt === undefined || metadata.checkedAt === result.checkedAt),
      );

      return { metadata, rows, page, nextCursor };
    },
  });

  return saved.rows;
}
