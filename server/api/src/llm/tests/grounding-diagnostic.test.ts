import 'reflect-metadata';
import assert from 'node:assert/strict';
import test from 'node:test';
import { HttpException, type ArgumentsHost } from '@nestjs/common';
import type { HttpAdapterHost } from '@nestjs/core';
import { PUBLIC_IMAGE_PROFILE } from '../../oci/public-image-policy.js';
import { reportBinding, validateChatReply } from '../history-contract.js';
import { LlmExceptionFilter } from '../llm-exception.filter.js';
import {
  carryDiagnostic,
  diagnose,
  diagnoseGrounding,
  diagnostic,
  diagnosticHeaders,
  groundingDiagnostic,
  GROUNDING_PREDICATES,
  type GroundingPredicate,
} from '../provider-diagnostic.js';
import { groundedRemediationText, remediationGroundingFailure } from '../remediation-identifiers.js';
import { validateReply } from '../response.js';
import type { ReportContext, SafeFinding } from '../report-context.js';
import { fixtureReport } from './fixtures.js';

const finding: SafeFinding = {
  check: 'vuln',
  findingId: `vuln-${'a'.repeat(64)}`,
  severity: 'HIGH',
  cveId: 'CVE-2026-1234',
  identifierKind: 'cve',
  ecosystem: 'deb',
  packageName: 'libc6',
  installedVersion: '1.2.3-beta.1',
  fixedVersion: null,
  fixedVersionReported: false,
  assessments: [
    { cvss: { scoreState: 'available', reportedScore: 9.8, versionState: 'available', version: '3.1' } },
  ],
};
const report: ReportContext = { ...fixtureReport, profile: PUBLIC_IMAGE_PROFILE, findings: [finding] };
const paragraph = (text: string) => ({ text, citations: [finding.findingId] });
const summary = (texts: string[], context = report, russian = true) =>
  validateReply({ ...reportBinding(context), hypotheses: texts.map(paragraph) }, context, russian);
const chat = (text: string) =>
  validateChatReply({ ...reportBinding(report), ...paragraph(text) }, report, true);
function rejected(action: () => unknown): HttpException {
  try {
    action();
  } catch (error) {
    assert.ok(error instanceof HttpException);
    assert.equal(error.getStatus(), 502);
    assert.deepEqual(error.getResponse(), { errorCode: 'LLM_INVALID_RESPONSE' });

    return error;
  }

  return assert.fail('validator must reject');
}

const groundingHeaders = (predicate: GroundingPredicate, index: number) => ({
  'X-LLM-Failure-Phase': 'grounding',
  'X-LLM-Failure-Reason': 'unknown_identifier',
  'X-LLM-Grounding-Predicate': predicate,
  'X-LLM-Grounding-Index': String(index),
});
// Expected observations for the concrete rejected strings below, not inferred from production output.
const rejectionHeaders = (predicate: GroundingPredicate, index: number, boundary?: string) => {
  const witnesses: Record<GroundingPredicate, readonly [string, string, string]> = {
    cvss_version: ['no_cited_value_match', 'ascii_identity', 'end'],
    package_label: ['no_cited_value_match', 'ascii_identity', 'end'],
    version_label: ['no_cited_value_match', 'ascii_identity', 'end'],
    update_target: ['no_cited_value_match', 'ascii_identity', 'end'],
    score_parentheses: ['indeterminate', 'indeterminate', 'indeterminate'],
    score_value: ['no_cited_value_match', 'unsigned_decimal', 'sentence_punctuation'],
    score_boundary: ['cited_value_match', 'unsigned_decimal', 'identity_continuation'],
    unmasked_tilde: ['indeterminate', 'tilde', 'sentence_punctuation'],
    unmasked_dotted_number: ['no_cited_value_match', 'unsigned_decimal', 'sentence_punctuation'],
    advisory_identifier: ['no_cited_value_match', 'ascii_identity', 'indeterminate'],
  };
  const [source, lexical, edge] = witnesses[predicate];

  return {
    ...groundingHeaders(predicate, index),
    'X-LLM-Grounding-Source-Relation': source,
    'X-LLM-Grounding-Lexical-Class': lexical,
    'X-LLM-Grounding-Boundary-Class': boundary ?? edge,
  };
};
const cases = [
  ['Версия CVSS: 9.9.', 'cvss_version'],
  ['Пакет OtherPackage.', 'package_label'],
  ['Версия 9.9.', 'version_label'],
  ['Обновите libc6 до 9.9.', 'update_target'],
  ['Сканер сообщил CVSS(9.8.', 'score_parentheses'],
  ['Сканер сообщил CVSS 9.9.', 'score_value'],
  ['Сканер сообщил CVSS 9.8/path.', 'score_boundary'],
  ['Проверить ~.', 'unmasked_tilde'],
  ['Сканер сообщил 99.99.', 'unmasked_dotted_number'],
] as const;

