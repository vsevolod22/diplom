// OFFLINE ONLY. Synthetic errors and provider transport; no host/runtime key or network.
import assert from 'node:assert/strict';
import test from 'node:test';
import { EventEmitter } from 'node:events';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtemp, rm } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import https, { request as namedHttpsRequest } from 'node:https';
import {
  classifyErrorBody,
  observeResponse,
  installHttpsObserver,
  syntheticInput,
  executeProbe,
  runApiDiagnostic,
  emitApiHarness,
  trustedCheckpointHashes,
  syntheticResidual,
  SOURCE_FILES,
  ERROR_BYTES,
  DRAIN_MS,
  DEADLINE_MS,
} from './public-chat-provider-diagnostic.mjs';
const attemptId = '00000000-0000-4000-8000-000000000066';
const encode = (value) => Buffer.from(JSON.stringify(value));

test('synthetic residual uses actual identifier masks, emits finite words only and refuses other reports', async () => {
  await modules();
  const masks = {
    ...(await import('../server/api/src/llm/remediation-identifiers.ts')),
    ...(await import('../server/api/src/llm/russian-text.ts')),
  };
  const { report } = syntheticInput();
  const reply = (text) => ({ text, sources: [{ finding: report.findings[0] }] });
  const out = syntheticResidual(
    reply('Покрытие неполное: coverage unknown для пакета fixture-package.'),
    report,
    masks,
  );
  assert.deepEqual(out.words, ['coverage', 'unknown']);
  assert.equal(out.category, 'language_rejected');
  assert.equal(out.paragraphs[0].citationMatch, true);
  for (const text of [
    'CANARY_PRIVATE_VALUE',
    'secret=abc',
    'https://private.example',
    'sk-or-private',
    'ZyxPrivateValue',
  ]) {
    const value = syntheticResidual(reply(text), report, masks);
    assert.ok(!JSON.stringify(value).includes(text));
    assert.deepEqual(value.words, []);
  }
  assert.throws(() => syntheticResidual(reply('coverage'), { ...report, scanId: 'private' }, masks));
  assert.throws(() =>
    syntheticResidual(
      { text: 'coverage', sources: [{ finding: { packageName: 'private' } }] },
      report,
      masks,
    ),
  );
  const bounded = syntheticResidual(reply('coverage '.repeat(30)), report, masks);
  assert.equal(bounded.words.length, 12);
  assert.ok(bounded.words.every((word) => /^[A-Za-z][A-Za-z0-9_.-]{0,24}$/.test(word)));
});
const privateMarker = 'PRIVATE_CANARY_KEY_AND_USER_TEXT_NEVER_EXPORT';
const source = () => readFileSync(new URL('./public-chat-provider-diagnostic.mjs', import.meta.url), 'utf8');
const checkpoint = () =>
  readFileSync(
    new URL(
      '../.local-public-images/llm-deployments/deploy-76eb7a61e0da2e108210bc773b964d35/summary-current/operation-evidence/build-checkpoint.json',
      import.meta.url,
    ),
  );

test('producer selects exactly18 deployed hashes from the pinned440 checkpoint, not current local source', () => {
  const hashes = trustedCheckpointHashes(checkpoint());
  assert.deepEqual(Object.keys(hashes), [...SOURCE_FILES]);
  assert.equal(Object.keys(hashes).length, 18);
  assert.equal(
    hashes['remediation-identifiers.ts'],
    '720eae09792a5e8b57e5ab6a727a411166793538e62b024c84e2724127c539d5',
  );
  const code = emitApiHarness(attemptId);
  assert.ok(code.includes(JSON.stringify(hashes)));
  assert.ok(!code.includes('7561632427a23ff445507d0e86533e9c8a452df1f93a4c939f43292aa941abf0'));
});

for (const mutation of ['wrong_digest', 'missing', 'duplicate', 'path_mismatch']) {
  test(`trusted checkpoint refuses ${mutation} before emission`, () => {
    const document = JSON.parse(checkpoint());
    const index = document.source.files.findIndex((entry) => entry.path === 'server/api/src/llm/policy.ts');
    assert.ok(index >= 0);

    if (mutation === 'wrong_digest') {
      document.source.files[index].digest = '0'.repeat(64);
    }

    if (mutation === 'missing') {
      document.source.files.splice(index, 1);
    }

    if (mutation === 'duplicate') {
      document.source.files.push({ ...document.source.files[index] });
    }

    if (mutation === 'path_mismatch') {
      document.source.files[index].path = 'server/api/src/llm/../llm/policy.ts';
    }

    assert.throws(() => trustedCheckpointHashes(encode(document)), { message: 'DIAGNOSTIC_REFUSED' });
  });
}

