import { randomUUID } from 'node:crypto';
import {
  closeSync,
  constants,
  existsSync,
  fsyncSync,
  lstatSync,
  openSync,
  realpathSync,
  statfsSync,
} from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import Database from 'better-sqlite3';
import { HttpException } from '@nestjs/common';
import {
  HISTORY,
  SOURCE_HISTORY_NAMESPACE,
  bytes,
  emptyHistoryHead,
  hashValue,
  historyCapacity,
  historyConflict,
  historyUnavailable,
  isId,
  historyProjection,
  validateHead,
  type Decision,
  type HistoryHead,
  type Pending,
  type Turn,
  type ChatReply,
} from './history-contract.js';
import { validChatReceipt, type ChatReceipt } from './provider-browser-contract.js';
import type { SummaryValidationPolicy } from './provider-runtime-contract.js';
import type { ReportContext } from './report-context.js';
import {
  SUMMARY_STORAGE,
  decodeSummaryRecord,
  storedSourceFindingId,
  summaryRecordHash,
  summaryRecordMatches,
  summaryStorageScope,
  validateStoredSummary,
  type SummaryRow,
} from './summary-record.js';
import type { SummaryResponse } from './summary-result-cache.js';
import {
  HISTORY_OWNER_CAPACITY,
  LOCAL_HISTORY_HEADS,
  assertOwnerCapacity,
  historyOccupancy,
} from './history-capacity.js';
import {
  SUMMARY_RESERVATION_MAX_MS,
  decodeSummarySlot,
  padSummary,
  summaryReservationContent,
} from './summary-reservation.js';
import { GITHUB_FULL_SUMMARY_SELECTOR, isGitHubSummarySelector } from './github-summary-context.js';

const APPLICATION = 1145655602;
export const HISTORY_SCHEMA_VERSION = 5;
const ORDINARY_SUMMARY_SCHEMA_VERSION = 4;
export type SummaryReservationMigrationConfig = Readonly<{ path: string }>;
const summarySchema = `CREATE TABLE llm_summary(
  scope TEXT PRIMARY KEY CHECK(length(scope)=64),
  content TEXT NOT NULL CHECK(length(CAST(content AS BLOB))<=${SUMMARY_STORAGE.entryBytes}),
  content_hash TEXT NOT NULL CHECK(length(content_hash)=64)) STRICT;`;
