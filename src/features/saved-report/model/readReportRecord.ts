import { ScanAccessError, ScanNotFoundError } from '@/shared/api/scans/httpScanTransport';
import type { ScanTransport } from '@/shared/api/scans/scanTransport';
import type { ScanReportEvidence } from '../evidence';
import { loadSavedSbomReport, loadSavedVulnerabilityReport } from './readSavedReport';

const isUnavailable = (error: unknown) =>
  error instanceof ScanAccessError || error instanceof ScanNotFoundError;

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
