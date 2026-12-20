import 'reflect-metadata';
import assert from 'node:assert/strict';
import test from 'node:test';
import type { GitHubScan, GitHubSourceReport } from '../../github/github-report.js';
import { GITHUB_SCAN_SCOPE } from '../../github/github-report.js';
import {
  GITHUB_FULL_CHAT_INSTRUCTION,
  GITHUB_FULL_OMITTED_EVIDENCE,
  GITHUB_FULL_SUMMARY_SELECTOR,
  githubFullSummaryReport,
  githubSummaryReport,
  isGitHubSourceFindingId,
  isGitHubSummarySelector,
  validGitHubSummaryInput,
} from '../github-summary-context.js';
import { emptyHistoryHead, HISTORY, reportBinding, validateChatReply } from '../history-contract.js';
import { selectPreparedHistory } from '../history-context.js';
import { createModuleApiPolicy, MODULEAPI_LUNA_MODEL, MODULEAPI_PROMPTS } from '../moduleapi-policy.js';
import {
  prepareModuleApiChat,
  prepareModuleApiSummary,
  validateModuleApiPreparedReply,
} from '../moduleapi-prepared-request.js';
import type { ReportContext } from '../report-context.js';
import { validateReply } from '../response.js';
import { SUMMARY_STORAGE, validateStoredSummary } from '../summary-record.js';
import {
  SOURCE_ALL_FINDINGS_LIMIT,
  SOURCE_ALL_SELECTION_STRATEGY,
  selectPreparedSummary,
  sourceAllSelection,
} from '../summary-context.js';
import {
  moduleApiBackendConfiguration,
  moduleApiBackendHistory,
  moduleApiBackendSettings,
} from './moduleapi-backend.fixture.js';

