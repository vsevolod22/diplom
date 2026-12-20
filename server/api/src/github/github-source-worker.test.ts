import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test, { type TestContext } from 'node:test';
import Database from 'better-sqlite3';
import { ScanLedger } from '../ledger/ledger.js';
import { parseGitHubCommitUrl } from './github-commit-reference.js';
import {
  GITHUB_REPORT_BYTES,
  parseGitHubScanOutcome,
  type GitHubScanStage,
  type GitHubSourceReport,
} from './github-report.js';
import {
  consumeGitHubBatch,
  consumeGitHubScan,
  fitGitHubReport,
  scanGitHubCommit,
} from './github-source-worker.js';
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

test('a source batch runs up to three jobs, fences cancelled results and stops at the next image', async (t) => {
  const now = Date.now();
  const dir = mkdtempSync(join(tmpdir(), 'github-batch-'));
  const file = join(dir, 'ledger.sqlite');
  const ledger = new ScanLedger(file, () => now);
  t.after(() => {
    ledger.close();
    rmSync(dir, { recursive: true, force: true });
  });
  function enqueue(key: string) {
    const ref = parseGitHubCommitUrl(`https://github.com/example/project/commit/${key.repeat(40)}`)!;

    return ledger.enqueueGitHubScan(key, key, ref).scanId;
  }

  const ids = ['a', 'b', 'c', 'd'].map(enqueue);
  const image = ledger.enqueue({
    registry: 'registry-1.docker.io',
    subject: 'image',
    idempotencyKey: 'key',
    repository: 'library/alpine',
    digest: `sha256:${'a'.repeat(64)}`,
    platform: 'linux/amd64',
    checks: '["secret"]',
  });
  const last = enqueue('e');
  // SQLite's CURRENT_TIMESTAMP has second precision; avoid random UUID tie breaks.
  const db = new Database(file);
  try {
    const stamp = db.prepare('UPDATE scans SET created_at=? WHERE id=?');
    [...ids, image.scanId, last].forEach((id, i) => stamp.run(`2026-01-01 00:00:0${i}`, id));
  } finally {
    db.close();
  }
  const started: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const batch = () =>
    consumeGitHubBatch(
      ledger,
      ledger.claim(now)!,
      { publicWorkerScratch: true },
      now,
      60_000,
      async (ref, options) => {
        if (options.publicWorkerScratch) {
          started.push(ref.commitSha[0]);
        }

        await gate;
        throw new GitHubScanError('GITHUB_UNAVAILABLE');
      },
    );
  const work = batch();
  try {
    assert.deepEqual(started, ['a', 'b', 'c']);
    assert.equal(ledger.readGitHubScan(ids[3], 'd')?.state, 'queued');
    assert.equal(ledger.cancelGitHubScan(ids[1], 'b'), 'cancelled');
  } finally {
    release();
    await work;
  }
  assert.equal(ledger.readGitHubScan(ids[1], 'b')?.state, 'cancelled');
  assert.equal(ledger.readGitHubScan(ids[2], 'c')?.failureCode, 'GITHUB_UNAVAILABLE');
  await batch();
  assert.deepEqual(started, ['a', 'b', 'c', 'd']);
  assert.equal(ledger.readGitHubScan(last, 'e')?.state, 'queued');
  const next = ledger.claim(now);
  assert.equal(next?.scanId, image.scanId);
  assert.equal(next?.attempts, 1);
});

function commitArchive(
  t: TestContext,
  files: Readonly<Record<string, string | Buffer>> = { 'README.md': 'GitHub worker stage fixture.\n' },
) {
  const cwd = mkdtempSync(join(tmpdir(), 'github-stage-test-'));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const git = (...args: string[]) =>
    execFileSync(
      'git',
      [
        '-c',
        'core.hooksPath=/dev/null',
        '-c',
        'user.name=Fixture',
        '-c',
        'user.email=fixture@example.test',
        ...args,
      ],
      {
        cwd,
        maxBuffer: 256 * 1024,
        timeout: 5000,
        env: {
          PATH: process.env.PATH,
          GIT_CONFIG_NOSYSTEM: '1',
          GIT_CONFIG_GLOBAL: '/dev/null',
          LC_ALL: 'C',
        },
      },
    );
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

test('GitHub worker publishes the real stages and saves the report using the v1 contract', async (t) => {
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
    }),
  );

  assert.equal(stageAtFetch, 'download');
  assert.deepEqual(
    setStage.mock.calls.map((call) => call.arguments[1]),
    ['download', 'inspection', 'analysis', 'saving'],
  );
  assert.equal(stageAtFinish, 'saving');
  const scan = detail();
  assert.equal(scan.state, 'partial', 'fixture contains no npm or pnpm lockfile');
  assert.equal(scan.report?.version, 1);
  assert.equal(scan.report?.trackedFiles, 1);
  assert.equal(Object.hasOwn(scan, 'stage'), false);
  assert.equal(Object.hasOwn(scan.report!, 'stage'), false);
});

