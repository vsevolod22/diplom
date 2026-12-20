#!/usr/bin/env node
// One fixed observational exec. This is neither recovery nor a modified/self-guarded probe.
import * as fs from 'node:fs';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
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

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const CLIENT_PATH = '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin';
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const hex = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const failures = new WeakMap();
function need(ok, code) {
  if (!ok) {
    const error = new Error(code);
    failures.set(error, code);
    throw error;
  }
}

export const observeReadyDiagnostic = (error) => failures.get(error) ?? 'AF1327_OBSERVER_REFUSED';
export const AF1327_READY_PROGRAM_SHA256 = '3be677d4545105bec4eb695df7510868690a061db439fe50775d2099deccffd5';
// Exact original a440 operations+CVE assembly: 1955 bytes, no inserted instrumentation.
// Its ONLY network calls are existing chainReady: egress:8080 and 1.1.1.1:443.
// The ghcr.io string below is signed-bundle identity comparison, not a fetch URL.
export const AF1327_READY_PROGRAM = `import * as z from 'node:zlib';import {PUBLIC_IMAGE_RESOURCE_POLICY as policy,PUBLIC_IMAGE_CHECKS_VERSION as checks,PUBLIC_IMAGE_LIMITS as limits} from './src/oci/public-image-policy.ts';import {publicResourceEnvelope} from './src/worker/worker-runtime.ts';if(typeof z.createZstdDecompress!=='function'||policy!=='public-hub-resources-v2'||checks!=='trivy-0.69.3-public-archive-v2'||limits.compressedLayer!==256*1024**2||limits.compressedTotal!==768*1024**2||limits.wireBytes!==800*1024**2||limits.expandedLayer!==512*1024**2||limits.expandedTotal!==1024**3||limits.scratchBytes!==2*1024**3||limits.deadlineMs!==180000||!publicResourceEnvelope())throw Error('RESOURCE_CONTRACT');import {localDbTrustAnchorFromEnv,readDbTrustPublicKey} from './src/worker/vuln-db-trust.ts';
import {preflightVulnDbBundle} from './src/worker/vuln-db-bundle.ts';
import {CURRENT_DB_POLICY} from './src/worker/cve-db-policy.mjs';
import {chainReady} from './src/scans/scan-readiness.ts';
import {lstat} from 'node:fs/promises';
const e=process.env;
if(e.SCAN_VULN_ENABLED!=='true')throw Error('CVE_CONFIG');if(!await chainReady()){console.log('{"ready":false,"reason":"CHAIN_NOT_READY"}');}else{
const {identity}=await preflightVulnDbBundle({directory:'/opt/release',trustedPublicKeyPem:readDbTrustPublicKey(localDbTrustAnchorFromEnv()),expectedSigner:'local-db-operator-v1',expectedSource:'ghcr.io/aquasecurity/trivy-db@'+e.SCAN_VULN_MANIFEST_DIGEST,expectedSchemaVersion:2,expectedManifestDigest:e.SCAN_VULN_MANIFEST_DIGEST,expectedArtifactSha256:e.SCAN_VULN_ARTIFACT_SHA256,policy:CURRENT_DB_POLICY});
if(e.TRIVY_CACHE_DIR){for(const n of ['','/trivy.db','/metadata.json']){const a=await lstat('/opt/release/db'+n),b=await lstat('/tmp/trivy/db'+n);if(a.isSymbolicLink()||b.isSymbolicLink()||a.dev!==b.dev||a.ino!==b.ino)throw Error('cache');}}
console.log(JSON.stringify({ready:true,manifest:identity.manifestDigest,bundle:identity.artifactSha256,db:identity.dbSha256}));
}`;
need(
  Buffer.byteLength(AF1327_READY_PROGRAM) === 1955 &&
    sha(AF1327_READY_PROGRAM) === AF1327_READY_PROGRAM_SHA256,
  'AF1327_OBSERVER_PROGRAM_CHANGED',
);
// Linux cgroup v2 memory.current is the memory-usage projection. These are observations,
// not changes to limits; counters are cumulative and include this observer's own process.
export function snapshotAf1327Resources(read) {
  const scalar = (text, unlimited = false) => {
    if (typeof text !== 'string' || text.length > 64) {
      throw Error();
    }

    const value = text.trim();

    if (unlimited && value === 'max') {
      return value;
    }

    if (!/^(0|[1-9][0-9]*)$/.test(value)) {
      throw Error();
    }

    const number = Number(value);

    if (!Number.isSafeInteger(number)) {
      throw Error();
    }

    return number;
  };
  const events = (text, required, optional = []) => {
    if (typeof text !== 'string' || text.length > 1024) {
      throw Error();
    }

    const result = {};
    for (const line of text.trim().split('\n')) {
      const match = /^([a-z_]+) ([0-9]+)$/.exec(line);

      if (!match || ![...required, ...optional].includes(match[1]) || Object.hasOwn(result, match[1])) {
        throw Error();
      }

      result[match[1]] = scalar(match[2]);
    }

    if (required.some((name) => !Object.hasOwn(result, name))) {
      throw Error();
    }

    return Object.fromEntries([...required, ...optional].map((name) => [name, result[name] ?? null]));
  };
  let pids = { status: 'READ_FAILED', current: null, max: null, maxEvents: null };
  let memory = { status: 'READ_FAILED', usageBytes: null, maxBytes: null, events: null };
  try {
    const current = scalar(read('/sys/fs/cgroup/pids.current'));
    const max = scalar(read('/sys/fs/cgroup/pids.max'), true);
    const counters = events(read('/sys/fs/cgroup/pids.events'), ['max']);
    pids = { status: 'OK', current, max, maxEvents: counters.max };
  } catch {
    /* No raw read/parse error escapes. */
  }
  try {
    const usageBytes = scalar(read('/sys/fs/cgroup/memory.current'));
    const maxBytes = scalar(read('/sys/fs/cgroup/memory.max'), true);
    const counters = events(
      read('/sys/fs/cgroup/memory.events'),
      ['low', 'high', 'max', 'oom', 'oom_kill'],
      ['oom_group_kill'],
    );
    memory = { status: 'OK', usageBytes, maxBytes, events: counters };
  } catch {
    /* Unsupported/malformed kernel evidence is READ_FAILED, never guessed. */
  }

  return { version: 1, pids, memory };
}
export const AF1327_RESOURCE_PROGRAM =
  "import {openSync,readSync,closeSync,constants} from 'node:fs';\nconst snapshot=(" +
  snapshotAf1327Resources.toString() +
  ");\nconst read=path=>{const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);try{const b=Buffer.alloc(1025);const n=readSync(fd,b,0,b.length,null);if(n<1||n>1024)throw Error();return b.subarray(0,n).toString('utf8');}finally{closeSync(fd);}};\nconsole.log(JSON.stringify(snapshot(read)));";
