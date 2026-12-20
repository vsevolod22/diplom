import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { HttpException } from '@nestjs/common';
import {
  diagnoseOpenAiHttp,
  openAiHttpHeaders,
  openAiErrorBody,
  readOpenAiHttpError,
  OPENAI_ERROR_BODY_BYTES,
  OPENAI_ERROR_BODY_MS,
} from '../openai-http-diagnostic.js';
import { diagnose, diagnosticHeaders, carryDiagnostic } from '../provider-diagnostic.js';
import { OpenAiProvider } from '../openai-provider.js';
import { createOpenAiRuntime } from '../provider-runtime.js';
import { QuotaLedger } from '../quota-ledger.js';
import { quotaPolicyFromEnvironment } from '../quota-policy.js';
import { quotaEnv } from './quota-fixtures.js';
import { makeOpenAiPolicy, openAiReport, syntheticOpenAiKey } from './openai-core.fixture.js';

const bytes = (value: unknown) => Buffer.from(JSON.stringify(value));
const payload = bytes({
  error: {
    code: 'invalid_json_schema',
    param: 'response_format',
    message: 'synthetic-private',
    type: 'synthetic-private',
  },
  private: 'synthetic-private',
});
const expected = {
  'X-LLM-Provider-Status': '400',
  'X-LLM-Provider-Error-Code': 'invalid_json_schema',
  'X-LLM-Provider-Error-Param': 'response_format',
};
const statusOnly = { 'X-LLM-Provider-Status': '400' };

test('HTTP metadata projects exact finite members only, is immutable and carries through public diagnostics without raw fields', () => {
  const error = diagnoseOpenAiHttp(diagnose(new Error('unavailable'), 'headers', 'http_error'), 400, payload);
  assert.deepEqual(openAiHttpHeaders(error), expected);
  diagnoseOpenAiHttp(error, 500, bytes({ error: { code: 'server_error' } }));
  const carried = carryDiagnostic(error, new Error('public'));
  assert.deepEqual(diagnosticHeaders(carried), {
    'X-LLM-Failure-Phase': 'headers',
    'X-LLM-Failure-Reason': 'http_error',
    ...expected,
  });
  assert.doesNotMatch(
    JSON.stringify(carried) + JSON.stringify(diagnosticHeaders(carried)),
    /synthetic-private|message|type/,
  );
  assert.deepEqual(openAiHttpHeaders({ status: 400, code: 'invalid_json_schema' }), {});
  for (const body of [
    bytes({ error: { code: 'synthetic-private', param: 'messages[0].content', message: 'private' } }),
    Buffer.from('{'),
    Buffer.from([255]),
    bytes({ error: [] }),
  ]) {
    assert.deepEqual(openAiHttpHeaders(diagnoseOpenAiHttp({}, 400, body)), statusOnly);
  }
  for (const status of [200, 199, 600, 400.5, '400']) {
    assert.deepEqual(openAiHttpHeaders(diagnoseOpenAiHttp({}, status, payload)), {});
  }
});

test('accumulator accepts exact byte/chunk bounds but discards partial or overflowing bodies', () => {
  assert.equal(OPENAI_ERROR_BODY_BYTES, 8192);
  assert.equal(OPENAI_ERROR_BODY_MS, 1000);
  const exact = openAiErrorBody(8192);
  assert.equal(exact.append(Buffer.concat([payload, Buffer.alloc(8192 - payload.length, 32)])), true);
  assert.deepEqual(openAiHttpHeaders(exact.finish({}, 400, true)), expected);
  for (const mode of ['bytes', 'chunks', 'partial', 'policy-limit'] as const) {
    const body = openAiErrorBody(mode === 'policy-limit' ? payload.length - 1 : 8192);
    const accepted = body.append(payload);

    if (mode === 'policy-limit') {
      assert.equal(accepted, false);
    }

    if (mode === 'bytes') {
      assert.equal(body.append(Buffer.alloc(8193)), false);
    }

    if (mode === 'chunks') {
      for (let i = 1; i < 256; i++) {
        assert.equal(body.append(new Uint8Array()), true);
      }
      assert.equal(body.append(new Uint8Array()), false);
    }

    assert.deepEqual(openAiHttpHeaders(body.finish({}, 400, mode !== 'partial')), statusOnly);
  }
});

