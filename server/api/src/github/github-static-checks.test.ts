import assert from 'node:assert/strict';
import test from 'node:test';

import { githubReportPath } from './github-report.js';
import {
  GITHUB_STATIC_RULE_DESCRIPTIONS,
  inspectGitHubSourceFiles,
  type GitHubSourceFile,
} from './github-static-checks.js';

const githubCanary = `ghp_${'Canary123'.repeat(4)}`;
const fineGrainedCanary = `github_pat_${'a'.repeat(22)}_${'B'.repeat(59)}`;
const stripeCanary = `sk_live_${'StripeCanary'.repeat(2)}`;
const keyBodyCanary = 'QUJD'.repeat(10);

function sourceFile(path: string, text: string | Buffer): GitHubSourceFile {
  return { path, bytes: typeof text === 'string' ? Buffer.from(text) : text };
}

test('reports literal Dockerfile and direct Compose facts with source line numbers', () => {
  const dockerfile = sourceFile(
    'worker/Dockerfile.release',
    [
      '# syntax=docker/dockerfile:1',
      'FROM alpine AS builder',
      'RUN echo \\',
      '    USER root',
      '# USER root',
      'user root:0',
      'USER app',
      'FROM scratch',
      'USER \\',
      '    0:workers',
      'USER ${APP_USER}',
    ].join('\n'),
  );
  const compose = sourceFile(
    'deploy/compose.override.yaml',
    [
      'version: "3.8"',
      'services:',
      '  worker:',
      '    image: worker:stable',
      '    command: |',
      '      privileged: true',
      '    environment:',
      '      privileged: true',
      '    volumes:',
      '      - "./data:/data"',
      '    privileged: true # explicitly set',
      '  normal:',
      '    privileged: false',
      'x-example:',
      '  privileged: true',
    ].join('\n'),
  );
  const { configuration, secrets } = inspectGitHubSourceFiles([
    dockerfile,
    compose,
    sourceFile('README.md', 'Ordinary project notes.'),
  ]);

  assert.deepEqual(
    configuration.findings.map(({ ruleId, line }) => ({ ruleId, line })),
    [
      { ruleId: 'dockerfile-root-user', line: 6 },
      { ruleId: 'dockerfile-root-user', line: 9 },
      { ruleId: 'compose-privileged', line: 11 },
    ],
  );
  assert.equal(configuration.findings[0].path, configuration.findings[1].path);
  assert.notEqual(configuration.findings[1].path, configuration.findings[2].path);
  assert.equal(configuration.inspectedFiles, 2);
  assert.equal(configuration.outcome, 'checked');
  assert.deepEqual(secrets, { outcome: 'checked', inspectedFiles: 3, findings: [] });
});

test('unsupported Dockerfile and ambiguous Compose forms leave no config results', () => {
  const inputs = [
    sourceFile('heredoc/Dockerfile', 'FROM alpine\nUSER root\nRUN <<EOF\nUSER root\nEOF'),
    sourceFile('escape/Dockerfile', '# escape=`\nFROM alpine\nRUN echo `\nUSER root'),
    sourceFile('flow/compose.yml', 'services: { app: { privileged: true } }'),
    sourceFile('anchor/compose.yml', 'services:\n  app: &base\n    privileged: true'),
    sourceFile('duplicate/compose.yml', 'services:\n  app:\n    privileged: true\n    privileged: false'),
    sourceFile('quoted-key/compose.yml', 'services:\n  app:\n    privileged: true\n    "privileged": false'),
    sourceFile('variable/compose.yml', `services:\n  app:\n    privileged: \${FLAG}\n# ${githubCanary}`),
    sourceFile('quote/compose.yml', 'x-template: "open\nservices:\n  app:\n    privileged: true\n"'),
  ];
  const { configuration, secrets } = inspectGitHubSourceFiles(inputs);

  assert.deepEqual(configuration, { outcome: 'unsupported', inspectedFiles: 0, findings: [] });
  assert.equal(secrets.inspectedFiles, inputs.length);
  assert.equal(secrets.outcome, 'checked');
  assert.deepEqual(
    secrets.findings.map(({ ruleId, line }) => ({ ruleId, line })),
    [{ ruleId: 'github-token-format', line: 4 }],
  );
  const mixed = inspectGitHubSourceFiles([...inputs, sourceFile('Dockerfile', 'FROM scratch\nUSER root')]);
  assert.equal(mixed.configuration.outcome, 'partial');
  assert.equal(mixed.configuration.inspectedFiles, 1);
  assert.equal(mixed.configuration.findings.length, 1);
});

