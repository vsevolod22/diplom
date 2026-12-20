import assert from 'node:assert/strict';
import { CHAT_SOURCE_BUDGET } from '../chat-source-budget.js';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { HttpException } from '@nestjs/common';
import { PUBLIC_IMAGE_PROFILE } from '../../oci/public-image-policy.js';
import { OPENAI_PROMPTS } from '../openai-prompts.js';
import { createOpenAiPolicy, OPENAI_ENDPOINT } from '../openai-policy.js';
import {
  openAiNarrative,
  openAiResponseFormat,
  OPENAI_NARRATIVE_PATTERN,
} from '../openai-response-contract.js';
import {
  prepareOpenAiSummary,
  prepareOpenAiChat,
  validateOpenAiPreparedReply,
} from '../openai-prepared-request.js';
import { OpenAiProvider } from '../openai-provider.js';
import { createOpenAiRuntime } from '../provider-runtime.js';
import { quotaPolicyFromEnvironment } from '../quota-policy.js';
import { QuotaLedger } from '../quota-ledger.js';
import { HistoryStore } from '../history-store.js';
import { summaryRecordHash, type SummaryRow } from '../summary-record.js';
import { reportBinding } from '../history-contract.js';
import { selectPreparedSummary } from '../summary-context.js';
import { diagnostic } from '../provider-diagnostic.js';
import { validateReply } from '../response.js';
import type { ReportContext, SafeFinding } from '../report-context.js';
import type { SummaryResponse } from '../summary-result-cache.js';
import { openAiReport, openAiHistory, openAiSettings, syntheticOpenAiKey } from './openai-core.fixture.js';
import { quotaEnv } from './quota-fixtures.js';

const PATTERN = '^[А-Яа-яЁё][ .,;:!?«»—–-]*[А-Яа-яЁё][ .,;:!?«»—–-]*[А-Яа-яЁё][А-Яа-яЁё .,;:!?«»—–-]*$';
const text = 'В указанной находке сообщено об уязвимости. Применимость исправления требует проверки.';
const finding: SafeFinding = {
  check: 'vuln',
  findingId: `vuln-${'a'.repeat(64)}`,
  severity: 'HIGH',
  cveId: 'CVE-2026-1001',
  identifierKind: 'cve',
  ecosystem: 'apk',
  packageName: 'libssl3',
  installedVersion: '3.3.2-r4',
  fixedVersion: '3.3.3-r0',
  fixedVersionReported: true,
  severitySources: ['nvd'],
  provenanceRef: `target-${'b'.repeat(64)}`,
  advisoryState: 'available',
  conflictState: 'none',
  conflicts: [],
  limitations: [],
  assessments: [
    {
      source: 'nvd',
      severity: 'HIGH',
      fixedVersionReported: true,
      cvss: {
        family: 'v3',
        version: '3.1',
        versionState: 'available',
        reportedScore: 9.8,
        scoreState: 'available',
        vectorState: 'missing',
      },
    },
  ],
};
const report: ReportContext = {
  ...openAiReport,
  profile: PUBLIC_IMAGE_PROFILE,
  requestedChecks: ['vuln'],
  findings: [finding],
  findingCount: 1,
  findingCounts: { byCheck: { secret: null, sbom: null, vuln: 1, config: null }, bySeverity: { HIGH: 1 } },
  identifierCounts: { cve: 1, debianTemp: 0 },
  coverage: {
    secret: { outcome: 'unknown', reason: 'CHECK_NOT_REQUESTED' },
    config: { outcome: 'unknown', reason: 'CHECK_NOT_REQUESTED' },
    sbom: { outcome: 'unknown', reason: 'CHECK_NOT_REQUESTED' },
    vuln: { outcome: 'checked', findingCount: 1 },
  },
  omittedEvidence:
    'All free text, URLs, credentials, env and raw output excluded; package identities and versions are sanitized scanner facts',
};
function policy() {
  const value = createOpenAiPolicy(
    {
      ...openAiSettings,
      monetaryLimit: 'uncapped',
      requestBudgetMicros: null,
      inputPriceMicrosPerMillion: 750000,
      outputPriceMicrosPerMillion: 4500000,
    },
    OPENAI_PROMPTS,
  );
  assert.ok(value);

  return value;
}