test('checkpoint cannot accept an alternate expected pin or non-byte input', () => {
  assert.throws(() => trustedCheckpointHashes(checkpoint().toString()), { message: 'DIAGNOSTIC_REFUSED' });
  assert.throws(() => trustedCheckpointHashes(Buffer.from('{}'), '0'.repeat(64)), {
    message: 'DIAGNOSTIC_REFUSED',
  });
});

for (const [message, param, category] of [
  [
    'Invalid JSON schema: items is required',
    'response_format.json_schema.schema.properties.citations.items',
    'schema_invalid',
  ],
  ['Unsupported parameter', 'reasoning', 'unsupported_parameter'],
  ['No eligible endpoints', 'provider.only', 'no_eligible_endpoint'],
  ['Privacy retention policy', 'provider.data_collection', 'privacy_policy'],
  ['context length limit', 'max_tokens', 'token_limit'],
]) {
  test(`finite error classifier: ${category}`, () => {
    const out = classifyErrorBody(
      encode({ error: { message, param, metadata: { raw: privateMarker }, user: privateMarker } }),
      400,
    );
    assert.equal(out.category, category);
    assert.equal(out.param, param);
    assert.equal(out.jsonValid, true);
    assert.equal(JSON.stringify(out).includes(privateMarker), false);
    assert.deepEqual(
      Object.keys(out).sort(),
      ['status', 'read', 'bytes', 'category', 'param', 'paramPresent', 'jsonValid', 'nestedJson'].sort(),
    );
  });
}

test('unknown, malicious param and nested provider JSON cannot export arbitrary strings', () => {
  for (const param of [privateMarker, 'messages[0].content', 'response_format\nCANARY', '__proto__']) {
    const out = classifyErrorBody(encode({ error: { message: privateMarker, param } }), 400);
    assert.equal(out.param, 'unknown');
    assert.equal(out.paramPresent, true);
    assert.equal(out.category, 'unknown');
    assert.equal(JSON.stringify(out).includes(privateMarker), false);
  }
  const out = classifyErrorBody(
    encode({
      error: {
        metadata: {
          raw: JSON.stringify({
            error: {
              message: 'Invalid schema: required',
              param: 'response_format.json_schema.schema',
              private: privateMarker,
            },
          }),
        },
      },
    }),
    400,
  );
  assert.equal(out.category, 'schema_invalid');
  assert.equal(out.nestedJson, true);
  assert.equal(out.param, 'response_format.json_schema.schema');
  assert.equal(JSON.stringify(out).includes(privateMarker), false);
});

test('classifier bounds UTF8, JSON, byte count, status and incomplete reads without raw exceptions', () => {
  for (const bytes of [Buffer.from('{bad'), Buffer.from([0xff]), Buffer.from('null')]) {
    const out = classifyErrorBody(bytes, 400);
    assert.equal(out.category, 'unknown');
    assert.equal(out.param, 'unknown');
  }
  assert.equal(classifyErrorBody(Buffer.alloc(ERROR_BYTES + 1), 400).read, 'limit');
  assert.equal(classifyErrorBody(Buffer.alloc(ERROR_BYTES + 1), 400).bytes, ERROR_BYTES);
  for (const reason of ['limit', 'timeout', 'aborted', 'io_error']) {
    const out = classifyErrorBody(encode({ error: { message: 'Invalid schema' } }), 400, reason);
    assert.equal(out.read, reason);
    assert.equal(out.category, 'unknown');
    assert.equal(out.jsonValid, false);
  }
  assert.equal(classifyErrorBody(encode({}), privateMarker).status, 0);
});
class Message extends EventEmitter {
  constructor(statusCode) {
    super();
    this.statusCode = statusCode;
    this.headers = { 'x-private': privateMarker };
    this.pauses = 0;
  }
  pause() {
    this.pauses++;
  }
}

test('2xx bypasses observer synchronously, preserving original message and unread successful body', () => {
  const message = new Message(200),
    events = [];
  observeResponse(
    message,
    (value) => events.push(value),
    () => assert.fail('success body must never be observed'),
  );
  assert.deepEqual(events, [message]);
  assert.equal(message.listenerCount('data'), 0);
  assert.equal(message.pauses, 0);
});

