import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { checkIds, type ToolInput } from './contract.js';
import { runTools } from './tools.js';
import { execute, type Execution } from './tools-process.js';
import {
  clamavReport,
  conftestReport,
  cosignReport,
  dockleReport,
  grypeReport,
  hadolintReport,
  syftReport,
  trivyReport,
} from './tools-reports.js';

const marker = 'SECRET_CANARY';
const rawPath = `/home/${marker}/config`;
const pkg = { name: 'libssl3', version: '3.0.2-0ubuntu1.16', type: 'deb' };
const trivy = {
  SchemaVersion: 2,
  ArtifactType: 'container_image',
  Results: [
    {
      Class: 'os-pkgs',
      Packages: [{ Name: marker }],
      Vulnerabilities: [{ VulnerabilityID: 'CVE-2025-12345', Severity: 'CRITICAL', Description: marker }],
    },
    {
      Class: 'secret',
      Target: rawPath,
      Secrets: [{ RuleID: marker, Severity: 'HIGH', Match: marker, Code: { Lines: [{ Content: marker }] } }],
    },
  ],
};
const dockle = {
  summary: { fatal: 0, warn: 1, info: 0, skip: 0, pass: 10 },
  details: [{ code: 'CIS-DI-0001', level: 'WARN', title: marker, alerts: [rawPath] }],
};
const infected = `${rawPath}: ${marker} FOUND\nScanned files: 1\nInfected files: 1\n`;
const success = { namespace: 'main', successes: 3 };
const result = (data: unknown, code = 0): Execution => ({ code, stdout: JSON.stringify(data), stderr: '' });

async function fixture(t: TestContext) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'tools-')));
  const directory = join(root, 'job');
  await mkdir(directory);
  const controller = new AbortController();
  const input: ToolInput = {
    directory,
    archivePath: join(directory, 'image.tar'),
    signaturePath: join(directory, 'image.sig'),
    dockerfilePath: join(directory, 'Dockerfile'),
    signal: controller.signal,
    image: {
      user: `0:${marker}`,
      imageId: marker,
      platform: marker,
      layers: [],
      packages: [pkg],
      healthcheck: false,
      entries: [{ path: rawPath, privateKey: true, mode: 0, type: 'file', size: 2, layer: 0 }],
    },
  };
  const key = join(root, 'operator.pub');
  const settings: NodeJS.ProcessEnv = {
    ARCHIVE_BIN_DIR: root,
    ARCHIVE_TRIVY_CACHE_DIR: join(root, 'trivy-cache'),
    ARCHIVE_GRYPE_DB_DIR: join(root, 'grype-cache'),
    ARCHIVE_CLAMAV_DB_DIR: join(root, 'clam-cache'),
    ARCHIVE_COSIGN_PUBLIC_KEY: key,
    ARCHIVE_CONFTEST_POLICY_DIR: undefined,
    ARCHIVE_TOOL_TIMEOUT_MS: '5000',
    HTTP_PROXY: marker,
    DOCKER_HOST: marker,
    PRIVATE_TOKEN: marker,
  };
  for (const id of checkIds.slice(8)) {
    settings[`ARCHIVE_${id.toUpperCase()}_BIN`] = undefined;
  }
  const previous = { ...process.env };
  function apply(env: NodeJS.ProcessEnv) {
    for (const name of Object.keys(settings)) {
      if (env[name] === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = env[name];
      }
    }
  }

  t.after(async () => {
    apply(previous);
    await rm(root, { recursive: true, force: true });
  });
  apply(settings);
  for (const path of [input.archivePath, input.dockerfilePath!, input.signaturePath!, key]) {
    await writeFile(path, marker);
  }
  async function databases() {
    for (const name of ['trivy-cache/db', 'grype-cache/6', 'clam-cache']) {
      await mkdir(join(root, name), { recursive: true });
    }
    for (const name of [
      'trivy-cache/db/trivy.db',
      'trivy-cache/db/metadata.json',
      'grype-cache/6/vulnerability.db',
      'clam-cache/main.cvd',
      'clam-cache/daily.cld',
    ]) {
      await writeFile(join(root, name), 'db');
    }
  }

  async function binary(name: string, script: string) {
    const source = `#!${process.execPath}
const assert = require('node:assert/strict');
const args = process.argv.slice(2);
const env = process.env;
const arg = flag => args[args.indexOf(flag) + 1];
assert(!env.PRIVATE_TOKEN && !env.HTTP_PROXY && !env.DOCKER_HOST && !env.ARCHIVE_BIN_DIR);
assert.equal(env.HOME, process.cwd());
assert.equal(env.TMPDIR, process.cwd());
${script}`;
    await writeFile(join(root, name), source, { mode: 0o700 });
  }

  return { root, input, key, databases, binary, controller };
}

