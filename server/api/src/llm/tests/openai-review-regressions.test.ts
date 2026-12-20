import assert from 'node:assert/strict';
import test from 'node:test';
import { fork } from 'node:child_process';
import { observeOpenAiUsage, openAiReserve } from '../openai-usage.js';
import { makeOpenAiPolicy } from './openai-core.fixture.js';

const kinds = [
  'resolved-promise',
  'rejected-promise',
  'resolving-thenable',
  'rejecting-thenable',
  'throwing-then',
  'scalar-number',
  'scalar-null',
  'scalar-object',
  'rejected-poisoned-catch',
] as const;
const scenarios = [
  ...kinds.flatMap((kind) =>
    ['propagate', 'catch-return', 'catch-stall'].map((behavior) => ({ kind, behavior, stage: 'send' })),
  ),
  ...['propagate', 'catch-return', 'catch-stall'].map((behavior) => ({
    kind: 'rejected-promise',
    behavior,
    stage: 'guard',
  })),
];
for (const { kind, behavior, stage } of scenarios) {
  test(
    `${stage} invalid result ${kind}/${behavior}: latch rejection, abort, consume rejection, no accounting/acceptance`,
    { timeout: 10000 },
    async () => {
      const child = fork(
        new URL('./openai-send-rejection.seed.ts', import.meta.url),
        [kind, behavior, stage],
        { stdio: ['ignore', 'pipe', 'pipe', 'ipc'] },
      );
      let stdout = '',
        stderr = '';
      child.stdout!.on('data', (chunk) => {
        stdout += String(chunk);
      });
      child.stderr!.on('data', (chunk) => {
        stderr += String(chunk);
      });
      const timer = setTimeout(() => child.kill(), 5000);
      try {
        const message = await new Promise<unknown>((resolve, reject) => {
          child.once('message', resolve);
          child.once('error', reject);
          child.once('exit', (code) => {
            if (code !== 0) {
              reject(new Error('isolated diagnostic child failed'));
            }
          });
        });
        const code = await new Promise<number | null>((resolve) => {
          if (child.exitCode !== null) {
            resolve(child.exitCode);
          } else {
            child.once('exit', resolve);
          }
        });
        assert.equal(code, 0);
        assert.equal(stdout, '');
        assert.equal(stderr, '');
        assert.deepEqual(message, {
          unhandled: 0,
          sent: 1,
          observed: 0,
          accepted: false,
          aborted: true,
          failure: { phase: 'dispatch_guard', reason: 'rejected' },
        });
      } finally {
        clearTimeout(timer);

        if (child.exitCode === null) {
          child.kill();
        }
      }
    },
  );
}

test('zero prompt usage stays abnormal/source-only; completion0 with paid positive input remains valid', () => {
  const policy = makeOpenAiPolicy(),
    reserve = openAiReserve(100, policy);
  const paidInput = observeOpenAiUsage(
    { prompt_tokens: 20, completion_tokens: 0, total_tokens: 20 },
    reserve,
    policy,
  );
  assert.deepEqual(paidInput, {
    normal: true,
    input: 20,
    output: 0,
    costMicros: 20,
    source: 'server-estimated-configured-rates-not-invoice',
  });
  for (const completion of [0, 1, 20]) {
    const zero = observeOpenAiUsage(
      { prompt_tokens: 0, completion_tokens: completion, total_tokens: completion },
      reserve,
      policy,
    );
    assert.deepEqual(zero, { normal: false, source: 'server-estimated-configured-rates-not-invoice' });
    assert.ok(Object.isFrozen(zero));
    assert.equal(Object.hasOwn(zero, 'costMicros'), false);
  }
});
