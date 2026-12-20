// Ordinary CVE bridge regressions only: disposable stores and fake engine I/O.
// JSON object key order is not authority; field values and array order still are.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { currentLlmBridgeFixture } from './public-cve-bridge-llm-fixtures.mjs';
import { currentBridgeFixture, Database } from './public-cve-bridge-fixtures.mjs';
import { createPublicCveBridge } from './public-cve-bridge.mjs';
import { publicCveFailure } from './refresh-public-cve.mjs';
import { PUBLIC_LLM_EXPORT_PROGRAM } from './public-llm-stand.mjs';
import { PUBLIC_CVE_SCHEMA5_BACKUP_PROGRAM } from './public-cve-schema5-preservation.mjs';
import { PROJECT } from './public-image-stand.mjs';
import { publicCveScheduler } from './schedule-public-cve.mjs';
import {
  changeCurrentBridgeGuardOrder,
  changeReviewedBridgeBatching,
  CAPACITY_APPLIED_BRIDGE_SHA,
  CURRENT_APPLIED_BRIDGE_SHA,
  HISTORICAL_APPLIED_BRIDGE_SHA,
} from './public-cve-reviewed-batching-fixture.mjs';
const phases = ['fenced', 'before-api', 'after-api'];
const sha = (p) => createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const reorder = (v) =>
  Array.isArray(v)
    ? v.map(reorder)
    : v && typeof v === 'object'
      ? Object.fromEntries(
          Object.keys(v)
            .reverse()
            .map((k) => [k, reorder(v[k])]),
        )
      : v;
