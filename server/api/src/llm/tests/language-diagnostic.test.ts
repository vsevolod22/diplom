import 'reflect-metadata';
import assert from 'node:assert/strict';
import test from 'node:test';
import { HttpException, type ArgumentsHost } from '@nestjs/common';
import type { HttpAdapterHost } from '@nestjs/core';
import { PUBLIC_IMAGE_PROFILE } from '../../oci/public-image-policy.js';
import { reportBinding, validateChatReply } from '../history-contract.js';
import {
  finiteLanguageRejection,
  insufficientRussian,
  residualTokenClass,
  LANGUAGE_REASONS,
  LANGUAGE_TOKEN_CLASSES,
  type LanguageRejection,
} from '../language-rejection.js';
import {
  carryDiagnostic,
  diagnose,
  diagnoseGrounding,
  diagnoseLanguage,
  diagnosticHeaders,
  languageDiagnostic,
} from '../provider-diagnostic.js';
import {
  publicReportHumanText,
  publicReportLanguageFailure,
  withoutCitedPackageIdentifiers,
} from '../remediation-identifiers.js';
import {
  russianHumanText,
  russianHumanTextFailure,
  withoutPreservedIdentifiers,
  technicalIdentifiers,
} from '../russian-text.js';
import { validateReply } from '../response.js';
import { LlmExceptionFilter } from '../llm-exception.filter.js';
import { validateTranslationReply } from '../translation-contract.js';
import { prepareSummary, prepareHistory, prepareTranslation } from '../prepared-request.js';
import { policyFromEnvironment } from '../policy.js';
import type { ReportContext, SafeFinding } from '../report-context.js';
import { fixtureEnv, fixtureReport } from './fixtures.js';

const finding: SafeFinding = {
  check: 'vuln',
  findingId: `vuln-${'a'.repeat(64)}`,
  severity: 'HIGH',
  cveId: 'CVE-2026-1234',
  identifierKind: 'cve',
  ecosystem: 'deb',
  packageName: 'libc6',
  installedVersion: '1.0',
  fixedVersion: null,
  fixedVersionReported: false,
};
const report: ReportContext = { ...fixtureReport, profile: PUBLIC_IMAGE_PROFILE, findings: [finding] };
const rejection = (
  reason: LanguageRejection['reason'],
  tokenClass: LanguageRejection['tokenClass'],
): LanguageRejection => ({ reason, tokenClass });
const base = { 'X-LLM-Failure-Phase': 'language', 'X-LLM-Failure-Reason': 'not_russian' };
const headers = (value: LanguageRejection, index: number) => ({
  ...base,
  'X-LLM-Language-Reason': value.reason,
  'X-LLM-Language-Index': String(index),
  'X-LLM-Language-Token-Class': value.tokenClass,
});
const summary = (texts: string[], context = report) =>
  validateReply(
    {
      ...reportBinding(context),
      hypotheses: texts.map((text) => ({ text, citations: [finding.findingId] })),
    },
    context,
    true,
  );
const chat = (text: string, context = report) =>
  validateChatReply({ ...reportBinding(context), text, citations: [finding.findingId] }, context, true);
function errorFrom(action: () => unknown): HttpException {
  try {
    action();
  } catch (error) {
    assert.ok(error instanceof HttpException);
    assert.equal(error.getStatus(), 502);
    assert.deepEqual(error.getResponse(), { errorCode: 'LLM_INVALID_RESPONSE' });

    return error;
  }

  return assert.fail('expected rejection, not an automatic language repair');
}

// Snapshot of the pre-diagnostic acceptance decision. New diagnostics must not
// broaden it. Mask helpers are unchanged; the public term/end regex is pinned here.
function priorRussian(text: string, reference: string): boolean {
  const prose = withoutPreservedIdentifiers(text, reference),
    russian = prose.match(/[А-Яа-яЁё]/gu)?.length ?? 0;
  const other = prose.replace(/[А-Яа-яЁё]/gu, '').match(/\p{L}/gu)?.length ?? 0;

  if (!russian && !other) {
    return reference.includes(text) && (technicalIdentifiers(text).length > 0 || /^[\d\s.,:+-]+$/.test(text));
  }

  return russian >= 3 && other === 0;
}