const scanId = '00000000-0000-4000-8000-000000000001';
const manifest = 'package-lock.json';
const checkedAt = '2026-01-02T03:04:05Z';
const commitUrl = `https://github.com/example/project/commit/${'a'.repeat(40)}`;
const sourceReport: GitHubSourceReport = {
  version: 1,
  commitUrl,
  archiveSha256: 'c'.repeat(64),
  checkedAt,
  trackedFiles: 1,
  inspectedFiles: 1,
  omittedFiles: 0,
  dependencies: { outcome: 'checked', lockfiles: [manifest], packages: [] },
  vulnerabilities: {
    outcome: 'checked',
    dbUpdatedAt: checkedAt,
    findings: [
      {
        manifest,
        id: 'CVE-2099-10001',
        packageName: 'first-package',
        installedVersion: '1.0.0',
        fixedVersion: '1.0.1',
        severity: 'HIGH',
        summary: 'Improper neutralization in the dependency.',
      },
      {
        manifest,
        id: 'CVE-2099-10002',
        packageName: 'second-package',
        installedVersion: '2.0.0',
        fixedVersion: null,
        fixedVersions: ['2.0.1', '3.0.0'],
        severity: 'MEDIUM',
      },
      {
        manifest,
        id: 'GHSA-2x4m-5v7c-8r9p',
        packageName: 'third-package',
        installedVersion: '3.0.0',
        fixedVersion: null,
        severity: 'LOW',
      },
      {
        manifest,
        id: 'CVE-2099-10003',
        packageName: 'fourth-package',
        installedVersion: '4.0.0',
        fixedVersion: null,
        severity: 'CRITICAL',
      },
      {
        manifest,
        id: 'CVE-2099-10004',
        packageName: 'fifth-package',
        installedVersion: '5.0.0',
        fixedVersion: null,
        severity: 'UNKNOWN',
      },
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
};
const scan: GitHubScan = {
  scanId,
  commitUrl,
  state: 'completed',
  createdAt: checkedAt,
  report: sourceReport,
};
const full = githubFullSummaryReport(scan);

test('whole-report context validates only bounded scanner facts and cites source finding ids', () => {
  assert.equal(validGitHubSummaryInput(full), true);
  assert.equal(full.scope, GITHUB_SCAN_SCOPE);
  assert.equal(full.platform, 'source');
  assert.equal(full.sourceSelection, 'all');
  assert.equal(full.findingCount, 7);
  assert.deepEqual(full.requestedChecks, ['vuln', 'secret', 'config']);
  assert.deepEqual(
    full.findings.map((finding) => finding.findingId),
    ['advisory-1', 'advisory-2', 'advisory-3', 'advisory-4', 'advisory-5', 'secret-1', 'config-1'],
  );
  assert.equal(
    full.findings.find((finding) => finding.findingId === 'advisory-1')?.summary,
    'Improper neutralization in the dependency.',
  );
  assert.deepEqual(
    full.findings.find((finding) => finding.findingId === 'advisory-2'),
    {
      findingId: 'advisory-2',
      check: 'vuln',
      severity: 'MEDIUM',
      advisoryId: 'CVE-2099-10002',
      reportedFix: true,
      packageName: 'second-package',
      installedVersion: '2.0.0',
      fixedVersion: null,
      fixedVersions: ['2.0.1', '3.0.0'],
    },
  );
  assert.equal(full.omittedEvidence, GITHUB_FULL_OMITTED_EVIDENCE);
  for (const id of ['advisory-1', 'secret-1', 'config-1']) {
    assert.equal(isGitHubSourceFindingId(id), true);
  }
  assert.equal(isGitHubSourceFindingId('advisory-all'), false);
  assert.equal(isGitHubSummarySelector(GITHUB_FULL_SUMMARY_SELECTOR), true);
  assert.equal(isGitHubSummarySelector('secret-1'), false);
});

test('checked static findings do not imply that omitted archive files were inspected', () => {
  const report = githubFullSummaryReport({
    ...scan,
    report: { ...sourceReport, trackedFiles: 3, omittedFiles: 2 },
  });
  assert.ok(report.scope === GITHUB_SCAN_SCOPE);
  assert.equal(report.omittedFiles, 2);
  for (const omittedFiles of [0, -1, 0.1, 50_001, 'path']) {
    assert.equal(validGitHubSummaryInput({ ...report, omittedFiles } as ReportContext), false);
  }
  const { policy } = moduleApiBackendConfiguration('github-source-eval', 2, MODULEAPI_LUNA_MODEL);
  const { prepared } = selectPreparedHistory(
    report,
    emptyHistoryHead('fixture-incarnation', 'fixture-source'),
    'Все ли файлы проверены?',
    policy.findings,
    policy.inputTokens,
    (candidate) => prepareModuleApiChat(candidate, policy),
    3,
  );
  const wire = JSON.parse(prepared.body);
  assert.equal(JSON.parse(wire.messages[1].content).report.omittedFiles, 2);
  assert.ok(!prepared.body.includes('src/.env'));
  const check = (text: string) =>
    validateModuleApiPreparedReply(prepared, policy, {
      ...reportBinding(report),
      citations: ['secret-1'],
      text,
    });
  assert.throws(() => check('Проверка возможных секретов выполнена полностью.'));
  assert.throws(() => check('Все файлы проверены.'));
  check('Проверка выполнена не полностью. Часть файлов пропущена.');
});

test('source chat accepts cited identifiers and rejects an uncited CVE', () => {
  const binding = {
    scanId: full.scanId,
    digest: full.digest,
    platform: 'source',
    reportVersion: full.reportVersion,
  };
  const cited = full.findings.find((finding) => finding.findingId === 'advisory-1')!;
  const valid = {
    ...binding,
    text: 'CVE-2099-10001 в пакете first-package 1.0.0; обновите до 1.0.1 и проверьте повторно.',
    citations: [cited.findingId],
  };
  assert.equal(validateChatReply(valid, full, true).sources[0].finding.findingId, cited.findingId);
  assert.throws(() =>
    validateChatReply(
      { ...valid, text: 'CVE-2099-99999 в пакете first-package 1.0.0; обновите до 1.0.1.' },
      full,
      true,
    ),
  );
  assert.throws(() =>
    validateChatReply({ ...valid, text: 'GHSA-aaaa-bbbb-cccc в пакете first-package 1.0.0.' }, full, true),
  );
});

test('whole-report context rejects altered counts, duplicate citations and non-prefix selections', () => {
  assert.equal(validGitHubSummaryInput({ ...full, findingCount: full.findingCount + 1 }), false);
  assert.equal(validGitHubSummaryInput({ ...full, findings: [...full.findings, full.findings[0]] }), false);
  assert.equal(
    validGitHubSummaryInput({
      ...full,
      omittedEvidence: 'All free text excluded',
    } as unknown as ReportContext),
    false,
  );
  const selectedFindings = full.findings.slice(0, 2);
  const selection = {
    totalFindings: full.findingCount,
    selectedFindings: 2,
    omittedFindings: full.findingCount - 2,
    strategy: SOURCE_ALL_SELECTION_STRATEGY,
    selectedFindingIds: selectedFindings.map((finding) => finding.findingId),
  };
  assert.equal(
    validGitHubSummaryInput({ ...full, findings: selectedFindings, contextSelection: selection }),
    true,
  );
  assert.equal(
    validGitHubSummaryInput({
      ...full,
      findings: selectedFindings,
      contextSelection: {
        ...selection,
        selectedFindingIds: [...selection.selectedFindingIds].reverse(),
      },
    }),
    false,
  );
  assert.equal(validGitHubSummaryInput({ ...full, findings: selectedFindings }), false);
});

test('source-chat prompt and prepared context carry concrete facts for common questions', () => {
  const configuration = moduleApiBackendConfiguration('github-source-eval', 2, MODULEAPI_LUNA_MODEL);
  const history = {
    epoch: '00000000-0000-4000-8000-000000000091',
    revision: 0,
    userTurns: [],
    decisions: [],
    optionalExplanations: [],
  };
  const omission = {
    findings: 0,
    explanations: 0,
    selectedFindingIds: full.findings.map((finding) => finding.findingId),
  };
  const cases = [
    { question: 'что самое опасное', facts: ['CVE-2099-10003', 'fourth-package', 'CRITICAL'] },
    {
      question: 'чем опасна CVE-2099-10001',
      facts: ['CVE-2099-10001', 'first-package', 'Improper neutralization in the dependency.'],
    },
    { question: 'что обновить первым', facts: ['second-package', '2.0.1', '3.0.0'] },
  ];
  for (const item of cases) {
    const prepared = prepareModuleApiChat(
      { version: HISTORY.version, report: full, history, question: item.question, omission },
      configuration.policy,
    );
    const wire = JSON.parse(prepared.body) as { messages: Array<{ role: string; content: string }> };
    assert.equal(wire.messages[0].content, GITHUB_FULL_CHAT_INSTRUCTION);
    assert.match(wire.messages[0].content, /scanner-provided summary/);
    for (const fact of item.facts) {
      assert.equal(wire.messages[1].content.includes(fact), true, `${item.question} omitted ${fact}`);
    }
  }
});

test('compare admitted source and Docker requests under the same model and synthetic limits', (t) => {
  const policy = createModuleApiPolicy(
    { ...moduleApiBackendSettings, model: MODULEAPI_LUNA_MODEL },
    MODULEAPI_PROMPTS,
  );
  assert.ok(policy);
  const docker = prepareModuleApiChat(moduleApiBackendHistory, policy);
  const finding = githubSummaryReport(scan, 'advisory-1');
  const luna = prepareModuleApiSummary(finding, policy);
  const head = emptyHistoryHead('fixture-incarnation', 'fixture-source');
  const context = (size: number) =>
    githubFullSummaryReport({
      ...scan,
      report: {
        ...sourceReport,
        vulnerabilities: {
          ...sourceReport.vulnerabilities,
          findings: Array.from({ length: size }, (_, index) => ({
            ...sourceReport.vulnerabilities.findings[0],
            id: `CVE-2099-${10000 + index}`,
            severity: index === 0 ? 'CRITICAL' : 'HIGH',
            packageName: `fixture-dependency-${index}`,
          })),
        },
      },
    });
  const preparedGitHub = [68, 89].map((size) =>
    selectPreparedHistory(
      context(size),
      head,
      moduleApiBackendHistory.question,
      policy.findings,
      policy.inputTokens,
      (input) => prepareModuleApiChat(input, policy),
      3,
    ),
  );
  const dockerWire = JSON.parse(docker.body);
  const common = {
    model: MODULEAPI_LUNA_MODEL,
    max_completion_tokens: policy.outputTokens,
    reasoning_effort: 'none',
    n: 1,
    stream: false,
    store: false,
    service_tier: 'default',
  };
  assert.equal(dockerWire.response_format.json_schema.name, 'scanner_chat');
  for (const [label, request] of [
    ['Docker', docker],
    ['GitHub (68)', preparedGitHub[0].prepared],
    ['GitHub (89)', preparedGitHub[1].prepared],
    ['Luna (one finding)', luna],
  ] as const) {
    const bytes = Buffer.byteLength(request.body);
    const { messages, response_format: format, ...parameters } = JSON.parse(request.body);
    assert.deepEqual(parameters, common);
    assert.equal(parameters.model, MODULEAPI_LUNA_MODEL);
    assert.deepEqual(
      messages.map((message: { role: string }) => message.role),
      ['system', 'user'],
    );
    assert.equal(format.type, 'json_schema');
    assert.equal(format.json_schema.strict, true);
    assert.equal(format.json_schema.schema.additionalProperties, false);
    assert.deepEqual(format.json_schema.schema.required, Object.keys(format.json_schema.schema.properties));
    assert.ok(bytes <= policy.requestBytes);
    // Admission reserves an upper bound; it does not run Luna's tokenizer.
    assert.equal(request.reserve.input, bytes + 1024);
    assert.equal(request.reserve.output, policy.outputTokens);
    t.diagnostic(
      `${label}: ${bytes} wire bytes, reserve ${request.reserve.input} input / ${request.reserve.output} output`,
    );
  }
  for (const { prepared, context: selected } of preparedGitHub) {
    assert.ok(selected.report.findings.length < selected.report.findingCount);
    assert.ok(prepared.reserve.input > docker.reserve.input);
    const text = 'Проверьте CVE-2099-10000 в пакете fixture-dependency-0.';
    const wire = JSON.parse(prepared.body);
    const prose = new RegExp(
      wire.response_format.json_schema.schema.properties.candidates.items.properties.text.pattern,
      'u',
    );
    assert.ok(prose.test('Проверьте совместимость исправления.'));
    assert.equal(prose.test(text), false);
    const answer = { ...reportBinding(selected.report), text, citations: ['advisory-1'] };
    assert.doesNotThrow(() => validateModuleApiPreparedReply(prepared, policy, answer));
  }
  assert.doesNotThrow(() =>
    validateModuleApiPreparedReply(luna, policy, {
      ...reportBinding(finding),
      hypotheses: [
        { text: 'Проверьте обновление зависимости повторным сканированием.', citations: ['advisory-1'] },
      ],
    }),
  );
});

test('201-advisory report is bounded to 60 selected findings and still produces a durable response', () => {
  const findings = Array.from({ length: 201 }, (_, index) => ({
    manifest,
    id: `CVE-2099-${10000 + index}`,
    packageName: `package-${index}`,
    installedVersion: '1.0.0',
    fixedVersion: null,
    severity:
      index === 0
        ? ('CRITICAL' as const)
        : index === 1
          ? ('UNKNOWN' as const)
          : index % 2
            ? ('LOW' as const)
            : ('HIGH' as const),
  }));
  const largeReport: GitHubSourceReport = {
    ...sourceReport,
    vulnerabilities: { outcome: 'partial', dbUpdatedAt: checkedAt, findings },
    secrets: {
      outcome: 'partial',
      inspectedFiles: 1,
      findings: [{ ruleId: 'private-key', path: 'src/.env', line: 3 }],
    },
    configuration: {
      outcome: 'checked',
      inspectedFiles: 1,
      findings: [{ ruleId: 'docker-no-user', path: 'Dockerfile', line: 4 }],
    },
  };
  const largeScan: GitHubScan = { ...scan, report: largeReport };
  const fullReport = githubFullSummaryReport(largeScan);
  assert.equal(fullReport.findingCount, 203);
  const configuration = moduleApiBackendConfiguration('github-201-regression', 2, MODULEAPI_LUNA_MODEL);
  const selected = selectPreparedSummary(fullReport, 1000, 65536, (candidate) =>
    prepareModuleApiSummary(candidate, configuration.policy),
  );
  assert.equal(selected.report.findings.length, SOURCE_ALL_FINDINGS_LIMIT);
  assert.deepEqual(selected.report.contextSelection, {
    totalFindings: 203,
    selectedFindings: SOURCE_ALL_FINDINGS_LIMIT,
    omittedFindings: 143,
    strategy: SOURCE_ALL_SELECTION_STRATEGY,
    selectedFindingIds: selected.report.findings.map((finding) => finding.findingId),
  });
  assert.ok(
    selected.prepared.reserve.input < 30_000,
    `selected input ${selected.prepared.reserve.input} bytes`,
  );
  assert.deepEqual(
    selected.report.findings
      .filter((finding) => finding.check !== 'vuln')
      .map((finding) => finding.findingId)
      .sort(),
    ['config-1', 'secret-1'],
  );
  assert.ok(selected.report.findings.some((finding) => finding.findingId === 'advisory-1'));
  assert.ok(selected.report.findings.some((finding) => finding.findingId === 'advisory-2'));

  const hypotheses = [
    {
      text: 'Проверьте обязательные предупреждения и подтвердите исправление повторной проверкой.',
      citations: [selected.report.findings[0].findingId, selected.report.findings[1].findingId],
    },
  ];
  const reply = validateReply(
    {
      scanId: largeScan.scanId,
      digest: fullReport.digest,
      platform: 'source',
      reportVersion: fullReport.reportVersion,
      hypotheses,
    },
    selected.report,
    true,
  );
  const value = {
    ...reply,
    sourceSelection: 'all' as const,
    findingCount: fullReport.findingCount,
    coverage: fullReport.coverage,
    contextSelection: selected.report.contextSelection,
  };
  const policy = {
    provider: 'ModuleAPI' as const,
    version: 'd'.repeat(64),
    policy: configuration.policy,
    findings: configuration.policy.findings,
    requestBytes: configuration.policy.requestBytes,
    responseBytes: configuration.policy.responseBytes,
  };
  assert.ok(validateStoredSummary(value, fullReport, policy));
  assert.ok(Buffer.byteLength(JSON.stringify(value)) <= SUMMARY_STORAGE.responseBytes);
  assert.ok(Buffer.byteLength(JSON.stringify(value)) <= SUMMARY_STORAGE.entryBytes);
});

test('whole-report selection keeps static findings mandatory and binary-searches the optional prefix', () => {
  const { required, optional } = sourceAllSelection(full);
  assert.deepEqual(
    required.map((finding) => finding.findingId),
    ['advisory-4', 'advisory-5', 'secret-1', 'config-1'],
  );
  assert.deepEqual(
    optional.map((finding) => finding.findingId),
    ['advisory-1', 'advisory-2', 'advisory-3'],
  );
  const prepared = (candidate: ReportContext) => ({ reserve: { input: candidate.findings.length * 100 } });
  const capped = selectPreparedSummary(full, 4, 10_000, prepared);
  assert.equal(capped.report.findings.length, 4);
  assert.deepEqual(capped.report.contextSelection, {
    totalFindings: 7,
    selectedFindings: 4,
    omittedFindings: 3,
    strategy: SOURCE_ALL_SELECTION_STRATEGY,
    selectedFindingIds: capped.report.findings.map((finding) => finding.findingId),
  });
  const flexible = {
    ...full,
    findingCount: 5,
    findings: full.findings.filter((finding) => !['advisory-4', 'advisory-5'].includes(finding.findingId)),
  };
  const squeezed = selectPreparedSummary(flexible, 10, 350, prepared);
  assert.equal(squeezed.report.findings.length, 3);
  assert.equal(squeezed.report.contextSelection?.omittedFindings, 2);
  assert.throws(
    () => selectPreparedSummary(full, 3, 10_000, prepared),
    (error: unknown) =>
      error instanceof Error &&
      'response' in error &&
      (error.response as { errorCode?: string }).errorCode === 'LLM_CONTEXT_LIMIT',
  );
});
