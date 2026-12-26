import type Database from 'better-sqlite3';
import type { ImageConfigResult } from '../image-config/contract.js';
import type { ArchiveCheck } from '../scans/scan-checks.js';
import type { CveDbEvidence } from '../worker/cve-db-evidence.js';
import { CURRENT_DB_POLICY, DbPolicyContractError, type CveDbPolicy } from '../worker/cve-db-policy.mjs';
import type { ImageSbom } from '../worker/cyclonedx-components.js';
import type { SecretFinding } from '../worker/secret-findings.js';
import type { VulnFinding } from '../worker/vuln-findings.js';
import type { FailureCode, LedgerQueries } from './ledger-scans.js';

export type CheckedPayload =
  | { check: 'secret'; outcome: 'checked'; findings: SecretFinding[]; scannerVersion: '0.69.3' }
  | { check: 'sbom'; outcome: 'checked'; sbom: ImageSbom; scannerVersion: '0.69.3' }
  | {
      check: 'vuln';
      outcome: 'checked';
      image: string;
      findings: VulnFinding[];
      scannerVersion: '0.69.3';
      dbEvidence?: CveDbEvidence;
    };
export type CombinedOutcome =
  | CheckedPayload
  | { check: ArchiveCheck; outcome: 'failed'; errorCode: FailureCode };

// Single-check and combined writes bind the same columns. Prepare each statement
// inside the active attempt's transaction, in publication order.
type Insert = Pick<Database.Statement, 'run'>;

function insertSecretFindings(insert: Insert, scanId: string, findings: SecretFinding[]): void {
  for (const finding of findings) {
    insert.run(scanId, finding.findingId, finding.ruleId, finding.line, finding.evidenceRef);
  }
}

function insertSbomResult(
  insert: Insert,
  scanId: string,
  result: { sbom: ImageSbom; scannerVersion: string },
): void {
  insert.run(
    scanId,
    result.sbom.image,
    result.sbom.platform,
    result.sbom.os.name,
    result.sbom.os.version,
    result.sbom.components.length,
    result.scannerVersion,
  );
}

function insertSbomComponents(insert: Insert, scanId: string, components: ImageSbom['components']): void {
  components.forEach((component, ordinal) =>
    insert.run(scanId, ordinal, component.ecosystem, component.name, component.version),
  );
}

function insertVulnFindings(insert: Insert, scanId: string, findings: VulnFinding[]): void {
  findings.forEach((finding, ordinal) =>
    insert.run(
      scanId,
      ordinal,
      finding.findingId,
      finding.cveId,
      finding.ecosystem,
      finding.packageName,
      finding.installedVersion,
      finding.severity,
      JSON.stringify(finding.severitySources),
      finding.provenanceRef,
      finding.fixedVersion,
      finding.advisory == null ? null : JSON.stringify(finding.advisory),
    ),
  );
}

// Legacy single-check writes have distinct SQL and completion predicates.
// Keep the receipt and findings together; a mismatched update rolls both back.
export function saveSingleSecret(
  db: LedgerQueries,
  scanId: string,
  { findings, scannerVersion }: Extract<CheckedPayload, { check: 'secret' }>,
) {
  db.prepare(
    `INSERT INTO scan_results (scan_id, check_name, finding_count, coverage, outcome, scanner_version)
        VALUES (?, 'secret', ?, 'image', 'checked', ?)`,
  ).run(scanId, findings.length, scannerVersion);
  const insert = db.prepare(
    'INSERT INTO scan_findings(scan_id,finding_id,rule_id,line,evidence_ref) VALUES (?,?,?,?,?)',
  );
  insertSecretFindings(insert, scanId, findings);

  return db
    .prepare(
      `UPDATE scans SET state = 'completed', terminal_at = CURRENT_TIMESTAMP
        WHERE id = ? AND state = 'running' AND checks = '["secret"]' AND scope = 'image'
                  AND registry = 'registry-1.docker.io' AND repository = 'library/alpine' AND platform = 'linux/amd64'`,
    )
    .run(scanId);
}