test('eight offline CLI adapters: explicit inputs, isolated environment and normalized output', async (t) => {
  const { root, input, key, databases, binary } = await fixture(t);
  await databases();
  const archive = JSON.stringify(input.archivePath);
  await binary(
    'trivy',
    `
    assert.equal(arg('--input'), ${archive});
    assert.equal(arg('--scanners'), 'vuln,secret');
    for (const flag of ['--offline-scan', '--skip-db-update', '--skip-java-db-update', '--skip-check-update', '--disable-telemetry']) assert(args.includes(flag));
    console.error('${marker}');
    console.log(${JSON.stringify(JSON.stringify(trivy))});`,
  );
  const grype = {
    matches: [{ vulnerability: { id: marker, severity: 'High' }, artifact: { name: marker } }],
  };
  await binary(
    'grype',
    `
    assert.equal(args[0], 'docker-archive:' + ${archive});
    assert.equal(env.GRYPE_DB_AUTO_UPDATE, 'false');
    assert.equal(env.GRYPE_CHECK_FOR_APP_UPDATE, 'false');
    assert.equal(env.GRYPE_EXTERNAL_SOURCES_ENABLE, 'false');
    assert.equal(env.GRYPE_DB_CACHE_DIR, ${JSON.stringify(join(root, 'grype-cache'))});
    console.log(${JSON.stringify(JSON.stringify(grype))});`,
  );
  const syft = { artifacts: [{ ...pkg, locations: [{ path: rawPath }], metadata: marker }, pkg] };
  await binary(
    'syft',
    `
    if (args[0].startsWith('docker-archive:')) process.exit(1);
    assert.equal(args[0], 'oci-archive:' + ${archive});
    assert.equal(env.SYFT_CHECK_FOR_APP_UPDATE, 'false');
    assert.equal(env.SYFT_JAVA_USE_NETWORK, 'false');
    console.log(${JSON.stringify(JSON.stringify(syft))});`,
  );
  await binary(
    'hadolint',
    `
    assert.equal(args.at(-1), ${JSON.stringify(input.dockerfilePath)});
    console.log(JSON.stringify([{level:'warning', code:'DL3003', file:'${rawPath}', message:'${marker}'}]));
    process.exitCode = 1;`,
  );
  await binary(
    'dockle',
    `
    assert.equal(arg('--input'), ${archive});
    console.log(${JSON.stringify(JSON.stringify(dockle))});`,
  );
  await binary(
    'clamscan',
    `
    assert.equal(args.at(-1), ${archive});
    assert(args.includes('--alert-exceeds-max=yes'));
    assert(args.includes(${JSON.stringify(`--database=${join(root, 'clam-cache')}`)}));
    console.log(${JSON.stringify(infected)});
    process.exitCode = 1;`,
  );
  await binary(
    'cosign',
    `
    assert.equal(args[0], 'verify-blob');
    assert(args.includes('--offline') && args.includes('--insecure-ignore-tlog=true'));
    assert.equal(arg('--key'), ${JSON.stringify(key)});
    assert.equal(arg('--signature'), ${JSON.stringify(input.signaturePath)});
    assert.equal(args.at(-1), ${archive});
    console.error('Verified OK');`,
  );
  await binary(
    'conftest',
    `
    assert.equal(args.at(-1), '-');
    assert(arg('--policy').endsWith('/conftest-policy/archive.rego'));
    const metadata = JSON.parse(require('node:fs').readFileSync(0,'utf8'));
    assert.deepEqual(metadata, {root:true,healthcheck:false,private_key:true});
    console.log(JSON.stringify([{namespace:'main',successes:0,filename:'${rawPath}',
      failures:[{msg:'root'},{msg:'private_key'}],warnings:[{msg:'no_healthcheck'}]}]));
    process.exitCode = 1;`,
  );
  const output = await runTools(input);
  assert.deepEqual(
    output.checks.map((row) => row.id),
    checkIds.slice(8),
  );
  assert.deepEqual(
    output.checks.map((row) => row.state),
    ['findings', 'findings', 'passed', 'findings', 'findings', 'findings', 'passed', 'findings'],
  );
  assert.deepEqual(output.packages, [pkg]);
  assert.deepEqual(
    output.checks[0].findings.map((row) => row.severity),
    ['critical', 'high'],
  );
  assert.equal(output.checks.at(-1)?.total, 3);
  assert.doesNotMatch(JSON.stringify(output), /SECRET_CANARY|\/|Verified OK|FOUND/);
  assert.deepEqual((await readdir(input.directory)).sort(), ['Dockerfile', 'image.sig', 'image.tar']);
});

