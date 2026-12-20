import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { HttpException } from '@nestjs/common';
import { PUBLIC_IMAGE_PROFILE } from '../../oci/public-image-policy.js';
import { OPENAI_PROMPTS } from '../openai-prompts.js';
import { createOpenAiPolicy } from '../openai-policy.js';
import {
  prepareOpenAiSummary,
  prepareOpenAiChat,
  validateOpenAiPreparedReply,
} from '../openai-prepared-request.js';
import { OpenAiProvider } from '../openai-provider.js';
import { createOpenAiRuntime } from '../provider-runtime.js';
import { QuotaLedger } from '../quota-ledger.js';
import { quotaPolicyFromEnvironment } from '../quota-policy.js';
import { reportBinding, validateChatReply } from '../history-contract.js';
import { validateReply } from '../response.js';
import { safeHistoryFinding } from '../history-sources.js';
import { selectPreparedSummary } from '../summary-context.js';
import { diagnostic, groundingDiagnostic } from '../provider-diagnostic.js';
import { remediationGroundingRejection } from '../remediation-identifiers.js';
import type { ReportContext, SafeFinding } from '../report-context.js';
import { openAiReport, openAiHistory, openAiSettings, syntheticOpenAiKey } from './openai-core.fixture.js';
import { quotaEnv } from './quota-fixtures.js';

