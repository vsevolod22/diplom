// Offline: AST copies + real crypto over owned synthetic public files + fake Docker. No live worker/network.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as fsp from 'node:fs/promises';
import * as crypto from 'node:crypto';
import * as path from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import vm from 'node:vm';
import ts from 'typescript';
import * as policy from '../server/api/src/worker/cve-db-policy.mjs';
import {
  EXACT_FORWARD_AF1327 as INCIDENT,
  FORWARD_AF1327_PREFIX,
  FORWARD_AF1327_CHILD,
  qualifyForwardAf1327Journal,
} from './deploy-forward-af1327.mjs';
import { AF1327_DIAGNOSTIC_ENDPOINT } from './deploy-af1327-diagnose.mjs';
import {
  BUNDLE_SOURCE_SHA256,
  instrumentBundleSource,
  buildBundleProgram,
  decodeBundleObservation,
  parseBundleObserver,
  bundleObserverMain,
  observeAf1327Bundle,
  bundleObserverDocker,
  assertBundleObserverCommand,
  bundleWorkerProgram,
  bundleObserverDiagnostic,
} from './deploy-af1327-bundle-observe.mjs';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url))),
  sha = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const source = fs.readFileSync(path.join(ROOT, 'server/api/src/worker/vuln-db-bundle.ts'), 'utf8');
const patched = instrumentBundleSource(source),
  plain = (value) => JSON.parse(JSON.stringify(value));
const stamp = (s) => [s.dev, s.ino, s.uid, s.mode, s.nlink, s.size, s.mtimeMs, s.ctimeMs];

function signed(t, ageDays = 0) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'af1327-bundle-public-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'opt/release/db'), { recursive: true, mode: 0o700 });
  const artifact = Buffer.from('SYNTHETIC SIGNED ARTIFACT; NOT A TRIVY DB'),
    db = Buffer.from('SYNTHETIC DATABASE BYTES; NO DATABASE CONSTRUCTOR');
  const at = Date.now() - ageDays * 86400000 - 3600000;
  const metadata = {
    Version: 2,
    UpdatedAt: new Date(at).toISOString(),
    DownloadedAt: new Date(at + 1000).toISOString(),
    NextUpdate: new Date(at + 86400000).toISOString(),
  };
  const manifest = 'sha256:' + sha('synthetic-manifest');
  const descriptor = {
    envelopeVersion: 1,
    signer: 'local-db-operator-v1',
    source: 'ghcr.io/aquasecurity/trivy-db@' + manifest,
    schemaVersion: 2,
    artifactSha256: sha(artifact),
    metadataSha256: sha(JSON.stringify(metadata)),
    dbSha256: sha(db),
    manifestDigest: manifest,
    updatedAt: metadata.UpdatedAt,
    downloadedAt: metadata.DownloadedAt,
    nextUpdate: metadata.NextUpdate,
  };
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const write = (name, value) =>
    fs.writeFileSync(path.join(root, 'opt/release', name), value, { mode: 0o600 });
  const resign = () => {
    const bytes = Buffer.from(JSON.stringify(descriptor));
    write('descriptor.json', bytes);
    write('descriptor.sig', crypto.sign(null, bytes, privateKey));
  };
  write('bundle.bin', artifact);
  write('db/trivy.db', db);
  write('db/metadata.json', JSON.stringify(metadata));
  resign();
  const options = {
    directory: '/opt/release',
    trustedPublicKeyPem: publicKey.export({ type: 'spki', format: 'pem' }).toString(),
    expectedSigner: 'local-db-operator-v1',
    expectedSource: descriptor.source,
    expectedSchemaVersion: 2,
    expectedManifestDigest: manifest,
    expectedArtifactSha256: descriptor.artifactSha256,
    policy: policy.CURRENT_DB_POLICY,
  };
  const opens = [];
  const map = (value) => {
    assert.ok(value === '/opt' || value === '/opt/release' || value.startsWith('/opt/release/'));

    return root + value;
  };
  const fakeFs = {
    lstat: (value) => fsp.lstat(map(value)),
    open: async (value, flags) => {
      assert.equal(flags, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
      opens.push(value);

      return fsp.open(map(value), flags);
    },
  };
  const load = (text) => {
    const js = ts.transpileModule(text, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    }).outputText;
    const exports = {};
    new vm.Script(js).runInNewContext(
      {
        exports,
        Buffer,
        TextDecoder,
        require: (name) => {
          if (name === 'node:crypto') {
            return crypto;
          }

          if (name === 'node:fs') {
            return { constants: fs.constants };
          }

          if (name === 'node:fs/promises') {
            return fakeFs;
          }

          if (name === 'node:path') {
            return path;
          }

          if (
            name === './cve-db-policy.mjs' ||
            name === 'file:///app/server/api/src/worker/cve-db-policy.mjs'
          ) {
            return policy;
          }

          assert.fail('unexpected module ' + name);
        },
      },
      { timeout: 1000 },
    );

    return exports;
  };

  return {
    root,
    options,
    descriptor,
    metadata,
    write,
    resign,
    opens,
    original: load(source),
    observed: load(patched.javascript),
  };
}

