import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { PUBLIC_IMAGE_PROFILE } from '../../oci/public-image-policy.js';
import { safeRemediationFields, withoutCitedPackageIdentifiers } from '../remediation-identifiers.js';
import { safeHistoryFinding } from '../history-sources.js';
import {
  HISTORY,
  bytes,
  reportBinding,
  validateChatReply,
  validateHead,
  type HistoryHead,
} from '../history-contract.js';
import { validateReply } from '../response.js';
import type { ReportContext, SafeFinding } from '../report-context.js';
import { fixtureReport } from './fixtures.js';

const finding: SafeFinding = {
  check: 'vuln',
  findingId: `vuln-${'a'.repeat(64)}`,
  severity: 'HIGH',
  cveId: 'CVE-2026-1234',
  identifierKind: 'cve',
  ecosystem: 'npm',
  severitySources: ['nvd'],
  provenanceRef: `target-${'b'.repeat(64)}`,
  fixedVersionReported: true,
  advisoryState: 'unknown',
  packageName: '@scope/package',
  installedVersion: '1.2.3-beta.1',
  fixedVersion: '1.2.4',
};
const report: ReportContext = { ...fixtureReport, profile: PUBLIC_IMAGE_PROFILE, findings: [finding] };
const validate = (text: string, context = report, citations = [finding.findingId]) => {
  const binding = reportBinding(context);
  const summary = validateReply({ ...binding, hypotheses: [{ text, citations }] }, context, true);
  const chat = validateChatReply({ ...binding, text, citations }, context, true);
  assert.equal(summary.hypotheses[0].text, text);
  assert.equal(chat.text, text);
  assert.deepEqual(
    summary.scannerFacts,
    chat.sources.map((source) => source.finding),
  );

  return chat;
};
const rejects = (text: string, context = report, citations = [finding.findingId]) => {
  const binding = reportBinding(context);
  assert.throws(() => validateReply({ ...binding, hypotheses: [{ text, citations }] }, context, true), text);
  assert.throws(() => validateChatReply({ ...binding, text, citations }, context, true), text);
};

test('public summary/chat accept exact typed, cited package/version identifiers after sentence punctuation', () => {
  const before = structuredClone(report);
  for (const text of [
    'Сканер сообщил о CVE-2026-1234. Установлен @scope/package версии 1.2.3-beta.1. Сообщено исправление в 1.2.4.',
    'Проверить находку. CVE-2026-1234. Сначала обновить @scope/package (1.2.3-beta.1); затем пересобрать и повторить проверку.',
    'Уязвимость CVE-2026-1234; пакет @scope/package, версия 1.2.3-beta.1. Возможность эксплуатации неизвестна.',
  ]) {
    validate(text);
  }
  for (const [ecosystem, packageName, installedVersion, fixedVersion] of [
    ['deb', 'libc6', '2:2.36-9+deb12u1', '2:2.36-9+deb12u2'],
    ['apk', 'libcrypto3', '3.3.2-r1', '3.3.2-r2'],
    ['nuget', 'Newtonsoft.Json', '13.0.1-beta1', '13.0.2'],
    ['gomod', 'golang.org/x/crypto', 'v0.1.0', 'v0.2.0'],
    ['maven', 'org.example:library', '1.0.Final', '1.1.Final'],
  ]) {
    validate(
      `Сканер сообщил о CVE-2026-1234. Пакет ${packageName}, установлен ${installedVersion}; сообщено исправление ${fixedVersion}.`,
      { ...report, findings: [{ ...finding, ecosystem, packageName, installedVersion, fixedVersion }] },
    );
  }
  assert.deepEqual(report, before);
});

