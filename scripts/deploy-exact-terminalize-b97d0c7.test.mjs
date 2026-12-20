import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';
import { createHash } from 'node:crypto';
import { restoredFixture, SYNTHETIC_JWT } from './deploy-exact-terminalize-b97d0c7-fixture.mjs';
import {
  prepareExactTerminalization,
  parseTerminalArgs,
  superviseTerminalization,
  main,
  GUARD,
  RECOVERY_DIR,
  RECOVERY_REVIEW,
} from './deploy-exact-terminalize-b97d0c7.mjs';
import { ATTEMPT } from './deploy-exact-restore-b97d0c7.mjs';
import { captureBuildHistory, evidenceIndex } from './deploy-adapter.mjs';
import { completionReferences } from './deploy-reference-custody.mjs';
import { readEngineJournal } from './deploy-authority.mjs';
import { acquireLock } from './public-image-stand.mjs';

const read = (path) => JSON.parse(fs.readFileSync(path, 'utf8'));
const archivePath = (f) => join(f.state, 'exact-recovery-compensations', 'adapter-exact-old-' + ATTEMPT);
const prepareApply = async (f, extra = {}) => {
  const plan = await prepareExactTerminalization({ ...f.options, ...extra });

  return prepareExactTerminalization({ ...f.options, ...extra, apply: true, review: plan.summary.review });
};
const noLifecycle = (f) =>
  assert.ok(
    f.calls.every((a) => !['start', 'stop', 'rm', 'create', 'restart', 'build', 'compose'].includes(a[1])),
    'terminalizer must not dispatch container lifecycle',
  );

test('terminalizes actual-format synthetic recovery via compatible v3 completion and TWO exact inode-preserving renames', async (t) => {
  const f = await restoredFixture(t),
    journal = fs.readFileSync(join(f.audit, 'engine.jsonl'));
  const owner = fs.readFileSync(join(f.lock, 'deploy-adapter-owner.json')),
    lockInode = fs.lstatSync(f.lock).ino;
  const recoveryNames = fs.readdirSync(join(f.audit, RECOVERY_DIR)).sort();
  const before = fs.readdirSync(f.audit).sort();
  const plan = await prepareExactTerminalization(f.options);
  assert.equal(plan.summary.outcome, 'terminalization-eligible-held');
  assert.equal(plan.summary.ownedReferences, 6);
  assert.equal(plan.summary.borrowedReferences, 6);
  assert.deepEqual(fs.readdirSync(f.audit).sort(), before);
  assert.ok(!fs.existsSync(join(f.state, GUARD)));
  await assert.rejects(plan.execute(), /APPLY_REQUIRED/);
  let secondaryInode;
  const applied = await prepareExactTerminalization({
    ...f.options,
    apply: true,
    review: plan.summary.review,
    checkpoint: (phase) => {
      if (phase === 'guard-created') {
        secondaryInode = fs.lstatSync(join(f.state, GUARD)).ino;
      }
    },
  });
  const result = await applied.execute();
  assert.equal(result.outcome, 'old-restored-terminalized');
  assert.equal(result.lockRetained, false);
  assert.ok(!fs.existsSync(f.lock));
  assert.ok(!fs.existsSync(join(f.state, GUARD)));
  assert.equal(fs.lstatSync(join(f.audit, 'operation.lock')).ino, lockInode);
  assert.equal(fs.lstatSync(join(archivePath(f), 'operation.lock')).ino, secondaryInode);
  assert.deepEqual(fs.readFileSync(join(f.audit, 'operation.lock/deploy-adapter-owner.json')), owner);
  assert.deepEqual(fs.readFileSync(join(f.audit, 'engine.jsonl')), journal);
  assert.deepEqual(fs.readdirSync(join(f.audit, RECOVERY_DIR)).sort(), recoveryNames);
  const complete = read(join(f.audit, 'complete.json'));
  assert.equal(complete.version, 3);
  assert.equal(complete.outcome, 'old-restored');
  assert.deepEqual(complete.evidence, evidenceIndex(f.audit));
  assert.equal(completionReferences(complete, ATTEMPT).borrowed.length, 6);
  const history = captureBuildHistory(f.root, null, f.legacy);
  history.verify();
  assert.equal(history.completions.length, 1);
  assert.equal(history.references.length, 12);
  // No broad reader bypass: the ORIGINAL strict engine reader STILL rejects it.
  assert.throws(() => readEngineJournal(join(f.audit, 'engine.jsonl')));
  noLifecycle(f);
  await assert.rejects(prepareExactTerminalization(f.options));
});

