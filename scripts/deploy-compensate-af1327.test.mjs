// AF1327 compensation-only regressions: real coordinator/SQLite/lease, fake engine/HTTP.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';
import { compensationFixture, DB, read, hashes, peers, sha } from './deploy-compensate-af1327-fixture.mjs';
import {
  qualifyAf1327CompensationEvidence,
  COMPENSATION_AF1327_CHILD as CHILD,
  COMPENSATION_AF1327_GUARD as GUARD,
  AF1327_COMPENSATION_WORKER_PROGRAM,
} from './deploy-compensate-af1327.mjs';
import {
  parseCompensationAf1327,
  compensationAf1327Main,
  superviseCompensationAf1327,
} from './deploy-compensate-af1327-cli.mjs';
import { EXACT_FORWARD_AF1327, FORWARD_AF1327_CHILD } from './deploy-forward-af1327.mjs';
import { AF1327_READY_PROGRAM } from './deploy-af1327-observe-ready.mjs';
import { captureBuildHistory, evidenceIndex } from './deploy-adapter.mjs';
import { completionReferences } from './deploy-reference-custody.mjs';
import { readEngineJournal } from './deploy-authority.mjs';
import { acquireLock } from './public-image-stand.mjs';
import { createPublicCveBridge } from './public-cve-bridge.mjs';
import * as llm from './public-llm-stand.mjs';

const childPath = (s) => join(s.original, CHILD);
const archivePath = (s) => join(s.f.stand, 'exact-recovery-compensations', 'adapter-exact-old-' + s.audit);
const startCalls = (s, offset = 0) =>
  s.calls
    .slice(offset)
    .filter(
      (args) =>
        args[0] === 'container' &&
        args[1] === 'start' &&
        [s.current.api.Id, s.current.web.Id].includes(args[2]),
    );
const mutation = (args) =>
  args[0] === 'create' ||
  args[0] === 'build' ||
  (args[0] === 'compose' && args.includes('up')) ||
  (args[0] === 'container' && ['start', 'stop', 'rm', 'restart'].includes(args[1])) ||
  (['image', 'network', 'volume'].includes(args[0]) && !['inspect', 'ls'].includes(args[1]));
async function checked(s) {
  return s.compensation.prepareAf1327Compensation(s.options());
}

async function applied(s, extra = {}) {
  const plan = await checked(s);
  s.f.acquireSupervisor();

  return s.compensation.prepareAf1327Compensation(
    s.options({ apply: true, review: plan.summary.review, ackDegradedOld: true, ...extra }),
  );
}

function assertHeld(s) {
  assert.throws(() => acquireLock(s.root), /locked\/HOLD/);
  assert.ok(fs.existsSync(join(s.f.stand, '.operation.lock')) || fs.existsSync(join(s.f.stand, GUARD)));
}

const pendingRows = (directory) =>
  fs
    .readFileSync(join(directory, 'engine.jsonl'), 'utf8')
    .trimEnd()
    .split('\n')
    .map((line) => JSON.parse(line))
    .filter((row) => row.state === 'submitted');
function evidence(s) {
  const get = (name) => read(join(s.original, name));

  return {
    intent: get('intent.json'),
    recovery: get('recovery.json'),
    built: get('built.json'),
    qualification: get('qualification.json'),
    baseline: get('snapshot-fenced.json'),
    custody: get('reference-custody.json'),
    adoption: get(FORWARD_AF1327_CHILD + '/adoption.json'),
    originalJournal: fs.readFileSync(join(s.original, 'engine.jsonl'), 'utf8'),
    childJournal: fs.readFileSync(join(s.forward, 'engine.jsonl'), 'utf8'),
    childFailure: get(FORWARD_AF1327_CHILD + '/failure.json'),
  };
}

