import type Database from 'better-sqlite3';
import { canonicalChecks } from '../scans/scan-checks.js';
import { LEGACY_DB_POLICY } from '../worker/cve-db-policy.mjs';
import { initFindingReviews } from './finding-review.js';

function ledgerVersion(db: Database.Database): number {
  return Number(db.pragma('user_version', { simple: true }));
}

export function configureLedgerConnection(db: Database.Database): void {
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');

  // SQLite requires the FK toggle for the v9 rebuild to precede BEGIN IMMEDIATE.
  if (ledgerVersion(db) < 9) {
    db.pragma('foreign_keys = OFF');
  }
}

function migrateScanTables(db: Database.Database, version: number): void {
  if (version === 0) {
    const existing = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('scans','outbox')")
      .all();

    if (existing.length) {
      throw new Error('Unversioned ledger with existing tables');
    }

    db.exec(`
            CREATE TABLE scans (
              id TEXT PRIMARY KEY, subject TEXT NOT NULL, idempotency_key TEXT NOT NULL,
              registry TEXT NOT NULL, repository TEXT NOT NULL, digest TEXT NOT NULL, platform TEXT NOT NULL,
              state TEXT NOT NULL CHECK (state IN ('queued','running','completed','failed','cancelled')),
              created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
              UNIQUE (subject, idempotency_key)
            );
            CREATE TABLE outbox (scan_id TEXT PRIMARY KEY REFERENCES scans(id), delivered_at TEXT);
          `);
  }

  if (version < 2) {
    db.exec(`
            ALTER TABLE scans ADD COLUMN fingerprint TEXT;
            ALTER TABLE scans ADD COLUMN checks TEXT NOT NULL DEFAULT '[]';
            ALTER TABLE scans ADD COLUMN scope TEXT NOT NULL DEFAULT 'image';
            ALTER TABLE scans ADD COLUMN terminal_at TEXT;
            ALTER TABLE outbox ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0;
            ALTER TABLE outbox ADD COLUMN lease_until INTEGER;
            ALTER TABLE outbox ADD COLUMN next_run_at INTEGER NOT NULL DEFAULT 0;
            PRAGMA user_version = 2;
          `);
  }

  if (version < 3) {
    db.exec(`CREATE TABLE scan_results (
            scan_id TEXT PRIMARY KEY REFERENCES scans(id),
            check_name TEXT NOT NULL CHECK (check_name = 'secret'),
            finding_count INTEGER NOT NULL CHECK (finding_count >= 0),
            coverage TEXT NOT NULL CHECK (coverage = 'image'),
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
          ); PRAGMA user_version = 3;`);
  }

  if (version < 4) {
    db.exec(`CREATE TABLE admission_windows (
            subject TEXT NOT NULL, minute INTEGER NOT NULL, count INTEGER NOT NULL,
            PRIMARY KEY(subject, minute)
          ); PRAGMA user_version = 4;`);
  }

  if (version < 5) {
    db.exec(`ALTER TABLE scan_results ADD COLUMN scanner_version TEXT;
            ALTER TABLE scan_results ADD COLUMN outcome TEXT NOT NULL DEFAULT 'unsupported';
            ALTER TABLE scan_results ADD COLUMN error_code TEXT;
            CREATE TABLE scan_findings (
              scan_id TEXT NOT NULL REFERENCES scans(id), finding_id TEXT NOT NULL,
              rule_id TEXT NOT NULL, line INTEGER, evidence_ref TEXT NOT NULL,
              PRIMARY KEY(scan_id, finding_id)
            );
            CREATE TABLE scan_events (
              seq INTEGER PRIMARY KEY AUTOINCREMENT, scan_id TEXT NOT NULL REFERENCES scans(id),
              state TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX scan_events_by_scan ON scan_events(scan_id,seq);
            INSERT INTO scan_events(scan_id,state) SELECT id,state FROM scans;
            PRAGMA user_version = 5;`);
  }

  if (version < 6) {
    db.exec(`CREATE TABLE scan_audit (
            id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            subject TEXT NOT NULL, target TEXT NOT NULL, scope TEXT NOT NULL,
            decision TEXT NOT NULL, reason TEXT NOT NULL, scan_id TEXT
          ); PRAGMA user_version = 6;`);
  }
}