test('secret-format findings expose fixed descriptions and opaque refs, with one result per rule per line', () => {
  const input = [
    sourceFile(
      `private-name/${githubCanary}.env`,
      [
        `GITHUB_CANARY="${githubCanary}" (${githubCanary})`,
        `STRIPE_CANARY="${stripeCanary}"`,
        `FINE_GRAINED_CANARY="${fineGrainedCanary}"`,
        '-----BEGIN PRIVATE KEY-----',
        keyBodyCanary,
        '-----END PRIVATE KEY-----',
        `too-long: ${githubCanary}X`,
        `word_adjacent_${githubCanary}`,
        '-----BEGIN PRIVATE KEY-----',
        'header-without-a-body',
      ].join('\r\n'),
    ),
  ];
  const result = inspectGitHubSourceFiles(input);
  const { findings } = result.secrets;

  assert.deepEqual(
    findings.map(({ ruleId, line }) => ({ ruleId, line })),
    [
      { ruleId: 'github-token-format', line: 1 },
      { ruleId: 'stripe-secret-key-format', line: 2 },
      { ruleId: 'github-token-format', line: 3 },
      { ruleId: 'private-key-format', line: 4 },
    ],
  );
  assert.deepEqual(Object.keys(result).sort(), ['configuration', 'secrets']);
  assert.deepEqual(Object.keys(result.secrets).sort(), ['findings', 'inspectedFiles', 'outcome']);
  assert.deepEqual(Object.keys(findings[0]).sort(), ['line', 'path', 'ruleId']);
  assert.equal(
    GITHUB_STATIC_RULE_DESCRIPTIONS['github-token-format'],
    'A string matches a supported GitHub token format.',
  );
  assert.equal(new Set(findings.map(({ path }) => path)).size, 1);
  const path = findings[0].path;
  assert.ok(githubReportPath(path));
  assert.match(path, /^git-file-[a-f0-9]{64}$/);
  assert.deepEqual(inspectGitHubSourceFiles(input), result);

  const serialized = JSON.stringify(result);
  for (const canary of [
    githubCanary,
    fineGrainedCanary,
    stripeCanary,
    keyBodyCanary,
    'private-name/',
    'GITHUB_CANARY=',
    '-----BEGIN PRIVATE KEY-----',
  ]) {
    assert.equal(serialized.includes(canary), false);
  }
});

test('empty input, unsupported types, and binary bytes are accounted for separately', () => {
  const empty = inspectGitHubSourceFiles([]);
  for (const section of [empty.configuration, empty.secrets]) {
    assert.deepEqual(section, { outcome: 'unsupported', inspectedFiles: 0, findings: [] });
  }

  const files = [
    sourceFile('notes.txt', 'ordinary text'),
    sourceFile('unknown.dat', githubCanary),
    sourceFile('binary.pem', Buffer.from(`${githubCanary}\0`)),
    sourceFile('Dockerfile', Buffer.from([0xc3, 0x28])),
    sourceFile('empty.txt', ''),
    sourceFile('empty/Dockerfile', ''),
    sourceFile('../Dockerfile', 'FROM scratch\nUSER root'),
  ];
  const { configuration, secrets } = inspectGitHubSourceFiles(files);
  assert.deepEqual(configuration, { outcome: 'unsupported', inspectedFiles: 0, findings: [] });
  assert.deepEqual(secrets, { outcome: 'partial', inspectedFiles: 3, findings: [] });
});

test('unrelated files do not consume either section’s inspection attempts', () => {
  const files = Array.from({ length: 1_025 }, (_, index) => sourceFile(`${index}.dat`, ''));
  assert.deepEqual(inspectGitHubSourceFiles(files).configuration, {
    outcome: 'unsupported',
    inspectedFiles: 0,
    findings: [],
  });
  files[512] = sourceFile('visible/Dockerfile', `FROM scratch\nUSER root\n# ${githubCanary}`);
  files[1_024] = sourceFile('beyond/Dockerfile', 'FROM scratch\nUSER root');
  const { configuration, secrets } = inspectGitHubSourceFiles(files);

  assert.equal(configuration.findings.length, 2);
  assert.equal(configuration.inspectedFiles, 2);
  assert.equal(configuration.outcome, 'checked');
  assert.equal(secrets.outcome, 'partial');
  assert.equal(secrets.inspectedFiles, 2);
  assert.equal(secrets.findings[0]?.ruleId, 'github-token-format');
});