const volumes = (args) => args[0] === 'volume' && args[1] === 'inspect' && args.length === 4;
const batch = (args) => args[0] === 'container' && args[1] === 'inspect' && args.length > 3;
test('GUARD exact current source binding reverses to historical capacity/batching bytes; unknown bytes refuse', () => {
  const source = fs.readFileSync(new URL('./public-cve-bridge.mjs', import.meta.url), 'utf8'),
    digest = (s) => createHash('sha256').update(s).digest('hex');
  assert.equal(digest(source), CURRENT_APPLIED_BRIDGE_SHA);
  const capacity = changeCurrentBridgeGuardOrder(source, false);
  assert.equal(digest(capacity), CAPACITY_APPLIED_BRIDGE_SHA);
  assert.equal(changeCurrentBridgeGuardOrder(capacity, true), source);
  const historical = changeReviewedBridgeBatching(source, false);
  assert.equal(digest(historical), HISTORICAL_APPLIED_BRIDGE_SHA);
  assert.equal(changeReviewedBridgeBatching(historical, true), source);
  assert.throws(() => changeCurrentBridgeGuardOrder(source + '\n// foreign bytes\n', false));
});
function harness(t, { phase = 'before-api', kind = 'volume', fault = null, llm = true } = {}) {
  const f = llm ? currentLlmBridgeFixture(t) : currentBridgeFixture(t),
    base = f.llmDocker ?? f.bridgeDocker,
    calls = [],
    captures = [];
  let active = null,
    changed = 0;
  const paths = { ...f.sourcePaths, ...(llm ? { history: f.llmPaths.auth, quota: f.llmPaths.ledger } : {}) };
  const db = new Database(paths.ledger);
  try {
    db.exec(
      'CREATE TABLE guard_payload(value BLOB NOT NULL); INSERT INTO guard_payload VALUES(zeroblob(1048576)),(zeroblob(1048576)),(zeroblob(1048576))',
    );
  } finally {
    db.close();
  }
  const before = Object.fromEntries(Object.entries(paths).map(([k, p]) => [k, sha(p)]));
  const docker = async (args, options) => {
    const call = { args: [...args], phase: active?.phase ?? null };
    calls.push(call);
    let text = await base(args, options);

    if (args[0] === 'create') {
      const name = args[args.indexOf('--name') + 1];
      active = { id: text.trim(), phase: phases.find((p) => name.endsWith('-' + p)), ledgerBytes: 0 };
      assert(active.phase);
      captures.push(active);

      if (llm) {
        assert.equal(args.at(-1), PUBLIC_CVE_SCHEMA5_BACKUP_PROGRAM);
        assert(args.at(-1).includes('setTimeout(()=>process.exit(73),300000)'));
      }
    }

    if (active && args[0] === 'container' && args[1] === 'exec' && args.at(-1).startsWith('{')) {
      const value = JSON.parse(args.at(-1)),
        request = value.request ?? value;

      if (request.action === 'chunk' && request.role === 'ledger' && (!llm || value.group === 'core')) {
        active.ledgerBytes = request.offset + request.bytes;
      }

      call.export = request;

      if (llm) {
        assert(args.includes(PUBLIC_LLM_EXPORT_PROGRAM));
      }
    }

    if (
      active?.phase === phase &&
      active.ledgerBytes >= 2097152 &&
      (((kind === 'volume' || kind === 'both') && volumes(args)) ||
        ((kind === 'helper' || kind === 'both') && batch(args)))
    ) {
      const rows = JSON.parse(text),
        value = batch(args) ? rows.find((c) => c.Id === active.id) : null;
      const original = structuredClone(rows);

      if (volumes(args)) {
        for (let i = 0; i < rows.length; i++) {
          rows[i] = reorder(rows[i]);
        }
      } else {
        value.Config = reorder(value.Config);
      }

      assert(isDeepStrictEqual(rows, original), 'only object serialization order changed');
      assert.notEqual(JSON.stringify(rows), JSON.stringify(original));

      if (fault && changed === 0) {
        if (fault === 'mountpoint') {
          rows[0].Mountpoint += '-foreign';
        }

        if (fault === 'driver') {
          rows[0].Driver = 'foreign';
        }

        if (fault === 'labels') {
          rows[0].Labels = {};
        }

        if (fault === 'extra-volume-field') {
          rows[0].UnreviewedAuthority = true;
        }

        if (fault === 'helper-env-order') {
          value.Config.Env.reverse();
        }

        if (fault === 'helper-env-value') {
          value.Config.Env.push('NODE_OPTIONS=unreviewed-test-value');
        }

        if (fault === 'helper-command') {
          value.Config.Cmd.push('--unreviewed');
        }

        if (fault === 'helper-created') {
          value.Created = '2026-10-19T21:46:00.000Z';
        }

        if (fault === 'helper-pid') {
          value.State.Pid++;
        }

        if (fault === 'helper-started') {
          value.State.StartedAt = '2026-10-19T21:48:00.000Z';
        }

        if (fault === 'helper-restart') {
          value.RestartCount++;
        }

        if (fault === 'helper-rw') {
          value.Mounts[0].RW = true;
        }
      }

      changed++;
      text = JSON.stringify(rows);
    }

    if (args[0] === 'container' && args[1] === 'rm' && active?.id === args[2]) {
      active = null;
    }

    return text;
  };
  const integration = createPublicCveBridge({
    Database,
    now: () => f.clock,
    sleep: async (ms) => {
      f.clock += ms;
    },
    statfs: () => ({ bavail: 20e9, bsize: 1 }),
  });

  return {
    f,
    calls,
    captures,
    get changed() {
      return changed;
    },
    run: (extra = {}) => f.refresh([], { ...extra, integration, docker, run: f.llmRun ?? f.run }),
    verifySources() {
      for (const [k, p] of Object.entries(paths)) {
        assert.equal(sha(p), before[k], k + ' source bytes unchanged');
      }
    },
  };
}

