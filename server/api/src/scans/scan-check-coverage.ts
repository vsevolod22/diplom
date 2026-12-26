import type { ScanLedger, ScanStatusSnapshot } from '../ledger/ledger.js';
import { persistedFailureDetail } from '../oci/image-failure.js';
import type { ArchiveScanReport } from '../worker/archive-scan-worker.js';
import { archivePolicyMetadata, policyMetadata } from './scan-report-reader.js';

export function configCoverage(config: ScanStatusSnapshot['config']) {
  if (!config) {
    return null;
  }

  return {
    check: 'config',
    coverage: 'image',
    ...config.config,
    checksVersion: config.checksVersion,
    resourcePolicyVersion: config.resourcePolicyVersion,
    supportedRuleIds: config.supportedRuleIds,
    completedRuleIds: config.completedRuleIds,
    findingCount: config.findings.length,
  };
}

type ReportPage =
  | { kind: 'sbom'; page: ReturnType<ScanLedger['sbom']> }
  | { kind: 'vuln'; page: ReturnType<ScanLedger['vuln']> };

export function pageCoverage({ kind, page }: ReportPage) {
  // The legacy status exposes a string check name for every kind of report.
  const check: string = kind;

  if (page?.outcome === 'failed') {
    return { check, coverage: page.coverage, outcome: page.outcome, errorCode: page.errorCode };
  }

  if (page?.outcome !== 'checked') {
    return null;
  }

  const status = { check, coverage: page.coverage, outcome: page.outcome };
  const scanner = { scannerVersion: page.scannerVersion, checkedAt: page.checkedAt };

  if (kind === 'sbom') {
    return { ...status, componentCount: page.componentCount, ...scanner };
  }

  return {
    ...status,
    findingCount: page.findingCount,
    ...scanner,
    ...(page.dbEvidence ? policyMetadata(page.dbEvidence) : {}),
  };
}

type ArchiveCheck = Exclude<ScanStatusSnapshot['checks'][number], 'config'>;

function archiveCheckDetails(archive: ArchiveScanReport, check: ArchiveCheck) {
  if (check === 'secret') {
    return archive.secret?.outcome === 'checked' ? { findingCount: archive.secret.findings.length } : {};
  }

  if (check === 'sbom') {
    return archive.sbom?.outcome === 'checked' ? { componentCount: archive.sbom.sbom.components.length } : {};
  }

  const { vuln } = archive;

  if (!vuln || vuln.outcome === 'failed') {
    return {};
  }

  // Unsupported inventories still carry their OS, Node and database evidence.
  return {
    ...(vuln.outcome === 'checked' ? { findingCount: vuln.findings.length } : {}),
    os: vuln.os,
    node: vuln.node,
    db: vuln.db,
    ...archivePolicyMetadata(archive),
  };
}

function archiveCheckCoverage(archive: ArchiveScanReport, check: ArchiveCheck) {
  const result = archive[check];

  if (!result) {
    return null;
  }

  const errorCode =
    result.outcome === 'failed' ? (result.reason === 'SCAN_TIMEOUT' ? 'SCAN_TIMEOUT' : 'SCAN_FAILED') : null;

  return {
    check,
    coverage: 'image',
    outcome: result.outcome,
    errorCode,
    ...(result.outcome !== 'checked' ? { reason: result.reason } : {}),
    ...persistedFailureDetail(result),
    ...archiveCheckDetails(archive, check),
    scannerVersion: archive.scannerVersion,
    checksVersion: archive.receipt.checksVersion,
    checkedAt: new Date(archive.checkedAt).toISOString(),
  };
}

export function archiveCoverage(
  checks: ScanStatusSnapshot['checks'],
  archive: ArchiveScanReport,
  config: ReturnType<typeof configCoverage>,
) {
  return Object.fromEntries(
    checks.map((check) => {
      // Config is published separately and has no corresponding archive entry.
      if (check === 'config') {
        return [check, config];
      }

      return [check, archiveCheckCoverage(archive, check)];
    }),
  );
}