async function stage(f, action, expected) {
  let caught;
  try {
    await action();
  } catch (error) {
    caught = error;
  }
  assert.ok(caught);
  assert.equal(caught.message, 'Vulnerability DB bundle preflight failed');
  assert.equal(caught.cause, undefined);
  assert.deepEqual(plain(f.observed.__af1327Diagnostic(caught)), {
    stage: expected,
    code: 'PREFLIGHT_FAILED',
  });
  assert.equal(JSON.stringify(f.observed.__af1327Diagnostic(caught)).includes('PRIVATE_CANARY'), false);
}

test('AST proof recovers exact baseline predicates; modified source refuses; both embedded programs parse only', () => {
  assert.equal(sha(source), BUNDLE_SOURCE_SHA256);
  assert.equal(patched.proof.originalSha256, patched.proof.recoveredSha256);
  assert.equal(patched.proof.predicatesChanged, false);
  assert.equal(patched.proof.genericFailureUnchanged, true);
  assert.throws(() => instrumentBundleSource(source.replace('14', '15') + '\n'));
  for (const mode of ['dates', 'stages']) {
    const plan = buildBundleProgram(mode);
    assert.ok(Buffer.byteLength(plan.program) <= 65536);
    assert.equal(sha(plan.program), plan.sha256);
    plan.verify();
    const r = spawnSync(process.execPath, ['--check', '--input-type=module'], {
      input: plan.program,
      encoding: 'utf8',
      env: { PATH: '/usr/bin:/bin' },
      timeout: 5000,
      maxBuffer: 4096,
    });
    assert.equal(r.status, 0);
    assert.equal(r.stdout, '');
    assert.equal(r.stderr, '');
    assert.equal(plan.program.includes('chainReady'), false);
    assert.equal(plan.program.includes('worker-runtime'), false);
  }
});

test('filesystem fences, exact incident admission and worker projection match the prior observer', () => {
  const previous = fs.readFileSync(path.join(ROOT, 'scripts/deploy-af1327-observe-ready.mjs'), 'utf8');
  const current = fs.readFileSync(path.join(ROOT, 'scripts/deploy-af1327-bundle-observe.mjs'), 'utf8');
  const parse = (text) =>
    ts.createSourceFile('observer.mjs', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  for (const name of ['directory', 'capture', 'metadataSeal']) {
    const body = (text) => {
      const ast = parse(text),
        fn = ast.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === name);
      assert.ok(fn?.body);

      return fn.body.getText(ast);
    };
    assert.equal(body(current), body(previous), name);
  }
  const section = (text, start, end) => {
    const first = text.indexOf(start),
      last = text.indexOf(end, first);
    assert.ok(first >= 0 && last > first);

    return text.slice(first, last);
  };
  assert.equal(
    section(current, '  need(resolve(root)===root', '  const plan=buildBundleProgram'),
    section(previous, '  need(resolve(root)===root', '  const verify=()=>'),
  );
  assert.equal(
    section(current, '  const observation=async()=>{', '  const before=await observation()'),
    section(previous, '  const observation=async()=>{', '  const before=await observation()'),
  );
});