// Entirely invented scanner identities and replies. No native output/account/secret is read.
const first: SafeFinding = {
  check: 'vuln',
  findingId: `vuln-${'a'.repeat(64)}`,
  severity: 'HIGH',
  cveId: 'CVE-2026-1001',
  identifierKind: 'cve',
  ecosystem: 'apk',
  severitySources: ['nvd'],
  provenanceRef: `target-${'1'.repeat(64)}`,
  packageName: 'libssl3',
  installedVersion: '3.3.2-r4',
  fixedVersion: '3.3.3-r0',
  fixedVersionReported: true,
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
const second: SafeFinding = {
  ...first,
  findingId: `vuln-${'b'.repeat(64)}`,
  cveId: 'CVE-2026-1002',
  ecosystem: 'npm',
  packageName: 'semver',
  installedVersion: '7.5.0',
  fixedVersion: '7.6.3',
  assessments: [
    {
      source: 'nvd',
      severity: 'HIGH',
      fixedVersionReported: true,
      cvss: {
        family: 'v3',
        version: '3.1',
        versionState: 'available',
        reportedScore: 7.5,
        scoreState: 'available',
        vectorState: 'missing',
      },
    },
  ],
};
const report: ReportContext = {
  ...openAiReport,
  profile: PUBLIC_IMAGE_PROFILE,
  findings: [first, second],
  findingCount: 2,
  requestedChecks: ['vuln'],
  coverage: {
    secret: { outcome: 'unknown', reason: 'CHECK_NOT_REQUESTED' },
    config: { outcome: 'unknown', reason: 'CHECK_NOT_REQUESTED' },
    sbom: { outcome: 'unknown', reason: 'CHECK_NOT_REQUESTED' },
    vuln: { outcome: 'checked', findingCount: 2 },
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

const paragraph = (text: string, citations = [first.findingId]) => ({ text, citations });
const answer = (paragraphs: ReturnType<typeof paragraph>[]) => ({
  ...reportBinding(report),
  hypotheses: paragraphs,
});
function rejected(action: () => unknown) {
  try {
    action();
  } catch (error) {
    assert.ok(error instanceof HttpException);
    assert.equal(error.getStatus(), 502);
    assert.deepEqual(error.getResponse(), { errorCode: 'LLM_INVALID_RESPONSE' });

    return error;
  }

  return assert.fail('synthetic boundary must reject');
}

test('actual OpenAI prompt and selected prepared JSON retain exact package/version/CVSS/citation authority without normalization', () => {
  for (const finding of report.findings) {
    assert.equal(safeHistoryFinding(finding), true);
  }
  const before = structuredClone(report),
    p = policy();
  const selected = selectPreparedSummary(report, p.findings, 65536, (candidate) =>
    prepareOpenAiSummary(candidate, p),
  );
  const wire = JSON.parse(selected.prepared.body),
    input = JSON.parse(wire.messages[1].content);
  assert.equal(wire.messages[0].content, OPENAI_PROMPTS.summary);
  assert.match(wire.messages[0].content, /Base each paragraph only on its cited findings/);
  assert.match(
    wire.messages[0].content,
    /Exact identities and numeric values remain in the server-supplied source findings/,
  );
  assert.deepEqual(input.findings, report.findings);
  assert.deepEqual(
    input.contextSelection.selectedFindingIds,
    report.findings.map((f) => f.findingId),
  );
  assert.deepEqual(input.coverage, report.coverage);
  assert.equal(input.findings[0].assessments[0].cvss.version, '3.1');
  assert.equal(input.findings[0].assessments[0].cvss.reportedScore, 9.8);
  const items = wire.response_format.json_schema.schema.properties.hypotheses.items.properties;
  assert.equal(items.text.maxLength, 320);
  assert.equal(items.citations.maxItems, 2);
  assert.equal(
    items.citations.items.enum,
    undefined,
    'schema only constrains citation shape; semantic membership is a server guard',
  );
  assert.deepEqual(report, before);
});

test('actual summary/chat wire keeps source-only numeric facts and constrains qualitative Russian narrative', () => {
  const p = policy(),
    history = {
      ...openAiHistory,
      report,
      omission: { ...openAiHistory.omission, selectedFindingIds: report.findings.map((f) => f.findingId) },
    };
  for (const request of [prepareOpenAiSummary(report, p), prepareOpenAiChat(history, p)]) {
    const prompt = JSON.parse(request.body).messages[0].content as string;
    assert.equal(prompt, OPENAI_PROMPTS[request.operation]);
    assert.match(prompt, /qualitative Russian narrative only/);
    assert.match(prompt, /No parentheses, Latin letters, digits/);
    assert.match(prompt, /Report bindings and citations are separate protocol fields: copy them exactly/);
    assert.match(prompt, /never regenerate them in prose/);
  }
});

test('shared canonical CVSS controls stay unchanged but OpenAI no longer authorizes technical narrative', () => {
  const p = policy(),
    history = {
      ...openAiHistory,
      report,
      omission: { ...openAiHistory.omission, selectedFindingIds: report.findings.map((f) => f.findingId) },
    };
  const summary = prepareOpenAiSummary(report, p),
    chat = prepareOpenAiChat(history, p);
  for (const text of [
    'Версия CVSS: 3.1; оценка 9.8.',
    'Версия CVSS: 3.1.',
    'Оценка 9.8.',
    'Оценка CVSS: 9.8. Применимость требует проверки.',
    'Версия CVSS: 3.1. Оценка CVSS: 9.8.',
    'Оценка CVSS: 9.8; применимость требует проверки.',
  ]) {
    assert.equal(validateReply(answer([paragraph(text)]), report, true).hypotheses[0].text, text);
    assert.equal(
      validateChatReply({ ...reportBinding(report), ...paragraph(text) }, report, true).text,
      text,
    );
    rejected(() => validateOpenAiPreparedReply(summary, p, answer([paragraph(text)])));
    rejected(() => validateOpenAiPreparedReply(chat, p, { ...reportBinding(report), ...paragraph(text) }));
  }
});

test('canonical labels do not authorize wrong typed source, fabricated/uncited score, missing metadata or non-text JSON', () => {
  const p = policy(),
    request = prepareOpenAiSummary(report, p);
  for (const [text, predicate] of [
    ['Версия CVSS: 9.8. Требуется проверка.', 'cvss_version'],
    ['Оценка CVSS: 3.1. Требуется проверка.', 'score_value'],
    ['Оценка CVSS: 9.9. Требуется проверка.', 'score_value'],
    ['Оценка CVSS: 7.5. Требуется проверка.', 'score_value'],
    ['Версия CVSS: 9.8; оценка 3.1.', 'cvss_version'],
    ['Версия CVSS: 3.1; оценка 9.9.', 'score_value'],
    ['Версия CVSS: 3.1; оценка 7.5.', 'score_value'],
  ] as const) {
    const error = rejected(() => validateOpenAiPreparedReply(request, p, answer([paragraph(text)])));
    assert.equal(groundingDiagnostic(error)?.predicate, predicate);
  }
  for (const patch of [{ reportedScore: '9.8' }, { version: 3.1 }]) {
    const typed = {
      ...first,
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
            ...patch,
          },
        },
      ],
    };
    assert.equal(safeHistoryFinding(typed), false);
    assert.throws(() => prepareOpenAiSummary({ ...report, findings: [typed], findingCount: 1 }, p));
  }
  for (const [cvss, text, predicate] of [
    [
      {
        family: 'v3',
        version: '3.1',
        versionState: 'available',
        reportedScore: null,
        scoreState: 'missing',
        vectorState: 'missing',
      },
      'Оценка CVSS: 9.8. Требуется проверка.',
      'score_value',
    ],
    [
      {
        family: 'v3',
        version: null,
        versionState: 'missing',
        reportedScore: 9.8,
        scoreState: 'available',
        vectorState: 'missing',
      },
      'Версия CVSS: 3.1. Требуется проверка.',
      'cvss_version',
    ],
  ] as const) {
    const source = {
      ...report,
      findings: [
        { ...first, assessments: [{ source: 'nvd', severity: 'HIGH', fixedVersionReported: true, cvss }] },
      ],
      findingCount: 1,
    };
    const prepared = prepareOpenAiSummary(source, p);
    const error = rejected(() =>
      validateOpenAiPreparedReply(prepared, p, { ...reportBinding(source), hypotheses: [paragraph(text)] }),
    );
    assert.equal(groundingDiagnostic(error)?.predicate, predicate);
  }
  const invalid = rejected(() =>
    validateOpenAiPreparedReply(request, p, {
      ...reportBinding(report),
      hypotheses: [{ text: 9.8, citations: [first.findingId] }],
    }),
  );
  assert.equal(diagnostic(invalid)?.phase, 'content');
});

