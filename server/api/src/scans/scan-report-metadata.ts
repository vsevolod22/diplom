import type { VulnDataset } from '../ledger/ledger.js';
import type { ArchiveScanReport } from '../worker/archive-scan-worker.js';
import { dbEvidenceMetadata, type CveDbEvidence } from '../worker/cve-db-evidence.js';
import type { ReportKind } from './report-query.js';

export function archivePolicyMetadata(report: ArchiveScanReport) {
  const vuln = report.vuln;

  if (!vuln || vuln.outcome === 'failed' || !vuln.db || !vuln.dbPolicy) {
    return {};
  }

  return policyMetadata({ db: vuln.db, checkedAt: report.checkedAt, dbPolicy: vuln.dbPolicy });
}

export function policyMetadata(evidence: CveDbEvidence) {
  const { checkedAt, ...metadata } = dbEvidenceMetadata(evidence);

  return { ...metadata, workerCheckedAt: checkedAt };
}

// The cursor binds the original check, not the page, the other checks or the archive metrics.
export function archiveSnapshot(archive: ArchiveScanReport, kind: ReportKind) {
  return {
    receipt: archive.receipt,
    scannerVersion: archive.scannerVersion,
    checkedAt: archive.checkedAt,
    [kind]: archive[kind],
  };
}

export function datasetVulnReport(dataset: VulnDataset) {
  const { dbEvidence, ...report } =
    dataset.outcome === 'checked' ? dataset : { ...dataset, dbEvidence: undefined };

  return { ...report, ...(dbEvidence ? policyMetadata(dbEvidence) : {}) };
}

export function archiveStamp(archive: ArchiveScanReport) {
  return { scannerVersion: archive.scannerVersion, checkedAt: new Date(archive.checkedAt).toISOString() };
}

export function checkedVulnMetadata(
  archive: ArchiveScanReport,
  result: Extract<ArchiveScanReport['vuln'], { outcome: 'checked' }>,
) {
  return {
    db: result.db,
    os: result.os,
    node: result.node,
    ...archiveStamp(archive),
    ...archivePolicyMetadata(archive),
  };
}

export function unsupportedVulnMetadata(
  archive: ArchiveScanReport,
  result: Exclude<ArchiveScanReport['vuln'], undefined | { outcome: 'checked' }>,
) {
  if (result.outcome !== 'unsupported') {
    return undefined;
  }

  return {
    os: result.os,
    node: result.node,
    db: result.db,
    ...(result.dbPolicy
      ? {
          ...archivePolicyMetadata(archive),
          checkedAt: new Date(archive.checkedAt).toISOString(),
        }
      : {}),
  };
}
