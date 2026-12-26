import { sbomRowKey } from '@/features/saved-report/sbom-row';
import { ReportViewContractError, reportViewIdentity } from '@/shared/api/scans/reportView';
import type { ScanSbom, ScanStatus } from '@/shared/api/scans/scanTransport';
import { coverageLabels } from '../../coverageLabels';
import { ReportIdentityError, type PageDescription } from '../../paginationContract';
import { checkVersion, matchesTarget, viewRowFingerprint } from '../../model/reportSectionModel';
import { fingerprintReportRows } from '../../model/reportRowFingerprint';
import type { SectionSource } from '../useSectionPager';

export const sbomSource: SectionSource<'sbom'> = {
  kind: 'sbom',
  initial: {
    view: 'report-v1',
    limit: 25,
    sort: 'name:asc',
    ecosystem: null,
    name: null,
  },
  read: (transport, scanId, cursor, signal, query) => transport.sbom(scanId, cursor, signal, query),
};

export function describeSbomPage(page: ScanSbom, status: ScanStatus, supported: boolean): PageDescription {
  if (supported && !page.page) {
    throw new ReportViewContractError();
  }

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

  checkVersion(status, 'sbom', page, page.componentCount);

  return {
    checked: true,
    identity: JSON.stringify([
      page.image,
      page.platform,
      page.checkedAt,
      page.scannerVersion,
      page.os,
      reportViewIdentity(page.page),
    ]),
    rowIds: page.components.map(sbomRowKey),
    rowFingerprint: viewRowFingerprint(page.components, !!page.page),
    total: page.page?.matchedCount ?? page.componentCount,
    ...(page.page ? { wholeTotal: page.page.totalCount, offset: page.page.offset } : {}),
    nextCursor: page.nextCursor,
  };
}
