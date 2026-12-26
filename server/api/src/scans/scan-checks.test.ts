import assert from 'node:assert/strict';
import test from 'node:test';
import { parallelArchiveCandidate } from '../ledger/ledger.js';
import { reportChecks, validateReportStatus } from '../llm/report-validation.js';
import { scanNginxArchive } from '../worker/archive-scan-worker.js';
import { parseScanRequest } from './scan-request.js';

const order = ['secret', 'sbom', 'vuln', 'config'];
const choices = Array.from({ length: 15 }, (_, index) => order.filter((_, bit) => (index + 1) & (1 << bit)));
const target = {
  scanId: '00000000-0000-4000-8000-000000000001',
  registry: 'registry-1.docker.io',
  repository: 'example/image',
  digest: `sha256:${'a'.repeat(64)}`,
  platform: 'linux/amd64',
  attempts: 1,
  scope: 'image',
};

function request(checks: unknown) {
  return parseScanRequest(
    {
      imageReference: 'registry-1.docker.io/example/image',
      scope: 'image',
      checks,
      idempotencyKey: 'key-1234',
    },
    new Set([target.registry]),
  );
}

test('all 15 image check sets retain their order from request to job admission', () => {
  for (const checks of choices) {
    const stored = JSON.stringify(checks);
    assert.equal(request(checks).checks, checks);
    assert.equal(JSON.stringify(checks), stored);
    assert.equal(parallelArchiveCandidate({ ...target, checks: stored }), true);
    assert.equal(
      parallelArchiveCandidate({ ...target, repository: 'library/alpine', checks: stored }),
      checks.includes('vuln'),
    );
  }
});

test('unknown, repeated and reordered checks are rejected, and persisted jobs require canonical JSON', () => {
  for (const checks of [
    [],
    ['secret', 'secret'],
    ['vuln', 'sbom'],
    ['config', 'secret'],
    ['secret', 'unknown'],
    ['secret', null],
    [...order, 'config'],
    'vuln',
  ]) {
    assert.throws(() => request(checks), { name: 'TypeError', message: 'Invalid scan request' });
    assert.equal(parallelArchiveCandidate({ ...target, checks: JSON.stringify(checks) }), false);
  }
  for (const checks of ['[', ' ["secret"]', '["secret", "sbom"]', '["\\u0073ecret"]']) {
    assert.equal(parallelArchiveCandidate({ ...target, checks }), false);
  }
});

test('only the seven ordered archive subsets can reach the scanner check', async () => {
  const admitted = new Error('scanner check reached');
  const unused = () => assert.fail('no archive acquisition or scanner invocation expected');
  const lifecycle = {
    requireScanner() {
      throw admitted;
    },
    prepare: unused,
    invoke: unused,
    verifiedDb: unused,
    audit: unused,
  };
  for (const checks of [...choices, [], ['sbom', 'secret'], ['vuln', 'vuln']]) {
    const accepted = choices.includes(checks) && !checks.includes('config');
    const result = scanNginxArchive(checks as Parameters<typeof scanNginxArchive>[0], {}, lifecycle);
    await assert.rejects(result, (error) =>
      accepted ? error === admitted : error instanceof Error && error.message === 'Invalid archive checks',
    );
  }
});

test('a report projects in a fixed order while retaining the original order of its requested checks', () => {
  const checks = ['config', 'secret'];
  const status = { ...target, checks, state: 'completed', perCheck: { config: {}, secret: {} } };
  assert.deepEqual(validateReportStatus(status, target.scanId, false).requestedChecks, checks);
  assert.deepEqual(reportChecks, order);
  assert.ok(Object.isFrozen(reportChecks));
});
