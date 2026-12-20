import assert from 'node:assert/strict';
import test from 'node:test';
import { HttpException } from '@nestjs/common';
import {
  createOpenAiPolicy,
  checkedOpenAiPolicy,
  OPENAI_ENDPOINT,
  OPENAI_MODEL,
  type OpenAiPolicy,
} from '../openai-policy.js';
import {
  prepareOpenAiSummary,
  prepareOpenAiChat,
  checkedOpenAiPrepared,
  validateOpenAiPreparedReply,
  type OpenAiPrepared,
} from '../openai-prepared-request.js';
import { diagnostic } from '../provider-diagnostic.js';
import { PUBLIC_IMAGE_PROFILE } from '../../oci/public-image-policy.js';
import { validateReply } from '../response.js';
import { validateChatReply } from '../history-contract.js';
import type { ReportContext, SafeFinding } from '../report-context.js';
import {
  makeOpenAiPolicy,
  openAiSettings,
  openAiPrompts,
  openAiReport,
  openAiHistory,
  openAiReply,
  openAiText,
} from './openai-core.fixture.js';

const configuration = (error: unknown) =>
  error instanceof HttpException &&
  error.getStatus() === 503 &&
  (error.getResponse() as { errorCode: string }).errorCode === 'LLM_CONFIGURATION_UNAVAILABLE';

test('OpenAI policy is explicit snapshot/approval/prices/budget only, disabled/incomplete/alternate models never default', () => {
  assert.equal(OPENAI_MODEL, 'gpt-5.4-mini-2026-03-17');
  assert.equal(OPENAI_ENDPOINT, 'https://api.openai.com/v1/chat/completions');
  const policy = makeOpenAiPolicy();
  assert.ok(Object.isFrozen(policy));
  assert.equal(policy.provider, 'OpenAI');
  for (const patch of [
    { enabled: false },
    { enabled: undefined },
    { routingApproved: false },
    { retention: 'no-storage' },
    { model: 'gpt-5.4-mini' },
    { model: 'gpt-4o-mini' },
    { model: 'openai/gpt-5.4-mini-2026-03-17' },
    { model: 'dots-studio/dots-3-note-preview:free' },
    { revision: '' },
    { revision: 'bad revision' },
    { inputPriceMicrosPerMillion: 0 },
    { outputPriceMicrosPerMillion: 0 },
    { requestBudgetMicros: 0 },
    { inputPriceMicrosPerMillion: '1000000' },
    { requestBudgetMicros: NaN },
    { outputTokens: 4097 },
    { timeoutMs: 90001 },
    { requestBytes: 262145 },
    { responseBytes: 65537 },
    { inputTokens: 65537 },
    { findings: 1001 },
    { endpoint: 'https://invalid.example' },
    { temperature: 0 },
    { apiKey: 'synthetic' },
  ]) {
    assert.equal(
      createOpenAiPolicy({ ...openAiSettings, ...patch }, openAiPrompts),
      null,
      JSON.stringify(patch),
    );
  }
  for (const field of Object.keys(openAiSettings)) {
    const missing: Record<string, unknown> = { ...openAiSettings };
    delete missing[field];
    assert.equal(createOpenAiPolicy(missing, openAiPrompts), null, field);
  }
  for (const prompts of [
    { ...openAiPrompts, summary: '' },
    { ...openAiPrompts, chat: 'x'.repeat(16385) },
    { ...openAiPrompts, summary: 'bad\u0000prompt' },
    { ...openAiPrompts, template: 'extra' },
  ]) {
    assert.equal(createOpenAiPolicy(openAiSettings, prompts), null);
  }
});

test('policy version binds exact settings and immutable server prompts; policy copies/forged and cross-instance prepared objects have no authority', () => {
  const mutable = { ...openAiPrompts },
    settings = { ...openAiSettings };
  const policy = createOpenAiPolicy(settings, mutable)!;
  mutable.summary = 'Changed prompt';
  settings.outputTokens = 1;
  assert.equal(checkedOpenAiPolicy(policy).summary, openAiPrompts.summary);
  assert.ok(Object.isFrozen(checkedOpenAiPolicy(policy)));
  const equal = makeOpenAiPolicy();
  assert.equal(equal.version, policy.version);
  for (const candidate of [
    createOpenAiPolicy(openAiSettings, { ...openAiPrompts, chat: 'Another prompt' })!,
    makeOpenAiPolicy({ inputPriceMicrosPerMillion: 1 }),
    makeOpenAiPolicy({ requestBudgetMicros: 99999 }),
    makeOpenAiPolicy({ revision: 'offline-v2' }),
  ]) {
    assert.notEqual(candidate.version, policy.version);
  }
  assert.throws(() => checkedOpenAiPolicy({ ...policy }), configuration);
  const request = prepareOpenAiSummary(openAiReport, policy);
  assert.throws(() => checkedOpenAiPrepared(request, equal), configuration);
  for (const forged of [
    { ...request },
    { ...request, policyVersion: equal.version },
    JSON.parse(JSON.stringify(request)),
  ]) {
    assert.throws(() => checkedOpenAiPrepared(forged as OpenAiPrepared, policy), configuration);
  }
  assert.throws(() => prepareOpenAiSummary(openAiReport, { ...policy } as OpenAiPolicy), configuration);
});

