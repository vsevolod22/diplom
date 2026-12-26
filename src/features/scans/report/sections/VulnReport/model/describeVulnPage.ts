import { cveMetadataIdentity, hasCveMetadata } from '@/shared/api/scans/cveDbMetadata';
import { ReportViewContractError, reportViewIdentity } from '@/shared/api/scans/reportView';
import type { ScanStatus, ScanVuln } from '@/shared/api/scans/scanTransport';
import { coverageLabels } from '../../../coverageLabels';
import { checkVersion, matchesTarget, viewRowFingerprint } from '../../../model/reportSectionModel';
import { fingerprintReportRows } from '../../../model/reportRowFingerprint';
import { ReportIdentityError, type PageDescription } from '../../../paginationContract';

function checkCveMetadata(page: ScanVuln, status: ScanStatus) {
  const result = status.perCheck?.vuln;

  if (!hasCveMetadata(page) && !hasCveMetadata(result)) {
    return;
  }

  if (
    !('resultContractVersion' in page) ||
    !result ||
    result.resultContractVersion !== 2 ||
    page.outcome !== result.outcome ||
    cveMetadataIdentity(page) !== cveMetadataIdentity(result) ||
    (page.outcome === 'unsupported' && page.reason !== result.reason)
  ) {
    throw new ReportIdentityError();
  }
}

export function describeVulnPage(page: ScanVuln, status: ScanStatus, supported: boolean): PageDescription {
  if (supported && !page.page) {
    throw new ReportViewContractError();
  }

  checkCveMetadata(page, status);

  if (page.outcome !== 'checked') {
    return {
      checked: false,
      uncheckedStatus: coverageLabels[page.outcome],
      identity: page.outcome,
      rowIds: [],
      rowFingerprint: fingerprintReportRows([]),
      total: null,
      nextCursor: null,
    };
  }

  if (!matchesTarget(status, page)) {
    throw new ReportIdentityError();
  }

  checkVersion(status, 'vuln', page, page.findingCount);

  if (
    page.profile !== status.profile ||
    JSON.stringify(page.identifierCounts) !== JSON.stringify(status.identifierCounts)
  ) {
    throw new ReportIdentityError();
  }

  return {
    checked: true,
    identity: JSON.stringify([
      page.image,
      page.platform,
      page.checkedAt,
      page.scannerVersion,
      page.identifierCounts,
      page.os,
      page.node,
      page.db,
      'resultContractVersion' in page ? cveMetadataIdentity(page) : null,
      reportViewIdentity(page.page),
    ]),
    rowIds: page.findings.map((item) => item.findingId),
    rowFingerprint: viewRowFingerprint(page.findings, !!page.page),
    total: page.page?.matchedCount ?? page.findingCount,
    ...(page.page ? { wholeTotal: page.page.totalCount, offset: page.page.offset } : {}),
    nextCursor: page.nextCursor,
  };
}
