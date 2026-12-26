import { NotFoundException } from '@nestjs/common';
import type { ScanLedger } from '../ledger/ledger.js';
import { findingReviewBasis, type ReviewPinned } from '../ledger/finding-review.js';
import type { Identity } from '../security/identity.js';
import { hasReportView, parseReportQuery, type ReportKind } from './report-query.js';
import { assertScanId } from './scan-parameters.js';
import {
  archiveSbomPage,
  archiveSbomReport,
  archiveSecretPage,
  archiveSecretReport,
  archiveVulnPage,
  archiveVulnReport,
} from './scan-archive-report.js';
import { archiveSnapshot, datasetVulnReport, policyMetadata } from './scan-report-metadata.js';
import {
  assertPageStart,
  parseLegacyPage,
  reportException,
  requireReport,
} from './scan-report-pagination.js';
import { sbomPage, secretPage, vulnerabilityPage } from './scan-report-view.js';

export { archivePolicyMetadata, policyMetadata } from './scan-report-metadata.js';

type LegacySecretPage = NonNullable<ReturnType<ScanLedger['findings']>> & {
  coverage: NonNullable<ReturnType<ScanLedger['result']>> | null;
};
type LegacyReportPage = LegacySecretPage | ReturnType<ScanReportReader['sbom' | 'vuln']>;
// Keep both vulnerability page variants so callers can narrow on analystReviewKeys.
type ReportViewPage = ReturnType<typeof vulnerabilityPage | typeof sbomPage | typeof secretPage>;

export class ScanReportReader {
  constructor(
    private readonly getLedger: () => ScanLedger,
    private readonly findingReviewsEnabled: () => boolean = () => false,
  ) {}

  report(
    identity: Identity,
    scanId: string,
    kind: ReportKind,
    rawQuery: unknown,
    readLegacy: (
      cursor: string | undefined,
      limit: string | undefined,
    ) => ReturnType<ScanReportReader['results' | 'sbom' | 'vuln']>,
  ): LegacyReportPage | ReportViewPage {
    try {
      if (!hasReportView(rawQuery)) {
        parseReportQuery(kind, rawQuery);
        const { cursor, limit } = rawQuery as { cursor?: string; limit?: string };

        return readLegacy(cursor, limit);
      }

      assertScanId(scanId);
      const ledger = this.getLedger();
      // Keep ownership, metadata and all rows in one read snapshot. Hash/sort only
      // after releasing it; a cursor is consistency metadata, never authorization.
      const source = ledger.readReportSnapshot(() => {
        const scan = requireReport(ledger.snapshot(scanId, identity.subject));
        const reviewPinned =
          kind === 'vuln' && scan.state === 'completed' && this.findingReviewsEnabled()
            ? ledger.pinnedTarget(scanId, identity.subject)
            : undefined;
        const report = this.loadReportView(ledger, identity, scanId, kind, reviewPinned);

        return { ...report, snapshot: { scan, report: report.snapshot } };
      });

      const context = { subject: identity.subject, scanId };

      if (source.kind === 'vuln') {
        return vulnerabilityPage(source, rawQuery, context);
      }

      return source.kind === 'sbom'
        ? sbomPage(source, rawQuery, context)
        : secretPage(source, rawQuery, context);
    } catch (error) {
      throw reportException(error);
    }
  }

  private loadReportView(
    ledger: ScanLedger,
    identity: Identity,
    scanId: string,
    kind: ReportKind,
    reviewPinned?: ReviewPinned,
  ) {
    const archive = ledger.archiveResult(scanId, identity.subject);
    const snapshot = archive && archiveSnapshot(archive, kind);

    if (kind === 'vuln') {
      const result = archive?.vuln;

      if (result && archive) {
        return {
          kind,
          report: archiveVulnReport(archive, result),
          snapshot,
          reviewBasis: findingReviewBasis(scanId, reviewPinned, { archive })?.basis,
        };
      }

      const dataset = requireReport(ledger.vulnDataset(scanId, identity.subject));

      return {
        kind,
        report: datasetVulnReport(dataset),
        snapshot: dataset,
        reviewBasis: findingReviewBasis(scanId, reviewPinned, { dataset })?.basis,
      };
    }

    if (kind === 'sbom') {
      const result = archive?.sbom;

      if (result && archive) {
        return { kind, report: archiveSbomReport(archive, result), snapshot };
      }

      const report = requireReport(ledger.sbomDataset(scanId, identity.subject));

      return { kind, report, snapshot: report };
    }

    const result = archive?.secret;

    if (result && archive) {
      return { kind, report: archiveSecretReport(archive, result), snapshot };
    }

    const report = requireReport(ledger.secretDataset(scanId, identity.subject));

    return { kind, report, snapshot: report };
  }

