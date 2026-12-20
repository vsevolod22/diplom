import assert from 'node:assert/strict';
import test from 'node:test';
import type { GitHubScan, GitHubSourceReport } from '../../github/github-report.js';
import { PUBLIC_IMAGE_PROFILE } from '../../oci/public-image-policy.js';
import { githubFullSummaryReport } from '../github-summary-context.js';
import { reportBinding, validateHead, type HistoryHead, type Turn } from '../history-contract.js';
import { selectPreparedHistory, type HistoryContext } from '../history-context.js';
import { MODULEAPI_LUNA_MODEL } from '../moduleapi-policy.js';
import { prepareModuleApiChat, validateModuleApiPreparedReply } from '../moduleapi-prepared-request.js';
import type { ReportContext, SafeFinding } from '../report-context.js';
import { moduleApiBackendConfiguration } from './moduleapi-backend.fixture.js';
import { openAiReport } from './openai-core.fixture.js';

const policy = moduleApiBackendConfiguration('luna-chat-relevance', 2, MODULEAPI_LUNA_MODEL).policy;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const empty = (): HistoryHead => ({ epoch: id(1), revision: 0, turns: [], decisions: [], pending: null });
const prepare = (context: HistoryContext) => prepareModuleApiChat(context, policy);
const digest = (n: number) => `sha256:${n.toString(16).padStart(64, '0')}`;
const wireOf = (prepared: ReturnType<typeof prepare>) =>
  JSON.parse(JSON.parse(prepared.body).messages[1].content);
function select(report: ReportContext, question: string, findings: number, head = empty(), ceiling = 65_536) {
  return selectPreparedHistory(report, head, question, findings, ceiling, prepare, 3);
}

const manifest = 'private/path/package-lock.json';
const checkedAt = '2026-01-02T03:04:05Z';
const commitUrl = `https://github.com/example/project/commit/${'a'.repeat(40)}`;
const advisory = (
  index: number,
  overrides: Partial<GitHubSourceReport['vulnerabilities']['findings'][number]> = {},
) => ({
  manifest,
  id: `CVE-2099-${10000 + index}`,
  severity: 'HIGH' as const,
  packageName: 'lib-core-extra',
  installedVersion: '1.2.30',
  fixedVersion: null,
  ...overrides,
});
const githubScan: GitHubScan = {
  scanId: id(2),
  commitUrl,
  state: 'partial',
  createdAt: checkedAt,
  report: {
    version: 1,
    commitUrl,
    archiveSha256: 'c'.repeat(64),
    checkedAt,
    trackedFiles: 2,
    inspectedFiles: 1,
    omittedFiles: 1,
    dependencies: { outcome: 'checked', lockfiles: [manifest], packages: [] },
    vulnerabilities: {
      outcome: 'partial',
      dbUpdatedAt: checkedAt,
      findings: [
        ...Array.from({ length: 20 }, (_, index) =>
          advisory(index, {
            summary: 'A different issue in scoped-core 1.2.3; see CVE-2099-99999.',
          }),
        ),
        advisory(21, {
          id: 'CVE-2099-99999',
          packageName: '@scope/lib-core',
          installedVersion: '1.2.3',
          fixedVersions: ['1.2.4', '2.0.0'],
          severity: 'LOW',
        }),
        advisory(22, { id: 'GHSA-abcd-ef12-gh34', packageName: 'another-core', severity: 'LOW' }),
        advisory(23, { severity: 'CRITICAL' }),
      ],
    },
    secrets: {
      outcome: 'checked',
      inspectedFiles: 1,
      findings: [{ ruleId: 'private-key', path: 'src/.env', line: 3 }],
    },
    configuration: {
      outcome: 'partial',
      inspectedFiles: 1,
      findings: [{ ruleId: 'docker-no-user', path: 'Dockerfile', line: 4 }],
    },
  },
};