test('exact compensation CLI is inert, has no caller-selected route/override, and sanitizes failures', async () => {
  assert.deepEqual(parseCompensationAf1327([]), { help: true });
  assert.deepEqual(parseCompensationAf1327(['check', '--audit', EXACT_FORWARD_AF1327.audit]), {
    apply: false,
    audit: EXACT_FORWARD_AF1327.audit,
  });
  assert.equal(
    parseCompensationAf1327([
      'apply',
      '--audit',
      EXACT_FORWARD_AF1327.audit,
      '--review',
      'a'.repeat(64),
      '--ack-degraded-old',
    ]).ackDegradedOld,
    true,
  );
  for (const args of [
    ['check'],
    ['check', '--audit', '0'.repeat(32)],
    ['apply', '--audit', EXACT_FORWARD_AF1327.audit],
    ['check', '--audit', EXACT_FORWARD_AF1327.audit, '--review', 'a'.repeat(64)],
    ['apply', '--audit', EXACT_FORWARD_AF1327.audit, '--review', 'a'.repeat(64)],
    ['check', '--audit', EXACT_FORWARD_AF1327.audit, '--worker-ready'],
    ['check', '--audit', EXACT_FORWARD_AF1327.audit, '--root', '/elsewhere'],
  ]) {
    assert.throws(() => parseCompensationAf1327(args));
  }
  const logs = [];
  assert.equal(
    await compensationAf1327Main([], { prepare: () => assert.fail('inert help'), log: (s) => logs.push(s) }),
    0,
  );
  assert.equal(
    await compensationAf1327Main(['check'], {
      prepare: () => assert.fail('inert usage'),
      log: (s) => logs.push(s),
    }),
    1,
  );
  assert.equal(
    await compensationAf1327Main(['check', '--audit', EXACT_FORWARD_AF1327.audit], {
      prepare: () => {
        throw Error('PRIVATE_CANARY');
      },
      log: (s) => logs.push(s),
    }),
    1,
  );
  assert.equal(logs.join('').includes('PRIVATE_CANARY'), false);
  assert.equal(JSON.parse(logs.at(-1)).hold, true);
  let launched;
  assert.equal(
    await superviseCompensationAf1327('/synthetic', ['apply'], {
      spawnChild: (...args) => {
        launched = args;
        const child = new EventEmitter();
        queueMicrotask(() => child.emit('exit', 0, null));

        return child;
      },
    }),
    0,
  );
  assert.equal(launched[1][7], 'recover');
  assert.ok(launched[1][6].endsWith('/deploy-compensate-af1327-cli.mjs'));
});

test('degraded route keeps resource/core predicates without pretending that CVE preflight passed', () => {
  assert.ok(AF1327_COMPENSATION_WORKER_PROGRAM.includes('publicResourceEnvelope'));
  assert.ok(AF1327_COMPENSATION_WORKER_PROGRAM.includes('chainReady'));
  assert.equal(AF1327_COMPENSATION_WORKER_PROGRAM.includes('preflightVulnDbBundle'), false);
  assert.equal(AF1327_COMPENSATION_WORKER_PROGRAM.includes('"ready":true'), false);
  assert.throws(() => qualifyAf1327CompensationEvidence({}));
});