for (const [text, predicate] of cases) {
  test(`grounding finite category ${predicate}; boolean API and chat index0`, () => {
    assert.equal(remediationGroundingFailure(text, [finding]), predicate);
    assert.equal(groundedRemediationText(text, [finding]), false);
    assert.deepEqual(diagnosticHeaders(rejected(() => chat(text))), rejectionHeaders(predicate, 0));
    const error = rejected(() => summary([text]));
    // Summary markup inspection precedes grounding; chat cleanText permits tilde.
    assert.deepEqual(
      diagnosticHeaders(error),
      predicate === 'unmasked_tilde'
        ? { 'X-LLM-Failure-Phase': 'content', 'X-LLM-Failure-Reason': 'invalid_content' }
        : rejectionHeaders(predicate, 0),
    );
  });
}

test('advisory identifier is a separate later predicate, including legacy Russian guard', () => {
  const text = 'Проверить CVE-2099-9999.';
  assert.equal(remediationGroundingFailure(text, [finding]), undefined);
  assert.equal(groundedRemediationText(text, [finding]), true);
  for (const action of [
    () => summary([text]),
    () => chat(text),
    () => summary([text], { ...report, profile: undefined }),
  ]) {
    assert.deepEqual(diagnosticHeaders(rejected(action)), rejectionHeaders('advisory_identifier', 0));
  }
  assert.deepEqual(
    new Set([...cases.map(([, predicate]) => predicate), 'advisory_identifier']),
    new Set(GROUNDING_PREDICATES),
  );
});

test('summary stops at first failing paragraph; zero-based index includes upper bound11', () => {
  const valid = 'Проверить libc6.';
  assert.deepEqual(
    diagnosticHeaders(rejected(() => summary([valid, 'Пакет OtherPackage.', 'Версия 9.9.']))),
    rejectionHeaders('package_label', 1),
  );
  assert.deepEqual(
    diagnosticHeaders(rejected(() => summary([...Array<string>(11).fill(valid), 'Версия 9.9.']))),
    rejectionHeaders('version_label', 11),
  );
  assert.deepEqual(diagnosticHeaders(rejected(() => summary(Array<string>(13).fill('Версия 9.9.')))), {
    'X-LLM-Failure-Phase': 'content',
    'X-LLM-Failure-Reason': 'invalid_content',
  });
});

