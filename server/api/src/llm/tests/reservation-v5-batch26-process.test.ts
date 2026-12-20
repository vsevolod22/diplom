import assert from 'node:assert/strict';
import test from 'node:test';
import { fork, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import Database from 'better-sqlite3';
import { HistoryStore } from '../history-store.js';
import { QuotaLedger } from '../quota-ledger.js';
import { SUMMARY_STORAGE } from '../summary-record.js';
import { hashValue } from '../history-contract.js';
import {
  fixture,
  owner,
  report,
  policy,
  value,
  context,
  quotaPolicy,
  tableRows,
} from './reservation-v5-batch26.fixture.js';

type Message = {
  ready?: boolean;
  result?: string;
  denied?: boolean;
  status?: number;
  code?: string;
  checkpoint?: string;
  token?: string;
};
function message(child: ChildProcess): Promise<Message> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('bounded child IPC timeout'));
    }, 10000);
    const cleanup = () => {
      clearTimeout(timer);
      child.off('message', received);
      child.off('exit', exited);
    };
    const received = (value: Message) => {
      cleanup();
      resolve(value);
    };
    const exited = () => {
      cleanup();
      reject(new Error('child exited before checkpoint'));
    };
    child.once('message', received);
    child.once('exit', exited);
  });
}

async function child(path: string, quotaPath: string) {
  const process = fork(
    new URL('./reservation-v5-batch26-process.fixture.ts', import.meta.url),
    [path, quotaPath],
    { execArgv: ['--import', 'tsx'], stdio: ['ignore', 'ignore', 'ignore', 'ipc'] },
  );
  const ready = await message(process);
  assert.equal(ready.ready, true);

  return process;
}

async function stop(process: ChildProcess) {
  if (process.exitCode !== null || process.signalCode !== null) {
    return;
  }

  const exited = once(process, 'exit');
  process.kill('SIGKILL');
  await exited;
}

function quotaRows(path: string) {
  const db = new Database(path, { readonly: true });
  try {
    return db.prepare('SELECT rowid,* FROM quota_attempt ORDER BY rowid').all();
  } finally {
    db.close();
  }
}

for (const competition of ['scope', 'owner', 'owner-full-slots', 'global-count', 'global-bytes'] as const) {
  test(
    `batch26 real two-process ${competition} competition has exactly one retained winner and no eviction`,
    { timeout: 30000 },
    async () => {
      const f = fixture();
      const children: ChildProcess[] = [];
      try {
        if (competition === 'owner') {
          f.fillOwner();
        }

        const foreign = 'b'.repeat(32),
          foreignScope = hashValue([foreign, report.scanId]);

        if (competition === 'owner-full-slots') {
          // With valid entries <=69632 bytes, eight full slots reach both owner
          // bounds together; this is not an independent byte-only boundary.
          f.store.writeSummary(foreign, report, policy, value);
          for (let i = 0; i < 7; i++) {
            f.store.reserveSummary(owner, randomUUID(), Date.now() + 60000);
          }
          assert.equal(
            (
              f.db
                .prepare('SELECT sum(length(CAST(content AS BLOB))) bytes FROM llm_summary WHERE scope<>?')
                .get(foreignScope) as { bytes: number }
            ).bytes,
            487424,
          );
        }

        if (competition === 'global-count') {
          for (let i = 0; i < SUMMARY_STORAGE.entries - 1; i++) {
            const other = { ...report, scanId: randomUUID() },
              subject = (i + 1).toString(16).padStart(32, '0');
            f.store.writeSummary(subject, other, policy, { ...value, scanId: other.scanId });
          }
        }

        if (competition === 'global-bytes') {
          const fitting = Math.floor(SUMMARY_STORAGE.bytes / SUMMARY_STORAGE.entryBytes);
          for (let i = 0; i < fitting - 1; i++) {
            f.store.reserveSummary((i + 1).toString(16).padStart(32, '0'), randomUUID(), Date.now() + 60000);
          }
        }

        const before = f.db.prepare('SELECT rowid,* FROM llm_summary ORDER BY scope').all();
        const historyBefore = tableRows(f.db).slice(0, 3);
        const attempt = f.ledger.reserveOpenAi(context);
        assert.equal(f.ledger.dispatchOpenAi(attempt, context), true);
        const unknownBefore = quotaRows(f.quotaPath);
        assert.equal(unknownBefore.length, 1);
        assert.equal((unknownBefore[0] as { state: string }).state, 'dispatched');
        const quotaBefore = f.ledger.snapshotOpenAi(context);
        assert.deepEqual(quotaBefore.scan.held, context.reserve);
        children.push(...(await Promise.all([child(f.path, f.quotaPath), child(f.path, f.quotaPath)])));
        const commands = children.map((_, index) => ({
          action: 'reserve',
          owner:
            competition === 'global-count' || competition === 'global-bytes'
              ? (index ? 'e' : 'f').repeat(32)
              : owner,
          scanId: competition === 'scope' ? report.scanId : randomUUID(),
        }));
        const responses = children.map((process) => message(process));
        children.forEach((process, index) => process.send(commands[index]));
        const results = await Promise.all(responses);
        assert.equal(results.filter((result) => typeof result.result === 'string').length, 1);
        assert.equal(
          results.filter(
            (result) =>
              result.denied &&
              result.status === 409 &&
              result.code === (competition === 'scope' ? 'LLM_HISTORY_CONFLICT' : 'LLM_HISTORY_CAPACITY'),
          ).length,
          1,
        );
        const after = f.db.prepare('SELECT rowid,* FROM llm_summary ORDER BY scope').all();
        assert.equal(after.length, before.length + 1);
        for (const row of before) {
          assert.ok(
            after.some((item) => JSON.stringify(item) === JSON.stringify(row)),
            'old rows unchanged',
          );
        }
        assert.deepEqual(tableRows(f.db).slice(0, 3), historyBefore);
        assert.deepEqual(
          f.ledger.snapshotOpenAi(context),
          quotaBefore,
          'storage contenders neither reserve quota nor refund dispatched UNKNOWN usage',
        );
        assert.deepEqual(
          quotaRows(f.quotaPath),
          unknownBefore,
          'existing UNKNOWN liability retains rowid and all typed fields',
        );
        const totals = f.db
          .prepare('SELECT count(*) entries,sum(length(CAST(content AS BLOB))) bytes FROM llm_summary')
          .get() as { entries: number; bytes: number };
        assert.ok(totals.entries <= SUMMARY_STORAGE.entries);
        assert.ok(totals.bytes <= SUMMARY_STORAGE.bytes);

        if (competition === 'global-count') {
          assert.equal(totals.entries, 64);
        }

        if (competition === 'global-bytes') {
          assert.deepEqual(totals, { entries: 30, bytes: 2088960 });
        }

        if (competition === 'owner-full-slots') {
          const own = f.db
            .prepare(
              'SELECT count(*) entries,sum(length(CAST(content AS BLOB))) bytes FROM llm_summary WHERE scope<>?',
            )
            .get(foreignScope);
          assert.deepEqual(own, { entries: 8, bytes: 557056 });
          assert.deepEqual(f.store.readSummary(foreign, report, policy), value);
        }

        const winner = results.findIndex((result) => result.result);
        const command = commands[winner],
          token = results[winner].result!;
        f.competitor.guardSummaryReservation(command.owner, command.scanId, token, () => {});
        await Promise.all(children.map(stop));
        const reopened = new HistoryStore(f.path);
        try {
          reopened.guardSummaryReservation(command.owner, command.scanId, token, () => {});
          const db = Reflect.get(reopened, 'db') as Database.Database;
          assert.deepEqual(db.prepare('SELECT rowid,* FROM llm_summary ORDER BY scope').all(), after);
          assert.deepEqual(tableRows(db).slice(0, 3), historyBefore);
          assert.deepEqual(
            quotaRows(f.quotaPath),
            unknownBefore,
            'history reopen does not settle or delete UNKNOWN liability',
          );
          assert.deepEqual(f.ledger.snapshotOpenAi(context), quotaBefore);

          if (competition === 'owner-full-slots') {
            assert.deepEqual(reopened.readSummary(foreign, report, policy), value);
          }
        } finally {
          reopened.close();
        }
      } finally {
        await Promise.all(children.map(stop));
        f.close();
      }
    },
  );
}

