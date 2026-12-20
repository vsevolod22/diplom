#!/usr/bin/env node
// Fixed AF1327 public-bundle observation only. No recovery, refresh, app startup or source patch.
import * as fs from 'node:fs';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual as equal } from 'node:util';
import { PROJECT, STATE, runIsolatedDocker, isolatedDockerDiagnostic } from './public-image-stand.mjs';
import { inspectDeploySupervisor } from './deploy-supervisor.mjs';
import {
  EXACT_FORWARD_AF1327 as INCIDENT,
  FORWARD_AF1327_CHILD,
  FORWARD_AF1327_PREFIX,
  qualifyForwardAf1327Journal,
} from './deploy-forward-af1327.mjs';
import {
  AF1327_DIAGNOSTIC_ENDPOINT as ENDPOINT,
  AF1327_WORKER_PROJECTION,
  qualifyAf1327DiagnosticChild,
} from './deploy-af1327-diagnose.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))),
  require = createRequire(import.meta.url);
const CLIENT_PATH = '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin';
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const hex = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const failures = new WeakMap(),
  programs = new WeakSet();
function need(ok, code = 'AF1327_BUNDLE_REFUSED') {
  if (!ok) {
    const error = new Error(code);
    failures.set(error, code);
    throw error;
  }
}

export const bundleObserverDiagnostic = (error) => failures.get(error) ?? 'AF1327_BUNDLE_REFUSED';
export const BUNDLE_SOURCE_SHA256 = 'fc5501614adf7f421b1e06e7e25a61976141ffb1466917c7e1ee41fa36338f67';
const SOURCES = Object.freeze({
  'server/api/src/worker/vuln-db-bundle.ts': BUNDLE_SOURCE_SHA256,
  'server/api/src/worker/cve-db-policy.mjs':
    '685829a0c33509dbf115bd8cd60489ee72358f8181c44649448baa6408088207',
  'server/api/src/worker/vuln-db-trust.ts':
    '792837b8bc360a8ed20188f06f1e3c08c6e4603f6bf6142d583f5182b0116ae9',
});
const POLICY_URL = 'file:///app/server/api/src/worker/cve-db-policy.mjs';
export const BUNDLE_STAGES = Object.freeze([
  'OPTIONS',
  'CLOCK',
  'PUBLIC_KEY',
  'RELEASE_LAYOUT',
  'DESCRIPTOR_READ',
  'SIGNATURE_READ',
  'SIGNATURE_VERIFY',
  'DESCRIPTOR_PARSE',
  'DESCRIPTOR_BINDING',
  'METADATA_READ',
  'METADATA_HASH',
  'METADATA_PARSE',
  'METADATA_BINDING',
  'FRESHNESS_INITIAL',
  'ARTIFACT_BINDING',
  'ARTIFACT_READ',
  'ARTIFACT_HASH',
  'DATABASE_READ',
  'DATABASE_HASH',
  'FRESHNESS_FINAL',
  'COMPLETE',
  'DATE_FORMAT',
  'POLICY',
  'SOURCE_BINDING',
  'PUBLIC_TRUST',
  'MODULE_IMPORT',
  'CVE_CONFIG',
  'OBSERVER_CALL',
  'UNKNOWN',
]);
export const BUNDLE_OBSERVER_HELP =
  'Usage: node scripts/deploy-af1327-bundle-observe.mjs --dates-readonly | --stage-readonly\n' +
  'ONE fixed-worker public-bundle observation under the retained AF1327 lock. Dates first: authenticated descriptor/metadata and current policy only, no large DB hash. ' +
  'Stage mode instruments a hash-pinned copy of production preflight IN MEMORY; all original predicates remain unchanged. ' +
  'No chainReady/network/provider/scan/refresh/lifecycle, image/source/receipt write or automatic fallback. Separate review8 and parent permission required.';