type Row = { epoch: string; revision: number; content: string; content_hash: string };
// One bounded head per transaction; DELETE journal's entire source DB is <=8MiB,
// so even a full rollback journal plus record headers fits the 16MiB sidecar ceiling.
export class HistoryStore {
  private readonly db!: Database.Database;
  private readonly path: string;
  private readonly inode!: { ino: number; dev: number };
  readonly incarnation!: string;
  constructor(
    path: string,
    initialize = false,
    private readonly headLimit: typeof HISTORY.heads | typeof LOCAL_HISTORY_HEADS = HISTORY.heads,
  ) {
    this.path = resolve(path);

    if (headLimit !== HISTORY.heads && headLimit !== LOCAL_HISTORY_HEADS) {
      return historyUnavailable();
    }

    if (
      basename(this.path) !== 'llm-history.sqlite' ||
      realpathSync(dirname(this.path)) !== dirname(this.path)
    ) {
      return historyUnavailable();
    }

    if (initialize) {
      if (existsSync(this.path)) {
        return historyUnavailable();
      }

      closeSync(openSync(this.path, 'wx', 0o600));
    }

    if (!existsSync(this.path)) {
      return historyUnavailable();
    }

    this.inode = lstatSync(this.path);
    this.fileSafety();
    this.db = new Database(this.path, { timeout: HISTORY.busyMs, fileMustExist: true });
    try {
      const application = this.db.pragma('application_id', { simple: true }),
        version = this.db.pragma('user_version', { simple: true });

      if (
        initialize
          ? application !== 0 || version !== 0
          : application !== APPLICATION ||
            (version !== 3 &&
              version !== ORDINARY_SUMMARY_SCHEMA_VERSION &&
              version !== HISTORY_SCHEMA_VERSION)
      ) {
        return historyUnavailable();
      }

      if (initialize) {
        this.db.pragma('page_size = 4096');
        this.db.pragma('journal_mode = DELETE');
      }

      if (
        this.db.pragma('page_size', { simple: true }) !== 4096 ||
        this.db.pragma('journal_mode', { simple: true }) !== 'delete'
      ) {
        return historyUnavailable();
      }

      this.db.pragma('synchronous = FULL');
      this.db.pragma('journal_size_limit = 0');
      this.db.pragma('temp_store = MEMORY');
      this.db.pragma('cache_size = -1024');
      this.db.pragma('foreign_keys = ON');
      this.db.pragma(`max_page_count = ${HISTORY.dbBytes / 4096}`);

      if (initialize) {
        this.db
          .transaction(() =>
            this.db.exec(`
        CREATE TABLE history_meta(id INTEGER PRIMARY KEY CHECK(id=1),incarnation TEXT NOT NULL) STRICT;
        INSERT INTO history_meta VALUES(1,'${randomUUID()}');
        CREATE TABLE history_head(scope TEXT PRIMARY KEY,epoch TEXT NOT NULL,revision INTEGER NOT NULL,
          content TEXT NOT NULL CHECK(length(CAST(content AS BLOB))<=524288),content_hash TEXT NOT NULL) STRICT;
        CREATE TABLE history_completion_space(scope TEXT PRIMARY KEY REFERENCES history_head(scope),
          padding BLOB NOT NULL CHECK(length(padding)=102400)) STRICT;
        ${summarySchema}
        PRAGMA application_id=${APPLICATION}; PRAGMA user_version=${HISTORY_SCHEMA_VERSION};
      `),
          )
          .immediate();
      }

      const metadata = this.db.prepare('SELECT incarnation FROM history_meta WHERE id=1').get() as
        | { incarnation: string }
        | undefined;

      if (
        !metadata ||
        !isId(metadata.incarnation) ||
        this.db.pragma('quick_check', { simple: true }) !== 'ok'
      ) {
        return historyUnavailable();
      }

      this.incarnation = metadata.incarnation;
      this.safety();
      for (const row of this.db.prepare('SELECT scope FROM history_head').all() as { scope: string }[]) {
        this.read(row.scope);
      }
      const spaces = (
        this.db.prepare('SELECT count(*) AS n FROM history_completion_space').get() as { n: number }
      ).n;
      const pending = (
        this.db
          .prepare(
            "SELECT count(*) AS n FROM history_head WHERE json_extract(content,'$.pending') IS NOT NULL",
          )
          .get() as { n: number }
      ).n;

      if (spaces !== pending) {
        return historyUnavailable();
      }

      if (this.schemaVersion() !== 3) {
        this.validateSummaryRows();
      }
    } catch (error) {
      this.db.close();

      if (error instanceof HttpException) {
        throw error;
      }

      return historyUnavailable();
    }
  }
  close() {
    this.db.close();
  }
  private fileSafety() {
    const stat = lstatSync(this.path);

    if (
      !stat.isFile() ||
      stat.isSymbolicLink() ||
      stat.nlink !== 1 ||
      stat.mode & 0o077 ||
      (process.getuid && stat.uid !== process.getuid()) ||
      stat.ino !== this.inode.ino ||
      stat.dev !== this.inode.dev ||
      stat.size > HISTORY.dbBytes
    ) {
      return historyUnavailable();
    }

    let sidecars = 0;
    for (const suffix of ['-journal', '-wal', '-shm']) {
      const path = this.path + suffix;

      if (!existsSync(path)) {
        continue;
      }

      const sidecar = lstatSync(path);
      sidecars += sidecar.size;

      if (
        suffix !== '-journal' ||
        !sidecar.isFile() ||
        sidecar.isSymbolicLink() ||
        sidecar.nlink !== 1 ||
        sidecar.mode & 0o077 ||
        (process.getuid && sidecar.uid !== process.getuid())
      ) {
        return historyUnavailable();
      }
    }

    if (sidecars > HISTORY.sidecarBytes) {
      return historyUnavailable();
    }

    const fs = statfsSync(dirname(this.path), { bigint: true });

    if (fs.bavail * fs.bsize < BigInt(HISTORY.diskHeadroom)) {
      return historyUnavailable();
    }
  }
  private schemaVersion(): number {
    const version = this.db.pragma('user_version', { simple: true });

    if (
      this.db.pragma('application_id', { simple: true }) !== APPLICATION ||
      (version !== 3 && version !== ORDINARY_SUMMARY_SCHEMA_VERSION && version !== HISTORY_SCHEMA_VERSION)
    ) {
      return historyUnavailable();
    }

    return version as number;
  }
  private summarySafety() {
    if (this.schemaVersion() === 3) {
      return historyUnavailable();
    }

    const totals = this.db
      .prepare(
        'SELECT count(*) AS entries,coalesce(sum(length(CAST(content AS BLOB))),0) AS bytes FROM llm_summary',
      )
      .get() as { entries: number; bytes: number };

    if (
      !Number.isSafeInteger(totals.entries) ||
      !Number.isSafeInteger(totals.bytes) ||
      totals.entries > SUMMARY_STORAGE.entries ||
      totals.bytes > SUMMARY_STORAGE.bytes
    ) {
      return historyCapacity();
    }

    return totals;
  }
  private safety() {
    this.fileSafety();

    if (this.schemaVersion() !== 3) {
      this.summarySafety();
    }

    const pages = this.db.pragma('page_count', { simple: true }) as number;
    const heads = (this.db.prepare('SELECT count(*) AS n FROM history_head').get() as { n: number }).n;

    // Offline deploy checks reopen snapshots without the live environment.
    // Both profiles can validate all retained rows; only admission varies.
    if (!Number.isSafeInteger(pages) || pages * 4096 > HISTORY.dbBytes || heads > LOCAL_HISTORY_HEADS) {
      return historyCapacity();
    }

    if (
      this.incarnation &&
      (
        this.db.prepare('SELECT incarnation FROM history_meta WHERE id=1').get() as
          | { incarnation: string }
          | undefined
      )?.incarnation !== this.incarnation
    ) {
      return historyUnavailable();
    }
  }
  private transaction<T>(action: () => T, mode: 'commit' | 'rollback' = 'commit'): T {
    const rolledBack = Symbol('rollback-only');
    let result!: T;
    try {
      return this.db
        .transaction(() => {
          this.safety();
          result = action();
          this.safety();

          if (mode === 'rollback') {
            throw rolledBack;
          }

          return result;
        })
        .immediate();
    } catch (error) {
      // The driver must finish rollback before this sentinel can mean success.
      if (error === rolledBack) {
        return result;
      }

      if (error instanceof HttpException) {
        throw error;
      }

      if (error instanceof Error && 'code' in error && error.code === 'SQLITE_FULL') {
        return historyCapacity();
      }

      return historyUnavailable();
    }
  }
  // Explicit operator-only v3 -> v4 upgrade. No history row, pending reservation,
  // epoch/revision or incarnation is rewritten. DDL and version commit together.
  migrateSummarySchema(): void {
    this.transaction(() => {
      const version = this.schemaVersion();

      if (version === ORDINARY_SUMMARY_SCHEMA_VERSION) {
        this.validateSummaryRows();

        return;
      }

      if (version !== 3) {
        return historyUnavailable();
      }

      this.db.exec(summarySchema);
      this.db.pragma(`user_version = ${ORDINARY_SUMMARY_SCHEMA_VERSION}`);
      this.summarySafety();
    });
  }
  // Explicit quiesced operator action. Never invoked by constructors or runtime.
  static migrateSummaryReservations(config: SummaryReservationMigrationConfig): void {
    if (!config || typeof config.path !== 'string' || Object.keys(config).length !== 1) {
      return historyUnavailable();
    }

    const store = new HistoryStore(config.path);
    try {
      store.transaction(() => {
        store.validateReservationMigration();

        if (store.schemaVersion() === ORDINARY_SUMMARY_SCHEMA_VERSION) {
          store.db.pragma(`user_version = ${HISTORY_SCHEMA_VERSION}`);
        }

        store.validateReservationMigration();
      });
      store.transaction(() => store.validateReservationMigration());
      for (const path of [store.path, dirname(store.path)]) {
        store.fileSafety();
        const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
        try {
          fsyncSync(fd);
        } finally {
          closeSync(fd);
        }
      }
    } finally {
      store.close();
    }
  }
  private validateReservationMigration(): void {
    const foreignKeys = this.db.pragma('foreign_key_check');

    if (
      this.schemaVersion() === 3 ||
      this.db.pragma('integrity_check', { simple: true }) !== 'ok' ||
      !Array.isArray(foreignKeys) ||
      foreignKeys.length !== 0
    ) {
      return historyUnavailable();
    }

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
    const normalize = (sql: string) => sql.replace(/\s+/g, '').replace(/;$/, '').toLowerCase();
    const objects = this.db.prepare('SELECT type,name,tbl_name,sql FROM sqlite_master').all() as {
      type: string;
      name: string;
      tbl_name: string;
      sql: string | null;
    }[];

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

    if ((this.db.prepare('SELECT count(*) AS n FROM history_meta').get() as { n: number }).n !== 1) {
      return historyUnavailable();
    }

    this.validateHistoryRows();
    this.validateSummaryRows();
  }
  private decodeSummary(row: SummaryRow): ReturnType<typeof decodeSummarySlot> {
    if (this.schemaVersion() === HISTORY_SCHEMA_VERSION) {
      return decodeSummarySlot(row);
    }

    const record = decodeSummaryRecord(row);

    return { scanId: record.value.scanId, sourceFindingId: storedSourceFindingId(record.value), record };
  }
  private validateSummaryRows(): void {
    this.summarySafety();
    for (const row of this.db
      .prepare('SELECT scope,content,content_hash FROM llm_summary')
      .all() as SummaryRow[]) {
      this.decodeSummary(row);
    }
  }
  private validateHistoryRows(): void {
    let pending = 0;
    for (const row of this.db.prepare('SELECT scope FROM history_head').all() as { scope: string }[]) {
      if (!/^[a-f0-9]{64}$/.test(row.scope)) {
        return historyUnavailable();
      }

      if (this.read(row.scope).pending) {
        pending++;
      }
    }

    if (
      (this.db.prepare('SELECT count(*) AS n FROM history_completion_space').get() as { n: number }).n !==
      pending
    ) {
      return historyUnavailable();
    }
  }
  requireSummarySchema(): void {
    this.transaction(() => this.validateSummaryRows());
  }
  private reservationSafety(): void {
    if (this.schemaVersion() !== HISTORY_SCHEMA_VERSION) {
      return historyUnavailable();
    }

    this.summarySafety();
  }
  requireSummaryReservationSchema(): void {
    this.transaction(() => {
      this.reservationSafety();
      this.validateSummaryRows();
    });
  }
  private summaryCapacity(owner: string, scope: string, size: number) {
    const totals = this.summarySafety();
    const old = this.db
      .prepare('SELECT scope,content,content_hash FROM llm_summary WHERE scope=?')
      .get(scope) as SummaryRow | undefined;

    if (old) {
      this.decodeSummary(old);
    }

    if (
      size > SUMMARY_STORAGE.entryBytes ||
      (!old && totals.entries >= SUMMARY_STORAGE.entries) ||
      totals.bytes - (old ? Buffer.byteLength(old.content) : 0) + size > SUMMARY_STORAGE.bytes
    ) {
      return historyCapacity();
    }

    const rows = (
      this.db.prepare('SELECT scope,content,content_hash FROM llm_summary').all() as SummaryRow[]
    ).map((row) => {
      const { scanId, sourceFindingId } = this.decodeSummary(row);

      return { scope: row.scope, scanId, sourceFindingId, bytes: Buffer.byteLength(row.content) };
    });
    assertOwnerCapacity(owner, scope, size, rows, {
      entries: HISTORY_OWNER_CAPACITY.summaries,
      bytes: HISTORY_OWNER_CAPACITY.summaryBytes,
    });
  }
  private upsertSummary(scope: string, content: string): void {
    this.db
      .prepare(
        `INSERT INTO llm_summary(scope,content,content_hash) VALUES(?,?,?)
      ON CONFLICT(scope) DO UPDATE SET content=excluded.content,content_hash=excluded.content_hash`,
      )
      .run(scope, content, summaryRecordHash(scope, content));
  }
  private summaryRow(scope: string): SummaryRow | undefined {
    return this.db.prepare('SELECT scope,content,content_hash FROM llm_summary WHERE scope=?').get(scope) as
      | SummaryRow
      | undefined;
  }
  private restoreSummary(scope: string, previous: string | null): void {
    if (previous === null) {
      this.db.prepare('DELETE FROM llm_summary WHERE scope=?').run(scope);
    } else {
      this.upsertSummary(scope, previous);
    }
  }
  // This is a capacity hold, not a quota/receipt. Only explicit same-scope
  // acquisition may reclaim an expired hold; GET/startup never perform recovery.
  reserveSummary(owner: string, scanId: string, deadline: number, sourceFindingId?: string): string {
    return this.transaction(() => {
      this.reservationSafety();
      const now = Date.now();

      if (!Number.isSafeInteger(deadline) || deadline <= now || deadline > now + SUMMARY_RESERVATION_MAX_MS) {
        return historyConflict();
      }

      const scope = this.summaryKey(owner, scanId, sourceFindingId);
      let old = this.summaryRow(scope);
      const reservation = old && this.decodeSummary(old).reservation;

      if (reservation) {
        if (reservation.deadline > now) {
          return historyConflict();
        }

        this.restoreSummary(scope, reservation.previous);
        old = this.summaryRow(scope);
      }

      this.summaryCapacity(owner, scope, SUMMARY_STORAGE.entryBytes);
      const id = randomUUID();
      this.upsertSummary(
        scope,
        summaryReservationContent(id, scanId, deadline, old?.content ?? null, sourceFindingId),
      );
      this.requireSummaryReservation(scope, scanId, id, sourceFindingId);

      return id;
    });
  }
  private requireSummaryReservation(
    scope: string,
    scanId: string,
    id: string,
    sourceFindingId?: string,
  ): void {
    this.reservationSafety();
    const row = this.summaryRow(scope),
      reservation = row && this.decodeSummary(row).reservation;

    if (
      !isId(id) ||
      !reservation ||
      reservation.scanId !== scanId ||
      reservation.sourceFindingId !== sourceFindingId ||
      reservation.id !== id ||
      reservation.deadline <= Date.now()
    ) {
      return historyConflict();
    }
  }
  guardSummaryReservation(
    owner: string,
    scanId: string,
    id: string,
    action: () => void,
    sourceFindingId?: string,
  ): void {
    this.transaction(() => {
      this.requireSummaryReservation(
        this.summaryKey(owner, scanId, sourceFindingId),
        scanId,
        id,
        sourceFindingId,
      );
      const result: unknown = action();

      if (result !== undefined) {
        return historyUnavailable();
      }
    });
  }
  releaseSummary(owner: string, scanId: string, id: string, sourceFindingId?: string): void {
    this.transaction(() => {
      this.reservationSafety();
      const scope = this.summaryKey(owner, scanId, sourceFindingId),
        row = this.summaryRow(scope);
      const reservation = row && this.decodeSummary(row).reservation;

      // Late cleanup cannot erase a committed result or somebody else's token.
      if (
        reservation?.id === id &&
        reservation.scanId === scanId &&
        reservation.sourceFindingId === sourceFindingId
      ) {
        this.restoreSummary(scope, reservation.previous);
      }
    });
  }
  // Exercise the real main-DB allocation, including row/index/overflow pages,
  // while chat completion padding remains allocated. The opaque probe MUST roll
  // back, restoring any existing summary. This is not a reservation: concurrent
  // history writes can still fill the DB before the final commit.
  assertSummaryWritable(owner: string, scanId: string): void {
    this.transaction(() => {
      this.reservationSafety();
      const scope = this.key(owner, scanId),
        old = this.summaryRow(scope);

      if (old && this.decodeSummary(old).reservation) {
        return historyConflict();
      }

      this.summaryCapacity(owner, scope, SUMMARY_STORAGE.entryBytes);
      this.upsertSummary(scope, ' '.repeat(SUMMARY_STORAGE.entryBytes));
    }, 'rollback');
  }
  readSummary(
    owner: string,
    report: ReportContext,
    policy: SummaryValidationPolicy,
  ): SummaryResponse | undefined {
    return this.transaction(() => {
      this.summarySafety();
      const scope = this.summaryKey(
        owner,
        report.scanId,
        report.sourceSelection === 'all'
          ? GITHUB_FULL_SUMMARY_SELECTOR
          : report.scope === undefined
            ? undefined
            : report.findings[0]?.findingId,
      );
      const row = this.db
        .prepare('SELECT scope,content,content_hash FROM llm_summary WHERE scope=?')
        .get(scope) as SummaryRow | undefined;

      if (!row) {
        return undefined;
      }

      const record = this.decodeSummary(row).record;

      if (!record || !summaryRecordMatches(record, report, policy)) {
        return undefined;
      }

      return validateStoredSummary(record.value, report, policy);
    });
  }
  writeSummary(
    owner: string,
    report: ReportContext,
    policy: SummaryValidationPolicy,
    value: unknown,
    reservationId?: string,
  ): SummaryResponse {
    const validated = validateStoredSummary(value, report, policy);
    const sourceFindingId = storedSourceFindingId(validated);
    const scope = this.summaryKey(owner, report.scanId, sourceFindingId);
    const content = JSON.stringify({
      version: SUMMARY_STORAGE.version,
      policyVersion: policy.version,
      value: validated,
    });
    const stored = reservationId === undefined ? content : padSummary(content);
    this.transaction(() => {
      this.reservationSafety();

      if (reservationId !== undefined) {
        this.requireSummaryReservation(scope, report.scanId, reservationId, sourceFindingId);
        const row = this.summaryRow(scope)!;
        const deadline = this.decodeSummary(row).reservation!.deadline;
        // Consume only the already admitted equal-size row. No second capacity
        // admission or insert may compete with the reserved completion space.
        this.db
          .prepare('UPDATE llm_summary SET content=?,content_hash=? WHERE scope=?')
          .run(stored, summaryRecordHash(scope, stored), scope);

        if (deadline <= Date.now()) {
          return historyConflict();
        }
      } else {
        const old = this.summaryRow(scope);

        if (old && this.decodeSummary(old).reservation) {
          return historyConflict();
        }

        this.summaryCapacity(owner, scope, Buffer.byteLength(stored));
        this.upsertSummary(scope, stored);
      }
    });

    if (reservationId !== undefined) {
      // FULL commit has completed before optional compaction. A page-split or
      // shrink failure leaves a readable padded ordinary result, not a lost hold.
      try {
        this.transaction(() => {
          this.reservationSafety();

          if (this.summaryRow(scope)?.content === stored) {
            this.upsertSummary(scope, content);
          }
        });
      } catch {
        /* Keep the durable equal-size result, including across reopen. */
      }
    }

    return validated;
  }
  private key(owner: string, scanId: string, namespace?: string) {
    if (
      !/^[a-f0-9]{32}$/.test(owner) ||
      !isId(scanId) ||
      (namespace !== undefined && namespace !== SOURCE_HISTORY_NAMESPACE)
    ) {
      return historyUnavailable();
    }

    return hashValue(namespace === undefined ? [owner, scanId] : [owner, scanId, namespace]);
  }
  private summaryKey(owner: string, scanId: string, sourceFindingId?: string) {
    if (sourceFindingId === undefined) {
      return this.key(owner, scanId);
    }

    if (!/^[a-f0-9]{32}$/.test(owner) || !isId(scanId) || !isGitHubSummarySelector(sourceFindingId)) {
      return historyUnavailable();
    }

    return summaryStorageScope(owner, scanId, sourceFindingId);
  }
  private decode(row: Row): HistoryHead {
    if (typeof row.content !== 'string' || Buffer.byteLength(row.content) > HISTORY.scopeBytes) {
      return historyUnavailable();
    }

    const head: unknown = JSON.parse(row.content);
    validateHead(head);

    if (head.epoch !== row.epoch || head.revision !== row.revision || hashValue(head) !== row.content_hash) {
      return historyUnavailable();
    }

    return head;
  }
  private read(scope: string): HistoryHead {
    const row = this.db
      .prepare('SELECT epoch,revision,content,content_hash FROM history_head WHERE scope=?')
      .get(scope) as Row | undefined;

    if (row) {
      const head = this.decode(row);
      const space = this.db
        .prepare('SELECT length(padding) AS n FROM history_completion_space WHERE scope=?')
        .get(scope) as { n: number } | undefined;

      if (head.pending ? space?.n !== HISTORY.completionReserve : !!space) {
        return historyUnavailable();
      }

      return head;
    }

    return emptyHistoryHead(this.incarnation, scope);
  }
  // Reads and publication/dedup guards never materialize a missing scope. Existing
  // persisted empty heads keep their original epoch/revision, including after reopen.
  readSnapshot(owner: string, scanId: string, namespace?: string): HistoryHead {
    return this.transaction(() => this.read(this.key(owner, scanId, namespace)));
  }
  snapshot(owner: string, scanId: string, namespace?: string): HistoryHead {
    return this.readSnapshot(owner, scanId, namespace);
  }
  guardHead<T>(
    owner: string,
    scanId: string,
    epoch: string,
    revision: number,
    action: () => T,
    namespace?: string,
  ): T {
    return this.transaction(() => {
      this.expected(this.read(this.key(owner, scanId, namespace)), epoch, revision);
      const result = action();

      if (result && typeof result === 'object' && 'then' in result) {
        return historyUnavailable();
      }

      return result;
    });
  }
  private admitHistory(owner: string, scope: string, head: HistoryHead) {
    validateHead(head);
    const rows = (
      this.db.prepare('SELECT scope,epoch,revision,content,content_hash FROM history_head').all() as (Row & {
        scope: string;
      })[]
    ).map((row) => historyOccupancy(row.scope, this.decode(row), Buffer.byteLength(row.content)));

    if (rows.length >= this.headLimit && !rows.some((row) => row.scope === scope)) {
      return historyCapacity();
    }

    assertOwnerCapacity(owner, scope, historyOccupancy(scope, head).bytes, rows, {
      entries: HISTORY_OWNER_CAPACITY.heads,
      bytes: HISTORY_OWNER_CAPACITY.historyBytes,
    });
  }
  private update(scope: string, head: HistoryHead, oldRevision: number) {
    validateHead(head);
    const content = JSON.stringify(head),
      hash = hashValue(head);

    if (
      this.db
        .prepare(
          'UPDATE history_head SET revision=?,content=?,content_hash=? WHERE scope=? AND epoch=? AND revision=?',
        )
        .run(head.revision, content, hash, scope, head.epoch, oldRevision).changes === 1
    ) {
      return;
    }

    // First write consumes the virtual revision-0 token under the same IMMEDIATE
    // transaction as admission and completion padding. No durable empty placeholder.
    if (
      oldRevision !== 0 ||
      head.revision !== 1 ||
      head.epoch !== emptyHistoryHead(this.incarnation, scope).epoch ||
      this.db.prepare('SELECT 1 FROM history_head WHERE scope=?').get(scope)
    ) {
      return historyConflict();
    }

    this.db
      .prepare('INSERT INTO history_head VALUES(?,?,?,?,?)')
      .run(scope, head.epoch, head.revision, content, hash);
  }
  private advance(head: HistoryHead) {
    if (!Number.isSafeInteger(head.revision) || head.revision >= Number.MAX_SAFE_INTEGER) {
      return historyCapacity();
    }

    head.revision++;
  }
  private expected(head: HistoryHead, epoch: string, revision: number) {
    if (head.epoch !== epoch || head.revision !== revision) {
      return historyConflict();
    }
  }
  duplicate(
    owner: string,
    scanId: string,
    mutationId: string,
    matches?: (record: Turn | Decision, head: HistoryHead) => boolean,
    namespace?: string,
  ) {
    return this.transaction(() => {
      const head = this.read(this.key(owner, scanId, namespace));
      const record = [...head.turns, ...head.decisions].find((t) => t.mutationId === mutationId);

      if (record && matches && !matches(record, head)) {
        return historyConflict();
      }

      return record
        ? {
            duplicate: true as const,
            id: record.id,
            state: 'state' in record ? record.state : 'completed',
            epoch: head.epoch,
            revision: head.revision,
          }
        : null;
    });
  }
  begin(
    owner: string,
    scanId: string,
    epoch: string,
    revision: number,
    turn: Turn,
    pending: Pending,
    namespace?: string,
  ): HistoryHead {
    return this.transaction(() => {
      const scope = this.key(owner, scanId, namespace),
        head = this.read(scope);
      this.expected(head, epoch, revision);

      if (
        turn.report.scanId !== scanId ||
        head.pending ||
        [...head.turns, ...head.decisions].some((t) => t.mutationId === turn.mutationId)
      ) {
        return historyConflict();
      }

      const refs =
        head.turns.reduce((n, t) => n + (t.reply?.sources.length ?? 0), 0) +
        head.decisions.reduce((n, d) => n + d.sources.length, 0);

      if (head.turns.length >= HISTORY.turns || refs + HISTORY.citations > HISTORY.references) {
        return historyCapacity();
      }

      head.turns.push(turn);
      head.pending = pending;
      this.advance(head);

      // Include complete stored/private pending identity AND the actual public HTTP envelope.
      if (
        Math.max(bytes(head), bytes(historyProjection(head))) + HISTORY.completionReserve >
        HISTORY.scopeBytes
      ) {
        return historyCapacity();
      }

      this.admitHistory(owner, scope, head);
      this.update(scope, head, revision);
      // Physically allocate completion headroom in the SAME bounded main DB before
      // quota/provider admission, not merely a process-local byte estimate.
      this.db
        .prepare('INSERT INTO history_completion_space VALUES(?,zeroblob(?))')
        .run(scope, HISTORY.completionReserve);

      return head;
    });
  }
  decision(
    owner: string,
    scanId: string,
    epoch: string,
    revision: number,
    entry: Decision,
    namespace?: string,
  ): HistoryHead {
    return this.transaction(() => {
      const scope = this.key(owner, scanId, namespace),
        head = this.read(scope);
      this.expected(head, epoch, revision);

      if (
        entry.report.scanId !== scanId ||
        head.pending ||
        [...head.turns, ...head.decisions].some((t) => t.mutationId === entry.mutationId)
      ) {
        return historyConflict();
      }

      if (head.decisions.length >= HISTORY.decisions) {
        return historyCapacity();
      }

      head.decisions.push(entry);
      this.advance(head);
      this.admitHistory(owner, scope, head);
      this.update(scope, head, revision);

      return head;
    });
  }
  guardPending<T>(
    owner: string,
    scanId: string,
    epoch: string,
    revision: number,
    pendingId: string,
    action: (head: HistoryHead) => T,
    namespace?: string,
  ): T {
    return this.transaction(() => {
      const head = this.read(this.key(owner, scanId, namespace));
      this.expected(head, epoch, revision);

      if (head.pending?.id !== pendingId || head.pending.deadline <= Date.now()) {
        return historyConflict();
      }

      const result = action(head);

      if (result && typeof result === 'object' && 'then' in result) {
        return historyUnavailable();
      }

      return result;
    });
  }
  associate(
    owner: string,
    scanId: string,
    epoch: string,
    revision: number,
    pendingId: string,
    reservation: string,
    namespace?: string,
  ) {
    return this.guardPending(
      owner,
      scanId,
      epoch,
      revision,
      pendingId,
      (head) => {
        if (head.pending!.reservation) {
          return historyConflict();
        }

        head.pending!.reservation = reservation;
        this.update(this.key(owner, scanId, namespace), head, revision);
      },
      namespace,
    );
  }
  finish(
    owner: string,
    scanId: string,
    epoch: string,
    revision: number,
    pendingId: string,
    reply: ChatReply,
    namespace?: string,
    usage?: ChatReceipt,
  ) {
    if (usage !== undefined && !validChatReceipt(usage)) {
      return historyUnavailable();
    }

    return this.guardPending(
      owner,
      scanId,
      epoch,
      revision,
      pendingId,
      (head) => {
        const turn = head.turns.find((t) => t.id === pendingId)!;
        turn.state = 'completed';
        turn.reply = reply;

        if (usage !== undefined) {
          turn.usage = usage;
        }

        head.pending = null;
        this.advance(head);
        const scope = this.key(owner, scanId, namespace);
        this.db.prepare('DELETE FROM history_completion_space WHERE scope=?').run(scope);
        this.update(scope, head, revision);

        return head;
      },
      namespace,
    );
  }
  fail(
    owner: string,
    scanId: string,
    epoch: string,
    pendingId: string,
    state: 'failed' | 'cancelled' | 'interrupted',
    namespace?: string,
  ) {
    return this.transaction(() => {
      const scope = this.key(owner, scanId, namespace),
        head = this.read(scope);

      if (head.epoch !== epoch || head.pending?.id !== pendingId) {
        return false;
      }

      const revision = head.revision;
      head.turns.find((t) => t.id === pendingId)!.state = state;
      head.pending = null;
      this.advance(head);
      this.db.prepare('DELETE FROM history_completion_space WHERE scope=?').run(scope);
      this.update(scope, head, revision);

      return true;
    });
  }
  // Match recovery's fresh safety/envelope checks without terminalizing any turn.
  // The transaction bounds the read to the largest supported profile and the 8 MiB DB.
  assertHealthy(): void {
    this.transaction(() => {
      this.validateHistoryRows();

      if (this.schemaVersion() !== 3) {
        this.validateSummaryRows();
      }
    });
  }
  // Only expired pending operations are recovered online. A live second connection
  // must never terminalize a still-running operation during ordinary reads.
  recoverExpired() {
    return this.transaction(() => {
      for (const row of this.db
        .prepare('SELECT scope,epoch,revision,content,content_hash FROM history_head')
        .all() as (Row & { scope: string })[]) {
        const head = this.decode(row);

        if (!head.pending || head.pending.deadline > Date.now()) {
          continue;
        }

        const revision = head.revision;
        head.turns.find((t) => t.id === head.pending!.id)!.state = 'interrupted';
        head.pending = null;
        this.advance(head);
        this.db.prepare('DELETE FROM history_completion_space WHERE scope=?').run(row.scope);
        this.update(row.scope, head, revision);
      }
    });
  }
  // Operator-only quiesced restore fencing; never called by GET/startup/generation.
  rotateRestoredLineage() {
    this.db
      .transaction(() => {
        this.safety();
        for (const row of this.db
          .prepare('SELECT scope,epoch,revision,content,content_hash FROM history_head')
          .all() as (Row & { scope: string })[]) {
          const head = this.decode(row);
          head.epoch = randomUUID();

          if (head.pending) {
            head.turns.find((t) => t.id === head.pending!.id)!.state = 'interrupted';
          }

          head.pending = null;
          validateHead(head);
          this.db.prepare('DELETE FROM history_completion_space WHERE scope=?').run(row.scope);
          this.db
            .prepare('UPDATE history_head SET epoch=?,content=?,content_hash=? WHERE scope=?')
            .run(head.epoch, JSON.stringify(head), hashValue(head), row.scope);
        }
        this.fileSafety();
        this.db.prepare('UPDATE history_meta SET incarnation=? WHERE id=1').run(randomUUID());
      })
      .immediate();
  }
}
