import test from 'node:test';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import {
  diagnosticContracts,
  HEADER_NAMES,
  finiteHeaders,
  finiteFailure,
  finiteErrorFrame,
  captureResponseDiagnostics,
  safeRunnerFailure,
} from './native-h7v3-finite-diagnostics.mjs';
import {
  DIAGNOSTIC_ACKS,
  DIAGNOSTIC_SLOT,
  WORK,
  recoveryMode,
  diagnosticHistoryEligible,
  diagnosticCompletionPreserved,
  historyAdmission,
  RecoveryChatGate,
  captureVisualIfAllowed,
} from './native-h7v3-recovery-7f.mjs';
import { MODEL, SCAN, BASE, QUESTION } from './native-h7v3-paid-sol.mjs';
const c = await diagnosticContracts(),
  SECRET = 'PRIVATE_SENTINEL_NEVER_LOG_THIS';
const noLeak = (x) => assert.equal(JSON.stringify(x).includes(SECRET), false);
const binding = {
  scanId: SCAN,
  digest: 'sha256:' + 'a'.repeat(64),
  platform: 'linux/amd64',
  reportVersion: 'b'.repeat(64),
};
const epoch = '00000000-0000-4000-8000-000000000001',
  mutation = '00000000-0000-4000-8000-000000000002',
  turn = '00000000-0000-4000-8000-000000000003';
const frame = {
  ...binding,
  v: 1,
  seq: 0,
  deliveryMode: 'validated-completed-reply',
  nativeProviderStream: false,
  epoch,
  revision: 4,
  mutationId: mutation,
  turnId: turn,
};
const errorFrame = () => ({ ...frame, type: 'error', errorCode: 'LLM_UNAVAILABLE', receipt: 'unavailable' });
function response(body, { status = 200, type = 'application/x-ndjson', headers = {} } = {}) {
  const requested = [];

  return {
    requested,
    status: () => status,
    headerValue: async (name) => {
      assert.ok(name === 'content-type' || HEADER_NAMES.includes(name));
      requested.push(name);

      return name === 'content-type' ? type : (headers[name] ?? null);
    },
    text: async () => body,
  };
}

