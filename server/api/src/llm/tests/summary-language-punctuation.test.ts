import assert from 'node:assert/strict';
import test from 'node:test';
import { HttpException } from '@nestjs/common';
import { PUBLIC_IMAGE_PROFILE } from '../../oci/public-image-policy.js';
import { reportBinding, validateChatReply } from '../history-contract.js';
import { diagnostic, type FailureDiagnostic } from '../provider-diagnostic.js';
import type { ReportContext, SafeFinding } from '../report-context.js';
import { groundedRemediationText, publicReportHumanText } from '../remediation-identifiers.js';
import { validateReply } from '../response.js';
import { fixtureReport } from './fixtures.js';

// Synthetic cited scanner fields; not a reconstruction of the unavailable 7f1 native response.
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
  assessments: [{ cvss: { scoreState: 'available', reportedScore: 9.8 } }],
};
const other: SafeFinding = {
  ...finding,
  findingId: `vuln-${'b'.repeat(64)}`,
  packageName: 'OtherPackage',
  installedVersion: '2.0',
  assessments: [{ cvss: { scoreState: 'available', reportedScore: 7.5 } }],
};
const report: ReportContext = {
  ...fixtureReport,
  profile: PUBLIC_IMAGE_PROFILE,
  findings: [finding, other],
  findingCount: 2,
};
const validate = (text: string) =>
  validateReply(
    { ...reportBinding(report), hypotheses: [{ text, citations: [finding.findingId] }] },
    report,
    true,
  );

// Acceptance regressions stay red before the author fix. On failure, establish
// the precise existing phase first, rather than treating any exception as proof.
for (const [text, phase, reason] of [
  ['Сканер сообщил CVSS:(9.8).', 'language', 'not_russian'],
  ['Сканер сообщил CVSS—9.8.', 'language', 'not_russian'],
  ['Проверить libc6…', 'language', 'not_russian'],
  ['libc6—затем повторить сканирование.', 'language', 'not_russian'],
  ['Проверить версию 1.2.3-beta.1…', 'grounding', 'unknown_identifier'],
] as const) {
  test(`cited punctuation must preserve exact summary text: ${text}`, () => {
    const before = structuredClone(report);

    if (phase === 'language') {
      assert.equal(
        groundedRemediationText(text, [finding]),
        true,
        'grounding passes before the later language gate',
      );
    }

    let result: ReturnType<typeof validate>;
    try {
      result = validate(text);
    } catch (error) {
      assert.ok(error instanceof HttpException);
      assert.equal(error.getStatus(), 502);
      assert.deepEqual(error.getResponse(), { errorCode: 'LLM_INVALID_RESPONSE' });
      const expected: FailureDiagnostic = { phase, reason };
      assert.deepEqual(diagnostic(error), expected, 'unexpected phase is not the audited false positive');
      assert.fail(
        `Known false positive reproduced: ${phase}/${reason}; exact cited Russian text must be accepted`,
      );
    }
    assert.equal(result.hypotheses[0].text, text);
    assert.deepEqual(result.scannerFacts, [finding]);
    assert.deepEqual(report, before);
  });
}