function priorPublic(text: string): boolean {
  const terms = new Set([
    'API',
    'CPU',
    'CVE',
    'CVSS',
    'HTTP',
    'HTTPS',
    'JSON',
    'RCE',
    'SBOM',
    'sbom',
    'SQL',
    'SSL',
    'TEMP',
    'TLS',
    'UTF',
    'XML',
    'XSS',
    'deb',
  ]);
  const end = /(?:$|[\s;()!?«»“”"'’›—…]|[,:](?=$|\s)|(?:\.{3}|\.)(?=$|\s|[»”"'’›]))/u.source;
  const prose = withoutCitedPackageIdentifiers(text, [finding])
    .replace(
      /(?<![\p{L}\p{N}_./@:+~!,-])CVSS(?![\p{L}\p{N}_])(?=\s*[:—-]?\s*(?:\(\s*\d+(?:[.,]\d+)?\s*\)|\d+(?:[.,]\d+)?)(?:$|[\s;()!?«»“”"']|[,.:](?=$|\s)))/gu,
      ' ',
    )
    .replace(
      new RegExp(
        /(?<![\p{L}\p{N}_./@:+~!,-])[A-Za-z][A-Za-z0-9_+]*/u.source + `(?=${end}|[-‑](?=[А-Яа-яЁё]))`,
        'gu',
      ),
      (token) => (terms.has(token) ? ' ' : token),
    );

  return (prose.match(/[А-Яа-яЁё]/gu)?.length ?? 0) >= 3 && priorRussian(prose, JSON.stringify([finding]));
}

test('shared failure evaluators preserve pre-diagnostic boolean acceptance, including legacy identifier-only/minimum-Russian rules', () => {
  const reference = 'Node.js OpenSSL CVE-2026-1234 1.0';
  for (const text of [
    'Проверить libc6.',
    'Проверить ‹libc6›.',
    'Проверить TLS‑соединение.',
    'Проверить SBOM...',
    'Проверить «SBOM.»',
    'Проверить CVSS.',
    'Проверить CVSS:9.8.',
    'Проверить [libc6].',
    'Проверить libc6-extra.',
    'Проверить SBOM.example.',
    'Проверить DoS.',
    'Проверить DDoS.',
    'Проверить MITM.',
    'Проверить OOM.',
    'This is English.',
    'И English',
    'Да 日本',
    'Это 日本',
    'Это English 日本',
    'Проверить Ω.',
    'OpenSSL',
    'Node.js',
    'CVE-2026-1234',
    '1.0',
    '123',
    '',
    '   ',
    'Проверить OpenSSL.',
  ]) {
    assert.equal(russianHumanText(text, reference), priorRussian(text, reference), text);
    assert.equal(russianHumanTextFailure(text, reference) === undefined, priorRussian(text, reference), text);
    assert.equal(publicReportHumanText(text, [finding]), priorPublic(text), text);
    assert.equal(publicReportLanguageFailure(text, [finding]) === undefined, priorPublic(text), text);
  }
});

for (const [text, expected] of [
  ['This is English.', rejection('insufficient_russian', 'indeterminate')],
  ['Да English 日本', rejection('insufficient_russian', 'indeterminate')],
  ['Проверить OtherPackage.', rejection('residual_latin', 'unknown')],
  ['Проверить 日本.', rejection('residual_other_script', 'unknown')],
  ['Проверить OtherPackage 日本.', rejection('mixed', 'unknown')],
] as const) {
  test(`public language reason/index is finite: ${text}`, () => {
    assert.deepEqual(publicReportLanguageFailure(text, [finding]), expected);
    assert.deepEqual(
      diagnosticHeaders(errorFrom(() => summary(['Проверить libc6.', text]))),
      headers(expected, 1),
    );
    assert.deepEqual(diagnosticHeaders(errorFrom(() => chat(text))), headers(expected, 0));
  });
}

test('minimum Russian has priority, first residual determines class, summary first failure wins at index0..11', () => {
  let calls = 0;
  assert.deepEqual(
    russianHumanTextFailure('Да Latin 日本', '', () => {
      calls++;

      return 'unknown';
    }),
    insufficientRussian(),
  );
  assert.equal(calls, 0);
  assert.deepEqual(
    publicReportLanguageFailure('Проверить [SBOM] OtherPackage 日本', [finding]),
    rejection('mixed', 'conventional_report_term'),
  );
  assert.deepEqual(
    publicReportLanguageFailure('Проверить OtherPackage [SBOM] 日本', [finding]),
    rejection('mixed', 'unknown'),
  );
  assert.deepEqual(
    publicReportLanguageFailure('Проверить [libc6].', [finding]),
    rejection('residual_latin', 'cited_identity'),
  );
  assert.deepEqual(
    publicReportLanguageFailure('Проверить [deb].', [finding]),
    rejection('residual_latin', 'cited_ecosystem'),
  );
  // Summary rejects brackets at content before language; chat has no such markup predicate.
  assert.deepEqual(
    diagnosticHeaders(errorFrom(() => chat('Проверить [libc6].'))),
    headers(rejection('residual_latin', 'cited_identity'), 0),
  );
  assert.deepEqual(diagnosticHeaders(errorFrom(() => summary(['Проверить [libc6].']))), {
    'X-LLM-Failure-Phase': 'content',
    'X-LLM-Failure-Reason': 'invalid_content',
  });
  assert.deepEqual(
    diagnosticHeaders(errorFrom(() => summary(['This is English.', 'Проверить 日本.']))),
    headers(insufficientRussian(), 0),
  );
  assert.deepEqual(
    diagnosticHeaders(
      errorFrom(() => summary([...Array<string>(11).fill('Проверить libc6.'), 'Проверить 日本.'])),
    ),
    headers(rejection('residual_other_script', 'unknown'), 11),
  );
});

test('diagnostic dictionaries never mine wrong-source/uncited/free text and ambiguous class is indeterminate', () => {
  const uncited = { ...finding, findingId: `vuln-${'b'.repeat(64)}`, packageName: 'OtherPackage' };
  const context = { ...report, findings: [finding, uncited], findingCount: 2 };
  assert.deepEqual(
    diagnosticHeaders(errorFrom(() => summary(['Проверить OtherPackage.'], context))),
    headers(rejection('residual_latin', 'unknown'), 0),
  );
  for (const value of [
    { ...finding, check: 'config' },
    { ...finding, packageName: undefined, note: 'libc6' },
  ] satisfies SafeFinding[]) {
    assert.deepEqual(
      publicReportLanguageFailure('Проверить [libc6].', [value]),
      rejection('residual_latin', 'unknown'),
    );
  }
  assert.deepEqual(
    publicReportLanguageFailure('Проверить [libc6-extra].', [finding]),
    rejection('residual_latin', 'indeterminate'),
  );
  assert.deepEqual(
    publicReportLanguageFailure('Проверить [deb].', [{ ...finding, packageName: 'deb' }]),
    rejection('residual_latin', 'indeterminate'),
  );
  const sources = {
    identities: new Set(['pkg', 'pkg.']),
    ecosystems: new Set<string>(),
    reportTerms: new Set<string>(),
  };
  assert.equal(residualTokenClass('pkg.', 0, sources), 'indeterminate');
  assert.equal(residualTokenClass('pkg/path.', 0, sources), 'indeterminate');
  assert.equal(residualTokenClass('a'.repeat(257), 0, sources), 'indeterminate');
  assert.equal(residualTokenClass(' '.repeat(16384) + 'pkg', 16384, sources), 'indeterminate');
  assert.equal(
    residualTokenClass('pkg', 0, {
      ...sources,
      ecosystems: new Set(Array.from({ length: 257 }, (_, n) => String(n))),
    }),
    'indeterminate',
  );
});

test('language metadata factory copies/freezes valid pairs and carries only first cause, never enriches older diagnostics', () => {
  const input = { ...rejection('mixed', 'unknown') },
    frozen = finiteLanguageRejection(input)!;
  assert.notEqual(frozen, input);
  assert.ok(Object.isFrozen(frozen));
  const source = diagnoseLanguage(Object.freeze(new Error('synthetic-private')), input, 11);
  input.reason = 'residual_latin';
  input.tokenClass = 'indeterminate';
  assert.deepEqual(diagnosticHeaders(source), headers(rejection('mixed', 'unknown'), 11));
  assert.ok(
    Object.isFrozen(languageDiagnostic(source)) && Object.isFrozen(languageDiagnostic(source)?.rejection),
  );
  const target = carryDiagnostic(source, Object.freeze(new Error()));
  assert.deepEqual(diagnosticHeaders(target), headers(rejection('mixed', 'unknown'), 11));
  assert.notEqual(languageDiagnostic(target)?.rejection, languageDiagnostic(source)?.rejection);
  for (const first of [
    diagnose(new Error(), 'language', 'not_russian'),
    diagnose(new Error(), 'headers', 'http_error'),
    diagnoseGrounding(new Error(), 'package_label', 0),
    diagnoseLanguage(new Error(), insufficientRussian(), 0),
  ]) {
    const before = diagnosticHeaders(first);
    carryDiagnostic(source, first);
    diagnoseLanguage(first, input, 2);
    assert.deepEqual(diagnosticHeaders(first), before);
  }
  assert.doesNotMatch(
    JSON.stringify(source) + JSON.stringify(target),
    /synthetic-private|mixed|unknown|rejection/,
  );
});

test('spoofed, accessor, partial, invalid enum/index and extra-key metadata is ignored without evaluating getters', () => {
  const valid = rejection('residual_latin', 'unknown');
  let reads = 0;
  const accessor = Object.defineProperty({ tokenClass: 'unknown' }, 'reason', {
    enumerable: true,
    get() {
      reads++;
      throw new Error('private');
    },
  });
  for (const value of [
    null,
    undefined,
    {},
    'residual_latin',
    { reason: 'mixed' },
    { ...valid, reason: 'private\r\nInjected: yes' },
    { ...valid, tokenClass: 'private' },
    { ...valid, raw: 'private' },
    { ...valid, [Symbol('extra')]: 1 },
    accessor,
    Object.create(valid),
    new Proxy(
      {},
      {
        ownKeys() {
          throw new Error('private');
        },
      },
    ),
  ]) {
    assert.equal(finiteLanguageRejection(value), undefined);
    const error = diagnoseLanguage(new Error(), value as LanguageRejection, 0);
    assert.equal(languageDiagnostic(error), undefined);
    assert.deepEqual(diagnosticHeaders(error), base);
    assert.deepEqual(diagnosticHeaders(carryDiagnostic(error, new Error())), base);
    diagnoseLanguage(error, valid, 0);
    assert.deepEqual(diagnosticHeaders(error), base);
  }
  for (const index of [-1, 12, 0.5, NaN, Infinity, '0', null]) {
    const error = diagnoseLanguage(new Error(), valid, index as number);
    assert.deepEqual(diagnosticHeaders(error), base);
    assert.equal(languageDiagnostic(error), undefined);
  }
  assert.equal(reads, 0);
  const spoof = {
    phase: 'language',
    reason: 'not_russian',
    index: 0,
    rejection: valid,
    languageDiagnostic: { index: 0, rejection: valid },
  };
  assert.deepEqual(diagnosticHeaders(spoof), {});
  assert.deepEqual(diagnosticHeaders(carryDiagnostic(spoof, new Error())), {});
  assert.ok(Object.isFrozen(LANGUAGE_REASONS) && Object.isFrozen(LANGUAGE_TOKEN_CLASSES));
});

test('filter exposes exact finite language headers but not source text, tokens, diagnostic objects or spoofed response fields', () => {
  for (const trusted of [false, true]) {
    const output = new Map<string, unknown>();
    let body: unknown;
    const response = { setHeader: (key: string, value: unknown) => output.set(key, value) };
    const filter = new LlmExceptionFilter({
      httpAdapter: {
        isHeadersSent: () => false,
        reply: (_response: unknown, value: unknown) => {
          body = value;
        },
      },
    } as unknown as HttpAdapterHost);
    const host = {
      switchToHttp: () => ({
        getRequest: () => ({ url: `/api/v1/browser/scans/${report.scanId}/llm/summary` }),
        getResponse: () => response,
      }),
    } as unknown as ArgumentsHost;
    const error = new HttpException(
      {
        errorCode: 'LLM_INVALID_RESPONSE',
        languageDiagnostic: { index: 0, rejection: rejection('mixed', 'unknown') },
        raw: 'synthetic-private',
      },
      502,
    );

    if (trusted) {
      carryDiagnostic(
        errorFrom(() => summary(['Проверить OtherPackage.'])),
        error,
      );
    }

    filter.catch(error, host);
    assert.deepEqual(body, { errorCode: 'LLM_INVALID_RESPONSE' });
    assert.deepEqual(
      Object.fromEntries([...output].filter(([key]) => key.startsWith('X-LLM-'))),
      trusted ? headers(rejection('residual_latin', 'unknown'), 0) : {},
    );
    assert.doesNotMatch(
      JSON.stringify(body) + JSON.stringify([...output]),
      /OtherPackage|synthetic-private|languageDiagnostic|tokenClass/,
    );
  }
});

test('legacy summary/chat and translation keep old behavior without new language metadata; prepared public requests require direct Russian', () => {
  const legacy = { ...report, profile: undefined };
  for (const action of [
    () => summary(['This is English.'], legacy),
    () => chat('This is English.', legacy),
  ]) {
    const error = errorFrom(action);
    assert.deepEqual(diagnosticHeaders(error), base);
    assert.equal(languageDiagnostic(error), undefined);
  }
  const original = { title: 'Memory flaw in OpenSSL', description: null };
  assert.deepEqual(
    validateTranslationReply({ title: 'Ошибка памяти в OpenSSL', description: null }, original),
    { title: 'Ошибка памяти в OpenSSL', description: null },
  );
  const error = errorFrom(() => validateTranslationReply(original, original));
  assert.deepEqual(diagnosticHeaders(error), {
    'X-LLM-Failure-Phase': 'translation_title',
    'X-LLM-Failure-Reason': 'not_russian',
  });
  assert.equal(languageDiagnostic(error), undefined);
  const policy = policyFromEnvironment({
    ...fixtureEnv,
    LLM_FREE_ONLY: 'true',
    LLM_MODEL: 'dots-studio/dots-3-note-preview:free',
    LLM_PROVIDER_ALLOWLIST: 'atlas-cloud/fp8',
    LLM_RETENTION: 'no-training',
    LLM_REQUEST_BUDGET_USD: '0',
    LLM_INPUT_PRICE_PER_MILLION_USD: '0',
    LLM_OUTPUT_PRICE_PER_MILLION_USD: '0',
    LLM_REQUEST_PRICE_USD: '0',
  })!;
  for (const prepared of [prepareSummary(report, policy), prepareHistory({ report }, policy)]) {
    const system = JSON.parse(prepared.body).messages[0].content;
    assert.match(system, /Write (?:all )?human-readable (?:hypothesis |response )?text in Russian/);
    assert.match(system, /preserve JSON keys, bindings, identifiers and citations exactly/);
    assert.doesNotMatch(system, /Translate only the supplied title and description/);
  }
  const translation = JSON.parse(prepareTranslation(original, policy).body);
  assert.match(
    translation.messages[0].content,
    /Translate only the supplied title and description into Russian/,
  );
});
