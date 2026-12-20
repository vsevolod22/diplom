// Real OS-lock tests, synthetic private temp roots only. No Docker, network or deploy CLI.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { DEPLOY_SUPERVISOR_PROGRAM, inspectDeploySupervisor } from './deploy-supervisor.mjs';

const worker = fileURLToPath(new URL('./test_deploy_supervisor_batch27_worker.mjs', import.meta.url));
const python = '/usr/bin/python3';
const cleanEnv = { PATH: '/usr/bin:/bin' };
function fixture() {
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'batch27-supervisor-')));
  const state = join(root, '.local-public-images');
  fs.mkdirSync(state, { mode: 0o700 });

  return { root, state, lock: join(state, '.deploy-supervisor-v1.lock') };
}

async function until(predicate, label) {
  const deadline = Date.now() + 4000;
  while (Date.now() < deadline) {
    const value = predicate();

    if (value) {
      return value;
    }

    await delay(20);
  }
  assert.fail('Timed out: ' + label);
}

function supervisor(t, f, action = 'new') {
  const p = spawn(
    python,
    ['-I', '-c', DEPLOY_SUPERVISOR_PROGRAM, f.root, f.state, process.execPath, worker, action, f.root],
    { cwd: dirname(worker), env: cleanEnv, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  let output = '',
    errors = '',
    childPid;
  p.stdout.on('data', (b) => {
    output += b;
    try {
      childPid = JSON.parse(output.trim()).pid;
    } catch {}
  });
  p.stderr.on('data', (b) => {
    errors += b;
  });
  const exited = new Promise((resolve) => {
    p.once('exit', (code, signal) => resolve({ code, signal }));
  });
  t.after(async () => {
    // Kill only fixture-owned PIDs; the independent child has its own hard deadline too.
    if (childPid) {
      try {
        process.kill(childPid, 'SIGKILL');
      } catch {}
    }

    if (p.exitCode === null && p.signalCode === null) {
      p.kill('SIGCONT');
      p.kill('SIGKILL');
    }

    await exited;
  });

  return {
    p,
    exited,
    ready: () =>
      until(() => {
        if (output.includes('\n')) {
          return JSON.parse(output.trim().split('\n')[0]);
        }

        assert.equal(p.exitCode, null, 'supervisor exited before ready: ' + errors);

        return null;
      }, 'supervised child ready'),
  };
}

function free(f) {
  try {
    return inspectDeploySupervisor(f.root);
  } catch {
    return false;
  }
}

function probe(f, fd, session = 'a'.repeat(64)) {
  return spawnSync(process.execPath, [worker, f.root, 'probe'], {
    cwd: dirname(worker),
    env: { ...cleanEnv, DIP_DEPLOY_SUPERVISOR_FD: '3', DIP_DEPLOY_SUPERVISOR_SESSION: session },
    stdio: ['ignore', 'pipe', 'pipe', fd],
    encoding: 'utf8',
    timeout: 6000,
  });
}

test(
  'batch27 real inherited lock rejects concurrent new and recover owners without inode replacement',
  { timeout: 12000 },
  async (t) => {
    const f = fixture(),
      first = supervisor(t, f),
      ready = await first.ready();
    assert.equal(ready.ready, true);
    const identity = fs.statSync(f.lock);
    assert.equal(free(f), false);
    for (const action of ['new', 'recover']) {
      const contender = supervisor(t, f, action);
      assert.deepEqual(await contender.exited, { code: 2, signal: null });
      assert.equal(fs.statSync(f.lock).ino, identity.ino);
    }
    process.kill(ready.pid, 'SIGKILL');
    await first.exited;
    assert.ok(await until(() => free(f), 'lock free after child exit'));
    assert.equal(fs.statSync(f.lock).ino, identity.ino, 'persistent lock is never deleted');
  },
);

test(
  'batch27 supervisor parent death cannot release living child OS lease',
  { timeout: 12000 },
  async (t) => {
    const f = fixture(),
      s = supervisor(t, f),
      ready = await s.ready();
    assert.equal(ready.ready, true);
    s.p.kill('SIGKILL');
    await s.exited;
    assert.equal(free(f), false);
    const contender = supervisor(t, f, 'recover');
    assert.equal((await contender.exited).code, 2);
    process.kill(ready.pid, 'SIGKILL');
    await until(() => free(f), 'orphan child death releases lease');
    const next = supervisor(t, f, 'recover');
    assert.equal((await next.ready()).ready, true);
  },
);

test(
  'batch27 child death cannot release lease while stopped supervisor still owns fd',
  { timeout: 12000 },
  async (t) => {
    const f = fixture(),
      s = supervisor(t, f),
      ready = await s.ready();
    assert.equal(ready.ready, true);
    s.p.kill('SIGSTOP');
    await delay(100);
    process.kill(ready.pid, 'SIGKILL');
    await delay(100);
    assert.equal(free(f), false, 'parent open description retains lease after child death');
    const contender = supervisor(t, f);
    assert.equal((await contender.exited).code, 2);
    s.p.kill('SIGCONT');
    await s.exited;
    await until(() => free(f), 'parent exit releases lease');
  },
);

test(
  'batch27 recovery cannot manufacture prospective authority for missing historical lock',
  { timeout: 8000 },
  async (t) => {
    const f = fixture(),
      s = supervisor(t, f, 'recover');
    assert.equal((await s.exited).code, 1);
    assert.equal(fs.existsSync(f.lock), false);
  },
);

test('batch27 inherited unlocked fd, wrong fd and malformed session are refused', { timeout: 12000 }, () => {
  const f = fixture();
  fs.writeFileSync(f.lock, '', { mode: 0o600 });
  const other = join(f.state, 'unrelated');
  fs.writeFileSync(other, '', { mode: 0o600 });
  for (const path of [f.lock, other]) {
    const fd = fs.openSync(path, 'r+');
    try {
      const result = probe(f, fd);
      assert.equal(result.status, 23, result.stderr);
      assert.match(result.stdout, /"ready":false/);
    } finally {
      fs.closeSync(fd);
    }
  }
  const fd = fs.openSync(f.lock, 'r+');
  try {
    assert.equal(probe(f, fd, 'invalid').status, 23);
  } finally {
    fs.closeSync(fd);
  }
  assert.ok(free(f));
});

for (const kind of ['symlink', 'hardlink', 'wrong-mode', 'nonempty']) {
  test('batch27 rejects ' + kind + ' lock without replacement', { timeout: 8000 }, async (t) => {
    const f = fixture(),
      target = join(f.state, 'target');

    if (kind === 'symlink' || kind === 'hardlink') {
      fs.writeFileSync(target, '', { mode: 0o600 });

      if (kind === 'symlink') {
        fs.symlinkSync(target, f.lock);
      } else {
        fs.linkSync(target, f.lock);
      }
    } else {
      fs.writeFileSync(f.lock, kind === 'nonempty' ? 'historical-evidence' : '', {
        mode: kind === 'wrong-mode' ? 0o644 : 0o600,
      });
    }

    const before = fs.lstatSync(f.lock),
      s = supervisor(t, f);
    assert.equal((await s.exited).code, 1);
    assert.equal(free(f), false);
    assert.equal(fs.lstatSync(f.lock).ino, before.ino);

    if (kind === 'nonempty') {
      assert.equal(fs.readFileSync(f.lock, 'utf8'), 'historical-evidence');
    }
  });
}