test('Luna GitHub wire selects exact advisory, scoped package and fixed-version alternatives despite noisy higher-severity rows', () => {
  const report = githubFullSummaryReport(githubScan);
  for (const question of [
    'Сравни cve-2099-99999,ghsa-abcd-ef12-gh34.',
    'Сравни @scope/lib-core@1.2.3 и GHSA-abcd-ef12-gh34; подходит ли версия 1.2.4?',
    'К каким находкам относятся версии 1.2.4 и GHSA-abcd-ef12-gh34?',
  ]) {
    const result = select(report, question, 5);
    const wire = wireOf(result.prepared);
    assert.deepEqual(
      wire.report.findings.map((row: SafeFinding) => row.findingId),
      ['advisory-21', 'advisory-22', 'advisory-23', 'config-1', 'secret-1'],
    );
    assert.deepEqual(wire.report.findings[0].fixedVersions, ['1.2.4', '2.0.0']);
    assert.deepEqual(wire.report.coverage, report.coverage);
    assert.equal(wire.report.findingCount, 25);
    assert.equal(wire.report.contextSelection.omittedFindings, 20);
    assert.deepEqual(wire.omission.selectedFindingIds, wire.report.contextSelection.selectedFindingIds);
    assert.doesNotMatch(JSON.stringify(wire), /private\/path|src\/\.env|commitUrl|archiveSha256/);
    const reply = {
      ...reportBinding(report),
      text: 'Для CVE-2099-99999 сканер сообщил два исправления.',
      citations: ['advisory-21'],
    };
    const validated = validateModuleApiPreparedReply(result.prepared, policy, reply);
    assert.equal(validated.operation, 'chat');
    assert.throws(() =>
      validateModuleApiPreparedReply(result.prepared, policy, { ...reply, citations: ['advisory-1'] }),
    );
  }
});

test('a different advisory mentioned in free text cannot back a claim about a cited package', () => {
  const report = githubFullSummaryReport(githubScan);
  const { prepared } = select(report, 'Что известно о CVE-2099-10000?', 4);
  const reply = { ...reportBinding(report), citations: ['advisory-1'] };
  for (const text of ['Обнаружена CVE-2099-99999.', 'Установлена версия 1.2.3.']) {
    assert.throws(() => validateModuleApiPreparedReply(prepared, policy, { ...reply, text }));
  }
  assert.doesNotThrow(() =>
    validateModuleApiPreparedReply(prepared, policy, {
      ...reply,
      text: 'Обнаружена CVE-2099-10000 в пакете lib-core-extra версии 1.2.30.',
    }),
  );
});

test('npm coordinates must match a single cited finding, including scoped names and fix alternatives', () => {
  const report = githubFullSummaryReport(githubScan);
  const { prepared } = select(report, 'Сравни @scope/lib-core и lib-core-extra', 5);
  const value = { ...reportBinding(report), citations: ['advisory-1', 'advisory-21'] };
  assert.doesNotThrow(() =>
    validateModuleApiPreparedReply(prepared, policy, {
      ...value,
      text: 'Установлены @scope/lib-core@1.2.3 и lib-core-extra@1.2.30. Проверьте совместимость с @scope/lib-core@2.0.0.',
    }),
  );
  for (const coordinate of ['@scope/lib-core@1.2.30', 'lib-core-extra@2.0.0', 'lib-core-extra@1.2.30.1']) {
    assert.throws(() =>
      validateModuleApiPreparedReply(prepared, policy, { ...value, text: `Установлен ${coordinate}.` }),
    );
  }
});

test('with two optional slots, distinct named advisories are covered before repeated rows for one CVE', () => {
  const source = githubScan.report!;
  const report = githubFullSummaryReport({
    ...githubScan,
    report: {
      ...source,
      vulnerabilities: {
        ...source.vulnerabilities,
        findings: source.vulnerabilities.findings.map((row, index) =>
          index < 20 ? { ...row, id: 'CVE-2099-10000', packageName: `fixture-${index}` } : row,
        ),
      },
    },
  });
  const wire = wireOf(select(report, 'Сравни CVE-2099-10000 и GHSA-abcd-ef12-gh34.', 5).prepared);
  assert.deepEqual(
    wire.report.findings
      .filter((f: SafeFinding) => f.severity === 'HIGH')
      .map((f: SafeFinding) => f.advisoryId),
    ['CVE-2099-10000'],
  );
  assert.ok(wire.report.findings.some((f: SafeFinding) => f.advisoryId === 'GHSA-abcd-ef12-gh34'));
});

test('an optional Luna citation that cannot fit the input cap does not evict a smaller named citation', () => {
  const scanReport = githubScan.report!;
  const report = githubFullSummaryReport({
    ...githubScan,
    report: {
      ...scanReport,
      vulnerabilities: {
        ...scanReport.vulnerabilities,
        findings: [
          advisory(1, { id: 'CVE-2099-11111', summary: 'Требуется проверка. '.repeat(19) }),
          advisory(2, { id: 'CVE-2099-22222', severity: 'LOW' }),
        ],
      },
    },
  });
  const question = 'Сравни CVE-2099-11111 с CVE-2099-22222.';
  const wide = select(report, question, 4);
  const context = wide.context;
  const findings = context.report.findings.filter((f) => f.findingId !== 'advisory-1');
  const selectedFindingIds = findings.map((f) => f.findingId);
  const ceiling = prepare({
    ...context,
    report: {
      ...context.report,
      findings,
      contextSelection: {
        ...context.report.contextSelection!,
        selectedFindings: findings.length,
        omittedFindings: 1,
        selectedFindingIds,
      },
    },
    omission: { ...context.omission, findings: 1, selectedFindingIds },
  }).reserve.input;
  const squeezed = select(report, question, 4, empty(), ceiling);
  assert.ok(squeezed.prepared.reserve.input <= ceiling);
  assert.deepEqual(wireOf(squeezed.prepared).report.findings, findings);
});