test('predicate priority follows validator passes, not guessed text offsets; content precedes grounding, grounding precedes language', () => {
  for (const [text, expected] of [
    ['Пакет OtherPackage. Версия CVSS: 9.9.', 'cvss_version'],
    ['CVSS 9.9. Пакет OtherPackage.', 'package_label'],
    ['CVSS 9.9. Сканер сообщил CVSS(9.8.', 'score_parentheses'],
    ['CVSS(9.8)/path. CVSS 9.9.', 'score_boundary'],
    ['Версия 9.9. This is English.', 'version_label'],
    ['Проверить CVE-2099-9999. Пакет OtherPackage.', 'package_label'],
  ] as const) {
    assert.deepEqual(
      diagnosticHeaders(rejected(() => summary([text]))),
      rejectionHeaders(expected, 0, text === 'Версия 9.9. This is English.' ? 'whitespace' : undefined),
    );
  }
  assert.deepEqual(diagnosticHeaders(rejected(() => summary(['https://private.invalid Версия 9.9.']))), {
    'X-LLM-Failure-Phase': 'content',
    'X-LLM-Failure-Reason': 'invalid_content',
  });
  assert.deepEqual(diagnosticHeaders(rejected(() => summary(['This is English.', 'Версия 9.9.']))), {
    'X-LLM-Failure-Phase': 'language',
    'X-LLM-Failure-Reason': 'not_russian',
    'X-LLM-Language-Reason': 'insufficient_russian',
    'X-LLM-Language-Index': '0',
    'X-LLM-Language-Token-Class': 'indeterminate',
  });
  // Public grounding remains active even when the optional Russian guard is off.
  assert.deepEqual(
    diagnosticHeaders(rejected(() => summary(['Версия 9.9.'], report, false))),
    rejectionHeaders('version_label', 0),
  );
});

test('diagnostics do not change acceptance or create exemptions for uncited/unsafe/English identities', () => {
  for (const text of [
    'Проверить libc6…',
    'libc6—затем повторить сканирование.',
    'Проверить версию 1.2.3-beta.1…',
    'Сканер сообщил CVSS:(9.8).',
    'Сканер сообщил CVSS—9.8.',
    'Версия CVSS: 3.1.',
  ]) {
    assert.equal(remediationGroundingFailure(text, [finding]), undefined);
    assert.equal(groundedRemediationText(text, [finding]), true);
    assert.equal(summary([text]).hypotheses[0].text, text);
    assert.equal(chat(text).text, text);
  }
  for (const text of [
    'Проверить OtherPackage.',
    'Сканер сообщил CVSS 7.5.',
    'Проверить libc6-extra.',
    'Проверить libc6.evil.',
    'Проверить libc6/path.',
    'Проверить libc6@host.',
    'Проверить libc6:443.',
    'Проверить libc6… This is English.',
  ]) {
    rejected(() => summary([text]));
    rejected(() => chat(text));
  }
});

test('grounding metadata is immutable, separate/private and first-wins through carry', () => {
  const source = Object.freeze(new Error('synthetic-private-message'));
  diagnoseGrounding(source, 'package_label', 11);
  diagnoseGrounding(source, 'score_value', 0);
  diagnose(source, 'language', 'not_russian');
  assert.deepEqual(groundingDiagnostic(source), { predicate: 'package_label', index: 11 });
  assert.ok(Object.isFrozen(groundingDiagnostic(source)));
  assert.ok(Object.isFrozen(diagnostic(source)));
  const target = Object.freeze(new HttpException({ errorCode: 'LLM_INVALID_RESPONSE' }, 502));
  assert.equal(carryDiagnostic(source, target), target);
  assert.deepEqual(diagnosticHeaders(target), groundingHeaders('package_label', 11));
  const language = diagnose(new Error(), 'language', 'not_russian');
  carryDiagnostic(source, language);
  diagnoseGrounding(language, 'score_value', 1);
  assert.equal(groundingDiagnostic(language), undefined);
  assert.deepEqual(diagnosticHeaders(language), {
    'X-LLM-Failure-Phase': 'language',
    'X-LLM-Failure-Reason': 'not_russian',
  });
  const generic = diagnose(new Error(), 'grounding', 'unknown_identifier');
  diagnoseGrounding(generic, 'package_label', 2);
  carryDiagnostic(source, generic);
  assert.equal(groundingDiagnostic(generic), undefined, 'generic first cause cannot later be enriched');
  const returned = diagnosticHeaders(source);
  returned['X-LLM-Grounding-Index'] = 'spoof';
  assert.deepEqual(diagnosticHeaders(source), groundingHeaders('package_label', 11));
  assert.equal(Reflect.set(groundingDiagnostic(source)!, 'index', 0), false);
  assert.doesNotMatch(
    JSON.stringify(source) + JSON.stringify(target),
    /package_label|predicate|synthetic-private/,
  );
});