test(
  'positive genuine expired incident restores exact OLD API → four-store equality → OLD web LAST → degraded custody completion → guard-last archive',
  { timeout: 360000 },
  async (t) => {
    const s = await compensationFixture(t),
      before = hashes(s.original),
      offset = s.calls.length,
      eventOffset = s.f.events.length,
      httpOffset = s.httpCalls.length;
    const owner = fs.readFileSync(join(s.f.stand, '.operation.lock/deploy-adapter-owner.json'));
    const lock = fs.lstatSync(join(s.f.stand, '.operation.lock'));
    assert.equal(
      pendingRows(s.forward).at(-1).seq,
      19,
      'genuine forward transport produced the exact failed-child stage',
    );
    const pure = s.compensation.qualifyAf1327CompensationEvidence(evidence(s));
    assert.equal(pure.journal.pending.readOnly, true);
    assert.equal(pure.failedChild.pending.settlementUnknown, true);
    const plan = await checked(s);
    assert.equal(plan.summary.eligible, true);
    assert.equal(plan.summary.lifecycle, false);
    assert.equal(plan.summary.cveReady, false);
    assert.equal(plan.summary.globalReadOnly, false);
    assert.equal(plan.summary.payloadIntegrityComplete, false);
    assert.equal(plan.summary.degradedReason, 'DB_EXPIRED');
    assert.equal(
      s.calls.slice(offset).some(mutation),
      false,
      'check cannot stage helpers or start processes',
    );
    assert.deepEqual(hashes(s.original), before);
    assertHeld(s);
    const phases = [];
    let guardInode;
    s.f.acquireSupervisor();
    const executor = await s.compensation.prepareAf1327Compensation(
      s.options({
        apply: true,
        review: plan.summary.review,
        ackDegradedOld: true,
        checkpoint: async (phase) => {
          phases.push(phase);

          if (phase === 'before-api-equality') {
            assert.equal(startCalls(s, offset).length, 0);
          }

          if (phase === 'api-start-submitted') {
            assert.equal(read(join(childPath(s), 'start-api-submission.json')).id, s.current.api.Id);
            assert.equal(startCalls(s, offset).length, 0);
          }

          if (phase === 'after-api-equality') {
            assert.equal(read(join(childPath(s), 'preservation.json')).allFourStores, true);
            assert.deepEqual(
              startCalls(s, offset).map((args) => args[2]),
              [s.current.api.Id],
            );
          }

          if (phase === 'terminal-guard-created') {
            guardInode = fs.lstatSync(join(s.f.stand, GUARD)).ino;
          }

          if (
            [
              'terminal-guard-created',
              'completion-written',
              'operation-archived',
              'before-guard-archive',
            ].includes(phase)
          ) {
            assertHeld(s);
          }

          if (phase === 'operation-archived') {
            assert.equal(fs.existsSync(join(s.f.stand, '.operation.lock')), false);
            assert.equal(fs.lstatSync(join(s.original, 'operation.lock')).ino, lock.ino);
            assert.ok(fs.existsSync(join(s.f.stand, GUARD)));
          }
        },
      }),
    );
    const result = await executor.execute();
    assert.equal(result.outcome, 'old-restored-terminalized');
    assert.equal(result.subtype, 'CVE_EXPIRED_DEGRADED');
    assert.equal(result.siteServing, true);
    assert.equal(result.cveReady, false);
    assert.equal(result.globalReadOnly, false);
    assert.equal(result.payloadIntegrityComplete, false);
    assert.equal(result.publication, false);
    assert.equal(result.hold, false);
    assert.equal(result.restartWorker, false);
    assert.equal(result.replaceGateway, false);
    assert.deepEqual(
      startCalls(s, offset).map((args) => args[2]),
      [s.current.api.Id, s.current.web.Id],
    );
    const events = s.f.events.slice(eventOffset);
    assert.deepEqual(
      events.filter((event) => event.startsWith('snapshot:')),
      ['snapshot:fenced', 'snapshot:before-api', 'snapshot:after-api'],
    );
    assert.ok(events.indexOf('snapshot:before-api') < events.indexOf('start:api'));
    assert.ok(events.indexOf('start:api') < events.indexOf('snapshot:after-api'));
    assert.ok(events.indexOf('snapshot:after-api') < events.indexOf('start:web'));
    assert.equal(
      events.some(
        (event) =>
          event.startsWith('up:') ||
          event.startsWith('build:') ||
          event === 'start:worker' ||
          event.startsWith('migration:'),
      ),
      false,
    );
    const after = peers(s.f);
    for (const name of Object.keys(s.current).filter((name) => !['api', 'web'].includes(name))) {
      assert.deepEqual(after[name], s.current[name], name + ' unchanged');
    }
    for (const name of ['api', 'web']) {
      assert.equal(after[name].Id, s.current[name].Id);
      assert.equal(after[name].Image, s.current[name].Image);
      assert.notEqual(after[name].State.StartedAt, s.current[name].State.StartedAt);
    }
    for (const args of s.calls.slice(offset).filter((args) => args[0] === 'create')) {
      assert.ok(args.includes(s.current.api.Image), 'copy helpers use pinned OLD API, not candidate');
    }
    s.f.verifyStores();
    s.inspectPreserved();
    assert.deepEqual(fs.readFileSync(join(s.original, 'operation.lock/deploy-adapter-owner.json')), owner);
    assert.equal(fs.lstatSync(join(archivePath(s), 'operation.lock')).ino, guardInode);
    assert.equal(fs.existsSync(join(s.f.stand, GUARD)), false);
    assert.equal(s.f.locked(), false);
    const complete = read(join(s.original, 'complete.json'));
    assert.equal(complete.outcome, 'old-restored');
    assert.equal(complete.nonce, s.audit);
    assert.deepEqual(complete.evidence, evidenceIndex(s.original));
    const refs = completionReferences(complete, s.audit);
    assert.equal(refs.borrowed.length, 2);
    assert.equal(refs.owned.length, 2);
    assert.equal(
      complete.evidence.some((row) => row.path === FORWARD_AF1327_CHILD + '/failure.json'),
      true,
    );
    const history = captureBuildHistory(s.root, null, []);
    history.verify();
    assert.equal(history.completions.length, 2);
    assert.ok(
      history.completions.some((row) => row.nonce === s.audit && row.record.outcome === 'old-restored'),
    );
    assert.throws(() => readEngineJournal(join(s.original, 'engine.jsonl')));
    assert.throws(() => readEngineJournal(join(s.forward, 'engine.jsonl')));
    assert.equal(read(join(childPath(s), 'degraded-availability.json')).operatorNewScans, false);
    assert.equal(read(join(childPath(s), 'degraded-availability.json')).operatorProviderCalls, false);
    assert.ok(
      s.httpCalls
        .slice(httpOffset)
        .every((row) => row.method === 'GET' && ['/', '/api/v1/auth/me'].includes(row.path)),
    );
    assert.ok(phases.indexOf('completion-written') < phases.indexOf('operation-archived'));
    assert.equal(phases.at(-1), 'guard-archived');
    const bridge = createPublicCveBridge({ Database: DB });
    bridge.assertCompatible(s.root);
    const next = bridge.acquireLock(s.root);
    next.verify();
    const reservation = bridge.preflightPreservation({
      root: s.root,
      lock: next,
      runtime: { selection: llm.readPublicLlmBinding(s.root), llm },
    });
    reservation.verify();
    next.release();
    const cv = s.runtime.execute(AF1327_READY_PROGRAM);
    assert.equal(cv.status, 1);
    assert.equal(cv.stdout, '');
    assert.match(cv.stderr, /Vulnerability DB bundle preflight failed/);
    const visible = fs
      .readdirSync(childPath(s))
      .filter((name) => name.endsWith('.json'))
      .map((name) => fs.readFileSync(join(childPath(s), name), 'utf8'))
      .join('');
    const secret = s.frozenPublications['scan-jwt'].toString();
    assert.equal(visible.includes(secret), false);
    assert.equal(visible.includes(sha(secret)), false);
    const replay = s.calls.length;
    await assert.rejects(checked(s));
    assert.equal(s.calls.length, replay);
  },
);

