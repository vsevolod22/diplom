import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import {
  HISTORY,
  SOURCE_HISTORY_NAMESPACE,
  emptyHistoryHead,
  hashValue,
  historyCapacity,
  historyConflict,
  historyUnavailable,
  isId,
  validateHead,
  type HistoryHead,
} from './history-contract.js';
import {
  HISTORY_OWNER_CAPACITY,
  type LOCAL_HISTORY_HEADS,
  assertOwnerCapacity,
  historyOccupancy,
} from './history-capacity.js';

type HeadRow = { epoch: string; revision: number; content: string; content_hash: string };
type ScopedHeadRow = HeadRow & { scope: string };

export function historyScope(owner: string, scanId: string, namespace?: string): string {
  if (
    !/^[a-f0-9]{32}$/.test(owner) ||
    !isId(scanId) ||
    (namespace !== undefined && namespace !== SOURCE_HISTORY_NAMESPACE)
  ) {
    return historyUnavailable();
  }

  return hashValue(namespace === undefined ? [owner, scanId] : [owner, scanId, namespace]);
}

function decodeHead(row: HeadRow): HistoryHead {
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

export function advanceRevision(head: HistoryHead): void {
  if (!Number.isSafeInteger(head.revision) || head.revision >= Number.MAX_SAFE_INTEGER) {
    return historyCapacity();
  }

  head.revision++;
}

// Statements are prepared at the point of use on the store's connection.
// The caller owns the transaction covering both the head and its completion space.
export class HistoryHeads {
  constructor(
    private readonly db: Database.Database,
    private readonly incarnation: string,
    private readonly headLimit: typeof HISTORY.heads | typeof LOCAL_HISTORY_HEADS,
  ) {}

  private scopes() {
    return this.db.prepare<[], { scope: string }>('SELECT scope FROM history_head').all();
  }

  private rows() {
    return this.db
      .prepare<[], ScopedHeadRow>('SELECT scope,epoch,revision,content,content_hash FROM history_head')
      .all();
  }

  private completionCount() {
    return this.db.prepare<[], { n: number }>('SELECT count(*) AS n FROM history_completion_space').get()!.n;
  }

  read(scope: string): HistoryHead {
    const row = this.db
      .prepare<
        [string],
        HeadRow
      >('SELECT epoch,revision,content,content_hash FROM history_head WHERE scope=?')
      .get(scope);

    if (!row) {
      return emptyHistoryHead(this.incarnation, scope);
    }

    const head = decodeHead(row);
    const space = this.db
      .prepare<
        [string],
        { n: number }
      >('SELECT length(padding) AS n FROM history_completion_space WHERE scope=?')
      .get(scope);

    if (head.pending ? space?.n !== HISTORY.completionReserve : !!space) {
      return historyUnavailable();
    }

    return head;
  }

  readExpected(scope: string, epoch: string, revision: number): HistoryHead {
    const head = this.read(scope);

    if (head.epoch !== epoch || head.revision !== revision) {
      return historyConflict();
    }

    return head;
  }

  // Opening cross-checks the SQLite JSON count after reading every head.
  validateOnOpen(): void {
    for (const row of this.scopes()) {
      this.read(row.scope);
    }
    const spaces = this.completionCount();
    const pending = this.db
      .prepare<
        [],
        { n: number }
      >("SELECT count(*) AS n FROM history_head WHERE json_extract(content,'$.pending') IS NOT NULL")
      .get()!.n;

    if (spaces !== pending) {
      return historyUnavailable();
    }
  }

  // Health and migration checks also validate scopes and count decoded heads.
  validateRows(): void {
    let pending = 0;
    for (const row of this.scopes()) {
      if (!/^[a-f0-9]{64}$/.test(row.scope)) {
        return historyUnavailable();
      }

      if (this.read(row.scope).pending) {
        pending++;
      }
    }

    if (this.completionCount() !== pending) {
      return historyUnavailable();
    }
  }

  admitAndWrite(owner: string, scope: string, head: HistoryHead, oldRevision: number): void {
    validateHead(head);
    const rows = this.rows().map((row) =>
      historyOccupancy(row.scope, decodeHead(row), Buffer.byteLength(row.content)),
    );

    if (rows.length >= this.headLimit && !rows.some((row) => row.scope === scope)) {
      return historyCapacity();
    }

    assertOwnerCapacity(owner, scope, historyOccupancy(scope, head).bytes, rows, {
      entries: HISTORY_OWNER_CAPACITY.heads,
      bytes: HISTORY_OWNER_CAPACITY.historyBytes,
    });
    this.update(scope, head, oldRevision);
  }

  update(scope: string, head: HistoryHead, oldRevision: number): void {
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

  reserveCompletion(scope: string): void {
    this.db
      .prepare('INSERT INTO history_completion_space VALUES(?,zeroblob(?))')
      .run(scope, HISTORY.completionReserve);
  }

  private releaseCompletion(scope: string): void {
    this.db.prepare('DELETE FROM history_completion_space WHERE scope=?').run(scope);
  }

  writeTerminal(scope: string, head: HistoryHead, revision: number): void {
    this.releaseCompletion(scope);
    this.update(scope, head, revision);
  }

  failPending(
    scope: string,
    head: HistoryHead,
    pendingId: string,
    state: 'failed' | 'cancelled' | 'interrupted',
  ): void {
    const revision = head.revision;
    head.turns.find((t) => t.id === pendingId)!.state = state;
    head.pending = null;
    advanceRevision(head);
    this.writeTerminal(scope, head, revision);
  }

  recoverExpired(): void {
    for (const row of this.rows()) {
      const head = decodeHead(row);

      if (!head.pending || head.pending.deadline > Date.now()) {
        continue;
      }

      this.failPending(row.scope, head, head.pending.id, 'interrupted');
    }
  }

  // Restore changes epochs without advancing revisions, even for an interrupted turn.
  rotateEpochs(): void {
    for (const row of this.rows()) {
      const head = decodeHead(row);
      head.epoch = randomUUID();

      if (head.pending) {
        head.turns.find((t) => t.id === head.pending!.id)!.state = 'interrupted';
      }

      head.pending = null;
      validateHead(head);
      this.releaseCompletion(row.scope);
      this.db
        .prepare('UPDATE history_head SET epoch=?,content=?,content_hash=? WHERE scope=?')
        .run(head.epoch, JSON.stringify(head), hashValue(head), row.scope);
    }
  }
}