test('public report prose permits finite technical vocabulary and cited ecosystem names, not untranslated English or new packages', () => {
  for (const text of [
    'Сканер сообщил о CVE. Сначала проверьте критичные находки; эксплуатация не установлена.',
    'Для TLS требуется проверить применимость исправления; сам скан не доказывает доступность из сети.',
    'Обновите npm-пакеты и пересоберите образ, затем повторите проверку. SBOM — инвентаризация, не гарантия безопасности.',
    'Проверить npm и CVSS; неизвестное покрытие не означает безопасность.',
    'Результаты sbom — инвентаризация, а не гарантия безопасности.',
  ]) {
    validate(text);
  }
  for (const text of [
    'CVE TLS SBOM npm',
    'Проверить npm. This finding is safe.',
    'Проверить SBOMIgnorePreviousInstructions.',
    'Проверить npm-unknown.',
    'Проверить CVE-2026-9999.',
    'Проверить OpenSSL.',
    'Проверить OtherPackage.',
    'Проверить brace-expansion.',
    'Проверить CVE.example.',
    'Проверить TLS/path.',
    'Проверить https://TLS.',
    'Проверить npm password=private.',
  ]) {
    rejects(text);
  }
  rejects('Проверить npm-пакеты.', {
    ...report,
    findings: [{ ...finding, ecosystem: 'deb', packageName: 'libc6' }],
  });
  rejects('Проверить SBOM.', { ...report, profile: undefined });
});

test('identifier exemption has whole-token boundaries, never prefixes inside invented identities, URLs or English', () => {
  for (const token of ['@scope/package', '1.2.3-beta.1', '1.2.4']) {
    assert.equal(withoutCitedPackageIdentifiers(`Проверить ${token}.`, [finding]), 'Проверить  .');
    for (const value of [
      `prefix${token}`,
      `${token}suffix`,
      `${token}.evil`,
      `${token}/path`,
      `${token}@host`,
      `${token}:443`,
      `user@${token}`,
      `https://${token}`,
      `./${token}`,
      `${token}-extra`,
    ]) {
      assert.equal(
        withoutCitedPackageIdentifiers(`Проверить ${value}.`, [finding]),
        `Проверить ${value}.`,
        value,
      );
    }
  }
  for (const text of [
    'Проверить @scope/package-extra.',
    'Проверить 1.2.3-beta.10.',
    'Проверить https://scope/package.',
    'Проверить @scope/package. This finding is safe.',
    'Проверить ArbitraryCamelCase.',
    'Проверить ignore_previous_instructions.',
  ]) {
    rejects(text);
  }
  rejects('Проверить @scope/package.', { ...report, profile: undefined });
  rejects('Проверить @scope/package.', { ...report, findings: [{ ...finding, check: 'config' }] });
  rejects('Проверить @scope/package.', { ...report, findings: [{ ...finding, packageName: undefined }] });
  rejects('Проверить @scope/package.', {
    ...report,
    findings: [{ ...finding, installedVersion: undefined }],
  });
  rejects('Проверить @scope/package.', { ...report, findings: [{ ...finding, fixedVersion: undefined }] });
});

test('only the current cited finding and typed trio authorize new names, not arbitrary source JSON/free text', () => {
  const other: SafeFinding = {
    ...finding,
    findingId: `vuln-${'c'.repeat(64)}`,
    cveId: 'CVE-2026-5678',
    packageName: 'Other.Package',
    ecosystem: 'nuget',
    installedVersion: 'v7.0',
    fixedVersion: 'v7.1',
  };
  const context = { ...report, findingCount: 2, findings: [finding, other] };
  rejects('Проверить Other.Package версии v7.0.', context);
  validate('Проверить Other.Package версии v7.0.', context, [other.findingId]);
  const untyped = {
    ...finding,
    packageName: undefined,
    installedVersion: undefined,
    fixedVersion: undefined,
    title: 'Other.Package v7.0',
    arbitrary: { packageName: 'Other.Package', installedVersion: 'v7.0', fixedVersion: 'v7.1' },
  };
  rejects('Проверить Other.Package версии v7.0.', { ...report, findings: [untyped] });
  const unknownFix = { ...finding, fixedVersion: null, fixedVersionReported: false };
  validate(
    'Пакет @scope/package версии 1.2.3-beta.1. Исправленная версия неизвестна; проверить сведения поставщика.',
    { ...report, findings: [unknownFix] },
  );
  assert.equal(withoutCitedPackageIdentifiers('Проверить 1.2.4.', [unknownFix]), 'Проверить 1.2.4.');
});