async function changedFile(path, change, work) {
  const bytes = fs.readFileSync(path);
  fs.writeFileSync(path, change(bytes));
  try {
    await work();
  } finally {
    fs.writeFileSync(path, bytes);
  }
}

function writeStore(s, kind) {
  const db = new DB(s.f.paths[kind]);
  try {
    if (kind === 'history') {
      assert.equal(db.prepare('UPDATE llm_summary SET rowid=18 WHERE rowid=17').run().changes, 1);
    } else {
      assert.equal(db.prepare("UPDATE deploy_test_evidence SET value=X'ff00aa'").run().changes, 1);
    }
  } finally {
    db.close();
  }

  return fs.readFileSync(s.f.paths[kind]);
}

function assertNoTerminalization(s) {
  assert.equal(fs.existsSync(join(s.original, 'complete.json')), false);
  assert.equal(fs.existsSync(join(s.original, 'operation.lock')), false);
  assertHeld(s);
}

function assertUnchangedPeers(s) {
  const current = peers(s.f);
  for (const name of Object.keys(s.current).filter((name) => !['api', 'web'].includes(name))) {
    assert.deepEqual(current[name], s.current[name], name);
  }
}

// One genuine incident is reused only across read-only refusals; every mutation is restored
// before the next check. The owner is tested last because its original ctime is authority.
test(
  'negative authority matrix refuses wrong incident, journal, source, JWT, pins, epoch, topology, helper and review without lifecycle',
  { timeout: 240000 },
  async (t) => {
    const s = await compensationFixture(t),
      offset = s.calls.length;
    const pure = s.compensation.qualifyAf1327CompensationEvidence;
    const parserCases = [
      [
        'wrong nonce',
        (v) => {
          v.intent.nonce = '0'.repeat(32);
        },
        /COMPENSATION_ORIGINAL_INTENT/,
      ],
      [
        'wrong source',
        (v) => {
          v.intent.source = '0'.repeat(64);
        },
        /COMPENSATION_ORIGINAL_INTENT/,
      ],
      [
        'gateway mutation scope',
        (v) => {
          v.recovery.interruptedServices.push('openai-egress');
        },
        /COMPENSATION_ORIGINAL_SCOPE/,
      ],
      [
        'wrong schema',
        (v) => {
          v.baseline.historyVersion = 4;
        },
        /COMPENSATION_QUALIFICATION/,
      ],
      [
        'custody mismatch',
        (v) => {
          v.custody.old[0].image = 'sha256:' + '0'.repeat(64);
        },
        /COMPENSATION_CUSTODY_BASELINE/,
      ],
      [
        'wrong child review',
        (v) => {
          v.adoption.review = '0'.repeat(64);
        },
        /COMPENSATION_FAILED_CHILD_AUTHORITY/,
      ],
      [
        'wrong child failure',
        (v) => {
          v.childFailure.exitCode = 0;
        },
        /COMPENSATION_CHILD_FAILURE/,
      ],
      [
        'original pending mutation',
        (v) => {
          const rows = v.originalJournal.trimEnd().split('\n').map(JSON.parse);
          rows.at(-1).code = 'START_API_FAILED';
          v.originalJournal = rows.map(JSON.stringify).join('\n') + '\n';
        },
        { message: 'FORWARD_JOURNAL_NOT_READONLY' },
      ],
      [
        'child pending mutation',
        (v) => {
          const rows = v.childJournal.trimEnd().split('\n').map(JSON.parse);
          rows.at(-1).code = 'START_API_FAILED';
          v.childJournal = rows.map(JSON.stringify).join('\n') + '\n';
        },
        /AF1327_CHILD_JOURNAL/,
      ],
      [
        'child settlement invented',
        (v) => {
          v.childJournal += JSON.stringify({ seq: 19, state: 'settled', exit: 0 }) + '\n';
        },
        /AF1327_CHILD_JOURNAL/,
      ],
    ];
    for (const [name, change, error] of parserCases) {
      await t.test(name, () => {
        const value = structuredClone(evidence(s));
        change(value);
        assert.throws(() => pure(value), error);
      });
    }
    const refuse = async (error) => {
      const before = s.calls.length;
      await assert.rejects(checked(s), error);
      assert.equal(s.calls.slice(before).some(mutation), false);
      assertNoTerminalization(s);
      assert.equal(fs.existsSync(childPath(s)), false);
    };
    await t.test('extra original prefix', async () => {
      const path = join(s.original, 'unexpected.json');
      fs.writeFileSync(path, '{}', { mode: 0o600 });
      try {
        await refuse(/COMPENSATION_EXACT_PREFIX/);
      } finally {
        fs.rmSync(path);
      }
    });
    await t.test('extra failed-child prefix', async () => {
      const path = join(s.forward, 'settled.json');
      fs.writeFileSync(path, '{}', { mode: 0o600 });
      try {
        await refuse(/COMPENSATION_EXACT_PREFIX/);
      } finally {
        fs.rmSync(path);
      }
    });
    await t.test('pending publication', async () => {
      const path = join(s.f.stand, '.adapter-pending-synthetic');
      fs.mkdirSync(path, { mode: 0o700 });
      try {
        await refuse(/COMPENSATION_PUBLICATION_PENDING/);
      } finally {
        fs.rmdirSync(path);
      }
    });
    await t.test('wrong protected image pin', async () =>
      changedFile(
        join(s.f.stand, 'compose.images.json'),
        (bytes) => {
          const value = JSON.parse(bytes);
          value.services.api.image = 'sha256:' + '0'.repeat(64);

          return JSON.stringify(value);
        },
        () => refuse(/COMPENSATION_PUBLISHED_PINS/),
      ),
    );
    await t.test('JWT bytes disagree with retained container', async () =>
      changedFile(
        join(s.f.stand, 'scan-jwt'),
        () => 'f'.repeat(96),
        () =>
          refuse({ message: 'Isolated container command, credentials, entrypoint or image identity drift.' }),
      ),
    );
    await t.test('entry source drift', async () =>
      changedFile(
        join(s.root, 'scripts/deploy-core.mjs'),
        (bytes) => Buffer.concat([bytes, Buffer.from('\n// synthetic source drift\n')]),
        () => refuse(/COMPENSATION_ENTRY_SOURCE/),
      ),
    );
    await t.test('backend source drift', async () =>
      changedFile(
        join(s.root, 'server/api/src/auth/auth.controller.ts'),
        (bytes) => Buffer.concat([bytes, Buffer.from('\n// synthetic source drift\n')]),
        () => refuse(/COMPENSATION_(?:SOURCE|BACKEND_SOURCE)/),
      ),
    );
    await t.test('worker epoch drift', async () => {
      const worker = s.f.containers().find((c) => s.f.role(c) === 'worker'),
        old = worker.State.StartedAt;
      worker.State.StartedAt = '2026-11-02T00:00:00.000Z';
      try {
        await refuse(/COMPENSATION_WORKER_EPOCH/);
      } finally {
        worker.State.StartedAt = old;
      }
    });
    await t.test('network policy drift', async () => {
      const network = s.f.networks[0],
        old = network.Internal;
      network.Internal = !old;
      try {
        await refuse(/COMPENSATION_NETWORK_POLICY/);
      } finally {
        network.Internal = old;
      }
    });
    await t.test('foreign project helper', async () => {
      const containers = s.f.containers(),
        foreign = structuredClone(containers[0]);
      foreign.Id = 'e'.repeat(64);
      foreign.Name = '/diplom-public-8081-foreign-helper';
      containers.push(foreign);
      try {
        await refuse(/COMPENSATION_FOREIGN_CONTAINER/);
      } finally {
        containers.splice(containers.indexOf(foreign), 1);
      }
    });
    await t.test('non-CVE chain failure is not excused', async () => {
      s.runtime.controls.coreReady = false;
      try {
        await refuse(/COMPENSATION_WORKER_OPERATIONAL/);
      } finally {
        s.runtime.controls.coreReady = true;
      }
    });
    await t.test('non-CVE resource failure is not excused', async () =>
      changedFile(
        join(s.runtime.root, 'sys/fs/cgroup/memory.max'),
        () => 'max',
        () => refuse(/COMPENSATION_WORKER_OPERATIONAL/),
      ),
    );
    await t.test('fresh CVE is not admitted as the exact expired incident', async () => {
      const old = s.clock.utc;
      s.clock.utc -= 15 * 86400000;
      try {
        await refuse(/COMPENSATION_EXPIRY_ONLY/);
      } finally {
        s.clock.utc = old;
      }
    });
    await t.test('acknowledgement and supervisor are mandatory', async () => {
      await assert.rejects(
        s.compensation.prepareAf1327Compensation(
          s.options({ apply: true, review: '0'.repeat(64), ackDegradedOld: false }),
        ),
        /COMPENSATION_ARGUMENTS/,
      );
      await assert.rejects(
        s.compensation.prepareAf1327Compensation(
          s.options({ apply: true, review: '0'.repeat(64), ackDegradedOld: true }),
        ),
        /supervisor/i,
      );
    });
    await t.test('wrong review token cannot create compensation child', async () => {
      s.f.acquireSupervisor();
      try {
        await assert.rejects(
          s.compensation.prepareAf1327Compensation(
            s.options({ apply: true, review: '0'.repeat(64), ackDegradedOld: true }),
          ),
          /COMPENSATION_REVIEW_MISMATCH/,
        );
      } finally {
        s.f.releaseSupervisor();
      }
      assert.equal(fs.existsSync(childPath(s)), false);
      assertNoTerminalization(s);
    });
    s.inspectPreserved();
    s.f.verifyStores();
    assert.deepEqual(peers(s.f), s.current);
    await t.test('wrong owner cannot be replaced or adopted', async () =>
      changedFile(
        join(s.f.stand, '.operation.lock/deploy-adapter-owner.json'),
        () => JSON.stringify({ version: 2, kind: 'preserving-deployment', nonce: '0'.repeat(32) }),
        () => refuse(/COMPENSATION_OWNER/),
      ),
    );
    assert.equal(s.calls.slice(offset).some(mutation), false);
    assertNoTerminalization(s);
    s.inspectPreserved();
  },
);

