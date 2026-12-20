// New compensation-only fixture. No registered tests or real Docker/network.
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import ts from 'typescript';
import { createDeployAdapter } from './deploy-adapter.mjs';
import { runDeployment } from './deploy-core.mjs';
import { runIsolatedDocker, readProfile } from './public-image-stand.mjs';
import { EXACT_FORWARD_AF1327, FORWARD_AF1327_CHILD } from './deploy-forward-af1327.mjs';

export const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
export const DB = createRequire(new URL('../server/api/package.json', import.meta.url))('better-sqlite3');
export const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
export const read = (path) => JSON.parse(fs.readFileSync(path, 'utf8'));
export const peers = (f) => Object.fromEntries(f.containers().map((c) => [f.role(c), structuredClone(c)]));
export function hashes(directory) {
  return fs
    .readdirSync(directory)
    .sort()
    .flatMap((name) => {
      const path = join(directory, name),
        stat = fs.lstatSync(path);
      assert.equal(stat.isSymbolicLink(), false);

      return stat.isDirectory()
        ? hashes(path).map((row) => ({ ...row, path: name + '/' + row.path }))
        : [{ path: name, bytes: stat.size, sha256: sha(fs.readFileSync(path)) }];
    });
}

function replaceOnce(code, old, next) {
  assert.equal(code.split(old).length, 2, 'fixture setup boundary changed: ' + old.slice(0, 70));

  return code.replace(old, next);
}

let fixtureLibrary;
async function library(t) {
  if (fixtureLibrary) {
    return fixtureLibrary;
  }

  const url = new URL('./moduleapi-slot-transition-fixture.mjs', import.meta.url);
  let code = fs.readFileSync(url, 'utf8');
  // Test setup only: retain the original public fixture's genuine signed CVE release/profile.
  code = replaceOnce(
    code,
    'CONFIG_SECRET, runIsolatedDocker }',
    'CONFIG_SECRET, runIsolatedDocker, readProfile }',
  );
  code = replaceOnce(
    code,
    "  fs.writeFileSync(join(f.stand,'profile.json'),JSON.stringify({version:1,project:PROJECT,cve:null}));\n  fs.rmSync(join(f.stand,'compose.cve.json'));",
    '  // Compensation fixture keeps the signed PUBLIC CVE binding.',
  );
  code = replaceOnce(
    code,
    'const model=expectedPublicLlmConfig(root,null,s);',
    'const model=expectedPublicLlmConfig(root,readProfile(root).cve,s);',
  );
  code = replaceOnce(
    code,
    'return {adapter,operationNonces,publicRun',
    'return {transport,fixtureState:f,adapter,operationNonces,publicRun',
  );
  const keyVolume = 'diplom-public-8081-llm-key-' + '6'.repeat(32);
  code = replaceOnce(
    code,
    "provider: 'OpenAI', keyVolume: null, openrouter: { version: 1, keyVolume: null }",
    "provider: 'OpenAI', keyVolume: " +
      JSON.stringify(keyVolume) +
      ', openrouter: { version: 1, keyVolume: ' +
      JSON.stringify(keyVolume) +
      ' }',
  );
  code = replaceOnce(
    code,
    "  write(join(settings,'openai-deployment.json'),configured);",
    "  write(join(settings,'openai-deployment.json'),configured);\n  write(join(settings,'key-volume.json'),{version:1,volume:" +
      JSON.stringify(keyVolume) +
      ",uid:65532,gid:65532,fileMode:'0400',directoryMode:'0500',target:PUBLIC_LLM_ENV.OPENROUTER_API_KEY_FILE,initializerImage:'sha256:'+ '7'.repeat(64)});",
  );
  code = replaceOnce(
    code,
    "if(['/run/openai-secrets','/run/moduleapi-secrets'].includes(mount.Destination))",
    "if(mount.Destination==='/run/secrets'){declaration.Source=" +
      JSON.stringify(keyVolume) +
      ';declaration.VolumeOptions={NoCopy:true};mount.Name=' +
      JSON.stringify(keyVolume) +
      ";}\n      if(['/run/openai-secrets','/run/moduleapi-secrets'].includes(mount.Destination))",
  );
  code = replaceOnce(
    code,
    "Labels:v.external?{'org.diplom.openai-secret':'v1','org.diplom.openai-secret.claim':'f'.repeat(32)}",
    'Labels:v.name===' +
      JSON.stringify(keyVolume) +
      "?{'diplom.public-llm':'key-v1'}:v.external?{'org.diplom.openai-secret':'v1','org.diplom.openai-secret.claim':'f'.repeat(32)}",
  );
  const boundary = code.indexOf('const ROOT =');
  assert.ok(boundary > 0);
  code =
    code
      .slice(0, boundary)
      .replace(/from '(\.\/[^']+)'/g, (_, path) => 'from ' + JSON.stringify(new URL(path, url).href)) +
    code.slice(boundary);
  code = replaceOnce(
    code,
    'const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));',
    'const ROOT = ' + JSON.stringify(ROOT) + ';',
  );
  const directory = fs.mkdtempSync(join(tmpdir(), 'compensate-af1327-fixture-lib-'));
  // The first fixture owns this module only for this sequential test process.
  t.after(() => {
    fixtureLibrary = null;
    fs.rmSync(directory, { recursive: true, force: true });
  });
  const path = join(directory, 'fixture.mjs');
  fs.writeFileSync(path, code);
  fixtureLibrary = await import(pathToFileURL(path).href);

  return fixtureLibrary;
}