test('worker source mismatch fails before public trust/app imports or CVE config reads, without raw bytes', async () => {
  const calls = [],
    lines = [],
    bytes = Buffer.from('PRIVATE_CANARY'),
    fixed = '/app/server/api/src/worker/vuln-db-bundle.ts';
  const fakeFs = {
    constants: fs.constants,
    openSync: (name, flags) => {
      assert.equal(name, fixed);
      assert.equal(flags, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);

      return 7;
    },
    fstatSync: (fd) => {
      assert.equal(fd, 7);

      return { isFile: () => true, size: bytes.length, mtimeMs: 1, ctimeMs: 1 };
    },
    readFileSync: (fd) => {
      assert.equal(fd, 7);

      return bytes;
    },
    closeSync: (fd) => assert.equal(fd, 7),
  };
  const load = async (name) => {
    calls.push(name);

    if (name === 'node:fs') {
      return fakeFs;
    }

    if (name === 'node:crypto') {
      return crypto;
    }

    assert.fail('unexpected import');
  };
  const env = new Proxy({}, { get: () => assert.fail('source binding must precede config reads') });
  await new vm.Script(
    '(' + bundleWorkerProgram.toString() + ')(manifest,"data:text/javascript;base64,","dates",load)',
  ).runInNewContext(
    {
      manifest: [[fixed, sha('EXPECTED_PUBLIC_SOURCE')]],
      load,
      process: { env },
      console: { log: (value) => lines.push(value) },
      Buffer,
    },
    { timeout: 1000 },
  );
  assert.deepEqual(calls, ['node:fs', 'node:crypto']);
  assert.equal(lines.length, 1);
  assert.deepEqual(decodeBundleObservation(lines[0] + '\n'), {
    version: 1,
    kind: 'PREFLIGHT_STAGE_ONLY',
    stage: 'SOURCE_BINDING',
    code: 'OBSERVATION_FAILED',
  });
  assert.equal(lines.join('').includes('PRIVATE_CANARY'), false);
});

test('actual original and instrumented preflight agree on signed fresh synthetic bytes', async (t) => {
  const f = signed(t),
    original = await f.original.preflightVulnDbBundle(f.options),
    observed = await f.observed.preflightVulnDbBundle(f.options);
  assert.deepEqual(plain(original), plain(observed));
  assert.equal(observed.identity.updatedAt, f.descriptor.updatedAt);
  assert.deepEqual(plain(f.observed.__af1327Diagnostic(Error('PRIVATE_CANARY'))), {
    stage: 'UNKNOWN',
    code: 'UNKNOWN',
  });
});

test('dates capture verifies actual signature/canonical descriptor/both pins/metadata, without bundle/DB hashing', async (t) => {
  const f = signed(t),
    value = plain(await f.observed.__af1327Dates(f.options));
  assert.equal(value.signatureVerified, true);
  assert.equal(value.metadataCoherent, true);
  assert.equal(value.pinsMatched, true);
  assert.equal(value.integrityComplete, false);
  assert.equal(value.policyUsable, true);
  assert.equal(value.updatedAt, f.descriptor.updatedAt);
  assert.deepEqual(f.opens, [
    '/opt/release/descriptor.json',
    '/opt/release/descriptor.sig',
    '/opt/release/db/metadata.json',
  ]);
  assert.deepEqual(decodeBundleObservation(JSON.stringify(value) + '\n'), value);
  await stage(
    f,
    () => f.observed.__af1327Dates({ ...f.options, expectedArtifactSha256: '0'.repeat(64) }),
    'ARTIFACT_BINDING',
  );
});

test('signed stale DB is authenticated but policy-unusable; full original/copy still reject, no old clock injected', async (t) => {
  const f = signed(t, 15),
    dates = plain(await f.observed.__af1327Dates(f.options));
  assert.equal(dates.policyUsable, false);
  assert.equal(dates.signatureVerified, true);
  assert.equal(dates.integrityComplete, false);
  await assert.rejects(
    f.original.preflightVulnDbBundle(f.options),
    /Vulnerability DB bundle preflight failed/,
  );
  await stage(f, () => f.observed.preflightVulnDbBundle(f.options), 'FRESHNESS_INITIAL');
});