test(
  'negative real fresh four-store drift is compared to ORIGINAL fenced data before OLD API starts',
  { timeout: 480000 },
  async (t) => {
    for (const [kind, error] of [
      ['auth', /AUTH_STORE_MISMATCH/],
      ['ledger', { message: 'STORE_MISMATCH' }],
      ['history', /HISTORY_STORE_MISMATCH/],
      ['quota', { message: 'STORE_MISMATCH' }],
    ]) {
      await t.test(kind, async (st) => {
        const s = await compensationFixture(st),
          written = writeStore(s, kind),
          offset = s.calls.length;
        const executor = await applied(s);
        await assert.rejects(executor.execute(), error);
        assert.equal(startCalls(s, offset).length, 0, 'no API/web start after mismatched fresh snapshot');
        assert.deepEqual(fs.readFileSync(s.f.paths[kind]), written, 'no rollback to historical evidence');
        assert.equal(read(join(childPath(s), 'failure.json')).hold, true);
        assert.equal(read(join(childPath(s), 'failure.json')).retry, false);
        assert.deepEqual(peers(s.f), s.current);
        s.inspectPreserved();
        assertNoTerminalization(s);
      });
    }
  },
);

test(
  'negative actual OLD API startup write retains API once, fences web and cannot terminalize or rollback',
  { timeout: 300000 },
  async (t) => {
    const s = await compensationFixture(t),
      offset = s.calls.length,
      written = {};
    let writes = 0;
    s.hooks.afterTransport = (args, result) => {
      if (args[0] === 'container' && args[1] === 'start' && args[2] === s.current.api.Id) {
        writes++;
        for (const kind of ['auth', 'ledger', 'history', 'quota']) {
          written[kind] = writeStore(s, kind);
        }
      }

      return result;
    };
    const executor = await applied(s);
    await assert.rejects(executor.execute(), { message: 'STORE_MISMATCH' });
    assert.equal(writes, 1);
    assert.deepEqual(
      startCalls(s, offset).map((args) => args[2]),
      [s.current.api.Id],
    );
    assert.equal(peers(s.f).api.State.Running, true);
    assert.equal(peers(s.f).web.State.Running, false);
    for (const [kind, bytes] of Object.entries(written)) {
      assert.deepEqual(fs.readFileSync(s.f.paths[kind]), bytes, kind + ' not rolled back');
    }
    assert.equal(fs.existsSync(join(childPath(s), 'preservation.json')), false);
    assertUnchangedPeers(s);
    s.inspectPreserved();
    assertNoTerminalization(s);
  },
);

