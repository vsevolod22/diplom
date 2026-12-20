import assert from 'node:assert/strict';
import { spawn, type ChildProcess, type SpawnOptions } from 'node:child_process';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { readFileSync, readdirSync, readlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { link, lstat, mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { LEGACY_DB_POLICY } from '../worker/cve-db-policy.mjs';
import { inspectGitHubDependencies } from './github-dependency-checks.js';
import { GITHUB_PACKAGE_LIMIT, parseGitHubScanOutcome } from './github-report.js';

type Options = Parameters<typeof inspectGitHubDependencies>[1];
type Invocation = {
  binary: string;
  mode: 'version' | 'sbom' | 'vuln';
  cwd: string;
  files: string[];
  args: string[];
  options: SpawnOptions;
};

const source = (path: string) => ({ path, bytes: Buffer.from('synthetic lock fixture') });
const failedVuln = { outcome: 'failed', dbUpdatedAt: null, findings: [] };
const signal = () => new AbortController().signal;
const packageName = '@example/widget';
const version = '1.2.3';

const resultTypes: Record<string, string> = {
  'package-lock.json': 'npm',
  'pnpm-lock.yaml': 'pnpm',
  'yarn.lock': 'yarn',
  'bun.lock': 'bun',
};
const lockedPackage = {
  Name: packageName,
  Version: version,
  Identifier: { PURL: 'pkg:npm/%40example/widget@1.2.3' },
};

const finding = {
  VulnerabilityID: 'ghsa-ABCD-EFGH-1234',
  PkgName: packageName,
  InstalledVersion: version,
  FixedVersion: '1.2.4',
  Severity: 'high',
  Description: 'SYNTHETIC SCANNER DESCRIPTION',
};

function scanReport(call: Invocation, vulnerabilities?: unknown[]) {
  return {
    SchemaVersion: 2,
    ArtifactType: 'filesystem',
    ArtifactName: call.cwd,
    Results: [
      {
        Class: 'lang-pkgs',
        Type: resultTypes[call.files[0]],
        Target: call.files[0],
        Packages: [lockedPackage],
        Vulnerabilities: vulnerabilities,
      },
    ],
  };
}

function reportForMode(call: Invocation) {
  return scanReport(call, call.mode === 'vuln' ? [finding] : undefined);
}

const writeOutput = (call: Invocation, text: string) =>
  spawn(process.execPath, ['-e', 'process.stdout.write(process.argv[1])', text], call.options);

function scanner(run?: (call: Invocation) => ChildProcess) {
  const calls: Invocation[] = [];
  const launch = (binary: string, args: string[], options: SpawnOptions) => {
    const cwd = String(options.cwd);
    const mode = args[0] === '--version' ? 'version' : args.includes('vuln') ? 'vuln' : 'sbom';
    const call: Invocation = { binary, mode, cwd, files: readdirSync(cwd), args, options };
    calls.push(call);

    if (run) {
      return run(call);
    }

    if (mode === 'version') {
      return writeOutput(call, 'Version: 0.69.3\n');
    }

    return writeOutput(call, JSON.stringify(reportForMode(call)));
  };

  return { calls, launch };
}

async function signedDb(t: TestContext, ageInDays: number) {
  const fixture = await realpath(await mkdtemp(join(tmpdir(), 'github-deps-db-test-')));
  t.after(() => rm(fixture, { recursive: true, force: true }));
  const releaseDir = join(fixture, 'release');
  const cacheDir = join(fixture, 'cache');
  await Promise.all([
    mkdir(join(releaseDir, 'db'), { recursive: true }),
    mkdir(join(cacheDir, 'db'), { recursive: true }),
  ]);
  const now = Date.now() - ageInDays * 86400_000;
  const metadata = {
    Version: 2,
    UpdatedAt: new Date(now - 60_000).toISOString(),
    DownloadedAt: new Date(now - 30_000).toISOString(),
    NextUpdate: new Date(now + 86400_000).toISOString(),
  };
  const metadataBytes = Buffer.from(JSON.stringify(metadata));
  const artifact = Buffer.from('synthetic bundle for preflight only');
  const database = Buffer.from('synthetic database for preflight only');
  const manifestDigest = `sha256:${'a'.repeat(64)}`;
  const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
  const descriptor = {
    envelopeVersion: 1,
    signer: 'test-operator',
    source: `ghcr.io/aquasecurity/trivy-db@${manifestDigest}`,
    schemaVersion: 2,
    artifactSha256: hash(artifact),
    metadataSha256: hash(metadataBytes),
    dbSha256: hash(database),
    manifestDigest,
    updatedAt: metadata.UpdatedAt,
    downloadedAt: metadata.DownloadedAt,
    nextUpdate: metadata.NextUpdate,
  };
  const descriptorBytes = Buffer.from(JSON.stringify(descriptor));
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  await Promise.all([
    writeFile(join(releaseDir, 'descriptor.json'), descriptorBytes),
    writeFile(join(releaseDir, 'descriptor.sig'), sign(null, descriptorBytes, privateKey)),
    writeFile(join(releaseDir, 'bundle.bin'), artifact),
    writeFile(join(releaseDir, 'db', 'metadata.json'), metadataBytes),
    writeFile(join(releaseDir, 'db', 'trivy.db'), database),
  ]);
  // Match device and inode as a read-only bind mount would in deployment.
  for (const name of ['metadata.json', 'trivy.db']) {
    await link(join(releaseDir, 'db', name), join(cacheDir, 'db', name));
  }
  const options: NonNullable<Options['vuln']> = {
    releaseDir,
    cacheDir,
    policy: LEGACY_DB_POLICY,
    trust: {
      trustedPublicKeyPem: publicKey.export({ type: 'spki', format: 'pem' }).toString(),
      expectedSigner: descriptor.signer,
      expectedSource: descriptor.source,
      expectedSchemaVersion: 2,
      expectedArtifactSha256: descriptor.artifactSha256,
      expectedManifestDigest: manifestDigest,
    },
  };

  return { options, updatedAt: descriptor.updatedAt };
}

test('stages only fixed lockfiles and binds normalized inventory and advisories to each original manifest', async (t) => {
  const db = await signedDb(t, 3); // Usable by current policy; too old for the legacy policy.
  const files = [
    'packages/app/package-lock.json',
    'other/pnpm-lock.yaml',
    'workspace/yarn.lock',
    'scripts/bun.lock',
  ];
  const mounted: string[] = [];
  const fake = scanner((call) => {
    if (call.mode === 'version') {
      return writeOutput(call, 'Version: 0.69.3\n');
    }

    if (call.mode === 'vuln') {
      const cache = call.args[call.args.indexOf('--cache-dir') + 1];
      mounted.push(readlinkSync(join(cache, 'db')));

      if (call.files.includes('bun.lock')) {
        return writeOutput(
          call,
          JSON.stringify(scanReport(call, [{ ...finding, FixedVersion: '2.0.0, 1.2.4' }])),
        );
      }
    }

    return writeOutput(call, JSON.stringify(reportForMode(call)));
  });
  const result = await inspectGitHubDependencies(
    [...files.map(source), ...['.npmrc', '.env', 'trivy.yaml', 'package.json', '.trivyignore'].map(source)],
    { signal: signal(), vuln: db.options },
    fake,
  );
  assert.deepEqual(result, {
    dependencies: {
      outcome: 'checked',
      lockfiles: files,
      packages: files.map((manifest) => ({ manifest, name: packageName, version })),
    },
    vulnerabilities: {
      outcome: 'checked',
      dbUpdatedAt: db.updatedAt,
      findings: files.map((manifest) => ({
        manifest,
        id: 'GHSA-abcd-efgh-1234',
        packageName,
        installedVersion: version,
        ...(manifest === 'scripts/bun.lock'
          ? { fixedVersion: null, fixedVersions: ['1.2.4', '2.0.0'] }
          : { fixedVersion: '1.2.4' }),
        severity: 'HIGH',
        summary: 'SYNTHETIC SCANNER DESCRIPTION',
      })),
    },
  });
  const commitUrl = `https://github.com/example/repo/commit/${'a'.repeat(40)}`;
  const report = {
    version: 1,
    commitUrl,
    archiveSha256: 'b'.repeat(64),
    checkedAt: new Date().toISOString(),
    trackedFiles: 9,
    inspectedFiles: 9,
    omittedFiles: 0,
    ...result,
    secrets: { outcome: 'checked', inspectedFiles: 9, findings: [] },
    configuration: { outcome: 'unsupported', inspectedFiles: 0, findings: [] },
  };
  assert.deepEqual(parseGitHubScanOutcome({ report }, commitUrl), { report });
  assert.deepEqual(mounted, Array(files.length).fill(join(db.options.cacheDir, 'db')));
  const [versionCall, ...scans] = fake.calls;
  assert.deepEqual(versionCall.args, ['--version']);
  const stagedFiles = [['package-lock.json'], ['pnpm-lock.yaml'], ['yarn.lock'], ['bun.lock']];
  assert.deepEqual(
    scans.map((call) => call.files),
    [...stagedFiles, ...stagedFiles],
  );
  assert.notEqual(scans[0].cwd, scans[1].cwd);
  for (const call of scans) {
    assert.equal(call.binary, '/usr/local/bin/trivy');
    assert.equal(call.args[0], 'fs');
    assert.equal(call.args.at(-1), call.cwd);
    for (const flag of [
      '--offline-scan',
      '--skip-db-update',
      '--skip-java-db-update',
      '--disable-telemetry',
      '--skip-version-check',
      '--include-dev-deps',
      '--list-all-pkgs',
    ]) {
      assert.ok(call.args.includes(flag));
    }
    assert.equal(call.args[call.args.indexOf('--scanners') + 1], call.mode === 'vuln' ? 'vuln' : '');
    assert.equal(call.args[call.args.indexOf('--format') + 1], 'json');
    assert.equal(call.args[call.args.indexOf('--ignorefile') + 1], '/dev/null');
    assert.deepEqual(call.options.env, {
      PATH: '/usr/local/bin:/usr/bin:/bin',
      HOME: versionCall.cwd,
      TMPDIR: versionCall.cwd,
    });
    assert.deepEqual(call.options.stdio, ['ignore', 'pipe', 'ignore']);
    assert.equal(call.options.shell, false);
  }
  await assert.rejects(lstat(versionCall.cwd), { code: 'ENOENT' });
});

test('advisory impact prefers sanitized Title and falls back to a bounded Description excerpt', async (t) => {
  const db = await signedDb(t, 0);
  const fake = scanner((call) => {
    if (call.mode === 'version') {
      return writeOutput(call, 'Version: 0.69.3\n');
    }

    if (call.mode === 'sbom') {
      return writeOutput(call, JSON.stringify(scanReport(call)));
    }

    return writeOutput(
      call,
      JSON.stringify(
        scanReport(call, [
          {
            ...finding,
            VulnerabilityID: 'CVE-2025-7777',
            Title: '  Impact https://example.test \u0000 text  ',
            Description: 'fallback must not win',
          },
          {
            ...finding,
            VulnerabilityID: 'CVE-2025-7778',
            Title: undefined,
            Description: 'Fallback impact summary. '.repeat(40),
          },
        ]),
      ),
    );
  });
  const result = await inspectGitHubDependencies(
    [source('package-lock.json')],
    { signal: signal(), vuln: db.options },
    fake,
  );
  assert.equal(result.vulnerabilities.outcome, 'checked');
  assert.equal(result.vulnerabilities.findings[0].summary, 'Impact text');
  assert.match(result.vulnerabilities.findings[1].summary ?? '', /^Fallback impact summary\./);
  assert.ok((result.vulnerabilities.findings[1].summary?.length ?? 0) <= 400);
});

test('missing, expired or unbound DBs do not prevent an independent inventory', async (t) => {
  const expired = await signedDb(t, 15);
  const unbound = await signedDb(t, 0);
  const cacheFile = join(unbound.options.cacheDir, 'db', 'trivy.db');
  const bytes = readFileSync(cacheFile);
  unlinkSync(cacheFile);
  writeFileSync(cacheFile, bytes);
  for (const vuln of [undefined, expired.options, unbound.options]) {
    const fake = scanner();
    const result = await inspectGitHubDependencies(
      [source('package-lock.json')],
      { signal: signal(), vuln },
      fake,
    );
    assert.equal(result.dependencies.outcome, 'checked');
    assert.equal(result.dependencies.packages.length, 1);
    assert.deepEqual(result.vulnerabilities, failedVuln);
    assert.deepEqual(
      fake.calls.map((call) => call.mode),
      ['version', 'sbom'],
    );
  }
});

test('discards vulnerability results if the worker cache changes during scanning', async (t) => {
  const db = await signedDb(t, 0);
  const fake = scanner((call) => {
    if (call.mode === 'version') {
      return writeOutput(call, 'Version: 0.69.3\n');
    }

    if (call.mode === 'sbom') {
      return writeOutput(call, JSON.stringify(scanReport(call)));
    }

    const cacheFile = join(db.options.cacheDir, 'db', 'trivy.db');
    const bytes = readFileSync(cacheFile);
    unlinkSync(cacheFile);
    writeFileSync(cacheFile, bytes);

    return writeOutput(call, JSON.stringify(scanReport(call, [finding])));
  });
  const result = await inspectGitHubDependencies(
    [source('pnpm-lock.yaml')],
    { signal: signal(), vuln: db.options },
    fake,
  );
  assert.equal(result.dependencies.outcome, 'checked');
  assert.equal(fake.calls.at(-1)?.mode, 'vuln');
  assert.deepEqual(result.vulnerabilities, failedVuln);
});

test('does not publish findings from an unbound scanner artifact or another lockfile', async (t) => {
  const db = await signedDb(t, 0);
  for (const wrongField of ['artifact', 'target', 'type']) {
    const fake = scanner((call) => {
      if (call.mode === 'version') {
        return writeOutput(call, 'Version: 0.69.3\n');
      }

      const document = reportForMode(call);

      if (wrongField === 'artifact') {
        document.ArtifactName += '-different';
      } else if (wrongField === 'target') {
        document.Results[0].Target = '../yarn.lock';
      } else {
        document.Results[0].Type = 'npm';
      }

      return writeOutput(call, JSON.stringify(document));
    });
    const result = await inspectGitHubDependencies(
      [source('yarn.lock')],
      { signal: signal(), vuln: db.options },
      fake,
    );
    assert.deepEqual(result.dependencies, {
      outcome: 'failed',
      lockfiles: ['yarn.lock'],
      packages: [],
    });
    assert.deepEqual(result.vulnerabilities, failedVuln);
  }
});

test('unsafe rows yield partial results with only representable evidence', async (t) => {
  const db = await signedDb(t, 0);
  const fake = scanner((call) => {
    if (call.mode === 'version') {
      return writeOutput(call, 'Version: 0.69.3\n');
    }

    if (call.mode === 'sbom') {
      const document = scanReport(call);
      document.Results[0].Packages = [
        ...document.Results[0].Packages,
        { ...lockedPackage, Identifier: { PURL: 'pkg:npm/different@1.2.3' } },
      ];

      return writeOutput(call, JSON.stringify(document));
    }

    return writeOutput(
      call,
      JSON.stringify(
        scanReport(call, [
          {
            ...finding,
            VulnerabilityID: 'cve-2025-1234',
            FixedVersion: '1.2.4, >=2.0.0',
            Severity: 'unsupported',
          },
          { ...finding, PkgName: 'not-in-lock' },
        ]),
      ),
    );
  });
  const result = await inspectGitHubDependencies(
    [source('apps/package-lock.json')],
    { signal: signal(), vuln: db.options },
    fake,
  );
  assert.deepEqual(result.dependencies, {
    outcome: 'partial',
    lockfiles: ['apps/package-lock.json'],
    packages: [{ manifest: 'apps/package-lock.json', name: packageName, version }],
  });
  assert.deepEqual(result.vulnerabilities, {
    outcome: 'partial',
    dbUpdatedAt: db.updatedAt,
    findings: [
      {
        manifest: 'apps/package-lock.json',
        id: 'CVE-2025-1234',
        packageName,
        installedVersion: version,
        fixedVersion: null,
        severity: 'UNKNOWN',
        summary: 'SYNTHETIC SCANNER DESCRIPTION',
      },
    ],
  });
  assert.equal(fake.calls.length, 3);
});

test('unscannable formats and unsafe paths make coverage partial without staging their bytes', async (t) => {
  const db = await signedDb(t, 0);
  for (const skippedPath of ['npm-shrinkwrap.json', 'bun.lockb', '../bun.lock']) {
    const fake = scanner();
    const files = ['apps/yarn.lock', skippedPath].map(source);
    const result = await inspectGitHubDependencies(files, { signal: signal(), vuln: db.options }, fake);
    assert.deepEqual(result.dependencies.lockfiles, ['apps/yarn.lock']);
    assert.equal(result.dependencies.outcome, 'partial');
    assert.equal(result.dependencies.packages.length, 1);
    assert.equal(result.vulnerabilities.outcome, 'partial');
    assert.equal(result.vulnerabilities.findings.length, 1);
    assert.deepEqual(
      fake.calls.slice(1).map((call) => call.files),
      [['yarn.lock'], ['yarn.lock']],
    );
  }
});

test('Yarn aliases and non-registry dependencies never produce false checked results', async () => {
  const stanzas = [
    '"renamed@npm:original@1.2.3":',
    '"widget@npm:^1.0", "renamed@npm:original@1.2.3":',
    '"local-widget@file:./module":',
    '"patched-widget@patch:widget@npm%3A1.2.3#./patch":',
    '"git-widget@example/widget":',
    '"other-workspace@workspace:packages/widget":',
  ];
  for (const stanza of stanzas) {
    const fake = scanner();
    const yarn = {
      path: 'yarn.lock',
      bytes: Buffer.from(`"ordinary@npm:1.2.3":\n  version: 1.2.3\n\n${stanza}\n`),
    };
    const result = await inspectGitHubDependencies([yarn], { signal: signal() }, fake);
    assert.equal(result.dependencies.outcome, 'unsupported', stanza);
    assert.equal(result.vulnerabilities.outcome, 'unsupported', stanza);
    assert.equal(fake.calls.length, 0, stanza);
  }
});

test('a successful process with no evidence of the lockfile is never a clean scan', async (t) => {
  const db = await signedDb(t, 0);
  const fake = scanner((call) => {
    if (call.mode === 'version') {
      return writeOutput(call, 'Version: 0.69.3\n');
    }

    return writeOutput(call, JSON.stringify({ ...scanReport(call), Results: [] }));
  });
  const result = await inspectGitHubDependencies(
    [source('bun.lock')],
    { signal: signal(), vuln: db.options },
    fake,
  );
  assert.deepEqual(result.dependencies, { outcome: 'partial', lockfiles: ['bun.lock'], packages: [] });
  assert.deepEqual(result.vulnerabilities, { outcome: 'partial', dbUpdatedAt: db.updatedAt, findings: [] });
});

test('empty unsupported input avoids starting Trivy and the wrong version cannot scan', async () => {
  const unsupported = scanner();
  const result = await inspectGitHubDependencies(
    ['package.json', 'npm-shrinkwrap.json', 'bun.lockb'].map(source),
    { signal: signal() },
    unsupported,
  );
  assert.equal(result.dependencies.outcome, 'unsupported');
  assert.equal(result.vulnerabilities.outcome, 'unsupported');
  assert.equal(unsupported.calls.length, 0);
  const wrongVersion = scanner((call) => writeOutput(call, 'Version: 0.69.2\n'));
  const rejected = await inspectGitHubDependencies(
    [source('package-lock.json')],
    { signal: signal() },
    wrongVersion,
  );
  assert.equal(rejected.dependencies.outcome, 'failed');
  assert.deepEqual(
    wrongVersion.calls.map((call) => call.mode),
    ['version'],
  );
  await assert.rejects(lstat(wrongVersion.calls[0].cwd), { code: 'ENOENT' });
});

test('both report row truncation and subprocess output limits prevent checked results', async () => {
  for (const overflow of ['rows', 'stdout']) {
    const fake = scanner((call) => {
      if (call.mode === 'version') {
        return writeOutput(call, 'Version: 0.69.3\n');
      }

      const program =
        overflow === 'rows'
          ? `const document = JSON.parse(process.argv[1]);
          const packages = document.Results[0].Packages;
          packages.length = 0;
          for (let i = 0; i <= ${GITHUB_PACKAGE_LIMIT}; i++) {
            packages.push({ Name: 'widget-' + i, Version: '1.2.3',
              Identifier: { PURL: 'pkg:npm/widget-' + i + '@1.2.3' } });
          }
          process.stdout.write(JSON.stringify(document));`
          : 'process.stdout.write("x".repeat(8_000_001));';

      return spawn(process.execPath, ['-e', program, JSON.stringify(scanReport(call))], call.options);
    });
    const result = await inspectGitHubDependencies([source('package-lock.json')], { signal: signal() }, fake);
    assert.equal(result.dependencies.outcome, 'partial');
    assert.equal(result.dependencies.packages.length, overflow === 'rows' ? GITHUB_PACKAGE_LIMIT : 0);
    await assert.rejects(lstat(fake.calls[0].cwd), { code: 'ENOENT' });
  }
});

test('subprocess timeout and caller cancellation kill the process before deleting scratch', async () => {
  for (const cause of ['timeout', 'cancel']) {
    const controller = new AbortController();
    let active: ChildProcess | undefined;
    const fake = scanner((call) => {
      if (call.mode === 'version') {
        return writeOutput(call, 'Version: 0.69.3\n');
      }

      const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], call.options);
      active = child;

      if (cause === 'cancel') {
        queueMicrotask(() => controller.abort());
      }

      return child;
    });
    const result = await inspectGitHubDependencies(
      [source('package-lock.json')],
      { signal: controller.signal },
      {
        ...fake,
        scanTimeoutMs: 100,
      },
    );
    assert.equal(active?.signalCode, 'SIGKILL');
    assert.equal(result.dependencies.outcome, 'failed');
    await assert.rejects(lstat(fake.calls[0].cwd), { code: 'ENOENT' });
  }
});
