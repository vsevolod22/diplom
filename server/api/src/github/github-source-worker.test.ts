import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { ScanLedger } from '../ledger/ledger.js';
import { parseGitHubCommitUrl } from './github-commit-reference.js';
import {
  GITHUB_REPORT_BYTES, parseGitHubScanOutcome, type GitHubScanStage, type GitHubSourceReport,
} from './github-report.js';
import { consumeGitHubScan, fitGitHubReport, scanGitHubCommit } from './github-source-worker.js';
import { GitHubScanError } from './github-transport.js';

function setup(t: TestContext, sha = 'a'.repeat(40)) {
  let now = Date.now();
  const ledger = new ScanLedger(':memory:', () => now);
  t.after(() => ledger.close());
  const reference = parseGitHubCommitUrl(`https://github.com/example/project/commit/${sha}`)!;
  const { scanId } = ledger.enqueueGitHubScan('alice', 'worker-test', reference);
  return {
    ledger,
    job: ledger.claim(now, 100)!,
    detail: () => ledger.readGitHubScan(scanId, 'alice')!,
    reclaim() {
      now += 100;
      return ledger.claim(now, 100)!;
    },
  };
}

function commitArchive(
  t: TestContext,
  files: Readonly<Record<string, string | Buffer>> = { 'README.md': 'GitHub worker stage fixture.\n' },
) {
  const cwd = mkdtempSync(join(tmpdir(), 'github-stage-test-'));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const git = (...args: string[]) => execFileSync('git', [
    '-c', 'core.hooksPath=/dev/null', '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.test', ...args,
  ], {
    cwd, maxBuffer: 256 * 1024, timeout: 5000,
    env: { PATH: process.env.PATH, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', LC_ALL: 'C' },
  });
  git('init', '--quiet', '--template=');
  for (const [path, content] of Object.entries(files)) {
    const target = join(cwd, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
  git('add', '--', '.');
  git('commit', '--quiet', '-m', 'Fixture source');
  const sha = git('rev-parse', 'HEAD').toString('ascii').trim();
  const archive = git('archive', '--format=tar.gz', '--prefix=project/', sha);
  return { sha, archive };
}

test('GitHub worker publishes the real stages and saves the report using the v1 contract', async t => {
  const { sha, archive } = commitArchive(t);
  const { ledger, job, detail } = setup(t, sha);
  const setStage = t.mock.method(ledger, 'setGitHubScanStage');
  const finish = ledger.finishGitHubScan.bind(ledger);
  let stageAtFinish: GitHubScanStage | undefined;
  t.mock.method(ledger, 'finishGitHubScan', (...args: Parameters<typeof finish>) => {
    stageAtFinish = detail().stage;
    return finish(...args);
  });

  let stageAtFetch: GitHubScanStage | undefined;
  await consumeGitHubScan(ledger, job, { enabled: true }, (reference, options) =>
    scanGitHubCommit(reference, options, async () => {
      stageAtFetch = detail().stage;
      return archive;
    }));

  assert.equal(stageAtFetch, 'download');
  assert.deepEqual(setStage.mock.calls.map(call => call.arguments[1]), ['download', 'inspection', 'analysis', 'saving']);
  assert.equal(stageAtFinish, 'saving');
  const scan = detail();
  assert.equal(scan.state, 'partial', 'fixture contains no npm or pnpm lockfile');
  assert.equal(scan.report?.version, 1);
  assert.equal(scan.report?.trackedFiles, 1);
  assert.equal(Object.hasOwn(scan, 'stage'), false);
  assert.equal(Object.hasOwn(scan.report!, 'stage'), false);
});

test('only unavailable check inputs downgrade section coverage for omitted archive files', async t => {
  const files = {
    Dockerfile: 'FROM scratch\nUSER root\n',
    'dist/Dockerfile': 'FROM scratch\nUSER root\n',
    'asset.bin': Buffer.from([0]),
  };
  for (const missedConfig of [false, true]) {
    const { sha, archive } = commitArchive(t, missedConfig
      ? { ...files, 'extra/Dockerfile': Buffer.alloc(256 * 1024 + 1, ' ') }
      : files);
    const reference = parseGitHubCommitUrl(`https://github.com/example/project/commit/${sha}`)!;
    const outcome = await scanGitHubCommit(reference, { signal: new AbortController().signal }, async () => archive);
    assert.ok('report' in outcome);
    const { report } = outcome;

    assert.equal(report.trackedFiles, missedConfig ? 4 : 3);
    assert.equal(report.inspectedFiles, 1);
    assert.equal(report.omittedFiles, missedConfig ? 3 : 2);
    assert.equal(report.configuration.outcome, missedConfig ? 'partial' : 'checked');
    assert.equal(report.configuration.inspectedFiles, 1);
    assert.equal(report.configuration.findings.length, 1);
    assert.equal(report.secrets.outcome, missedConfig ? 'partial' : 'checked');
    assert.equal(report.secrets.inspectedFiles, 1);
  }
});

test('fits the byte budget by trimming only the excess inventory and keeping every finding', () => {
  const manifest = `workspace/${'é"'.repeat(140)}/pnpm-lock.yaml`;
  const checkedAt = '2026-01-01T00:00:00.000Z';
  const report: GitHubSourceReport = {
    version: 1,
    commitUrl: `https://github.com/example/project/commit/${'a'.repeat(40)}`,
    archiveSha256: 'b'.repeat(64),
    checkedAt,
    trackedFiles: 3,
    inspectedFiles: 3,
    omittedFiles: 0,
    dependencies: {
      outcome: 'checked',
      lockfiles: [manifest],
      packages: Array.from({ length: 1_000 }, (_, index) => ({
        manifest,
        name: `pkg-${index.toString().padStart(3, '0')}-${'a'.repeat(206)}`,
        version: `1.${'2'.repeat(126)}`,
      })),
    },
    vulnerabilities: {
      outcome: 'checked',
      dbUpdatedAt: checkedAt,
      findings: Array.from({ length: 46 }, (_, index) => ({
        manifest,
        id: `CVE-2025-${1000 + index}`,
        packageName: 'fixture',
        installedVersion: '1.0.0',
        fixedVersion: '1.0.1',
        severity: 'HIGH',
      })),
    },
    secrets: { outcome: 'checked', inspectedFiles: 2, findings: [{ ruleId: 'private-key-format', path: null, line: 1 }] },
    configuration: { outcome: 'checked', inspectedFiles: 1, findings: [{ ruleId: 'dockerfile-root-user', path: null, line: 2 }] },
  };
  const original = structuredClone(report);
  assert.ok(Buffer.byteLength(JSON.stringify({ report })) > GITHUB_REPORT_BYTES);

  const fitted = fitGitHubReport(report);
  assert.equal(fitted.dependencies.outcome, 'partial');
  assert.deepEqual(fitted.dependencies.packages, original.dependencies.packages.slice(0, 999));
  assert.deepEqual(fitted.dependencies.lockfiles, original.dependencies.lockfiles);
  assert.deepEqual(fitted.vulnerabilities, original.vulnerabilities);
  assert.deepEqual(fitted.secrets, original.secrets);
  assert.deepEqual(fitted.configuration, original.configuration);
  assert.deepEqual(parseGitHubScanOutcome({ report: fitted }, report.commitUrl), { report: fitted });
});

test('a late GitHub download cannot progress or finish after cancellation or lease replacement', async t => {
  for (const reason of ['cancelled', 'replaced'] as const) {
    await t.test(reason, async t => {
      const { ledger, job, detail, reclaim } = setup(t);
      const setStage = t.mock.method(ledger, 'setGitHubScanStage');
      const finish = t.mock.method(ledger, 'finishGitHubScan');
      let release!: (archive: Buffer) => void;
      const download = new Promise<Buffer>(resolve => { release = resolve; });
      let downloadSignal: AbortSignal | undefined;
      const work = consumeGitHubScan(ledger, job, { enabled: true }, (reference, options) =>
        scanGitHubCommit(reference, options, (_reference, signal) => {
          downloadSignal = signal;
          return download;
        }));
      assert.equal(detail().stage, 'download');
      if (reason === 'cancelled') assert.equal(ledger.cancelGitHubScan(job.scanId, 'alice'), 'cancelled');
      else assert.equal(reclaim().attempts, 2);

      release(Buffer.alloc(0));
      await work;
      assert.equal(downloadSignal?.aborted, true);
      assert.deepEqual(setStage.mock.calls.map(call => call.result), [true, false]);
      assert.equal(finish.mock.callCount(), 0);
      assert.equal(detail().state, reason === 'cancelled' ? 'cancelled' : 'running');
      assert.equal(Object.hasOwn(detail(), 'stage'), false);
    });
  }
});

test('temporary GitHub failure persists its existing code without reporting further source stages', async t => {
  const { ledger, job, detail } = setup(t);
  const setStage = t.mock.method(ledger, 'setGitHubScanStage');
  await consumeGitHubScan(ledger, job, { enabled: true }, (reference, options) =>
    scanGitHubCommit(reference, options, async () => { throw new GitHubScanError('GITHUB_UNAVAILABLE'); }));

  assert.deepEqual(setStage.mock.calls.map(call => call.arguments[1]), ['download']);
  assert.equal(detail().state, 'failed');
  assert.equal(detail().failureCode, 'GITHUB_UNAVAILABLE');
  assert.equal(Object.hasOwn(detail(), 'stage'), false);
});

test('a transient stage write failure leaves the claim available for normal recovery', async t => {
  const { ledger, job, detail, reclaim } = setup(t);
  const writeStage = ledger.setGitHubScanStage.bind(ledger);
  t.mock.method(ledger, 'setGitHubScanStage', (...args: Parameters<typeof writeStage>) => {
    if (args[1] === 'inspection') throw Object.assign(new Error('database busy'), { code: 'SQLITE_BUSY' });
    return writeStage(...args);
  });

  await consumeGitHubScan(ledger, job, { enabled: true }, (reference, options) =>
    scanGitHubCommit(reference, options, async () => Buffer.alloc(0)));

  assert.equal(detail().stage, 'download');
  assert.equal(detail().failureCode, undefined);
  assert.equal(reclaim().attempts, 2);
  assert.equal(Object.hasOwn(detail(), 'stage'), false);
});