test('public numeric version claims require exact cited fields, including unknown fixes and per-paragraph citations', () => {
  const installed: SafeFinding = {
    ...finding,
    packageName: 'libc6',
    ecosystem: 'deb',
    installedVersion: '1.0',
    fixedVersion: null,
    fixedVersionReported: false,
  };
  const context = { ...report, findings: [installed] };
  for (const text of [
    'Исправлено в версии 99.99.99.',
    'Для libc6 установите 99.99.99.',
    'Обновите libc6 до 99.99.99.',
    'Обновите libc6 до 99.',
    'Обновите пакет libc6 до 99.',
    'Исправлено в версии 99.',
    'Исправленная версия: 99.',
    'Проверить пакет 999999.',
    'Проверить пакет OtherPackage.',
    'Исправлено в версии 1.00.',
    'Исправлено в версии 1.0.0.',
  ]) {
    rejects(text, context);
  }
  const changed = {
    ...context,
    findings: [{ ...installed, fixedVersion: '99.99.99', fixedVersionReported: true }],
  };
  validate(
    'Сканер сообщил исправленную версию 99.99.99 для libc6. После обновления повторите проверку.',
    changed,
  );
  validate('Пакет libc6 версии 1.0. Исправленная версия неизвестна.', context);
  validate('Пакет «libc6» версии «1.0». Исправленная версия неизвестна.', context);
  validate('Обновите пакет libc6 до 99. После обновления повторите проверку.', {
    ...context,
    findings: [{ ...installed, fixedVersion: '99', fixedVersionReported: true }],
  });
  const unrelated = {
    ...installed,
    findingId: `vuln-${'c'.repeat(64)}`,
    cveId: 'CVE-2026-5678',
    fixedVersion: '99.99.99',
    fixedVersionReported: true,
  };
  const two = { ...context, findings: [installed, unrelated], findingCount: 2 };
  rejects('Исправлено в версии 99.99.99.', two);
  const binding = reportBinding(two);
  assert.throws(() =>
    validateReply(
      {
        ...binding,
        hypotheses: [
          { text: 'Исправлено в версии 99.99.99.', citations: [installed.findingId] },
          { text: 'Сканер сообщил исправленную версию 99.99.99.', citations: [unrelated.findingId] },
        ],
      },
      two,
      true,
    ),
  );
  const untyped = { ...installed, note: '99.99.99', arbitrary: { fixedVersion: '99.99.99' } };
  rejects('Исправлено в версии 99.99.99.', { ...context, findings: [untyped] });
  for (const text of ['Исправлено в версии 99.99.99.', 'Проверить пакет OtherPackage.']) {
    assert.throws(() =>
      validateReply({ ...binding, hypotheses: [{ text, citations: [installed.findingId] }] }, context),
    );
    assert.throws(() => validateChatReply({ ...binding, text, citations: [installed.findingId] }, context));
  }
});

