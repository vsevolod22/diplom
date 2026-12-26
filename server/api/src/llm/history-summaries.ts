import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { historyCapacity, historyConflict, historyUnavailable, isId } from './history-contract.js';
import { HISTORY_OWNER_CAPACITY, assertOwnerCapacity } from './history-capacity.js';
import { historyScope } from './history-heads.js';
import { HISTORY_SCHEMA_VERSION, historySchemaVersion } from './history-schema.js';
import { GITHUB_FULL_SUMMARY_SELECTOR, isGitHubSummarySelector } from './github-summary-context.js';
import type { SummaryValidationPolicy } from './provider-runtime-contract.js';
import type { ReportContext } from './report-contract.js';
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
import {
  SUMMARY_RESERVATION_MAX_MS,
  decodeSummarySlot,
  padSummary,
  summaryReservationContent,
} from './summary-reservation.js';
import type { SummaryResponse } from './summary-result-cache.js';

export function summaryScope(owner: string, scanId: string, sourceFindingId?: string): string {
  if (sourceFindingId === undefined) {
    return historyScope(owner, scanId);
  }

  if (!/^[a-f0-9]{32}$/.test(owner) || !isId(scanId) || !isGitHubSummarySelector(sourceFindingId)) {
    return historyUnavailable();
  }

  return summaryStorageScope(owner, scanId, sourceFindingId);
}

// Validation, serialization and padding all precede the write transaction.
export function prepareSummaryWrite(
  owner: string,
  report: ReportContext,
  policy: SummaryValidationPolicy,
  value: unknown,
  reservationId?: string,
) {
  const validated = validateStoredSummary(value, report, policy);
  const sourceFindingId = storedSourceFindingId(validated);
  const scope = summaryScope(owner, report.scanId, sourceFindingId);
  const content = JSON.stringify({
    version: SUMMARY_STORAGE.version,
    policyVersion: policy.version,
    value: validated,
  });
  const stored = reservationId === undefined ? content : padSummary(content);

  return { validated, sourceFindingId, scope, content, stored };
}

type SummaryWrite = ReturnType<typeof prepareSummaryWrite>;

// All operations run inside the caller's transaction. In particular, consuming
// a reservation and compacting its padded result belong to separate transactions.
export class HistorySummaries {
  constructor(private readonly db: Database.Database) {}

