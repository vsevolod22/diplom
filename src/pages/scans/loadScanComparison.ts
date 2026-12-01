import {
  loadSavedSbomReport,
  loadSavedVulnerabilityReport,
} from '@/features/scans/saved-report/model/readSavedReport';
import { isSavedScan, pinnedTarget } from '@/features/scans/saved-report/model/savedTarget';
import type { Check } from '@/features/scans/saved-report/model/types';
import { ScanAccessError, ScanNotFoundError } from '@/shared/api/scans/httpScanTransport';
import type { ScanStatus, ScanTransport, VulnFinding } from '@/shared/api/scans/scanTransport';
import type { ScanSnapshot, VulnRow } from './scanComparison';
import type { ScanReportEvidence } from './scanReportEvidence';
import { projectSeverityEvidence } from './scanSeverityEvidence';

const isUnavailable = (error: unknown) =>
  error instanceof ScanAccessError || error instanceof ScanNotFoundError;

export class ScanPairUnavailable extends Error {
  constructor() {
    super('Пара недоступна. Выберите две проверки из своей истории.');
  }
}

function projectVulnRow(row: VulnFinding): VulnRow {
  return {
    findingId: row.findingId,
    cveId: row.cveId,
    ecosystem: row.ecosystem,
    packageName: row.packageName,
    installedVersion: row.installedVersion,
    severity: row.severity,
    severityEvidence: projectSeverityEvidence(row),
  };
}

async function loadSnapshot(
  transport: ScanTransport,
  status: ScanStatus,
  signal: AbortSignal,
): Promise<ScanSnapshot> {
  const invalidReports: Check[] = [];
  if (!isSavedScan(status) || !pinnedTarget(status)) return { status, invalidReports };
  async function load<Report, Projected>(
    check: Check,
    run: (transport: ScanTransport, status: ScanStatus, signal: AbortSignal) => Promise<Report | null>,
    project: (report: Report) => Projected,
  ) {
    try {
      const report = await run(transport, status, signal);
      return report === null ? undefined : project(report);
    } catch (error) {
      signal.throwIfAborted();
      if (isUnavailable(error)) throw new ScanPairUnavailable();
      invalidReports.push(check);
      return undefined;
    }
  }
  const [vuln, sbom] = await Promise.all([
    load('vuln', loadSavedVulnerabilityReport, ({ metadata, rows }) => ({
      metadata,
      rows: rows.map(projectVulnRow),
    })),
    load('sbom', loadSavedSbomReport, (report) => report),
  ]);
  return { status, vuln, sbom, invalidReports };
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
    if (status.scanId !== scanId) return null;
    if (target.kind === 'vuln') {
      const report = await loadSavedVulnerabilityReport(transport, status, signal);
      const row = report?.rows.find((item) => item.findingId === target.findingId);
      return row ? { kind: 'vuln' as const, row, status } : null;
    }
    const report = await loadSavedSbomReport(transport, status, signal);
    const row = report?.rows.find(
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
      if (result.scanId !== id) throw new Error('Inconsistent saved report');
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