test('summary/chat wire has direct-Russian selected server prompt, strict closed schema, none reasoning, storefalse and no temperature/router fallback', () => {
  const policy = makeOpenAiPolicy();
  for (const [request, input] of [
    [prepareOpenAiSummary(openAiReport, policy), openAiReport],
    [prepareOpenAiChat(openAiHistory, policy), openAiHistory],
  ] as const) {
    assert.ok(Object.isFrozen(request) && Object.isFrozen(request.reserve));
    checkedOpenAiPrepared(request, policy);
    const wire = JSON.parse(request.body);
    assert.deepEqual(
      Object.keys(wire).sort(),
      [
        'model',
        'max_completion_tokens',
        'reasoning_effort',
        'n',
        'stream',
        'store',
        'service_tier',
        'response_format',
        'messages',
      ].sort(),
    );
    assert.equal(wire.model, OPENAI_MODEL);
    assert.equal(wire.max_completion_tokens, policy.outputTokens);
    assert.equal(wire.reasoning_effort, 'none');
    assert.equal(wire.n, 1);
    assert.equal(wire.stream, false);
    assert.equal(wire.store, false);
    assert.equal(wire.service_tier, 'default');
    assert.equal(wire.messages[0].content, openAiPrompts[request.operation]);
    assert.deepEqual(JSON.parse(wire.messages[1].content), input);
    assert.equal(wire.response_format.type, 'json_schema');
    assert.equal(wire.response_format.json_schema.strict, true);
    const schema = wire.response_format.json_schema.schema;
    assert.equal(schema.additionalProperties, false);
    assert.deepEqual(schema.required.sort(), Object.keys(schema.properties).sort());

    if (request.operation === 'summary') {
      assert.equal(schema.properties.hypotheses.maxItems, 6);
      assert.equal(schema.properties.hypotheses.items.additionalProperties, false);
    } else {
      assert.equal(schema.properties.text.maxLength, 600);
      assert.equal(schema.properties.citations.maxItems, 3);
    }

    assert.equal(request.reserve.input, Buffer.byteLength(request.body) + 1024);
    assert.equal(request.reserve.output, policy.outputTokens);
    assert.ok(request.reserve.costMicros > 0);
  }
});

test('preparation snapshots authorized evidence without getters/toJSON/cycles/exotic objects, rejects invalid report/history shapes and budget', () => {
  const policy = makeOpenAiPolicy();
  let reads = 0;
  const getter = Object.defineProperty({ ...openAiReport }, 'findings', {
    enumerable: true,
    get() {
      reads++;

      return [];
    },
  });
  const cycle: Record<string, unknown> = { ...openAiReport };
  cycle.coverage = cycle;
  for (const value of [
    getter,
    cycle,
    {
      ...openAiReport,
      toJSON() {
        reads++;

        return openAiReport;
      },
    },
    { ...openAiReport, [Symbol('extra')]: 'bad' },
    { ...openAiReport, findings: [] },
    { ...openAiReport, profile: 'unknown' },
    { ...openAiReport, profile: PUBLIC_IMAGE_PROFILE },
    { ...openAiReport, findingCount: 2 },
    { ...openAiReport, findings: [openAiReport.findings[0], openAiReport.findings[0]], findingCount: 2 },
    { ...openAiReport, scanId: 'bad' },
    { ...openAiReport, findings: [{ ...openAiReport.findings[0], raw: 'extra' }] },
    { ...openAiReport, coverage: new Date() },
  ]) {
    assert.throws(() => prepareOpenAiSummary(value as ReportContext, policy), configuration);
  }
  assert.equal(reads, 0);
  const mutable = structuredClone(openAiReport),
    request = prepareOpenAiSummary(mutable, policy),
    body = request.body;
  mutable.findings[0].findingId = 'secret-0-999';
  mutable.reportVersion = 'd'.repeat(64);
  assert.equal(request.body, body);
  assert.doesNotThrow(() => validateOpenAiPreparedReply(request, policy, openAiReply()));
  for (const patch of [
    { question: 'password=synthetic' },
    { history: { ...openAiHistory.history, epoch: 'bad' } },
    { omission: { ...openAiHistory.omission, selectedFindingIds: [] } },
    { history: { ...openAiHistory.history, userTurns: [{ id: 'bad' }] } },
  ]) {
    assert.throws(() => prepareOpenAiChat({ ...openAiHistory, ...patch }, policy), configuration);
  }
  assert.throws(
    () => prepareOpenAiSummary(openAiReport, makeOpenAiPolicy({ requestBudgetMicros: 1 })),
    configuration,
  );
  assert.throws(
    () => prepareOpenAiSummary(openAiReport, makeOpenAiPolicy({ requestBytes: 100 })),
    configuration,
  );
});