test('injected response reader rejects unsafe framing and bounds stalled/aborted streams without awaiting cancellation', async () => {
  const unsafeHeaders: Record<string, string>[] = [
    { 'content-type': 'text/plain' },
    { 'content-type': 'application/json', 'content-length': '8193' },
    { 'content-type': 'application/json', 'content-encoding': 'gzip' },
    { 'content-type': 'application/json', 'content-length': String(payload.length + 1) },
  ];
  for (const headers of unsafeHeaders) {
    const error = await readOpenAiHttpError(
      {},
      new Response(payload, { status: 400, headers }),
      new AbortController().signal,
      8192,
    );
    assert.deepEqual(openAiHttpHeaders(error), statusOnly);
  }
  for (const mode of ['abort', 'deadline'] as const) {
    let canceled = false;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(payload);
      },
      cancel() {
        canceled = true;

        return new Promise<void>(() => {});
      },
    });
    const controller = new AbortController(),
      start = performance.now();
    const pending = readOpenAiHttpError(
      {},
      new Response(stream, { status: 400, headers: { 'content-type': 'application/json' } }),
      controller.signal,
      8192,
    );

    if (mode === 'abort') {
      controller.abort();
    }

    assert.deepEqual(openAiHttpHeaders(await pending), statusOnly);
    assert.ok(performance.now() - start < 2500);
    assert.equal(canceled, true);
  }
});

test('guarded injected transport HTTP400 exposes safe headers, never observes fake usage, and retains dispatched liability after reopen', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'openai-http-diagnostic-')),
    path = join(dir, 'llm-usage.sqlite');
  const policy = makeOpenAiPolicy(),
    quota = quotaPolicyFromEnvironment({
      ...quotaEnv,
      LLM_QUOTA_USER_COST_USD: '1',
      LLM_QUOTA_SCAN_COST_USD: '1',
    })!;
  let ledger = new QuotaLedger(path, quota, Date.now, true),
    sends = 0,
    observations = 0;
  const runtime = createOpenAiRuntime(
    {
      policy,
      accountingRevision: 'synthetic-http',
      maxConcurrent: 1,
      spending: { userBudgetMicros: quota.user.costMicros, scanBudgetMicros: quota.scan.costMicros },
    },
    quota,
    () =>
      new OpenAiProvider(policy, syntheticOpenAiKey, {
        async sendGuarded(_endpoint, _init, guard) {
          guard(() => {
            sends++;

            return undefined;
          });

          return new Response(payload, { status: 400, headers: { 'content-type': 'application/json' } });
        },
      }),
  );
  assert.ok(runtime);
  try {
    const operation = runtime.prepareSummary(openAiReport),
      binding = {
        subject: 'synthetic-owner',
        scanId: openAiReport.scanId,
        reportVersion: openAiReport.reportVersion,
        policyVersion: policy.version,
        requestHash: operation.hash,
      };
    const attempt = operation.reserveAttempt(ledger, binding);
    await assert.rejects(
      attempt.generate(
        new AbortController().signal,
        (action) => action(),
        () => {
          observations++;
        },
      ),
      (error) => {
        assert.ok(error instanceof HttpException);
        assert.deepEqual(error.getResponse(), { errorCode: 'LLM_PROVIDER_UNAVAILABLE' });
        assert.deepEqual(diagnosticHeaders(error), {
          'X-LLM-Failure-Phase': 'headers',
          'X-LLM-Failure-Reason': 'http_error',
          ...expected,
        });

        return true;
      },
    );
    attempt.release();
    ledger.close();
    ledger = new QuotaLedger(path, quota);
    const snapshot = ledger.snapshot(binding.subject, binding.scanId);
    assert.deepEqual(snapshot.scan.held, operation.reserve);
    assert.deepEqual(snapshot.scan.used, { input: 0, output: 0, costMicros: 0 });
    assert.equal(sends, 1);
    assert.equal(observations, 0);
  } finally {
    ledger.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
