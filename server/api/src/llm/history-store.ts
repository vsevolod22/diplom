import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { HttpException } from '@nestjs/common';
import {
  HISTORY,
  bytes,
  historyCapacity,
  historyConflict,
  historyUnavailable,
  historyProjection,
  type Decision,
  type HistoryHead,
  type Pending,
  type Turn,
  type ChatReply,
} from './history-contract.js';
import { validChatReceipt, type ChatReceipt } from './provider-browser-contract.js';
import type { SummaryValidationPolicy } from './provider-runtime-contract.js';
import type { ReportContext } from './report-contract.js';
import type { SummaryResponse } from './summary-result-cache.js';
import { LOCAL_HISTORY_HEADS } from './history-capacity.js';
import { HistoryFile } from './history-file.js';
import {
  HISTORY_SCHEMA_VERSION,
  ORDINARY_SUMMARY_SCHEMA_VERSION,
  addSummaryTable,
  historyMetadata,
  historySchemaVersion,
  openHistorySchema,
  validateReservationSchema,
} from './history-schema.js';
import { HistoryHeads, advanceRevision, historyScope } from './history-heads.js';
import { HistorySummaries, prepareSummaryWrite, summaryScope } from './history-summaries.js';

export { HISTORY_SCHEMA_VERSION };
export type SummaryReservationMigrationConfig = Readonly<{ path: string }>;

// Guarded work must finish before the enclosing SQLite transaction returns.
function synchronousResult<T>(result: T): T {
  if (result && typeof result === 'object' && 'then' in result) {
    return historyUnavailable();
  }

  return result;
}

// One bounded head per transaction; DELETE journal's entire source DB is <=8MiB,
// so even a full rollback journal plus record headers fits the 16MiB sidecar ceiling.
export class HistoryStore {
  private readonly db!: Database.Database;
  readonly #file!: HistoryFile;
  readonly #heads!: HistoryHeads;
  readonly #summaries!: HistorySummaries;
  readonly incarnation!: string;

