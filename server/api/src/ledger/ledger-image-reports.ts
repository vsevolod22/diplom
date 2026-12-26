import { GITHUB_SCAN_SCOPE } from '../github/github-report.js';
import type { ImageConfigResult } from '../image-config/contract.js';
import { validateConfigReport } from '../image-config/report-contract.js';
import { canonicalChecks } from '../scans/scan-checks.js';
import type { ArchiveScanReport } from '../worker/archive-scan-worker.js';
import type { CveDbEvidence } from '../worker/cve-db-evidence.js';
import type { ImageSbom, SbomComponent } from '../worker/cyclonedx-components.js';
import type { SecretFinding } from '../worker/secret-findings.js';
import type { VulnFinding } from '../worker/vuln-findings.js';
import { MAX_ARCHIVE_REPORT_BYTES } from './ledger-archive.js';
import type { FailureCode, LedgerQueries, ScanIdentity, ScanTargetRow } from './ledger-scans.js';

export type SecretCoverage = {
  findingCount: number | null;
  check: string;
  coverage: string;
  outcome: string;
  errorCode: string | null;
  scannerVersion: string | null;
};
type CheckedVulnerabilities = {
  image: string;
  platform: 'linux/amd64';
  findingCount: number;
  coverage: 'image';
  outcome: 'checked';
  scannerVersion: string;
  checkedAt: string;
  findings: VulnFinding[];
  dbEvidence?: CveDbEvidence;
};
type FailedVulnerabilities = { coverage: 'image'; outcome: 'failed'; errorCode: FailureCode; findings: [] };
export type VulnDataset = CheckedVulnerabilities | FailedVulnerabilities;
export type VulnPage =
  | (CheckedVulnerabilities & { nextCursor: number | null })
  | (FailedVulnerabilities & { nextCursor: null });

export type SbomPage =
  | {
      image: string;
      platform: 'linux/amd64';
      os: ImageSbom['os'];
      componentCount: number;
      coverage: 'image';
      outcome: 'checked';
      scannerVersion: string;
      checkedAt: string;
      components: SbomComponent[];
      nextCursor: number | null;
    }
  | {
      coverage: 'image';
      outcome: 'failed';
      errorCode: FailureCode;
      components: [];
      nextCursor: null;
    };

type StoredPackageResult<Details> =
  | { outcome: 'failed'; errorCode: FailureCode }
  | ({
      outcome: 'checked';
      image: string;
      platform: 'linux/amd64';
      scannerVersion: string;
      checkedAt: string;
    } & Details);
type StoredSbom = StoredPackageResult<{ osName: string; osVersion: string; componentCount: number }> & {
  coverage: 'image';
};
export type StoredVulnFinding = Omit<VulnFinding, 'severitySources' | 'advisory'> & {
  severitySources: string;
  advisory: string | null;
};

export function nextResultCursor(cursor: number, count: number, total: number): number | null {
  return cursor + count < total ? cursor + count : null;
}

// Bound to one image and owner. Statements are prepared only on the selected read path,
// using the caller's connection and any transaction already in progress.
export class ImageReportReader {
  constructor(
    private readonly db: LedgerQueries,
    private readonly scanId: string,
    private readonly subject: string,
  ) {}

  private ownedRow<Row>(sql: string): Row | undefined {
    return this.db
      .prepare<[string, string, string], Row>(sql)
      .get(this.scanId, this.subject, GITHUB_SCAN_SCOPE);
  }

  requestedChecks() {
    return this.ownedRow<{ checks: string }>(
      'SELECT checks FROM scans WHERE id = ? AND subject = ? AND scope <> ?',
    );
  }

  pinnedTarget() {
    return this.ownedRow<ScanIdentity>(
      'SELECT registry,repository,digest,platform FROM scans WHERE id=? AND subject=? AND scope<>?',
    );
  }

  creationTime(): string | null {
    const row = this.ownedRow<{ createdAt: string | null }>(
      `SELECT strftime('%Y-%m-%dT%H:%M:%fZ', created_at) AS createdAt
      FROM scans WHERE id=? AND subject=? AND scope<>?`,
    );

    return row?.createdAt ?? null;
  }

  config(): ImageConfigResult | undefined {
    const row = this.ownedRow<{ report: string; digest: string; platform: string; checks: string }>(
      `SELECT r.report,s.digest,s.platform,s.checks FROM scan_check_results r JOIN scans s ON s.id=r.scan_id
      WHERE s.id=? AND s.subject=? AND s.scope<>? AND r.check_name='config'`,
    );

    return row
      ? validateConfigReport(
          JSON.parse(row.report),
          row,
          canonicalChecks(row.checks)?.includes('config') === true,
        )
      : undefined;
  }

  archiveEnvelope() {
    const row = this.ownedRow<ScanTargetRow & { report: string; state: string }>(
      `SELECT r.report, s.registry, s.repository, s.digest, s.platform, s.checks, s.scope, s.state FROM scan_archive_results r JOIN scans s ON s.id=r.scan_id
      WHERE s.id=? AND s.subject=? AND s.scope<>?`,
    );

    if (!row) {
      return undefined;
    }

    if (Buffer.byteLength(row.report) > MAX_ARCHIVE_REPORT_BYTES) {
      throw new TypeError('Invalid stored archive size');
    }

    const report: ArchiveScanReport = JSON.parse(row.report);

    return { row, report };
  }