function migratePackageTables(db: Database.Database, version: number): void {
  if (version < 7) {
    db.exec(`CREATE TABLE scan_sbom_results (
            scan_id TEXT PRIMARY KEY REFERENCES scans(id), image TEXT,
            platform TEXT CHECK (platform = 'linux/amd64'),
            os_name TEXT CHECK (os_name = 'alpine'), os_version TEXT,
            component_count INTEGER CHECK (component_count BETWEEN 1 AND 1000),
            coverage TEXT NOT NULL CHECK (coverage = 'image'),
            outcome TEXT NOT NULL CHECK (outcome IN ('checked','failed')),
            scanner_version TEXT, error_code TEXT CHECK (error_code IN ('SCAN_FAILED','SCAN_TIMEOUT','SCAN_UNAVAILABLE')),
            checked_at TEXT,
            CHECK ((outcome = 'checked' AND image IS NOT NULL AND platform IS NOT NULL
              AND os_name IS NOT NULL AND os_version IS NOT NULL AND component_count IS NOT NULL
              AND scanner_version IS NOT NULL AND checked_at IS NOT NULL AND error_code IS NULL)
              OR (outcome = 'failed' AND image IS NULL AND platform IS NULL AND os_name IS NULL
              AND os_version IS NULL AND component_count IS NULL AND scanner_version IS NULL
              AND checked_at IS NULL AND error_code IS NOT NULL))
          );
          CREATE TABLE scan_sbom_components (
            scan_id TEXT NOT NULL REFERENCES scans(id), ordinal INTEGER NOT NULL CHECK (ordinal BETWEEN 0 AND 999),
            ecosystem TEXT NOT NULL CHECK (ecosystem IN ('apk','npm')),
            name TEXT NOT NULL, version TEXT NOT NULL,
            PRIMARY KEY(scan_id,ordinal), UNIQUE(scan_id,ecosystem,name,version)
          );
          PRAGMA user_version = 7;`);
  }

  if (version < 8) {
    db.exec(`CREATE TABLE scan_vuln_results (
            scan_id TEXT PRIMARY KEY REFERENCES scans(id), image TEXT, platform TEXT CHECK (platform = 'linux/amd64'),
            finding_count INTEGER CHECK (finding_count BETWEEN 0 AND 1000),
            coverage TEXT NOT NULL CHECK (coverage = 'image'),
            outcome TEXT NOT NULL CHECK (outcome IN ('checked','failed')),
            scanner_version TEXT, error_code TEXT CHECK (error_code IN ('SCAN_FAILED','SCAN_TIMEOUT','SCAN_UNAVAILABLE')),
            checked_at TEXT,
            CHECK ((outcome = 'checked' AND image IS NOT NULL AND platform IS NOT NULL
              AND finding_count IS NOT NULL AND scanner_version IS NOT NULL AND checked_at IS NOT NULL AND error_code IS NULL)
              OR (outcome = 'failed' AND image IS NULL AND platform IS NULL AND finding_count IS NULL
              AND scanner_version IS NULL AND checked_at IS NULL AND error_code IS NOT NULL))
          );
          CREATE TABLE scan_vuln_findings (
            scan_id TEXT NOT NULL REFERENCES scans(id), ordinal INTEGER NOT NULL CHECK (ordinal BETWEEN 0 AND 999),
            finding_id TEXT NOT NULL, cve_id TEXT NOT NULL, ecosystem TEXT NOT NULL CHECK (ecosystem IN ('apk','npm')),
            package_name TEXT NOT NULL, installed_version TEXT NOT NULL,
            severity TEXT NOT NULL CHECK (severity IN ('UNKNOWN','LOW','MEDIUM','HIGH','CRITICAL')),
            severity_sources TEXT NOT NULL, provenance_ref TEXT NOT NULL, fixed_version TEXT,
            PRIMARY KEY(scan_id,ordinal), UNIQUE(scan_id,finding_id)
          );
          PRAGMA user_version = 8;`);
  }
}