test('spoofed properties/prototypes and invalid factory metadata cannot become grounding headers', () => {
  for (const value of [
    null,
    undefined,
    0,
    'grounding',
    { phase: 'grounding', reason: 'unknown_identifier', predicate: 'package_label', index: 0 },
    Object.create({
      diagnostic: { phase: 'grounding', reason: 'unknown_identifier' },
      groundingDiagnostic: { predicate: 'package_label', index: 0 },
    }),
  ]) {
    assert.deepEqual(diagnosticHeaders(value), {});
    assert.equal(groundingDiagnostic(value), undefined);
    assert.deepEqual(diagnosticHeaders(carryDiagnostic(value, new Error())), {});
  }
  for (const [predicate, index] of [
    ['synthetic-private\r\nInjected: yes', 0],
    ['score_value', -1],
    ['score_value', 12],
    ['score_value', 0.5],
    ['score_value', NaN],
    ['score_value', Infinity],
    ['score_value', '0'],
    [null, 0],
  ] as const) {
    const error = diagnoseGrounding(new Error(), predicate as GroundingPredicate, index as number);
    assert.equal(groundingDiagnostic(error), undefined);
    assert.deepEqual(diagnosticHeaders(error), {
      'X-LLM-Failure-Phase': 'grounding',
      'X-LLM-Failure-Reason': 'unknown_identifier',
    });
    diagnoseGrounding(error, 'package_label', 0);
    assert.equal(groundingDiagnostic(error), undefined);
    assert.equal(groundingDiagnostic(carryDiagnostic(error, new Error())), undefined);
  }
  for (const error of [
    diagnose(new Error(), 'headers', 'http_error'),
    diagnose(new Error(), 'language', 'not_russian'),
  ]) {
    assert.equal(groundingDiagnostic(error), undefined);
    assert.ok(!Object.keys(diagnosticHeaders(error)).some((key) => key.includes('Grounding')));
  }
});

test('exception filter emits only trusted finite grounding headers, never diagnostic/raw fields in JSON body', () => {
  for (const trusted of [false, true]) {
    const headers = new Map<string, unknown>();
    let body: unknown, status: unknown;
    const response = { setHeader: (key: string, value: unknown) => headers.set(key, value) };
    const filter = new LlmExceptionFilter({
      httpAdapter: {
        isHeadersSent: () => false,
        reply: (_response: unknown, value: unknown, code: unknown) => {
          body = value;
          status = code;
        },
      },
    } as unknown as HttpAdapterHost);
    const host = {
      switchToHttp: () => ({
        getRequest: () => ({ url: `/api/v1/browser/scans/${report.scanId}/llm/summary` }),
        getResponse: () => response,
      }),
    } as unknown as ArgumentsHost;
    const exception = new HttpException(
      {
        errorCode: 'LLM_INVALID_RESPONSE',
        predicate: 'synthetic-private',
        index: 999,
        diagnostic: { phase: 'grounding', reason: 'unknown_identifier' },
        groundingDiagnostic: { predicate: 'package_label', index: 1 },
      },
      502,
    );

    if (trusted) {
      carryDiagnostic(
        rejected(() => summary(['Проверить libc6.', 'Пакет OtherPackage.'])),
        exception,
      );
    }

    filter.catch(exception, host);
    assert.equal(status, 502);
    assert.deepEqual(body, { errorCode: 'LLM_INVALID_RESPONSE' });
    assert.equal(headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(
      Object.fromEntries([...headers].filter(([key]) => key.startsWith('X-LLM-'))),
      trusted ? rejectionHeaders('package_label', 1) : {},
    );
    assert.doesNotMatch(
      JSON.stringify(body) + JSON.stringify([...headers]),
      /synthetic-private|OtherPackage|999|citations|hypotheses/,
    );
  }
});