test(
  'negative ambiguous OLD API start is never retried even when the engine actually started it',
  { timeout: 300000 },
  async (t) => {
    const s = await compensationFixture(t),
      offset = s.calls.length;
    let starts = 0;
    s.hooks.afterTransport = (args, result) => {
      if (args[0] === 'container' && args[1] === 'start' && args[2] === s.current.api.Id) {
        starts++;
        throw Error('SYNTHETIC_LOST_ACK_AFTER_ACTUAL_START');
      }

      return result;
    };
    const executor = await applied(s);
    await assert.rejects(executor.execute(), /COMPENSATION_OLD_API_START/);
    assert.equal(starts, 1);
    assert.deepEqual(
      startCalls(s, offset).map((args) => args[2]),
      [s.current.api.Id],
    );
    assert.equal(peers(s.f).api.State.Running, true);
    assert.equal(peers(s.f).web.State.Running, false);
    assert.equal(fs.existsSync(join(childPath(s), 'start-api-complete.json')), false);
    assert.equal(pendingRows(childPath(s)).at(-1).code, 'COMPENSATION_OLD_API_START');
    assert.throws(() => readEngineJournal(join(childPath(s), 'engine.jsonl')));
    const count = s.calls.length;
    await assert.rejects(executor.execute(), /COMPENSATION_APPLY_REQUIRED/);
    s.f.releaseSupervisor();
    await assert.rejects(checked(s), /COMPENSATION_ALREADY_ATTEMPTED_OR_FOREIGN_GUARD/);
    assert.equal(s.calls.length, count);
    assertUnchangedPeers(s);
    s.f.verifyStores();
    s.inspectPreserved();
    assertNoTerminalization(s);
  },
);