export function saveSingleSbom(
  db: LedgerQueries,
  scanId: string,
  item: Extract<CheckedPayload, { check: 'sbom' }>,
) {
  const result = db.prepare(
    `INSERT INTO scan_sbom_results
        (scan_id,image,platform,os_name,os_version,component_count,coverage,outcome,scanner_version,checked_at)
        VALUES (?,?,?,?,?,?,'image','checked',?,CURRENT_TIMESTAMP)`,
  );
  insertSbomResult(result, scanId, item);
  const insert = db.prepare(`INSERT INTO scan_sbom_components(scan_id,ordinal,ecosystem,name,version)
        VALUES (?,?,?,?,?)`);
  insertSbomComponents(insert, scanId, item.sbom.components);

  return db
    .prepare(
      `UPDATE scans SET state = 'completed', terminal_at = CURRENT_TIMESTAMP
        WHERE id = ? AND state = 'running' AND checks = '["sbom"]' AND scope = 'image'`,
    )
    .run(scanId);
}

export function saveSingleVuln(
  db: LedgerQueries,
  scanId: string,
  platform: string,
  { image, findings, scannerVersion }: Extract<CheckedPayload, { check: 'vuln' }>,
) {
  db.prepare(
    `INSERT INTO scan_vuln_results
        (scan_id,image,platform,finding_count,coverage,outcome,scanner_version,checked_at)
        VALUES (?,?,?,?,'image','checked',?,CURRENT_TIMESTAMP)`,
  ).run(scanId, image, platform, findings.length, scannerVersion);
  const insert = db.prepare(`INSERT INTO scan_vuln_findings
        (scan_id,ordinal,finding_id,cve_id,ecosystem,package_name,installed_version,severity,severity_sources,provenance_ref,fixed_version,advisory)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`);
  insertVulnFindings(insert, scanId, findings);

  return db
    .prepare(
      `UPDATE scans SET state = 'completed', terminal_at = CURRENT_TIMESTAMP
        WHERE id = ? AND state = 'running' AND checks = '["vuln"]' AND scope = 'image'`,
    )
    .run(scanId);
}

export function saveConfig(
  db: LedgerQueries,
  scanId: string,
  attempts: number,
  report: ImageConfigResult,
): void {
  db.prepare(
    `INSERT INTO scan_check_results(scan_id,check_name,attempt,outcome,checks_version,resource_policy_version,report)
      VALUES (?,'config',?,?,?,?,?)`,
  ).run(
    scanId,
    attempts,
    report.config.outcome,
    report.checksVersion,
    report.resourcePolicyVersion,
    JSON.stringify(report),
  );
}

function saveSecretFailure(db: LedgerQueries, scanId: string, code: string): void {
  if (!['SCAN_FAILED', 'SCAN_TIMEOUT', 'SCAN_UNAVAILABLE'].includes(code)) {
    throw new TypeError('Invalid failure code');
  }

  db.prepare(
    `INSERT INTO scan_results(scan_id,check_name,finding_count,coverage,outcome,error_code)
      VALUES (?,'secret',NULL,'image','failed',?)`,
  ).run(scanId, code);
}

// A terminal attempt failure can only be attributed to an unambiguous single
// check. Combined and unsupported requests have no per-check coverage here.
export function saveSingleFailure(
  db: LedgerQueries,
  scanId: string,
  checks: string,
  code: FailureCode,
): void {
  if (checks === '["sbom"]') {
    db.prepare(
      `INSERT INTO scan_sbom_results(scan_id,coverage,outcome,error_code)
            VALUES (?,'image','failed',?)`,
    ).run(scanId, code);
  } else if (checks === '["secret"]') {
    saveSecretFailure(db, scanId, code);
  } else if (checks === '["vuln"]') {
    db.prepare(
      `INSERT INTO scan_vuln_results(scan_id,coverage,outcome,error_code)
            VALUES (?,'image','failed',?)`,
    ).run(scanId, code);
  }
}

function saveFailedCheck(
  db: LedgerQueries,
  scanId: string,
  item: Extract<CombinedOutcome, { outcome: 'failed' }>,
) {
  if (item.check === 'secret') {
    saveSecretFailure(db, scanId, item.errorCode);
  } else if (item.check === 'sbom') {
    db.prepare(
      `INSERT INTO scan_sbom_results
            (scan_id,coverage,outcome,error_code) VALUES (?,'image','failed',?)`,
    ).run(scanId, item.errorCode);
  } else {
    db.prepare(
      `INSERT INTO scan_vuln_results
            (scan_id,coverage,outcome,error_code) VALUES (?,'image','failed',?)`,
    ).run(scanId, item.errorCode);
  }
}