function rebuildScanConstraints(db: Database.Database): void {
  // SQLite cannot alter a CHECK in place; preserve every column, key and row.
  db.exec(`CREATE TABLE scans_v9 (
            id TEXT PRIMARY KEY, subject TEXT NOT NULL, idempotency_key TEXT NOT NULL,
            registry TEXT NOT NULL, repository TEXT NOT NULL, digest TEXT NOT NULL, platform TEXT NOT NULL,
            state TEXT NOT NULL CHECK (state IN ('queued','running','completed','failed','cancelled','partial')),
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, fingerprint TEXT,
            checks TEXT NOT NULL DEFAULT '[]', scope TEXT NOT NULL DEFAULT 'image', terminal_at TEXT,
            UNIQUE(subject,idempotency_key)
          );
          INSERT INTO scans_v9(id,subject,idempotency_key,registry,repository,digest,platform,state,
            created_at,fingerprint,checks,scope,terminal_at)
            SELECT id,subject,idempotency_key,registry,repository,digest,platform,state,
              created_at,fingerprint,checks,scope,terminal_at FROM scans;
          DROP TABLE scans;
          ALTER TABLE scans_v9 RENAME TO scans;
          CREATE TABLE scan_results_v9 (
            scan_id TEXT PRIMARY KEY REFERENCES scans(id),
            check_name TEXT NOT NULL CHECK (check_name = 'secret'),
            finding_count INTEGER CHECK (finding_count >= 0),
            coverage TEXT NOT NULL CHECK (coverage = 'image'),
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            scanner_version TEXT, outcome TEXT NOT NULL DEFAULT 'unsupported', error_code TEXT,
            CHECK ((outcome = 'failed' AND finding_count IS NULL) OR
              (outcome = 'checked' AND finding_count IS NOT NULL) OR outcome NOT IN ('failed','checked'))
          );
          INSERT INTO scan_results_v9(scan_id,check_name,finding_count,coverage,created_at,scanner_version,outcome,error_code)
            SELECT scan_id,check_name,CASE WHEN outcome = 'failed' THEN NULL ELSE finding_count END,
              coverage,created_at,scanner_version,outcome,error_code FROM scan_results;
          DROP TABLE scan_results;
          ALTER TABLE scan_results_v9 RENAME TO scan_results;
          PRAGMA user_version = 9;`);
}

function migrateArchiveTables(db: Database.Database, version: number): void {
  if (version < 10) {
    db.exec(`CREATE TABLE IF NOT EXISTS scan_archive_results (
            scan_id TEXT PRIMARY KEY REFERENCES scans(id),
            attempt INTEGER NOT NULL CHECK (attempt > 0),
            report TEXT NOT NULL CHECK (length(report) <= 2000000)
          ); PRAGMA user_version = 10;`);
  }

  if (version < 11) {
    db.exec(`CREATE TABLE scan_check_results (
            scan_id TEXT NOT NULL REFERENCES scans(id), check_name TEXT NOT NULL CHECK (check_name = 'config'),
            attempt INTEGER NOT NULL CHECK (attempt > 0),
            outcome TEXT NOT NULL CHECK (outcome IN ('checked','unsupported','failed','skipped')),
            checks_version TEXT NOT NULL CHECK (checks_version = 'image-config-user-v1'),
            resource_policy_version TEXT NOT NULL CHECK (resource_policy_version = 'image-config-policy-v1'),
            report TEXT NOT NULL CHECK (length(CAST(report AS BLOB)) <= 16384),
            checked_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY(scan_id,check_name)
          ); PRAGMA user_version = 11;`);
  }

  if (version < 12) {
    db.exec(`CREATE TABLE scan_execution_profiles (
          scan_id TEXT PRIMARY KEY REFERENCES scans(id), binding TEXT NOT NULL CHECK(length(CAST(binding AS BLOB)) <= 1024)
        ); PRAGMA user_version = 12;`);
  }

  if (version < 13) {
    db.exec(`ALTER TABLE scan_vuln_findings ADD COLUMN advisory TEXT
          CHECK(advisory IS NULL OR length(CAST(advisory AS BLOB)) <= 16384);
          PRAGMA user_version = 13;`);
  }
}