const history = {
  ...openAiHistory,
  report,
  omission: { ...openAiHistory.omission, selectedFindingIds: [finding.findingId] },
};
const answer = (value: unknown) => ({
  ...reportBinding(report),
  hypotheses: [{ text: value, citations: [finding.findingId] }],
});
const chatAnswer = (value: unknown) => ({
  ...reportBinding(report),
  text: value,
  citations: [finding.findingId],
});
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
function rejected(action: () => unknown, status = 502) {
  assert.throws(action, (error) => error instanceof HttpException && error.getStatus() === status);
}

function expectedFormat(operation: 'summary' | 'chat') {
  const closed = (properties: Record<string, unknown>) => ({
    type: 'object',
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  });
  const string = () => ({ type: 'string' });
  const fields = { scanId: string(), digest: string(), platform: string(), reportVersion: string() };
  const narrative = { type: 'string', pattern: PATTERN, maxLength: operation === 'summary' ? 320 : 600 };
  const citations = {
    type: 'array',
    items: string(),
    minItems: 1,
    maxItems: operation === 'summary' ? 2 : 3,
  };
  const properties =
    operation === 'summary'
      ? {
          ...fields,
          hypotheses: {
            type: 'array',
            minItems: 1,
            maxItems: 6,
            items: closed({ text: narrative, citations }),
          },
        }
      : { ...fields, text: narrative, citations };

  return {
    type: 'json_schema',
    json_schema: { name: `scanner_${operation}`, strict: true, schema: closed(properties) },
  };
}

const bad = [
  'Да',
  'А',
  'А. Б.',
  'Я                 ',
  ' Проверьте находку.',
  'Проверьте API.',
  'Проверьте 2 находки.',
  'Проверьте находку.\n',
  'Проверьте находку.\r\n',
  'Проверьте\tнаходку.',
  'Проверьте (находку).',
  'Проверьте https://example.invalid',
  'Проверьте находку 日本.',
  'Проверьте находку…',
  'Проверьте находку\u00a0вручную.',
];

test('full generated summary/chat schemas match independent closed snapshots and are copied into prepared requests', () => {
  const p = policy();
  assert.equal(OPENAI_NARRATIVE_PATTERN, PATTERN);
  for (const operation of ['summary', 'chat'] as const) {
    const expected = expectedFormat(operation),
      actual = openAiResponseFormat(operation);
    assert.deepEqual(actual, expected);
    const request = operation === 'summary' ? prepareOpenAiSummary(report, p) : prepareOpenAiChat(history, p);
    const wire = JSON.parse(request.body);
    assert.deepEqual(wire.response_format, expected);
    assert.equal(wire.messages[0].content, OPENAI_PROMPTS[operation]);
    assert.match(wire.messages[0].content, /at least three Russian letters/);
    assert.match(wire.messages[0].content, /No parentheses, Latin letters, digits/);
    const altered = JSON.parse(JSON.stringify(actual));
    altered.json_schema.schema.additionalProperties = true;
    assert.deepEqual(openAiResponseFormat(operation), expected, 'schema mutation cannot leak across calls');
  }
});