for (const phase of ['reserve', 'dispatch', 'receipt', 'commit', 'shrink'] as const) {
  test(
    `batch26 SIGKILL at ${phase} retains phase-appropriate summary and quota without provider replay`,
    { timeout: 30000 },
    async () => {
      const f = fixture();
      let process: ChildProcess | undefined;
      try {
        const previous = {
          ...value,
          hypotheses: [{ ...value.hypotheses[0], text: 'Необходима ручная проверка находки.' }],
        };
        f.store.writeSummary(owner, report, policy, previous);
        const chatBefore = tableRows(f.db).slice(0, 3);
        process = await child(f.path, f.quotaPath);
        const checkpoint = message(process);
        process.send({ action: 'crash', phase });
        const reached = await checkpoint;
        assert.equal(reached.checkpoint, phase, reached.code);
        await stop(process);
        const reopened = new HistoryStore(f.path),
          ledger = new QuotaLedger(f.quotaPath, quotaPolicy);
        try {
          assert.deepEqual(
            reopened.readSummary(owner, report, policy),
            phase === 'commit' || phase === 'shrink' ? value : previous,
          );
          assert.deepEqual(tableRows(f.db).slice(0, 3), chatBefore);
          assert.equal(f.db.pragma('integrity_check', { simple: true }), 'ok');
          const quota = new Database(f.quotaPath, { readonly: true });
          try {
            const rows = quota.prepare('SELECT state,input,output,cost FROM quota_attempt').all();

            if (phase === 'reserve') {
              assert.deepEqual(rows, []);
            } else if (phase === 'dispatch') {
              assert.equal(rows.length, 1);
              assert.equal((rows[0] as { state: string }).state, 'dispatched');
              assert.deepEqual(ledger.snapshotOpenAi(context).scan.held, context.reserve);
            } else {
              assert.deepEqual(rows, [{ state: 'settled', input: 20, output: 10, cost: 40 }]);
            }
          } finally {
            quota.close();
          }

          if (phase === 'shrink') {
            const row = f.db.prepare('SELECT length(CAST(content AS BLOB)) n FROM llm_summary').get() as {
              n: number;
            };
            assert.equal(
              row.n,
              SUMMARY_STORAGE.entryBytes,
              'padded FULL commit preceded interrupted shrink transaction',
            );
            // Only the test trigger is removed, after crash recovery. No authority row is repaired.
            f.db.exec('DROP TRIGGER batch26_crash_shrink');
            const next = reopened.reserveSummary(owner, report.scanId, Date.now() + 60000);
            reopened.releaseSummary(owner, report.scanId, next);
            assert.deepEqual(reopened.readSummary(owner, report, policy), value);
          }
        } finally {
          ledger.close();
          reopened.close();
        }
      } finally {
        if (process) {
          await stop(process);
        }

        f.close();
      }
    },
  );
}
