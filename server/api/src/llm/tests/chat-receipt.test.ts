import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { HistoryStore } from '../history-store.js';
import {
  HISTORY,
  SOURCE_HISTORY_NAMESPACE,
  bytes,
  reportBinding,
  historyProjection,
  type ChatReply,
  type Pending,
  type Turn,
} from '../history-contract.js';
import { MODULEAPI_ESTIMATE_SOURCE, type ChatReceipt } from '../provider-browser-contract.js';
import { fixtureReport } from './fixtures.js';

const owner = 'a'.repeat(32),
  scan = fixtureReport.scanId,
  binding = reportBinding(fixtureReport);
const turn = (): Turn => ({
  id: randomUUID(),
  mutationId: randomUUID(),
  state: 'pending',
  question: 'Explain the retained finding.',
  report: binding,
  createdAt: Date.now(),
  inputHash: '1'.repeat(64),
  consentPolicyVersion: '2'.repeat(64),
  requestHash: '3'.repeat(64),
});
const pending = (t: Turn): Pending => ({
  id: t.id,
  sessionId: '4'.repeat(32),
  generation: 1,
  accessIncarnation: '5'.repeat(32),
  policyVersion: t.consentPolicyVersion,
  requestHash: t.requestHash,
  deadline: Date.now() + 40_000,
});
const reply = (): ChatReply => ({
  ...binding,
  kind: 'hypothesis',
  text: 'Проверьте находку по источнику.',
  sources: [
    {
      ...binding,
      finding: {
        check: 'secret',
        findingId: 'secret-0-1',
        severity: 'UNKNOWN',
        ruleId: 'rule-0123456789abcdef',
        line: 1,
        evidenceRef: 'result-0-secret-1',
      },
    },
  ],
});

test('confirmed receipt survives store reopen with its unique cost; legacy turns stay explicitly without usage', () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'chat-receipt-')));
  const path = join(dir, 'llm-history.sqlite');
  const receipt: ChatReceipt = {
    input: 123,
    output: 45,
    costMicros: 987654,
    source: MODULEAPI_ESTIMATE_SOURCE,
  };
  const sourceReceipt: ChatReceipt = {
    input: 321,
    output: 54,
    costMicros: 123456,
    source: MODULEAPI_ESTIMATE_SOURCE,
  };
  let store: HistoryStore | undefined = new HistoryStore(path, true);
  try {
    // Default Docker-family namespace: one legacy turn without a receipt and one new turn with a unique sum.
    let h = store.snapshot(owner, scan);
    const oldTurn = turn();
    h = store.begin(owner, scan, h.epoch, h.revision, oldTurn, pending(oldTurn));
    h = store.finish(owner, scan, h.epoch, h.revision, oldTurn.id, reply());
    const newTurn = turn();
    h = store.begin(owner, scan, h.epoch, h.revision, newTurn, pending(newTurn));
    const completed = store.finish(owner, scan, h.epoch, h.revision, newTurn.id, reply(), undefined, receipt);
    assert.deepEqual(completed.turns.at(-1)?.usage, receipt);
    // GitHub-source namespace persists its own unique receipt too.
    let sh = store.snapshot(owner, scan, SOURCE_HISTORY_NAMESPACE);
    const sourceTurn = turn();
    sh = store.begin(
      owner,
      scan,
      sh.epoch,
      sh.revision,
      sourceTurn,
      pending(sourceTurn),
      SOURCE_HISTORY_NAMESPACE,
    );
    const completedSource = store.finish(
      owner,
      scan,
      sh.epoch,
      sh.revision,
      sourceTurn.id,
      reply(),
      SOURCE_HISTORY_NAMESPACE,
      sourceReceipt,
    );
    assert.deepEqual(completedSource.turns.at(-1)?.usage, sourceReceipt);
    store.close();

    store = new HistoryStore(path);
    const reopened = store.snapshot(owner, scan);
    assert.equal(reopened.turns.length, 2);
    assert.equal(Object.hasOwn(reopened.turns[0], 'usage'), false);
    assert.deepEqual(reopened.turns[1].usage, receipt);
    const publicTurns = historyProjection(reopened, binding).turns;
    assert.equal(Object.hasOwn(publicTurns[0], 'usage'), false);
    assert.deepEqual(publicTurns[1].usage, receipt);
    const reopenedSource = store.snapshot(owner, scan, SOURCE_HISTORY_NAMESPACE);
    assert.deepEqual(reopenedSource.turns[0].usage, sourceReceipt);
    assert.deepEqual(historyProjection(reopenedSource, binding).turns[0].usage, sourceReceipt);
    store.close();
    store = undefined;

    // Receipt growth is included in the unchanged 100KiB completion reserve; limits are unchanged.
    assert.equal(HISTORY.completionReserve, 102400);
    assert.equal(HISTORY.scopeBytes, 524288);
    const maxReceipt: ChatReceipt = {
      input: Number.MAX_SAFE_INTEGER,
      output: 4096,
      costMicros: Number.MAX_SAFE_INTEGER,
      source: MODULEAPI_ESTIMATE_SOURCE,
    };
    const receiptGrowth = Buffer.byteLength(',"usage":' + JSON.stringify(maxReceipt));
    const sourceBytes = Math.min(HISTORY.citations * HISTORY.citationBytes, HISTORY.sourcesBytes);
    const replyWrapper = bytes({ ...binding, kind: 'hypothesis', text: '', sources: [] });
    const reservationField = bytes({ reservation: randomUUID() }) - 2 + 1;
    const worstGrowth =
      2 * HISTORY.replyBytes +
      sourceBytes +
      (HISTORY.citations - 1) +
      replyWrapper +
      Buffer.byteLength(',"reply":') +
      ('completed'.length - 'pending'.length) +
      16 +
      reservationField +
      receiptGrowth;
    assert.ok(
      worstGrowth <= HISTORY.completionReserve,
      `maximum completion with receipt ${worstGrowth} <= ${HISTORY.completionReserve}`,
    );
  } finally {
    store?.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