function saveEvidence(db: LedgerQueries, scanId: string, attempts: number, evidence: CveDbEvidence) {
  const serialized = JSON.stringify(evidence);

  if (Buffer.byteLength(serialized) > 8192) {
    throw new DbPolicyContractError();
  }

  db.prepare('INSERT INTO scan_cve_evidence(scan_id,attempt,evidence) VALUES (?,?,?)').run(
    scanId,
    attempts,
    serialized,
  );
  db.prepare('UPDATE scan_vuln_results SET checked_at=? WHERE scan_id=?').run(
    new Date(evidence.checkedAt).toISOString(),
    scanId,
  );
}

// Both normal completion and cancellation publish validated results in the
// caller's transaction. On cancellation retain the original checkpoint time.
export function saveCombined(
  db: LedgerQueries,
  scanId: string,
  attempts: number,
  outcomes: CombinedOutcome[],
  platform: string,
  policy: CveDbPolicy,
  checkedAt?: number,
): void {
  for (const item of outcomes) {
    if (item.outcome === 'failed') {
      saveFailedCheck(db, scanId, item);
    } else if (item.check === 'secret') {
      db.prepare(
        `INSERT INTO scan_results
            (scan_id,check_name,finding_count,coverage,outcome,scanner_version)
            VALUES (?,'secret',?,'image','checked',?)`,
      ).run(scanId, item.findings.length, item.scannerVersion);
      const insert = db.prepare(`INSERT INTO scan_findings
            (scan_id,finding_id,rule_id,line,evidence_ref) VALUES (?,?,?,?,?)`);
      insertSecretFindings(insert, scanId, item.findings);
    } else if (item.check === 'sbom') {
      const result = db.prepare(
        `INSERT INTO scan_sbom_results
            (scan_id,image,platform,os_name,os_version,component_count,coverage,outcome,scanner_version,checked_at)
            VALUES (?,?,?,?,?,?,'image','checked',?,CURRENT_TIMESTAMP)`,
      );
      insertSbomResult(result, scanId, item);
      const insert = db.prepare(`INSERT INTO scan_sbom_components
            (scan_id,ordinal,ecosystem,name,version) VALUES (?,?,?,?,?)`);
      insertSbomComponents(insert, scanId, item.sbom.components);
    } else {
      db.prepare(
        `INSERT INTO scan_vuln_results
            (scan_id,image,platform,finding_count,coverage,outcome,scanner_version,checked_at)
            VALUES (?,?,?,?,'image','checked',?,CURRENT_TIMESTAMP)`,
      ).run(scanId, item.image, platform, item.findings.length, item.scannerVersion);

      if (policy === CURRENT_DB_POLICY) {
        saveEvidence(db, scanId, attempts, item.dbEvidence!);
      }

      const insert = db.prepare(`INSERT INTO scan_vuln_findings
            (scan_id,ordinal,finding_id,cve_id,ecosystem,package_name,installed_version,severity,severity_sources,provenance_ref,fixed_version,advisory)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`);
      insertVulnFindings(insert, scanId, item.findings);
    }
  }

  if (checkedAt !== undefined) {
    restoreCheckpointTimes(db, scanId, outcomes, policy, checkedAt);
  }
}

function restoreCheckpointTimes(
  db: LedgerQueries,
  scanId: string,
  outcomes: CombinedOutcome[],
  policy: CveDbPolicy,
  checkedAt: number,
) {
  for (const item of outcomes) {
    if (item.outcome !== 'checked') {
      continue;
    }

    const date = new Date(checkedAt).toISOString();

    if (item.check === 'secret') {
      db.prepare('UPDATE scan_results SET created_at=? WHERE scan_id=?').run(date, scanId);
    }

    if (item.check === 'sbom') {
      db.prepare('UPDATE scan_sbom_results SET checked_at=? WHERE scan_id=?').run(date, scanId);
    }

    // Current-policy vulnerability timestamps come from the verified evidence.
    if (item.check === 'vuln' && policy !== CURRENT_DB_POLICY) {
      db.prepare('UPDATE scan_vuln_results SET checked_at=? WHERE scan_id=?').run(date, scanId);
    }
  }
}
