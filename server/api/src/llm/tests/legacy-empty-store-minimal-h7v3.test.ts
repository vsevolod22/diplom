import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { HistoryStore } from '../history-store.js';
import { hashValue, type HistoryHead, type Turn } from '../history-contract.js';

// Minimal commit-lane regression: no fixture imports, auth/runtime resolver,
// provider/accounting adapter, environment reads, HTTP or paid-service machinery.
test('h7v3 minimal real store:44 retained legacy empty rows cannot consume a fresh owner history share', () => {
  const directory = mkdtempSync(join(tmpdir(), 'legacy-empty-minimal-h7v3-'));
  const path = join(directory, 'llm-history.sqlite'),
    store = new HistoryStore(path, true),
    db = new Database(path);
  try {
    const seed = db.prepare('INSERT INTO history_head VALUES(?,?,?,?,?)');
    for (let i = 0; i < 44; i++) {
      const head: HistoryHead = { epoch: randomUUID(), revision: 0, turns: [], decisions: [], pending: null };
      seed.run(
        hashValue(['b'.repeat(32), randomUUID()]),
        head.epoch,
        0,
        JSON.stringify(head) + ' \n',
        hashValue(head),
      );
    }
    const before = db.prepare('SELECT rowid,* FROM history_head ORDER BY rowid').all();
    const owner = 'a'.repeat(32),
      scanId = randomUUID(),
      scope = hashValue([owner, scanId]);
    const head = store.readSnapshot(owner, scanId);
    assert.equal(head.revision, 0);
    assert.deepEqual(db.prepare('SELECT rowid,* FROM history_head ORDER BY rowid').all(), before);
    const id = randomUUID(),
      turn: Turn = {
        id,
        mutationId: randomUUID(),
        state: 'pending',
        question: 'Проверить вручную.',
        report: {
          scanId,
          digest: `sha256:${'a'.repeat(64)}`,
          platform: 'linux/amd64',
          reportVersion: 'c'.repeat(64),
        },
        createdAt: Date.now(),
        inputHash: 'd'.repeat(64),
        consentPolicyVersion: 'e'.repeat(64),
        requestHash: 'f'.repeat(64),
      };
    const admitted = store.begin(owner, scanId, head.epoch, head.revision, turn, {
      id,
      sessionId: 'c'.repeat(32),
      generation: 1,
      accessIncarnation: 'd'.repeat(32),
      policyVersion: turn.consentPolicyVersion,
      deadline: Date.now() + 60000,
      requestHash: turn.requestHash,
    });
    assert.equal(admitted.revision, 1);
    assert.equal(admitted.pending?.id, id);
    assert.deepEqual(
      db.prepare('SELECT rowid,* FROM history_head WHERE scope!=? ORDER BY rowid').all(scope),
      before,
    );
    assert.equal((db.prepare('SELECT count(*) n FROM history_head').get() as { n: number }).n, 45);
    assert.deepEqual(db.prepare('SELECT scope,length(padding) bytes FROM history_completion_space').all(), [
      { scope, bytes: 102400 },
    ]);
    const reopened = new HistoryStore(path);
    try {
      assert.deepEqual(reopened.readSnapshot(owner, scanId), admitted);
    } finally {
      reopened.close();
    }
    assert.deepEqual(
      db.prepare('SELECT rowid,* FROM history_head WHERE scope!=? ORDER BY rowid').all(scope),
      before,
    );
  } finally {
    db.close();
    store.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
