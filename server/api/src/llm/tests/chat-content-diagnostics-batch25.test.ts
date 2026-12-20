import assert from 'node:assert/strict';
import test from 'node:test';
import { HttpException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { HistoryStore } from '../history-store.js';
import {
  HISTORY,
  bytes,
  hashValue,
  reportBinding,
  validateChatReply,
  type HistoryHead,
} from '../history-contract.js';
import { prepareOpenAiChat, validateOpenAiPreparedReply } from '../openai-prepared-request.js';
import {
  diagnosticHeaders,
  carryDiagnostic,
  diagnose,
  diagnostic,
  FAILURE_REASONS,
  diagnoseChatContent,
  chatContentDiagnostic,
  CHAT_CONTENT_PREDICATES,
} from '../provider-diagnostic.js';
import { makeOpenAiPolicy, openAiHistory, openAiReport } from './openai-core.fixture.js';

const text = 'Сканер сообщил о находке; требуется проверка.';
const answer = () => ({ ...reportBinding(openAiReport), text, citations: ['secret-0-1'] });
const policy = makeOpenAiPolicy();
const prepared = prepareOpenAiChat(openAiHistory, policy);
const validate = (value: unknown) => validateOpenAiPreparedReply(prepared, policy, value);
function rejection(action: () => unknown) {
  let caught: unknown;
  try {
    action();
  } catch (error) {
    caught = error;
  }
  assert.ok(caught instanceof HttpException, 'invalid content must fail with a controlled HTTP error');
  assert.equal(caught.getStatus(), 502);
  assert.deepEqual(caught.getResponse(), { errorCode: 'LLM_INVALID_RESPONSE' });
  const headers = diagnosticHeaders(caught);
  assert.ok(Object.keys(headers).length >= 2, 'rejections need finite diagnostics');
  assert.deepEqual(diagnosticHeaders(carryDiagnostic(caught, new Error('synthetic wrapper'))), headers);
  for (const [key, value] of Object.entries(headers)) {
    assert.match(key, /^X-LLM-[A-Za-z-]+$/);
    assert.match(value, /^[a-z][a-z0-9_]{0,63}$|^\d{1,2}$/);
    assert.ok(!value.includes('batch25-private-marker'));
  }

  return headers;
}

const cases: [string, () => unknown][] = [
  ['shape', () => validate({ ...answer(), extra: 'batch25-private-marker' })],
  [
    'missing field',
    () => {
      const { text: omitted, ...rest } = answer();
      assert.equal(omitted, text);

      return validate(rest);
    },
  ],
  ['binding', () => validate({ ...answer(), reportVersion: 'd'.repeat(64) })],
  ['citation missing', () => validate({ ...answer(), citations: ['batch25-private-marker'] })],
  ['citation duplicate', () => validate({ ...answer(), citations: ['secret-0-1', 'secret-0-1'] })],
  ['citation count', () => validate({ ...answer(), citations: ['a', 'b', 'c', 'd'] })],
  ['citation type', () => validate({ ...answer(), citations: [null] })],
  ['cleanText', () => validate({ ...answer(), text: 'Проверить <batch25-private-marker> вручную.' })],
  ['empty text', () => validate({ ...answer(), text: ' ' })],
  [
    'narrative alphabet',
    () => validate({ ...answer(), text: 'Сканер сообщил о находке (требуется проверка).' }),
  ],
  ['narrative newline', () => validate({ ...answer(), text: text + '\n' })],
  ['narrative length', () => validate({ ...answer(), text: 'я'.repeat(601) })],
];
for (const [name, action] of cases) {
  test(`batch25 chat rejects ${name} with finite private diagnostics`, () => {
    rejection(action);
  });
}

test('batch25 accepted chat preserves original text, bindings and source facts without repairing output', () => {
  const raw = answer();
  const before = structuredClone(raw);
  const result = validate(raw);
  assert.equal(result.operation, 'chat');
  assert.deepEqual(raw, before);
  assert.deepEqual(result.value, {
    ...reportBinding(openAiReport),
    kind: 'hypothesis',
    text,
    sources: [{ ...reportBinding(openAiReport), finding: openAiReport.findings[0] }],
  });
  const boundary = validate({ ...answer(), text: 'я'.repeat(600) });
  assert.equal(boundary.operation, 'chat');

  if (boundary.operation === 'chat') {
    assert.equal(boundary.value.text.length, 600);
  }
});

test('batch25 chat citation serialized byte boundary uses bound source, not citation identifier length', () => {
  const source = {
    ...reportBinding(openAiReport),
    finding: { ...openAiReport.findings[0], evidenceRef: '' },
  };
  const padding = HISTORY.citationBytes - bytes(source);
  assert.ok(padding > 0);
  const reportAt = { ...openAiReport, findings: [{ ...source.finding, evidenceRef: 'x'.repeat(padding) }] };
  assert.equal(bytes({ ...reportBinding(reportAt), finding: reportAt.findings[0] }), HISTORY.citationBytes);
  assert.equal(validateChatReply(answer(), reportAt).sources.length, 1);
  const reportOver = {
    ...reportAt,
    findings: [{ ...reportAt.findings[0], evidenceRef: 'x'.repeat(padding + 1) }],
  };
  rejection(() => validateChatReply(answer(), reportOver));
});

test('batch25 chat durable finish is externally visible before return and reopens unchanged without provider or resend', () => {
  const directory = mkdtempSync(join(tmpdir(), 'chat-batch25-'));
  const path = join(directory, 'llm-history.sqlite');
  const store = new HistoryStore(path, true),
    observer = new Database(path, { readonly: true });
  const owner = 'a'.repeat(32),
    report = openAiReport,
    id = randomUUID();
  try {
    const initial = store.readSnapshot(owner, report.scanId);
    const pending = store.begin(
      owner,
      report.scanId,
      initial.epoch,
      initial.revision,
      {
        id,
        mutationId: randomUUID(),
        state: 'pending',
        question: 'Что проверить вручную?',
        report: reportBinding(report),
        createdAt: Date.now(),
        inputHash: 'a'.repeat(64),
        consentPolicyVersion: policy.version,
        requestHash: 'b'.repeat(64),
      },
      {
        id,
        sessionId: 'c'.repeat(32),
        generation: 1,
        accessIncarnation: 'd'.repeat(32),
        policyVersion: policy.version,
        deadline: Date.now() + 60000,
        requestHash: 'b'.repeat(64),
      },
    );
    const accepted = validate(answer());
    assert.equal(accepted.operation, 'chat');

    if (accepted.operation !== 'chat') {
      assert.fail('chat operation required');
    }

    const committed = store.finish(owner, report.scanId, pending.epoch, pending.revision, id, accepted.value);
    const row = observer
      .prepare('SELECT content FROM history_head WHERE scope=?')
      .get(hashValue([owner, report.scanId])) as { content: string };
    const observed = JSON.parse(row.content) as HistoryHead;
    assert.deepEqual(
      observed,
      committed,
      'separate SQLite reader sees completed turn immediately after finish returns',
    );
    assert.equal(observed.turns[0].state, 'completed');
    assert.equal(observed.pending, null);
    assert.equal(
      (observer.prepare('SELECT count(*) n FROM history_completion_space').get() as { n: number }).n,
      0,
    );
    const before = observer.prepare('SELECT * FROM history_head').all();
    const reopened = new HistoryStore(path);
    try {
      assert.deepEqual(reopened.readSnapshot(owner, report.scanId), observed);
      assert.deepEqual(reopened.readSnapshot(owner, report.scanId), observed);
    } finally {
      reopened.close();
    }
    assert.deepEqual(observer.prepare('SELECT * FROM history_head').all(), before);
  } finally {
    observer.close();
    store.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('batch25 diagnostics do not trust enumerable diagnostic-shaped properties', () => {
  assert.deepEqual(
    diagnosticHeaders({
      phase: 'content',
      reason: 'batch25-private-marker',
      headers: { 'X-LLM-Failure-Reason': 'batch25-private-marker' },
    }),
    {},
  );
});

test('batch25 rejection gate diagnostics distinguish shape, binding, citation, cleanText and narrative without raw output', () => {
  const names = ['shape', 'binding', 'citation missing', 'cleanText', 'narrative alphabet'];
  const signatures = names.map((name) => {
    const action = cases.find(([label]) => label === name)![1];

    return JSON.stringify(rejection(action));
  });
  assert.equal(
    new Set(signatures).size,
    names.length,
    'generic content/invalid_content collapses independent predicates: native cause cannot be diagnosed from these headers',
  );
});

test('batch26 exact finite chat predicates survive carry and preserve first cause without enumerable leakage', () => {
  const reasons: Record<string, string> = {
    shape: 'chat_shape',
    'missing field': 'chat_shape',
    binding: 'chat_binding',
    'citation missing': 'chat_citation_unknown',
    'citation duplicate': 'chat_citation_duplicate',
    'citation count': 'chat_citation_count',
    'citation type': 'chat_citation_type',
    cleanText: 'chat_text',
    'empty text': 'chat_text',
    'narrative alphabet': 'chat_narrative',
    'narrative newline': 'chat_narrative',
    'narrative length': 'chat_text_length',
  };
  for (const [name, action] of cases) {
    const headers = rejection(action);
    assert.equal(headers['X-LLM-Failure-Phase'], 'content');
    assert.equal(
      headers['X-LLM-Failure-Reason'],
      'invalid_content',
      'backward-compatible coarse failure reason',
    );
    assert.equal(headers['X-LLM-Content-Predicate'], reasons[name], name);
    assert.equal(
      FAILURE_REASONS.includes(headers['X-LLM-Failure-Reason'] as (typeof FAILURE_REASONS)[number]),
      true,
    );
    assert.equal(
      CHAT_CONTENT_PREDICATES.includes(
        headers['X-LLM-Content-Predicate'] as (typeof CHAT_CONTENT_PREDICATES)[number],
      ),
      true,
    );
  }
  const source = diagnoseChatContent(new Error('batch25-private-marker'), 'chat_binding');
  diagnoseChatContent(source, 'chat_shape');
  assert.deepEqual(diagnostic(source), { phase: 'content', reason: 'invalid_content' });
  assert.equal(chatContentDiagnostic(source), 'chat_binding');
  const wrapped = carryDiagnostic(source, new Error('batch25-private-marker'));
  assert.deepEqual(diagnostic(wrapped), { phase: 'content', reason: 'invalid_content' });
  assert.equal(chatContentDiagnostic(wrapped), 'chat_binding');
  const first = diagnose(new Error('batch25-private-marker'), 'deadline', 'timeout');
  carryDiagnostic(source, first);
  assert.deepEqual(diagnostic(first), { phase: 'deadline', reason: 'timeout' });
  assert.equal(chatContentDiagnostic(first), undefined);
  assert.equal(JSON.stringify(diagnosticHeaders(wrapped)).includes('batch25-private-marker'), false);
  assert.equal(
    Object.keys(wrapped).some((key) => /phase|reason|source|payload|predicate/.test(key)),
    false,
  );
  const rejected = diagnose(
    new Error(),
    'content',
    'batch25-private-marker' as (typeof FAILURE_REASONS)[number],
  );
  assert.deepEqual(diagnosticHeaders(rejected), {});
  assert.equal(
    rejection(() => validate({ ...answer(), extra: true, reportVersion: 'd'.repeat(64), citations: [] }))[
      'X-LLM-Content-Predicate'
    ],
    'chat_shape',
    'first failure is structural before binding/citation contents',
  );
});
