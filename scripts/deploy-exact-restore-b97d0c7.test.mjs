import test from 'node:test';
import assert from 'node:assert/strict';
import { ATTEMPT, qualifyRestoreJournal, restoreExactOld } from './deploy-exact-restore-b97d0c7.mjs';

const journal = (code) => Buffer.from(JSON.stringify({ seq: 1, state: 'submitted', code }) + '\n');
function fixture() {
  const evidence = {
    attempt: ATTEMPT,
    fenced: false,
    snapshots: false,
    migration: false,
    newStart: false,
    candidates: Array.from({ length: 6 }, (_, i) => ({
      role: `candidate-${i}`,
      image: 'sha256:' + 'a'.repeat(64),
    })),
    old: Object.fromEntries(
      ['api', 'worker', 'web'].map((role, i) => [
        role,
        { id: String(i + 1).repeat(64), image: 'sha256:' + 'b'.repeat(64) },
      ]),
    ),
    journal: journal('RETAINED_IMAGE_INSPECT_FAILED'),
  };
  const calls = [],
    records = new Set();
  const ops = {
    async verify(selected, started) {
      calls.push(['verify', [...started]]);
      assert.equal(selected.attempt, ATTEMPT);
    },
    async record(name) {
      assert.ok(!records.has(name));
      records.add(name);
      calls.push(['record', name]);
    },
    async startExact(id) {
      calls.push(['start', id]);
    },
    async ready(role, id) {
      calls.push(['ready', role, id]);
    },
  };
  const supervisor = () => ({
    verify() {
      calls.push(['lease']);
    },
  });

  return { evidence, calls, records, ops, supervisor };
}

const run = (f) => restoreExactOld({ root: '/synthetic-only', ...f });

test('exact pending read-only tail only; no synthetic settlement', () => {
  const bytes = journal('RETAINED_IMAGE_INSPECT_FAILED'),
    before = Buffer.from(bytes);
  assert.equal(qualifyRestoreJournal(bytes).pendingReadOnly, true);
  assert.deepEqual(bytes, before);
  for (const code of ['START_FAILED', 'STOP_FAILED', 'IMAGE_INSPECT_FAILED']) {
    assert.throws(() => qualifyRestoreJournal(journal(code)));
  }
  assert.throws(() => qualifyRestoreJournal(Buffer.from(bytes.toString().trimEnd())));
  const prefix =
    JSON.stringify({ seq: 1, state: 'submitted', code: 'STOP_FAILED' }) +
    '\n' +
    JSON.stringify({ seq: 1, state: 'settled', exit: 0 }) +
    '\n';
  assert.equal(
    qualifyRestoreJournal(
      Buffer.from(
        prefix + JSON.stringify({ seq: 2, state: 'submitted', code: 'RETAINED_IMAGE_INSPECT_FAILED' }) + '\n',
      ),
    ).pendingSequence,
    2,
  );
});

test('only three exact old starts with durable intent and retained maintenance hold', async () => {
  const f = fixture(),
    result = await run(f);
  assert.deepEqual(
    f.calls.filter((c) => c[0] === 'start').map((c) => c[1]),
    ['1'.repeat(64), '2'.repeat(64), '3'.repeat(64)],
  );
  for (const role of ['api', 'worker', 'web']) {
    const intent = f.calls.findIndex((c) => c[0] === 'record' && c[1] === `start-${role}-intent.json`);
    const start = f.calls.findIndex((c) => c[0] === 'start' && c[1] === f.evidence.old[role].id);
    assert.ok(intent < start);
  }
  assert.equal(result.lockRetained, true);
  assert.equal(result.databaseRollback, false);
  assert.ok(!f.records.has('complete.json'));
});

for (const field of ['fenced', 'snapshots', 'migration', 'newStart']) {
  test(`reject ${field} before lease or writes`, async () => {
    const f = fixture();
    f.evidence[field] = true;
    await assert.rejects(run(f));
    assert.deepEqual(f.calls, []);
  });
}

test('wrong attempt, partial IDs and duplicate old identities fail closed', async () => {
  for (const mutate of [
    (f) => {
      f.evidence.attempt = '0'.repeat(32);
    },
    (f) => {
      f.evidence.old.api.id = '123';
    },
    (f) => {
      f.evidence.old.web.id = f.evidence.old.api.id;
    },
  ]) {
    const f = fixture();
    mutate(f);
    await assert.rejects(run(f));
    assert.deepEqual(f.calls, []);
  }
});

test('busy supervisor refuses before coordinator I/O', async () => {
  const f = fixture();
  f.supervisor = () => {
    throw Error('busy');
  };
  await assert.rejects(run(f), /busy/);
  assert.deepEqual(f.calls, []);
});

test('ambiguous start stops once without retry, compensation or terminal receipt', async () => {
  const f = fixture();
  f.ops.startExact = async (id) => {
    f.calls.push(['start', id]);
    throw Error('timeout');
  };
  await assert.rejects(run(f), /timeout/);
  assert.equal(f.calls.filter((c) => c[0] === 'start').length, 1);
  assert.ok(!f.records.has('restored.json'));
});

test('failed intent persistence prevents every start', async () => {
  const f = fixture(),
    record = f.ops.record;
  f.ops.record = async (name) => {
    if (name.includes('intent')) {
      throw Error('disk');
    }

    await record(name);
  };
  await assert.rejects(run(f), /disk/);
  assert.ok(!f.calls.some((c) => c[0] === 'start'));
});

test('boundary drift after intent prevents start', async () => {
  const f = fixture();
  f.ops.verify = async () => {
    if (f.records.has('start-api-intent.json')) {
      throw Error('drift');
    }
  };
  await assert.rejects(run(f), /drift/);
  assert.ok(!f.calls.some((c) => c[0] === 'start'));
});

test('caller changes cannot retarget copied IDs', async () => {
  const f = fixture(),
    record = f.ops.record;
  f.ops.record = async (name) => {
    f.evidence.old.api.id = 'f'.repeat(64);
    await record(name);
  };
  await run(f);
  assert.equal(f.calls.find((c) => c[0] === 'start')[1], '1'.repeat(64));
});
