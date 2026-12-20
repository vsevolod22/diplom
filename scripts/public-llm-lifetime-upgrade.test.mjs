import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lifetimeUpgradeFixture, planLifetimeUpgrade } from './public-llm-lifetime-upgrade.mjs';
import { syntheticOpenAiDeployment, syntheticModuleApiDeployment } from './moduleapi-source.fixture.mjs';

const FIELD = 'LLM_QUOTA_LIFETIME_USER_COST_MICROS';
const NAMES = ['openai-deployment.json', 'moduleapi-deployment.json'];
const BACKUP = '.lifetime-10usd.original',
  PENDING = '.lifetime-10usd.pending';
const helper = fileURLToPath(new URL('./public-llm-lifetime-upgrade.py', import.meta.url));
const cli = fileURLToPath(new URL('./public-llm-lifetime-upgrade.mjs', import.meta.url));
const json = (value) => JSON.stringify(value, null, 2) + '\n';
function fixture(t) {
  const root = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'lifetime-upgrade-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const directory = join(root, '.local/state/diplom-public-images/llm');
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  fs.chmodSync(directory, 0o700);
  fs.mkdirSync(join(root, '.local-public-images'), { mode: 0o700 });
  const before = { [NAMES[0]]: syntheticOpenAiDeployment(), [NAMES[1]]: syntheticModuleApiDeployment() };
  for (const name of NAMES) {
    fs.writeFileSync(join(directory, name), json(before[name]), { mode: 0o600 });
  }

  return {
    root,
    directory,
    before,
    operator: lifetimeUpgradeFixture(root),
    lock: join(root, '.local-public-images/.operation.lock'),
    read: (name) => fs.readFileSync(join(directory, name)),
    write: (name, bytes) => fs.writeFileSync(join(directory, name), bytes),
    path: (name) => join(directory, name),
  };
}

async function withHelper(t, harness, work) {
  const spawn = childProcess.spawn;
  const mocked = t.mock.method(childProcess, 'spawn', (command, args, options) => {
    assert.equal(command, 'python3');
    assert.deepEqual(args, ['-I', '-B', helper]);
    assert.deepEqual(options.env, { PATH: '/usr/bin:/bin', LANG: 'C.UTF-8' });

    return spawn(command, ['-I', '-B', '-c', harness, helper], options);
  });
  syncBuiltinESMExports();
  try {
    return await work();
  } finally {
    mocked.mock.restore();
    syncBuiltinESMExports();
  }
}

