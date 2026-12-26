import { isReviewableFinding, reviewTarget } from '../ledger/finding-review.js';
import type { ScanLedger } from '../ledger/ledger.js';
import { pageVuln, pageSbom, pageSecrets, type ReportContext } from './report-page.js';
import type { archiveSbomReport, archiveVulnReport } from './scan-archive-report.js';
import type { datasetVulnReport } from './scan-report-metadata.js';
import { matchingQuery } from './scan-report-pagination.js';

type CursorSource = {
  snapshot: { scan: NonNullable<ReturnType<ScanLedger['snapshot']>>; report: unknown };
};
type VulnSource = CursorSource & {
  report: ReturnType<typeof archiveVulnReport | typeof datasetVulnReport>;
  reviewBasis: Parameters<typeof reviewTarget>[0] | undefined;
};
type SbomSource = CursorSource & {
  report: ReturnType<typeof archiveSbomReport> | NonNullable<ReturnType<ScanLedger['sbomDataset']>>;
};
type SecretSource = CursorSource & {
  report: NonNullable<ReturnType<ScanLedger['secretDataset']>>;
};

export function vulnerabilityPage(source: VulnSource, rawQuery: unknown, context: ReportContext) {
  const query = matchingQuery('vuln', rawQuery);
  const { report, snapshot, reviewBasis } = source;
  const { items, ...paging } = pageVuln(
    report.findings,
    query,
    context,
    snapshot,
    report.outcome === 'checked',
  );
  const page = { ...report, findings: items, ...paging };

  if (!reviewBasis) {
    return page;
  }

  // An eligible page with no reviewable rows still carries an empty map.
  const analystReviewKeys = Object.fromEntries(
    items
      .filter((row) => isReviewableFinding(context.scanId, row))
      .map((row): [string, string] => [row.findingId, reviewTarget(reviewBasis, row).snapshotKey]),
  );

  return { ...page, analystReviewKeys };
}

export function sbomPage(source: SbomSource, rawQuery: unknown, context: ReportContext) {
  const query = matchingQuery('sbom', rawQuery);
  const { report, snapshot } = source;
  const { items, ...paging } = pageSbom(
    report.components,
    query,
    context,
    snapshot,
    report.outcome === 'checked',
  );

  return { ...report, components: items, ...paging };
}

export function secretPage(source: SecretSource, rawQuery: unknown, context: ReportContext) {
  const query = matchingQuery('secret', rawQuery);
  const { report, snapshot } = source;
  const { items, ...paging } = pageSecrets(
    report.findings,
    query,
    context,
    snapshot,
    report.coverage.outcome === 'checked',
  );

  return { ...report, findings: items, ...paging };
}