test('caps recognized attempts independently and prioritizes credential files for secret checks', () => {
  const configs = Array.from({ length: 1_025 }, (_, index) =>
    sourceFile(`${index}/Dockerfile`, 'FROM scratch\n'),
  );
  const { configuration, secrets } = inspectGitHubSourceFiles([
    ...configs,
    sourceFile('.env', `TOKEN=${githubCanary}\n`),
  ]);
  assert.deepEqual(configuration, { outcome: 'partial', inspectedFiles: 1_024, findings: [] });
  assert.equal(secrets.outcome, 'partial');
  assert.equal(secrets.inspectedFiles, 512);
  assert.equal(secrets.findings[0]?.ruleId, 'github-token-format');
});

test('per-file and total byte budgets are independent', () => {
  const configFiller = Buffer.alloc(64 * 1024, 'x');
  configFiller.write('FROM scratch\n#');
  const sharedFinding = sourceFile('next/Dockerfile', `FROM scratch\nUSER root\n# ${githubCanary}`);
  const configFull = inspectGitHubSourceFiles([
    sourceFile('large/Dockerfile', Buffer.alloc(64 * 1024 + 1, 'x')),
    ...Array.from({ length: 8 }, (_, index) => sourceFile(`${index}/Dockerfile`, configFiller)),
    sharedFinding,
  ]);
  assert.equal(configFull.configuration.outcome, 'partial');
  assert.equal(configFull.configuration.inspectedFiles, 8);
  assert.equal(configFull.configuration.findings[0]?.ruleId, 'dockerfile-root-user');
  assert.equal(configFull.secrets.outcome, 'checked');
  assert.equal(configFull.secrets.findings.length, 1);

  const secretFiller = Buffer.alloc(128 * 1024, 'x');
  const secretsFull = inspectGitHubSourceFiles([
    sourceFile('large.txt', Buffer.alloc(128 * 1024 + 1, 'x')),
    ...Array.from({ length: 16 }, (_, index) => sourceFile(`${index}.txt`, secretFiller)),
    sharedFinding,
  ]);
  assert.equal(secretsFull.secrets.outcome, 'partial');
  assert.equal(secretsFull.secrets.inspectedFiles, 16);
  assert.equal(secretsFull.secrets.findings[0]?.ruleId, 'github-token-format');
  assert.equal(secretsFull.configuration.outcome, 'checked');
  assert.equal(secretsFull.configuration.findings.length, 1);
});

test('finding caps are independent and truncation means a supported finding was omitted', () => {
  function withFindings(extra: number) {
    return inspectGitHubSourceFiles([
      sourceFile('Dockerfile', `FROM scratch\n${'USER root\n'.repeat(32 + extra)}`),
      sourceFile('.env', `${githubCanary}\n`.repeat(64 + extra)),
    ]);
  }

  const exact = withFindings(0);
  const over = withFindings(1);
  assert.deepEqual(over.configuration.findings, exact.configuration.findings);
  assert.deepEqual(over.secrets.findings, exact.secrets.findings);
  assert.equal(exact.configuration.findings.length, 32);
  assert.equal(exact.secrets.findings.length, 64);
  assert.equal(exact.configuration.outcome, 'checked');
  assert.equal(exact.secrets.outcome, 'checked');
  assert.equal(over.configuration.outcome, 'partial');
  assert.equal(over.secrets.outcome, 'partial');
});

test('an unexpected section failure does not serialize errors or discard the other section', () => {
  const result = inspectGitHubSourceFiles([
    sourceFile('Dockerfile', `FROM scratch\nUSER root\n# ${githubCanary}`),
    {
      path: '.env',
      get bytes(): Buffer {
        throw new Error(githubCanary);
      },
    },
  ]);

  assert.deepEqual(result.secrets, { outcome: 'failed', inspectedFiles: 0, findings: [] });
  assert.equal(result.configuration.outcome, 'checked');
  assert.equal(result.configuration.findings.length, 1);
  assert.equal(JSON.stringify(result).includes(githubCanary), false);
});