test('exact cited punctuation and decimal spelling retain shared acceptance, not OpenAI prose authority', () => {
  const p = policy(),
    request = prepareOpenAiSummary(report, p);
  for (const text of [
    'Пакет libssl3, версия 3.3.2-r4; сообщено исправление 3.3.3-r0. Применимость требует проверки.',
    'Пакет «libssl3» версии «3.3.2-r4». Сообщено исправление в версии 3.3.3-r0.',
    'Сканер сообщил CVSS 9,8. Проверьте применимость исправления.',
    'Версия CVSS: 3.1. Сканер сообщил оценку 9.8; проверьте применимость.',
    '1. Проверьте libssl3. 2. Пересоберите образ и повторите проверку без гарантий.',
  ]) {
    assert.equal(validateReply(answer([paragraph(text)]), report, true).hypotheses[0].text, text);
    rejected(() => validateOpenAiPreparedReply(request, p, answer([paragraph(text)])));
  }
});

test('grounding applies citations per paragraph, not whole payload membership, positional IDs or cross-paragraph mapping', () => {
  const p = policy(),
    request = prepareOpenAiSummary(report, p);
  const text = 'Пакет semver версии 7.5.0. Сообщено исправление в версии 7.6.3.';
  assert.equal(
    validateReply(answer([paragraph(text, [second.findingId])]), report, true).hypotheses[0].text,
    text,
  );
  rejected(() => validateOpenAiPreparedReply(request, p, answer([paragraph(text, [second.findingId])])));
  const wrong = rejected(() =>
    validateOpenAiPreparedReply(request, p, answer([paragraph('Проверить libssl3.'), paragraph(text)])),
  );
  assert.deepEqual(diagnostic(wrong), { phase: 'grounding', reason: 'unknown_identifier' });
  assert.equal(groundingDiagnostic(wrong)?.predicate, 'package_label');
  assert.equal(groundingDiagnostic(wrong)?.index, 1);
  for (const citation of ['0', '1', first.cveId as string, 'vuln-a']) {
    const error = rejected(() =>
      validateOpenAiPreparedReply(request, p, answer([paragraph('Проверить libssl3.', [citation])])),
    );
    assert.equal(
      diagnostic(error)?.phase,
      'content',
      'bad citation mapping is NOT this grounding diagnostic',
    );
  }
});