test('non2xx consumes at most8KiB in memory then forwards the identical message/status/headers once', () => {
  const message = new Message(400),
    events = [],
    metadata = [];
  const bytes = encode({ error: { message: 'Invalid schema: items required', param: 'response_format' } });
  observeResponse(
    message,
    (value) => events.push(value),
    (value) => metadata.push(value),
  );
  message.emit('data', bytes.subarray(0, 8));
  message.emit('data', bytes.subarray(8));
  assert.equal(events.length, 0);
  message.emit('end');
  assert.deepEqual(events, [message]);
  assert.equal(metadata[0].category, 'schema_invalid');
  assert.equal(message.headers['x-private'], privateMarker);
  assert.equal(message.listenerCount('data'), 0);
  assert.equal(bytes.toString().includes('Invalid schema'), true, 'no mutation of transport-owned chunks');
  message.emit('end');
  assert.equal(events.length, 1);
});

test('oversized error stops before buffering excess and immediately returns to production failure processing', () => {
  const message = new Message(400),
    events = [],
    meta = [];
  observeResponse(
    message,
    (value) => events.push(value),
    (value) => meta.push(value),
  );
  message.emit('data', Buffer.alloc(ERROR_BYTES));
  message.emit('data', Buffer.alloc(1));
  assert.equal(events.length, 1);
  assert.equal(meta[0].read, 'limit');
  assert.equal(meta[0].bytes, ERROR_BYTES);
  assert.equal(message.listenerCount('data'), 0);
});

test('2s drain and absolute abort both forward once, retaining no classifier/raw body on incomplete reads', () => {
  for (const reason of ['timeout', 'aborted']) {
    const message = new Message(400),
      controller = new AbortController(),
      events = [],
      meta = [];
    let tick;
    observeResponse(
      message,
      (value) => events.push(value),
      (value) => meta.push(value),
      {
        signal: controller.signal,
        setTimer: (callback, ms) => {
          assert.equal(ms, DRAIN_MS);
          tick = callback;

          return 1;
        },
        clearTimer: () => {},
      },
    );
    message.emit('data', Buffer.from('{"error":'));

    if (reason === 'timeout') {
      tick();
    } else {
      controller.abort();
    }

    assert.equal(events.length, 1);
    assert.equal(meta[0].read, reason);
    assert.equal(meta[0].jsonValid, false);
    tick();
    controller.abort();
    assert.equal(events.length, 1);
  }
  assert.equal(DEADLINE_MS, 90_000);
  assert.ok(DRAIN_MS < DEADLINE_MS);
});

test('HTTPS interception preserves exact original options/agent and forbids another request; restore is process-local', () => {
  let callback,
    passed,
    syncs = 0;
  const request = { synthetic: true };
  const original = function (options, listener) {
    passed = options;
    callback = listener;

    return request;
  };
  const module = { request: original };
  const options = {
    hostname: 'openrouter.ai',
    path: '/api/v1/chat/completions',
    method: 'POST',
    agent: { createConnection() {} },
    headers: { authorization: privateMarker },
  };
  const observer = installHttpsObserver(
    () => assert.fail(),
    undefined,
    module,
    () => {
      syncs++;
    },
  );
  let response;
  assert.equal(
    module.request(options, (value) => {
      response = value;
    }),
    request,
  );
  assert.equal(passed, options);
  assert.equal(passed.agent, options.agent);
  assert.equal(observer.requests(), 1);
  callback(new Message(200));
  assert.equal(response.statusCode, 200);
  assert.equal(observer.status(), 200);
  assert.throws(() => module.request(options, () => {}));
  observer.restore();
  assert.equal(module.request, original);
  assert.equal(syncs, 2);
});

test('builtin ESM named HTTPS request binding is restored without any network call', () => {
  const before = namedHttpsRequest;
  const observer = installHttpsObserver(() => assert.fail('no request permitted in this test'));
  assert.notEqual(namedHttpsRequest, before);
  assert.equal(namedHttpsRequest, https.request);
  assert.equal(observer.requests(), 0);
  observer.restore();
  assert.equal(namedHttpsRequest, before);
});

