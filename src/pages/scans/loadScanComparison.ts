import { cveMetadataIdentity } from '@/shared/api/scans/cveDbMetadata';
import { ScanAccessError, ScanNotFoundError } from '@/shared/api/scans/httpScanTransport';
import { countVulnerabilityIdentifiers } from '@/shared/api/scans/publicVulnerabilityIdentifiers';
import { normalizeReportQuery, type ReportPage } from '@/shared/api/scans/reportView';
import type { ScanStatus, ScanTransport, VulnFinding } from '@/shared/api/scans/scanTransport';
import type { ScanReportEvidence } from './scanReportEvidence';
import { projectSeverityEvidence } from './scanSeverityEvidence';
import {
  isSavedScan,
  pinnedTarget,
  type Check,
  type CheckedSbom,
  type CheckedVuln,
  type CheckStatus,
  type Dataset,
  type SbomMetadata,
  type SbomRow,
  type ScanSnapshot,
  type VulnMetadata,
  type VulnRow,
} from './scanComparison';

const LIMIT = 50;
const MAX_ROWS = 1000;
const QUERY = { view: 'report-v1', limit: LIMIT } as const;
const stableCounts = (counts: CheckedVuln['identifierCounts']) =>
  counts && [counts.cve, counts.debianTemp, counts.debianDla ?? 0].join(':');
const isUnavailable = (error: unknown) =>
  error instanceof ScanAccessError || error instanceof ScanNotFoundError;

export class ScanPairUnavailable extends Error {
  constructor() {
    super('Пара недоступна. Выберите две проверки из своей истории.');
  }
}

function assertComplete(condition: unknown): asserts condition {
  if (!condition) throw new Error('Inconsistent saved report');
}