test('public prepared evidence retains exact cited package/CVE authority and Russian guards without granting uncited findings', () => {
  const first: SafeFinding = {
    check: 'vuln',
    findingId: `vuln-${'a'.repeat(64)}`,
    severity: 'HIGH',
    cveId: 'CVE-2026-1234',
    identifierKind: 'cve',
    ecosystem: 'deb',
    packageName: 'libc6',
    installedVersion: '1.0',
    fixedVersion: null,
    severitySources: ['nvd'],
    provenanceRef: `target-${'b'.repeat(64)}`,
    fixedVersionReported: false,
    advisoryState: 'unknown',
  };
  const second: SafeFinding = {
    ...first,
    findingId: `vuln-${'c'.repeat(64)}`,
    cveId: 'CVE-2026-5678',
    packageName: 'other-library',
  };
  const context: ReportContext = {
    ...openAiReport,
    profile: PUBLIC_IMAGE_PROFILE,
    requestedChecks: ['vuln'],
    findings: [first, second],
    findingCount: 2,
    coverage: {
      ...openAiReport.coverage,
      secret: { outcome: 'unknown', reason: 'CHECK_NOT_REQUESTED' },
      vuln: { outcome: 'checked', findingCount: 2 },
    },
    omittedEvidence:
      'All free text, URLs, credentials, env and raw output excluded; package identities and versions are sanitized scanner facts',
  };
  const policy = makeOpenAiPolicy(),
    request = prepareOpenAiSummary(context, policy);
  const answer = (text: string) => ({
    scanId: context.scanId,
    digest: context.digest,
    platform: context.platform,
    reportVersion: context.reportVersion,
    hypotheses: [{ text, citations: [first.findingId] }],
  });
  const text = 'В указанной находке сообщено об уязвимости. Применимость требует проверки.';
  assert.deepEqual(validateOpenAiPreparedReply(request, policy, answer(text)), {
    operation: 'summary',
    value: validateReply(answer(text), context, true),
  });
  for (const bad of [
    'Пакет other-library.',
    'Проверить CVE-2026-5678.',
    'Проверить libc6. This finding is safe.',
  ]) {
    assert.throws(
      () => validateOpenAiPreparedReply(request, policy, answer(bad)),
      (error) => {
        assert.ok(error instanceof HttpException);
        assert.equal(error.getStatus(), 502);
        assert.equal(diagnostic(error)?.phase, bad.includes('This') ? 'language' : 'grounding');

        return true;
      },
    );
  }
});

test('prepared replies reuse existing exact source/Russian validators; no translation/repair and narrower schema caps are independently checked', () => {
  const policy = makeOpenAiPolicy();
  for (const operation of ['summary', 'chat'] as const) {
    const request =
      operation === 'summary'
        ? prepareOpenAiSummary(openAiReport, policy)
        : prepareOpenAiChat(openAiHistory, policy);
    const input = openAiReply(operation);
    const result = validateOpenAiPreparedReply(request, policy, input);
    assert.equal(result.operation, operation);
    assert.deepEqual(
      result.value,
      operation === 'summary'
        ? validateReply(input, openAiReport, true)
        : validateChatReply(input, openAiReport, true),
    );
    assert.ok(
      JSON.stringify(result.value).includes(openAiText),
      'double space is preserved, not auto-repaired',
    );
    for (const text of ['This finding needs review.', 'Проверить CVE-2099-9999.']) {
      assert.throws(
        () => validateOpenAiPreparedReply(request, policy, openAiReply(operation, text)),
        (error) => {
          assert.ok(error instanceof HttpException);
          assert.equal(error.getStatus(), 502);
          assert.equal(diagnostic(error)?.phase, text.startsWith('This') ? 'language' : 'grounding');

          return true;
        },
      );
    }
    assert.throws(() =>
      validateOpenAiPreparedReply(request, policy, { ...input, digest: `sha256:${'d'.repeat(64)}` }),
    );
    const bad =
      operation === 'summary'
        ? { ...input, hypotheses: [{ text: openAiText, citations: ['foreign-finding'] }] }
        : { ...input, citations: ['foreign-finding'] };
    assert.throws(() => validateOpenAiPreparedReply(request, policy, bad));
    assert.throws(() =>
      validateOpenAiPreparedReply(
        request,
        policy,
        openAiReply(operation, 'я'.repeat(operation === 'summary' ? 321 : 601)),
      ),
    );
  }
  const request = prepareOpenAiSummary(openAiReport, policy);
  assert.throws(() =>
    validateOpenAiPreparedReply(request, policy, {
      ...openAiReply(),
      hypotheses: Array.from({ length: 7 }, () => ({ text: openAiText, citations: ['secret-0-1'] })),
    }),
  );
});