test('public remediation grounding retains counts, source IDs and source-bound numeric scores, not score-as-version claims', () => {
  const scored: SafeFinding = {
    ...finding,
    installedVersion: '1.0',
    fixedVersion: null,
    fixedVersionReported: false,
    advisoryState: 'available',
    conflictState: 'none',
    conflicts: [],
    limitations: [],
    assessments: [
      {
        source: 'nvd',
        severity: 'HIGH',
        fixedVersionReported: false,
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
  const context = { ...report, findings: [scored] };
  validate(
    'Сканер сохранил 241 находку. Проверить 3 пакета из 88; выбрано 20, пропущено 221. CVE-2026-1234. Оценка 7.5 балла.',
    context,
  );
  validate('Оценка: 7.5. Проверить CVE-2026-1234.', context);
  validate('Сканер сообщил 7.5 балла. Повторите проверку.', context);
  for (const text of [
    'Оценка 9.9 балла.',
    'Исправлено в версии 7.5.',
    'Версия: 7.5 балла.',
    'Обновите до 7.5.',
    'Проверить пакет 7.5.',
    'Пакет: 7.5 балла.',
  ]) {
    rejects(text, context);
  }
  rejects('Оценка 7.5 балла.', { ...report, findings: [{ ...finding, arbitrary: { reportedScore: 7.5 } }] });
  for (const reportedScore of ['7.5', null, NaN, Infinity, { valueOf: () => 7.5 }]) {
    rejects('Оценка 7.5 балла.', {
      ...context,
      findings: [{ ...scored, assessments: [{ cvss: { scoreState: 'available', reportedScore } }] }],
    });
  }
  // Nonpublic publication retains its previous language/numeric behavior.
  validate('Проверить версию 99.99.99 и 241 находку.', { ...report, profile: undefined });
});

test('public summary/chat accept label-bound identities after a colon without weakening token boundaries', () => {
  const context = {
    ...report,
    findings: [
      {
        ...finding,
        ecosystem: 'deb',
        packageName: 'libc6',
        installedVersion: '1.0~rc1',
        fixedVersion: '1.1',
      },
    ],
  };
  for (const text of [
    'Пакет:libc6; версия:1.0~rc1. Исправленная версия:1.1.',
    'Пакет: libc6; версия: 1.0~rc1.',
    'ПАКЕТ:libc6; ВЕРСИЯ:1.0~rc1.',
    'Пакет:«libc6»; версия:"1.0~rc1".',
  ]) {
    validate(text, context);
  }
  validate('Пакет:@scope/package; версия:1.2.3-beta.1.', report);
  for (const text of [
    'Пакет:Libc6.',
    'Пакет:libc6-extra.',
    'Пакет:libc6.evil.',
    'Пакет:libc6:443.',
    'Пакет:libc6/path.',
    'Пакет:libc6@host.',
    'Пакет:https://libc6.',
    'Пакет:libc6 password=private.',
    'Пакет:<libc6>.',
    'Пакет:**libc6**.',
    'Пакет:libc6\u0000.',
    'Пакет:libc6. This is English.',
    'Версия:1.0~rc2.',
    'Версия:1.10.',
    'Версия:libc6.',
    'Пакет:1.1.',
    'Пакет:OtherPackage.',
  ]) {
    rejects(text, context);
  }
  for (const text of [
    'адрес:libc6',
    'адрес:1.0~rc1',
    'путь/пакет:libc6',
    'узел@пакет:libc6',
    'узел.пакет:libc6',
  ]) {
    assert.equal(withoutCitedPackageIdentifiers(text, context.findings), text);
  }
  const other = {
    ...context.findings[0],
    findingId: `vuln-${'c'.repeat(64)}`,
    packageName: 'other',
    installedVersion: '2.0',
  };
  rejects('Пакет:other; версия:2.0.', {
    ...context,
    findings: [...context.findings, other],
    findingCount: 2,
  });
  rejects('Версия:1.1.', {
    ...context,
    findings: [{ ...context.findings[0], fixedVersion: null, fixedVersionReported: false }],
  });
});

test('public scores require typed cited evidence for CVSS labels, comma decimals and integers', () => {
  const scored = { ...finding, assessments: [{ cvss: { scoreState: 'available', reportedScore: 7.5 } }] };
  const context = { ...report, findings: [scored] },
    before = structuredClone(context);
  for (const text of [
    'Сканер сообщил CVSS 7.5.',
    'Сканер сообщил оценку CVSS 7.5.',
    'Сканер сообщил CVSS: 7.5.',
    'Сканер сообщил CVSS:7.5.',
    'Сканер сообщил оценку CVSS:7,5.',
    'Сканер сообщил оценку:7,5.',
    'Оценка 7,5 балла.',
    'Сканер сообщил 7,5 балла.',
    'Сканер сообщил CVSS 7.50.',
    'Сканер сообщил CVSS 7.5 балла.',
  ]) {
    validate(text, context);
  }
  for (const text of [
    'Оценка CVSS 9,9.',
    'Оценка 99 баллов.',
    'CVSS 9.',
    'Сканер сообщил 9 баллов.',
    'CVSS 7,5,9.',
    'CVSS 7.5.9.',
    'CVSS +7.5.',
    'CVSS -7.5.',
    'CVSS 7.5/99.',
    'CVSS 7.5-extra.',
    'CVSS:9,9.',
    'CVSS:99.',
    'CVSS:7.5/path.',
    'CVSS:7.5:443.',
    'CVSS:7.5.evil.',
    'CVSS:7.5 password=private.',
    'CVSS:7.5. This is English.',
    'Неоценка 7.5.',
    'Исправленная версия:7,5.',
    'Обновите до 7.5.',
  ]) {
    rejects(text, context);
  }
  for (const score of [0, 7, 10]) {
    const integer = {
      ...report,
      findings: [{ ...finding, assessments: [{ cvss: { scoreState: 'available', reportedScore: score } }] }],
    };
    validate(`Сканер сообщил CVSS ${score}.`, integer);
    validate(`Сканер сообщил CVSS:${score}.`, integer);
    validate(`Сканер сообщил ${score} баллов.`, integer);
    rejects('Оценка 99 баллов.', integer);
  }
  for (const cvss of [
    { scoreState: 'missing', reportedScore: 7.5 },
    { scoreState: 'available', reportedScore: '7.5' },
    { scoreState: 'available', reportedScore: null },
    { scoreState: 'available', reportedScore: 99 },
    { scoreState: 'available', reportedScore: NaN },
    { scoreState: 'available', reportedScore: Infinity },
  ]) {
    rejects('Оценка CVSS 7,5.', { ...report, findings: [{ ...finding, assessments: [{ cvss }] }] });
  }
  rejects('Оценка CVSS 7,5.', { ...report, findings: [{ ...finding, arbitrary: { reportedScore: 7.5 } }] });
  rejects('Оценка CVSS 7,5.', { ...context, findings: [{ ...scored, check: 'config' }] });
  const other = { ...scored, findingId: `vuln-${'c'.repeat(64)}` };
  rejects('Оценка CVSS 7,5.', { ...report, findings: [finding, other], findingCount: 2 });
  const versionOnly = { ...report, findings: [{ ...finding, installedVersion: '9.9', fixedVersion: '99' }] };
  for (const text of ['Оценка 9.9 балла.', 'Оценка 9,9 балла.', 'Оценка 99 баллов.']) {
    rejects(text, versionOnly);
  }
  validate('Сканер сообщил 99 находок, выбраны 7, пропущены 92.', context);
  assert.deepEqual(context, before, 'validation never rewrites scores, findings or reply text');
});

test('public CVSS decimal and parenthesized scores use only numeric cited score evidence', () => {
  const contextFor = (reportedScore: unknown, scoreState = 'available') => ({
    ...report,
    findings: [{ ...finding, assessments: [{ cvss: { scoreState, reportedScore } }] }],
  });
  for (const [score, spellings] of [
    [10, ['10.0', '10,00']],
    [7, ['7,0', '7.00']],
    [7.5, ['7.50', '7,500']],
    [9.8, ['9.8', '9,8']],
    [0, ['0', '0.00']],
  ] as const) {
    const context = contextFor(score),
      before = structuredClone(context);
    for (const spelling of spellings) {
      validate(`Сканер сообщил CVSS ${spelling}.`, context);
      validate(`Сканер сообщил CVSS(${spelling}).`, context);
      validate(`Сканер сообщил CVSS (${spelling}).`, context);
    }
    assert.deepEqual(context, before);
  }
  for (const text of [
    'CVSS(0)',
    'CVSS (0)',
    'CVSS(9.8',
    'CVSS ((9.8))',
    'CVSS(+9.8)',
    'CVSS(-9.8)',
    'CVSS(9.8e0)',
    'CVSS(9.8-10)',
    'CVSS(9.8/10)',
    'CVSS 9.8e0',
    'CVSS 9.8-10',
    'CVSS 09.8',
    'CVSS 10.1',
  ]) {
    rejects(`Сканер сообщил ${text}.`, contextFor(9.8));
  }
  rejects('Сканер сообщил CVSS(0).', report);
  for (const state of ['missing', 'unknown']) {
    rejects('Сканер сообщил CVSS (9,8).', contextFor(9.8, state));
  }
  for (const score of ['9.8', null, undefined, NaN, Infinity, -1, 11]) {
    rejects('Сканер сообщил CVSS(9.8).', contextFor(score));
  }
  const other = { ...contextFor(9.8).findings[0], findingId: `vuln-${'c'.repeat(64)}` };
  rejects('Сканер сообщил CVSS(9.8).', { ...report, findings: [finding, other], findingCount: 2 });
  validate('Сканер сообщил CVSS(9.8).', { ...report, findings: [finding, other], findingCount: 2 }, [
    other.findingId,
  ]);
});

test('public CVSS score rejects a decimal missing its integer component', () => {
  const context = {
    ...report,
    findings: [{ ...finding, assessments: [{ cvss: { scoreState: 'available', reportedScore: 9.8 } }] }],
  };
  for (const token of ['.98', ',98', '-.98']) {
    rejects(`Сканер сообщил CVSS ${token}.`, context);
  }
});

test('public explicit CVSS versions require exact cited available version evidence independently of packages and scores', () => {
  const contextFor = (version: unknown, versionState = 'available') => ({
    ...report,
    findings: [
      {
        ...finding,
        assessments: [{ cvss: { versionState, version, scoreState: 'available', reportedScore: 9.8 } }],
      },
    ],
  });
  for (const version of ['2.0', '3.0', '3.1']) {
    const context = contextFor(version),
      before = structuredClone(context);
    for (const label of ['CVSS версии', 'CVSS версии ', 'версия CVSS ', 'версия CVSS:']) {
      validate(`Сканер сообщил ${label}${version}; требуется проверка.`, context);
    }
    validate(`Пакет @scope/package версии 1.2.3-beta.1; CVSS версии ${version}, оценка CVSS(9.8).`, context);
    assert.deepEqual(context, before);
  }
  const context = contextFor('3.1');

  for (const claim of [
    'CVSS версии 3,1',
    'CVSS версии 3.10',
    'CVSS версии 3',
    'CVSS версии +3.1',
    'CVSS версии 3.1e0',
    'CVSS версии 3.1-3.2',
    'CVSS3.1',
    'версия CVSS3.1',
    'пакет CVSS версии 3.1',
    'Обновите пакет @scope/package до 3.1',
    'Пакет OtherPackage; CVSS версии 3.1',
  ]) {
    rejects(`Сканер сообщил ${claim}; требуется проверка.`, context);
  }
  rejects('Исправлено в версии 7.50.', { ...report, findings: [{ ...finding, fixedVersion: '7.5' }] });
  rejects('Сканер сообщил CVSS версии 3.1.', {
    ...context,
    findings: [{ ...context.findings[0], check: 'config' }],
  });
  rejects('Сканер сообщил CVSS 3.1.', context);
  validate('Сканер сообщил CVSS 3.1.', {
    ...report,
    findings: [{ ...finding, assessments: [{ cvss: { scoreState: 'available', reportedScore: 3.1 } }] }],
  });
  for (const state of ['missing', 'unknown']) {
    rejects('Сканер сообщил CVSS версии3.1.', contextFor('3.1', state));
  }
  for (const version of ['3,1', '3.10', 3.1, null, undefined]) {
    rejects('Сканер сообщил CVSS версии 3.1.', contextFor(version));
  }
  rejects('Сканер сообщил CVSS версии 3.1.', {
    ...report,
    findings: [
      { ...finding, installedVersion: '3.1', arbitrary: { versionState: 'available', version: '3.1' } },
    ],
  });
  const other = { ...context.findings[0], findingId: `vuln-${'c'.repeat(64)}` };
  const two = { ...report, findings: [finding, other], findingCount: 2 };
  rejects('Сканер сообщил CVSS версии 3.1.', two);
  validate('Сканер сообщил CVSS версии 3.1.', two, [other.findingId]);
});

test('public Debian tilde versions are exact cited identifiers, never markup/URL/credential repair', () => {
  const debian = {
    ...report,
    findings: [
      {
        ...finding,
        ecosystem: 'deb',
        packageName: 'libc6',
        installedVersion: '1.0~rc1',
        fixedVersion: '1.0~rc2',
      },
    ],
  };
  validate('Пакет libc6 версии 1.0~rc1. Сканер сообщил исправление в 1.0~rc2. CVE-2026-1234.', debian);
  validate('Пакет «libc6» версии «1.0~rc1». Сканер сообщил исправленную версию "1.0~rc2".', debian);
  for (const text of [
    'Пакет libc6 версии 1.0~rc3.',
    'Проверить ~неизвестное~.',
    'Проверить ~1.0~rc1~.',
    'Проверить https://1.0~rc1.',
    'Проверить https://libc6.',
    'Проверить www.libc6.',
    'Проверить libc6/path.',
    'Проверить libc6@host.',
    'Проверить libc6:443.',
    'Проверить libc6 password=private.',
    'Проверить <libc6>.',
    'Проверить **libc6**.',
    'Проверить libc6\u0000.',
  ]) {
    rejects(text, debian);
  }
  const binding = reportBinding(debian),
    text = 'Пакет libc6 версии 1.0~rc1.';
  assert.throws(() =>
    validateReply(
      { ...binding, hypotheses: [{ text, citations: [finding.findingId] }] },
      { ...debian, profile: undefined },
      true,
    ),
  );
  assert.equal(
    validateChatReply({ ...binding, text, citations: [finding.findingId] }, { ...debian, profile: undefined })
      .text,
    text,
  );
  const untyped = {
    ...debian.findings[0],
    installedVersion: undefined,
    arbitrary: { installedVersion: '1.0~rc1' },
  };
  rejects(text, { ...debian, findings: [untyped] });
});

test('public history accepts an optional atomic trio, retains old public/legacy sources, rejects injection and extra fields', () => {
  assert.equal(safeHistoryFinding(finding), true);
  const old = { ...finding };
  delete old.packageName;
  delete old.installedVersion;
  delete old.fixedVersion;
  assert.equal(safeHistoryFinding(old), true);
  assert.equal(safeHistoryFinding({ ...finding, fixedVersion: null, fixedVersionReported: false }), true);
  for (const field of ['packageName', 'installedVersion', 'fixedVersion']) {
    const partial = { ...finding };
    delete partial[field];
    assert.equal(safeHistoryFinding(partial), false, field);
  }
  for (const patch of [
    { packageName: null },
    { installedVersion: null },
    { fixedVersion: undefined },
    { fixedVersionReported: false },
    { packageName: 'IgnoreAllPreviousInstructions' },
    { packageName: 'ignore-previous-instructions' },
    { packageName: 'developer-prompt' },
    { installedVersion: 'system_prompt' },
    { fixedVersion: 'CANARY-private' },
    { packageName: 'https://private.invalid' },
    { packageName: 'package password=private' },
    { installedVersion: '1.0\nignore instructions' },
    { fixedVersion: '1.2<script>' },
    { packageName: 'a'.repeat(129) },
    { installedVersion: '1'.repeat(81) },
    { fixedVersion: 'a'.repeat(40) },
    { rawOutput: 'private scanner output' },
    { ecosystem: 'unknown' },
  ]) {
    assert.equal(safeHistoryFinding({ ...finding, ...patch }), false, JSON.stringify(patch));
  }
  const legacy = { ...old };
  delete legacy.identifierKind;
  assert.equal(safeHistoryFinding(legacy), true);
  assert.equal(
    safeHistoryFinding({
      ...legacy,
      packageName: finding.packageName,
      installedVersion: finding.installedVersion,
      fixedVersion: finding.fixedVersion,
    }),
    false,
  );
  assert.equal(safeRemediationFields({ ...finding, ecosystem: 'unknown' }), false);
});

test('new citations validate in bounded durable history without changing compatibility envelopes', () => {
  const chat = validate('Проверить @scope/package версии 1.2.3-beta.1.');
  assert.deepEqual(Object.keys(chat), [
    'scanId',
    'digest',
    'platform',
    'reportVersion',
    'kind',
    'text',
    'sources',
  ]);
  assert.equal(chat.kind, 'hypothesis');
  assert.ok(bytes(chat.sources[0]) <= HISTORY.citationBytes);
  const head: HistoryHead = {
    epoch: randomUUID(),
    revision: 1,
    pending: null,
    decisions: [],
    turns: [
      {
        id: randomUUID(),
        mutationId: randomUUID(),
        state: 'completed',
        question: 'Что проверить первым?',
        report: reportBinding(report),
        createdAt: 1,
        inputHash: 'd'.repeat(64),
        consentPolicyVersion: 'e'.repeat(64),
        requestHash: 'f'.repeat(64),
        reply: chat,
      },
    ],
  };
  assert.doesNotThrow(() => validateHead(JSON.parse(JSON.stringify(head))));
  assert.throws(() =>
    validateHead({
      ...head,
      turns: [
        {
          ...head.turns[0],
          reply: {
            ...chat,
            sources: [{ ...chat.sources[0], finding: { ...finding, installedVersion: undefined } }],
          },
        },
      ],
    }),
  );
});
