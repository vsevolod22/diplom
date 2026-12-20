import assert from 'node:assert/strict';
import { fork, type ChildProcess } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import Database from 'better-sqlite3';
import { HISTORY, hashValue } from '../history-contract.js';
import { HISTORY_OWNER_CAPACITY } from '../history-capacity.js';
import { HistoryStore } from '../history-store.js';
import type { ModuleApiSummaryPolicy } from '../provider-runtime-contract.js';
import { validateReply } from '../response.js';
import { SUMMARY_STORAGE } from '../summary-record.js';
import { moduleApiBackendConfiguration, moduleApiBackendReport } from './moduleapi-backend.fixture.js';
import { openAiReply } from './openai-core.fixture.js';

const owner = 'a'.repeat(32),
  foreign = 'b'.repeat(32);
const provider = moduleApiBackendConfiguration().policy;
const policy: ModuleApiSummaryPolicy = {
  provider: 'ModuleAPI',
  version: provider.version,
  policy: provider,
  findings: provider.findings,
  requestBytes: provider.requestBytes,
  responseBytes: provider.responseBytes,
};
const report = moduleApiBackendReport;
const value = validateReply(openAiReply(), report, true);
const tables = ['history_meta', 'history_head', 'history_completion_space', 'llm_summary'];

// Fresh schema5 only: never invoke a migrator or use a configured/live authority.
function fixture() {
  const directory = mkdtempSync(join(tmpdir(), 'completion-history-regression-'));
  const path = join(directory, 'llm-history.sqlite');
  let store = new HistoryStore(path, true),
    db = new Database(path);
  const rows = () => tables.map((table) => db.prepare(`SELECT rowid,* FROM ${table} ORDER BY rowid`).all());

  return {
    directory,
    path,
    rows,
    get store() {
      return store;
    },
    get db() {
      return db;
    },
    reopen() {
      db.close();
      store.close();
      store = new HistoryStore(path);
      db = new Database(path);
    },
    close() {
      db.close();
      store.close();
      rmSync(directory, { recursive: true, force: true });
    },
  };
}

function fingerprint(path: string) {
  return ['', '-journal', '-wal', '-shm'].map((suffix) => {
    const file = path + suffix;

    if (!existsSync(file)) {
      return { suffix, exists: false };
    }

    const stat = statSync(file, { bigint: true });

    return {
      suffix,
      size: stat.size,
      inode: stat.ino,
      mtime: stat.mtimeNs,
      hash: createHash('sha256').update(readFileSync(file)).digest('hex'),
    };
  });
}

function changes(store: HistoryStore) {
  const db = Reflect.get(store, 'db') as Database.Database;

  return db.prepare('SELECT total_changes() n').get();
}

// The existing history-passivity.http.test.ts separately exercises real HTTP GETs.
// Here the actual store read and final-publication guard are checked without sockets.
test('completion missing-read/publication guards write zero rows and closed-handle reopen retains exact summary', () => {
  const f = fixture();
  try {
    const token = f.store.reserveSummary(owner, report.scanId, Date.now() + 60000);
    f.store.writeSummary(owner, report, policy, value, token);
    const missing = randomUUID(),
      empty = f.store.readSnapshot(owner, missing);
    const before = f.rows(),
      physical = fingerprint(f.path),
      writes = changes(f.store);
    let publications = 0;
    for (let i = 0; i < 64; i++) {
      assert.deepEqual(f.store.readSnapshot(owner, missing), empty);
      assert.deepEqual(f.store.snapshot(owner, missing), empty);
      f.store.guardHead(owner, missing, empty.epoch, 0, () => {
        publications++;
      });
      assert.equal(f.store.duplicate(owner, missing, randomUUID()), null);
      assert.deepEqual(f.store.readSummary(owner, report, policy), value);
      assert.deepEqual(f.rows(), before);
      assert.deepEqual(fingerprint(f.path), physical);
    }
    assert.equal(publications, 64);
    assert.equal(empty.revision, 0);
    assert.deepEqual(
      changes(f.store),
      writes,
      'inspect the real writer connection, not an observer change counter',
    );
    assert.equal((f.db.prepare('SELECT count(*) n FROM history_head').get() as { n: number }).n, 0);
    f.reopen();
    assert.deepEqual(f.store.readSnapshot(owner, missing), empty);
    assert.deepEqual(f.store.readSummary(owner, report, policy), value);
    assert.deepEqual(f.rows(), before);
    assert.deepEqual(fingerprint(f.path), physical);
    assert.equal(f.db.pragma('user_version', { simple: true }), 5);
    assert.deepEqual(
      changes(f.store),
      { n: 0 },
      'opening and reading cannot recover or rewrite retained records',
    );
  } finally {
    f.close();
  }
});

type Message = { ready?: boolean; result?: string; denied?: boolean; status?: number; code?: string };
function message(child: ChildProcess): Promise<Message> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer);
      child.off('message', received);
      child.off('exit', exited);
      child.off('error', failed);
    };
    const received = (value: Message) => {
      cleanup();
      resolve(value);
    };
    const exited = () => {
      cleanup();
      reject(new Error('capacity contender exited before its bounded result'));
    };
    const failed = (error: Error) => {
      cleanup();
      reject(error);
    };
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('capacity contender IPC timeout'));
    }, 10000);
    child.once('message', received);
    child.once('exit', exited);
    child.once('error', failed);
  });
}