test('first finite failing stage, generic outward error and real verifier predicates stay intact', async (t) => {
  const cases = {
    SIGNATURE_VERIFY: (f) => f.write('descriptor.sig', Buffer.alloc(64)),
    DESCRIPTOR_BINDING: (f) => {
      f.options.expectedManifestDigest = 'sha256:' + '0'.repeat(64);
      f.options.expectedSource = 'ghcr.io/aquasecurity/trivy-db@' + f.options.expectedManifestDigest;
    },
    METADATA_HASH: (f) => f.write('db/metadata.json', 'PRIVATE_CANARY'),
    METADATA_BINDING: (f) => {
      f.metadata.Version = 3;
      f.write('db/metadata.json', JSON.stringify(f.metadata));
      f.descriptor.metadataSha256 = sha(JSON.stringify(f.metadata));
      f.resign();
    },
    ARTIFACT_HASH: (f) => f.write('bundle.bin', 'PRIVATE_CANARY'),
    DATABASE_HASH: (f) => f.write('db/trivy.db', 'PRIVATE_CANARY'),
    DESCRIPTOR_READ: (f) => fs.unlinkSync(path.join(f.root, 'opt/release/descriptor.json')),
  };
  for (const [expected, mutate] of Object.entries(cases)) {
    await t.test(expected, async (sub) => {
      const f = signed(sub);
      mutate(f);
      await assert.rejects(
        f.original.preflightVulnDbBundle(f.options),
        /Vulnerability DB bundle preflight failed/,
      );
      await stage(f, () => f.observed.preflightVulnDbBundle(f.options), expected);
    });
  }
});

test('dates are never emitted for bad signature, bad pins or untrusted timestamp text', async (t) => {
  const f = signed(t);
  f.descriptor.updatedAt = 'PRIVATE_CANARY';
  f.resign();
  // Coherent metadata is necessary before the timestamp-only output gate.
  f.metadata.UpdatedAt = 'PRIVATE_CANARY';
  f.write('db/metadata.json', JSON.stringify(f.metadata));
  f.descriptor.metadataSha256 = sha(JSON.stringify(f.metadata));
  f.resign();
  await stage(f, () => f.observed.__af1327Dates(f.options), 'DATE_FORMAT');
  f.write('descriptor.sig', Buffer.alloc(64));
  await stage(f, () => f.observed.__af1327Dates(f.options), 'SIGNATURE_VERIFY');
});

test('strict output schema rejects raw fields/canaries; only two explicit mutually exclusive modes; help is inert', async () => {
  const value = {
    version: 1,
    kind: 'PREFLIGHT_STAGE_ONLY',
    stage: 'FRESHNESS_INITIAL',
    code: 'PREFLIGHT_FAILED',
  };
  assert.deepEqual(decodeBundleObservation(JSON.stringify(value) + '\n'), value);
  for (const input of [
    'PRIVATE_CANARY',
    '{}\n',
    JSON.stringify({ ...value, raw: 'PRIVATE_CANARY' }) + '\n',
    JSON.stringify({ ...value, stage: 'PRIVATE_CANARY' }) + '\n',
  ]) {
    assert.equal(decodeBundleObservation(input), null);
  }
  assert.deepEqual(parseBundleObserver(['--dates-readonly']), { mode: 'dates' });
  assert.deepEqual(parseBundleObserver(['--stage-readonly']), { mode: 'stages' });
  for (const args of [
    ['--dates-readonly', '--stage-readonly'],
    ['--stage-readonly', '--path', '/data/ledger.sqlite'],
    ['--stage-readonly', '--now', '2026-01-01'],
    ['continue'],
  ]) {
    assert.throws(() => parseBundleObserver(args));
  }
  const lines = [];
  assert.equal(
    await bundleObserverMain([], { observe: () => assert.fail('help is inert'), log: (x) => lines.push(x) }),
    0,
  );
  assert.equal(
    await bundleObserverMain(['--stage-readonly'], {
      observe: () => {
        throw Error('PRIVATE_CANARY');
      },
      log: (x) => lines.push(x),
    }),
    1,
  );
  assert.equal(lines.join('').includes('PRIVATE_CANARY'), false);
});

