import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { HISTORY, historyUnavailable, isId } from './history-contract.js';
import { SUMMARY_STORAGE } from './summary-record.js';

const APPLICATION = 1145655602;
export const HISTORY_SCHEMA_VERSION = 5;
export const ORDINARY_SUMMARY_SCHEMA_VERSION = 4;
const summarySchema = `CREATE TABLE llm_summary(
  scope TEXT PRIMARY KEY CHECK(length(scope)=64),
  content TEXT NOT NULL CHECK(length(CAST(content AS BLOB))<=${SUMMARY_STORAGE.entryBytes}),
  content_hash TEXT NOT NULL CHECK(length(content_hash)=64)) STRICT;`;

type HistoryVersion = 3 | typeof ORDINARY_SUMMARY_SCHEMA_VERSION | typeof HISTORY_SCHEMA_VERSION;

function supportedVersion(version: unknown): version is HistoryVersion {
  return version === 3 || version === ORDINARY_SUMMARY_SCHEMA_VERSION || version === HISTORY_SCHEMA_VERSION;
}

// Re-read both header fields at each guard, including during migrations.
export function historySchemaVersion(db: Database.Database): HistoryVersion {
  const version = db.pragma('user_version', { simple: true });

  if (db.pragma('application_id', { simple: true }) !== APPLICATION || !supportedVersion(version)) {
    return historyUnavailable();
  }

  return version;
}

function configureConnection(db: Database.Database, initialize: boolean): void {
  const application = db.pragma('application_id', { simple: true }),
    version = db.pragma('user_version', { simple: true });

  if (
    initialize
      ? application !== 0 || version !== 0
      : application !== APPLICATION || !supportedVersion(version)
  ) {
    return historyUnavailable();
  }

  if (initialize) {
    db.pragma('page_size = 4096');
    db.pragma('journal_mode = DELETE');
  }

  if (
    db.pragma('page_size', { simple: true }) !== 4096 ||
    db.pragma('journal_mode', { simple: true }) !== 'delete'
  ) {
    return historyUnavailable();
  }

  db.pragma('synchronous = FULL');
  db.pragma('journal_size_limit = 0');
  db.pragma('temp_store = MEMORY');
  db.pragma('cache_size = -1024');
  db.pragma('foreign_keys = ON');
  db.pragma(`max_page_count = ${HISTORY.dbBytes / 4096}`);
}

function createHistoryTables(db: Database.Database): void {
  db.transaction(() =>
    db.exec(`
        CREATE TABLE history_meta(id INTEGER PRIMARY KEY CHECK(id=1),incarnation TEXT NOT NULL) STRICT;
        INSERT INTO history_meta VALUES(1,'${randomUUID()}');
        CREATE TABLE history_head(scope TEXT PRIMARY KEY,epoch TEXT NOT NULL,revision INTEGER NOT NULL,
          content TEXT NOT NULL CHECK(length(CAST(content AS BLOB))<=524288),content_hash TEXT NOT NULL) STRICT;
        CREATE TABLE history_completion_space(scope TEXT PRIMARY KEY REFERENCES history_head(scope),
          padding BLOB NOT NULL CHECK(length(padding)=102400)) STRICT;
        ${summarySchema}
        PRAGMA application_id=${APPLICATION}; PRAGMA user_version=${HISTORY_SCHEMA_VERSION};
      `),
  ).immediate();
}

export function historyMetadata(db: Database.Database) {
  return db.prepare<[], { incarnation: string }>('SELECT incarnation FROM history_meta WHERE id=1').get();
}

// Opening an existing file never migrates its schema or recovers pending work.
export function openHistorySchema(db: Database.Database, initialize: boolean): string {
  configureConnection(db, initialize);

  if (initialize) {
    createHistoryTables(db);
  }

  const metadata = historyMetadata(db);

  if (!metadata || !isId(metadata.incarnation) || db.pragma('quick_check', { simple: true }) !== 'ok') {
    return historyUnavailable();
  }

  return metadata.incarnation;
}

export function addSummaryTable(db: Database.Database): void {
  db.exec(summarySchema);
  db.pragma(`user_version = ${ORDINARY_SUMMARY_SCHEMA_VERSION}`);
}

type SchemaObject = { type: string; name: string; tbl_name: string; sql: string | null };

function normalize(sql: string) {
  return sql.replace(/\s+/g, '').replace(/;$/, '').toLowerCase();
}

function validateTables(db: Database.Database): void {
  const expected = new Map([
    [
      'history_meta',
      'CREATE TABLE history_meta(id INTEGER PRIMARY KEY CHECK(id=1),incarnation TEXT NOT NULL) STRICT',
    ],
    [
      'history_head',
      'CREATE TABLE history_head(scope TEXT PRIMARY KEY,epoch TEXT NOT NULL,revision INTEGER NOT NULL,content TEXT NOT NULL CHECK(length(CAST(content AS BLOB))<=524288),content_hash TEXT NOT NULL) STRICT',
    ],
    [
      'history_completion_space',
      'CREATE TABLE history_completion_space(scope TEXT PRIMARY KEY REFERENCES history_head(scope),padding BLOB NOT NULL CHECK(length(padding)=102400)) STRICT',
    ],
    ['llm_summary', summarySchema],
  ]);
  const objects = db.prepare<[], SchemaObject>('SELECT type,name,tbl_name,sql FROM sqlite_master').all();

  if (objects.length !== 7) {
    return historyUnavailable();
  }

  for (const [name, sql] of expected) {
    const table = objects.find((row) => row.type === 'table' && row.name === name && row.tbl_name === name);

    if (!table?.sql || normalize(table.sql) !== normalize(sql)) {
      return historyUnavailable();
    }

    if (
      name !== 'history_meta' &&
      !objects.some(
        (row) =>
          row.type === 'index' &&
          row.name === `sqlite_autoindex_${name}_1` &&
          row.tbl_name === name &&
          row.sql === null,
      )
    ) {
      return historyUnavailable();
    }
  }
}

export function validateReservationSchema(db: Database.Database): void {
  const foreignKeys = db.pragma('foreign_key_check');

  if (
    historySchemaVersion(db) === 3 ||
    db.pragma('integrity_check', { simple: true }) !== 'ok' ||
    !Array.isArray(foreignKeys) ||
    foreignKeys.length !== 0
  ) {
    return historyUnavailable();
  }

  validateTables(db);

  if (db.prepare<[], { n: number }>('SELECT count(*) AS n FROM history_meta').get()!.n !== 1) {
    return historyUnavailable();
  }
}