test('observer cannot authorize another endpoint, path, method, port or direct connection', () => {
  for (const patch of [
    { hostname: 'outside.invalid' },
    { path: '/other' },
    { method: 'GET' },
    { port: 443 },
    { agent: null },
  ]) {
    let calls = 0;
    const module = {
      request: () => {
        calls++;
      },
    };
    const observer = installHttpsObserver(
      () => {},
      undefined,
      module,
      () => {},
    );
    assert.throws(() =>
      module.request(
        {
          hostname: 'openrouter.ai',
          path: '/api/v1/chat/completions',
          method: 'POST',
          agent: { createConnection() {} },
          ...patch,
        },
        () => {},
      ),
    );
    assert.equal(calls, 0);
    observer.restore();
  }
});

async function modules() {
  const require = createRequire(new URL('../server/api/package.json', import.meta.url));
  process.env.TSX_DISABLE_CACHE = '1';
  await import(pathToFileURL(require.resolve('tsx')).href);
  const load = (path) => import(new URL(`../server/api/src/llm/${path}`, import.meta.url).href);
  const [provider, context, contract, policy, diagnostics, quotas] = await Promise.all([
    load('openrouter-provider.ts'),
    load('history-context.ts'),
    load('history-contract.ts'),
    load('policy.ts'),
    load('provider-diagnostic.ts'),
    load('tests/quota-fixtures.ts'),
  ]);

  return { ...provider, ...context, ...contract, ...policy, ...diagnostics, ...quotas };
}

for (const mode of ['success', 'http400', 'invalid-language', 'before-send']) {
  test(`real provider/preparation/validation and disposable SQLite accounting: ${mode}`, async () => {
    const m = await modules();
    const policy = m.policyFromEnvironment({
      LLM_ENABLED: 'true',
      LLM_FREE_ONLY: 'true',
      LLM_MODEL: m.PUBLIC_FREE_MODEL,
      LLM_PROVIDER_ALLOWLIST: m.PUBLIC_FREE_PROVIDER,
      LLM_POLICY_REVISION: 'synthetic-test',
      LLM_ROUTING_APPROVED: 'true',
      LLM_REGION: 'global',
      LLM_RETENTION: 'no-training',
      LLM_TIMEOUT_MS: '90000',
      LLM_REQUEST_BYTES: '262144',
      LLM_RESPONSE_BYTES: '65536',
      LLM_MAX_FINDINGS: '1000',
      LLM_OUTPUT_TOKENS: '4096',
      LLM_REQUEST_BUDGET_USD: '0',
      LLM_INPUT_PRICE_PER_MILLION_USD: '0',
      LLM_OUTPUT_PRICE_PER_MILLION_USD: '0',
      LLM_REQUEST_PRICE_USD: '0',
    });
    assert.equal(m.publicFreePolicy(policy), true);
    const { report, head, question } = syntheticInput();
    assert.deepEqual(head.turns, []);
    assert.deepEqual(head.decisions, []);
    const { prepared } = m.selectHistoryContext(report, head, question, policy, 65536);
    const root = await mkdtemp(join(tmpdir(), 'diagnostic-quota-offline-'));
    const ledger = new m.FixtureQuotaLedger(join(root, 'llm-usage.sqlite'), m.quotaPolicy);
    let calls = 0;
    const transport = Object.assign(async () => assert.fail('unguarded transport forbidden'), {
      sendGuarded: async (_url, init, guard) => {
        calls++;
        assert.equal(init.body, prepared.body);
        assert.equal(init.redirect, 'error');

        if (mode === 'before-send') {
          throw new Error(privateMarker);
        }

        guard(() => {});

        if (mode === 'http400') {
          return new Response(JSON.stringify({ error: { message: privateMarker } }), { status: 400 });
        }

        return new Response(
          JSON.stringify({
            model: policy.model,
            choices: [
              {
                finish_reason: 'stop',
                message: {
                  role: 'assistant',
                  content: JSON.stringify({
                    scanId: report.scanId,
                    digest: report.digest,
                    platform: report.platform,
                    reportVersion: report.reportVersion,
                    text:
                      mode === 'invalid-language'
                        ? 'Unknown coverage requires review.'
                        : 'Сканер сообщил о находке; полнота остальных проверок неизвестна.',
                    citations: [report.findings[0].findingId],
                  }),
                },
              },
            ],
            usage: { prompt_tokens: 100, completion_tokens: 30, cost: 0 },
          }),
          { headers: { 'content-type': 'application/json' } },
        );
      },
    });
    const provider = new m.OpenRouterProvider('fixture_diagnostic_key_never_real_1234', transport);
    const unrelated = ledger.reserve(
      {
        subject: 'existing-user',
        scanId: 'existing-scan',
        reportVersion: report.reportVersion,
        policyVersion: policy.version,
        requestHash: 'e'.repeat(64),
      },
      { input: 100, output: 100, costMicros: 0 },
    );
    ledger.dispatch(unrelated);
    const before = ledger.snapshot('existing-user', 'existing-scan');
    try {
      const result = await executeProbe({
        attemptId,
        provider,
        prepared,
        policy,
        report,
        ledger,
        validate: m.validateChatReply,
        diagnostic: m.diagnostic,
        phases: m.FAILURE_PHASES,
        reasons: m.FAILURE_REASONS,
        signal: new AbortController().signal,
      });
      assert.equal(calls, 1, JSON.stringify(result));
      assert.equal(JSON.stringify(result).includes(privateMarker), false);
      assert.equal(JSON.stringify(result).includes('Сканер сообщил'), false);
      assert.equal(result.posts, mode === 'before-send' ? 0 : 1);
      assert.equal(result.status, mode === 'success' ? 'PASS' : 'FAIL');
      assert.equal(result.russian, mode === 'success');
      const view = ledger.snapshot(`diagnostic-chat:${attemptId}`, report.scanId);

      if (mode === 'http400') {
        assert.equal(result.accounting, 'dispatched-held-consumption-unknown');
        assert.equal(view.user.held.output, 4096);
        assert.deepEqual(result.diagnostic, { phase: 'headers', reason: 'http_error' });
      } else if (mode === 'before-send') {
        assert.equal(result.accounting, 'released-before-dispatch');
        assert.equal(view.user.held.output, 0);
      } else {
        assert.equal(result.accounting, 'settled-provider-reported-not-invoice');
        assert.equal(view.user.used.output, 30);
      }

      assert.deepEqual(ledger.snapshot('existing-user', 'existing-scan').user.held, before.user.held);
    } finally {
      ledger.close();
      await rm(root, { recursive: true, force: true });
    }
  });
}