test('policy version hashes both COMPLETE response schemas, not only settings/prompts or a schema revision label', () => {
  const { provider, version, ...settings } = policy();
  assert.equal(provider, 'OpenAI');
  const chatSources = {
    revision: 'immutable-full-citations-aggregate-v2',
    citationBytes: 7650,
    sourcesBytes: 65536,
  };
  assert.deepEqual(
    CHAT_SOURCE_BUDGET,
    chatSources,
    'pin the approved citation contract independently of its producer',
  );
  const base = {
    contract: 'openai-offline-core-v2',
    accounting: 'configured-rates-ceil-micros-v1',
    provider: 'OpenAI',
    endpoint: OPENAI_ENDPOINT,
    ...settings,
    chatSources,
    prompts: { summary: digest(OPENAI_PROMPTS.summary), chat: digest(OPENAI_PROMPTS.chat) },
  };
  const formats = { summary: expectedFormat('summary'), chat: expectedFormat('chat') };
  assert.equal(version, digest(JSON.stringify({ ...base, responseFormats: formats })));
  assert.notEqual(version, digest(JSON.stringify(base)));
  const oldBase = Object.fromEntries(Object.entries(base).filter(([key]) => key !== 'chatSources'));
  assert.notEqual(
    version,
    digest(JSON.stringify({ ...oldBase, responseFormats: formats })),
    'previous citation contract cannot retain consent',
  );
  for (const field of ['citationBytes', 'sourcesBytes'] as const) {
    assert.notEqual(
      version,
      digest(
        JSON.stringify({
          ...base,
          chatSources: { ...chatSources, [field]: chatSources[field] + 1 },
          responseFormats: formats,
        }),
      ),
    );
  }
  for (const operation of ['summary', 'chat'] as const) {
    const altered = JSON.parse(JSON.stringify(formats));
    altered[operation].json_schema.name += '_different';
    assert.notEqual(version, digest(JSON.stringify({ ...base, responseFormats: altered })));
  }
});

test('narrative predicate and schema enforce three Cyrillic letters and reject parentheses/newline without trimming', () => {
  const pattern = new RegExp(PATTERN, 'u');
  for (const good of [text, 'АБВ', 'А, Б; В.', 'Проверить «находку» — применимость неизвестна.']) {
    assert.equal(pattern.exec(good)?.[0], good);
    assert.equal(openAiNarrative(good), true);
  }
  for (const value of bad) {
    assert.equal(openAiNarrative(value), false);
    assert.notEqual(pattern.exec(value)?.[0], value);
  }
  assert.notEqual(
    pattern.exec('Проверить.\n')?.[0],
    'Проверить.\n',
    'schema pattern must never accept the complete newline-suffixed text',
  );
  assert.equal(openAiNarrative('Проверить.\n'), false, 'local predicate requires full original-string match');
});

test('prepared summary/chat accept exact qualitative narrative with untouched bindings/citations/numeric source facts', () => {
  const p = policy(),
    summary = prepareOpenAiSummary(report, p),
    chat = prepareOpenAiChat(history, p),
    before = structuredClone(report);
  const value = validateOpenAiPreparedReply(summary, p, answer(text)),
    reply = validateOpenAiPreparedReply(chat, p, chatAnswer(text));
  assert.equal(value.operation, 'summary');
  assert.equal(reply.operation, 'chat');

  if (value.operation === 'summary' && reply.operation === 'chat') {
    assert.deepEqual(Buffer.from(value.value.hypotheses[0].text), Buffer.from(text));
    assert.deepEqual(Buffer.from(reply.value.text), Buffer.from(text));
    assert.deepEqual(value.value.hypotheses[0].citations, [finding.findingId]);
    assert.deepEqual(value.value.scannerFacts, [finding]);
    assert.deepEqual(reply.value.sources[0].finding, finding);
    assert.equal(reply.value.sources[0].finding.installedVersion, '3.3.2-r4');
    assert.deepEqual(reply.value.sources[0].finding.assessments, finding.assessments);
  }

  assert.deepEqual(JSON.parse(JSON.parse(summary.body).messages[1].content).findings, [finding]);
  assert.deepEqual(report, before);
});