test('reports include safe package references, Dockerfile line numbers and specific coverage limits', () => {
  const vulnerability = { id: 'CVE-2026-1234', severity: 'high' };
  const matches = [pkg, { ...pkg, name: rawPath }, { ...pkg, version: marker }].map((artifact) => ({
    artifact,
    vulnerability,
  }));
  const report = grypeReport(result({ matches }));
  assert.equal(report.findings[0].detail, `${pkg.name} · ${pkg.version}`);
  assert.doesNotMatch(JSON.stringify(report), /SECRET_CANARY|\/home/);
  const lint = hadolintReport(result([{ level: 'warning', code: 'DL3003', line: 12, message: marker }]));
  assert.equal(lint.findings[0].detail, 'Строка 12');
  assert.match(
    trivyReport({ ...result(trivy), stderr: 'WARN This OS version is no longer supported' }, true).summary,
    /Поддержка ОС/,
  );
  assert.match(
    clamavReport({
      code: 0,
      stdout: 'Scanned files: 1\nInfected files: 0\n',
      stderr: 'The virus database is older than 7 days!',
    }).summary,
    /семи дней/,
  );
});

test('clean native reports and skipped checks have distinct states', () => {
  assert.equal(
    trivyReport(result({ ...trivy, Results: [{ Class: 'os-pkgs', Packages: [{ Name: 'libc' }] }] }), true)
      .state,
    'passed',
  );
  assert.equal(trivyReport(result({ ...trivy, Results: [] }), true).state, 'partial');
  assert.equal(grypeReport(result({ matches: [] })).state, 'passed');
  assert.equal(syftReport(result({ artifacts: [] })).checks[0].state, 'partial');
  assert.equal(hadolintReport(result([])).state, 'passed');
  const summary = { fatal: 0, warn: 0, info: 0, skip: 0, pass: 5 };
  assert.equal(dockleReport(result({ summary, details: [] })).state, 'passed');
  assert.equal(dockleReport(result({ summary: { ...summary, skip: 1 }, details: [] })).state, 'partial');
  assert.equal(
    clamavReport({ code: 0, stdout: 'Scanned files: 1\nInfected files: 0\n', stderr: '' }).state,
    'passed',
  );
  assert.equal(
    clamavReport({
      code: 1,
      stdout: infected.replace(`${marker} FOUND`, 'Heuristics.Limits.Exceeded FOUND'),
      stderr: '',
    }).state,
    'partial',
  );
  assert.equal(conftestReport(result([success])).state, 'passed');
});

test('malformed, incomplete and contradictory reports cannot pass', () => {
  const failures = [
    () => trivyReport(result({ SchemaVersion: 2 }), true),
    () => trivyReport(result({ ...trivy, Results: [{ Class: 'secret', Secrets: [{}] }] }), true),
    () => grypeReport(result({ matches: [{}] })),
    () => grypeReport(result({ matches: [], error: marker })),
    () =>
      grypeReport(result({ matches: [], descriptor: { name: 'grype', db: { status: { valid: false } } } })),
    () => grypeReport(result({ matches: [] }, 2)),
    () => syftReport(result({ artifacts: [{ ...pkg, version: 42 }] })),
    () => syftReport(result({ artifacts: null })),
    () => syftReport(result({ artifacts: [pkg], source: { type: 'file' } })),
    () => hadolintReport(result([], 1)),
    () => hadolintReport(result([{ code: marker, level: 'error' }])),
    () => dockleReport(result({ ...dockle, details: [] })),
    () => clamavReport({ code: 0, stdout: infected, stderr: marker }),
    () => clamavReport({ code: 2, stdout: '', stderr: marker }),
    () => clamavReport({ code: 0, stdout: 'Scanned files: 0\nInfected files: 0', stderr: '' }),
    () => cosignReport({ code: 0, stdout: '', stderr: '' }),
    () => cosignReport({ code: 1, stdout: '', stderr: 'Verified OK' }),
    () => conftestReport(result([{ ...success, successes: 0 }])),
    () => conftestReport(result([{ ...success, successes: 1 }])),
    () => conftestReport(result([{ ...success, failures: [{ msg: marker }] }], 1)),
    () => conftestReport(result([success], 1)),
  ];
  for (const parse of failures) {
    assert.throws(parse, /некорректный|ошибкой|подтвердить/);
  }
});