test('source equality does not authorize version normalization, score-as-version or a suffix-extended identity', () => {
  const p = policy(),
    request = prepareOpenAiSummary(report, p);
  for (const [text, predicate] of [
    ['Пакет libssl3, версия 3.3.2. Требуется проверка.', 'version_label'],
    ['Пакет libssl3, версия 3.3.2-r04. Требуется проверка.', 'version_label'],
    ['Обновите libssl3 до 7.6.3. Требуется проверка.', 'update_target'],
    ['Версия 9.8. Требуется проверка.', 'version_label'],
    ['Версия CVSS: 9.8. Требуется проверка.', 'cvss_version'],
    ['Сканер сообщил CVSS 3.1. Требуется проверка.', 'score_value'],
    ['Пакет libssl3-extra. Требуется проверка.', 'package_label'],
    ['Проверить CVE-2026-1002. Требуется проверка.', 'advisory_identifier'],
  ] as const) {
    const error = rejected(() => validateOpenAiPreparedReply(request, p, answer([paragraph(text)])));
    assert.deepEqual(diagnostic(error), { phase: 'grounding', reason: 'unknown_identifier' });
    assert.equal(groundingDiagnostic(error)?.predicate, predicate);
  }
});

test('same known score can yield unknown_identifier solely from the current strict Unicode typography boundary', () => {
  const p = policy(),
    request = prepareOpenAiSummary(report, p);
  const normal = 'Сканер сообщил CVSS (9.8). Проверьте применимость.';
  assert.equal(validateReply(answer([paragraph(normal)]), report, true).hypotheses[0].text, normal);
  rejected(() => validateOpenAiPreparedReply(request, p, answer([paragraph(normal)])));
  for (const punctuation of ['…', '—']) {
    const text = `Сканер сообщил CVSS (9.8)${punctuation} проверьте применимость.`;
    const rejection = remediationGroundingRejection(text, [first]);
    assert.equal(rejection?.predicate, 'score_boundary');
    assert.equal(rejection?.witness.sourceRelation, 'cited_value_match');
    assert.equal(rejection?.witness.boundaryClass, 'typography');
    const error = rejected(() => validateOpenAiPreparedReply(request, p, answer([paragraph(text)])));
    assert.deepEqual(diagnostic(error), { phase: 'grounding', reason: 'unknown_identifier' });
    assert.equal(groundingDiagnostic(error)?.predicate, 'score_boundary');
  }
});

test('APK and Debian epoch/revision identities survive preparation exactly; case-changing and shortened versions are not normalized', () => {
  const debian: SafeFinding = {
    ...first,
    ecosystem: 'deb',
    packageName: 'libc6',
    installedVersion: '2:2.36-9+deb12u1',
    fixedVersion: '2:2.36-9+deb12u2',
  };
  const source = { ...report, findings: [debian], findingCount: 1 },
    p = policy(),
    request = prepareOpenAiSummary(source, p);
  assert.deepEqual(JSON.parse(JSON.parse(request.body).messages[1].content).findings, [debian]);
  const valid = {
    ...reportBinding(source),
    hypotheses: [paragraph('Пакет libc6 версии 2:2.36-9+deb12u1. Сообщено исправление 2:2.36-9+deb12u2.')],
  };
  assert.equal(validateReply(valid, source, true).hypotheses[0].text, valid.hypotheses[0].text);
  rejected(() => validateOpenAiPreparedReply(request, p, valid));
  for (const text of [
    'Пакет Libc6 версии 2:2.36-9+deb12u1.',
    'Версия 2.36. Требуется проверка.',
    'Версия 2.36-9+deb12u1. Требуется проверка.',
  ]) {
    const error = rejected(() =>
      validateOpenAiPreparedReply(request, p, { ...valid, hypotheses: [paragraph(text)] }),
    );
    assert.equal(diagnostic(error)?.phase, 'grounding');
  }
});