  results(identity: Identity, scanId: string, cursor: string | undefined, limit: string | undefined) {
    const page = parseLegacyPage(scanId, cursor, limit);
    const ledger = this.getLedger();

    return ledger.readReportSnapshot<LegacySecretPage | ReturnType<typeof archiveSecretPage>>(() => {
      const archive = ledger.archiveResult(scanId, identity.subject);

      if (archive?.secret) {
        return archiveSecretPage(archive, archive.secret, page);
      }

      const result = requireReport(ledger.findings(scanId, identity.subject, page.start, page.pageSize));

      return { ...result, coverage: ledger.result(scanId, identity.subject) ?? null };
    });
  }

  sbomDependencies(identity: Identity, scanId: string) {
    if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(scanId)) {
      throw new NotFoundException();
    }

    const ledger = this.getLedger();
    const notChecked = { outcome: 'unavailable', scanId, reason: 'SBOM_NOT_CHECKED' } as const;
    const noGraph = { outcome: 'unavailable', scanId, reason: 'NO_GRAPH' } as const;

    return ledger.readReportSnapshot(() => {
      const scan = requireReport(ledger.snapshot(scanId, identity.subject));

      if (!['completed', 'partial', 'failed', 'cancelled'].includes(scan.state)) {
        return notChecked;
      }

      // Only the validated archive result can supply a graph. Legacy rows can
      // distinguish a flat checked SBOM from a scan with no checked SBOM.
      const result = ledger.archiveResult(scanId, identity.subject)?.sbom;

      if (!result) {
        return ledger.sbom(scanId, identity.subject, 0, 1)?.outcome === 'checked' ? noGraph : notChecked;
      }

      if (result.outcome !== 'checked') {
        return notChecked;
      }

      const { image, platform, os, components, dependencyGraph } = result.sbom;

      if (!dependencyGraph) {
        return noGraph;
      }

      // Edge indices refer to the original component order, not a flat report page.
      return {
        outcome: 'available' as const,
        scanId,
        image,
        platform,
        os,
        components,
        dependencyGraph: { version: dependencyGraph.version, edges: dependencyGraph.edges },
      };
    });
  }

  sbom(identity: Identity, scanId: string, cursor: string | undefined, limit: string | undefined) {
    const page = parseLegacyPage(scanId, cursor, limit);
    const ledger = this.getLedger();
    const archive = ledger.archiveResult(scanId, identity.subject);

    if (archive?.sbom) {
      return archiveSbomPage(archive, archive.sbom, page);
    }

    const report = requireReport(ledger.sbom(scanId, identity.subject, page.start, page.pageSize));

    if (report.outcome === 'checked') {
      assertPageStart(page.start, report.componentCount);
    }

    return report;
  }

  vuln(identity: Identity, scanId: string, cursor: string | undefined, limit: string | undefined) {
    const page = parseLegacyPage(scanId, cursor, limit);
    const ledger = this.getLedger();
    const archive = ledger.archiveResult(scanId, identity.subject);

    if (archive?.vuln) {
      return archiveVulnPage(archive, archive.vuln, page);
    }

    const report = requireReport(ledger.vuln(scanId, identity.subject, page.start, page.pageSize));

    if (report.outcome === 'checked') {
      assertPageStart(page.start, report.findingCount);
    }

    if (report.outcome === 'checked' && report.dbEvidence) {
      const { dbEvidence, ...result } = report;

      return { ...result, ...policyMetadata(dbEvidence) };
    }

    return report;
  }
}