for (const phase of phases) {
  for (const kind of ['volume', 'helper']) {
    test(`GUARD benign JSON key order ${phase}/${kind} after exact2MiB does not HOLD`, async (t) => {
      const h = harness(t, { phase, kind });
      let result;
      try {
        result = await h.run();
      } catch (error) {
        t.diagnostic(
          JSON.stringify({
            syntheticReproductionOnly: true,
            originalIncidentCause: 'UNKNOWN',
            changed: h.changed,
            ...publicCveFailure(error),
          }),
        );
        throw error;
      }
      assert.equal(result.outcome, 'activated');
      assert(h.changed > 0);
      assert.deepEqual(
        h.captures.map((c) => c.phase),
        phases,
      );
      assert(!fs.existsSync(join(h.f.stand, '.operation.lock')));
      h.verifySources();
      const ledgerCalls = h.calls.filter(
        (c) => c.phase === phase && c.export?.action === 'chunk' && c.export.role === 'ledger',
      );
      assert(
        ledgerCalls.some((c) => c.export.offset === 2097152),
        'a third chunk really passes the repeated guard',
      );
    });
  }
}
test('GUARD benign volume object order also preserves actual no-LLM workflow', async (t) => {
  const h = harness(t, { llm: false, kind: 'volume' });
  assert.equal((await h.run()).outcome, 'activated');
  assert(h.changed > 0);
  h.verifySources();
});
for (const fault of [
  'mountpoint',
  'driver',
  'labels',
  'extra-volume-field',
  'helper-env-order',
  'helper-env-value',
  'helper-command',
  'helper-created',
  'helper-pid',
  'helper-started',
  'helper-restart',
  'helper-rw',
]) {
  test('GUARD real authority drift still HOLD after benign key permutation: ' + fault, async (t) => {
    const h = harness(t, { kind: fault.startsWith('helper-') ? 'helper' : 'volume', fault });
    await assert.rejects(h.run(), (error) => {
      const result = publicCveFailure(error);
      assert.equal(result.hold, true);
      assert.equal(result.diagnostic?.preservation?.cause, 'GUARD');
      assert.equal(result.diagnostic.preservation.group, 'core');
      assert.equal(result.diagnostic.preservation.role, 'ledger');
      assert.equal(result.diagnostic.preservation.writtenBytes, 2097152);

      return true;
    });
    assert.equal(h.changed, 1, 'first real drift must refuse the next export');
    assert(fs.existsSync(join(h.f.stand, '.operation.lock/mutation.json')));
    assert.equal(h.f.containers.find((c) => c.Name === `/${PROJECT}-web-1`).State.Running, false);
    assert.equal(h.captures.at(-1).ledgerBytes, 2097152);
    h.verifySources();
  });
}

test('SCHEDULER actual corrected ordinary bridge completes offline without installing a job', async (t) => {
  const h = harness(t),
    scheduler = publicCveScheduler(),
    result = await scheduler.scheduledRun({
      root: h.f.root,
      refresh: (_args, options) => h.run({ onLocked: options.onLocked }),
    });
  assert.equal(result.outcome, 'activated');
  assert(h.changed > 0);
  const status = JSON.parse(h.f.read('cve-refresh-status.json'));
  assert.equal(status.state, 'completed');
  assert.equal(status.outcome, 'activated');
  assert(!fs.existsSync(join(h.f.stand, '.operation.lock')));
  assert(!fs.existsSync(join(h.f.stand, '.cve-schedule.lock')));
  h.verifySources();
});
test('SCHEDULER real GUARD retains HOLD and refuses another run without replacing failed status', async (t) => {
  const h = harness(t, { fault: 'mountpoint' }),
    scheduler = publicCveScheduler(),
    run = () =>
      scheduler.scheduledRun({
        root: h.f.root,
        refresh: (_args, options) => h.run({ onLocked: options.onLocked }),
      });
  await assert.rejects(run());
  assert(h.changed > 0);
  const path = join(h.f.stand, 'cve-refresh-status.json'),
    bytes = fs.readFileSync(path),
    inode = fs.statSync(path).ino,
    status = JSON.parse(bytes);
  assert.equal(status.state, 'failed');
  assert.equal(status.phase, 'preservation');
  assert.equal(status.hold, true);
  assert(!bytes.includes(Buffer.from('foreign')));
  const events = h.f.helperEvents.length;
  await assert.rejects(run());
  assert.equal(h.f.helperEvents.length, events);
  assert.deepEqual(fs.readFileSync(path), bytes);
  assert.equal(fs.statSync(path).ino, inode);
  assert(fs.existsSync(join(h.f.stand, '.operation.lock/mutation.json')));
  assert(!fs.existsSync(join(h.f.stand, '.cve-schedule.lock')));
  h.verifySources();
});