  constructor(
    path: string,
    initialize = false,
    headLimit: typeof HISTORY.heads | typeof LOCAL_HISTORY_HEADS = HISTORY.heads,
  ) {
    const resolvedPath = resolve(path);

    if (headLimit !== HISTORY.heads && headLimit !== LOCAL_HISTORY_HEADS) {
      return historyUnavailable();
    }

    this.#file = new HistoryFile(resolvedPath, initialize);
    this.db = new Database(this.#file.path, { timeout: HISTORY.busyMs, fileMustExist: true });
    try {
      this.incarnation = openHistorySchema(this.db, initialize);
      this.#heads = new HistoryHeads(this.db, this.incarnation, headLimit);
      this.#summaries = new HistorySummaries(this.db);
      this.safety();
      this.#heads.validateOnOpen();

      if (historySchemaVersion(this.db) !== 3) {
        this.#summaries.validateRows();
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

  private safety() {
    this.#file.assertSafe();

    if (historySchemaVersion(this.db) !== 3) {
      this.#summaries.checkLimits();
    }

    const pages = this.db.pragma('page_count', { simple: true }) as number;
    const heads = this.db.prepare<[], { n: number }>('SELECT count(*) AS n FROM history_head').get()!.n;

    // Offline deploy checks reopen snapshots without the live environment.
    // Both profiles can validate all retained rows; only admission varies.
    if (!Number.isSafeInteger(pages) || pages * 4096 > HISTORY.dbBytes || heads > LOCAL_HISTORY_HEADS) {
      return historyCapacity();
    }

    if (this.incarnation && historyMetadata(this.db)?.incarnation !== this.incarnation) {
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
      const version = historySchemaVersion(this.db);

      if (version === ORDINARY_SUMMARY_SCHEMA_VERSION) {
        this.#summaries.validateRows();

        return;
      }

      if (version !== 3) {
        return historyUnavailable();
      }

      addSummaryTable(this.db);
      this.#summaries.checkLimits();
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

        if (historySchemaVersion(store.db) === ORDINARY_SUMMARY_SCHEMA_VERSION) {
          store.db.pragma(`user_version = ${HISTORY_SCHEMA_VERSION}`);
        }

        store.validateReservationMigration();
      });
      store.transaction(() => store.validateReservationMigration());
      store.#file.sync();
    } finally {
      store.close();
    }
  }

  private validateReservationMigration(): void {
    validateReservationSchema(this.db);
    this.#heads.validateRows();
    this.#summaries.validateRows();
  }

  requireSummarySchema(): void {
    this.transaction(() => this.#summaries.validateRows());
  }

  requireSummaryReservationSchema(): void {
    this.transaction(() => {
      this.#summaries.requireReservationSchema();
      this.#summaries.validateRows();
    });
  }

  // This is a capacity hold, not a quota/receipt. GET and startup never reclaim it.
  reserveSummary(owner: string, scanId: string, deadline: number, sourceFindingId?: string): string {
    return this.transaction(() => this.#summaries.reserve(owner, scanId, deadline, sourceFindingId));
  }

  guardSummaryReservation(
    owner: string,
    scanId: string,
    id: string,
    action: () => void,
    sourceFindingId?: string,
  ): void {
    this.transaction(() => {
      const scope = summaryScope(owner, scanId, sourceFindingId);
      this.#summaries.requireReservation(scope, scanId, id, sourceFindingId);
      const result: unknown = action();

      if (result !== undefined) {
        return historyUnavailable();
      }
    });
  }

  releaseSummary(owner: string, scanId: string, id: string, sourceFindingId?: string): void {
    this.transaction(() => this.#summaries.release(owner, scanId, id, sourceFindingId));
  }

  // Exercise the real main-DB allocation, including row/index/overflow pages,
  // while chat completion padding remains allocated. The opaque probe MUST roll
  // back, restoring any existing summary. This is not a reservation: concurrent
  // history writes can still fill the DB before the final commit.
  assertSummaryWritable(owner: string, scanId: string): void {
    this.transaction(() => this.#summaries.probe(owner, scanId), 'rollback');
  }

  readSummary(
    owner: string,
    report: ReportContext,
    policy: SummaryValidationPolicy,
  ): SummaryResponse | undefined {
    return this.transaction(() => this.#summaries.read(owner, report, policy));
  }

  writeSummary(
    owner: string,
    report: ReportContext,
    policy: SummaryValidationPolicy,
    value: unknown,
    reservationId?: string,
  ): SummaryResponse {
    const write = prepareSummaryWrite(owner, report, policy, value, reservationId);
    this.transaction(() => {
      this.#summaries.requireReservationSchema();

      if (reservationId !== undefined) {
        this.#summaries.consumeReservation(write, report.scanId, reservationId);
      } else {
        this.#summaries.writeUnreserved(owner, write);
      }
    });

    if (reservationId !== undefined) {
      // FULL commit has completed before optional compaction. A page-split or
      // shrink failure leaves a readable padded ordinary result, not a lost hold.
      try {
        this.transaction(() => this.#summaries.compact(write));
      } catch {
        /* Keep the durable equal-size result, including across reopen. */
      }
    }

    return write.validated;
  }

  // Reads and publication/dedup guards never materialize a missing scope. Existing
  // persisted empty heads keep their original epoch/revision, including after reopen.
  readSnapshot(owner: string, scanId: string, namespace?: string): HistoryHead {
    return this.transaction(() => this.#heads.read(historyScope(owner, scanId, namespace)));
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
      this.#heads.readExpected(historyScope(owner, scanId, namespace), epoch, revision);

      return synchronousResult(action());
    });
  }

  duplicate(
    owner: string,
    scanId: string,
    mutationId: string,
    matches?: (record: Turn | Decision, head: HistoryHead) => boolean,
    namespace?: string,
  ) {
    return this.transaction(() => {
      const head = this.#heads.read(historyScope(owner, scanId, namespace));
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

  private requireNewMutation(head: HistoryHead, scanId: string, entry: Turn | Decision) {
    if (
      entry.report.scanId !== scanId ||
      head.pending ||
      [...head.turns, ...head.decisions].some((t) => t.mutationId === entry.mutationId)
    ) {
      return historyConflict();
    }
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
      const scope = historyScope(owner, scanId, namespace),
        head = this.#heads.readExpected(scope, epoch, revision);
      this.requireNewMutation(head, scanId, turn);

      const refs =
        head.turns.reduce((n, t) => n + (t.reply?.sources.length ?? 0), 0) +
        head.decisions.reduce((n, d) => n + d.sources.length, 0);

      if (head.turns.length >= HISTORY.turns || refs + HISTORY.citations > HISTORY.references) {
        return historyCapacity();
      }

      head.turns.push(turn);
      head.pending = pending;
      advanceRevision(head);

      // Include complete stored/private pending identity AND the actual public HTTP envelope.
      if (
        Math.max(bytes(head), bytes(historyProjection(head))) + HISTORY.completionReserve >
        HISTORY.scopeBytes
      ) {
        return historyCapacity();
      }

      this.#heads.admitAndWrite(owner, scope, head, revision);
      // Allocate completion space in the same main DB before quota/provider admission.
      this.#heads.reserveCompletion(scope);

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
      const scope = historyScope(owner, scanId, namespace),
        head = this.#heads.readExpected(scope, epoch, revision);
      this.requireNewMutation(head, scanId, entry);

      if (head.decisions.length >= HISTORY.decisions) {
        return historyCapacity();
      }

      head.decisions.push(entry);
      advanceRevision(head);
      this.#heads.admitAndWrite(owner, scope, head, revision);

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
      const head = this.#heads.readExpected(historyScope(owner, scanId, namespace), epoch, revision);

      if (head.pending?.id !== pendingId || head.pending.deadline <= Date.now()) {
        return historyConflict();
      }

      return synchronousResult(action(head));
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
        this.#heads.update(historyScope(owner, scanId, namespace), head, revision);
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
        advanceRevision(head);
        this.#heads.writeTerminal(historyScope(owner, scanId, namespace), head, revision);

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
      const scope = historyScope(owner, scanId, namespace),
        head = this.#heads.read(scope);

      if (head.epoch !== epoch || head.pending?.id !== pendingId) {
        return false;
      }

      this.#heads.failPending(scope, head, pendingId, state);

      return true;
    });
  }

  // Match recovery's fresh safety/envelope checks without terminalizing any turn.
  // The transaction bounds the read to the largest supported profile and the 8 MiB DB.
  assertHealthy(): void {
    this.transaction(() => {
      this.#heads.validateRows();

      if (historySchemaVersion(this.db) !== 3) {
        this.#summaries.validateRows();
      }
    });
  }

  // Only expired pending operations are recovered online. A live second connection
  // must never terminalize a still-running operation during ordinary reads.
  recoverExpired() {
    return this.transaction(() => this.#heads.recoverExpired());
  }

  // Operator-only quiesced restore fencing; never called by GET/startup/generation.
  rotateRestoredLineage() {
    this.db
      .transaction(() => {
        this.safety();
        this.#heads.rotateEpochs();
        this.#file.assertSafe();
        this.db.prepare('UPDATE history_meta SET incarnation=? WHERE id=1').run(randomUUID());
      })
      .immediate();
  }
}
