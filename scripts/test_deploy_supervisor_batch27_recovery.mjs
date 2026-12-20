// Intentionally incomplete synthetic checkpoints exercise EARLY fail-closed gates.
// These are NOT evidence that a complete B0/B1 recovery or writer validation passes.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { createDeployAdapter, deployAdapterDiagnostic } from './deploy-adapter.mjs';
import { deploymentFileIdentity } from './deploy-authority.mjs';
const hash = (b) => createHash('sha256').update(b).digest('hex');
function fixture() {
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'batch27-recovery-negative-'))),
    state = join(root, '.local-public-images'),
    nonce = 'a'.repeat(32);
  const audit = join(state, 'deploy-adapter-v1', nonce),
    lock = join(state, '.operation.lock');
  fs.mkdirSync(audit, { recursive: true, mode: 0o700 });
  fs.mkdirSync(lock, { mode: 0o700 });
  const write = (name, value) => fs.writeFileSync(join(audit, name), JSON.stringify(value), { mode: 0o600 });
  fs.writeFileSync(
    join(lock, 'deploy-adapter-owner.json'),
    JSON.stringify({ version: 2, nonce, kind: 'preserving-deployment' }),
    { mode: 0o600 },
  );
  const oslock = join(state, '.deploy-supervisor-v1.lock');
  fs.writeFileSync(oslock, '', { mode: 0o600 });
  const s = fs.statSync(lock),
    o = fs.statSync(oslock),
    empty = Buffer.alloc(0);
  fs.writeFileSync(join(audit, 'engine.jsonl'), empty, { mode: 0o600 });
  const cp = {
    version: 3,
    kind: 'history-v5-prestart',
    project: 'dip-public-images',
    nonce,
    operation: {
      dev: s.dev,
      ino: s.ino,
      owner: deploymentFileIdentity(join(lock, 'deploy-adapter-owner.json')),
    },
    supervisor: { identity: { dev: o.dev, ino: o.ino }, session: 'b'.repeat(64) },
    engine: { bytes: 0, sha256: hash(empty) },
    evidence: [],
  };
  write('history-v5-prestart.json', cp);
  const calls = [];
  const adapter = createDeployAdapter({
    root,
    home: root,
    run: async () => {
      calls.push('engine');
      throw Error('unexpected engine');
    },
    http: async () => {
      calls.push('network');
      throw Error('unexpected network');
    },
  });
  const snapshot = () =>
    Object.fromEntries(
      [lock, audit].flatMap((dir) =>
        fs.readdirSync(dir).map((n) => [join(dir, n), fs.readFileSync(join(dir, n)).toString('hex')]),
      ),
    );

  return { root, audit, nonce, cp, write, calls, adapter, snapshot };
}

async function refusal(f, code) {
  const before = f.snapshot();
  let error;
  try {
    await f.adapter.planRecovery({ options: { audit: f.nonce } });
  } catch (e) {
    error = e;
  }
  assert.ok(error, 'ineligible recovery must reject');
  assert.equal(deployAdapterDiagnostic(error).code, code);
  assert.deepEqual(f.calls, []);
  assert.deepEqual(f.snapshot(), before, 'all historical evidence preserved');
}

test('batch27 historical checkpoint cannot be adopted or upgraded in place', async () => {
  const f = fixture();
  f.write('history-v5-prestart.json', { ...f.cp, version: 2 });
  await refusal(f, 'RECOVERY_CHECKPOINT_REQUIRED');
});
for (const file of [
  'start-api-intent.json',
  'start-worker-complete.json',
  'publication-intent.json',
  'published.json',
  'complete.json',
]) {
  test('batch27 recovery refuses existing ' + file + ' before any engine/writer dispatch', async () => {
    const f = fixture();
    f.write(file, { synthetic: true });
    await refusal(f, file === 'complete.json' ? 'RECOVERY_ALREADY_ATTEMPTED' : 'RECOVERY_NOT_PRESTART');
  });
}
test('batch27 pending engine dispatch cannot be adopted by recovery classification', async () => {
  const f = fixture();
  fs.writeFileSync(
    join(f.audit, 'engine.jsonl'),
    JSON.stringify({ seq: 1, state: 'submitted', code: 'START_API' }) + '\n',
  );
  await refusal(f, 'ADAPTER_REFUSED');
});
test('batch27 recovery apply without actual inherited OS authority refuses without writes', async () => {
  const f = fixture(),
    before = f.snapshot();
  await assert.rejects(
    f.adapter.applyRecovery({
      options: {
        audit: f.nonce,
        apply: true,
        checkpoint: hash(fs.readFileSync(join(f.audit, 'history-v5-prestart.json'))),
      },
    }),
  );
  assert.deepEqual(f.snapshot(), before);
  assert.deepEqual(f.calls, []);
});