  secretCoverage(): SecretCoverage | undefined {
    return this.ownedRow<SecretCoverage>(
      `SELECT r.finding_count AS findingCount, r.check_name AS 'check', r.coverage,
      r.outcome, r.error_code AS errorCode, r.scanner_version AS scannerVersion
      FROM scan_results r JOIN scans s ON s.id = r.scan_id
      WHERE s.id = ? AND s.subject = ? AND s.scope <> ?`,
    );
  }

  secretPage(cursor: number, limit: number) {
    const rows = this.db
      .prepare<[string, string, string, number, number], SecretFinding>(
        `SELECT f.finding_id AS findingId, f.rule_id AS ruleId, f.line, f.evidence_ref AS evidenceRef
      FROM scan_findings f JOIN scans s ON s.id = f.scan_id WHERE s.id = ? AND s.subject = ? AND s.scope <> ?
      ORDER BY f.finding_id LIMIT ? OFFSET ?`,
      )
      .all(this.scanId, this.subject, GITHUB_SCAN_SCOPE, limit + 1, cursor);

    return { findings: rows.slice(0, limit), nextCursor: rows.length > limit ? cursor + limit : null };
  }

  secretFindings(): SecretFinding[] {
    return this.db
      .prepare<[string], SecretFinding>(
        `SELECT finding_id AS findingId, rule_id AS ruleId, line, evidence_ref AS evidenceRef
        FROM scan_findings WHERE scan_id = ? ORDER BY finding_id LIMIT 1001`,
      )
      .all(this.scanId);
  }

  sbomPage(cursor: number, limit: number): SbomPage | undefined {
    const row = this.ownedRow<StoredSbom>(
      `SELECT r.image, r.platform, r.os_name AS osName, r.os_version AS osVersion,
      r.component_count AS componentCount, r.coverage, r.outcome, r.scanner_version AS scannerVersion,
      r.checked_at AS checkedAt, r.error_code AS errorCode FROM scan_sbom_results r JOIN scans s ON s.id = r.scan_id
      WHERE s.id = ? AND s.subject = ? AND s.scope <> ?`,
    );

    if (!row) {
      return undefined;
    }

    if (row.outcome === 'failed') {
      return {
        coverage: row.coverage,
        outcome: 'failed',
        errorCode: row.errorCode,
        components: [],
        nextCursor: null,
      };
    }

    const components = this.db
      .prepare<[string, number, number], SbomComponent>(
        `SELECT ecosystem,name,version FROM scan_sbom_components
      WHERE scan_id = ? AND ordinal >= ? ORDER BY ordinal LIMIT ?`,
      )
      .all(this.scanId, cursor, limit);

    return {
      image: row.image,
      platform: row.platform,
      os: { name: row.osName, version: row.osVersion },
      componentCount: row.componentCount,
      coverage: row.coverage,
      outcome: 'checked',
      scannerVersion: row.scannerVersion,
      checkedAt: row.checkedAt,
      components,
      nextCursor: nextResultCursor(cursor, components.length, row.componentCount),
    };
  }

  sbomComponents(): SbomComponent[] {
    return this.db
      .prepare<[string], SbomComponent>(
        `SELECT ecosystem,name,version FROM scan_sbom_components
        WHERE scan_id = ? ORDER BY ordinal LIMIT 1001`,
      )
      .all(this.scanId);
  }

  vulnResult() {
    return this.ownedRow<StoredPackageResult<{ findingCount: number }>>(
      `SELECT r.image,r.platform,r.finding_count AS findingCount,
      r.outcome, r.scanner_version AS scannerVersion, r.checked_at AS checkedAt, r.error_code AS errorCode
      FROM scan_vuln_results r JOIN scans s ON s.id = r.scan_id WHERE s.id = ? AND s.subject = ? AND s.scope <> ?`,
    );
  }

  vulnFindings(): StoredVulnFinding[] {
    return this.db
      .prepare<[string], StoredVulnFinding>(
        `SELECT finding_id AS findingId, cve_id AS cveId, ecosystem,
      package_name AS packageName, installed_version AS installedVersion, severity,
      severity_sources AS severitySources, provenance_ref AS provenanceRef, fixed_version AS fixedVersion, advisory
      FROM scan_vuln_findings WHERE scan_id = ? ORDER BY ordinal LIMIT 1001`,
      )
      .all(this.scanId);
  }

  hasVulnEvidence(): boolean {
    return Boolean(this.db.prepare('SELECT 1 FROM scan_cve_evidence WHERE scan_id=?').get(this.scanId));
  }

  deliveredVulnEvidence() {
    return this.db
      .prepare<[string], { evidence: string }>(
        `SELECT e.evidence FROM scan_cve_evidence e JOIN outbox o ON o.scan_id=e.scan_id
          WHERE e.scan_id=? AND e.attempt=o.attempts AND o.delivered_at IS NOT NULL`,
      )
      .get(this.scanId);
  }
}