function migrateCvePolicy(db: Database.Database): void {
  db.exec(`CREATE TABLE scan_cve_policy (
            scan_id TEXT PRIMARY KEY REFERENCES scans(id),
            policy TEXT NOT NULL CHECK(policy IN ('legacy-db-freshness-v1','cve-db-updated-at-14d-v2')),
            result_contract_version INTEGER NOT NULL,
            CHECK((policy='legacy-db-freshness-v1' AND result_contract_version=1) OR
              (policy='cve-db-updated-at-14d-v2' AND result_contract_version=2))
          ); CREATE TABLE scan_cve_evidence (
            scan_id TEXT PRIMARY KEY REFERENCES scans(id), attempt INTEGER NOT NULL CHECK(attempt>0),
            evidence TEXT NOT NULL CHECK(length(CAST(evidence AS BLOB))<=8192)
          );`);
  const insert = db.prepare(
    'INSERT INTO scan_cve_policy(scan_id,policy,result_contract_version) VALUES (?, ?, 1)',
  );
  const existing = db.prepare<[], { id: string; checks: string }>('SELECT id,checks FROM scans').all();
  for (const row of existing) {
    if (canonicalChecks(row.checks)?.includes('vuln')) {
      insert.run(row.id, LEGACY_DB_POLICY);
    }
  }
  db.pragma('user_version = 14');
}

function migrateCheckpoints(db: Database.Database): void {
  db.exec(`
          ALTER TABLE outbox ADD COLUMN lease_token TEXT;
          CREATE TABLE scan_checkpoints (
            scan_id TEXT NOT NULL REFERENCES scans(id), attempt INTEGER NOT NULL CHECK(attempt > 0),
            lease_token TEXT NOT NULL, check_name TEXT NOT NULL CHECK(check_name IN ('secret','sbom','vuln','config')),
            kind TEXT NOT NULL CHECK(kind IN ('combined','archive','config')),
            identity TEXT NOT NULL CHECK(length(CAST(identity AS BLOB)) <= 4096),
            body TEXT NOT NULL CHECK(length(CAST(body AS BLOB)) <= 2000000),
            evidence_hash TEXT NOT NULL, committed_at INTEGER NOT NULL,
            PRIMARY KEY(scan_id,attempt,lease_token,check_name)
          ); PRAGMA user_version = 15;
        `);
}

// This is the sole migrator. v2 is an existing baseline; do not run drizzle-kit push.
export function initializeLedgerSchema(
  db: Database.Database,
  options: { initializeFindingReviews?: boolean },
): boolean {
  // Another process may have initialized this file while this connection waited for the lock.
  const version = ledgerVersion(db);

  if (
    version < 0 ||
    version > 16 ||
    (version === 16 &&
      !db
        .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'scan_finding_review_events'")
        .get())
  ) {
    throw new Error('Unsupported ledger version');
  }

  migrateScanTables(db, version);
  migratePackageTables(db, version);

  if (version < 9) {
    rebuildScanConstraints(db);
  }

  migrateArchiveTables(db, version);

  if (version < 14) {
    migrateCvePolicy(db);
  }

  if (version < 15) {
    migrateCheckpoints(db);
  }

  // Deploy/recovery is pinned to v15. Only a fresh, explicitly opted-in ledger starts at v16.
  // Requested image tags are lazy additive metadata created only by an explicit tag write.
  const createReviewSchema = version === 0 && options.initializeFindingReviews === true;

  if (createReviewSchema) {
    initFindingReviews(db);
  }

  if ((db.pragma('foreign_key_check') as unknown[]).length) {
    throw new Error('Ledger migration foreign key mismatch');
  }

  return createReviewSchema || version === 16;
}