function incident(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'af1327-bundle-host-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const state = path.join(root, '.local-public-images'),
    parent = path.join(state, 'deploy-adapter-v1'),
    original = path.join(parent, INCIDENT.audit),
    child = path.join(original, FORWARD_AF1327_CHILD),
    lock = path.join(state, '.operation.lock');
  for (const p of [state, parent, original, child, lock, path.join(root, 'scripts')]) {
    fs.mkdirSync(p, { mode: 0o700 });
  }
  const write = (p, v) => fs.writeFileSync(p, typeof v === 'string' ? v : JSON.stringify(v), { mode: 0o600 });
  for (const name of FORWARD_AF1327_PREFIX) {
    if (name === 'snapshots') {
      fs.mkdirSync(path.join(original, name), { mode: 0o700 });
    } else {
      write(path.join(original, name), {});
    }
  }
  write(path.join(original, 'recipe-old.json'), 'OPAQUE_ENV_CANARY');
  write(path.join(original, 'snapshots/opaque.sqlite'), 'OPAQUE_STORE_CANARY');
  const owner = path.join(lock, 'deploy-adapter-owner.json');
  write(owner, { version: 2, nonce: INCIDENT.audit, kind: 'preserving-deployment' });
  const supervisorFile = path.join(state, '.deploy-supervisor-v1.lock');
  write(supervisorFile, '');
  const identity = () => {
    const s = fs.lstatSync(supervisorFile);

    return { dev: s.dev, ino: s.ino };
  };
  const daemon = 'synthetic-af1327-bundle-daemon';
  write(path.join(original, 'intent.json'), {
    version: 2,
    kind: 'preserving-deployment',
    project: 'dip-public-images',
    nonce: INCIDENT.audit,
    mode: 'app',
    services: INCIDENT.services,
    lifecycle: false,
    source: INCIDENT.source,
    adapter: INCIDENT.adapter,
    backendSource: INCIDENT.backend,
    daemon,
  });
  write(path.join(original, 'recovery.json'), {
    version: 2,
    project: 'dip-public-images',
    nonce: INCIDENT.audit,
    daemon,
    services: INCIDENT.services,
    interruptedServices: INCIDENT.interruptedServices,
    migration: false,
    historyMigration: 'none',
    historyVersion: 5,
    automaticDatabaseRollback: false,
  });
  write(path.join(original, 'lease.json'), {
    version: 2,
    project: 'dip-public-images',
    nonce: INCIDENT.audit,
  });
  write(path.join(original, 'failure-switchservices.json'), INCIDENT.failure);
  write(path.join(original, 'start-worker-complete.json'), { role: 'worker', ...INCIDENT.worker });
  write(path.join(original, 'start-worker-submission.json'), {
    role: 'worker',
    previous: INCIDENT.worker.id,
    image: INCIDENT.worker.image,
    recreate: false,
  });
  write(path.join(original, 'supervisor.json'), {
    version: 1,
    identity: identity(),
    session: '1'.repeat(64),
  });
  const journal = (codes) =>
    codes
      .flatMap((code, i) =>
        i === codes.length - 1
          ? [{ seq: i + 1, state: 'submitted', code }]
          : [
              { seq: i + 1, state: 'submitted', code },
              { seq: i + 1, state: 'settled', exit: 0 },
            ],
      )
      .map((v) => JSON.stringify(v))
      .join('\n') + '\n';
  const mutations = [
    'CANDIDATE_BUILD_FAILED',
    'CANDIDATE_BUILD_FAILED',
    'STOP_DISPATCH_FAILED',
    'STOP_DISPATCH_FAILED',
    'STOP_DISPATCH_FAILED',
    'HELPER_CREATE_FAILED',
    'HELPER_START_FAILED',
    'HELPER_STOP_FAILED',
    'HELPER_REMOVE_FAILED',
    'SERVICE_RESUME_FAILED',
  ];
  const originalText = journal([
    ...mutations,
    ...Array(969).fill('PEER_INSPECT_FAILED'),
    'READINESS_EXEC_FAILED',
  ]);
  write(path.join(original, 'engine.jsonl'), originalText);
  const childCodes = [
    'PEER_INSPECT_FAILED',
    ...Array(15).fill('CONTAINER_INSPECT_FAILED'),
    'PEER_INSPECT_FAILED',
    'READINESS_INSPECT_FAILED',
    'READINESS_EXEC_FAILED',
  ];
  write(path.join(child, 'engine.jsonl'), journal(childCodes));
  write(path.join(child, 'failure.json'), { version: 1, phase: 'qualified', ...INCIDENT.failure });
  const worker = {
    role: 'worker',
    Id: INCIDENT.worker.id,
    Image: INCIDENT.worker.image,
    Name: '/dip-public-images-worker-1',
    Created: '2026-11-10T00:00:00Z',
    Config: {
      WorkingDir: '/app/server/api',
      Labels: {
        'com.docker.compose.project': 'dip-public-images',
        'com.docker.compose.service': 'worker',
        'org.diplom.public-image-stand': 'v1',
      },
    },
    HostConfig: { PidsLimit: 128 },
    Mounts: [],
    process: [INCIDENT.worker.startedAt, '', true, 'running', 1234, 0, 0],
  };
  const names = ['deploy-forward-af1327.mjs', 'deploy-forward-af1327-cli.mjs', 'deploy-adapter.mjs'];
  for (const name of names) {
    fs.copyFileSync(path.join(ROOT, 'scripts', name), path.join(root, 'scripts', name));
  }
  const s = fs.lstatSync(lock),
    authority = {
      version: 1,
      kind: 'exact-forward-ready-worker-af1327',
      audit: INCIDENT.audit,
      originalSource: INCIDENT.source,
      originalAdapter: INCIDENT.adapter,
      backendSource: INCIDENT.backend,
      source: INCIDENT.source,
      journal: qualifyForwardAf1327Journal(originalText),
      failure: INCIDENT.failure,
      supervisor: identity(),
      lock: {
        dev: s.dev,
        ino: s.ino,
        owner: { stamp: stamp(fs.lstatSync(owner)), sha256: sha(fs.readFileSync(owner)) },
      },
      code: names.slice(0, 2).map((name) => sha(fs.readFileSync(path.join(root, 'scripts', name)))),
      qualifiedAdapter: sha(fs.readFileSync(path.join(root, 'scripts', names[2]))),
      current: { containers: [worker, ...Array.from({ length: 7 }, (_, i) => ({ role: 'other-' + i }))] },
    };
  write(path.join(child, 'adoption.json'), {
    ...authority,
    review: sha(JSON.stringify(authority)),
    newSupervisorSession: '2'.repeat(64),
  });
  const before = [
    'engine.jsonl',
    FORWARD_AF1327_CHILD + '/adoption.json',
    FORWARD_AF1327_CHILD + '/failure.json',
    FORWARD_AF1327_CHILD + '/engine.jsonl',
  ].map((name) => [name, fs.readFileSync(path.join(original, name))]);

  return {
    root,
    original,
    child,
    lock,
    identity,
    worker,
    daemon,
    write,
    unchanged() {
      for (const [name, bytes] of before) {
        assert.deepEqual(fs.readFileSync(path.join(original, name)), bytes);
      }
      assert.deepEqual(fs.readdirSync(lock), ['deploy-adapter-owner.json']);
    },
  };
}