test('only unavailable check inputs downgrade section coverage for omitted archive files', async (t) => {
  const files = {
    Dockerfile: 'FROM scratch\nUSER root\n',
    'dist/Dockerfile': 'FROM scratch\nUSER root\n',
    'asset.bin': Buffer.from([0]),
  };
  for (const missedConfig of [false, true]) {
    const { sha, archive } = commitArchive(
      t,
      missedConfig ? { ...files, 'extra/Dockerfile': Buffer.alloc(256 * 1024 + 1, ' ') } : files,
    );
    const reference = parseGitHubCommitUrl(`https://github.com/example/project/commit/${sha}`)!;
    const outcome = await scanGitHubCommit(
      reference,
      { signal: new AbortController().signal },
      async () => archive,
    );
    assert.ok('report' in outcome);
    const { report } = outcome;

    assert.equal(report.trackedFiles, missedConfig ? 4 : 3);
    assert.equal(report.inspectedFiles, 1);
    assert.equal(report.omittedFiles, missedConfig ? 3 : 2);
    assert.deepEqual(report.omissions, {
      nonRegular: 0,
      excludedDirectory: 1,
      unsupportedText: 1,
      perFileLimit: missedConfig ? 1 : 0,
      totalTextLimit: 0,
    });
    for (const bad of [{ excludedDirectory: 2 }, { totalTextLimit: -1 }, { path: 'asset.bin' }]) {
      assert.throws(
        () =>
          parseGitHubScanOutcome(
            {
              report: { ...report, omissions: { ...report.omissions, ...bad } },
            },
            reference.url,
          ),
        /Invalid GitHub scan result/,
      );
    }
    assert.equal(report.configuration.outcome, missedConfig ? 'partial' : 'checked');
    assert.equal(report.configuration.inspectedFiles, 1);
    assert.equal(report.configuration.findings.length, 1);
    assert.equal(report.secrets.outcome, missedConfig ? 'partial' : 'checked');
    assert.equal(report.secrets.inspectedFiles, 1);
    assert.equal(report.secrets.findingsComplete, true);
    assert.equal(report.configuration.findingsComplete, true);
    assert.deepEqual(report.secrets.coverage, {
      inScope: 1,
      outOfScope: 0,
      invalidName: 0,
      tooLarge: 0,
      fileLimit: 0,
      totalBytesLimit: 0,
      unsupportedFormat: 0,
      archiveOmitted: missedConfig ? 1 : 0,
    });
    assert.deepEqual(report.configuration.coverage, {
      inScope: 1,
      outOfScope: 0,
      invalidName: 0,
      tooLarge: 0,
      fileLimit: 0,
      totalBytesLimit: 0,
      unsupportedFormat: 0,
      archiveOmitted: missedConfig ? 1 : 0,
    });
    assert.throws(
      () =>
        parseGitHubScanOutcome(
          {
            report: {
              ...report,
              secrets: {
                ...report.secrets,
                coverage: { ...report.secrets.coverage!, archiveOmitted: report.omittedFiles + 1 },
              },
            },
          },
          reference.url,
        ),
      /Invalid GitHub scan result/,
    );
  }
});