async function stop(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode !== null) {
    return;
  }

  const exited = once(child, 'exit');
  child.kill('SIGKILL');
  await exited;
}

for (const competition of ['owner-count', 'global-bytes', 'same-scope'] as const) {
  test(
    `completion current capacity two-process ${competition}: one winner, no eviction, reopen preserves all prior rows`,
    { timeout: 30000 },
    async () => {
      const f = fixture(),
        children: ChildProcess[] = [];
      try {
        // Characterize the pre-existing source; this does not approve its policy/spec reconciliation.
        assert.equal(HISTORY_OWNER_CAPACITY.summaries, 8);
        assert.equal(HISTORY_OWNER_CAPACITY.summaryBytes, 557056);
        assert.equal(SUMMARY_STORAGE.bytes, 2097152);
        assert.equal(HISTORY.dbBytes, 8388608);
        f.store.writeSummary(foreign, report, policy, value);
        const foreignScope = hashValue([foreign, report.scanId]);
        const foreignRow = f.db
          .prepare('SELECT length(CAST(content AS BLOB)) bytes FROM llm_summary WHERE scope=?')
          .get(foreignScope) as { bytes: number };
        assert.ok(foreignRow.bytes < SUMMARY_STORAGE.bytes - 30 * SUMMARY_STORAGE.entryBytes);
        const occupied = competition === 'owner-count' ? 7 : competition === 'global-bytes' ? 29 : 0;
        for (let i = 0; i < occupied; i++) {
          const subject = competition === 'global-bytes' ? (i + 16).toString(16).padStart(32, '0') : owner;
          f.store.reserveSummary(subject, randomUUID(), Date.now() + 60000);
        }
        const before = f.rows(),
          sharedScan = randomUUID();
        for (let i = 0; i < 2; i++) {
          // Reuse only the existing reserve worker; its reserve branch opens this
          // fresh temp store and never initializes/migrates a DB or opens quota.
          const child = fork(
            new URL('./reservation-v5-batch26-process.fixture.ts', import.meta.url),
            [f.path, join(f.directory, 'unused-quota.sqlite')],
            { execArgv: ['--import', 'tsx'], stdio: ['ignore', 'ignore', 'inherit', 'ipc'] },
          );
          children.push(child);
          assert.equal((await message(child)).ready, true);
        }
        const commands = children.map((_, index) => ({
          action: 'reserve',
          owner: competition === 'global-bytes' ? (index ? 'e' : 'f').repeat(32) : owner,
          scanId: competition === 'same-scope' ? sharedScan : randomUUID(),
        }));
        const responses = children.map(message);
        children.forEach((child, index) => child.send(commands[index]));
        const results = await Promise.all(responses);
        assert.equal(results.filter((result) => typeof result.result === 'string').length, 1);
        assert.equal(
          results.filter(
            (result) =>
              result.denied &&
              result.status === 409 &&
              result.code ===
                (competition === 'same-scope' ? 'LLM_HISTORY_CONFLICT' : 'LLM_HISTORY_CAPACITY'),
          ).length,
          1,
        );
        const after = f.rows();
        assert.deepEqual(after.slice(0, 3), before.slice(0, 3));
        assert.equal(after[3].length, before[3].length + 1);
        for (const row of before[3]) {
          assert.ok(
            after[3].some((current) => JSON.stringify(current) === JSON.stringify(row)),
            'every prior rowid/content/hash must survive',
          );
        }
        const totals = f.db
          .prepare('SELECT count(*) entries,sum(length(CAST(content AS BLOB))) bytes FROM llm_summary')
          .get() as { entries: number; bytes: number };
        assert.ok(totals.entries <= SUMMARY_STORAGE.entries);
        assert.ok(totals.bytes <= SUMMARY_STORAGE.bytes);

        if (competition === 'owner-count') {
          const ownBytes = f.db
            .prepare('SELECT sum(length(CAST(content AS BLOB))) bytes FROM llm_summary WHERE scope<>?')
            .get(foreignScope) as { bytes: number };
          assert.equal(ownBytes.bytes, 557056);
        }

        await Promise.all(children.map(stop));
        f.reopen();
        assert.deepEqual(f.rows(), after);
        assert.deepEqual(f.store.readSummary(foreign, report, policy), value);
        const winner = results.findIndex((result) => result.result !== undefined),
          command = commands[winner];
        f.store.guardSummaryReservation(command.owner, command.scanId, results[winner].result!, () => {});
        assert.equal(
          existsSync(join(f.directory, 'unused-quota.sqlite')),
          false,
          'reserve contenders never open quota or dispatch a provider',
        );
        assert.equal(f.db.pragma('user_version', { simple: true }), 5);
      } finally {
        await Promise.all(children.map(stop));
        f.close();
      }
    },
  );
}