test('findings and inventory are bounded, sorted and filtered', () => {
  const matches = Array.from({ length: 60 }, () => ({ vulnerability: { id: marker, severity: 'Low' } }));
  matches.push({ vulnerability: { id: 'CVE-2024-1234', severity: 'Critical' } });
  const report = grypeReport(result({ matches }));
  assert.equal(report.total, 61);
  assert.equal(report.findings.length, 50);
  assert.equal(report.findings[0].severity, 'critical');
  const artifacts = [
    { ...pkg, name: marker },
    { ...pkg, name: rawPath },
    { ...pkg, version: rawPath },
    { ...pkg, type: marker },
    { ...pkg, name: 'ghp_abc123' },
    { ...pkg, version: '1.2\n' },
    ...Array.from({ length: 1002 }, (_, index) => ({ ...pkg, name: `lib-${index}` })),
  ];
  const output = syftReport(result({ artifacts }));
  assert.equal(output.checks[0].state, 'partial');
  assert.equal(output.packages.length, 1000);
  assert.equal(output.packages[0].name, 'lib-0');
  assert.doesNotMatch(JSON.stringify(output), /SECRET_CANARY|ghp_|\/|\\n/);
});

test('absent databases, inputs and binaries do not produce clean checks', async (t) => {
  const { input, binary } = await fixture(t);
  await binary(
    'trivy',
    `
    assert.equal(arg('--scanners'), 'secret');
    console.log(JSON.stringify({SchemaVersion: 2, ArtifactType: 'container_image'}));`,
  );
  await binary('syft', `console.log('${marker}');`);
  const output = await runTools({ ...input, signaturePath: undefined, dockerfilePath: undefined });
  assert.deepEqual(
    output.checks.map((row) => row.state),
    [
      'partial',
      'unavailable',
      'failed',
      'unavailable',
      'unavailable',
      'unavailable',
      'unavailable',
      'unavailable',
    ],
  );
  assert.doesNotMatch(JSON.stringify(output), /SECRET_CANARY|\//);
});

test('rejects operator paths in the upload, relative settings and symlinked uploads', async (t) => {
  const { input, binary, key } = await fixture(t);
  process.env.ARCHIVE_COSIGN_PUBLIC_KEY = input.signaturePath;
  process.env.ARCHIVE_TRIVY_BIN = 'trivy';
  await binary('cosign', `console.log('Verified OK')`);
  await binary('hadolint', `console.log('[]')`);
  const link = join(input.directory, 'link');
  await symlink(key, link);
  const output = await runTools({ ...input, dockerfilePath: link });
  assert.equal(output.checks.find((row) => row.id === 'hadolint')?.state, 'failed');
  assert.equal(output.checks.find((row) => row.id === 'cosign')?.state, 'unavailable');
  assert(output.checks.every((row) => row.state !== 'passed'));
});

test('missing Java database limits Trivy coverage without discarding findings', async (t) => {
  const { root, input, databases, binary } = await fixture(t);
  await databases();
  await binary('local-trivy', `console.log(${JSON.stringify(JSON.stringify(trivy))});`);
  process.env.ARCHIVE_TRIVY_BIN = join(root, 'local-trivy');
  input.image.entries[0].path = `${rawPath}.jar`;
  const output = await runTools(input);
  assert.equal(output.checks[0].state, 'partial');
  assert.equal(output.checks[0].total, 2);
  assert.match(output.checks[0].summary, /Java/);
  assert.doesNotMatch(JSON.stringify(output), /SECRET_CANARY|\//);
});

test('output limits, timeout and cancellation stop the scanner and remove scratch data', async (t) => {
  const { binary, input, controller } = await fixture(t);
  await binary('syft', `process.stdout.write('a'.repeat(9 * 1024 * 1024));`);
  await assert.rejects(execute(input, 'syft', []), /размера/);
  await binary('grype', `process.stderr.write('a'.repeat(70000));`);
  await assert.rejects(execute(input, 'grype', []), /диагностического/);
  await binary('hadolint', `process.stdout.write(Buffer.from([0xff]));`);
  await assert.rejects(execute(input, 'hadolint', []), /кодировка/);
  process.env.ARCHIVE_TOOL_TIMEOUT_MS = '150';
  await binary('trivy', `setInterval(() => {}, 1000);`);
  await assert.rejects(execute(input, 'trivy', []), /истекло/);
  process.env.ARCHIVE_TOOL_TIMEOUT_MS = '5000';
  const pending = runTools(input);
  setTimeout(() => controller.abort(new Error(marker)), 100);
  const output = await pending;
  assert.equal(output.checks.length, 8);
  assert(output.checks.every((row) => row.state === 'failed' && row.summary === 'Проверка остановлена.'));
  assert.deepEqual((await readdir(input.directory)).sort(), ['Dockerfile', 'image.sig', 'image.tar']);
});