test('guarded host uses exactly ONE fixed exec, preserves receipts; first stage reaches output without raw stderr', async (t) => {
  for (const mode of ['dates', 'stages']) {
    await t.test(mode, async (sub) => {
      const f = incident(sub),
        events = [];
      const run = async (args, options, plan) => {
        assertBundleObserverCommand(args, plan);
        events.push([...args]);
        assert.ok(options.timeout > 0 && options.timeout <= 15000);
        assert.equal(options.env.HOME, '/synthetic-home');

        if (args[1] === 'exec') {
          return bundleObserverDocker(args, options, plan, (file, argv, settings, callback) => {
            assert.equal(file, 'docker');
            assert.deepEqual(argv, args);
            assert.equal(settings.maxBuffer, 65536);
            callback(
              null,
              JSON.stringify({
                version: 1,
                kind: 'PREFLIGHT_STAGE_ONLY',
                stage: 'FRESHNESS_INITIAL',
                code: 'PREFLIGHT_FAILED',
              }) + '\n',
              '',
            );
          });
        }

        const text =
          args[0] === 'context'
            ? JSON.stringify(AF1327_DIAGNOSTIC_ENDPOINT)
            : args[0] === 'info'
              ? JSON.stringify({ id: f.daemon })
              : JSON.stringify({
                  ...f.worker,
                  Config: { ...f.worker.Config, __diagnoseEnd: null },
                  processSafe: true,
                });

        return {
          text,
          observation: null,
          stdoutBytes: Buffer.byteLength(text),
          stderrBytes: 0,
          failure: null,
        };
      };
      const result = await observeAf1327Bundle({
        root: f.root,
        home: '/synthetic-home',
        mode,
        run,
        inspectSupervisor: f.identity,
        now: () => 0,
      });
      assert.equal(result.observation.stage, 'FRESHNESS_INITIAL');
      assert.equal(result.hold, true);
      assert.equal(result.retry, false);
      assert.equal(result.lifecycle, false);
      assert.deepEqual(
        events.map((args) => (args[0] === 'container' ? args[1] : args[0])),
        ['context', 'info', 'inspect', 'exec', 'context', 'info', 'inspect'],
      );
      f.unchanged();
    });
  }
});