async function collect<Row, Metadata, SourceRow>(options: {
  read: (cursor: string | undefined) => Promise<{
    metadata: Metadata;
    rows: SourceRow[];
    page?: ReportPage;
    nextCursor: string | null;
  }>;
  expected: number;
  check: Check;
  identity: (row: SourceRow) => string;
  project: (row: SourceRow) => Row;
  signal: AbortSignal;
}): Promise<Dataset<Metadata, Row>> {
  const { expected, read, signal, identity, project, check } = options;
  assertComplete(Number.isSafeInteger(expected) && expected >= 0 && expected <= MAX_ROWS);
  const query = normalizeReportQuery(check, QUERY);
  const rows: Row[] = [];
  const ids = new Set<string>();
  const cursors = new Set<string>();
  let firstMetadata: Metadata | undefined;
  let cursor: string | undefined;
  for (let index = 0; index < MAX_ROWS / LIMIT; index++) {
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
    assertComplete(JSON.stringify(firstMetadata) === JSON.stringify(metadata));
    for (const row of batch) {
      const key = identity(row);
      assertComplete(!ids.has(key));
      ids.add(key);
      rows.push(project(row));
    }
    if (rows.length === expected) {
      assertComplete(nextCursor === null);
      return { metadata: firstMetadata, rows };
    }
    assertComplete(nextCursor && nextCursor.length <= 512 && !cursors.has(nextCursor));
    cursors.add(nextCursor);
    cursor = nextCursor;
  }
  throw new Error('Saved report exceeds comparison limits');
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

async function loadVulnRows<Row extends Pick<VulnFinding, 'cveId' | 'ecosystem'>>(
  transport: ScanTransport,
  status: ScanStatus,
  coverage: CheckStatus,
  signal: AbortSignal,
  project: (row: VulnFinding) => Row,
) {
  const result = await collect<Row, VulnMetadata, VulnFinding>({
    check: 'vuln',
    expected: coverage.findingCount ?? -1,
    signal,
    identity: (row) => row.findingId,
    project,
    async read(cursor) {
      const report = await transport.vuln(status.scanId, cursor, signal, QUERY);
      assertComplete(report.outcome === 'checked' && report.findingCount === coverage.findingCount);
      assertPinned(status, coverage, report);
      assertComplete(
        cveMetadataIdentity(report) === cveMetadataIdentity(coverage) &&
          stableCounts(report.identifierCounts) === stableCounts(status.identifierCounts),
      );
      const { findings: rows, page, nextCursor, ...metadata } = report;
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

function loadVuln(transport: ScanTransport, status: ScanStatus, coverage: CheckStatus, signal: AbortSignal) {
  return loadVulnRows<VulnRow>(transport, status, coverage, signal, (row) => ({
    findingId: row.findingId,
    cveId: row.cveId,
    ecosystem: row.ecosystem,
    packageName: row.packageName,
    installedVersion: row.installedVersion,
    severity: row.severity,
    severityEvidence: projectSeverityEvidence(row),
  }));
}

async function loadSbom(
  transport: ScanTransport,
  status: ScanStatus,
  coverage: CheckStatus,
  signal: AbortSignal,
) {
  return collect<SbomRow, SbomMetadata, SbomRow>({
    check: 'sbom',
    expected: coverage.componentCount ?? -1,
    signal,
    identity: (row) => JSON.stringify([row.ecosystem, row.name, row.version]),
    project: (row) => row,
    async read(cursor) {
      const report = await transport.sbom(status.scanId, cursor, signal, QUERY);
      assertComplete(report.outcome === 'checked' && report.componentCount === coverage.componentCount);
      assertPinned(status, coverage, report);
      const { components: rows, page, nextCursor, ...metadata } = report;
      return { rows, page, nextCursor, metadata };
    },
  });
}

async function loadSnapshot(
  transport: ScanTransport,
  status: ScanStatus,
  signal: AbortSignal,
): Promise<ScanSnapshot> {
  const invalidReports: Check[] = [];
  if (!isSavedScan(status) || !pinnedTarget(status)) return { status, invalidReports };
  async function load<T>(
    check: Check,
    run: (
      transport: ScanTransport,
      status: ScanStatus,
      coverage: CheckStatus,
      signal: AbortSignal,
    ) => Promise<T>,
  ) {
    const coverage = status.perCheck?.[check];
    if (coverage?.outcome !== 'checked') return undefined;
    try {
      return await run(transport, status, coverage, signal);
    } catch (error) {
      signal.throwIfAborted();
      if (isUnavailable(error)) throw new ScanPairUnavailable();
      invalidReports.push(check);
      return undefined;
    }
  }
  const [vuln, sbom] = await Promise.all([load('vuln', loadVuln), load('sbom', loadSbom)]);
  return { status, vuln, sbom, invalidReports };
}

export async function loadSavedSbomReport(transport: ScanTransport, status: ScanStatus, signal: AbortSignal) {
  signal.throwIfAborted();
  const coverage = status.perCheck?.sbom;
  if (!isSavedScan(status) || !pinnedTarget(status) || coverage?.outcome !== 'checked') return null;
  return loadSbom(transport, status, coverage, signal);
}

export async function loadSavedVulnerabilityReport(
  transport: ScanTransport,
  status: ScanStatus,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  const coverage = status.perCheck?.vuln;
  if (!isSavedScan(status) || !pinnedTarget(status) || coverage?.outcome !== 'checked') return null;
  return loadVulnRows(transport, status, coverage, signal, (row) => row);
}

export async function loadScanReportEvidence(
  transport: ScanTransport,
  scanId: string,
  target: ScanReportEvidence,
  signal: AbortSignal,
) {
  try {
    const status = await transport.get(scanId, signal);
    signal.throwIfAborted();
    const coverage = status.perCheck?.[target.kind];
    if (
      status.scanId !== scanId ||
      !isSavedScan(status) ||
      !pinnedTarget(status) ||
      coverage?.outcome !== 'checked'
    ) {
      return null;
    }
    if (target.kind === 'vuln') {
      const { rows } = await loadVulnRows(transport, status, coverage, signal, (row) => ({
        findingId: row.findingId,
        cveId: row.cveId,
        ecosystem: row.ecosystem,
        evidence: row.findingId === target.findingId ? row : null,
      }));
      const row = rows.find((item) => item.evidence)?.evidence;
      return row ? { kind: 'vuln' as const, row, status } : null;
    }
    const { rows } = await loadSbom(transport, status, coverage, signal);
    const row = rows.find(
      (item) =>
        item.ecosystem === target.row.ecosystem &&
        item.name === target.row.name &&
        item.version === target.row.version,
    );
    return row ? { kind: 'sbom' as const, row, status } : null;
  } catch (error) {
    signal.throwIfAborted();
    if (isUnavailable(error)) return null;
    throw error;
  }
}

export async function loadScanComparison(
  transport: ScanTransport,
  aId: string,
  bId: string,
  parent: AbortSignal,
) {
  const controller = new AbortController();
  const abort = () => controller.abort(parent.reason);
  parent.addEventListener('abort', abort, { once: true });
  const { signal } = controller;
  try {
    parent.throwIfAborted();
    async function status(id: string) {
      const result = await transport.get(id, signal);
      assertComplete(result.scanId === id);
      return result;
    }
    const aRead = status(aId);
    const [a, b] = await Promise.all([aRead, aId === bId ? aRead : status(bId)]);
    signal.throwIfAborted();
    const left = loadSnapshot(transport, a, signal);
    const snapshots = await Promise.all([left, aId === bId ? left : loadSnapshot(transport, b, signal)]);
    signal.throwIfAborted();
    return snapshots;
  } catch (error) {
    controller.abort();
    parent.throwIfAborted();
    if (isUnavailable(error)) throw new ScanPairUnavailable();
    throw error;
  } finally {
    parent.removeEventListener('abort', abort);
  }
}