test('every invalid narrative fails both prepared operations; exact technical prose remains valid ONLY in shared contract', () => {
  const p = policy(),
    summary = prepareOpenAiSummary(report, p),
    chat = prepareOpenAiChat(history, p);
  for (const value of [...bad, null, 123, {}, []]) {
    rejected(() => validateOpenAiPreparedReply(summary, p, answer(value)));
    rejected(() => validateOpenAiPreparedReply(chat, p, chatAnswer(value)));
  }
  const technical = 'Пакет libssl3 версии 3.3.2-r4. Требуется проверка.';
  assert.equal(validateReply(answer(technical), report, true).hypotheses[0].text, technical);
  rejected(() => validateOpenAiPreparedReply(summary, p, answer(technical)));
  for (const mutation of [
    { ...answer(text), reportVersion: 'e'.repeat(64) },
    { ...reportBinding(report), hypotheses: [{ text, citations: ['CVE-2026-1001'] }] },
  ]) {
    rejected(() => validateOpenAiPreparedReply(summary, p, mutation));
  }
});

test('narrative lengths remain bounded independently for summary320/chat600 without replacing accepted output', () => {
  const p = policy(),
    summary = prepareOpenAiSummary(report, p),
    chat = prepareOpenAiChat(history, p);
  assert.doesNotThrow(() => validateOpenAiPreparedReply(summary, p, answer('Я'.repeat(320))));
  rejected(() => validateOpenAiPreparedReply(summary, p, answer('Я'.repeat(321))));
  assert.doesNotThrow(() => validateOpenAiPreparedReply(chat, p, chatAnswer('Я'.repeat(600))));
  rejected(() => validateOpenAiPreparedReply(chat, p, chatAnswer('Я'.repeat(601))));
});

function quotaPolicy() {
  const value = quotaPolicyFromEnvironment({
    ...quotaEnv,
    LLM_QUOTA_MONETARY_LIMIT: 'uncapped',
    LLM_QUOTA_USER_COST_USD: undefined,
    LLM_QUOTA_SCAN_COST_USD: undefined,
    LLM_QUOTA_OBSERVATION_COST_USD: undefined,
    LLM_QUOTA_OBSERVATION_COST_MICROS: '1000000',
  });
  assert.ok(value);

  return value;
}

