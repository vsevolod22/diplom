import assert from 'node:assert/strict';
import test from 'node:test';
import { HttpException } from '@nestjs/common';
import { PUBLIC_IMAGE_PROFILE } from '../../oci/public-image-policy.js';
import { OPENAI_PROMPTS } from '../openai-prompts.js';
import { createOpenAiPolicy } from '../openai-policy.js';
import {
  prepareOpenAiSummary,
  prepareOpenAiChat,
  validateOpenAiPreparedReply,
} from '../openai-prepared-request.js';
import { reportBinding, validateChatReply } from '../history-contract.js';
import { validateReply } from '../response.js';
import { openAiNarrative } from '../openai-response-contract.js';
import { safeHistoryFinding } from '../history-sources.js';
import { diagnostic, diagnosticHeaders, languageDiagnostic } from '../provider-diagnostic.js';
import {
  publicReportLanguageFailure,
  remediationGroundingRejection,
  withoutCitedPackageIdentifiers,
} from '../remediation-identifiers.js';
import { residualTokenClass } from '../language-rejection.js';
import type { ReportContext, SafeFinding } from '../report-context.js';
import { openAiSettings, openAiReport, openAiHistory } from './openai-core.fixture.js';

// Synthetic diagnostics only. No native model answer, request, account or secret is used.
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
  advisoryState: 'unknown',
};
const second: SafeFinding = {
  ...first,
  findingId: `vuln-${'b'.repeat(64)}`,
  cveId: 'CVE-2026-1002',
  packageName: 'libcrypto3',
};
const report: ReportContext = {
  ...openAiReport,
  profile: PUBLIC_IMAGE_PROFILE,
  requestedChecks: ['vuln'],
  findings: [first, second],
  findingCount: 2,
  coverage: {
    secret: { outcome: 'unknown', reason: 'CHECK_NOT_REQUESTED' },
    config: { outcome: 'unknown', reason: 'CHECK_NOT_REQUESTED' },
    sbom: { outcome: 'unknown', reason: 'CHECK_NOT_REQUESTED' },
    vuln: { outcome: 'checked', findingCount: 2 },
  },
  omittedEvidence:
    'All free text, URLs, credentials, env and raw output excluded; package identities and versions are sanitized scanner facts',
};
function prepared(context = report) {
  assert.ok(context.findings.every(safeHistoryFinding));
  const policy = createOpenAiPolicy(
    {
      ...openAiSettings,
      monetaryLimit: 'uncapped',
      requestBudgetMicros: null,
      inputPriceMicrosPerMillion: 750000,
      outputPriceMicrosPerMillion: 4500000,
    },
    OPENAI_PROMPTS,
  );
  assert.ok(policy);
  const history = {
    ...openAiHistory,
    report: context,
    omission: {
      ...openAiHistory.omission,
      findings: context.findingCount - context.findings.length,
      selectedFindingIds: context.findings.map((f) => f.findingId),
    },
  };

  return { policy, summary: prepareOpenAiSummary(context, policy), chat: prepareOpenAiChat(history, policy) };
}

function reject(action: () => unknown) {
  try {
    action();
  } catch (error) {
    assert.ok(error instanceof HttpException);
    assert.equal(error.getStatus(), 502);
    assert.deepEqual(error.getResponse(), { errorCode: 'LLM_INVALID_RESPONSE' });

    return error;
  }

  return assert.fail('synthetic reply unexpectedly passed the existing guard');
}

function check(text: string, context = report, citations = context.findings.map((f) => f.findingId)) {
  const p = prepared(context),
    before = structuredClone(context);
  const summaryInput = { ...reportBinding(context), hypotheses: [{ text, citations }] };
  const chatInput = { ...reportBinding(context), text, citations };
  // Preserve the shared/OpenRouter controls; only OpenAI adds the narrative gate.
  const sharedSummary = validateReply(summaryInput, context, true),
    sharedChat = validateChatReply(chatInput, context, true);
  assert.equal(sharedSummary.hypotheses[0].text, text);
  assert.equal(sharedChat.text, text);

  if (openAiNarrative(text)) {
    const summary = validateOpenAiPreparedReply(p.summary, p.policy, summaryInput);
    const chat = validateOpenAiPreparedReply(p.chat, p.policy, chatInput);
    assert.equal(summary.operation, 'summary');
    assert.equal(chat.operation, 'chat');

    if (summary.operation === 'summary' && chat.operation === 'chat') {
      assert.deepEqual(Buffer.from(summary.value.hypotheses[0].text), Buffer.from(text));
      assert.deepEqual(Buffer.from(chat.value.text), Buffer.from(text));
      assert.deepEqual(summary.value.hypotheses[0].citations, citations);
      assert.deepEqual(
        chat.value.sources.map((s) => s.finding.findingId),
        citations,
      );
    }
  } else {
    assert.equal(
      diagnostic(reject(() => validateOpenAiPreparedReply(p.summary, p.policy, summaryInput)))?.phase,
      'content',
    );
    assert.equal(
      diagnostic(reject(() => validateOpenAiPreparedReply(p.chat, p.policy, chatInput)))?.phase,
      'content',
    );
  }

  assert.deepEqual(context, before);
}