function imageFinding(n: number, overrides: Partial<SafeFinding> = {}): SafeFinding {
  return {
    check: 'vuln',
    findingId: `vuln-${digest(n).slice(7)}`,
    severity: 'HIGH',
    cveId: `CVE-2099-${10000 + n}`,
    identifierKind: 'cve',
    ecosystem: 'deb',
    severitySources: ['debian'],
    provenanceRef: `target-${'b'.repeat(64)}`,
    fixedVersionReported: false,
    packageName: 'lib-core-extra',
    installedVersion: '1:1.2.30-1',
    fixedVersion: null,
    advisoryState: 'unknown',
    ...overrides,
  };
}

const old = imageFinding(21, {
  severity: 'LOW',
  packageName: 'lib-core',
  installedVersion: '1:1.2.3-1',
  fixedVersion: '1:1.2.4-1',
  fixedVersionReported: true,
});
const root: SafeFinding = {
  check: 'config',
  findingId: digest(30),
  severity: 'MEDIUM',
  ruleId: 'IMGCFG_USER_ROOT',
  classification: 'NUMERIC_ROOT',
  manifestDigest: openAiReport.digest,
  configDigest: digest(31),
  location: '/config/User',
};
const image: ReportContext = {
  ...openAiReport,
  profile: PUBLIC_IMAGE_PROFILE,
  requestedChecks: ['config', 'secret', 'sbom', 'vuln'],
  findings: [
    ...openAiReport.findings,
    ...Array.from({ length: 20 }, (_, index) => imageFinding(index)),
    old,
    root,
  ],
  findingCount: 23,
  findingCounts: {
    byCheck: { config: 1, secret: 1, sbom: 0, vuln: 21 },
    bySeverity: { UNKNOWN: 1, LOW: 1, MEDIUM: 1, HIGH: 20, CRITICAL: 0 },
  },
  identifierCounts: { cve: 21, debianTemp: 0 },
  coverage: {
    ...openAiReport.coverage,
    config: {
      outcome: 'checked',
      findingCount: 1,
      dockerfile: { outcome: 'unsupported', reason: 'SOURCE_NOT_PROVIDED' },
    },
    sbom: { outcome: 'checked', componentCount: 50 },
    vuln: {
      outcome: 'checked',
      findingCount: 21,
      node: { outcome: 'unsupported', reason: 'NODE_INVENTORY_ABSENT' },
      os: { outcome: 'checked' },
    },
  },
  omittedEvidence:
    'All free text, URLs, credentials, env and raw output excluded; package identities and versions are sanitized scanner facts',
};

test('a named CVE outranks a different package/version pair in the last optional slot', () => {
  const question = 'Затрагивает ли CVE-2099-10021 пакет lib-core-extra версии 1:1.2.30-1?';
  const wire = wireOf(select(image, question, 2).prepared);
  assert.deepEqual(
    wire.report.findings,
    [...openAiReport.findings, old].sort((a, b) => a.findingId.localeCompare(b.findingId)),
  );
  assert.equal(wire.omission.findings, 21);
});

test('Luna Docker wire selects exact package/version, config and its coverage with only one optional slot', () => {
  for (const [question, evidence] of [
    ['Какая исправленная версия у пакета lib-core с версией 1:1.2.3-1?', old],
    ['Что известно о конфигурации Dockerfile и пользователе root?', root],
    ['Что означает IMGCFG_USER_ROOT и /config/User?', root],
  ] as const) {
    const { prepared } = select(image, question, 2);
    const wire = wireOf(prepared);
    assert.deepEqual(
      wire.report.findings.find((row: SafeFinding) => row.findingId === evidence.findingId),
      evidence,
    );
    assert.deepEqual(wire.report.coverage, image.coverage);
    assert.deepEqual(wire.report.findingCounts, image.findingCounts);
    assert.equal(wire.omission.findings, 21);
  }
});

function turn(
  n: number,
  report: ReportContext,
  finding?: SafeFinding,
  text = 'Сканер сообщил о находке.',
): Turn {
  const binding = reportBinding(report);

  return {
    id: id(n),
    mutationId: id(n + 50),
    question: 'Что проверить?',
    report: binding,
    createdAt: n,
    inputHash: 'a'.repeat(64),
    consentPolicyVersion: 'b'.repeat(64),
    requestHash: 'c'.repeat(64),
    ...(finding
      ? {
          state: 'completed',
          reply: { ...binding, kind: 'hypothesis', text, sources: [{ ...binding, finding }] },
        }
      : { state: 'failed' }),
  };
}