test('headers use exact authoritative phase/reason/grounding constants', () => {
  const source = {};
  c.diagnostic.diagnoseGrounding(source, 'version_label', 0, {
    sourceRelation: 'no_cited_value_match',
    lexicalClass: 'ascii_identity',
    boundaryClass: 'end',
  });
  const h = c.diagnostic.diagnosticHeaders(source),
    lower = Object.fromEntries(Object.entries(h).map(([k, v]) => [k.toLowerCase(), v]));
  assert.deepEqual(finiteHeaders(lower, c), h);
});
test('language metadata reconstructed by authoritative finite factory', () => {
  const h = {
    'x-llm-failure-phase': 'language',
    'x-llm-failure-reason': 'not_russian',
    'x-llm-language-index': '0',
    'x-llm-language-reason': 'residual_latin',
    'x-llm-language-token-class': 'unknown',
  };
  assert.deepEqual(finiteHeaders(h, c), {
    'X-LLM-Failure-Phase': 'language',
    'X-LLM-Failure-Reason': 'not_russian',
    'X-LLM-Language-Reason': 'residual_latin',
    'X-LLM-Language-Index': '0',
    'X-LLM-Language-Token-Class': 'unknown',
  });
});
test('unknown phase/reason/free-text/oversize values never become diagnostics', () => {
  for (const h of [
    { 'x-llm-failure-phase': SECRET, 'x-llm-failure-reason': 'invalid_content' },
    { 'x-llm-failure-phase': 'content', 'x-llm-failure-reason': SECRET },
    { 'x-llm-failure-phase': 'content', 'x-llm-failure-reason': 'x'.repeat(129) },
  ]) {
    assert.deepEqual(finiteHeaders(h, c), {});
    noLeak(finiteHeaders(h, c));
  }
});
test('malformed predicate/index/witness drops unsafe details, never coerces index', () => {
  const base = {
    'x-llm-failure-phase': 'grounding',
    'x-llm-failure-reason': 'unknown_identifier',
    'x-llm-grounding-predicate': 'version_label',
    'x-llm-grounding-index': '0',
  };
  for (const patch of [
    { 'x-llm-grounding-predicate': SECRET },
    { 'x-llm-grounding-index': '12' },
    { 'x-llm-grounding-index': '-1' },
    { 'x-llm-grounding-index': '00' },
    { 'x-llm-grounding-source-relation': SECRET },
  ]) {
    const out = finiteHeaders({ ...base, ...patch }, c);
    noLeak(out);
    assert.ok(!Object.values(out).includes('12'));
    assert.ok(!Object.values(out).includes('-1'));
  }
});
test('provider HTTP diagnostic fields validated through actual server factory', () => {
  const out = finiteHeaders(
    {
      'x-llm-failure-phase': 'headers',
      'x-llm-failure-reason': 'http_error',
      'x-llm-provider-status': '429',
      'x-llm-provider-error-code': 'rate_limit_exceeded',
      'x-llm-provider-error-param': 'messages',
    },
    c,
  );
  assert.equal(out['X-LLM-Provider-Status'], '429');
  assert.equal(out['X-LLM-Provider-Error-Code'], 'rate_limit_exceeded');
  const bad = finiteHeaders(
    {
      'x-llm-failure-phase': 'headers',
      'x-llm-failure-reason': 'http_error',
      'x-llm-provider-status': '502',
      'x-llm-provider-error-code': SECRET,
      'x-llm-provider-error-param': SECRET,
    },
    c,
  );
  assert.equal(bad['X-LLM-Provider-Status'], '502');
  assert.equal(bad['X-LLM-Provider-Error-Code'], undefined);
  noLeak(bad);
});
test('provider status200/malformed or unrelated phase does not imply upstream error', () => {
  for (const status of ['200', '600', '429 ' + SECRET]) {
    const out = finiteHeaders(
      {
        'x-llm-failure-phase': 'headers',
        'x-llm-failure-reason': 'http_error',
        'x-llm-provider-status': status,
      },
      c,
    );
    assert.equal(out['X-LLM-Provider-Status'], undefined);
    noLeak(out);
  }
  assert.equal(
    finiteHeaders(
      {
        'x-llm-failure-phase': 'language',
        'x-llm-failure-reason': 'not_russian',
        'x-llm-provider-status': '429',
      },
      c,
    )['X-LLM-Provider-Status'],
    undefined,
  );
});
test('header getters are not invoked or echoed', () => {
  let called = false;
  const h = {};
  Object.defineProperty(h, 'x-llm-failure-phase', {
    get() {
      called = true;
      throw Error(SECRET);
    },
  });
  assert.deepEqual(finiteHeaders(h, c), {});
  assert.equal(called, false);
});
test('strict shared provider schema validates terminal.failure and rejects extras/inconsistent kinds', () => {
  assert.deepEqual(
    finiteFailure(
      {
        errorCode: 'LLM_PROVIDER_RATE_LIMITED',
        providerFailure: { kind: 'rate_limited', status: 429, retryAfterSeconds: 60 },
      },
      c,
    ),
    {
      errorCode: 'LLM_PROVIDER_RATE_LIMITED',
      providerFailure: { kind: 'rate_limited', status: 429, retryAfterSeconds: 60 },
    },
  );
  for (const v of [
    { errorCode: 'LLM_PROVIDER_RATE_LIMITED', providerFailure: { kind: 'auth_failed', status: 429 } },
    {
      errorCode: 'LLM_PROVIDER_RATE_LIMITED',
      providerFailure: { kind: 'rate_limited', status: 429, raw: SECRET },
    },
    { errorCode: SECRET },
    { errorCode: 'SECRET_PROVIDER_CONTENT' },
  ]) {
    assert.equal(finiteFailure(v, c), null);
  }
});
test('JSON known application code projection drops arbitrary messages/body but not finite code', () => {
  const out = finiteFailure({ errorCode: 'LLM_HISTORY_CAPACITY', message: SECRET, conversation: SECRET }, c);
  assert.deepEqual(out, { errorCode: 'LLM_HISTORY_CAPACITY' });
  noLeak(out);
});
test('shared error frame schema rejects malformed/boundary/extra fields and never retains identity', () => {
  const out = finiteErrorFrame(errorFrame(), c);
  assert.deepEqual(out, { failure: { errorCode: 'LLM_UNAVAILABLE' }, receipt: 'unavailable' });
  assert.equal(JSON.stringify(out).includes(SCAN), false);
  for (const patch of [{ errorCode: SECRET }, { raw: SECRET }, { receipt: SECRET }, { revision: -1 }]) {
    assert.equal(finiteErrorFrame({ ...errorFrame(), ...patch }, c), null);
  }
});
test('valid terminal error and numeric receipt captured BEFORE full parser failure', async () => {
  const receipt = {
    input: 100,
    output: 10,
    costMicros: 120,
    source: 'server-estimated-configured-rates-not-invoice',
  };
  const wire =
    JSON.stringify({ ...frame, type: 'usage', usage: receipt }) +
    '\n' +
    JSON.stringify({ ...errorFrame(), seq: 1, receipt: 'accepted' }) +
    '\n';
  const records = [];
  const observed = await captureResponseDiagnostics(
    response(wire, {
      headers: {
        'x-llm-failure-phase': 'grounding',
        'x-llm-failure-reason': 'unknown_identifier',
        'x-llm-grounding-predicate': 'version_label',
        'x-llm-grounding-index': '0',
      },
    }),
    c,
    (x) => records.push(x),
  );
  assert.equal(records[0].bodyInspection, 'not-read');
  assert.equal(records.at(-1).terminal.failure.errorCode, 'LLM_UNAVAILABLE');
  assert.deepEqual(records.at(-1).usageReceipt, receipt);
  const wrongContext = { ...binding, epoch, revision: 2, disclosure: { provider: 'OpenAI' } };
  const parser = c.chat.createChatFrameParser(wrongContext, '00000000-0000-4000-8000-000000000099');
  assert.throws(() => parser.accept(JSON.parse(observed.raw.split('\n')[0])));
  assert.equal(records.at(-1).headers['X-LLM-Grounding-Predicate'], 'version_label');
});
test('non200 headers and finite application failure captured before caller throws', async () => {
  const records = [];
  const r = response(JSON.stringify({ errorCode: 'LLM_INVALID_RESPONSE', message: SECRET }), {
    status: 502,
    type: 'application/json',
    headers: {
      'x-llm-failure-phase': 'language',
      'x-llm-failure-reason': 'not_russian',
      'x-llm-language-index': '0',
      'x-llm-language-reason': 'mixed',
      'x-llm-language-token-class': 'unknown',
      'set-cookie': SECRET,
    },
  });
  await captureResponseDiagnostics(r, c, (x) => records.push(x));
  assert.equal(records.at(-1).httpStatus, 502);
  assert.equal(records.at(-1).applicationFailure.errorCode, 'LLM_INVALID_RESPONSE');
  noLeak(records);
  assert.equal(r.requested.includes('set-cookie'), false);
});
test('JSON nested terminal.failure captured finite without full response/context retention', async () => {
  const records = [];
  await captureResponseDiagnostics(
    response(
      JSON.stringify({
        outcome: 'failed',
        failure: {
          errorCode: 'LLM_PROVIDER_AUTH_FAILED',
          providerFailure: { kind: 'auth_failed', status: 401 },
        },
        question: SECRET,
        reply: SECRET,
      }),
      { type: 'application/json' },
    ),
    c,
    (x) => records.push(x),
  );
  assert.equal(records.at(-1).terminal.failure.providerFailure.status, 401);
  assert.equal(records.at(-1).terminalFailureCaptured, true);
  noLeak(records);
});
test('malformed frame/JSON/body free text and extra fields never logged', async () => {
  for (const [body, type] of [
    [SECRET, 'application/json'],
    [JSON.stringify({ ...errorFrame(), raw: SECRET }) + '\n', 'application/x-ndjson'],
    [JSON.stringify({ failure: { errorCode: SECRET }, message: SECRET }), 'application/json'],
    [JSON.stringify({ type: 'delta', text: SECRET }) + '\n', 'application/x-ndjson'],
  ]) {
    const records = [];
    await captureResponseDiagnostics(response(body, { type }), c, (x) => records.push(x));
    noLeak(records);
    assert.equal(records.at(-1).terminalFailureCaptured, false);
  }
});
test('body read failure retains prior safe headers, no error text leak', async () => {
  const records = [],
    r = response('');
  r.text = async () => {
    throw Error(SECRET);
  };
  await assert.rejects(
    captureResponseDiagnostics(r, c, (x) => records.push(x)),
    /RESPONSE_BODY_UNAVAILABLE/,
  );
  assert.equal(records.at(-1).bodyInspection, 'unavailable');
  noLeak(records);
});
test('oversize body and invalid EOF retain finite diagnostics only', async () => {
  const records = [];
  await assert.rejects(
    captureResponseDiagnostics(response(SECRET + 'x'.repeat(196609)), c, (x) => records.push(x)),
    /CHAT_WIRE_BOUND/,
  );
  assert.equal(records.at(-1).bodyInspection, 'over-bound');
  noLeak(records);
  const eof = [];
  await captureResponseDiagnostics(response(JSON.stringify(errorFrame())), c, (x) => eof.push(x));
  assert.equal(eof.at(-1).bodyInspection, 'ndjson-bound-or-eof-invalid');
});
test('safe exception logging never echoes arbitrary uppercase message or name', () => {
  noLeak(safeRunnerFailure({ name: SECRET, message: SECRET }));
  assert.deepEqual(safeRunnerFailure({ name: SECRET, message: 'UNKNOWN_SECRET_TEXT' }), {
    type: 'Error',
    code: 'UI_SCHEMA_OR_IO_FAILURE',
  });
});
test('diagnostic visual capture never invokes screenshot callback; unknown modes fail closed', async () => {
  let screenshots = 0;
  const screenshot = async () => {
    screenshots++;
    throw Error(SECRET);
  };
  for (const mode of ['diagnostic', 'inert', 'unknown', undefined]) {
    assert.equal(await captureVisualIfAllowed(mode, screenshot), false);
  }
  assert.equal(screenshots, 0);
  assert.equal(
    await captureVisualIfAllowed('recovery', async () => {
      screenshots++;
    }),
    true,
  );
  assert.equal(screenshots, 1);
});
test('all runner screenshots remain exclusively inside recovery-only visual gate', async () => {
  const source = await readFile(new URL('./native-h7v3-recovery-7f.mjs', import.meta.url), 'utf8');
  const start = source.indexOf('const captured = await captureVisualIfAllowed(mode, async () => {');
  const end = source.indexOf('\n    });', start);
  assert.ok(start > 0 && end > start);
  assert.equal((source.slice(start, end).match(/\.screenshot\(/g) ?? []).length, 2);
  assert.equal(
    (
      source
        .slice(0, start)
        .concat(source.slice(end))
        .match(/\.screenshot\(/g) ?? []
    ).length,
    0,
  );
  assert.ok(source.includes("'DISABLED_DIAGNOSTIC_JSON_ONLY'"));
});
const prior = { summary: 1, chat: 1, summarySucceeded: true, summaryHash: 'c'.repeat(64) };
const context = () => ({
  ...binding,
  epoch,
  revision: 2,
  enabled: true,
  policyVersion: 'd'.repeat(64),
  disclosure: {
    provider: 'OpenAI',
    model: MODEL,
    monetaryLimit: 'uncapped',
    requestBudgetMicros: null,
    userBudgetMicros: null,
    scanBudgetMicros: null,
    costBasis: 'server-estimated-configured-rates-not-invoice',
    retention: 'no-training',
    zeroDataRetentionVerified: false,
  },
});
const history = () => ({
  epoch,
  revision: 2,
  pending: null,
  decisions: [],
  turns: [
    {
      state: 'failed',
      mutationId: '00000000-0000-4000-8000-000000000004',
      id: turn,
      question: 'synthetic question',
    },
  ],
});
const request = () => ({
  epoch,
  revision: 2,
  mutationId: mutation,
  reportVersion: binding.reportVersion,
  question: QUESTION,
  consent: { accepted: true, policyVersion: context().policyVersion },
});
test('distinct diagnostic mode requires NEW paid GO and a distinct append-only slot', () => {
  assert.equal(recoveryMode([...DIAGNOSTIC_ACKS]), 'diagnostic');
  assert.notEqual(DIAGNOSTIC_SLOT, WORK);
  assert.throws(() => recoveryMode(['--diagnostic-chat-once']));
  assert.throws(() => recoveryMode(DIAGNOSTIC_ACKS.slice(0, -1)));
  assert.equal(recoveryMode([]), 'inert');
});
test('diagnostic admission requires exactly1failed/rev2/noPending with same context and no decisions', () => {
  assert.equal(diagnosticHistoryEligible(history(), context()), true);
  for (const patch of [
    { turns: [] },
    { revision: 0 },
    { revision: 4 },
    { pending: {} },
    { turns: [{ state: 'completed' }] },
    { decisions: [{}] },
  ]) {
    assert.equal(diagnosticHistoryEligible({ ...history(), ...patch }, context()), false);
  }
  assert.equal(historyAdmission('diagnostic', history(), context()), true);
  assert.equal(historyAdmission('recovery', history(), context()), false);
});
test('diagnostic gate preserves old1/1 and forbids summary/repeated chat/old failed mutation', async () => {
  const original = structuredClone(prior),
    head = history();
  let reserved = 0;
  const gate = new RecoveryChatGate(
    prior,
    async () => {
      reserved++;
    },
    { diagnostic: true },
  );
  assert.equal(await gate.consume(BASE + '/llm/chat', request()), false);
  assert.throws(() => gate.arm(context(), { ...head, revision: 0 }), /HISTORY_NOT_ONE_FAILED_REV2/);
  gate.arm(context(), head);
  assert.equal(await gate.consume(BASE + '/llm/summary', request()), false);
  assert.equal(
    await gate.consume(BASE + '/llm/chat', { ...request(), mutationId: head.turns[0].mutationId }),
    false,
  );
  assert.equal(await gate.consume(BASE + '/llm/chat', request()), true);
  assert.equal(await gate.consume(BASE + '/llm/chat', request()), false);
  assert.equal(reserved, 1);
  assert.deepEqual(prior, original);
});
test('completion must retain exact failed turn then append completed turn, no eviction/reset', () => {
  const before = history(),
    after = { ...before, revision: 4, turns: [structuredClone(before.turns[0]), { state: 'completed' }] };
  assert.equal(diagnosticCompletionPreserved(before, after), true);
  assert.equal(diagnosticCompletionPreserved(before, { ...after, turns: [{ state: 'completed' }] }), false);
  assert.equal(diagnosticCompletionPreserved(before, { ...after, revision: 2 }), false);
  const edited = structuredClone(after);
  edited.turns[0].question = 'changed';
  assert.equal(diagnosticCompletionPreserved(before, edited), false);
  assert.deepEqual(before, history());
});