// All edits are AST-located stage assignments or the generic catch's owned Error bookkeeping.
// Reversing those exact edits MUST recover the original TS bytes/hash before transpilation.
export function instrumentBundleSource(source) {
  need(
    typeof source === 'string' && sha(source) === BUNDLE_SOURCE_SHA256 && !source.includes('__af1327'),
    'AF1327_BUNDLE_SOURCE',
  );
  const ts = require('typescript'),
    ast = ts.createSourceFile('vuln-db-bundle.ts', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const fn = ast.statements.find(
    (node) => ts.isFunctionDeclaration(node) && node.name?.text === 'preflightVulnDbBundle',
  );
  need(fn?.body?.statements.length === 1 && ts.isTryStatement(fn.body.statements[0]), 'AF1327_BUNDLE_AST');
  const attempt = fn.body.statements[0],
    statements = [...attempt.tryBlock.statements],
    edits = [];
  const markers = [
    ['const now =', 'CLOCK'],
    ['const key =', 'PUBLIC_KEY'],
    ['await rejectSymlinkAncestors(directory)', 'RELEASE_LAYOUT'],
    ['const descriptorBytes =', 'DESCRIPTOR_READ'],
    ['const signature =', 'SIGNATURE_READ'],
    ['if (signature.length', 'SIGNATURE_VERIFY'],
    ['const parsed: unknown =', 'DESCRIPTOR_PARSE'],
    ['const descriptor: VerifiedDbIdentity =', 'DESCRIPTOR_BINDING'],
    ['const metadataBytes =', 'METADATA_READ'],
    ['const metadataHash =', 'METADATA_HASH'],
    ['const metadata: unknown =', 'METADATA_PARSE'],
    ['const db =', 'METADATA_BINDING'],
    ['assertDbFreshness(descriptor, now,', 'FRESHNESS_INITIAL'],
    ['const pinnedHash =', 'ARTIFACT_BINDING'],
    ['const artifactHash =', 'ARTIFACT_READ'],
    ['if (!timingSafeEqual(artifactHash', 'ARTIFACT_HASH'],
    ['const dbHash =', 'DATABASE_READ'],
    ['if (!timingSafeEqual(dbHash', 'DATABASE_HASH'],
    ['assertDbFreshness(descriptor, options.now', 'FRESHNESS_FINAL'],
    ['return { kind:', 'COMPLETE'],
  ];
  const labels = new Map();
  for (const [prefix, label] of markers) {
    const hits = statements.filter((node) => node.getText(ast).startsWith(prefix));
    need(hits.length === 1, 'AF1327_BUNDLE_AST');
    labels.set(hits[0], label);
  }
  const mark = (label) => `__af1327Stage='${label}';\n`;
  edits.push({
    start: attempt.getStart(ast),
    end: attempt.getStart(ast),
    old: '',
    next: "let __af1327Stage='OPTIONS';\n",
  });
  for (const [node, label] of labels) {
    edits.push({ start: node.getStart(ast), end: node.getStart(ast), old: '', next: mark(label) });
  }
  const caught = attempt.catchClause?.block.statements;
  need(
    caught?.length === 1 && ts.isThrowStatement(caught[0]) && caught[0].getText(ast) === 'throw failure();',
    'AF1327_BUNDLE_AST',
  );
  const catchBody =
    "const __af1327Error=failure(); __af1327Failures.set(__af1327Error,Object.freeze({stage:__af1327Stage,code:'PREFLIGHT_FAILED'})); throw __af1327Error;";
  edits.push({
    start: caught[0].getStart(ast),
    end: caught[0].end,
    old: caught[0].getText(ast),
    next: catchBody,
  });
  let instrumented = source;
  for (const edit of [...edits].sort((a, b) => b.start - a.start)) {
    instrumented = instrumented.slice(0, edit.start) + edit.next + instrumented.slice(edit.end);
  }
  let recovered = instrumented;
  for (const edit of edits) {
    need(recovered.split(edit.next).length === 2, 'AF1327_BUNDLE_PROOF');
    recovered = recovered.replace(edit.next, edit.old);
  }
  need(recovered === source && sha(recovered) === BUNDLE_SOURCE_SHA256, 'AF1327_BUNDLE_PROOF');
  const firstFreshness = statements.findIndex((node) => labels.get(node) === 'FRESHNESS_INITIAL');
  need(firstFreshness > 0, 'AF1327_BUNDLE_AST');
  // This separately named prefix is NOT full preflight success. It stops before artifact/DB hashing.
  // Signature, canonical descriptor, pin bindings and metadata predicates are copied verbatim.
  const prefix = statements
    .slice(0, firstFreshness)
    .map((node) => (labels.has(node) ? mark(labels.get(node)) : '') + node.getText(ast))
    .join('\n');
  const pinIndex = statements.findIndex((node) => labels.get(node) === 'ARTIFACT_BINDING');
  need(
    pinIndex > firstFreshness &&
      statements[pinIndex + 1]
        .getText(ast)
        .startsWith('if (!timingSafeEqual(Buffer.from(descriptor.artifactSha256'),
    'AF1327_BUNDLE_AST',
  );
  const pinBinding = statements
    .slice(pinIndex, pinIndex + 2)
    .map((node) => node.getText(ast))
    .join('\n');
  const dates =
    `export async function __af1327Dates(options){let __af1327Stage='OPTIONS';try{${prefix}\n__af1327Stage='ARTIFACT_BINDING';${pinBinding}\n` +
    "__af1327Stage='DATE_FORMAT';for(const value of [descriptor.updatedAt,descriptor.downloadedAt,descriptor.nextUpdate])__af1327Timestamp(value);" +
    "__af1327Stage='POLICY';const at=Date.now();let policyUsable=true;try{evaluateDbPolicy(descriptor,__af1327Policy,at);}catch{policyUsable=false;}" +
    "return {version:1,kind:'AUTHENTICATED_DATES_ONLY',signatureVerified:true,metadataCoherent:true,pinsMatched:true,integrityComplete:false," +
    'observedAtUtc:new Date(at).toISOString(),updatedAt:descriptor.updatedAt,downloadedAt:descriptor.downloadedAt,nextUpdate:descriptor.nextUpdate,policy:__af1327Policy,policyUsable};' +
    `}catch{${catchBody}}}`;
  const extra =
    "\nconst __af1327Failures=new WeakMap();export function __af1327Diagnostic(error){return __af1327Failures.get(error)??{stage:'UNKNOWN',code:'UNKNOWN'};}\n" +
    `import {CURRENT_DB_POLICY as __af1327Policy,timestampNs as __af1327Timestamp} from '${POLICY_URL}';\n` +
    dates;
  const imported = instrumented.replace("from './cve-db-policy.mjs'", `from '${POLICY_URL}'`);
  need(imported !== instrumented, 'AF1327_BUNDLE_IMPORT');
  const compiled = ts.transpileModule(imported + extra, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
    reportDiagnostics: true,
  });
  need(
    !compiled.diagnostics?.some((d) => d.category === ts.DiagnosticCategory.Error),
    'AF1327_BUNDLE_TRANSPILE',
  );

  return Object.freeze({
    javascript: compiled.outputText,
    proof: Object.freeze({
      originalSha256: sha(source),
      recoveredSha256: sha(recovered),
      originalStatements: statements.length,
      stageAssignments: labels.size,
      predicatesChanged: false,
      genericFailureUnchanged: true,
    }),
  });
}