function summaryError(
  texts: string[],
  context = report,
  citations = context.findings.map((f) => f.findingId),
) {
  const p = prepared(context);

  return reject(() =>
    validateOpenAiPreparedReply(p.summary, p.policy, {
      ...reportBinding(context),
      hypotheses: texts.map((text) => ({ text, citations })),
    }),
  );
}

test('official JSON keys and finding citations are protocol fields, not English prose requiring translation', () => {
  const p = prepared();
  for (const request of [p.summary, p.chat]) {
    const wire = JSON.parse(request.body),
      fields = wire.response_format.json_schema.schema.properties;
    for (const key of ['scanId', 'digest', 'platform', 'reportVersion']) {
      assert.ok(fields[key]);
    }
    assert.match(
      wire.messages[0].content,
      /Report bindings and citations are separate protocol fields: copy them exactly/,
    );
    assert.match(wire.messages[0].content, /Do not copy package names, brands, ecosystem labels/);
  }
  check('Сканер сообщил о находке. Применимость исправления требует отдельной проверки.');
  const error = summaryError(['Сканер сообщил findingCount 2. Требуется проверка.']);
  assert.deepEqual(languageDiagnostic(error), {
    index: 0,
    rejection: { reason: 'residual_latin', tokenClass: 'unknown' },
  });
  const invalid = reject(() =>
    validateOpenAiPreparedReply(p.summary, p.policy, {
      ...reportBinding(report),
      hypotheses: [{ text: 'Требуется проверка.', citations: [first.cveId] }],
    }),
  );
  assert.equal(diagnostic(invalid)?.phase, 'content');
  assert.equal(languageDiagnostic(invalid), undefined);
});

test('shared technical headline controls stay byte-for-byte while OpenAI adds narrative-only rejection', () => {
  for (const text of [
    'Проверка libssl3 и libcrypto3: применимость исправления неизвестна.',
    'Обзор TLS и HTTP — требуется проверка доступности.',
    'Покрытие CVSS и SBOM требует проверки; неизвестные результаты не означают безопасность.',
    'Пакет libssl3 версии 3.3.2-r4. Сканер сообщил исправление 3.3.3-r0.',
    'Обзор находки CVE-2026-1001: эксплуатация не установлена.',
  ]) {
    check(text);
  }
});

test('slash-joined authorized report terms reproduce residual_latin/indeterminate without any invented score or advisory', () => {
  const sources = report.findings;
  for (const text of [
    'Обзор TLS/HTTP — требуется проверка доступности.',
    'Покрытие CVSS/SBOM требует проверки.',
  ]) {
    assert.equal(remediationGroundingRejection(text, sources), undefined);
    assert.deepEqual(publicReportLanguageFailure(text, sources), {
      reason: 'residual_latin',
      tokenClass: 'indeterminate',
    });
    const error = summaryError([text]);
    assert.deepEqual(diagnostic(error), { phase: 'language', reason: 'not_russian' });
    assert.deepEqual(languageDiagnostic(error), {
      index: 0,
      rejection: { reason: 'residual_latin', tokenClass: 'indeterminate' },
    });
  }
  // Characterization, not a request to whitelist arbitrary slash/path tokens.
  check('Обзор TLS и HTTP — требуется проверка доступности.');
  check('Покрытие CVSS и SBOM требует проверки.');
});

test('HTTP-colon headlines fail the earlier raw URL-prefix guard, not residual-language classification', () => {
  const text = 'Обзор HTTP: требуется проверка доступности.';
  assert.equal(publicReportLanguageFailure(text, report.findings), undefined);
  const error = summaryError([text]);
  assert.deepEqual(diagnostic(error), { phase: 'content', reason: 'invalid_content' });
  assert.equal(languageDiagnostic(error), undefined);
});

test('joining two cited packages is not an exact typed package; an exact scoped package with slash is still accepted', () => {
  const joined = 'Проверьте libssl3/libcrypto3: применимость исправления неизвестна.';
  assert.equal(remediationGroundingRejection(joined, report.findings), undefined);
  assert.equal(withoutCitedPackageIdentifiers(joined, report.findings), joined);
  const error = summaryError([joined]);
  assert.deepEqual(languageDiagnostic(error), {
    index: 0,
    rejection: { reason: 'residual_latin', tokenClass: 'indeterminate' },
  });
  check('Проверьте libssl3 и libcrypto3: применимость исправления неизвестна.');
  const scoped: SafeFinding = {
    ...first,
    ecosystem: 'npm',
    packageName: '@scope/package',
    installedVersion: '1.0',
    fixedVersion: '1.1',
  };
  check('Проверьте @scope/package. Применимость исправления неизвестна.', {
    ...report,
    findings: [scoped],
    findingCount: 1,
  });
});