export const AF1327_RESOURCE_PROGRAM_SHA256 = sha(AF1327_RESOURCE_PROGRAM);
export const AF1327_OBSERVE_READY_HELP =
  'Usage: node scripts/deploy-af1327-observe-ready.mjs --check-readonly | --check-resources-readonly\n' +
  'ONE LIVE unchanged readiness exec for the fixed AF1327 worker. Original internal chainReady TCP to egress:8080 and 1.1.1.1:443 only; ' +
  'not public host 127.0.0.1:8080. No wrapper HTTP, other network/URL, provider, scan, lifecycle, recovery, retry or evidence writes. ' +
  'Resource mode instead runs ONE fixed builtin-fs-only cgroup projection: no tsx, app imports or network; never automatic fallback. ' +
  'Final diagnostic revision: UNKNOWN means STOP_OPERATOR_REQUIRED, no further probing/enum growth. ' +
  'Default/help inert. Independent review8 and separate parent permission required before ANY actual invocation.';

const ERROR_CODES = new Set([
  'ERR_MODULE_NOT_FOUND',
  'MODULE_NOT_FOUND',
  'ERR_MODULE_SYNTAX',
  'ERR_MODULE_SYNTAX_DETECTED',
  'ERR_UNKNOWN_FILE_EXTENSION',
  'ERR_PACKAGE_PATH_NOT_EXPORTED',
  'ERR_UNSUPPORTED_ESM_URL_SCHEME',
  'ERR_REQUIRE_ESM',
  'ERR_IMPORT_ATTRIBUTE_MISSING',
  'ERR_DLOPEN_FAILED',
  'ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX',
  'ERR_WORKER_INIT_FAILED',
  'EAGAIN',
  'ENOMEM',
]);
const CATEGORIES = new Set([
  'RESOURCE_CONTRACT',
  'CVE_CONFIG',
  'CVE_CACHE_IDENTITY',
  'EXPORT_MISSING',
  'SYNTAX',
  'LOADER',
  'OCI_EXEC_FAILURE',
  'RESOURCE_EXHAUSTED',
  'WORKER_SPAWN_FAILURE',
  'ESBUILD_TRANSFORM_FAILURE',
  'ESBUILD_SERVICE_FAILURE',
  'UNKNOWN',
]);
const MODULES = new Set(['public-image-policy', 'worker-runtime', 'OTHER']);
const unknown = () => ({ category: 'UNKNOWN', errorCode: 'NONE', module: 'OTHER' });
function moduleCategory(specifier) {
  if (/(?:^|\/)public-image-policy\.(?:ts|js|mjs)$/.test(specifier)) {
    return 'public-image-policy';
  }

  if (/(?:^|\/)worker-runtime\.(?:ts|js|mjs)$/.test(specifier)) {
    return 'worker-runtime';
  }

  return 'OTHER';
}