test(
  'negative actual snapshot helper control drift cannot authorize a fresh store proof or OLD start',
  { timeout: 180000 },
  async (t) => {
    const s = await compensationFixture(t),
      offset = s.calls.length;
    let tampered = 0;
    s.hooks.afterTransport = (args, result) => {
      if (
        args[0] === 'container' &&
        args[1] === 'start' &&
        !Object.values(s.current).some((c) => c.Id === args[2])
      ) {
        const helper = s.f.containers().find((c) => c.Id === args[2]);
        assert.ok(helper);
        helper.HostConfig.ReadonlyRootfs = false;
        tampered++;
      }

      return result;
    };
    const executor = await applied(s);
    await assert.rejects(executor.execute(), { message: 'Recovery guard refused; details withheld.' });
    assert.equal(tampered, 1);
    assert.equal(startCalls(s, offset).length, 0);
    assert.equal(fs.existsSync(join(childPath(s), 'fresh-original-equality.json')), false);
    assertUnchangedPeers(s);
    s.f.verifyStores();
    s.inspectPreserved();
    assertNoTerminalization(s);
  },
);

test(
  'negative non-CVE HTTP health failure leaves both restored OLD peers guarded, never completed',
  { timeout: 360000 },
  async (t) => {
    const s = await compensationFixture(t),
      offset = s.calls.length;
    s.hooks.http = (path) => (path === '/' ? 503 : 401);
    const executor = await applied(s);
    await assert.rejects(executor.execute(), /COMPENSATION_HTTP_HEALTH/);
    assert.deepEqual(
      startCalls(s, offset).map((args) => args[2]),
      [s.current.api.Id, s.current.web.Id],
    );
    assert.equal(fs.existsSync(join(childPath(s), 'degraded-availability.json')), false);
    assertUnchangedPeers(s);
    s.f.verifyStores();
    s.inspectPreserved();
    assertNoTerminalization(s);
  },
);

test(
  'archive crash before completion retains BOTH recognized guards without a premature completion',
  { timeout: 360000 },
  async (t) => {
    const s = await compensationFixture(t);
    let guardInode;
    const executor = await applied(s, {
      checkpoint: (phase) => {
        if (phase === 'terminal-guard-created') {
          guardInode = fs.lstatSync(join(s.f.stand, GUARD)).ino;
          assertHeld(s);
          throw Error('SYNTHETIC_GUARD_CREATED_CRASH');
        }
      },
    });
    await assert.rejects(executor.execute(), /SYNTHETIC_GUARD_CREATED_CRASH/);
    assertNoTerminalization(s);
    assert.equal(fs.lstatSync(join(s.f.stand, GUARD)).ino, guardInode);
    assert.equal(fs.existsSync(join(childPath(s), 'compensated.json')), false);
    assertUnchangedPeers(s);
    s.f.verifyStores();
    s.inspectPreserved();
  },
);

test(
  'archive collision after completion/operation rename retains recognized guard; complete.json alone never unlocks',
  { timeout: 360000 },
  async (t) => {
    const s = await compensationFixture(t),
      lockInode = fs.lstatSync(join(s.f.stand, '.operation.lock')).ino;
    let guardInode;
    const executor = await applied(s, {
      checkpoint: (phase) => {
        if (phase === 'terminal-guard-created') {
          guardInode = fs.lstatSync(join(s.f.stand, GUARD)).ino;
        }

        if (phase === 'completion-written') {
          assertHeld(s);
        }

        if (phase === 'before-guard-archive') {
          assertHeld(s);
          fs.mkdirSync(join(archivePath(s), 'operation.lock'), { mode: 0o700 });
        }
      },
    });
    await assert.rejects(executor.execute(), /COMPENSATION_GUARD_ARCHIVE_COLLISION/);
    assert.equal(fs.existsSync(join(s.f.stand, '.operation.lock')), false);
    assertHeld(s);
    assert.equal(fs.lstatSync(join(s.original, 'operation.lock')).ino, lockInode);
    assert.equal(fs.lstatSync(join(s.f.stand, GUARD)).ino, guardInode);
    const complete = read(join(s.original, 'complete.json'));
    assert.equal(complete.outcome, 'old-restored');
    assert.deepEqual(complete.evidence, evidenceIndex(s.original));
    assert.equal(fs.existsSync(join(childPath(s), 'failure.json')), false, 'no post-seal audit append');
    assertUnchangedPeers(s);
    s.f.verifyStores();
    s.inspectPreserved();
  },
);