for (const phase of [
  'guard-created',
  'before-completion',
  'completion-written',
  'before-lock-rename',
  'operation-archived',
  'before-guard-archive',
]) {
  test(`failure at ${phase} preserves a recognized blocking guard and odd journal`, async (t) => {
    const f = await restoredFixture(t),
      bytes = fs.readFileSync(join(f.audit, 'engine.jsonl'));
    const p = await prepareApply(f, {
      checkpoint: (current) => {
        if (current === phase) {
          throw Error('synthetic-crash');
        }
      },
    });
    await assert.rejects(p.execute(), /synthetic-crash/);
    assert.ok(fs.existsSync(join(f.state, GUARD)));
    assert.throws(() => acquireLock(f.root), /locked\/HOLD/);
    assert.deepEqual(fs.readFileSync(join(f.audit, 'engine.jsonl')), bytes);

    if (['operation-archived', 'before-guard-archive'].includes(phase)) {
      assert.ok(!fs.existsSync(f.lock));
      assert.ok(fs.existsSync(join(f.audit, 'operation.lock')));
      captureBuildHistory(f.root, null, f.legacy).verify();
    } else {
      assert.ok(fs.existsSync(f.lock));
    }

    noLifecycle(f);
  });
}

test('adapter-completion borrowed origins remain direct and production history retains all candidates', async (t) => {
  const f = await restoredFixture(t, { borrowFromAdapter: true });
  const p = await prepareApply(f);
  await p.execute();
  const history = captureBuildHistory(f.root, null, []);
  history.verify();
  assert.equal(history.completions.length, 2);
  assert.equal(history.references.length, 12);
  const complete = read(join(f.audit, 'complete.json'));
  assert.ok(
    complete.borrowedReferences.every(
      (r) => r.origin.kind === 'adapter-completion' && r.origin.nonce === '8'.repeat(32),
    ),
  );
  assert.equal(completionReferences(complete, ATTEMPT).owned.length, 6);
  assert.throws(() => readEngineJournal(join(f.audit, 'engine.jsonl')));
});

test('guard archive collision refuses rather than overwriting an existing directory', async (t) => {
  const f = await restoredFixture(t);
  const p = await prepareApply(f, {
    checkpoint: (phase) => {
      if (phase === 'before-guard-archive') {
        fs.mkdirSync(join(archivePath(f), 'operation.lock'), { mode: 0o700 });
      }
    },
  });
  await assert.rejects(p.execute(), /GUARD_ARCHIVE_COLLISION/);
  assert.ok(fs.existsSync(join(f.state, GUARD)));
  assert.throws(() => acquireLock(f.root));
});

test('another recognized recovery guard prevents terminalization before transport', async (t) => {
  const f = await restoredFixture(t);
  fs.mkdirSync(join(f.state, '.reconcile-network-only.lock'), { mode: 0o700 });
  await assert.rejects(prepareExactTerminalization(f.options), /OTHER_RECOVERY_GUARD/);
  assert.equal(f.calls.length, 0);
});

test('default is pinned to the ACTUAL recovery review, not arbitrary restored-held claims', async (t) => {
  const f = await restoredFixture(t);
  assert.equal(RECOVERY_REVIEW, '6b60eacd535791707276c5b0d73852ac0e0d9758d1d21cc1429fc3d96aab83c5');
  await assert.rejects(
    prepareExactTerminalization({ ...f.options, expectedRecoveryReview: RECOVERY_REVIEW }),
    /RECOVERY_REVIEW/,
  );
  assert.equal(f.calls.length, 0);
});

for (const artifact of ['start-api-ack.json', 'worker-readiness.json', 'restored-held.json']) {
  test(`reject altered ${artifact} before engine access`, async (t) => {
    const f = await restoredFixture(t);
    f.put(join(f.audit, RECOVERY_DIR, artifact), {});
    await assert.rejects(prepareExactTerminalization(f.options));
    assert.equal(f.calls.length, 0);
  });
}

test('an extra recovery HOLD record prevents terminalization', async (t) => {
  const f = await restoredFixture(t);
  f.put(join(f.audit, RECOVERY_DIR, 'hold.json'), {});
  await assert.rejects(prepareExactTerminalization(f.options), /AUDIT_FILESET/);
  assert.equal(f.calls.length, 0);
});

test('original pending tail and original published configuration cannot be modified', async (t) => {
  for (const path of ['engine.jsonl', 'published']) {
    const f = await restoredFixture(t);
    fs.appendFileSync(path === 'published' ? join(f.state, 'llm-profile.json') : join(f.audit, path), ' ');
    await assert.rejects(prepareExactTerminalization(f.options));
    assert.equal(f.calls.length, 0);
  }
});