// Closed, anchored producer formats only. No path/message/stack/error digest is returned.
function resourceCode(message) {
  if (message === 'EAGAIN' || message === 'ENOMEM') {
    return message;
  }

  if (
    /^(?:[Rr]esource temporarily unavailable|(?:runtime\/cgo: )?pthread_create(?: failed)?: Resource temporarily unavailable)$/.test(
      message,
    )
  ) {
    return 'EAGAIN';
  }

  if (
    /^(?:[Cc]annot allocate memory|(?:runtime\/cgo: )?pthread_create(?: failed)?: Cannot allocate memory)$/.test(
      message,
    )
  ) {
    return 'ENOMEM';
  }

  const spawn =
    /^(?:The service (?:was stopped|is no longer running): )?spawn(?:Sync)? [^\r\n]+ (EAGAIN|ENOMEM)$/.exec(
      message,
    );

  if (spawn) {
    return spawn[1];
  }

  const thread = /^runtime: failed to create new OS thread \(have [0-9]+ already; errno=(11|12)\)$/.exec(
    message,
  );

  return thread ? (thread[1] === '11' ? 'EAGAIN' : 'ENOMEM') : null;
}

function externalFailure(line) {
  const code = resourceCode(line);

  if (code) {
    return { category: 'RESOURCE_EXHAUSTED', errorCode: code, module: 'OTHER' };
  }

  if (line === 'fatal error: newosproc' || line === 'fatal error: out of memory') {
    return { category: 'RESOURCE_EXHAUSTED', errorCode: 'NONE', module: 'OTHER' };
  }

  if (
    /^OCI runtime exec failed: [^\r\n]+$/.test(line) ||
    /^runc (?:exec|create) failed: unable to [^\r\n]+$/.test(line)
  ) {
    return { category: 'OCI_EXEC_FAILURE', errorCode: 'NONE', module: 'OTHER' };
  }

  if (/^Transform failed with [0-9]+ errors?:$/.test(line)) {
    return { category: 'ESBUILD_TRANSFORM_FAILURE', errorCode: 'NONE', module: 'OTHER' };
  }

  if (/^The service (?:was stopped|is no longer running)(?:: [^\r\n]+)?$/.test(line)) {
    return { category: 'ESBUILD_SERVICE_FAILURE', errorCode: 'NONE', module: 'OTHER' };
  }

  return null;
}