test('index0 is the first rejecting paragraph, not character offset, token ordinal or a classifier certainty score', () => {
  const failing = 'Сначала требуется отдельно проверить применимость. Обзор TLS/HTTP ограничен.';
  assert.ok(failing.indexOf('TLS') > 20);
  const firstError = summaryError([failing, 'Требуется проверка.']);
  const secondError = summaryError(['Требуется проверка.', failing]);
  assert.deepEqual(languageDiagnostic(firstError), {
    index: 0,
    rejection: { reason: 'residual_latin', tokenClass: 'indeterminate' },
  });
  assert.deepEqual(languageDiagnostic(secondError), {
    index: 1,
    rejection: { reason: 'residual_latin', tokenClass: 'indeterminate' },
  });
  const p = prepared();
  const chatError = reject(() =>
    validateOpenAiPreparedReply(p.chat, p.policy, {
      ...reportBinding(report),
      text: failing,
      citations: report.findings.map((f) => f.findingId),
    }),
  );
  assert.equal(languageDiagnostic(chatError)?.index, 0);
});

test('runtime brands and English status/field compounds can share the same diagnostic but are not automatically authorized prose', () => {
  for (const text of [
    'Образ Node.js требует отдельной проверки.',
    'Проверка severity/HIGH требует отдельного рассмотрения.',
    'Проверка packageName/installedVersion требует отдельного рассмотрения.',
  ]) {
    assert.equal(remediationGroundingRejection(text, report.findings), undefined);
    const error = summaryError([text]);
    assert.deepEqual(languageDiagnostic(error), {
      index: 0,
      rejection: { reason: 'residual_latin', tokenClass: 'indeterminate' },
    });
  }
  // Typed cited identity is the authority, not an ecosystem-to-brand inference.
  const brand: SafeFinding = {
    ...first,
    ecosystem: 'nuget',
    packageName: 'Node.js',
    installedVersion: '1.0',
    fixedVersion: null,
    fixedVersionReported: false,
  };
  check('Проверьте Node.js. Применимость требует проверки.', {
    ...report,
    findings: [brand],
    findingCount: 1,
  });
  const uncitedBrand = { ...brand, findingId: `vuln-${'c'.repeat(64)}` };
  const error = summaryError(
    ['Образ Node.js требует проверки.'],
    { ...report, findings: [first, uncitedBrand] },
    [first.findingId],
  );
  assert.equal(diagnostic(error)?.phase, 'language');
});

test('indeterminate class does not prove a hallucination: compounds, ambiguity and classifier bounds are intentionally conflated', () => {
  const sources = {
    identities: new Set(['apk']),
    ecosystems: new Set(['apk']),
    reportTerms: new Set(['TLS', 'HTTP']),
  };
  for (const token of ['TLS/HTTP', 'apk', 'Unlisted.Name', 'a'.repeat(257)]) {
    assert.equal(residualTokenClass(token, 0, sources), 'indeterminate');
  }
  assert.equal(residualTokenClass('UnlistedName', 0, sources), 'unknown');
  const error = summaryError(['Обычный русский текст. Unlisted.Name требует проверки.']);
  assert.equal(languageDiagnostic(error)?.rejection.tokenClass, 'indeterminate');
  const headers = diagnosticHeaders(error);
  assert.deepEqual(headers, {
    'X-LLM-Failure-Phase': 'language',
    'X-LLM-Failure-Reason': 'not_russian',
    'X-LLM-Language-Reason': 'residual_latin',
    'X-LLM-Language-Index': '0',
    'X-LLM-Language-Token-Class': 'indeterminate',
  });
  assert.doesNotMatch(
    JSON.stringify(headers) + JSON.stringify(error.getResponse()),
    /Unlisted|TLS\/HTTP|packageName|installedVersion/,
  );
});

test('prompt languages apply to prose only; no blanket translated identifiers, schema-name prose exemption or English-heading exemption', () => {
  const p = prepared();
  for (const request of [p.summary, p.chat]) {
    const prompt = JSON.parse(request.body).messages[0].content as string;
    assert.match(prompt, /Write human-readable prose directly in Russian Cyrillic/);
    assert.match(prompt, /Do not transliterate identities or spell technical values or numbers out in words/);
    assert.match(prompt, /schema keys or status strings into text/);
  }
  const englishHeading = summaryError(['Summary: требуется отдельная проверка.']);
  assert.equal(languageDiagnostic(englishHeading)?.rejection.reason, 'residual_latin');
  const completelyEnglish = summaryError(['Summary requires review.']);
  assert.equal(languageDiagnostic(completelyEnglish)?.rejection.reason, 'insufficient_russian');
  const fabricated = summaryError(['Проверить CVE-2099-9999. Требуется проверка.']);
  assert.equal(diagnostic(fabricated)?.phase, 'grounding');
  assert.equal(languageDiagnostic(fabricated), undefined);
});