test('running-but-not-ready worker leaves ORIGINAL lock held and no completion/secondary staging', async (t) => {
  const f = await restoredFixture(t),
    run = f.options.run;
  f.options.run = async (args, options) =>
    args[1] === 'exec' ? '{"ready":false,"reason":"CHAIN_NOT_READY"}' : run(args, options);
  await assert.rejects(prepareExactTerminalization(f.options), /WORKER_NOT_READY/);
  assert.ok(fs.existsSync(f.lock));
  assert.ok(!fs.existsSync(join(f.audit, 'complete.json')));
  assert.ok(!fs.existsSync(join(f.state, GUARD)));
  noLifecycle(f);
});

test('changed exact peer ID/control, gateway epoch, network or retained image refuses', async (t) => {
  for (const kind of ['id', 'control', 'gateway-epoch', 'network', 'tag']) {
    const f = await restoredFixture(t);

    if (kind === 'id') {
      f.containers[0].Id = 'f'.repeat(64);
    }

    if (kind === 'control') {
      f.containers[0].HostConfig.Privileged = true;
    }

    if (kind === 'gateway-epoch') {
      f.containers.find((c) => c.Config.Labels['com.docker.compose.service'] === 'egress').State.Pid++;
    }

    if (kind === 'network') {
      f.topology.network[0].Id = 'f'.repeat(64);
    }

    if (kind === 'tag') {
      f.tags.set([...f.tags.keys()][0], 'sha256:' + 'f'.repeat(64));
    }

    await assert.rejects(prepareExactTerminalization(f.options));
    assert.ok(fs.existsSync(f.lock));
  }
});

test('busy inherited lease refuses before transport or terminal files', async (t) => {
  const f = await restoredFixture(t);
  await assert.rejects(
    prepareExactTerminalization({
      ...f.options,
      apply: true,
      review: '0'.repeat(64),
      requireSupervisor() {
        throw Error('busy');
      },
    }),
    /busy/,
  );
  assert.equal(f.calls.length, 0);
});

test('terminal review binds current source separately from successful HISTORICAL recovery source', async (t) => {
  const f = await restoredFixture(t),
    p = await prepareExactTerminalization(f.options);
  fs.appendFileSync(join(f.root, 'scripts/synthetic.mjs'), '\n// changed terminal source');
  await assert.rejects(
    prepareExactTerminalization({ ...f.options, apply: true, review: p.summary.review }),
    /REVIEW_MISMATCH/,
  );
  assert.ok(!fs.existsSync(join(f.state, GUARD)));
});

test('no JWT bytes/hash, raw inspection or transport stderr enter completion/evidence records/output', async (t) => {
  const f = await restoredFixture(t),
    output = [],
    logs = [];
  for (const method of ['log', 'error', 'warn']) {
    t.mock.method(console, method, (...args) => logs.push(args));
  }
  const p = await prepareExactTerminalization(f.options);
  assert.equal(
    await main(
      ['--apply', '--nonce', ATTEMPT, '--review', p.summary.review, '--ack-archive-exact-old-restored'],
      { ...f.options, hasSupervisor: () => true, print: (s) => output.push(s) },
    ),
    0,
  );
  const records = [
    'exact-terminalization-authority.json',
    'exact-terminalization-result.json',
    'complete.json',
  ]
    .map((n) => fs.readFileSync(join(f.audit, n), 'utf8'))
    .join('');
  const visible = records + JSON.stringify({ output, logs });
  assert.ok(!visible.includes(SYNTHETIC_JWT));
  assert.ok(!visible.includes(createHash('sha256').update(SYNTHETIC_JWT).digest('hex')));
  assert.ok(!visible.includes('SCAN_JWT_SECRET='));
  assert.deepEqual(logs, []);
});

test('supervisor targets THIS terminal CLI with recover action; parser requires exact nonce and archive acknowledgement', async () => {
  let args;
  await superviseTerminalization('/synthetic', ['--apply'], (...a) => {
    args = a;
    const child = new EventEmitter();
    queueMicrotask(() => child.emit('exit', 0, null));

    return child;
  });
  assert.equal(args[1][7], 'recover');
  assert.ok(args[1][6].endsWith('/deploy-exact-terminalize-b97d0c7.mjs'));
  assert.deepEqual(parseTerminalArgs(['--plan']), { apply: false });
  assert.throws(() => parseTerminalArgs(['--apply', '--nonce', ATTEMPT, '--review', 'a'.repeat(64)]));
  assert.throws(() =>
    parseTerminalArgs([
      '--apply',
      '--nonce',
      '0'.repeat(32),
      '--review',
      'a'.repeat(64),
      '--ack-archive-exact-old-restored',
    ]),
  );
});