// Ignore eval source and stack frames. Select the first anchored exception/producer line.
// In particular the echoed exact program contains BOTH Error('RESOURCE_CONTRACT') and CVE_CONFIG.
export function classifyAf1327ReadyStderr(stderr) {
  if (typeof stderr !== 'string' || Buffer.byteLength(stderr) > 65536) {
    return unknown();
  }

  const lines = stderr.split(/\r?\n/);
  let match;
  for (const line of lines.slice(0, 128)) {
    if (line.length > 4096 || /^\s/.test(line)) {
      continue;
    }

    match =
      /^(Error|SyntaxError|TypeError|ReferenceError|RangeError|EvalError|URIError)(?: \[([A-Z][A-Z0-9_]{1,79})\])?: (.*)$/.exec(
        line,
      );

    if (match) {
      break;
    }

    const external = externalFailure(line);

    if (external) {
      return external;
    }
  }

  if (!match) {
    return unknown();
  }

  const [, kind, code, message] = match;
  const result = {
    category: 'UNKNOWN',
    errorCode: code ? (ERROR_CODES.has(code) ? code : 'OTHER') : 'NONE',
    module: 'OTHER',
  };

  if (message === 'RESOURCE_CONTRACT' && kind === 'Error') {
    result.category = 'RESOURCE_CONTRACT';
  } else if (message === 'CVE_CONFIG' && kind === 'Error') {
    result.category = 'CVE_CONFIG';
  } else if (message === 'cache' && kind === 'Error') {
    result.category = 'CVE_CACHE_IDENTITY';
  } else if (kind === 'Error' && (code === 'EAGAIN' || code === 'ENOMEM' || resourceCode(message))) {
    result.category = 'RESOURCE_EXHAUSTED';

    if (!code) {
      result.errorCode = resourceCode(message);
    }
  } else if (code === 'ERR_WORKER_INIT_FAILED') {
    result.category = 'WORKER_SPAWN_FAILURE';
  } else if (kind === 'Error' && /^Transform failed with [0-9]+ errors?:$/.test(message)) {
    result.category = 'ESBUILD_TRANSFORM_FAILURE';
  } else if (
    kind === 'Error' &&
    /^The service (?:was stopped|is no longer running)(?:: [^\r\n]+)?$/.test(message)
  ) {
    result.category = 'ESBUILD_SERVICE_FAILURE';
  } else if (
    /^(?:The requested module ['"][^'"\r\n]+['"] does not provide an export named ['"][A-Za-z_$][\w$]*['"]|Named export ['"][A-Za-z_$][\w$]*['"] not found\. The requested module ['"][^'"\r\n]+['"] is a CommonJS module(?:,.*)?)$/.test(
      message,
    )
  ) {
    result.category = 'EXPORT_MISSING';
  } else if (
    kind === 'SyntaxError' ||
    code === 'ERR_MODULE_SYNTAX' ||
    code === 'ERR_MODULE_SYNTAX_DETECTED'
  ) {
    result.category = 'SYNTAX';
  } else if (code && ERROR_CODES.has(code)) {
    result.category = 'LOADER';
  }

  let specifier = /^Cannot find module ['"]([^'"\r\n]+)['"](?: imported from .*)?$/.exec(message)?.[1];
  specifier ??= /^The requested module ['"]([^'"\r\n]+)['"] does not provide an export named /.exec(
    message,
  )?.[1];
  specifier ??=
    /^Named export ['"][A-Za-z_$][\w$]*['"] not found\. The requested module ['"]([^'"\r\n]+)['"] is a CommonJS module/.exec(
      message,
    )?.[1];

  if (specifier) {
    result.module = moduleCategory(specifier);
  }

  return result;
}
export function decodeAf1327ReadyOutput(stdout) {
  if (typeof stdout !== 'string' || Buffer.byteLength(stdout) > 512) {
    return null;
  }

  let value;
  try {
    value = JSON.parse(stdout);
  } catch {
    return null;
  }

  if (!value || stdout !== JSON.stringify(value) + '\n') {
    return null;
  }

  if (equal(value, { ready: false, reason: 'CHAIN_NOT_READY' })) {
    return value;
  }

  if (
    equal(Object.keys(value).sort(), ['bundle', 'db', 'manifest', 'ready']) &&
    value.ready === true &&
    typeof value.manifest === 'string' &&
    /^sha256:[a-f0-9]{64}$/.test(value.manifest) &&
    hex(value.bundle) &&
    hex(value.db)
  ) {
    return value;
  }

  return null;
}
export function decodeAf1327ResourceOutput(stdout) {
  if (typeof stdout !== 'string' || Buffer.byteLength(stdout) > 2048) {
    return null;
  }

  let value;
  try {
    value = JSON.parse(stdout);
  } catch {
    return null;
  }
  const number = (v) => Number.isSafeInteger(v) && v >= 0,
    limit = (v) => v === 'max' || number(v);

  if (
    !value ||
    stdout !== JSON.stringify(value) + '\n' ||
    !equal(Object.keys(value).sort(), ['memory', 'pids', 'version']) ||
    value.version !== 1
  ) {
    return null;
  }

  const { pids, memory } = value;

  if (!pids || !equal(Object.keys(pids).sort(), ['current', 'max', 'maxEvents', 'status'])) {
    return null;
  }

  if (
    pids.status === 'OK'
      ? !(number(pids.current) && limit(pids.max) && number(pids.maxEvents))
      : !(
          pids.status === 'READ_FAILED' &&
          pids.current === null &&
          pids.max === null &&
          pids.maxEvents === null
        )
  ) {
    return null;
  }

  if (!memory || !equal(Object.keys(memory).sort(), ['events', 'maxBytes', 'status', 'usageBytes'])) {
    return null;
  }

  if (memory.status === 'READ_FAILED') {
    return memory.events === null && memory.maxBytes === null && memory.usageBytes === null ? value : null;
  }

  if (
    memory.status !== 'OK' ||
    !number(memory.usageBytes) ||
    !limit(memory.maxBytes) ||
    !memory.events ||
    !equal(Object.keys(memory.events).sort(), ['high', 'low', 'max', 'oom', 'oom_group_kill', 'oom_kill']) ||
    !['low', 'high', 'max', 'oom', 'oom_kill'].every((key) => number(memory.events[key])) ||
    !(memory.events.oom_group_kill === null || number(memory.events.oom_group_kill))
  ) {
    return null;
  }

  return value;
}
const CONTEXT_ARGS = ['context', 'inspect', 'desktop-linux', '--format', '{{json .Endpoints.docker.Host}}'];
const INFO_ARGS = ['info', '--format', '{"id":{{json .ID}}}'];
const INSPECT_ARGS = ['container', 'inspect', '--format', AF1327_WORKER_PROJECTION, INCIDENT.worker.id];
const EXEC_ARGS = [
  'container',
  'exec',
  INCIDENT.worker.id,
  'node',
  '--import',
  'tsx',
  '--input-type=module',
  '-e',
  AF1327_READY_PROGRAM,
];
const RESOURCE_EXEC_ARGS = [
  'container',
  'exec',
  INCIDENT.worker.id,
  'node',
  '--input-type=module',
  '-e',
  AF1327_RESOURCE_PROGRAM,
];
export function assertAf1327ObserverCommand(args) {
  need(
    [CONTEXT_ARGS, INFO_ARGS, INSPECT_ARGS, EXEC_ARGS, RESOURCE_EXEC_ARGS].some((allowed) =>
      equal(args, allowed),
    ),
    'AF1327_OBSERVER_COMMAND',
  );
}
// stderr exists only in this callback. Neither raw stream reaches errors, results, stdout or disk.
export async function af1327ObserverDocker(args, options, execute = execFile) {
  assertAf1327ObserverCommand(args);
  const isResource = equal(args, RESOURCE_EXEC_ARGS),
    isExec = isResource || equal(args, EXEC_ARGS),
    context = equal(args, CONTEXT_ARGS);
  need(
    options &&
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
    'AF1327_OBSERVER_CLIENT',
  );
  let stdoutBytes = null,
    stderrBytes = null,
    classification = unknown(),
    readiness = null,
    resources = null;
  try {
    const text = await runIsolatedDocker(args, options, (file, argv, settings, callback) =>
      execute(file, argv, { ...settings, maxBuffer: 65536 }, (error, out, err) => {
        stdoutBytes = typeof out === 'string' ? Buffer.byteLength(out) : null;
        stderrBytes = typeof err === 'string' ? Buffer.byteLength(err) : null;

        if (isExec) {
          classification = classifyAf1327ReadyStderr(err);

          if (!error && stderrBytes === 0) {
            if (isResource) {
              resources = decodeAf1327ResourceOutput(out);
            } else {
              readiness = decodeAf1327ReadyOutput(out);
            }
          }
        }

        callback(error, isExec || error ? '' : out, '');
      }),
    );

    return {
      text: isExec ? null : text,
      readiness,
      resources,
      classification,
      stdoutBytes,
      stderrBytes,
      failure: null,
      exitCode: 0,
      signal: null,
    };
  } catch (error) {
    const diagnostic = isolatedDockerDiagnostic(error);

    return {
      text: null,
      readiness: null,
      resources: null,
      classification,
      stdoutBytes,
      stderrBytes,
      failure: diagnostic?.cause ?? 'DOCKER_FAILURE',
      exitCode: diagnostic?.exitCode ?? null,
      signal: diagnostic?.signal ?? null,
    };
  }
}

const stamp = (s) => [s.dev, s.ino, s.uid, s.mode, s.nlink, s.size, s.mtimeMs, s.ctimeMs];
const names = (path) => fs.readdirSync(path).sort();
// Admission is kept local because the old module does not export a prepare-only executor.
// Only its already-public inert projection, endpoint and child parser are reused above.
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

// No recipe/env/SQLite contents: opaque metadata seal only. Selected nonsecret receipts are byte-sealed separately.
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

function validTransport(value, isExec, isResource) {
  const keys = [
    'text',
    'readiness',
    'resources',
    'classification',
    'stdoutBytes',
    'stderrBytes',
    'failure',
    'exitCode',
    'signal',
  ];
  need(
    value &&
      equal(Object.keys(value).sort(), keys.sort()) &&
      [value.stdoutBytes, value.stderrBytes].every(
        (n) => n === null || (Number.isSafeInteger(n) && n >= 0 && n <= 131072),
      ) &&
      (value.failure === null ||
        ['OUTPUT_LIMIT', 'TIMEOUT', 'SPAWN', 'EXIT_NONZERO', 'DOCKER_FAILURE'].includes(value.failure)) &&
      (value.exitCode === null ||
        (Number.isInteger(value.exitCode) && value.exitCode >= 0 && value.exitCode <= 255)) &&
      [null, 'SIGKILL', 'SIGTERM', 'SIGABRT', 'SIGPIPE', 'SIGSEGV', 'SIGINT'].includes(value.signal),
    'AF1327_OBSERVER_TRANSPORT',
  );
  const c = value.classification;
  need(
    c &&
      equal(Object.keys(c).sort(), ['category', 'errorCode', 'module']) &&
      CATEGORIES.has(c.category) &&
      MODULES.has(c.module) &&
      (['NONE', 'OTHER'].includes(c.errorCode) || ERROR_CODES.has(c.errorCode)),
    'AF1327_OBSERVER_CLASSIFIER',
  );
  need(
    isExec
      ? value.text === null
      : (value.failure ? value.text === null : typeof value.text === 'string') && value.readiness === null,
    'AF1327_OBSERVER_TRANSPORT',
  );
  need(
    value.readiness === null ||
      (isExec &&
        !isResource &&
        value.failure === null &&
        value.stderrBytes === 0 &&
        equal(decodeAf1327ReadyOutput(JSON.stringify(value.readiness) + '\n'), value.readiness)),
    'AF1327_OBSERVER_READY_PROTOCOL',
  );
  need(
    value.resources === null ||
      (isResource &&
        value.readiness === null &&
        value.failure === null &&
        value.stderrBytes === 0 &&
        equal(decodeAf1327ResourceOutput(JSON.stringify(value.resources) + '\n'), value.resources)),
    'AF1327_OBSERVER_RESOURCE_PROTOCOL',
  );
}

export async function observeAf1327Ready({
  root = ROOT,
  home = homedir(),
  run = af1327ObserverDocker,
  mode = 'ready',
  inspectSupervisor = inspectDeploySupervisor,
  now = () => performance.now(),
} = {}) {
  need(mode === 'ready' || mode === 'resources', 'AF1327_OBSERVER_MODE');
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
  const verify = () => {
    remaining(60000);
    guards.forEach((check) => check());
    proofs.forEach((proof) => proof.verify());
    need(equal(inspectSupervisor(root), supervisor), 'AF1327_OBSERVER_SUPERVISOR_DRIFT');
  };
  const env = { PATH: CLIENT_PATH, HOME: home, COMPOSE_DISABLE_ENV_FILE: '1' };
  const selectedExec = mode === 'resources' ? RESOURCE_EXEC_ARGS : EXEC_ARGS;
  const dispatch = async (args, connected = true) => {
    assertAf1327ObserverCommand(args);
    verify();
    const isResource = equal(args, RESOURCE_EXEC_ARGS),
      isExec = isResource || equal(args, EXEC_ARGS);
    const value = await run(args, {
      root,
      env: { ...env, ...(connected ? { DOCKER_HOST: ENDPOINT } : {}) },
      timeout: remaining(isExec ? 15000 : 5000),
    });
    verify();
    validTransport(value, isExec, isResource);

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
    execution = await dispatch(selectedExec),
    after = await observation();
  need(equal(before, after), 'AF1327_OBSERVER_POST_EXEC_DRIFT');
  verify();
  const observationResult =
    execution.resources !== null
      ? { kind: 'RESOURCE_JSON', resources: execution.resources }
      : execution.readiness !== null
        ? { kind: 'READY_JSON', readiness: execution.readiness }
        : {
            kind: execution.failure ? 'EXEC_FAILURE' : 'PROTOCOL_FAILURE',
            classification: execution.classification,
          };
  const operatorRequired =
    observationResult.classification?.category === 'UNKNOWN' ||
    execution.resources?.pids.status === 'READ_FAILED' ||
    execution.resources?.memory.status === 'READ_FAILED';

  return {
    version: 1,
    audit: INCIDENT.audit,
    mode,
    observational: true,
    lifecycle: false,
    hold: true,
    retry: false,
    workerUnchanged: true,
    evidenceUnchanged: true,
    finalDiagnostic: true,
    nextAction: operatorRequired ? 'STOP_OPERATOR_REQUIRED' : 'OPERATOR_REVIEW_ONLY',
    originalSettlementUnknown: true,
    childSettlementUnknown: true,
    programSha256: mode === 'resources' ? AF1327_RESOURCE_PROGRAM_SHA256 : AF1327_READY_PROGRAM_SHA256,
    ...observationResult,
    transport: execution.failure,
    exitCode: execution.exitCode,
    signal: execution.signal,
    stdoutBytes: execution.stdoutBytes,
    stderrBytes: execution.stderrBytes,
  };
}
export function parseAf1327ObserveReady(argv) {
  need(Array.isArray(argv) && argv.every((value) => typeof value === 'string'), 'AF1327_OBSERVER_USAGE');

  if (argv.length === 0 || (argv.length === 1 && ['--help', '-h'].includes(argv[0]))) {
    return { help: true };
  }

  if (equal(argv, ['--check-resources-readonly'])) {
    return { checkReadonly: true, mode: 'resources' };
  }

  need(equal(argv, ['--check-readonly']), 'AF1327_OBSERVER_USAGE');

  return { checkReadonly: true };
}
export async function af1327ObserveReadyMain(
  argv = process.argv.slice(2),
  { observe = observeAf1327Ready, log = console.log } = {},
) {
  try {
    const options = parseAf1327ObserveReady(argv);

    if (options.help) {
      log(AF1327_OBSERVE_READY_HELP);

      return 0;
    }

    log(
      JSON.stringify({
        ok: true,
        ...(await (options.mode === 'resources' ? observe({ mode: 'resources' }) : observe())),
      }),
    );

    return 0;
  } catch (error) {
    log(
      JSON.stringify({
        ok: false,
        code: observeReadyDiagnostic(error),
        hold: true,
        retry: false,
        lifecycle: false,
      }),
    );

    return 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await af1327ObserveReadyMain();
}