test('default, import and source emission are inert; native refuses the host before filesystem/key/ledger access', async () => {
  const path = fileURLToPath(new URL('./public-chat-provider-diagnostic.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [path], { encoding: 'utf8', timeout: 10_000 });
  assert.equal(result.status, 2);
  assert.equal(JSON.parse(result.stdout).nativeExecuted, false);
  const code = emitApiHarness(attemptId);
  assert.ok(code.endsWith('}\n'));
  assert.ok(code.includes('await runApiDiagnostic('));
  for (const name of SOURCE_FILES) {
    assert.ok(code.includes(name));
  }
  const check = spawnSync(process.execPath, ['--input-type=module', '--check'], {
    input: code,
    encoding: 'utf8',
    timeout: 10_000,
  });
  assert.equal(check.status, 0);
  assert.equal(check.stdout, '');
  await assert.rejects(runApiDiagnostic(attemptId, {}), (error) => error.message === 'DIAGNOSTIC_REFUSED');
  assert.throws(() => emitApiHarness('../bad'));
});

test('source keeps API-only factory/key, original TLS transport, source/identity fences, one-shot marker and quota pipeline', () => {
  const code = source();
  assert.match(code, /module\.request = original;\s+sync\(\)/);

  for (const required of [
    "process.cwd() !== '/app/server/api'",
    'process.getuid?.() !== 65532',
    "process.env.OPENROUTER_API_KEY_FILE !== '/run/secrets/public_openrouter_key'",
    "'wx', 0o600",
    'productionProvider(process.env, openRouterTransportForPolicy(policy))',
    'selectHistoryContext(report, head, question, policy,',
    'runtime.ledger()',
    'ledger.reserve(',
    'ledger.dispatch(reservation)',
    'ledger.observe(reservation, observation)',
    'if (reservation && !dispatched)',
    'prepared.reserve',
  ]) {
    assert.ok(code.includes(required), required);
  }
  for (const forbidden of [
    'fetch(',
    'https.request(',
    'http.request(',
    'tlsConnect(',
    'rejectUnauthorized: false',
    'console.log(',
    'console.error(',
    'process.env)',
    'error.stack',
    'process.stdout.write(error',
    'writeFile(raw',
    'writeFile(bytes',
  ]) {
    assert.equal(code.includes(forbidden), false, forbidden);
  }
});
