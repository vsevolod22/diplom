import {
  countVulnerabilityIdentifiers,
  identifierCountLabel,
  identifierUniqueCountLabel,
  uniqueVulnerabilityIdentifiers,
} from '@/shared/api/scans/publicVulnerabilityIdentifiers';
import type { VulnReportQuery } from '@/shared/api/scans/reportView';
import type { ScanVuln } from '@/shared/api/scans/scanTransport';

export type CheckedVulnPage = Extract<ScanVuln, { outcome: 'checked' }>;

export function vulnPageSummary(page: CheckedVulnPage, severity: VulnReportQuery['severity']) {
  const pageIdentifierCounts = countVulnerabilityIdentifiers(page.findings);
  const pageUniqueIdentifierCounts = uniqueVulnerabilityIdentifiers(page.findings);
  const emptyFilterResult = !page.findings.length && !!severity?.length;

  const pageCounts = identifierCountLabel(pageIdentifierCounts);
  const reportCounts = identifierCountLabel(page.identifierCounts ?? { cve: 0, debianTemp: 0 });
  const uniqueCounts = identifierUniqueCountLabel(pageUniqueIdentifierCounts);

  // A filtered page can be the only page without covering the entire report.
  const singlePage = page.nextCursor === null && (!page.page || page.page.offset === 0);
  const pageIsWholeReport =
    singlePage &&
    (!page.page || page.page.matchedCount === page.page.totalCount) &&
    pageCounts === reportCounts;

  return { emptyFilterResult, singlePage, pageIsWholeReport, pageCounts, reportCounts, uniqueCounts };
}