// Offline-discovered acceptance regressions for existing report vocabulary and
// exact cited identities only. These do not authorize new acronyms or identifiers.
for (const [text, acceptedControl] of [
  ['Проверить TLS‑соединение.', 'Проверить TLS-соединение.'], // U+2011 nonbreaking hyphen.
  ['Проверить ‘SBOM’.', 'Проверить «SBOM».'],
  ['Проверить ‹libc6›.', 'Проверить «libc6».'],
  ['Проверить libc6...', 'Проверить libc6.'],
  ['Проверить SBOM...', 'Проверить SBOM.'],
  ['Проверить «libc6.»', 'Проверить «libc6».'],
  ['Проверить «SBOM.»', 'Проверить «SBOM».'],
  ['Проверить libc6... Затем повторить сканирование.', 'Проверить libc6. Затем повторить сканирование.'],
  ['Проверить SBOM... Затем повторить сканирование.', 'Проверить SBOM. Затем повторить сканирование.'],
  ['Проверить «libc6...»', 'Проверить «libc6».'],
  ['Проверить «SBOM...»', 'Проверить «SBOM».'],
] as const) {
  test(`existing authorized identity survives prose typography: ${text}`, () => {
    assert.equal(validate(acceptedControl).hypotheses[0].text, acceptedControl);
    assert.equal(publicReportHumanText(acceptedControl, [finding]), true);
    assert.equal(groundedRemediationText(text, [finding]), true, 'not an invented name or score');
    try {
      const result = validate(text);
      assert.equal(result.hypotheses[0].text, text);
      assert.deepEqual(result.hypotheses[0].citations, [finding.findingId]);
      assert.deepEqual(result.scannerFacts, [finding]);
    } catch (error) {
      assert.ok(error instanceof HttpException);
      assert.equal(error.getStatus(), 502);
      assert.deepEqual(error.getResponse(), { errorCode: 'LLM_INVALID_RESPONSE' });
      assert.deepEqual(diagnostic(error), { phase: 'language', reason: 'not_russian' });
      assert.equal(publicReportHumanText(text, [finding]), false);
      assert.fail('Existing cited identity/report term is rejected solely by the language boundary guard');
    }
    assert.equal(publicReportHumanText(text, [finding]), true);
    const chat = validateChatReply(
      { ...reportBinding(report), text, citations: [finding.findingId] },
      report,
      true,
    );
    assert.equal(chat.text, text);
    assert.deepEqual(
      chat.sources.map((source) => source.finding.findingId),
      [finding.findingId],
    );
    assert.deepEqual(
      chat.sources.map((source) => source.finding),
      [finding],
    );
  });
}

for (const text of ['Проверить libc6.', 'Проверить версию 1.2.3-beta.1.', 'Сканер сообщил CVSS(9.8).']) {
  test(`existing cited punctuation control stays accepted: ${text}`, () => {
    assert.equal(validate(text).hypotheses[0].text, text);
  });
}

for (const text of [
  'Проверить OtherPackage.', // Present in the report, but not cited by this hypothesis.
  'Проверить OtherPackage…',
  'Проверить ‹OtherPackage›.',
  'Проверить ‹libc6-extra›.',
  'Проверить ‘SBOM’. This finding is safe.',
  'Сканер сообщил CVSS:(7.5).', // A score belonging only to the uncited finding.
  'Сканер сообщил CVSS—9.9.', // No finding reports this score.
  'Проверить libc6. This finding is safe.',
  'Проверить libc6… This finding is safe.',
  'libc6—This finding is safe.',
  'Проверить libc6-extra.',
  'Проверить libc6.evil.',
  'Проверить libc6/path.',
  'Проверить libc6@host.',
  'Проверить libc6:443.',
  'Проверить libc6.example.',
  'Проверить libc6...evil.',
  'Проверить SBOM.example.',
  'Проверить SBOM...evil.',
  'Проверить SBOM/path.',
  'Проверить SBOM@host.',
  'Проверить OtherPackage...',
  'Проверить «OtherPackage.»',
  'Проверить «libc6-extra.»',
  'Проверить libc6extra.',
  'Проверить extralibc6.',
  'Проверить SBOMextra.',
  'Проверить extraSBOM.',
  'Проверить TLS‑English.',
  'Проверить TLS‑соединение. This finding is safe.',
  'Проверить «SBOM.» This finding is safe.',
  'Проверить libc6..',
  'Проверить libc6....',
  'Проверить SBOM..',
  'Проверить SBOM....',
  'Сканер сообщил CVSS (9.8)…', // Score boundary grammar is deliberately unchanged.
  'Сканер сообщил CVSS (9.8)...',
  'Сканер сообщил CVSS (-2).',
  'Сканер сообщил CVSS 9.8/path.',
]) {
  test(`punctuation must not exempt uncited/unsafe/English text: ${text}`, () => {
    const before = structuredClone(report);
    assert.throws(
      () => validate(text),
      (error) => {
        assert.ok(error instanceof HttpException);
        assert.equal(error.getStatus(), 502);
        assert.deepEqual(error.getResponse(), { errorCode: 'LLM_INVALID_RESPONSE' });
        assert.ok(diagnostic(error), 'publication rejection retains its finite phase/reason');

        return true;
      },
    );
    assert.throws(
      () =>
        validateChatReply({ ...reportBinding(report), text, citations: [finding.findingId] }, report, true),
      (error) => {
        assert.ok(error instanceof HttpException);
        assert.equal(error.getStatus(), 502);
        assert.deepEqual(error.getResponse(), { errorCode: 'LLM_INVALID_RESPONSE' });

        return true;
      },
    );
    assert.deepEqual(report, before);
  });
}