// Serialized observer body, no self-blocking builtins or app runtime/chain imports.
export async function bundleWorkerProgram(
  manifest,
  moduleUrl,
  mode,
  load = (specifier) => import(specifier),
) {
  let stage = 'SOURCE_BINDING',
    module;
  const emit = (value) => console.log(JSON.stringify(value));
  try {
    const fs = await load('node:fs'),
      crypto = await load('node:crypto');
    for (const [path, expected] of manifest) {
      const fd = fs.openSync(path, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
      try {
        const before = fs.fstatSync(fd);

        if (!before.isFile() || before.size > 65536) {
          throw Error();
        }

        const bytes = fs.readFileSync(fd),
          after = fs.fstatSync(fd);

        if (
          after.size !== before.size ||
          after.mtimeMs !== before.mtimeMs ||
          after.ctimeMs !== before.ctimeMs ||
          crypto.createHash('sha256').update(bytes).digest('hex') !== expected
        ) {
          throw Error();
        }
      } finally {
        fs.closeSync(fd);
      }
    }
    stage = 'CVE_CONFIG';
    const manifestDigest = process.env.SCAN_VULN_MANIFEST_DIGEST,
      artifactSha256 = process.env.SCAN_VULN_ARTIFACT_SHA256;

    if (
      process.env.SCAN_VULN_ENABLED !== 'true' ||
      !/^sha256:[a-f0-9]{64}$/.test(manifestDigest ?? '') ||
      !/^[a-f0-9]{64}$/.test(artifactSha256 ?? '')
    ) {
      throw Error();
    }

    stage = 'PUBLIC_TRUST';
    const trust = await load('./src/worker/vuln-db-trust.ts');
    const trustedPublicKeyPem = trust.readDbTrustPublicKey(trust.localDbTrustAnchorFromEnv());
    stage = 'MODULE_IMPORT';
    module = await load(moduleUrl);
    const policy = await load('./src/worker/cve-db-policy.mjs');
    const options = {
      directory: '/opt/release',
      trustedPublicKeyPem,
      expectedSigner: 'local-db-operator-v1',
      expectedSource: 'ghcr.io/aquasecurity/trivy-db@' + manifestDigest,
      expectedSchemaVersion: 2,
      expectedManifestDigest: manifestDigest,
      expectedArtifactSha256: artifactSha256,
      policy: policy.CURRENT_DB_POLICY,
    };
    stage = 'OBSERVER_CALL';

    if (mode === 'dates') {
      emit(await module.__af1327Dates(options));
    } else {
      await module.preflightVulnDbBundle(options);
      emit({ version: 1, kind: 'PREFLIGHT_STAGE_ONLY', stage: 'COMPLETE', code: 'NONE' });
    }
  } catch (error) {
    const diagnostic = module?.__af1327Diagnostic(error);
    emit({
      version: 1,
      kind: 'PREFLIGHT_STAGE_ONLY',
      stage: diagnostic?.stage ?? stage,
      code: diagnostic?.code ?? 'OBSERVATION_FAILED',
    });
  }
}
export function buildBundleProgram(mode = 'dates') {
  need(mode === 'dates' || mode === 'stages', 'AF1327_BUNDLE_MODE');
  const proofs = Object.entries(SOURCES).map(([name, digest]) => {
    const proof = capture(join(ROOT, name), 65536, true);
    need(sha(proof.bytes) === digest, 'AF1327_BUNDLE_SOURCE');

    return proof;
  });
  const instrumented = instrumentBundleSource(proofs[0].bytes.toString('utf8'));
  const moduleUrl = 'data:text/javascript;base64,' + Buffer.from(instrumented.javascript).toString('base64');
  const manifest = Object.entries(SOURCES).map(([name, digest]) => ['/app/' + name, digest]);
  const program =
    'await (' +
    bundleWorkerProgram.toString() +
    ')(' +
    JSON.stringify(manifest) +
    ',' +
    JSON.stringify(moduleUrl) +
    ',' +
    JSON.stringify(mode) +
    ');';
  need(Buffer.byteLength(program) <= 65536, 'AF1327_BUNDLE_PROGRAM_BOUND');
  const plan = Object.freeze({
    mode,
    program,
    sha256: sha(program),
    proof: instrumented.proof,
    verify() {
      proofs.forEach((proof) => proof.verify());
    },
  });
  programs.add(plan);

  return plan;
}
export function decodeBundleObservation(stdout) {
  if (typeof stdout !== 'string' || Buffer.byteLength(stdout) > 2048) {
    return null;
  }

  let value;
  try {
    value = JSON.parse(stdout);
  } catch {
    return null;
  }

  if (!value || stdout !== JSON.stringify(value) + '\n' || value.version !== 1) {
    return null;
  }

  if (value.kind === 'PREFLIGHT_STAGE_ONLY') {
    return equal(Object.keys(value).sort(), ['code', 'kind', 'stage', 'version']) &&
      BUNDLE_STAGES.includes(value.stage) &&
      ['NONE', 'PREFLIGHT_FAILED', 'OBSERVATION_FAILED', 'UNKNOWN'].includes(value.code) &&
      (value.code !== 'NONE' || value.stage === 'COMPLETE')
      ? value
      : null;
  }

  const date = (text) =>
    typeof text === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{1,9}Z$/.test(text);

  return value.kind === 'AUTHENTICATED_DATES_ONLY' &&
    equal(Object.keys(value).sort(), [
      'downloadedAt',
      'integrityComplete',
      'kind',
      'metadataCoherent',
      'nextUpdate',
      'observedAtUtc',
      'pinsMatched',
      'policy',
      'policyUsable',
      'signatureVerified',
      'updatedAt',
      'version',
    ]) &&
    value.signatureVerified === true &&
    value.metadataCoherent === true &&
    value.pinsMatched === true &&
    value.integrityComplete === false &&
    value.policy === 'cve-db-updated-at-14d-v2' &&
    typeof value.policyUsable === 'boolean' &&
    [value.observedAtUtc, value.updatedAt, value.downloadedAt, value.nextUpdate].every(date)
    ? value
    : null;
}
const CONTEXT_ARGS = ['context', 'inspect', 'desktop-linux', '--format', '{{json .Endpoints.docker.Host}}'];
const INFO_ARGS = ['info', '--format', '{"id":{{json .ID}}}'];
const INSPECT_ARGS = ['container', 'inspect', '--format', AF1327_WORKER_PROJECTION, INCIDENT.worker.id];
const executionArgs = (plan) => [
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
export function assertBundleObserverCommand(args, plan) {
  need(
    programs.has(plan) &&
      [CONTEXT_ARGS, INFO_ARGS, INSPECT_ARGS, executionArgs(plan)].some((allowed) => equal(args, allowed)),
    'AF1327_BUNDLE_COMMAND',
  );
}
export async function bundleObserverDocker(args, options, plan, execute = execFile) {
  assertBundleObserverCommand(args, plan);
  const isExec = equal(args, executionArgs(plan)),
    context = equal(args, CONTEXT_ARGS);
  need(
    Number.isSafeInteger(options.timeout) &&
      options.timeout > 0 &&
      options.timeout <= (isExec ? 15000 : 5000) &&
      options.env &&
      equal(
        Object.keys(options.env).sort(),
        context
          ? ['COMPOSE_DISABLE_ENV_FILE', 'HOME', 'PATH']
          : ['COMPOSE_DISABLE_ENV_FILE', 'DOCKER_HOST', 'HOME', 'PATH'],
      ) &&
      options.env.PATH === CLIENT_PATH &&
      options.env.COMPOSE_DISABLE_ENV_FILE === '1' &&
      typeof options.env.HOME === 'string' &&
      options.env.HOME.startsWith('/') &&
      (context || options.env.DOCKER_HOST === ENDPOINT),
    'AF1327_BUNDLE_CLIENT',
  );
  let stdoutBytes = null,
    stderrBytes = null,
    observation = null;
  try {
    const text = await runIsolatedDocker(args, options, (file, argv, settings, callback) =>
      execute(file, argv, { ...settings, maxBuffer: 65536 }, (error, out, err) => {
        stdoutBytes = typeof out === 'string' ? Buffer.byteLength(out) : null;
        stderrBytes = typeof err === 'string' ? Buffer.byteLength(err) : null;

        if (isExec && !error && stderrBytes === 0) {
          observation = decodeBundleObservation(out);
        }

        callback(error, isExec || error ? '' : out, '');
      }),
    );

    return { text: isExec ? null : text, observation, stdoutBytes, stderrBytes, failure: null };
  } catch (error) {
    return {
      text: null,
      observation: null,
      stdoutBytes,
      stderrBytes,
      failure: isolatedDockerDiagnostic(error)?.cause ?? 'DOCKER_FAILURE',
    };
  }
}

const stamp = (s) => [s.dev, s.ino, s.uid, s.mode, s.nlink, s.size, s.mtimeMs, s.ctimeMs];
const names = (path) => fs.readdirSync(path).sort();
function directory(path) {
  const first = fs.lstatSync(path);
  need(
    fs.realpathSync(path) === path &&
      first.isDirectory() &&
      !first.isSymbolicLink() &&
      first.uid === process.getuid() &&
      (first.mode & 0o7777) === 0o700,
    'AF1327_OBSERVER_DIRECTORY',
  );

  return () => {
    const next = fs.lstatSync(path);
    need(
      next.isDirectory() &&
        !next.isSymbolicLink() &&
        fs.realpathSync(path) === path &&
        equal([next.dev, next.ino, next.uid, next.mode], [first.dev, first.ino, first.uid, first.mode]),
      'AF1327_OBSERVER_DIRECTORY_DRIFT',
    );
  };
}

function capture(path, limit = 262144, source = false) {
  const read = () => {
    const before = fs.lstatSync(path);
    need(
      before.isFile() &&
        !before.isSymbolicLink() &&
        fs.realpathSync(path) === path &&
        before.nlink === 1 &&
        before.uid === process.getuid() &&
        before.size <= limit &&
        (source ? !(before.mode & 0o022) : (before.mode & 0o7777) === 0o600),
      'AF1327_OBSERVER_FILE',
    );
    const fd = fs.openSync(path, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    try {
      need(equal(stamp(before), stamp(fs.fstatSync(fd))), 'AF1327_OBSERVER_FILE_RACE');
      const bytes = fs.readFileSync(fd);
      need(
        equal(stamp(before), stamp(fs.fstatSync(fd))) && equal(stamp(before), stamp(fs.lstatSync(path))),
        'AF1327_OBSERVER_FILE_RACE',
      );

      return { bytes, identity: stamp(before) };
    } finally {
      fs.closeSync(fd);
    }
  };
  const first = read();

  return {
    ...first,
    verify() {
      const next = read();
      need(
        equal(first.identity, next.identity) && first.bytes.equals(next.bytes),
        'AF1327_OBSERVER_FILE_DRIFT',
      );
    },
  };
}

function metadataSeal(base) {
  const entries = [];
  function walk(path, depth) {
    need(depth <= 6 && entries.length < 256, 'AF1327_OBSERVER_EVIDENCE_BOUND');
    const s = fs.lstatSync(path);
    need(!s.isSymbolicLink() && s.uid === process.getuid(), 'AF1327_OBSERVER_EVIDENCE_OWNER');

    if (s.isDirectory()) {
      need((s.mode & 0o7777) === 0o700, 'AF1327_OBSERVER_EVIDENCE_MODE');
      const listing = names(path);
      entries.push({ path, directory: true, identity: [s.dev, s.ino, s.uid, s.mode], listing });
      for (const name of listing) {
        need(/^[a-zA-Z0-9_.-]{1,100}$/.test(name), 'AF1327_OBSERVER_EVIDENCE_NAME');
        walk(join(path, name), depth + 1);
      }
    } else {
      need(s.isFile() && s.nlink === 1 && (s.mode & 0o7777) === 0o600, 'AF1327_OBSERVER_EVIDENCE_FILE');
      entries.push({ path, directory: false, identity: stamp(s) });
    }
  }

  walk(base, 0);

  return () => {
    for (const entry of entries) {
      const s = fs.lstatSync(entry.path);
      need(
        !s.isSymbolicLink() &&
          (entry.directory
            ? s.isDirectory() &&
              equal(entry.identity, [s.dev, s.ino, s.uid, s.mode]) &&
              equal(entry.listing, names(entry.path))
            : s.isFile() && equal(entry.identity, stamp(s))),
        'AF1327_OBSERVER_EVIDENCE_DRIFT',
      );
    }
  };
}

export async function observeAf1327Bundle({
  root = ROOT,
  home = homedir(),
  mode = 'dates',
  run,
  inspectSupervisor = inspectDeploySupervisor,
  now = () => performance.now(),
} = {}) {
  need(mode === 'dates' || mode === 'stages', 'AF1327_BUNDLE_MODE');
  need(resolve(root) === root && fs.realpathSync(root) === root, 'AF1327_OBSERVER_ROOT');
  const end = now() + 60000;
  const remaining = (cap) => {
    const left = Math.floor(Math.min(cap, end - now()));
    need(Number.isFinite(left) && left > 0, 'AF1327_OBSERVER_DEADLINE');

    return left;
  };
  const state = join(root, STATE),
    parent = join(state, 'deploy-adapter-v1'),
    original = join(parent, INCIDENT.audit),
    child = join(original, FORWARD_AF1327_CHILD),
    lock = join(state, '.operation.lock');
  const guards = [state, parent, original, child, lock].map(directory);
  need(
    equal(names(original), [...FORWARD_AF1327_PREFIX, FORWARD_AF1327_CHILD].sort()) &&
      equal(names(child), ['adoption.json', 'engine.jsonl', 'failure.json']) &&
      equal(names(lock), ['deploy-adapter-owner.json']),
    'AF1327_OBSERVER_EXACT_PREFIX',
  );
  guards.push(metadataSeal(original));
  const proofs = [],
    read = (path, limit) => {
      const proof = capture(path, limit);
      proofs.push(proof);

      return JSON.parse(proof.bytes);
    };
  const ownerProof = capture(join(lock, 'deploy-adapter-owner.json'));
  proofs.push(ownerProof);
  need(
    equal(JSON.parse(ownerProof.bytes), { version: 2, nonce: INCIDENT.audit, kind: 'preserving-deployment' }),
    'AF1327_OBSERVER_OWNER',
  );
  const intent = read(join(original, 'intent.json')),
    recovery = read(join(original, 'recovery.json'));
  need(
    intent.version === 2 &&
      intent.kind === 'preserving-deployment' &&
      intent.project === PROJECT &&
      intent.nonce === INCIDENT.audit &&
      intent.mode === 'app' &&
      equal(intent.services, INCIDENT.services) &&
      intent.lifecycle === false &&
      intent.source === INCIDENT.source &&
      intent.adapter === INCIDENT.adapter &&
      intent.backendSource === INCIDENT.backend &&
      typeof intent.daemon === 'string' &&
      /^[a-zA-Z0-9:-]{8,128}$/.test(intent.daemon),
    'AF1327_OBSERVER_INTENT',
  );
  need(
    recovery.version === 2 &&
      recovery.project === PROJECT &&
      recovery.nonce === INCIDENT.audit &&
      recovery.daemon === intent.daemon &&
      equal(recovery.services, INCIDENT.services) &&
      equal(recovery.interruptedServices, INCIDENT.interruptedServices) &&
      recovery.migration === false &&
      recovery.historyMigration === 'none' &&
      recovery.historyVersion === 5 &&
      recovery.automaticDatabaseRollback === false,
    'AF1327_OBSERVER_RECOVERY',
  );
  need(
    equal(read(join(original, 'lease.json')), { version: 2, project: PROJECT, nonce: INCIDENT.audit }) &&
      equal(read(join(original, 'failure-switchservices.json')), INCIDENT.failure) &&
      equal(read(join(original, 'start-worker-complete.json')), { role: 'worker', ...INCIDENT.worker }) &&
      equal(read(join(original, 'start-worker-submission.json')), {
        role: 'worker',
        previous: INCIDENT.worker.id,
        image: INCIDENT.worker.image,
        recreate: false,
      }),
    'AF1327_OBSERVER_ORIGINAL_RECEIPTS',
  );
  const journal = capture(join(original, 'engine.jsonl'), 4 * 1024 ** 2);
  proofs.push(journal);
  const originalJournal = qualifyForwardAf1327Journal(journal.bytes.toString());
  const childJournal = capture(join(child, 'engine.jsonl'), 32768);
  proofs.push(childJournal);
  qualifyAf1327DiagnosticChild(childJournal.bytes.toString());
  need(
    equal(read(join(child, 'failure.json')), { version: 1, phase: 'qualified', ...INCIDENT.failure }),
    'AF1327_OBSERVER_CHILD_FAILURE',
  );
  const adoption = read(join(child, 'adoption.json')),
    { review, newSupervisorSession, ...authority } = adoption;
  need(
    adoption.version === 1 &&
      adoption.kind === 'exact-forward-ready-worker-af1327' &&
      adoption.audit === INCIDENT.audit &&
      adoption.originalSource === INCIDENT.source &&
      adoption.originalAdapter === INCIDENT.adapter &&
      adoption.backendSource === INCIDENT.backend &&
      adoption.source === INCIDENT.source &&
      equal(adoption.journal, originalJournal) &&
      equal(adoption.failure, INCIDENT.failure) &&
      hex(review) &&
      review === sha(JSON.stringify(authority)) &&
      hex(newSupervisorSession),
    'AF1327_OBSERVER_ADOPTION',
  );
  const oldSupervisor = read(join(original, 'supervisor.json')),
    supervisor = inspectSupervisor(root),
    lockStat = fs.lstatSync(lock);
  need(
    oldSupervisor.version === 1 &&
      hex(oldSupervisor.session) &&
      newSupervisorSession !== oldSupervisor.session &&
      equal(oldSupervisor.identity, supervisor) &&
      equal(adoption.supervisor, supervisor) &&
      equal(adoption.lock, {
        dev: lockStat.dev,
        ino: lockStat.ino,
        owner: { stamp: ownerProof.identity, sha256: sha(ownerProof.bytes) },
      }),
    'AF1327_OBSERVER_ADOPTION_OWNER',
  );
  const code = ['deploy-forward-af1327.mjs', 'deploy-forward-af1327-cli.mjs', 'deploy-adapter.mjs'].map(
    (name) => capture(join(root, 'scripts', name), 1024 ** 2, true),
  );
  proofs.push(...code);
  need(
    equal(
      adoption.code,
      code.slice(0, 2).map((p) => sha(p.bytes)),
    ) && adoption.qualifiedAdapter === sha(code[2].bytes),
    'AF1327_OBSERVER_EXECUTOR_DRIFT',
  );
  need(
    Array.isArray(adoption.current?.containers) && adoption.current.containers.length === 8,
    'AF1327_OBSERVER_ADOPTION_CONTROLS',
  );
  const expected = adoption.current.containers.find((c) => c.role === 'worker');
  need(
    expected?.Id === INCIDENT.worker.id &&
      expected.Image === INCIDENT.worker.image &&
      expected.process?.[0] === INCIDENT.worker.startedAt &&
      expected.Config?.WorkingDir === '/app/server/api' &&
      !Object.hasOwn(expected.Config, 'Env'),
    'AF1327_OBSERVER_WORKER_AUTHORITY',
  );
  const plan = buildBundleProgram(mode),
    verify = () => {
      remaining(60000);
      guards.forEach((check) => check());
      proofs.forEach((proof) => proof.verify());
      plan.verify();
      need(equal(inspectSupervisor(root), supervisor), 'AF1327_OBSERVER_SUPERVISOR_DRIFT');
    };
  const transport = run ?? ((args, options) => bundleObserverDocker(args, options, plan));
  const env = { PATH: CLIENT_PATH, HOME: home, COMPOSE_DISABLE_ENV_FILE: '1' };
  const dispatch = async (args, connected = true) => {
    assertBundleObserverCommand(args, plan);
    verify();
    const isExec = equal(args, executionArgs(plan));
    const value = await transport(
      args,
      {
        root,
        env: { ...env, ...(connected ? { DOCKER_HOST: ENDPOINT } : {}) },
        timeout: remaining(isExec ? 15000 : 5000),
      },
      plan,
    );
    verify();
    need(
      value &&
        equal(Object.keys(value).sort(), ['failure', 'observation', 'stderrBytes', 'stdoutBytes', 'text']) &&
        [value.stdoutBytes, value.stderrBytes].every(
          (n) => n === null || (Number.isSafeInteger(n) && n >= 0 && n <= 131072),
        ) &&
        (value.failure === null ||
          ['OUTPUT_LIMIT', 'TIMEOUT', 'SPAWN', 'EXIT_NONZERO', 'DOCKER_FAILURE'].includes(value.failure)) &&
        (isExec
          ? value.text === null
          : value.observation === null &&
            (value.failure ? value.text === null : typeof value.text === 'string')) &&
        (value.observation === null ||
          (isExec &&
            value.failure === null &&
            value.stderrBytes === 0 &&
            equal(decodeBundleObservation(JSON.stringify(value.observation) + '\n'), value.observation))),
      'AF1327_BUNDLE_PROTOCOL',
    );

    return value;
  };
  const observation = async () => {
    const context = await dispatch(CONTEXT_ARGS, false);
    need(
      !context.failure && context.stderrBytes === 0 && JSON.parse(context.text) === ENDPOINT,
      'AF1327_OBSERVER_LOCAL_ENDPOINT',
    );
    const info = await dispatch(INFO_ARGS);
    need(
      !info.failure && info.stderrBytes === 0 && equal(JSON.parse(info.text), { id: intent.daemon }),
      'AF1327_OBSERVER_DAEMON_DRIFT',
    );
    const row = await dispatch(INSPECT_ARGS);
    need(!row.failure && row.stderrBytes === 0, 'AF1327_OBSERVER_WORKER_INSPECT');
    const value = JSON.parse(row.text),
      safe = value.processSafe;
    delete value.processSafe;
    need(
      value.Config?.__diagnoseEnd === null && !Object.hasOwn(value.Config, 'Env'),
      'AF1327_OBSERVER_INSPECT_PROJECTION',
    );
    delete value.Config.__diagnoseEnd;
    value.Mounts.sort((a, b) => a.Destination.localeCompare(b.Destination));
    need(
      safe === true &&
        equal(value, expected) &&
        value.Name === '/' + PROJECT + '-worker-1' &&
        value.Config.Labels?.['com.docker.compose.project'] === PROJECT &&
        value.Config.Labels?.['com.docker.compose.service'] === 'worker' &&
        value.Config.Labels?.['org.diplom.public-image-stand'] === 'v1' &&
        value.process[2] === true &&
        value.process[3] === 'running' &&
        Number.isSafeInteger(value.process[4]) &&
        value.process[4] > 0 &&
        value.process[5] === 0 &&
        value.process[6] === 0,
      'AF1327_OBSERVER_WORKER_DRIFT',
    );

    return value;
  };
  const before = await observation(),
    execution = await dispatch(executionArgs(plan)),
    after = await observation();
  need(equal(before, after), 'AF1327_OBSERVER_POST_EXEC_DRIFT');
  verify();

  return {
    version: 1,
    audit: INCIDENT.audit,
    mode,
    observational: true,
    hold: true,
    retry: false,
    lifecycle: false,
    workerUnchanged: true,
    evidenceUnchanged: true,
    originalSettlementUnknown: true,
    childSettlementUnknown: true,
    programSha256: plan.sha256,
    proof: plan.proof,
    observation: execution.observation ?? {
      version: 1,
      kind: 'PREFLIGHT_STAGE_ONLY',
      stage: 'UNKNOWN',
      code: 'UNKNOWN',
    },
    transport: execution.failure,
    stdoutBytes: execution.stdoutBytes,
    stderrBytes: execution.stderrBytes,
  };
}
export function parseBundleObserver(argv) {
  need(Array.isArray(argv) && argv.every((value) => typeof value === 'string'), 'AF1327_BUNDLE_USAGE');

  if (argv.length === 0 || (argv.length === 1 && ['--help', '-h'].includes(argv[0]))) {
    return { help: true };
  }

  need(
    argv.length === 1 && ['--dates-readonly', '--stage-readonly'].includes(argv[0]),
    'AF1327_BUNDLE_USAGE',
  );

  return { mode: argv[0] === '--dates-readonly' ? 'dates' : 'stages' };
}
export async function bundleObserverMain(
  argv = process.argv.slice(2),
  { observe = observeAf1327Bundle, log = console.log } = {},
) {
  try {
    const options = parseBundleObserver(argv);

    if (options.help) {
      log(BUNDLE_OBSERVER_HELP);

      return 0;
    }

    log(JSON.stringify({ ok: true, ...(await observe(options)) }));

    return 0;
  } catch (error) {
    log(
      JSON.stringify({
        ok: false,
        code: bundleObserverDiagnostic(error),
        hold: true,
        retry: false,
        lifecycle: false,
      }),
    );

    return 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await bundleObserverMain();
}
