import { isTerminalScanState } from '@/features/scan-status/state';
import { ReportViewContractError, reportViewIdentity } from '@/shared/api/scans/reportView';
import type { ScanCoverage, ScanResults, ScanStatus } from '@/shared/api/scans/scanTransport';
import { coverageLabels } from '../../coverageLabels';
import { ReportIdentityError, type PageDescription } from '../../paginationContract';
import { viewRowFingerprint } from '../../model/reportSectionModel';
import type { SectionSource } from '../useSectionPager';

export const secretSource: SectionSource<'secret'> = {
  kind: 'secret',
  initial: {
    view: 'report-v1',
    limit: 25,
    sort: 'ruleId:asc',
    ruleId: null,
    linePresence: null,
  },
  read: (transport, scanId, cursor, signal, query) => transport.results(scanId, cursor, signal, query),
};

function secretCoverage(page: ScanResults) {
  return page.coverage.find((item) => item.check === 'Secrets');
}

function checkCoverage(coverage: ScanCoverage | undefined, status: ScanStatus) {
  const result = status.perCheck?.secret;

  if (
    coverage?.status !== result?.outcome ||
    (coverage?.checkedAt !== undefined &&
      result?.checkedAt !== undefined &&
      coverage.checkedAt !== result.checkedAt) ||
    (result?.outcome === 'checked' &&
      ((result.findingCount != null && result.findingCount !== coverage?.findingCount) ||
        (result.scannerVersion != null && result.scannerVersion !== coverage?.scannerVersion)))
  ) {
    throw new ReportIdentityError();
  }

  if (coverage?.status === 'checked' && !isTerminalScanState(status.state)) {
    throw new ReportIdentityError();
  }
}

export function describeSecretPage(
  page: ScanResults,
  status: ScanStatus,
  demo: boolean,
  supported: boolean,
): PageDescription {
  if (supported && !page.page) {
    throw new ReportViewContractError();
  }

  const coverage = secretCoverage(page);

  if (!demo) {
    checkCoverage(coverage, status);
  }

  const checked = coverage?.status === 'checked';
  const rows = checked ? page.findings : [];

  return {
    checked,
    uncheckedStatus: coverage && !checked ? coverageLabels[coverage.status] : undefined,
    identity: JSON.stringify([coverage, reportViewIdentity(page.page)]),
    rowIds: rows.map((item) => item.findingId),
    rowFingerprint: viewRowFingerprint(rows, !!page.page),
    total: checked ? (page.page?.matchedCount ?? coverage.findingCount ?? null) : null,
    ...(page.page ? { wholeTotal: page.page.totalCount, offset: page.page.offset } : {}),
    nextCursor: checked ? page.nextCursor : null,
  };
}

export function secretPageContent(page: ScanResults, demo: boolean, filter: string) {
  const coverage = secretCoverage(page);
  const checked = coverage?.status === 'checked';
  const filterLocally = demo && filter !== 'all';
  const rows = checked ? page.findings : [];
  const findings = filterLocally ? rows.filter((item) => item.category === filter) : rows;

  return {
    coverage,
    findings,
    hasSecret: findings.some((finding) => finding.category === 'secret'),
    showReset: checked && filterLocally && findings.length === 0,
  };
}