test('elliptical follow-up uses the most recent completed answer and its current citation across failed turns', () => {
  const head = empty();
  head.turns = [turn(3, image, old), ...Array.from({ length: 7 }, (_, index) => turn(index + 4, image))];
  head.revision = 8;
  validateHead(head);
  const question = 'Какая исправленная версия?';
  const result = select(image, question, 2, head);
  const wire = wireOf(result.prepared);
  assert.ok(wire.report.findings.some((f: SafeFinding) => f.findingId === old.findingId));
  assert.equal(wire.history.userTurns.length, 8);
  assert.deepEqual(wire.history.optionalExplanations, [
    { id: id(3), kind: 'hypothesis', text: head.turns[0].reply!.text },
  ]);
  assert.equal(wire.omission.explanations, 0);
});

test('a short follow-up keeps the named package, while a topic change overrides its citation', () => {
  const head = { ...empty(), turns: [turn(3, image, old)], revision: 1 };
  for (const question of [
    'Как это проверить?',
    'Что с ним делать дальше?',
    'Почему именно он?',
    'Чем она опасна?',
    'Как ее исправить?',
    'Что с ним делать?',
    'Как исправить?',
  ]) {
    assert.ok(select(image, question, 2, head).context.report.findings.includes(old), question);
  }
  assert.ok(
    select(image, 'А что с правами суперпользователя?', 2, head).context.report.findings.includes(root),
  );
  const source = githubFullSummaryReport(githubScan);
  const prior = { ...empty(), turns: [turn(3, source, source.findings[0])], revision: 1 };
  assert.ok(
    select(source, 'А что с ключами?', 4, prior).context.report.findings.some((f) => f.check === 'secret'),
  );
});

test('tight Luna wire keeps the specifically referenced older answer and all history bindings', () => {
  const report = githubFullSummaryReport(githubScan);
  const changedReport = { ...report, reportVersion: 'f'.repeat(64) };
  const historicalFinding = { ...report.findings[20], installedVersion: '9.0.0' };
  const recent = report.findings[0];
  const head = empty();
  head.turns = [
    turn(3, changedReport, historicalFinding, 'Указана прежняя версия пакета.'),
    ...Array.from({ length: 7 }, (_, index) =>
      turn(index + 4, report, recent, 'Предыдущий длинный ответ. '.repeat(240)),
    ),
  ];
  head.revision = 9;
  const binding = reportBinding(changedReport);
  head.decisions = [
    {
      id: id(30),
      mutationId: id(81),
      kind: 'user-decision',
      text: 'Проверить старый снимок.',
      report: binding,
      sources: [{ ...binding, finding: historicalFinding }],
    },
  ];
  validateHead(head);
  const question = 'Что ты сказал про CVE-2099-99999 в предыдущем ответе?';
  const wide = select(report, question, 4, head);
  const context = wide.context;
  assert.ok(context.report.findings.includes(report.findings[20]));
  const focused = context.history.optionalExplanations.filter(
    (entry) => (entry as { id: string }).id === id(3),
  );
  const ceiling = prepare({
    ...context,
    history: { ...context.history, optionalExplanations: focused },
    omission: { ...context.omission, explanations: 7 },
  }).reserve.input;
  const result = select(report, question, 4, head, ceiling);
  const wire = wireOf(result.prepared);
  assert.ok(result.prepared.reserve.input <= ceiling);
  assert.deepEqual(wire.history.optionalExplanations, [
    { id: id(3), kind: 'hypothesis', text: 'Указана прежняя версия пакета.' },
  ]);
  assert.equal(wire.omission.explanations, 7);
  assert.equal(wire.history.userTurns.length, 8);
  assert.equal(wire.history.decisions.length, 1);
  assert.equal(wire.history.userTurns[0].sourceState, 'historical-unresolved');
  assert.equal(wire.history.decisions[0].sourceState, 'historical-unresolved');
  const historySource = wire.history.sourceCatalog.find(
    (entry: { id: string }) => entry.id === wire.history.userTurns[0].sourceIds[0],
  ).source;
  assert.deepEqual(historySource, { ...binding, finding: historicalFinding });
  assert.equal(
    wire.report.findings.find((f: SafeFinding) => f.findingId === historicalFinding.findingId)
      .installedVersion,
    '1.2.3',
  );
  assert.equal(select(report, question, 4, head, ceiling).prepared.body, result.prepared.body);
  assert.throws(() => select(report, question, 4, head, 1024), /Conflict/);
});