test(
  'archive late failure AFTER guard rename re-fences the same guard inode and never retries lifecycle',
  { timeout: 360000 },
  async (t) => {
    const s = await compensationFixture(t),
      offset = s.calls.length;
    let guardInode;
    const executor = await applied(s, {
      checkpoint: (phase) => {
        if (phase === 'terminal-guard-created') {
          guardInode = fs.lstatSync(join(s.f.stand, GUARD)).ino;
        }

        if (phase === 'guard-archived') {
          assert.equal(fs.existsSync(join(s.f.stand, GUARD)), false);
          assert.equal(fs.lstatSync(join(archivePath(s), 'operation.lock')).ino, guardInode);
          throw Error('SYNTHETIC_POST_RENAME_CRASH');
        }
      },
    });
    await assert.rejects(executor.execute(), /SYNTHETIC_POST_RENAME_CRASH/);
    assertHeld(s);
    assert.equal(fs.lstatSync(join(s.f.stand, GUARD)).ino, guardInode);
    assert.equal(fs.existsSync(join(archivePath(s), 'operation.lock')), false);
    assert.deepEqual(
      startCalls(s, offset).map((args) => args[2]),
      [s.current.api.Id, s.current.web.Id],
    );
    assert.deepEqual(read(join(s.original, 'complete.json')).evidence, evidenceIndex(s.original));
    assert.equal(fs.existsSync(join(childPath(s), 'failure.json')), false);
    assertUnchangedPeers(s);
    s.f.verifyStores();
    s.inspectPreserved();
  },
);

test(
  'admission actual PublicImageScansService rejects signed expired vuln before inspection, resolution or enqueue, without claiming global read-only',
  { timeout: 120000 },
  async (t) => {
    const s = await compensationFixture(t),
      offset = s.calls.length;
    const result = s.runtime.execute(
      `
    import 'reflect-metadata';import assert from 'node:assert/strict';
    import {ScanLedger} from './src/ledger/ledger.ts';
    import {PublicImageScansService} from './src/scans/public-image-scans.service.ts';
    import {chainReady} from './src/scans/scan-readiness.ts';
    import {preflightVulnDbBundle} from './src/worker/vuln-db-bundle.ts';
    import {localDbTrustAnchorFromEnv,readDbTrustPublicKey} from './src/worker/vuln-db-trust.ts';
    assert.equal(await chainReady(),true,'independent process/egress readiness really passes');
    const anchor=localDbTrustAnchorFromEnv();
    await assert.rejects(preflightVulnDbBundle({directory:process.env.SCAN_VULN_RELEASE_DIR,trustedPublicKeyPem:readDbTrustPublicKey(anchor),expectedSigner:'local-db-operator-v1',expectedSource:'ghcr.io/aquasecurity/trivy-db@'+process.env.SCAN_VULN_MANIFEST_DIGEST,expectedSchemaVersion:2,expectedManifestDigest:process.env.SCAN_VULN_MANIFEST_DIGEST,expectedArtifactSha256:process.env.SCAN_VULN_ARTIFACT_SHA256}),/Vulnerability DB bundle preflight failed/);
    const ledger=new ScanLedger(':memory:');let inspections=0,resolutions=0,enqueues=0;
    const original=ledger.enqueue.bind(ledger);ledger.enqueue=(...args)=>{enqueues++;return original(...args);};
    const service=new PublicImageScansService({ledger},{resolvePublicAlpine(){resolutions++;assert.fail('no registry resolution');}},async()=>{inspections++;assert.fail('no image inspection');},anchor);
    const identity={subject:'synthetic-expired-cve-owner',scope:['scan:create']};
    const request={imageReference:'registry-1.docker.io/example/app:stable',scope:'image',checks:['vuln'],idempotencyKey:'synthetic-expired-cve'};
    try{
      const eligibility=await service.eligibility(identity,{imageReference:request.imageReference,checks:request.checks});
      assert.equal(eligibility.eligible,false);assert.equal(eligibility.reason,'DB_UNAVAILABLE');
      await assert.rejects(service.create(identity,request),error=>error.getStatus()===503&&error.getResponse().errorCode==='SCANNER_UNAVAILABLE');
      assert.equal(inspections,0);assert.equal(resolutions,0);assert.equal(enqueues,0);assert.equal(ledger.pending().length,0);
      console.log(JSON.stringify({eligibility:eligibility.reason,status:503,inspections,resolutions,enqueues,pending:0,globalReadOnly:false}));
    }finally{ledger.close();}
  `,
      { SCAN_VULN_RELEASE_DIR: '/opt/release' },
    );
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, '');
    assert.deepEqual(JSON.parse(result.stdout), {
      eligibility: 'DB_UNAVAILABLE',
      status: 503,
      inspections: 0,
      resolutions: 0,
      enqueues: 0,
      pending: 0,
      globalReadOnly: false,
    });
    assert.ok(
      result.trace.opens.filter((path) => path === '/opt/release/descriptor.sig').length >= 3,
      'direct preflight, eligibility and create all enter actual authenticated preflight',
    );
    assert.equal(
      s.calls.length,
      offset,
      'this isolated service gate is NOT a request made by the recovery wrapper',
    );
    s.f.verifyStores();
    s.inspectPreserved();
    assertNoTerminalization(s);
  },
);
