import { persistedFailureDetail } from '../oci/image-failure.js';
import type { ArchiveScanReport } from '../worker/archive-scan-worker.js';
import type { ReportKind } from './report-query.js';
import { pinnedImageReference } from './scan-names.js';
import { archiveStamp, checkedVulnMetadata, unsupportedVulnMetadata } from './scan-report-metadata.js';
import { archivePage, type LegacyPage } from './scan-report-pagination.js';

type Result<K extends ReportKind> = NonNullable<ArchiveScanReport[K]>;
type Checked<K extends ReportKind> = Extract<Result<K>, { outcome: 'checked' }>;
type Unchecked<K extends ReportKind> = Exclude<Result<K>, { outcome: 'checked' }>;

// Keep checked-only fields absent on unsuccessful checks, including in the public page types.
type UncheckedSbomReport = Pick<Unchecked<'sbom'>, 'outcome' | 'reason'> &
  ReturnType<typeof persistedFailureDetail> & {
    errorCode?: string;
    coverage: string;
    components: never[];
    image?: never;
    platform?: never;
    os?: never;
    componentCount?: never;
    scannerVersion?: never;
    checkedAt?: never;
  };

type SecretFailure = ReturnType<typeof persistedFailureDetail> & {
  reason: Unchecked<'secret'>['reason'];
  findingCount: null;
  errorCode: string;
  scannerVersion: ArchiveScanReport['scannerVersion'];
  checkedAt?: never;
};

function failureCode(reason: string): string {
  return reason === 'SCAN_TIMEOUT' ? 'SCAN_TIMEOUT' : 'SCAN_FAILED';
}

function archiveFailureCode(result: Unchecked<'sbom' | 'vuln'>) {
  return result.outcome === 'failed' ? { errorCode: failureCode(result.reason) } : undefined;
}

function uncheckedVulnFields(result: Unchecked<'vuln'>) {
  return { outcome: result.outcome, reason: result.reason, ...persistedFailureDetail(result) };
}

function vulnRows(archive: ArchiveScanReport, result: Checked<'vuln'>, findings = result.findings) {
  return {
    coverage: 'image',
    image: pinnedImageReference(archive.receipt),
    platform: archive.receipt.platform,
    findings,
    findingCount: result.findings.length,
  };
}

export function archiveVulnReport(archive: ArchiveScanReport, result: Result<'vuln'>) {
  if (result.outcome !== 'checked') {
    return {
      ...uncheckedVulnFields(result),
      coverage: 'image',
      findings: [],
      ...archiveFailureCode(result),
      ...unsupportedVulnMetadata(archive, result),
    };
  }

  return { outcome: result.outcome, ...vulnRows(archive, result), ...checkedVulnMetadata(archive, result) };
}

export function archiveVulnPage(archive: ArchiveScanReport, result: Result<'vuln'>, page: LegacyPage) {
  if (result.outcome !== 'checked') {
    return {
      ...uncheckedVulnFields(result),
      ...archiveFailureCode(result),
      coverage: 'image',
      findings: [],
      nextCursor: null,
      ...unsupportedVulnMetadata(archive, result),
    };
  }

  const { items, nextCursor } = archivePage(result.findings, page);

  return {
    outcome: 'checked',
    ...vulnRows(archive, result, items),
    nextCursor,
    ...checkedVulnMetadata(archive, result),
  };
}

function uncheckedSbomReport(result: Unchecked<'sbom'>): UncheckedSbomReport {
  return {
    outcome: result.outcome,
    reason: result.reason,
    ...persistedFailureDetail(result),
    ...archiveFailureCode(result),
    coverage: 'image',
    components: [],
  };
}

function sbomRows({ sbom }: Checked<'sbom'>, components = sbom.components) {
  return {
    coverage: 'image',
    image: sbom.image,
    platform: sbom.platform,
    os: sbom.os,
    components,
    componentCount: sbom.components.length,
  };
}

export function archiveSbomReport(archive: ArchiveScanReport, result: Result<'sbom'>) {
  return result.outcome === 'checked'
    ? { outcome: result.outcome, ...sbomRows(result), ...archiveStamp(archive) }
    : uncheckedSbomReport(result);
}

export function archiveSbomPage(archive: ArchiveScanReport, result: Result<'sbom'>, page: LegacyPage) {
  if (result.outcome !== 'checked') {
    return { ...uncheckedSbomReport(result), nextCursor: null };
  }

  const { items, nextCursor } = archivePage(result.sbom.components, page);

  return { outcome: 'checked', ...sbomRows(result, items), nextCursor, ...archiveStamp(archive) };
}

function secretFailure(archive: ArchiveScanReport, result: Unchecked<'secret'>): SecretFailure {
  return {
    reason: result.reason,
    ...persistedFailureDetail(result),
    findingCount: null,
    errorCode: failureCode(result.reason),
    scannerVersion: archive.scannerVersion,
  };
}

function secretCount(archive: ArchiveScanReport, result: Checked<'secret'>) {
  return { findingCount: result.findings.length, errorCode: null, ...archiveStamp(archive) };
}

export function archiveSecretReport(archive: ArchiveScanReport, result: Result<'secret'>) {
  if (result.outcome !== 'checked') {
    return {
      findings: [],
      coverage: {
        check: 'secret',
        outcome: result.outcome,
        coverage: 'image',
        ...secretFailure(archive, result),
      },
    };
  }

  return {
    findings: result.findings,
    coverage: {
      check: 'secret',
      outcome: result.outcome,
      coverage: 'image',
      ...secretCount(archive, result),
    },
  };
}

export function archiveSecretPage(archive: ArchiveScanReport, result: Result<'secret'>, page: LegacyPage) {
  if (result.outcome !== 'checked') {
    return {
      findings: [],
      nextCursor: null,
      coverage: {
        check: 'secret',
        coverage: 'image',
        outcome: result.outcome,
        ...secretFailure(archive, result),
      },
    };
  }

  const { items, nextCursor } = archivePage(result.findings, page);

  return {
    findings: items,
    nextCursor,
    coverage: { check: 'secret', outcome: 'checked', coverage: 'image', ...secretCount(archive, result) },
  };
}
