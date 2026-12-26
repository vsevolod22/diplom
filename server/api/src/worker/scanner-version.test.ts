import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import test from 'node:test';
import { hasPinnedScanner } from './scanner-version.js';

test('scanner probe is bounded, isolated from caller env and requires a successful pinned version', (t) => {
  const cases = [
    { status: 0, stdout: 'Version: 0.69.3', accepted: true },
    { status: 0, stdout: 'Version: 0.69.3\r\nVulnerability DB:\r\n', accepted: true },
    { status: 0, stdout: 'Version: 0.69.30', accepted: false },
    { status: 0, stdout: 'Version: 0.69.3-dev', accepted: false },
    { status: 1, stdout: 'Version: 0.69.3', accepted: false },
    { status: null, stdout: undefined, accepted: false },
  ];
  let calls = 0;
  t.after(() => {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  });
  t.mock.method(childProcess, 'spawnSync', (command: string, args: string[], options: unknown) => {
    assert.equal(command, '/usr/local/bin/trivy');
    assert.deepEqual(args, ['--version']);
    assert.deepEqual(options, {
      timeout: 5000,
      maxBuffer: 4096,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      env: { PATH: '/usr/local/bin:/usr/bin:/bin', HOME: '/tmp' },
    });

    return cases[calls++];
  });
  syncBuiltinESMExports();

  for (const { accepted } of cases) {
    assert.equal(hasPinnedScanner(), accepted);
  }

  assert.equal(calls, cases.length);
});