function makeRuntime(t, f, clock) {
  // Reuse only a frozen test's external-world preload, never import/register its tests.
  const code = fs.readFileSync(join(ROOT, 'scripts/deploy-ready-bundle-af1327.test.mjs'), 'utf8');
  const source = ts.createSourceFile(
    'signed-temp-test.mjs',
    code,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.JS,
  );
  const declarations = [];
  const visit = (node) => {
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === 'PRELOAD') {
      declarations.push(node);
    }

    ts.forEachChild(node, visit);
  };
  visit(source);
  assert.equal(declarations.length, 1);
  let preload = declarations[0].initializer.template.rawText;
  assert.equal(typeof preload, 'string');
  preload = replaceOnce(
    preload,
    "[['egress', 8080], ['1.1.1.1', 443]]",
    "[['egress', 8080], ['llm-egress', 8080], ['openai-egress', 8080], ['moduleapi-egress', 8080], ['1.1.1.1', 443]]",
  );
  preload = replaceOnce(
    preload,
    "options.host === 'egress' && c.chainReady",
    "options.host !== '1.1.1.1' && c.chainReady",
  );
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'compensate-af1327-runtime-')));
  t.after(() => {
    const writable = (path) => {
      if (fs.lstatSync(path).isDirectory()) {
        fs.chmodSync(path, 0o700);
        for (const name of fs.readdirSync(path)) {
          writable(join(path, name));
        }
      }
    };
    writable(root);
    fs.rmSync(root, { recursive: true, force: true });
  });
  const binding = readProfile(f.root).cve;
  for (const path of ['opt', 'opt/local-db-trust', 'tmp/trivy', 'sys/fs/cgroup', 'data', 'cache-copy/db']) {
    fs.mkdirSync(join(root, path), { recursive: true, mode: 0o700 });
  }
  fs.cpSync(binding.releaseHostDir, join(root, 'opt/release'), { recursive: true });
  fs.copyFileSync(binding.publicKeyPath, join(root, 'opt/local-db-trust/public.pem'));
  for (const [name, value] of Object.entries({
    'memory.max': '4294967296',
    'memory.swap.max': '0',
    'cpu.max': '100000 100000',
    'pids.max': '128',
  })) {
    fs.writeFileSync(join(root, 'sys/fs/cgroup', name), value);
  }
  const preloader = join(root, 'preload.mjs');
  fs.writeFileSync(preloader, preload);
  const controls = { coreReady: true, calls: [], results: [] };
  let sequence = 0;

  return {
    controls,
    binding,
    root,
    execute(program, extra = {}) {
      assert.equal(typeof program, 'string');
      const id = ++sequence,
        config = join(root, 'config-' + id + '.json'),
        transcript = join(root, 'trace-' + id + '.json');
      fs.writeFileSync(
        config,
        JSON.stringify({
          root,
          clockTicks: [clock.utc],
          chainReady: controls.coreReady,
          badCache: false,
          transcript,
        }),
      );
      const env = {
        PATH: '/usr/bin:/bin',
        AF1327_SIGNED_TEMP_CONFIG: config,
        TSX_TSCONFIG_PATH: join(f.root, 'server/api/tsconfig.json'),
        SCAN_VULN_ENABLED: 'true',
        SCAN_WORKER_READY_PATH: '/data/worker.ready',
        SCAN_LEDGER_PATH: '/data/ledger.sqlite',
        TRIVY_CACHE_DIR: '/tmp/trivy',
        SCAN_VULN_MANIFEST_DIGEST: binding.manifestDigest,
        SCAN_VULN_ARTIFACT_SHA256: binding.artifactSha256,
        LOCAL_CVE_TRUST_SHA256: binding.publicKeySha256,
        ...extra,
      };
      const result = spawnSync(
        process.execPath,
        ['--import', preloader, '--import', 'tsx', '--input-type=module', '-e', program],
        {
          cwd: join(f.root, 'server/api'),
          env,
          encoding: 'utf8',
          timeout: 15000,
          maxBuffer: 65536,
        },
      );
      assert.equal(result.error, undefined, result.error?.message);
      assert.equal(result.signal, null);
      const value = { ...result, trace: fs.existsSync(transcript) ? read(transcript) : null };
      controls.calls.push(program);
      controls.results.push(value);

      return value;
    },
  };
}

