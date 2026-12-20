// Independent journal boundary tests. Synthetic evidence only, no engine or deployment.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createEngineJournal, readEngineJournal, deploymentAuthority } from './deploy-authority.mjs';
function path() {
  return join(fs.mkdtempSync(join(tmpdir(), 'batch27-journal-')), 'engine.jsonl');
}

for (const code of ['MIGRATION_START', 'START_API', 'START_WORKER', 'START_WEB', 'PUBLICATION']) {
  test(
    'batch27 pending ' + code + ' refuses checkpoint and recovery journal read without changing evidence',
    () => {
      const file = path(),
        journal = createEngineJournal(file, () => {});
      journal.submit(code);
      const before = fs.readFileSync(file);
      assert.throws(() => journal.checkpoint(), /DEPLOY_AUTHORITY_INVALID/);
      assert.throws(() => readEngineJournal(file), /DEPLOY_AUTHORITY_INVALID/);
      assert.throws(() => journal.submit('SECOND_DISPATCH'), /DEPLOY_AUTHORITY_INVALID/);
      assert.deepEqual(fs.readFileSync(file), before);
      journal.settle();
      assert.equal(readEngineJournal(file).count, 1);
      assert.equal(journal.checkpoint().count, 1);
      assert.throws(() => journal.settle(), /DEPLOY_AUTHORITY_INVALID/);
    },
  );
}
for (const rows of [
  [
    { seq: 1, state: 'submitted', code: 'START_API' },
    { seq: 1, state: 'settled', exit: 1 },
  ],
  [
    { seq: 2, state: 'submitted', code: 'START_API' },
    { seq: 2, state: 'settled', exit: 0 },
  ],
  [
    { seq: 1, state: 'submitted', code: 'START_API', extra: 'untrusted' },
    { seq: 1, state: 'settled', exit: 0 },
  ],
]) {
  test(
    'batch27 failed or forged journal settlement cannot be recovery authority: ' + JSON.stringify(rows),
    () => {
      const file = path();
      fs.writeFileSync(file, rows.map((r) => JSON.stringify(r) + '\n').join(''), { mode: 0o600 });
      const before = fs.readFileSync(file);
      assert.throws(() => readEngineJournal(file), /DEPLOY_AUTHORITY_INVALID/);
      assert.deepEqual(fs.readFileSync(file), before);
    },
  );
}
test('batch27 journal refuses unjournaled append and truncated settled suffix', () => {
  const file = path(),
    journal = createEngineJournal(file, () => {});
  journal.submit('INSPECT');
  journal.settle();
  const bytes = fs.readFileSync(file);
  fs.appendFileSync(file, '{}\n');
  assert.throws(() => journal.checkpoint(), /DEPLOY_AUTHORITY_INVALID/);
  fs.writeFileSync(file, bytes.subarray(0, bytes.length - 1));
  assert.throws(() => readEngineJournal(file), /DEPLOY_AUTHORITY_INVALID/);
});
test('batch27 prospective authority excludes synthetic environment bytes and digests, retains process/writer identity', () => {
  const container = {
    Id: 'a'.repeat(64),
    Image: 'sha256:' + 'b'.repeat(64),
    Created: '2026-01-01T00:00:00Z',
    Name: '/synthetic-api',
    Path: 'node',
    Args: ['server.mjs'],
    Config: { Labels: { 'com.docker.compose.service': 'api' }, Env: ['SYNTHETIC_PRIVATE=not-real'] },
    HostConfig: { Memory: 128 },
    Mounts: [],
    State: {
      StartedAt: '2026-01-01T00:00:00Z',
      FinishedAt: '2026-01-01T00:01:00Z',
      Running: false,
      Status: 'exited',
      Pid: 0,
      ExitCode: 0,
    },
    RestartCount: 0,
    NetworkSettings: {},
  };
  const observed = { containers: [container], networks: [], volumes: [] },
    first = deploymentAuthority(observed);
  assert.ok(!JSON.stringify(first).includes('not-real'));
  assert.ok(!Object.hasOwn(first.containers[0].Config, 'Env'));
  container.Config.Env = ['SYNTHETIC_PRIVATE=other'];
  assert.deepEqual(deploymentAuthority(observed), first);
  container.State.Running = true;
  container.State.Pid = 123;
  assert.notDeepEqual(deploymentAuthority(observed), first);
  container.HostConfig.UnknownWriterAuthority = true;
  assert.throws(() => deploymentAuthority(observed), /DEPLOY_AUTHORITY_INVALID/);
});
