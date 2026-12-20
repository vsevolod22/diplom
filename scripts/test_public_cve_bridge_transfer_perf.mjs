import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as crypto from 'node:crypto';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { currentLlmBridgeFixture } from './public-cve-bridge-llm-fixtures.mjs';
import { bridgeFixture, Database } from './public-cve-bridge-fixtures.mjs';
import { PROJECT } from './public-image-stand.mjs';
import {
  PUBLIC_LLM_EXPORT_PROGRAM,
  reservationLlmFingerprint,
  sealedSnapshotDatabase,
} from './public-llm-stand.mjs';
import { PUBLIC_CVE_SCHEMA5_BACKUP_PROGRAM } from './public-cve-schema5-preservation.mjs';
import { createPublicCveBridge } from './public-cve-bridge.mjs';
import { publicCveFailure } from './refresh-public-cve.mjs';

const MiB = 1024 ** 2,
  phases = ['fenced', 'before-api', 'after-api'];
const volumes = ['auth_accounts', 'scan_ledger'].map((key) => `${PROJECT}_${key}`);
const digest = (path) => {
  const fd = fs.openSync(path, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  const h = crypto.createHash('sha256'),
    buffer = Buffer.alloc(65536);
  try {
    let size;
    while ((size = fs.readSync(fd, buffer, 0, buffer.length, null))) {
      h.update(buffer.subarray(0, size));
    }
  } finally {
    fs.closeSync(fd);
  }

  return h.digest('hex');
};
const isExport = (args) => args.includes(PUBLIC_LLM_EXPORT_PROGRAM);
const requestOf = (args) => (isExport(args) ? JSON.parse(args.at(-1)) : null);
const isUnion = (args) =>
  args[0] === 'container' && args[1] === 'ls' && args.filter((v) => v.startsWith('volume=')).length === 2;
const isBatch = (args) => args[0] === 'container' && args[1] === 'inspect' && args.length > 3;
const isVolumes = (args) => args[0] === 'volume' && args[1] === 'inspect' && args.length === 4;
const isCensus = (args) => args.includes('{{.ID}}\t{{.Names}}\t{{.Label "com.docker.compose.project"}}');

// Extend only this test's fake engine transport with actual Docker batch/union
// response shapes. Production predicates and the native backup/exporter run as-is.
function harness(t, { latencyMs = 0, reorder = false, llm = true, before, response } = {}) {
  const f = llm ? currentLlmBridgeFixture(t) : bridgeFixture(t);
  const calls = [],
    captures = [],
    started = performance.now();
  let active = null,
    injected = 0;
  const now = () => f.clock + performance.now() - started;
  const view = (args) => ({
    f,
    args,
    active,
    calls,
    captures,
    inject: () => {
      injected++;
    },
  });
  const docker = async (args, options) => {
    f.clock += latencyMs;

    if (active && now() - active.readyAt >= 300000) {
      active.expired = true;
      const helper = f.containers.find((c) => c.Id === active.id);

      if (helper) {
        Object.assign(helper.State, { Running: false, Status: 'exited', ExitCode: 73, Pid: 0 });
      }
    }

    before?.(view(args));
    const call = { args: [...args], at: now(), phase: active?.phase ?? null, request: requestOf(args) };
    calls.push(call);
    let text;

    if (isUnion(args)) {
      assert(args.includes('--all'));
      assert(!args.some((v) => v.startsWith('label=') || v.startsWith('status=')));
      assert.deepEqual(
        args.filter((v) => v.startsWith('volume=')).sort(),
        volumes.map((v) => 'volume=' + v).sort(),
      );
      text = f.containers
        .filter((c) => c.Mounts.some((m) => m.Type === 'volume' && volumes.includes(m.Name)))
        .map((c) => c.Id)
        .join('\n');
    } else if (isBatch(args)) {
      const rows = args.slice(2).map((id) => {
        assert(/^[a-f0-9]{64}$/.test(id));
        const c = f.containers.find((c) => c.Id === id);
        assert(c, 'production must never inspect a foreign/unapproved identity');

        return structuredClone(c);
      });
      text = JSON.stringify(reorder ? rows.reverse() : rows);
    } else if (isVolumes(args)) {
      const rows = args.slice(2).map((name) => {
        const v = f.volumes.find((v) => v.Name === name);
        assert(v);

        return structuredClone(v);
      });
      text = JSON.stringify(reorder ? rows.reverse() : rows);
    } else {
      if (active?.expired && args[0] === 'container' && args[1] === 'exec' && args[2] === active.id) {
        throw Error('SIMULATED_HELPER_KEEPER_EXPIRED');
      }

      text = await (f.llmDocker ?? f.bridgeDocker)(args, options);
    }

    if (args[0] === 'container' && args[1] === 'start') {
      const helper = f.containers.find((c) => c.Id === args[2]);

      if (helper?.Config.Labels['org.diplom.recovery-helper'] === 'v1') {
        const phase = phases.find((p) => helper.Name.endsWith('-' + p));
        assert(phase);
        active = {
          id: helper.Id,
          phase,
          readyAt: now(),
          readyWallAt: performance.now(),
          startCall: calls.length - 1,
          chunks: 0,
          expired: false,
        };
        captures.push(active);
      }
    }

    if (call.request?.request.action === 'chunk' && active) {
      active.chunks++;
    }

    const changed = response?.({ ...view(args), text });

    if (changed !== undefined) {
      text = changed;
    }

    if (args[0] === 'container' && args[1] === 'stop' && active && args.at(-1) === active.id) {
      active.elapsedMs = now() - active.readyAt;
      active.nativeWallMs = performance.now() - active.readyWallAt;
      active.stopCall = calls.length - 1;
      active = null;
    }

    return text;
  };
  const integration = createPublicCveBridge({
    Database,
    now,
    sleep: async (ms) => {
      f.clock += ms;
    },
    statfs: () => ({ bavail: 20e9, bsize: 1 }),
  });

  return {
    f,
    calls,
    captures,
    now,
    injected: () => injected,
    run: () => f.refresh([], { integration, docker, run: f.llmRun ?? f.run, now }),
  };
}

function hold(h) {
  assert(fs.existsSync(join(h.f.stand, '.operation.lock/mutation.json')));
  assert.equal(h.f.containers.find((c) => c.Name === `/${PROJECT}-web-1`).State.Running, false);
}

async function refuses(h) {
  await assert.rejects(h.run(), (error) => {
    assert.equal(publicCveFailure(error).hold, true);

    return true;
  });
  assert.equal(h.injected(), 1);
  hold(h);
}

function afterFirstChunk(active, phase = 'fenced') {
  return active?.phase === phase && active.chunks >= 1;
}

function mutateOnce({ phase = 'fenced', kind, mutate }) {
  let done = false;

  return (context) => {
    if (done || !afterFirstChunk(context.active, phase) || !kind(context.args)) {
      return;
    }

    done = true;
    context.inject();

    return mutate(context);
  };
}

function batches(text) {
  const rows = JSON.parse(text);
  assert(Array.isArray(rows));

  return rows;
}

function commandProof(h, capture) {
  const own = h.calls
    .map((call, index) => ({ ...call, index }))
    .filter((call) => call.args[2] === capture.id && call.request);
  const chunks = own.filter((call) => call.request.request.action === 'chunk');
  const manifests = own.filter((call) => call.request.request.action === 'manifest');
  const ready = h.calls
    .map((call, index) => ({ ...call, index }))
    .filter(
      (call) =>
        call.args[0] === 'container' &&
        call.args[1] === 'exec' &&
        call.args[2] === capture.id &&
        !call.request,
    );
  assert.equal(ready.length, 1);
  assert.equal(manifests.length, 4);
  assert.equal(manifests.at(-1).index - ready[0].index, 11 * chunks.length + 44);
  for (const chunk of chunks) {
    const guards = h.calls.slice(chunk.index - 10, chunk.index);
    assert.equal(guards.length, 10);
    for (const guard of [guards.slice(0, 5), guards.slice(5)]) {
      assert(
        guard[0].args[0] === 'container' && guard[0].args[1] === 'inspect' && guard[0].args.length === 3,
      );
      assert(isUnion(guard[1].args));
      assert(isBatch(guard[2].args));
      assert(isVolumes(guard[3].args));
      assert(isCensus(guard[4].args));
    }
  }

  return {
    phase: capture.phase,
    chunks: chunks.length,
    exportWorkCommands: 11 * chunks.length + 44,
    helperElapsedMs: Math.ceil(capture.elapsedMs),
    nativeWallMs: Math.ceil(capture.nativeWallMs),
    keeperMs: 300000,
    expired: capture.expired,
  };
}

test('BATCH small reordered records retain both five-command fresh guards in all phases', async (t) => {
  const h = harness(t, { reorder: true });
  assert.equal((await h.run()).outcome, 'activated');
  assert.deepEqual(
    h.captures.map((c) => c.phase),
    phases,
  );
  for (const capture of h.captures) {
    commandProof(h, capture);
  }
});

test(
  'BATCH native >=96MiB four-store transfer fits unchanged 300s keeper at simulated 200ms/command plus real hashing/fsync',
  { timeout: 275000 },
  async (t) => {
    const h = harness(t, { latencyMs: 200, reorder: true });
    const db = new Database(h.f.sourcePaths.ledger);
    try {
      db.exec('CREATE TABLE perf_payload(id INTEGER PRIMARY KEY, body BLOB NOT NULL)');
      const insert = db.prepare('INSERT INTO perf_payload(body) VALUES(?)'),
        payload = Buffer.alloc(49152, 73);
      db.transaction(() => {
        for (let i = 0; i < 2048; i++) {
          insert.run(payload);
        }
      })();
    } finally {
      db.close();
    }
    const paths = {
      auth: h.f.sourcePaths.auth,
      ledger: h.f.sourcePaths.ledger,
      history: h.f.llmPaths.auth,
      quota: h.f.llmPaths.ledger,
    };
    for (const path of Object.values(paths)) {
      fs.chmodSync(path, 0o600);
    }
    const SnapshotDB = sealedSnapshotDatabase(Database);
    const before = Object.fromEntries(
      Object.entries(paths).map(([kind, path]) => [
        kind,
        {
          bytes: fs.statSync(path).size,
          sha256: digest(path),
          logicalSha256: reservationLlmFingerprint(Database, fs, crypto, path, kind),
        },
      ]),
    );
    assert(before.ledger.bytes >= 96 * MiB);
    assert(before.ledger.bytes >= 100401152);
    for (const path of Object.values(paths)) {
      const d = new SnapshotDB(path, { readonly: true, fileMustExist: true });
      try {
        assert.equal(d.pragma('integrity_check', { simple: true }), 'ok');
      } finally {
        d.close();
      }
    }
    assert(PUBLIC_CVE_SCHEMA5_BACKUP_PROGRAM.includes('setTimeout(()=>process.exit(73),300000)'));
    assert.equal((await h.run()).outcome, 'activated');
    assert.deepEqual(
      h.captures.map((c) => c.phase),
      phases,
    );
    const proofs = h.captures.map((capture) => {
      assert.equal(capture.expired, false);
      assert(capture.elapsedMs < 300000, 'real work plus simulated latency must fit keeper');

      return commandProof(h, capture);
    });
    const audit = join(h.f.stand, 'llm-deployments', fs.readdirSync(join(h.f.stand, 'llm-deployments'))[0]);
    for (const phase of phases) {
      for (const [kind, relative] of Object.entries({
        auth: 'core/auth.sqlite',
        ledger: 'core/ledger.sqlite',
        history: 'llm/auth.sqlite',
        quota: 'llm/ledger.sqlite',
      })) {
        const path = join(audit, phase, relative),
          [group, filename] = relative.split('/');
        const manifest = JSON.parse(fs.readFileSync(join(audit, phase, group, 'private-manifest.json')));
        const receipt = manifest.receipt[filename.slice(0, -7)];
        assert.deepEqual(
          { bytes: fs.statSync(path).size, sha256: digest(path) },
          { bytes: receipt.bytes, sha256: receipt.sha256 },
        );
        assert.equal(reservationLlmFingerprint(Database, fs, crypto, path, kind), before[kind].logicalSha256);
        const d = new SnapshotDB(path, { readonly: true, fileMustExist: true });
        try {
          assert.equal(d.pragma('integrity_check', { simple: true }), 'ok');
        } finally {
          d.close();
        }
      }
    }
    for (const [kind, path] of Object.entries(paths)) {
      assert.equal(digest(path), before[kind].sha256);
    }
    assert(fs.existsSync(join(audit, 'complete.json')));
    const measurement = {
      method:
        'Actual production bridge/schema5 helper/native SQLite exporter/transfer; fake engine 200ms virtual latency plus measured real native/hash/fsync wall time; no real Docker latency claim',
      sourceStores: before,
      phases: proofs,
      simulatedEngineLatencyMs: 200,
      operationElapsedMs: Math.ceil(h.now()),
      totalEngineCommands: h.calls.length,
    };
    console.log('BATCH_NATIVE_MEASUREMENT ' + JSON.stringify(measurement));
  },
);

for (const fault of [
  'foreign-running',
  'foreign-stopped',
  'foreign-unlabelled',
  'missing',
  'duplicate',
  'short-id',
]) {
  test('BATCH union rejects ' + fault + ' before inspecting unknown identities', async (t) => {
    let injectedAt;
    const before = fault.startsWith('foreign')
      ? mutateOnce({
          kind: isUnion,
          mutate: ({ f, calls }) => {
            injectedAt = calls.length + 1;
            const foreign = structuredClone(f.containers.find((c) => c.Name === `/${PROJECT}-api-1`));
            foreign.Id = 'f'.repeat(64);
            foreign.Name = '/foreign-volume-user';
            foreign.State.Running = fault === 'foreign-running';
            foreign.Config.Labels =
              fault === 'foreign-unlabelled' ? {} : { 'com.docker.compose.project': 'another-project' };
            f.containers.push(foreign);
          },
        })
      : undefined;
    const response = fault.startsWith('foreign')
      ? undefined
      : mutateOnce({
          kind: isUnion,
          mutate: ({ text, calls }) => {
            injectedAt = calls.length;
            const ids = text.trim().split('\n');

            if (fault === 'missing') {
              ids.pop();
            }

            if (fault === 'duplicate') {
              ids.push(ids[0]);
            }

            if (fault === 'short-id') {
              ids[0] = ids[0].slice(0, 12);
            }

            return ids.join('\n');
          },
        });
    const h = harness(t, { before, response });
    await refuses(h);
    assert.equal(h.calls.length, injectedAt);
    assert(!h.calls.some((call) => isBatch(call.args) && call.args.includes('f'.repeat(64))));
    assert.equal(h.captures[0].chunks, 1);
  });
}

for (const fault of [
  'non-array',
  'missing',
  'duplicate',
  'foreign',
  'wrong-name',
  'missing-mounts',
  'missing-state',
  'string-running',
]) {
  test('BATCH container records reject ' + fault, async (t) => {
    const response = mutateOnce({
      kind: isBatch,
      mutate: ({ text, active }) => {
        const rows = batches(text),
          peer = rows.find((c) => c.Id !== active.id);

        if (fault === 'non-array') {
          return '{}';
        }

        if (fault === 'missing') {
          rows.pop();
        }

        if (fault === 'duplicate') {
          rows[1] = structuredClone(rows[0]);
        }

        if (fault === 'foreign') {
          peer.Id = 'f'.repeat(64);
        }

        if (fault === 'wrong-name') {
          peer.Name = '/foreign';
        }

        if (fault === 'missing-mounts') {
          delete peer.Mounts;
        }

        if (fault === 'missing-state') {
          delete peer.State;
        }

        if (fault === 'string-running') {
          peer.State.Running = 'false';
        }

        return JSON.stringify(rows);
      },
    });
    const h = harness(t, { response });
    await refuses(h);
    assert.equal(h.captures[0].chunks, 1);
  });
}

for (const phase of phases) {
  for (const fault of ['auth-membership', 'ledger-membership', 'wrong-api-running', 'wrong-worker-running']) {
    test(`BATCH ${phase} retains OLD per-volume all/running predicates: ${fault}`, async (t) => {
      const response = mutateOnce({
        phase,
        kind: isBatch,
        mutate: ({ text }) => {
          const rows = batches(text),
            api = rows.find((c) => c.Name === `/${PROJECT}-api-1`),
            worker = rows.find((c) => c.Name === `/${PROJECT}-worker-1`);

          if (fault === 'auth-membership') {
            api.Mounts = api.Mounts.filter((m) => m.Name !== volumes[0]);
          }

          if (fault === 'ledger-membership') {
            api.Mounts = api.Mounts.filter((m) => m.Name !== volumes[1]);
          }

          if (fault === 'wrong-api-running') {
            api.State.Running = !api.State.Running;
          }

          if (fault === 'wrong-worker-running') {
            worker.State.Running = !worker.State.Running;
          }

          return JSON.stringify(rows);
        },
      });
      const h = harness(t, { response });
      await refuses(h);
      assert.equal(h.captures.find((c) => c.phase === phase).chunks, 1);
    });
  }
}

for (const fault of ['non-array', 'missing', 'duplicate', 'foreign', 'mountpoint', 'driver', 'labels']) {
  test('BATCH physical volumes reject ' + fault, async (t) => {
    const response = mutateOnce({
      kind: isVolumes,
      mutate: ({ text }) => {
        const rows = batches(text);

        if (fault === 'non-array') {
          return '{}';
        }

        if (fault === 'missing') {
          rows.pop();
        }

        if (fault === 'duplicate') {
          rows[1] = structuredClone(rows[0]);
        }

        if (fault === 'foreign') {
          rows[0].Name = 'foreign';
        }

        if (fault === 'mountpoint') {
          rows[0].Mountpoint += '-foreign';
        }

        if (fault === 'driver') {
          rows[0].Driver = 'foreign';
        }

        if (fault === 'labels') {
          rows[0].Labels = {};
        }

        return JSON.stringify(rows);
      },
    });
    const h = harness(t, { response });
    await refuses(h);
    assert.equal(h.captures[0].chunks, 1);
  });
}

for (const fault of [
  'writable-mount',
  'copy-up',
  'volume-source',
  'helper-env',
  'pid',
  'started-at',
  'created-at',
  'restart-count',
]) {
  test(
    'BATCH repeated helper authority/epoch check rejects ' + fault + ' before another chunk',
    async (t) => {
      const response = mutateOnce({
        kind: isBatch,
        mutate: ({ text, active }) => {
          const rows = batches(text),
            helper = rows.find((c) => c.Id === active.id);

          if (fault === 'writable-mount') {
            helper.Mounts[0].RW = true;
          }

          if (fault === 'copy-up') {
            helper.HostConfig.Mounts[0].VolumeOptions.NoCopy = false;
          }

          if (fault === 'volume-source') {
            helper.Mounts[0].Source += '-foreign';
          }

          if (fault === 'helper-env') {
            helper.Config.Env.push('NODE_OPTIONS=synthetic');
          }

          if (fault === 'pid') {
            helper.State.Pid++;
          }

          if (fault === 'started-at') {
            helper.State.StartedAt = '2026-10-19T21:48:00.000Z';
          }

          if (fault === 'created-at') {
            helper.Created = '2026-10-19T21:46:00.000Z';
          }

          if (fault === 'restart-count') {
            helper.RestartCount++;
          }

          return JSON.stringify(rows);
        },
      });
      const h = harness(t, { response });
      await refuses(h);
      assert.equal(h.captures[0].chunks, 1);
    },
  );
}

for (const fault of ['foreign', 'helper-missing', 'peer-id', 'peer-label']) {
  test('BATCH namespace census remains fresh: ' + fault, async (t) => {
    const response = mutateOnce({
      kind: isCensus,
      mutate: ({ text, active }) => {
        const rows = text.split('\n');

        if (fault === 'foreign') {
          rows.push('f'.repeat(64) + '\t' + PROJECT + '-foreign-1\t' + PROJECT);
        }

        if (fault === 'helper-missing') {
          return rows.filter((row) => !row.startsWith(active.id)).join('\n');
        }

        if (fault === 'peer-id') {
          rows[0] = 'f'.repeat(64) + rows[0].slice(64);
        }

        if (fault === 'peer-label') {
          rows[0] = rows[0].split('\t').slice(0, 2).join('\t') + '\tforeign';
        }

        return rows.join('\n');
      },
    });
    const h = harness(t, { response });
    await refuses(h);
    assert.equal(h.captures[0].chunks, 1);
  });
}

test('BATCH separate web admission is checked again before a subsequent chunk', async (t) => {
  const before = mutateOnce({
    kind: (args) => args[0] === 'container' && args[1] === 'inspect' && args.length === 3,
    mutate: ({ f }) => {
      f.containers.find((c) => c.Name === `/${PROJECT}-web-1`).Config.Env.push('FOREIGN=synthetic');
    },
  });
  const h = harness(t, { before });
  await refuses(h);
  assert.equal(h.captures[0].chunks, 1);
});

test('BATCH sealed prior snapshot still receives full byte/hash guard checks', async (t) => {
  let changed = false;
  const before = ({ f, args, active, inject }) => {
    if (changed || active?.phase !== 'before-api' || !isUnion(args)) {
      return;
    }

    const parent = join(f.stand, 'llm-deployments'),
      audit = fs.readdirSync(parent)[0];
    const path = join(parent, audit, 'fenced/core/auth.sqlite'),
      fd = fs.openSync(path, 'r+');
    try {
      fs.writeSync(fd, Buffer.from([1]), 0, 1, 100);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    changed = true;
    inject();
  };
  const h = harness(t, { before });
  await refuses(h);
  assert.equal(h.captures.find((c) => c.phase === 'before-api').chunks, 0);
});

test('BATCH finite keeper expiry remains a hard HOLD, never a renewed lease', async (t) => {
  const before = mutateOnce({
    kind: isUnion,
    mutate: ({ f }) => {
      f.clock += 300001;
    },
  });
  const h = harness(t, { before });
  await refuses(h);
  assert.equal(h.captures[0].expired, true);
  assert.equal(h.captures[0].chunks, 1);
});

test('BATCH no-LLM bridge retains its original two-store native workflow', async (t) => {
  const h = harness(t, { llm: false, reorder: true });
  const before = Object.fromEntries(
    Object.entries(h.f.sourcePaths).map(([role, path]) => [role, digest(path)]),
  );
  assert.equal((await h.run()).outcome, 'activated');
  assert.deepEqual(
    h.captures.map((c) => c.phase),
    phases,
  );
  for (const [role, path] of Object.entries(h.f.sourcePaths)) {
    assert.equal(digest(path), before[role]);
  }
});