export async function compensationFixture(t) {
  const start = Date.now(),
    clock = { utc: start };
  t.mock.method(Date, 'now', () => clock.utc);
  const { adapterFixture } = await library(t);
  const hooks = { engine: null, afterApiWrite: null, afterTransport: null, http: null };
  const f = await adapterFixture(t, {
    engineHook: (info) => hooks.engine?.(info),
    tamper: (info) => hooks.afterApiWrite?.(info),
  });
  const runtime = makeRuntime(t, f, clock);
  const calls = [],
    httpCalls = [],
    executions = [];
  let wrapper = runIsolatedDocker;
  const run = async (args, options) => {
    calls.push([...args]);

    if (args[0] === 'info' && args[2] === '{"id":{{json .ID}}}') {
      return JSON.stringify({ id: 'test-daemon-1234' });
    }

    if (args[0] === 'container' && args[1] === 'exec' && args.includes('--import') && args.includes('tsx')) {
      const container = f.containers().find((c) => c.Id === args[2]);
      assert.ok(container && ['api', 'worker'].includes(f.role(container)));
      const result = runtime.execute(args.at(-1));
      executions.push({ role: f.role(container), result, program: args.at(-1) });

      return wrapper(args, options, (file, argv, _settings, callback) => {
        assert.equal(file, 'docker');
        assert.deepEqual(argv, args);
        callback(
          result.status
            ? Object.assign(Error('signed-temp actual program failed'), { code: result.status })
            : null,
          result.stdout,
          result.stderr,
        );
      });
    }

    const result = await f.transport(args, options);

    return hooks.afterTransport ? hooks.afterTransport(args, result) : result;
  };
  const http = async (input, options) => {
    const url = new URL(input);
    assert.equal(url.origin, 'http://127.0.0.1:8081');
    assert.ok(options?.method === undefined || options.method === 'GET');
    assert.ok(
      [
        '/',
        '/api/v1/auth/me',
        '/api/v1/browser/scans/00000000-0000-0000-0000-000000000000/llm/readiness',
      ].includes(url.pathname),
      'genuine preceding deployment uses only its fixed GET health endpoints',
    );
    httpCalls.push({ method: options?.method ?? 'GET', path: url.pathname });

    return {
      status: hooks.http?.(url.pathname) ?? (url.pathname === '/' ? 200 : 401),
      body: { cancel: async () => {} },
    };
  };
  const make = (Factory) =>
    Factory({
      root: f.root,
      home: f.home,
      run,
      Database: DB,
      checkSource: async () => ({ typescript: true, bundle: true, moduleapi: true }),
      http,
    });
  const parent = join(f.stand, 'deploy-adapter-v1');
  const initial = await runDeployment(make(createDeployAdapter), {
    mode: 'app',
    services: ['api', 'web', 'openai-egress'],
    apply: true,
  });
  assert.equal(initial.ok, true, JSON.stringify(initial));
  assert.equal(f.locked(), false);
  f.verifyStores();
  assert.ok(
    executions.some(
      (row) =>
        row.role === 'worker' && row.result.status === 0 && JSON.parse(row.result.stdout).ready === true,
    ),
  );
  const priorNames = fs.readdirSync(parent);
  assert.equal(priorNames.length, 1);
  const initialCompletion = join(parent, priorNames[0], 'complete.json'),
    initialBytes = fs.readFileSync(initialCompletion);
  const published = peers(f);
  // Advance ONLY this isolated fixture clock. Same authenticated frozen bytes, now genuinely expired.
  clock.utc += 15 * 86400000;
  const failed = await runDeployment(make(createDeployAdapter), {
    mode: 'app',
    services: ['api', 'web'],
    apply: true,
  });
  assert.equal(failed.ok, false);
  assert.equal(failed.phase, 'switchServices');
  assert.equal(failed.lock, 'retained');
  const names = fs.readdirSync(parent).filter((name) => !priorNames.includes(name));
  assert.equal(names.length, 1);
  const audit = names[0],
    original = join(parent, audit),
    intent = read(join(original, 'intent.json'));
  const originalFailure = read(join(original, 'failure-switchservices.json'));
  assert.equal(originalFailure.code, 'READINESS_EXEC_FAILED');
  assert.equal(originalFailure.cause, 'EXIT_NONZERO');
  assert.equal(originalFailure.exitCode, 1);
  const actualFailure = executions.at(-1);
  assert.equal(actualFailure.result.stdout, '');
  assert.match(actualFailure.result.stderr, /Error: Vulnerability DB bundle preflight failed/);
  assert.deepEqual(peers(f)['openai-egress'], published['openai-egress']);
  assert.equal(fs.existsSync(join(original, 'start-api-submission.json')), false);
  assert.equal(fs.existsSync(join(original, 'start-web-submission.json')), false);
  const worker = read(join(original, 'start-worker-complete.json'));
  const journal = fs.readFileSync(join(original, 'engine.jsonl'), 'utf8');
  const pending = JSON.parse(journal.trimEnd().split('\n').at(-1));
  assert.equal(pending.code, 'READINESS_EXEC_FAILED');
  assert.equal(pending.state, 'submitted');
  const forwardContract = {
    ...EXACT_FORWARD_AF1327,
    audit,
    source: intent.source,
    adapter: intent.adapter,
    backend: intent.backendSource,
    pendingSeq: pending.seq,
    failure: originalFailure,
    worker: { id: worker.id, image: worker.image, startedAt: worker.startedAt },
  };
  const forwardPath = join(f.root, 'scripts/deploy-forward-af1327.mjs');
  const code = fs.readFileSync(forwardPath, 'utf8'),
    begin = code.indexOf('export const EXACT_FORWARD_AF1327 = Object.freeze('),
    end = code.indexOf('\nexport const FORWARD_AF1327_CHILD', begin);
  assert.ok(begin > 0 && end > begin);
  fs.writeFileSync(
    forwardPath,
    code.slice(0, begin) +
      'export const EXACT_FORWARD_AF1327 = Object.freeze(' +
      JSON.stringify(forwardContract) +
      ');' +
      code.slice(end),
  );
  assert.equal(
    fs
      .readFileSync(forwardPath, 'utf8')
      .slice(fs.readFileSync(forwardPath, 'utf8').indexOf('\nexport const FORWARD_AF1327_CHILD')),
    code.slice(end),
  );
  const copied = await import(
    pathToFileURL(join(f.root, 'scripts/deploy-adapter.mjs')).href + '?compensation-fixture=' + audit
  );
  const processModule = await import(pathToFileURL(join(f.root, 'scripts/public-image-stand.mjs')).href);
  wrapper = processModule.runIsolatedDocker;
  f.releaseSupervisor();
  const plan = await make(copied.createDeployAdapter).exactForwardAf1327({ audit, apply: false });
  f.acquireSupervisor();
  await assert.rejects(
    make(copied.createDeployAdapter).exactForwardAf1327({
      audit,
      apply: true,
      review: plan.review,
      ackForwardOnly: true,
    }),
  );
  const forward = join(original, FORWARD_AF1327_CHILD),
    childFailure = read(join(forward, 'failure.json'));
  assert.equal(childFailure.code, 'READINESS_EXEC_FAILED');
  assert.equal(childFailure.cause, 'EXIT_NONZERO');
  assert.equal(executions.at(-1).result.status, 1);
  assert.match(executions.at(-1).result.stderr, /Error: Vulnerability DB bundle preflight failed/);
  assert.deepEqual(fs.readdirSync(forward).sort(), ['adoption.json', 'engine.jsonl', 'failure.json']);
  f.releaseSupervisor();
  f.verifyStores();
  // All following substitutions are DATA constants in disposable copies, never predicates.
  const rebind = (name, constant, value) => {
    const path = join(f.root, 'scripts', name),
      before = fs.readFileSync(path, 'utf8');
    const ast = ts.createSourceFile(name, before, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS),
      hits = [];
    const visit = (node) => {
      if (ts.isVariableDeclaration(node) && node.name.getText(ast) === constant) {
        hits.push(node);
      }

      ts.forEachChild(node, visit);
    };
    visit(ast);
    assert.equal(hits.length, 1);
    const node = hits[0].initializer,
      start = node.getStart(ast),
      end = node.end;
    const replacement =
      typeof value === 'string' ? JSON.stringify(value) : 'Object.freeze(' + JSON.stringify(value) + ')';
    const after = before.slice(0, start) + replacement + before.slice(end);
    fs.writeFileSync(path, after);
    assert.equal(
      after.slice(start + replacement.length),
      before.slice(end),
      'predicate suffix must remain unchanged',
    );
    assert.equal(after.slice(0, start), before.slice(0, start));
  };
  rebind('deploy-af1327-diagnose.mjs', 'AF1327_DIAGNOSTIC_ENDPOINT', 'unix:///fixture/docker.sock');
  const descriptor = read(join(runtime.binding.releaseHostDir, 'descriptor.json'));
  rebind(
    'deploy-compensate-af1327.mjs',
    'COMPENSATION_AF1327_EXPIRY',
    Object.fromEntries(['updatedAt', 'downloadedAt', 'nextUpdate'].map((name) => [name, descriptor[name]])),
  );
  const compensation = await import(pathToFileURL(join(f.root, 'scripts/deploy-compensate-af1327.mjs')).href);
  const options = (extra) => ({
    root: f.root,
    home: f.home,
    run,
    Database: DB,
    requestStatus: async (path, timeout) => {
      assert.ok(['/', '/api/v1/auth/me'].includes(path));
      assert.ok(timeout > 0);
      httpCalls.push({ method: 'GET', path });

      return hooks.http?.(path) ?? (path === '/' ? 200 : 401);
    },
    ...extra,
  });
  const frozenOriginal = hashes(original),
    frozenPublications = Object.fromEntries(
      [
        'profile.json',
        'llm-profile.json',
        'compose.images.json',
        'compose.llm-env.json',
        'compose.cve.json',
        'scan-jwt',
      ].map((name) => [name, fs.readFileSync(join(f.stand, name))]),
    );

  return {
    f,
    root: f.root,
    home: f.home,
    audit,
    original,
    forward,
    run,
    http,
    calls,
    httpCalls,
    executions,
    clock,
    runtime,
    hooks,
    Database: DB,
    copied,
    compensation,
    options,
    descriptor,
    forwardContract,
    originalFailure,
    frozenOriginal,
    frozenPublications,
    initialCompletion,
    initialBytes,
    current: peers(f),
    inspectPreserved() {
      for (const row of frozenOriginal) {
        assert.equal(sha(fs.readFileSync(join(original, row.path))), row.sha256, row.path);
      }
      for (const [name, bytes] of Object.entries(frozenPublications)) {
        assert.deepEqual(fs.readFileSync(join(f.stand, name)), bytes, name);
      }
      assert.deepEqual(fs.readFileSync(initialCompletion), initialBytes);
    },
  };
}
