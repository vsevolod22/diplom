import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { ScanLedger } from '../ledger/ledger.js';
import {
  findingReviewBasis,
  isReviewableFinding,
  reviewTarget,
  type ReviewPinned,
} from '../ledger/finding-review.js';
import { persistedFailureDetail } from '../oci/image-failure.js';
import type { Identity } from '../security/identity.js';
import type { ArchiveScanReport } from '../worker/archive-scan-worker.js';
import { dbEvidenceMetadata, type CveDbEvidence } from '../worker/cve-db-evidence.js';
import { pageVuln, pageSbom, pageSecrets } from './report-page.js';
import { hasReportView, parseReportQuery, ReportViewError, type ReportKind } from './report-query.js';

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

type LegacyReportPage = ReturnType<ScanReportReader['results' | 'sbom' | 'vuln']>;

function parseLegacyPage(scanId: string, cursor: string | undefined, limit: string | undefined) {
  if (!/^[a-f0-9-]{36}$/.test(scanId)) {
    throw new NotFoundException();
  }

  if (
    (cursor !== undefined && !/^(0|[1-9]\d{0,5})$/.test(cursor)) ||
    (limit !== undefined && !/^(?:[1-9]|[1-9]\d|100)$/.test(limit))
  ) {
    throw new BadRequestException({ errorCode: 'INVALID_PAGINATION' });
  }

  return { start: Number(cursor ?? 0), pageSize: Number(limit ?? 50) };
}