  checkLimits() {
    if (historySchemaVersion(this.db) === 3) {
      return historyUnavailable();
    }

    const totals = this.db
      .prepare<
        [],
        { entries: number; bytes: number }
      >('SELECT count(*) AS entries,coalesce(sum(length(CAST(content AS BLOB))),0) AS bytes FROM llm_summary')
      .get()!;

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

  requireReservationSchema(): void {
    if (historySchemaVersion(this.db) !== HISTORY_SCHEMA_VERSION) {
      return historyUnavailable();
    }

    this.checkLimits();
  }

  private row(scope: string) {
    return this.db
      .prepare<[string], SummaryRow>('SELECT scope,content,content_hash FROM llm_summary WHERE scope=?')
      .get(scope);
  }

  private rows() {
    return this.db.prepare<[], SummaryRow>('SELECT scope,content,content_hash FROM llm_summary').all();
  }

  private decode(row: SummaryRow): ReturnType<typeof decodeSummarySlot> {
    if (historySchemaVersion(this.db) === HISTORY_SCHEMA_VERSION) {
      return decodeSummarySlot(row);
    }

    const record = decodeSummaryRecord(row);

    return { scanId: record.value.scanId, sourceFindingId: storedSourceFindingId(record.value), record };
  }

  validateRows(): void {
    this.checkLimits();
    for (const row of this.rows()) {
      this.decode(row);
    }
  }

  read(owner: string, report: ReportContext, policy: SummaryValidationPolicy): SummaryResponse | undefined {
    this.checkLimits();
    const scope = summaryScope(
      owner,
      report.scanId,
      report.sourceSelection === 'all'
        ? GITHUB_FULL_SUMMARY_SELECTOR
        : report.scope === undefined
          ? undefined
          : report.findings[0]?.findingId,
    );
    const row = this.row(scope);
    const record = row && this.decode(row).record;

    if (!record || !summaryRecordMatches(record, report, policy)) {
      return undefined;
    }

    return validateStoredSummary(record.value, report, policy);
  }

  private checkCapacity(owner: string, scope: string, size: number): void {
    const totals = this.checkLimits();
    const old = this.row(scope);

    if (old) {
      this.decode(old);
    }

    if (
      size > SUMMARY_STORAGE.entryBytes ||
      (!old && totals.entries >= SUMMARY_STORAGE.entries) ||
      totals.bytes - (old ? Buffer.byteLength(old.content) : 0) + size > SUMMARY_STORAGE.bytes
    ) {
      return historyCapacity();
    }

    const rows = this.rows().map((row) => {
      const { scanId, sourceFindingId } = this.decode(row);

      return { scope: row.scope, scanId, sourceFindingId, bytes: Buffer.byteLength(row.content) };
    });
    assertOwnerCapacity(owner, scope, size, rows, {
      entries: HISTORY_OWNER_CAPACITY.summaries,
      bytes: HISTORY_OWNER_CAPACITY.summaryBytes,
    });
  }

  private upsert(scope: string, content: string): void {
    this.db
      .prepare(
        `INSERT INTO llm_summary(scope,content,content_hash) VALUES(?,?,?)
      ON CONFLICT(scope) DO UPDATE SET content=excluded.content,content_hash=excluded.content_hash`,
      )
      .run(scope, content, summaryRecordHash(scope, content));
  }

  private restore(scope: string, previous: string | null): void {
    if (previous === null) {
      this.db.prepare('DELETE FROM llm_summary WHERE scope=?').run(scope);
    } else {
      this.upsert(scope, previous);
    }
  }

  private reservation(scope: string) {
    const row = this.row(scope);

    return row && this.decode(row).reservation;
  }

  // Only an explicit acquisition can reclaim an expired hold in this scope.
  private reclaimExpired(scope: string, now: number): SummaryRow | undefined {
    const old = this.row(scope);
    const reservation = old && this.decode(old).reservation;

    if (!reservation) {
      return old;
    }

    if (reservation.deadline > now) {
      return historyConflict();
    }

    this.restore(scope, reservation.previous);

    return this.row(scope);
  }

  reserve(owner: string, scanId: string, deadline: number, sourceFindingId?: string): string {
    this.requireReservationSchema();
    const now = Date.now();

    if (!Number.isSafeInteger(deadline) || deadline <= now || deadline > now + SUMMARY_RESERVATION_MAX_MS) {
      return historyConflict();
    }

    const scope = summaryScope(owner, scanId, sourceFindingId);
    const old = this.reclaimExpired(scope, now);
    this.checkCapacity(owner, scope, SUMMARY_STORAGE.entryBytes);
    const id = randomUUID();
    this.upsert(
      scope,
      summaryReservationContent(id, scanId, deadline, old?.content ?? null, sourceFindingId),
    );
    this.requireReservation(scope, scanId, id, sourceFindingId);

    return id;
  }

  requireReservation(scope: string, scanId: string, id: string, sourceFindingId?: string): void {
    this.requireReservationSchema();
    const reservation = this.reservation(scope);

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

  release(owner: string, scanId: string, id: string, sourceFindingId?: string): void {
    this.requireReservationSchema();
    const scope = summaryScope(owner, scanId, sourceFindingId);
    const reservation = this.reservation(scope);

    // Late cleanup cannot erase a committed result or somebody else's token.
    if (
      reservation?.id === id &&
      reservation.scanId === scanId &&
      reservation.sourceFindingId === sourceFindingId
    ) {
      this.restore(scope, reservation.previous);
    }
  }

  private requireUnreserved(scope: string): void {
    if (this.reservation(scope)) {
      return historyConflict();
    }
  }

  probe(owner: string, scanId: string): void {
    this.requireReservationSchema();
    const scope = historyScope(owner, scanId);
    this.requireUnreserved(scope);
    this.checkCapacity(owner, scope, SUMMARY_STORAGE.entryBytes);
    this.upsert(scope, ' '.repeat(SUMMARY_STORAGE.entryBytes));
  }

  writeUnreserved(owner: string, { scope, stored }: SummaryWrite): void {
    this.requireUnreserved(scope);
    this.checkCapacity(owner, scope, Buffer.byteLength(stored));
    this.upsert(scope, stored);
  }

  consumeReservation({ scope, sourceFindingId, stored }: SummaryWrite, scanId: string, id: string): void {
    this.requireReservation(scope, scanId, id, sourceFindingId);
    // Re-read the admitted slot after the guard and check its deadline again after the update.
    const row = this.row(scope)!;
    const deadline = this.decode(row).reservation!.deadline;
    // Consume only the already admitted equal-size row. No second capacity
    // admission or insert may compete with the reserved completion space.
    this.db
      .prepare('UPDATE llm_summary SET content=?,content_hash=? WHERE scope=?')
      .run(stored, summaryRecordHash(scope, stored), scope);

    if (deadline <= Date.now()) {
      return historyConflict();
    }
  }

  compact({ scope, stored, content }: SummaryWrite): void {
    this.requireReservationSchema();

    if (this.row(scope)?.content === stored) {
      this.upsert(scope, content);
    }
  }
}