test('post-exec context, daemon or worker drift refuses after exactly one exec, without changing receipts', async (t) => {
  for (const [kind, code] of [
    ['context', 'AF1327_OBSERVER_LOCAL_ENDPOINT'],
    ['daemon', 'AF1327_OBSERVER_DAEMON_DRIFT'],
    ['worker', 'AF1327_OBSERVER_WORKER_DRIFT'],
  ]) {
    await t.test(kind, async (sub) => {
      const f = incident(sub),
        events = [];
      let executed = false;
      const run = async (args, options, plan) => {
        assertBundleObserverCommand(args, plan);
        events.push(args[0] === 'container' ? args[1] : args[0]);

        if (args[1] === 'exec') {
          assert.equal(executed, false);
          executed = true;

          return {
            text: null,
            observation: {
              version: 1,
              kind: 'PREFLIGHT_STAGE_ONLY',
              stage: 'FRESHNESS_INITIAL',
              code: 'PREFLIGHT_FAILED',
            },
            stdoutBytes: 1,
            stderrBytes: 0,
            failure: null,
          };
        }

        const worker = {
          ...f.worker,
          Config: { ...f.worker.Config, __diagnoseEnd: null },
          process: [...f.worker.process],
          processSafe: true,
        };

        if (executed && kind === 'worker') {
          worker.process[0] = '2026-11-11T03:00:00Z';
        }

        const text = JSON.stringify(
          args[0] === 'context'
            ? executed && kind === 'context'
              ? 'unix:///OTHER'
              : AF1327_DIAGNOSTIC_ENDPOINT
            : args[0] === 'info'
              ? { id: executed && kind === 'daemon' ? 'other-synthetic-daemon' : f.daemon }
              : worker,
        );

        return {
          text,
          observation: null,
          stdoutBytes: Buffer.byteLength(text),
          stderrBytes: 0,
          failure: null,
        };
      };
      await assert.rejects(
        observeAf1327Bundle({
          root: f.root,
          home: '/synthetic-home',
          run,
          inspectSupervisor: f.identity,
          now: () => 0,
        }),
        (error) => bundleObserverDiagnostic(error) === code,
      );
      assert.equal(events.filter((name) => name === 'exec').length, 1);
      assert.deepEqual(events.slice(0, 4), ['context', 'info', 'inspect', 'exec']);
      assert.equal(events[4], 'context');
      f.unchanged();
    });
  }
});

test('foreign/pending mutation refuses before dispatch; callback hides all raw streams and commands stay exact', async (t) => {
  const f = incident(t);
  f.write(path.join(f.child, 'ready-worker.json'), {});
  await assert.rejects(
    observeAf1327Bundle({
      root: f.root,
      run: () => assert.fail('no dispatch'),
      inspectSupervisor: f.identity,
    }),
  );
  const plan = buildBundleProgram(),
    args = [
      'container',
      'exec',
      INCIDENT.worker.id,
      'node',
      '--import',
      'tsx',
      '--input-type=module',
      '-e',
      plan.program,
    ];
  const output = await bundleObserverDocker(
    args,
    {
      root: ROOT,
      env: {
        PATH: '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin',
        HOME: '/synthetic-home',
        COMPOSE_DISABLE_ENV_FILE: '1',
        DOCKER_HOST: AF1327_DIAGNOSTIC_ENDPOINT,
      },
      timeout: 15000,
    },
    plan,
    (_file, _args, _settings, callback) =>
      callback(Object.assign(Error('PRIVATE_CANARY'), { code: 1 }), 'PRIVATE_CANARY', 'PRIVATE_CANARY'),
  );
  assert.equal(JSON.stringify(output).includes('PRIVATE_CANARY'), false);
  assert.equal(output.failure, 'EXIT_NONZERO');
  assert.equal(output.observation, null);
  assert.throws(() => assertBundleObserverCommand(['container', 'start', INCIDENT.worker.id], plan));
  assert.throws(() => assertBundleObserverCommand([...args.slice(0, -1), plan.program + ' '], plan));
});
