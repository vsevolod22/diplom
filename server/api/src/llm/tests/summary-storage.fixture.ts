import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { HttpException } from '@nestjs/common';
import { HISTORY, hashValue, reportBinding, type Turn } from '../history-contract.js';
import type { HistoryStore } from '../history-store.js';
import { fixtureReport } from './fixtures.js';

export function summaryStorageRows(db: Database.Database) {
  return ['history_meta', 'history_head', 'history_completion_space', 'llm_summary'].map((table) =>
    db.prepare(`SELECT * FROM ${table} ORDER BY 1`).all(),
  );
}

// Fill the real bounded main DB with valid chat heads and physical completion
// reservations, then use decisions to consume the tail smaller than a reservation.
// Distinct synthetic owners avoid stopping at the per-owner logical share.
// No page-limit override, fake SQLITE_FULL, extra table or freed chat padding.
export function fillPhysicalHistory(store: HistoryStore, db: Database.Database, owner: string): void {
  let tail: { owner: string; scanId: string; epoch: string; revision: number } | undefined;
  const initialPadding = (
    db.prepare('SELECT count(*) n FROM history_completion_space').get() as { n: number }
  ).n;
  let admitted = 0;
  const isCapacity = (error: unknown) =>
    error instanceof HttpException &&
    error.getStatus() === 409 &&
    (error.getResponse() as { errorCode: string }).errorCode === 'LLM_HISTORY_CAPACITY';
  for (let n = 0; n < HISTORY.heads; n++) {
    const subject = hashValue([owner, n]).slice(0, 32);
    const scanId = randomUUID(),
      head = store.snapshot(subject, scanId),
      id = randomUUID();
    const turn: Turn = {
      id,
      mutationId: randomUUID(),
      state: 'pending',
      question: 'Сохранить ограничение.',
      report: reportBinding({ ...fixtureReport, scanId }),
      createdAt: Date.now(),
      inputHash: 'f'.repeat(64),
      consentPolicyVersion: 'd'.repeat(64),
      requestHash: 'e'.repeat(64),
    };
    try {
      store.begin(subject, scanId, head.epoch, head.revision, turn, {
        id,
        sessionId: 'b'.repeat(32),
        generation: 1,
        accessIncarnation: 'c'.repeat(32),
        policyVersion: turn.consentPolicyVersion,
        deadline: Date.now() + 600000,
        requestHash: turn.requestHash,
      });
      admitted++;
    } catch (error) {
      assert.ok(isCapacity(error), String(error));
      tail = { owner: subject, scanId, epoch: head.epoch, revision: head.revision };
      break;
    }
  }
  assert.ok(
    tail && admitted > 2 && admitted < HISTORY.heads,
    'physical bound, not logical head cap, must stop pending writes',
  );
  let full = false;
  for (let n = 0; n < HISTORY.decisions; n++) {
    try {
      const next = store.decision(tail.owner, tail.scanId, tail.epoch, tail.revision, {
        id: randomUUID(),
        mutationId: randomUUID(),
        kind: 'user-decision',
        text: 'Проверить вручную. '.repeat(40),
        report: reportBinding({ ...fixtureReport, scanId: tail.scanId }),
        sources: [],
      });
      tail.revision = next.revision;
    } catch (error) {
      assert.ok(isCapacity(error), String(error));
      full = true;
      break;
    }
  }
  assert.ok(full, 'small valid history writes must reach the physical bound too');
  assert.equal(
    (db.prepare('SELECT count(*) n FROM history_completion_space').get() as { n: number }).n,
    initialPadding + admitted,
  );
  assert.ok((db.pragma('page_count', { simple: true }) as number) * 4096 <= HISTORY.dbBytes);
}
