import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyRunnerFailure, observeRunnerTask } from './non-ai-runner-failure.mjs';
test('finite diagnostic selects only owned stack frame and allowed error code, never raw data', () => {
  const error = new TypeError('private-message-token');
  error.code = 'EPIPE';
  error.stack =
    'TypeError: private-message-token\n at external (/private/user/provider.js:1:2)\n at close (/private/user/tests-e2e/non-ai-batch-acceptance.mjs:121:17)';
  const result = classifyRunnerFailure(error, 'ipc-finish');
  assert.deepEqual(result, {
    stage: 'ipc-finish',
    errorClass: 'TypeError',
    code: 'EPIPE',
    source: 'non-ai-batch-acceptance.mjs',
    line: 121,
    column: 17,
  });
  assert.doesNotMatch(JSON.stringify(result), /private|provider|token/);
});
test('unknown rejection values, forged private codes/stages and throwing getters are not logged', () => {
  for (const value of [
    null,
    'private-token',
    { code: 'private-token', stack: 'private-token' },
    Object.create(null, {
      name: {
        get() {
          throw new Error('do not invoke');
        },
      },
      stack: {
        get() {
          throw new Error('do not invoke');
        },
      },
    }),
  ]) {
    const result = classifyRunnerFailure(value, 'private-token');
    assert.deepEqual(result, {
      stage: 'unclassified',
      errorClass: 'UNCLASSIFIED',
      code: 'UNCLASSIFIED',
      source: 'UNCLASSIFIED',
    });
  }
});
test('detached IPC/deadline failures are observed with a terminal handler instead of an unhandled rejection', async () => {
  const failures = [];
  for (const stage of ['ipc-diagnose', 'ipc-finish', 'deadline-close']) {
    await observeRunnerTask(Promise.reject(new Error('private-message')), stage, (diagnostic) =>
      failures.push(diagnostic),
    );
  }
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(
    failures.map((value) => value.stage),
    ['ipc-diagnose', 'ipc-finish', 'deadline-close'],
  );
  assert.ok(failures.every((value) => value.errorClass === 'Error'));
  assert.doesNotMatch(JSON.stringify(failures), /private-message/);
});
test('successful task records no failure; test does not infer the historical unhandled cause', async () => {
  let calls = 0;
  await observeRunnerTask(Promise.resolve('not-output'), 'ipc-finish', () => calls++);
  assert.equal(calls, 0);
});