for (const optionalOperations of [true, false]) {
  test(`guarded check/apply preserves exact originals and optional operations=${optionalOperations}`, async (t) => {
    const f = fixture(t);

    if (!optionalOperations) {
      delete f.before[NAMES[0]].operations;
      f.write(NAMES[0], json(f.before[NAMES[0]]));
    }

    // Unrelated secret/DB paths cannot even be opened; the tool has no need for them.
    for (const name of ['llm.env', 'server.env', 'llm-usage.sqlite']) {
      fs.symlinkSync('/nonexistent/not-readable', f.path(name));
    }
    const originals = Object.fromEntries(NAMES.map((name) => [name, f.read(name)]));
    const stamps = NAMES.map((name) => fs.statSync(f.path(name)).ino);
    const result = { status: 'check', field: FIELD, from: '5000000', to: '10000000', files: NAMES };
    assert.deepEqual(await f.operator.check(), result);
    assert.equal(fs.existsSync(f.lock), false);
    for (const [index, name] of NAMES.entries()) {
      assert.deepEqual(f.read(name), originals[name]);
      assert.equal(fs.statSync(f.path(name)).ino, stamps[index]);
      assert.equal(fs.existsSync(f.path(name + BACKUP)), false);
    }
    assert.deepEqual(await f.operator.apply(), { ...result, status: 'applied' });
    const after = planLifetimeUpgrade(f.before);
    for (const name of NAMES) {
      assert.deepEqual(JSON.parse(f.read(name)), after[name]);
      assert.deepEqual(f.read(name + BACKUP), originals[name]);
      for (const path of [name, name + BACKUP]) {
        const stat = fs.statSync(f.path(path));
        assert.equal(stat.mode & 0o7777, 0o600);
        assert.equal(stat.nlink, 1);
      }
      assert.equal(fs.existsSync(f.path(name + PENDING)), false);
    }
    assert.equal(fs.existsSync(f.lock), false);
    const published = Object.fromEntries(NAMES.map((name) => [name, f.read(name)]));
    await assert.rejects(f.operator.apply, /LIFETIME_UPGRADE_HOLD/);
    for (const name of NAMES) {
      assert.deepEqual(f.read(name), published[name]);
      assert.deepEqual(f.read(name + BACKUP), originals[name]);
    }
    assert.equal(fs.existsSync(f.lock), true);
  });
}
for (const name of NAMES) {
  for (const kind of [
    'cap-other',
    'cap-current',
    'missing-cap',
    'mode',
    'hardlink',
    'symlink',
    'duplicate',
    'constant',
    'oversized',
    'unknown',
  ]) {
    test(`reject ${name}/${kind} before either publication and retain HOLD`, async (t) => {
      const f = fixture(t),
        d = f.before[name];

      if (kind === 'cap-other') {
        d.environment[FIELD] = '5000001';
      }

      if (kind === 'cap-current') {
        d.environment[FIELD] = '10000000';
      }

      if (kind === 'missing-cap') {
        delete d.environment[FIELD];
      }

      if (kind === 'unknown') {
        d.environment.PRIVATE_UNAPPROVED = 'synthetic-never-print';
      }

      f.write(name, json(d));

      if (kind === 'mode') {
        fs.chmodSync(f.path(name), 0o644);
      }

      if (kind === 'hardlink') {
        fs.linkSync(f.path(name), join(f.root, 'alias'));
      }

      if (kind === 'symlink') {
        fs.renameSync(f.path(name), f.path(name + '.real'));
        fs.symlinkSync(f.path(name + '.real'), f.path(name));
      }

      if (kind === 'duplicate') {
        f.write(name, json(d).replace('"environment": {', '"environment": {}, "environment": {'));
      }

      if (kind === 'constant') {
        f.write(name, json(d).replace('"version":', '"version": NaN, "ignored":'));
      }

      if (kind === 'oversized') {
        f.write(name, json(d) + ' '.repeat(16385));
      }

      const before = Object.fromEntries(NAMES.map((n) => [n, f.read(n)]));
      await assert.rejects(f.operator.apply, /HOLD/);
      for (const n of NAMES) {
        assert.deepEqual(f.read(n), before[n]);
        assert.equal(fs.existsSync(f.path(n + BACKUP)), false);
      }
      assert.equal(fs.existsSync(f.lock), true);
    });
  }
}
for (const kind of ['mode', 'symlink']) {
  test(`protected directory ${kind} refuses without publication`, async (t) => {
    const f = fixture(t);

    if (kind === 'mode') {
      fs.chmodSync(f.directory, 0o755);
    } else {
      fs.renameSync(f.directory, f.directory + '.real');
      fs.symlinkSync(f.directory + '.real', f.directory);
    }

    await assert.rejects(f.operator.apply, /HOLD/);
    for (const name of NAMES) {
      assert.deepEqual(JSON.parse(f.read(name)), f.before[name]);
    }
    assert.equal(fs.existsSync(f.lock), true);
  });
}
for (const name of NAMES) {
  for (const suffix of [BACKUP, PENDING]) {
    for (const kind of ['file', 'symlink']) {
      test(`preserve colliding ${name}${suffix} ${kind}`, async (t) => {
        const f = fixture(t),
          path = f.path(name + suffix);

        if (kind === 'file') {
          fs.writeFileSync(path, 'retained evidence', { mode: 0o600 });
        } else {
          fs.symlinkSync('/nonexistent/retained-evidence', path);
        }

        const ino = fs.lstatSync(path).ino;
        await assert.rejects(f.operator.apply, /HOLD/);
        assert.equal(fs.lstatSync(path).ino, ino);

        if (kind === 'file') {
          assert.equal(fs.readFileSync(path, 'utf8'), 'retained evidence');
        }

        for (const n of NAMES) {
          assert.deepEqual(JSON.parse(f.read(n)), f.before[n]);
        }
        assert.equal(fs.existsSync(f.lock), true);
      });
    }
  }
}
test('shared operation lock blocks both check and apply before helper dispatch', async (t) => {
  const f = fixture(t);
  fs.mkdirSync(f.lock, { mode: 0o700 });
  const ino = fs.statSync(f.lock).ino;
  const mocked = t.mock.method(childProcess, 'spawn', () => assert.fail('must not dispatch'));
  syncBuiltinESMExports();
  try {
    await assert.rejects(f.operator.check, /HOLD/);
    await assert.rejects(f.operator.apply, /HOLD/);
  } finally {
    mocked.mock.restore();
    syncBuiltinESMExports();
  }
  assert.equal(fs.statSync(f.lock).ino, ino);
});
for (const point of ['before-first', 'between-pair', 'after-pair']) {
  test(`descriptor inode/bytes drift at ${point} retains evidence and barrier`, async (t) => {
    const f = fixture(t);
    const status =
      point === 'before-first' ? 'ready' : point === 'between-pair' ? 'published-openai' : 'applied';
    await withHelper(
      t,
      `
import os, runpy, sys
m=runpy.run_path(sys.argv[1]); emit=m['emit']
def observed(value):
    if value.get('status') == ${JSON.stringify(status)}:
        p=${JSON.stringify(f.path(NAMES[1]))}
        with open(p,'ab') as fd: fd.write(b' '); fd.flush(); os.fsync(fd.fileno())
    emit(value)
m['main'].__globals__['emit']=observed
m['main']()
`,
      () => assert.rejects(f.operator.apply, /HOLD/),
    );
    assert.equal(fs.existsSync(f.lock), true);
    for (const n of NAMES) {
      assert.deepEqual(JSON.parse(f.read(n + BACKUP)), f.before[n]);
    }
    assert.equal(
      JSON.parse(f.read(NAMES[0])).environment[FIELD],
      point === 'before-first' ? '5000000' : '10000000',
    );
    assert.equal(
      JSON.parse(f.read(NAMES[1])).environment[FIELD],
      point === 'after-pair' ? '10000000' : '5000000',
    );
  });
}
for (const point of ['ready', 'published-openai', 'applied']) {
  test(`same-size descriptor drift at ${point} refuses and keeps HOLD`, async (t) => {
    const f = fixture(t);
    await withHelper(
      t,
      `
import os, runpy, sys
m=runpy.run_path(sys.argv[1]); emit=m['emit']
def observed(value):
    if value.get('status') == ${JSON.stringify(point)}:
        p=${JSON.stringify(f.path(NAMES[1]))}
        with open(p,'r+b') as fd:
            data=fd.read(); changed=data.replace(b'synthetic',b'Synthetic',1)
            assert changed != data and len(changed) == len(data)
            fd.seek(0); fd.write(changed); fd.flush(); os.fsync(fd.fileno())
    emit(value)
m['main'].__globals__['emit']=observed
m['main']()
`,
      () => assert.rejects(f.operator.apply, /HOLD/),
    );
    assert.equal(fs.existsSync(f.lock), true);
    for (const n of NAMES) {
      assert.deepEqual(JSON.parse(f.read(n + BACKUP)), f.before[n]);
    }
  });
}
test('same-byte inode replacement before first publication is not mistaken for stable authority', async (t) => {
  const f = fixture(t);
  await withHelper(
    t,
    `
import os, runpy, sys
m=runpy.run_path(sys.argv[1]); emit=m['emit']
def observed(value):
    if value.get('status') == 'ready':
        p=${JSON.stringify(f.path(NAMES[1]))}
        with open(p,'rb') as fd: data=fd.read()
        os.rename(p,p+'.retained')
        fd=os.open(p,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
        os.write(fd,data); os.fsync(fd); os.close(fd)
    emit(value)
m['main'].__globals__['emit']=observed
m['main']()
`,
    () => assert.rejects(f.operator.apply, /HOLD/),
  );
  assert.equal(fs.existsSync(f.lock), true);
  for (const n of NAMES) {
    assert.deepEqual(JSON.parse(f.read(n)), f.before[n]);
  }
});
test('parent independently rejects helper-proposed extra rate change before COMMIT', async (t) => {
  const f = fixture(t);
  await withHelper(
    t,
    `
import base64, json, runpy, sys
m=runpy.run_path(sys.argv[1]); emit=m['emit']
def observed(value):
    if 'after' in value:
        name='moduleapi-deployment.json'
        d=json.loads(base64.b64decode(value['after'][name]))
        d['environment']['MODULEAPI_INPUT_PRICE_MICROS_PER_MILLION']='7'
        value['after'][name]=base64.b64encode(json.dumps(d).encode()).decode()
    emit(value)
m['main'].__globals__['emit']=observed
m['main']()
`,
    () => assert.rejects(f.operator.apply, /HOLD/),
  );
  for (const n of NAMES) {
    assert.deepEqual(JSON.parse(f.read(n)), f.before[n]);
    assert.equal(fs.existsSync(f.path(n + BACKUP)), false);
  }
  assert.equal(fs.existsSync(f.lock), true);
});
test('second atomic rename failure is an honest partial publication: both originals/pending and HOLD retained', async (t) => {
  const f = fixture(t);
  await withHelper(
    t,
    `
import os, runpy, sys
m=runpy.run_path(sys.argv[1]); rename=os.rename
def observed(src,dst,**kw):
    if dst == 'moduleapi-deployment.json': raise OSError('synthetic rename failure')
    return rename(src,dst,**kw)
os.rename=observed
m['main']()
`,
    () => assert.rejects(f.operator.apply, /HOLD/),
  );
  assert.equal(JSON.parse(f.read(NAMES[0])).environment[FIELD], '10000000');
  assert.equal(JSON.parse(f.read(NAMES[1])).environment[FIELD], '5000000');
  for (const n of NAMES) {
    assert.deepEqual(JSON.parse(f.read(n + BACKUP)), f.before[n]);
  }
  assert.equal(JSON.parse(f.read(NAMES[1] + PENDING)).environment[FIELD], '10000000');
  assert.equal(fs.existsSync(f.lock), true);
});
for (const point of ['ready', 'published-openai', 'applied']) {
  test(`operation lock identity change at ${point} never reports success`, async (t) => {
    const f = fixture(t);
    await withHelper(
      t,
      `
import os, runpy, sys
m=runpy.run_path(sys.argv[1]); emit=m['emit']
def observed(value):
    if value.get('status') == ${JSON.stringify(point)}:
        os.rename(${JSON.stringify(f.lock)}, ${JSON.stringify(f.lock + '.retained')})
        os.mkdir(${JSON.stringify(f.lock)},0o700)
    emit(value)
m['main'].__globals__['emit']=observed
m['main']()
`,
      () => assert.rejects(f.operator.apply, /HOLD/),
    );
    assert.equal(fs.existsSync(f.lock), true);
    assert.equal(fs.existsSync(f.lock + '.retained'), true);
    assert.equal(
      JSON.parse(f.read(NAMES[1])).environment[FIELD],
      point === 'applied' ? '10000000' : '5000000',
    );
  });
}
test('lost final ACK/exit preserves published pair and originals, never unlocks', async (t) => {
  const f = fixture(t);
  await withHelper(
    t,
    `
import os, runpy, sys
m=runpy.run_path(sys.argv[1]); line=m['line']
def observed():
    value=line()
    if value == b'ACK\\n': os._exit(71)
    return value
m['main'].__globals__['line']=observed
m['main']()
`,
    () => assert.rejects(f.operator.apply, /HOLD/),
  );
  for (const n of NAMES) {
    assert.equal(JSON.parse(f.read(n)).environment[FIELD], '10000000');
    assert.deepEqual(JSON.parse(f.read(n + BACKUP)), f.before[n]);
  }
  assert.equal(fs.existsSync(f.lock), true);
});
test('bounded helper timeout cannot release the shared HOLD', { timeout: 10000 }, async (t) => {
  const f = fixture(t);
  await withHelper(t, 'import time; time.sleep(5)', () =>
    assert.rejects(lifetimeUpgradeFixture(f.root, { phaseTimeoutMs: 100 }).apply, /HOLD/),
  );
  assert.equal(fs.existsSync(f.lock), true);
});
test('directory path replacement between publications is rejected by held-dirfd fence', async (t) => {
  const f = fixture(t);
  await withHelper(
    t,
    `
import os, runpy, sys
m=runpy.run_path(sys.argv[1]); emit=m['emit']
def observed(value):
    if value.get('status') == 'published-openai':
        os.rename(${JSON.stringify(f.directory)}, ${JSON.stringify(f.directory + '.retained')})
        os.mkdir(${JSON.stringify(f.directory)},0o700)
    emit(value)
m['main'].__globals__['emit']=observed
m['main']()
`,
    () => assert.rejects(f.operator.apply, /HOLD/),
  );
  assert.equal(fs.existsSync(f.lock), true);
  const held = f.directory + '.retained';
  assert.equal(JSON.parse(fs.readFileSync(join(held, NAMES[0]))).environment[FIELD], '10000000');
  assert.equal(JSON.parse(fs.readFileSync(join(held, NAMES[1]))).environment[FIELD], '5000000');
});
test('helper directory flock refuses competing maintenance', async (t) => {
  const f = fixture(t);
  await withHelper(
    t,
    `
import fcntl, os, runpy, sys
fd=os.open(${JSON.stringify(f.directory)},os.O_RDONLY|os.O_DIRECTORY)
fcntl.flock(fd,fcntl.LOCK_EX|fcntl.LOCK_NB)
runpy.run_path(sys.argv[1])['main']()
`,
    () => assert.rejects(f.operator.apply, /HOLD/),
  );
  for (const n of NAMES) {
    assert.equal(fs.existsSync(f.path(n + BACKUP)), false);
  }
});
test('CLI rejects missing authorization/path/cap overrides without inspecting installed settings', () => {
  for (const args of [
    [],
    ['--apply'],
    ['--check', '/tmp/arbitrary'],
    ['--apply', '--ack-lifetime-5-to-10-usd', '--cap=1'],
  ]) {
    const result = childProcess.spawnSync(process.execPath, [cli, ...args], {
      env: {},
      encoding: 'utf8',
      timeout: 10000,
    });
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /^LIFETIME_UPGRADE_HOLD:/);
    assert.equal(result.stderr.includes('synthetic-never-print'), false);
  }
  const result = childProcess.spawnSync(process.execPath, [cli, '--help'], {
    env: {},
    encoding: 'utf8',
    timeout: 10000,
  });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /Normal reviewed deployment required separately/);
});
