import {
  ForbiddenException,
  HttpException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import Database from 'better-sqlite3';
import { LedgerStore } from '../ledger/ledger-store.js';
import { ScansService } from '../scans/scans.service.js';
import type { Identity } from '../security/identity.js';
import type { AdvisoryV1 } from '../worker/vuln-advisory.js';
import { githubSummaryReport } from './github-summary-context.js';
import { collectReportEvidence } from './report-evidence.js';
import { publicFindingCounts, type FindingSelection } from './report-findings.js';
import { buildImageReport, freeze, type ReportContext } from './report-projection.js';
import { invalidReport, validateReportBinding, validateReportStatus } from './report-validation.js';
import { startReportVersion } from './report-version.js';
import { requirePublicSummaryReport } from './summary-report-support.js';
import {
  selectedTranslation,
  translationSelection,
  TRANSLATION,
  type TranslationSnapshot,
} from './translation-contract.js';

export type { SafeFinding } from './report-findings.js';
export type { ReportContext } from './report-projection.js';

export const PUBLIC_LLM_REPORTS = Symbol('PUBLIC_LLM_REPORTS');

function requireRead(identity: Identity) {
  if (!identity.scope.includes('scan:read')) {
    throw new ForbiddenException({ errorCode: 'SCAN_ACCESS_DENIED' });
  }
}

function requirePublicRead(publicReports: boolean, identity: Identity) {
  if (!publicReports) {
    throw new NotFoundException({ errorCode: 'SCAN_NOT_FOUND' });
  }

  requireRead(identity);
}

function requireScanId(scanId: string) {
  if (!/^[a-f0-9-]{36}$/.test(scanId)) {
    throw new NotFoundException({ errorCode: 'SCAN_NOT_FOUND' });
  }
}

function requireOwner(db: Database.Database, identity: Identity, scanId: string) {
  if (!db.prepare('SELECT id FROM scans WHERE id=? AND subject=?').get(scanId, identity.subject)) {
    throw new NotFoundException({ errorCode: 'SCAN_NOT_FOUND' });
  }
}

function ledgerPath() {
  const path = process.env.SCAN_LEDGER_PATH;

  if (!path || path === ':memory:') {
    return invalidReport();
  }

  return path;
}

// SQLite readonly WAL handles omit the writer fence even for BEGIN IMMEDIATE.
// Acquire it first, then enforce query_only through synchronous admission/publication.
function withPublication<T>(timeout: number, action: (connection: Database.Database) => T): T {
  let db: Database.Database | undefined;
  try {
    db = new Database(ledgerPath(), { fileMustExist: true, timeout });
    const connection = db;

    return connection
      .transaction(() => {
        connection.pragma('query_only = ON');
        const result = action(connection);

        if (result && typeof result === 'object' && 'then' in result) {
          return invalidReport();
        }

        return result;
      })
      .immediate();
  } catch (error) {
    if (error instanceof HttpException) {
      throw error;
    }

    throw new ServiceUnavailableException({ errorCode: 'LLM_REPORT_UNAVAILABLE' });
  } finally {
    db?.close();
  }
}

@Injectable()
export class ReportReader {
  constructor(
    @Inject(ScansService) private readonly scans: ScansService,
    @Optional() @Inject(PUBLIC_LLM_REPORTS) private readonly publicReports = false,
    @Optional() @Inject(LedgerStore) private readonly store?: LedgerStore,
  ) {}

  readGitHubSummary(identity: Identity, scanId: string, findingId: string): ReportContext {
    requirePublicRead(this.publicReports, identity);
    const ledger = this.store?.ledger;

    if (!ledger) {
      throw new ServiceUnavailableException({ errorCode: 'LLM_REPORT_UNAVAILABLE' });
    }

    return githubSummaryReport(ledger.readGitHubScan(scanId, identity.subject), findingId);
  }

  read(identity: Identity, scanId: string, busyMs = 1000): ReportContext {
    requireRead(identity);
    requireScanId(scanId);

    let db: Database.Database | undefined;
    try {
      const path = ledgerPath();

      if (!Number.isInteger(busyMs) || busyMs < 0 || busyMs > 1000) {
        return invalidReport();
      }

      db = new Database(path, { readonly: true, fileMustExist: true, timeout: busyMs });
      const before = db.pragma('data_version', { simple: true });
      const report = this.collect(identity, scanId, db);

      // Projections use the existing ledger connection. Reject any intervening commit,
      // including unrelated writes, rather than accepting a mixed-page snapshot.
      if (db.pragma('data_version', { simple: true }) !== before) {
        return invalidReport();
      }

      return report;
    } catch (error) {
      if (error instanceof HttpException && [403, 404, 409].includes(error.getStatus())) {
        throw error;
      }

      throw new ServiceUnavailableException({ errorCode: 'LLM_REPORT_UNAVAILABLE' });
    } finally {
      db?.close();
    }
  }

  withSummaryReport<T>(
    identity: Identity,
    scanId: string,
    action: (report: ReportContext) => T,
    sourceFindingId?: string,
  ): T {
    requirePublicRead(this.publicReports, identity);
    requireScanId(scanId);

    return withPublication(100, (connection) => {
      requireOwner(connection, identity, scanId);
      const report =
        sourceFindingId === undefined
          ? this.collect(identity, scanId, connection)
          : this.readGitHubSummary(identity, scanId, sourceFindingId);
      requirePublicSummaryReport(report);

      return action(report);
    });
  }

  readTranslation(
    identity: Identity,
    scanId: string,
    findingId: string,
    assessmentIndex: number,
  ): TranslationSnapshot {
    return this.withTranslation(identity, scanId, findingId, assessmentIndex, (snapshot) => snapshot);
  }

  withTranslation<T>(
    identity: Identity,
    scanId: string,
    findingId: string,
    assessmentIndex: number,
    action: (snapshot: TranslationSnapshot) => T,
  ): T {
    requirePublicRead(this.publicReports, identity);
    requireScanId(scanId);
    const selection: FindingSelection = translationSelection(findingId, assessmentIndex);

    return withPublication(TRANSLATION.busyMs, (connection) => {
      const before = connection.pragma('data_version', { simple: true });
      requireOwner(connection, identity, scanId);
      const report = this.collect(identity, scanId, connection, selection);

      if (!report.profile || !selection.finding) {
        throw new NotFoundException({ errorCode: 'SCAN_NOT_FOUND' });
      }

      const selected = selectedTranslation(
        selection.finding.advisory as AdvisoryV1 | undefined,
        assessmentIndex,
        String(selection.finding.cveId),
      );

      if (connection.pragma('data_version', { simple: true }) !== before) {
        return invalidReport();
      }

      const snapshot = freeze({
        scanId: report.scanId,
        digest: report.digest,
        platform: report.platform,
        reportVersion: report.reportVersion,
        findingId,
        assessmentIndex,
        ...selected,
      });

      return action(snapshot);
    });
  }

  private collect(
    identity: Identity,
    scanId: string,
    db: Database.Database,
    selection?: FindingSelection,
  ): ReportContext {
    // Ownership precedes config disclosure. The projection omits attempt/scope/terminal fencing.
    const source = validateReportStatus(this.scans.status(identity, scanId), scanId, this.publicReports);
    const binding = validateReportBinding(
      db
        .prepare(
          `SELECT s.digest,s.platform,s.state,s.scope,s.checks,s.terminal_at AS terminalAt,
      o.attempts AS attempt,o.delivered_at AS deliveredAt FROM scans s JOIN outbox o ON o.scan_id=s.id
      WHERE s.id=? AND s.subject=?`,
        )
        .get(scanId, identity.subject),
      source,
    );

    const version = startReportVersion(binding, source);
    const evidence = collectReportEvidence(
      source,
      (check, cursor, limit) => {
        const method = check === 'secret' ? 'results' : check;

        return version.addPage(this.scans[method](identity, scanId, cursor, limit));
      },
      selection,
    );
    const reportVersion = version.hash(identity.subject, scanId);
    const counts = source.publicProfile
      ? publicFindingCounts(source.status, evidence.coverage, evidence.findings)
      : undefined;

    return buildImageReport(
      {
        scanId,
        digest: source.digest,
        platform: source.platform,
        reportVersion,
        state: source.status.state as string,
        attempt: binding.attempt,
        requestedChecks: source.requestedChecks,
      },
      evidence,
      counts,
    );
  }
}
