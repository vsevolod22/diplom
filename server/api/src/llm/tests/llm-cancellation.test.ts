import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import test from 'node:test';
import { ConflictException } from '@nestjs/common';
import { followCaller, requireActiveCaller, startResponseScope, watchCaller } from '../llm-cancellation.js';
import { abortDiagnostic, diagnostic } from '../provider-diagnostic.js';

test('admission can subscribe after checking the caller, while chat handles a prior abort immediately', () => {
  const caller = new AbortController();
  caller.abort();
  const standalone = watchCaller(caller.signal);
  const chat = followCaller(caller.signal);

  assert.equal(standalone.controller.signal.aborted, false);
  assert.equal(chat.controller.signal.aborted, true);
  assert.throws(
    () => requireActiveCaller(chat.controller.signal),
    (error) => {
      assert.ok(error instanceof ConflictException);
      assert.deepEqual(error.getResponse(), { errorCode: 'LLM_REQUEST_ABORTED' });
      assert.deepEqual(diagnostic(error), { phase: 'caller_abort', reason: 'aborted' });

      return true;
    },
  );
  chat.detach();
  standalone.detach();
  assert.equal(getEventListeners(caller.signal, 'abort').length, 0);
});

test('the first cancellation reason survives a later deadline or disconnect', () => {
  for (const first of ['deadline', 'caller_abort']) {
    const caller = new AbortController();
    const { controller, detach } = followCaller(caller.signal);
    requireActiveCaller(controller.signal);

    if (first === 'deadline') {
      abortDiagnostic(controller, 'deadline');
    }

    caller.abort();
    abortDiagnostic(controller, 'deadline');
    assert.throws(
      () => requireActiveCaller(controller.signal),
      (error) => {
        assert.deepEqual(diagnostic(error), {
          phase: first,
          reason: first === 'deadline' ? 'timeout' : 'aborted',
        });

        return true;
      },
    );
    detach();
    assert.equal(getEventListeners(caller.signal, 'abort').length, 0);
  }
});

test('failed generation detaches and aborts before releasing the slot, even if release throws', () => {
  const caller = new AbortController();
  const trace: string[] = [];
  const failure = new Error('test release');
  const scope = startResponseScope(caller.signal, () => {
    trace.push('release');
    throw failure;
  });
  scope.controller.signal.addEventListener('abort', () => {
    trace.push(`abort:${getEventListeners(caller.signal, 'abort').length}`);
  });
  assert.equal(getEventListeners(caller.signal, 'abort').length, 1);
  assert.throws(scope.close, (error) => error === failure);
  scope.close();
  caller.abort();
  assert.deepEqual(trace, ['abort:0', 'release']);
});

test('a transferred response keeps its slot until the writer releases it exactly once', () => {
  const caller = new AbortController();
  let releases = 0;
  const scope = startResponseScope(caller.signal, () => releases++);
  const release = scope.transfer();
  scope.close();
  assert.equal(scope.controller.signal.aborted, true);
  assert.equal(caller.signal.aborted, false);
  assert.equal(getEventListeners(caller.signal, 'abort').length, 0);
  assert.equal(releases, 0);
  caller.abort();
  release();
  release();
  scope.close();
  assert.equal(releases, 1);
});