test('fits the report at the byte boundary even when marking findings truncated adds a field', () => {
  const bytes = (report: GitHubSourceReport) => Buffer.byteLength(JSON.stringify({ report }));
  const build = (count: number, firstPathLength: number, complete?: boolean): GitHubSourceReport => ({
    version: 1,
    commitUrl: `https://github.com/example/project/commit/${'a'.repeat(40)}`,
    archiveSha256: 'b'.repeat(64),
    checkedAt: '2026-01-01T00:00:00.000Z',
    trackedFiles: 1,
    inspectedFiles: 1,
    omittedFiles: 0,
    dependencies: { outcome: 'checked', lockfiles: [], packages: [] },
    vulnerabilities: { outcome: 'checked', dbUpdatedAt: '2026-01-01T00:00:00.000Z', findings: [] },
    secrets: {
      outcome: 'checked',
      inspectedFiles: 1,
      findings: Array.from({ length: count }, (_, index) => ({
        ruleId: 'r',
        path: index === 0 ? 'a'.repeat(firstPathLength) : 'b'.repeat(20),
        line: 1,
      })),
      ...(complete === undefined ? {} : { findingsComplete: complete }),
    },
    configuration: { outcome: 'checked', inspectedFiles: 1, findings: [] },
  });
  for (const complete of [true, undefined] as const) {
    const oneRow = build(1, 1, complete);
    const twoRows = build(2, 1, complete);
    const lastRowBytes = bytes(twoRows) - bytes(oneRow);
    const target = GITHUB_REPORT_BYTES + lastRowBytes;
    let low = 1;
    let high = 40_000;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);

      if (bytes(build(middle, 1, complete)) <= target) {
        low = middle;
      } else {
        high = middle - 1;
      }
    }
    const base = bytes(build(low, 1, complete));
    const firstPathLength = target - base + 1;
    assert.ok(firstPathLength > 0 && firstPathLength <= 512, 'tuned first finding path fits');
    const report = build(low, firstPathLength, complete);
    assert.equal(bytes(report), target);
    const reportedFindings = report.secrets.findings.length;
    const fitted = fitGitHubReport(report);
    assert.equal(fitted.secrets.outcome, 'partial');
    assert.equal(fitted.secrets.findingsComplete, false);
    assert.ok(bytes(fitted) <= GITHUB_REPORT_BYTES, 'fitted report respects the byte cap');
    assert.ok(fitted.secrets.findings.length <= reportedFindings - 2);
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
    secrets: {
      outcome: 'checked',
      inspectedFiles: 2,
      findings: [{ ruleId: 'private-key-format', path: null, line: 1 }],
    },
    configuration: {
      outcome: 'checked',
      inspectedFiles: 1,
      findings: [{ ruleId: 'dockerfile-root-user', path: null, line: 2 }],
    },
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
  assert.ok(Buffer.byteLength(JSON.stringify({ report: fitted })) <= GITHUB_REPORT_BYTES);
  assert.deepEqual(parseGitHubScanOutcome({ report: fitted }, report.commitUrl), { report: fitted });
});

test('a late GitHub download cannot progress or finish after cancellation or lease replacement', async (t) => {
  for (const reason of ['cancelled', 'replaced'] as const) {
    await t.test(reason, async (t) => {
      const { ledger, job, detail, reclaim } = setup(t);
      const setStage = t.mock.method(ledger, 'setGitHubScanStage');
      const finish = t.mock.method(ledger, 'finishGitHubScan');
      let release!: (archive: Buffer) => void;
      const download = new Promise<Buffer>((resolve) => {
        release = resolve;
      });
      let downloadSignal: AbortSignal | undefined;
      const work = consumeGitHubScan(ledger, job, { enabled: true }, (reference, options) =>
        scanGitHubCommit(reference, options, (_reference, signal) => {
          downloadSignal = signal;

          return download;
        }),
      );
      assert.equal(detail().stage, 'download');

      if (reason === 'cancelled') {
        assert.equal(ledger.cancelGitHubScan(job.scanId, 'alice'), 'cancelled');
      } else {
        assert.equal(reclaim().attempts, 2);
      }

      release(Buffer.alloc(0));
      await work;
      assert.equal(downloadSignal?.aborted, true);
      assert.deepEqual(
        setStage.mock.calls.map((call) => call.result),
        [true, false],
      );
      assert.equal(finish.mock.callCount(), 0);
      assert.equal(detail().state, reason === 'cancelled' ? 'cancelled' : 'running');
      assert.equal(Object.hasOwn(detail(), 'stage'), false);
    });
  }
});

test('temporary GitHub failure persists its existing code without reporting further source stages', async (t) => {
  const { ledger, job, detail } = setup(t);
  const setStage = t.mock.method(ledger, 'setGitHubScanStage');
  await consumeGitHubScan(ledger, job, { enabled: true }, (reference, options) =>
    scanGitHubCommit(reference, options, async () => {
      throw new GitHubScanError('GITHUB_UNAVAILABLE');
    }),
  );

  assert.deepEqual(
    setStage.mock.calls.map((call) => call.arguments[1]),
    ['download'],
  );
  assert.equal(detail().state, 'failed');
  assert.equal(detail().failureCode, 'GITHUB_UNAVAILABLE');
  assert.equal(Object.hasOwn(detail(), 'stage'), false);
});

test('a transient stage write failure leaves the claim available for normal recovery', async (t) => {
  const { ledger, job, detail, reclaim } = setup(t);
  const writeStage = ledger.setGitHubScanStage.bind(ledger);
  t.mock.method(ledger, 'setGitHubScanStage', (...args: Parameters<typeof writeStage>) => {
    if (args[1] === 'inspection') {
      throw Object.assign(new Error('database busy'), { code: 'SQLITE_BUSY' });
    }

    return writeStage(...args);
  });

  await consumeGitHubScan(ledger, job, { enabled: true }, (reference, options) =>
    scanGitHubCommit(reference, options, async () => Buffer.alloc(0)),
  );

  assert.equal(detail().stage, 'download');
  assert.equal(detail().failureCode, undefined);
  assert.equal(reclaim().attempts, 2);
  assert.equal(Object.hasOwn(detail(), 'stage'), false);
});