for (const knownUsage of [true, false]) {
  test(`synthetic runtime grounding/accounting boundary, usage ${knownUsage ? 'known' : 'unknown'}, survives durable reopen without refund`, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'openai-grounding-accounting-')),
      path = join(dir, 'llm-usage.sqlite');
    const p = policy(),
      quotaPolicy = quotaPolicyFromEnvironment({
        ...quotaEnv,
        LLM_QUOTA_MONETARY_LIMIT: 'uncapped',
        LLM_QUOTA_USER_COST_USD: undefined,
        LLM_QUOTA_SCAN_COST_USD: undefined,
        LLM_QUOTA_OBSERVATION_COST_USD: undefined,
        LLM_QUOTA_OBSERVATION_COST_MICROS: '1000000',
      })!;
    assert.ok(quotaPolicy);
    let ledger = new QuotaLedger(path, quotaPolicy, Date.now, true),
      calls = 0,
      observed = 0;
    const events: string[] = [];
    const runtime = createOpenAiRuntime(
      {
        policy: p,
        accountingRevision: 'synthetic-grounding',
        maxConcurrent: 1,
        spending: { userBudgetMicros: null, scanBudgetMicros: null },
      },
      quotaPolicy,
      () =>
        new OpenAiProvider(p, syntheticOpenAiKey, {
          async sendGuarded(_url, _init, guard) {
            guard(() => {
              calls++;
              events.push('send');

              return undefined;
            });

            return new Response(
              JSON.stringify({
                model: p.model,
                ...(knownUsage
                  ? { usage: { prompt_tokens: 500, completion_tokens: 32, total_tokens: 532 } }
                  : {}),
                choices: [
                  {
                    finish_reason: 'stop',
                    message: {
                      role: 'assistant',
                      content: JSON.stringify(
                        answer([
                          paragraph('Пакет semver версии 7.5.0. Требуется проверка.'), // Exact source exists, but this paragraph cites the other finding.
                        ]),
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
      const operation = runtime.prepareSummary(report),
        binding = {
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
            events.push('durable-receipt');
            assert.deepEqual(receipt, {
              input: 500,
              output: 32,
              costMicros: 519,
              source: 'server-estimated-configured-rates-not-invoice',
            });
            assert.equal(ledger.snapshot(binding.subject, binding.scanId).scan.used.costMicros, 519);
          },
        ),
        (error) => {
          assert.ok(error instanceof HttpException);

          if (knownUsage) {
            assert.deepEqual(error.getResponse(), { errorCode: 'LLM_INVALID_RESPONSE' });
            assert.deepEqual(diagnostic(error), { phase: 'grounding', reason: 'unknown_identifier' });
            assert.equal(groundingDiagnostic(error)?.predicate, 'package_label');
          } else {
            assert.deepEqual(error.getResponse(), { errorCode: 'LLM_PROVIDER_UNAVAILABLE' });
            assert.deepEqual(diagnostic(error), { phase: 'accounting', reason: 'observation_failed' });
            assert.equal(groundingDiagnostic(error), undefined);
          }

          return true;
        },
      );
      attempt.release(); // Real terminal cleanup can only release reserved rows, not either of these dispatched/settled states.
      ledger.close();
      ledger = new QuotaLedger(path, quotaPolicy);
      const view = ledger.snapshot(binding.subject, binding.scanId);
      for (const scope of [view.user, view.scan]) {
        assert.deepEqual(
          scope.used,
          knownUsage ? { input: 500, output: 32, costMicros: 519 } : { input: 0, output: 0, costMicros: 0 },
        );
        assert.deepEqual(scope.held, knownUsage ? { input: 0, output: 0, costMicros: 0 } : operation.reserve);
      }
      assert.equal(observed, knownUsage ? 1 : 0);
      assert.equal(calls, 1);
      assert.deepEqual(events, knownUsage ? ['send', 'durable-receipt'] : ['send']);
    } finally {
      ledger.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
}