test('durable summary write and rehashed reopen enforce the SAME narrative predicate, preserving source facts', () => {
  const p = policy(),
    q = quotaPolicy(),
    runtime = createOpenAiRuntime(
      {
        policy: p,
        maxConcurrent: 1,
        accountingRevision: 'narrative-durable',
        spending: { userBudgetMicros: null, scanBudgetMicros: null },
      },
      q,
      () => assert.fail('durable validation must never construct a provider'),
    );
  assert.ok(runtime);
  const selected = selectPreparedSummary(report, p.findings, 65536, (candidate) =>
    prepareOpenAiSummary(candidate, p),
  );
  const reply = validateOpenAiPreparedReply(selected.prepared, p, answer(text));
  assert.equal(reply.operation, 'summary');

  if (reply.operation !== 'summary') {
    return assert.fail('summary required');
  }

  const saved: SummaryResponse = {
    ...reply.value,
    findingCount: report.findingCount,
    findingCounts: report.findingCounts,
    identifierCounts: report.identifierCounts,
    coverage: report.coverage,
    contextSelection: selected.report.contextSelection,
  };
  const dir = mkdtempSync(join(tmpdir(), 'openai-narrative-durable-')),
    path = join(dir, 'llm-history.sqlite'),
    owner = 'a'.repeat(32);
  let store = new HistoryStore(path, true);
  try {
    assert.deepEqual(store.writeSummary(owner, report, runtime.summaryPolicy, saved), saved);
    for (const value of [
      'Да',
      'А. Б.',
      'Проверьте (находку).',
      'Проверьте API.',
      'Проверьте 2 находки.',
      `${text}\n`,
    ]) {
      const invalid = { ...saved, hypotheses: [{ ...saved.hypotheses[0], text: value }] };
      rejected(() => store.writeSummary(owner, report, runtime.summaryPolicy, invalid), 503);
      assert.deepEqual(store.readSummary(owner, report, runtime.summaryPolicy), saved);
    }
    store.close();
    store = new HistoryStore(path);
    assert.deepEqual(store.readSummary(owner, report, runtime.summaryPolicy), saved);
    store.close();
    const db = new Database(path);
    const row = db.prepare('SELECT * FROM llm_summary').get() as SummaryRow;
    try {
      for (const value of ['Да', 'А. Б.', 'Проверьте (находку).', 'Проверьте 2 находки.', `${text}\n`]) {
        const parsed = JSON.parse(row.content);
        parsed.value.hypotheses[0].text = value;
        const content = JSON.stringify(parsed);
        db.prepare('UPDATE llm_summary SET content=?,content_hash=? WHERE scope=?').run(
          content,
          summaryRecordHash(row.scope, content),
          row.scope,
        );
        store = new HistoryStore(path);
        rejected(() => store.readSummary(owner, report, runtime.summaryPolicy), 503);
        store.close();
      }
    } finally {
      db.close();
    }
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('known paid usage remains settled when the OpenAI narrative gate rejects, for summary and chat after SQLite reopen', async () => {
  const p = policy(),
    q = quotaPolicy(),
    dir = mkdtempSync(join(tmpdir(), 'openai-narrative-paid-')),
    path = join(dir, 'llm-usage.sqlite');
  let ledger = new QuotaLedger(path, q, Date.now, true),
    calls = 0,
    observed = 0;
  const runtime = createOpenAiRuntime(
    {
      policy: p,
      maxConcurrent: 1,
      accountingRevision: 'narrative-paid',
      spending: { userBudgetMicros: null, scanBudgetMicros: null },
    },
    q,
    () =>
      new OpenAiProvider(p, syntheticOpenAiKey, {
        async sendGuarded(_url, init, guard) {
          const chat = JSON.parse(String(init.body)).response_format.json_schema.name === 'scanner_chat';
          guard(() => {
            calls++;

            return undefined;
          });

          return new Response(
            JSON.stringify({
              model: p.model,
              usage: { prompt_tokens: 500, completion_tokens: 32, total_tokens: 532 },
              choices: [
                {
                  finish_reason: 'stop',
                  message: {
                    role: 'assistant',
                    content: JSON.stringify(
                      chat ? chatAnswer('Проверьте (находку).') : answer('Проверьте (находку).'),
                    ),
                  },
                },
              ],
            }),
            { headers: { 'content-type': 'application/json' } },
          );
        },
      }),
  );
  assert.ok(runtime);
  try {
    for (const operation of [runtime.prepareSummary(report), runtime.prepareChat(history)]) {
      const binding = {
        subject: 'synthetic-owner',
        scanId: report.scanId,
        reportVersion: report.reportVersion,
        policyVersion: p.version,
        requestHash: operation.hash,
      };
      const attempt = operation.reserveAttempt(ledger, binding);
      await assert.rejects(
        attempt.generate(
          new AbortController().signal,
          (action) => action(),
          (receipt) => {
            observed++;
            assert.equal(receipt.costMicros, 519);
          },
        ),
        (error) =>
          error instanceof HttpException &&
          error.getStatus() === 502 &&
          diagnostic(error)?.phase === 'content',
      );
      attempt.release();
      ledger.close();
      ledger = new QuotaLedger(path, q);
      const view = ledger.snapshot(binding.subject, binding.scanId);
      assert.deepEqual(view.scan.used, {
        input: observed * 500,
        output: observed * 32,
        costMicros: observed * 519,
      });
      assert.deepEqual(view.scan.held, { input: 0, output: 0, costMicros: 0 });
    }
    assert.equal(calls, 2);
    assert.equal(observed, 2);
  } finally {
    ledger.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