function archivePageBounds(start: number, pageSize: number, total: number) {
  if (start > total) {
    throw new BadRequestException({ errorCode: 'INVALID_PAGINATION' });
  }

  const end = Math.min(start + pageSize, total);

  return { end, nextCursor: end < total ? end : null };
}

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
    readLegacy: (cursor: string | undefined, limit: string | undefined) => LegacyReportPage,
  ) {
    try {
      if (!hasReportView(rawQuery)) {
        parseReportQuery(kind, rawQuery);
        const { cursor, limit } = rawQuery as { cursor?: string; limit?: string };

        return readLegacy(cursor, limit);
      }

      if (!/^[a-f0-9-]{36}$/.test(scanId)) {
        throw new NotFoundException();
      }

      const ledger = this.getLedger();
      // Keep ownership, metadata and all rows in one read snapshot. Hash/sort only
      // after releasing it; a cursor is consistency metadata, never authorization.
      const source = ledger.readReportSnapshot(() => {
        const scan = ledger.snapshot(scanId, identity.subject);

        if (!scan) {
          throw new NotFoundException();
        }

        const reviewPinned =
          kind === 'vuln' && scan.state === 'completed' && this.findingReviewsEnabled()
            ? ledger.pinnedTarget(scanId, identity.subject)
            : undefined;
        const report = this.loadReportView(ledger, identity, scanId, kind, reviewPinned);

        return { ...report, snapshot: { scan, report: report.snapshot } };
      });
      const context = { subject: identity.subject, scanId };

      if (source.kind === 'vuln') {
        const query = parseReportQuery('vuln', rawQuery);

        if (!query || query.kind !== 'vuln') {
          throw new ReportViewError('INVALID_REPORT_QUERY');
        }

        const { items, ...paging } = pageVuln(
          source.report.findings,
          query,
          context,
          source.snapshot,
          source.report.outcome === 'checked',
        );
        const page = { ...source.report, findings: items, ...paging };
        const basis = source.reviewBasis;

        if (!basis) {
          return page;
        }

        const analystReviewKeys = Object.fromEntries(
          items
            .filter((row) => isReviewableFinding(scanId, row))
            .map((row) => [row.findingId, reviewTarget(basis, row).snapshotKey] as const),
        );

        return { ...page, analystReviewKeys };
      }

      if (source.kind === 'sbom') {
        const query = parseReportQuery('sbom', rawQuery);

        if (!query || query.kind !== 'sbom') {
          throw new ReportViewError('INVALID_REPORT_QUERY');
        }

        const { items, ...paging } = pageSbom(
          source.report.components,
          query,
          context,
          source.snapshot,
          source.report.outcome === 'checked',
        );

        return { ...source.report, components: items, ...paging };
      }

      const query = parseReportQuery('secret', rawQuery);

      if (!query || query.kind !== 'secret') {
        throw new ReportViewError('INVALID_REPORT_QUERY');
      }

      const { items, ...paging } = pageSecrets(
        source.report.findings,
        query,
        context,
        source.snapshot,
        source.report.coverage.outcome === 'checked',
      );

      return { ...source.report, findings: items, ...paging };
    } catch (error) {
      if (!(error instanceof ReportViewError)) {
        throw error;
      }

      if (error.errorCode === 'REPORT_CURSOR_STALE') {
        throw new ConflictException({ errorCode: error.errorCode });
      }

      throw new BadRequestException({ errorCode: error.errorCode });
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
    const archiveSnapshot = archive && {
      receipt: archive.receipt,
      scannerVersion: archive.scannerVersion,
      checkedAt: archive.checkedAt,
      [kind]: archive[kind],
    };

    if (kind === 'vuln') {
      const result = archive?.vuln;

      if (result && archive) {
        const report =
          result.outcome === 'checked'
            ? {
                outcome: result.outcome,
                coverage: 'image',
                image: `${archive.receipt.registry}/${archive.receipt.repository}@${archive.receipt.digest}`,
                platform: archive.receipt.platform,
                findings: result.findings,
                findingCount: result.findings.length,
                db: result.db,
                os: result.os,
                node: result.node,
                scannerVersion: archive.scannerVersion,
                checkedAt: new Date(archive.checkedAt).toISOString(),
                ...archivePolicyMetadata(archive),
              }
            : {
                outcome: result.outcome,
                reason: result.reason,
                ...persistedFailureDetail(result),
                coverage: 'image',
                findings: [],
                ...(result.outcome === 'failed'
                  ? { errorCode: result.reason === 'SCAN_TIMEOUT' ? 'SCAN_TIMEOUT' : 'SCAN_FAILED' }
                  : {}),
                ...(result.outcome === 'unsupported'
                  ? {
                      os: result.os,
                      node: result.node,
                      db: result.db,
                      ...(result.dbPolicy
                        ? {
                            ...archivePolicyMetadata(archive),
                            checkedAt: new Date(archive.checkedAt).toISOString(),
                          }
                        : {}),
                    }
                  : {}),
              };

        return {
          kind,
          report,
          snapshot: archiveSnapshot,
          reviewBasis: findingReviewBasis(scanId, reviewPinned, { archive })?.basis,
        };
      }

      const dataset = ledger.vulnDataset(scanId, identity.subject);

      if (!dataset) {
        throw new NotFoundException();
      }

      const { dbEvidence, ...report } =
        dataset.outcome === 'checked' ? dataset : { ...dataset, dbEvidence: undefined };

      return {
        kind,
        report: { ...report, ...(dbEvidence ? policyMetadata(dbEvidence) : {}) },
        snapshot: dataset,
        reviewBasis: findingReviewBasis(scanId, reviewPinned, { dataset })?.basis,
      };
    }

    if (kind === 'sbom') {
      const result = archive?.sbom;

      if (result && archive) {
        const report =
          result.outcome === 'checked'
            ? {
                outcome: result.outcome,
                coverage: 'image',
                image: result.sbom.image,
                platform: result.sbom.platform,
                os: result.sbom.os,
                components: result.sbom.components,
                componentCount: result.sbom.components.length,
                scannerVersion: archive.scannerVersion,
                checkedAt: new Date(archive.checkedAt).toISOString(),
              }
            : {
                outcome: result.outcome,
                reason: result.reason,
                ...persistedFailureDetail(result),
                ...(result.outcome === 'failed'
                  ? { errorCode: result.reason === 'SCAN_TIMEOUT' ? 'SCAN_TIMEOUT' : 'SCAN_FAILED' }
                  : {}),
                coverage: 'image',
                components: [],
              };

        return { kind, report, snapshot: archiveSnapshot };
      }

      const report = ledger.sbomDataset(scanId, identity.subject);

      if (!report) {
        throw new NotFoundException();
      }

      return { kind, report, snapshot: report };
    }

    const result = archive?.secret;

    if (result && archive) {
      const report =
        result.outcome === 'checked'
          ? {
              findings: result.findings,
              coverage: {
                check: 'secret',
                outcome: result.outcome,
                coverage: 'image',
                findingCount: result.findings.length,
                errorCode: null,
                scannerVersion: archive.scannerVersion,
                checkedAt: new Date(archive.checkedAt).toISOString(),
              },
            }
          : {
              findings: [],
              coverage: {
                check: 'secret',
                outcome: result.outcome,
                coverage: 'image',
                reason: result.reason,
                ...persistedFailureDetail(result),
                findingCount: null,
                errorCode: result.reason === 'SCAN_TIMEOUT' ? 'SCAN_TIMEOUT' : 'SCAN_FAILED',
                scannerVersion: archive.scannerVersion,
              },
            };

      return { kind, report, snapshot: archiveSnapshot };
    }

    const report = ledger.secretDataset(scanId, identity.subject);

    if (!report) {
      throw new NotFoundException();
    }

    return { kind, report, snapshot: report };
  }

  results(identity: Identity, scanId: string, cursor: string | undefined, limit: string | undefined) {
    const { start, pageSize } = parseLegacyPage(scanId, cursor, limit);
    const ledger = this.getLedger();

    return ledger.readReportSnapshot(() => {
      const archive = ledger.archiveResult(scanId, identity.subject);

      if (archive?.secret) {
        const result = archive.secret;

        if (result.outcome !== 'checked') {
          return {
            findings: [],
            nextCursor: null,
            coverage: {
              check: 'secret',
              coverage: 'image',
              outcome: result.outcome,
              reason: result.reason,
              ...persistedFailureDetail(result),
              findingCount: null,
              errorCode: result.reason === 'SCAN_TIMEOUT' ? 'SCAN_TIMEOUT' : 'SCAN_FAILED',
              scannerVersion: archive.scannerVersion,
            },
          };
        }

        const { end, nextCursor } = archivePageBounds(start, pageSize, result.findings.length);

        return {
          findings: result.findings.slice(start, end),
          nextCursor,
          coverage: {
            check: 'secret',
            outcome: 'checked',
            coverage: 'image',
            findingCount: result.findings.length,
            errorCode: null,
            scannerVersion: archive.scannerVersion,
            checkedAt: new Date(archive.checkedAt).toISOString(),
          },
        };
      }

      const result = ledger.findings(scanId, identity.subject, start, pageSize);

      if (!result) {
        throw new NotFoundException();
      }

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
      const scan = ledger.snapshot(scanId, identity.subject);

      if (!scan) {
        throw new NotFoundException();
      }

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
    const { start, pageSize } = parseLegacyPage(scanId, cursor, limit);
    const ledger = this.getLedger();
    const archive = ledger.archiveResult(scanId, identity.subject);

    if (archive?.sbom) {
      const result = archive.sbom;

      if (result.outcome !== 'checked') {
        return {
          outcome: result.outcome,
          reason: result.reason,
          ...persistedFailureDetail(result),
          ...(result.outcome === 'failed'
            ? { errorCode: result.reason === 'SCAN_TIMEOUT' ? 'SCAN_TIMEOUT' : 'SCAN_FAILED' }
            : {}),
          coverage: 'image',
          components: [],
          nextCursor: null,
        };
      }

      const { end, nextCursor } = archivePageBounds(start, pageSize, result.sbom.components.length);

      return {
        outcome: 'checked',
        coverage: 'image',
        image: result.sbom.image,
        platform: result.sbom.platform,
        os: result.sbom.os,
        components: result.sbom.components.slice(start, end),
        componentCount: result.sbom.components.length,
        nextCursor,
        scannerVersion: archive.scannerVersion,
        checkedAt: new Date(archive.checkedAt).toISOString(),
      };
    }

    const report = ledger.sbom(scanId, identity.subject, start, pageSize);

    if (!report) {
      throw new NotFoundException();
    }

    if (report.outcome === 'checked' && start > report.componentCount) {
      throw new BadRequestException({ errorCode: 'INVALID_PAGINATION' });
    }

    return report;
  }

  vuln(identity: Identity, scanId: string, cursor: string | undefined, limit: string | undefined) {
    const { start, pageSize } = parseLegacyPage(scanId, cursor, limit);
    const ledger = this.getLedger();
    const archive = ledger.archiveResult(scanId, identity.subject);

    if (archive?.vuln) {
      const result = archive.vuln;

      if (result.outcome !== 'checked') {
        return {
          outcome: result.outcome,
          reason: result.reason,
          ...persistedFailureDetail(result),
          ...(result.outcome === 'failed'
            ? { errorCode: result.reason === 'SCAN_TIMEOUT' ? 'SCAN_TIMEOUT' : 'SCAN_FAILED' }
            : {}),
          coverage: 'image',
          findings: [],
          nextCursor: null,
          ...(result.outcome === 'unsupported'
            ? {
                os: result.os,
                node: result.node,
                db: result.db,
                ...(result.dbPolicy
                  ? {
                      ...archivePolicyMetadata(archive),
                      checkedAt: new Date(archive.checkedAt).toISOString(),
                    }
                  : {}),
              }
            : {}),
        };
      }

      const { end, nextCursor } = archivePageBounds(start, pageSize, result.findings.length);

      return {
        outcome: 'checked',
        coverage: 'image',
        image: `${archive.receipt.registry}/${archive.receipt.repository}@${archive.receipt.digest}`,
        platform: archive.receipt.platform,
        findings: result.findings.slice(start, end),
        findingCount: result.findings.length,
        nextCursor,
        db: result.db,
        os: result.os,
        node: result.node,
        scannerVersion: archive.scannerVersion,
        checkedAt: new Date(archive.checkedAt).toISOString(),
        ...archivePolicyMetadata(archive),
      };
    }

    const report = ledger.vuln(scanId, identity.subject, start, pageSize);

    if (!report) {
      throw new NotFoundException();
    }

    if (report.outcome === 'checked' && start > report.findingCount) {
      throw new BadRequestException({ errorCode: 'INVALID_PAGINATION' });
    }

    if (report.outcome === 'checked' && report.dbEvidence) {
      const { dbEvidence, ...result } = report;

      return { ...result, ...policyMetadata(dbEvidence) };
    }

    return report;
  }
}
