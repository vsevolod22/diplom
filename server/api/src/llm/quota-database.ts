import { closeSync, existsSync, lstatSync, openSync, realpathSync, statfsSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import Database from 'better-sqlite3';
import { integer, quotaUnavailable, type QuotaPolicy } from './quota-policy.js';

const APPLICATION = 1145655601;
const PAGE_SIZE = 4096;

function quotaPath(path: string): string {
  const resolved = resolve(path);

  if (basename(resolved) !== 'llm-usage.sqlite' || realpathSync(dirname(resolved)) !== dirname(resolved)) {
    throw quotaUnavailable();
  }

  return resolved;
}

export function checkQuotaFile(path: string, policy: QuotaPolicy): void {
  const stat = lstatSync(path);

  if (
    !stat.isFile() ||
    stat.isSymbolicLink() ||
    stat.nlink !== 1 ||
    (stat.mode & 0o077) !== 0 ||
    (process.getuid && stat.uid !== process.getuid()) ||
    stat.size > policy.dbBytes
  ) {
    throw quotaUnavailable();
  }

  for (const suffix of ['-journal', '-wal', '-shm']) {
    const sidecarPath = path + suffix;

    if (!existsSync(sidecarPath)) {
      continue;
    }

    const sidecar = lstatSync(sidecarPath);

    if (
      !sidecar.isFile() ||
      sidecar.isSymbolicLink() ||
      sidecar.nlink !== 1 ||
      sidecar.size > policy.dbBytes + 1048576 ||
      (sidecar.mode & 0o077) !== 0 ||
      (process.getuid && sidecar.uid !== process.getuid()) ||
      suffix !== '-journal'
    ) {
      throw quotaUnavailable();
    }
  }
  const fs = statfsSync(dirname(path), { bigint: true });

  if (fs.bavail * fs.bsize < BigInt(policy.diskHeadroomBytes)) {
    throw quotaUnavailable();
  }
}

export function checkQuotaStorage(db: Database.Database, path: string, policy: QuotaPolicy): void {
  checkQuotaFile(path, policy);
  const pages = Number(db.pragma('page_count', { simple: true }));

  if (!Number.isSafeInteger(pages) || pages * PAGE_SIZE > policy.dbBytes) {
    throw quotaUnavailable();
  }

  const count = (db.prepare('SELECT count(*) AS n FROM quota_attempt').get() as { n: number }).n;

  if (integer(count, 100000) + 1 > policy.maxRows) {
    throw quotaUnavailable();
  }
}

function checkWriterIdentity(db: Database.Database, initialize: boolean) {
  const application = db.pragma('application_id', { simple: true });
  const version = db.pragma('user_version', { simple: true });

  if (
    initialize
      ? (application !== 0 && application !== APPLICATION) || (version !== 0 && version !== 1)
      : application !== APPLICATION || version !== 1
  ) {
    throw quotaUnavailable();
  }

  if (application === 0) {
    const row = db
      .prepare("SELECT count(*) AS n FROM sqlite_master WHERE name NOT LIKE 'sqlite_%'")
      .get() as {
      n: number;
    };

    if (row.n !== 0) {
      throw quotaUnavailable();
    }
  }
}

function configureWriter(db: Database.Database, policy: QuotaPolicy) {
  db.pragma('page_size = 4096');

  if (db.pragma('page_size', { simple: true }) !== PAGE_SIZE) {
    throw quotaUnavailable();
  }

  db.pragma('journal_mode = DELETE');
  db.pragma('synchronous = FULL');
  db.pragma('temp_store = MEMORY');
  db.pragma('cache_size = -2048');
  db.pragma('journal_size_limit = 0');
  db.pragma(`max_page_count = ${integer(policy.dbBytes / PAGE_SIZE, 16384)}`);
}

function initializeSchema(db: Database.Database) {
  db.transaction(() => {
    db.exec(`CREATE TABLE IF NOT EXISTS quota_meta (id INTEGER PRIMARY KEY CHECK(id=1), clock INTEGER NOT NULL) STRICT;
          INSERT OR IGNORE INTO quota_meta VALUES(1,0);
          CREATE TABLE IF NOT EXISTS quota_attempt (
            id TEXT PRIMARY KEY, user_key TEXT NOT NULL, scan_key TEXT NOT NULL,
            report_hash TEXT NOT NULL, policy_hash TEXT NOT NULL, request_hash TEXT NOT NULL,
            quota_policy TEXT NOT NULL, window INTEGER NOT NULL, expires INTEGER NOT NULL,
            state TEXT NOT NULL CHECK(state IN ('reserved','dispatched','settled','released','fault')),
            reserve_input INTEGER NOT NULL, reserve_output INTEGER NOT NULL, reserve_cost INTEGER NOT NULL,
            input INTEGER NOT NULL CHECK(input>=0), output INTEGER NOT NULL CHECK(output>=0), cost INTEGER NOT NULL CHECK(cost>=0),
            receipt TEXT
          ) STRICT;
          CREATE INDEX IF NOT EXISTS quota_user ON quota_attempt(user_key,window,state);
          CREATE INDEX IF NOT EXISTS quota_scan ON quota_attempt(scan_key,window,state);
          CREATE INDEX IF NOT EXISTS quota_cleanup ON quota_attempt(state,window);
          PRAGMA application_id = ${APPLICATION}; PRAGMA user_version = 1;`);
  }).immediate();
}

export function openQuotaWriter(path: string, policy: QuotaPolicy, initialize: boolean) {
  path = quotaPath(path);

  if (!existsSync(path)) {
    if (!initialize) {
      throw quotaUnavailable();
    }

    closeSync(openSync(path, 'wx', 0o600));
  }

  checkQuotaFile(path, policy);
  const db = new Database(path, { timeout: policy.busyMs });
  try {
    checkWriterIdentity(db, initialize);
    configureWriter(db, policy);

    if (initialize) {
      initializeSchema(db);
    }

    if (db.pragma('quick_check', { simple: true }) !== 'ok') {
      throw quotaUnavailable();
    }

    checkQuotaStorage(db, path, policy);

    return { db, path };
  } catch {
    db.close();
    throw quotaUnavailable();
  }
}

export function openQuotaReader(path: string, policy: QuotaPolicy): Database.Database {
  path = quotaPath(path);
  checkQuotaFile(path, policy);

  return new Database(path, { readonly: true, fileMustExist: true, timeout: Math.min(policy.busyMs, 100) });
}

// A passive read must also work at the row limit. It reserves no space for an insertion.
export function checkQuotaReader(reader: Database.Database, policy: QuotaPolicy): void {
  if (
    reader.pragma('application_id', { simple: true }) !== APPLICATION ||
    reader.pragma('user_version', { simple: true }) !== 1 ||
    reader.pragma('page_size', { simple: true }) !== PAGE_SIZE ||
    reader.pragma('journal_mode', { simple: true }) !== 'delete'
  ) {
    throw quotaUnavailable();
  }

  const pages = integer(reader.pragma('page_count', { simple: true }), policy.dbBytes / PAGE_SIZE);

  if (pages === 0) {
    throw quotaUnavailable();
  }

  const count = reader
    .prepare('SELECT count(*) AS n FROM (SELECT 1 FROM quota_attempt LIMIT ?)')
    .get(integer(policy.maxRows, 100000) + 1) as { n: number };
  integer(count.n, policy.maxRows);
}

export function withQuotaTimeout<T>(db: Database.Database, busyMs: number, action: () => T): T {
  const previous = db.pragma('busy_timeout', { simple: true }) as number;
  try {
    db.pragma(`busy_timeout = ${busyMs}`);
    const result = action();

    if (result && typeof result === 'object' && 'then' in result) {
      throw quotaUnavailable();
    }

    return result;
  } finally {
    db.pragma(`busy_timeout = ${previous}`);
  }
}
