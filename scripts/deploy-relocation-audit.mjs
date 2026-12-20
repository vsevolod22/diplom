#!/usr/bin/env node
// Read-only metadata audit. Never a migration/recovery authority.
import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { dirname, isAbsolute, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { publicImageCveConfig } from './public-image-stand-profile.mjs';
import { cveOverlay } from './public-image-stand.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const PROJECT = 'dip-public-images';
const STATE = '.local-public-images';
const BASE_ROLES = ['api', 'auth-volume-init', 'egress', 'scan-volume-init', 'web', 'worker'];
const ROLE_SETS = [
  BASE_ROLES,
  [...BASE_ROLES, 'llm-egress'],
  [...BASE_ROLES, 'llm-egress', 'openai-egress'],
].map((v) => v.sort());
const SHA = /^[a-f0-9]{64}(?![\s\S])/;
const IMAGE = /^sha256:[a-f0-9]{64}(?![\s\S])/;
const MAX_BYTES = 65536;
const PREREQUISITES = Object.freeze([
  'FOREIGN_CONSUMERS_UNKNOWN',
  'STORE_PRESERVATION_UNVERIFIED',
  'RELEASE_AUTHENTICITY_AND_FRESHNESS_UNVERIFIED',
  'COLD_RECOVERY_NOT_IMPLEMENTED',
  'SEPARATE_REVIEWED_RELOCATION_EXECUTOR_REQUIRED',
  'OPERATION_HISTORY_AND_CUSTODY_UNVERIFIED',
  'RUNTIME_TOPOLOGY_AND_PROVIDER_CONFIGURATION_UNVERIFIED',
]);
class Refusal extends Error {}
const need = (ok, code) => {
  if (!ok) {
    throw new Refusal(code);
  }
};
const plain = (x) => x !== null && typeof x === 'object' && Object.getPrototypeOf(x) === Object.prototype;
const keys = (x, names) =>
  plain(x) && JSON.stringify(Object.keys(x).sort()) === JSON.stringify([...names].sort());
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const ordered = (x) =>
  Array.isArray(x)
    ? x.map(ordered)
    : plain(x)
      ? Object.fromEntries(
          Object.keys(x)
            .sort()
            .map((k) => [k, ordered(x[k])]),
        )
      : x;
const digest = (x) =>
  createHash('sha256')
    .update(typeof x === 'string' ? x : JSON.stringify(ordered(x)))
    .digest('hex');

const within = (parent, child) => child === parent || child.startsWith(parent + sep);
const safeRoot = (root) =>
  typeof root === 'string' &&
  root !== sep &&
  isAbsolute(root) &&
  resolve(root) === root &&
  root.length <= 4096 &&
  !/[\x00-\x1f\x7f]/.test(root);

export function parseRelocationArguments(argv) {
  need(
    Array.isArray(argv) && argv.length === 2 && argv[0] === '--old-root' && safeRoot(argv[1]),
    'ARGUMENTS_REJECTED',
  );

  return { oldRoot: argv[1] };
}

const FS_HELPER = fileURLToPath(new URL('./deploy-relocation-audit-fs.py', import.meta.url));
const FS_CODES = new Set([
  'FS_PROTOCOL_REJECTED',
  'FS_PATH_REJECTED',
  'FS_OUTPUT_LIMIT',
  'OWNER_UNAVAILABLE',
  'ROOTS_INVALID_OR_OVERLAP',
  'CWD_OR_ROOT_NOT_CANONICAL',
  'ROOT_OWNER_OR_MODE',
  'ROOT_SYMLINK_OR_TYPE',
  'ROOT_PREFIX_NOT_CANONICAL',
  'OLD_ROOT_PRESENT',
  'METADATA_CHANGED',
  'METADATA_SYMLINK',
  'METADATA_TYPE',
  'METADATA_OWNER_OR_MODE',
  'METADATA_HARDLINK',
  'METADATA_EMPTY',
  'METADATA_SIZE_LIMIT',
  'STATE_CATALOG_LIMIT',
  'OPERATION_OR_PENDING_HOLD',
  'STATE_CATALOG_CHANGED',
  'REQUIRED_STATE_ENTRIES_MISSING',
  'PROFILE_SCHEMA',
  'PROFILE_CVE_SCHEMA',
  'RELEASE_METADATA_SIZE',
  'RELEASE_LAYOUT',
  'METADATA_OR_OBSERVATION_UNAVAILABLE',
]);

// One private helper retains its pinned directory and content FDs across observation.
// No fs/pathname content-reader fallback is available. launch is trusted test injection.
export function createAnchoredMetadataReader({ launch = spawn } = {}) {
  return async (request) => {
    const child = launch('/usr/bin/python3', ['-I', '-S', '-B', FS_HELPER], {
      cwd: '/',
      env: { LANG: 'C', LC_ALL: 'C', PATH: '/usr/bin:/bin' },
      shell: false,
      stdio: ['pipe', 'pipe', 'pipe'],
      timeout: 180000,
      killSignal: 'SIGKILL',
    });
    let pending = null,
      buffer = '',
      bytes = 0,
      stderrBytes = 0,
      ended = false,
      verified = false;
    let failure = null,
      exitCode = null;
    const fail = (code) => {
      failure ??= new Refusal(code);

      if (pending) {
        clearTimeout(pending.timer);
        pending.reject(failure);
        pending = null;
      }

      child.kill('SIGKILL');
    };
    const exited = new Promise((done) =>
      child.once('close', (code) => {
        ended = true;
        exitCode = code;

        if (pending) {
          clearTimeout(pending.timer);
          pending.reject(failure ?? new Refusal('FS_HELPER_UNAVAILABLE'));
          pending = null;
        }

        done();
      }),
    );
    child.once('error', () => fail('FS_HELPER_UNAVAILABLE'));
    child.stdin.on('error', () => fail('FS_HELPER_UNAVAILABLE'));
    child.stderr.on('data', (chunk) => {
      stderrBytes += chunk.length;

      if (stderrBytes > 16384) {
        fail('FS_OUTPUT_LIMIT');
      }
    });
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      bytes += Buffer.byteLength(chunk);

      if (bytes > 262144 || buffer.length + chunk.length > 131072) {
        fail('FS_OUTPUT_LIMIT');

        return;
      }

      buffer += chunk;
      const newline = buffer.indexOf('\n');

      if (newline < 0) {
        return;
      }

      if (!pending || newline !== buffer.length - 1) {
        fail('FS_PROTOCOL_REJECTED');

        return;
      }

      const waiter = pending;
      pending = null;
      clearTimeout(waiter.timer);
      try {
        const value = JSON.parse(buffer.slice(0, newline));
        buffer = '';

        if (value?.ok === false) {
          throw new Refusal(FS_CODES.has(value.code) ? value.code : 'FS_PROTOCOL_REJECTED');
        }

        need(value?.ok === true, 'FS_PROTOCOL_REJECTED');
        waiter.resolve(value);
      } catch (error) {
        waiter.reject(error instanceof Refusal ? error : new Refusal('FS_PROTOCOL_REJECTED'));
      }
    });
    const exchange = (value) =>
      new Promise((resolveMessage, reject) => {
        if (ended || failure || pending) {
          reject(failure ?? new Refusal('FS_PROTOCOL_REJECTED'));

          return;
        }

        pending = {
          resolve: resolveMessage,
          reject,
          timer: setTimeout(() => fail('FS_HELPER_TIMEOUT'), 15000),
        };
        child.stdin.write(JSON.stringify(value) + '\n');
      });
    const close = async () => {
      if (!verified && !ended) {
        child.kill('SIGKILL');
      }

      child.stdin.end();
      await exited;

      if (verified) {
        need(exitCode === 0 && !failure, 'FS_HELPER_UNAVAILABLE');
      }
    };
    try {
      const initial = await exchange(request);
      need(keys(initial, ['ok', 'snapshot']), 'FS_PROTOCOL_REJECTED');

      return {
        snapshot: initial.snapshot,
        close,
        async verify() {
          const result = await exchange({ command: 'verify' });
          need(keys(result, ['ok', 'stable']) && result.stable === true, 'FS_PROTOCOL_REJECTED');
          verified = true;
        },
      };
    } catch (error) {
      await close();
      throw error;
    }
  };
}

// Only reviewed public paths can enter a plan, even from an injected adapter.
function captureMetadata(snapshot, root, oldRoot) {
  need(
    keys(snapshot, ['files', 'identities', 'supervisorSentinel', 'unreviewedStateEntries']) &&
      keys(snapshot.files, ['profile', 'overlay', 'pins', 'descriptor']) &&
      Object.values(snapshot.files).every((v) => typeof v === 'string') &&
      typeof snapshot.supervisorSentinel === 'boolean' &&
      typeof snapshot.unreviewedStateEntries === 'boolean',
    'FS_PROTOCOL_REJECTED',
  );
  const profileBytes = snapshot.files.profile;
  const profile = JSON.parse(profileBytes);
  need(
    keys(profile, ['version', 'project', 'cve']) &&
      profile.version === 2 &&
      profile.project === PROJECT &&
      profile.cve !== null,
    'PROFILE_SCHEMA',
  );
  // publicImageCveConfig is deliberately the pure planner, not the release/key loader.
  let oldCve, newCve;
  try {
    oldCve = publicImageCveConfig(oldRoot, profile.cve, 2);
    newCve = publicImageCveConfig(root, profile.cve, 2);
  } catch {
    throw new Refusal('PROFILE_CVE_SCHEMA');
  }
  const binding = Object.fromEntries(
    ['version', 'release', 'manifestDigest', 'artifactSha256', 'publicKeySha256'].map((k) => [
      k,
      profile.cve[k],
    ]),
  );
  need(
    profileBytes === JSON.stringify({ version: 2, project: PROJECT, cve: binding }),
    'PROFILE_NOT_CANONICAL',
  );
  const oldOverlay = cveOverlay(oldCve),
    newOverlay = cveOverlay(newCve);
  const overlayBytes = snapshot.files.overlay;
  need(overlayBytes === JSON.stringify(oldOverlay), 'OLD_OVERLAY_NOT_BYTE_CANONICAL');
  const changes = [];
  const sourceOnly = structuredClone(oldOverlay);
  for (const role of ['api', 'worker']) {
    const a = sourceOnly.services[role].volumes,
      b = newOverlay.services[role].volumes;
    need(a.length === (role === 'api' ? 2 : 3) && a.length === b.length, 'OVERLAY_DIFF_SCOPE');
    for (let index = 0; index < a.length; index++) {
      const from = a[index],
        to = b[index];
      need(
        keys(from, ['type', 'source', 'target', 'read_only', 'bind']) &&
          keys(from.bind, ['create_host_path']) &&
          from.type === 'bind' &&
          from.read_only === true &&
          from.bind.create_host_path === false &&
          from.target === ['/opt/release', '/opt/local-db-trust/public.pem', '/tmp/trivy/db'][index] &&
          from.source !== to.source,
        'OVERLAY_DIFF_SCOPE',
      );
      changes.push({
        role,
        field: `services.${role}.volumes.${index}.source`,
        target: from.target,
        oldSource: from.source,
        newSource: to.source,
        readOnly: true,
        createHostPath: false,
      });
      from.source = to.source;
    }
  }
  need(changes.length === 5 && equal(sourceOnly, newOverlay), 'OVERLAY_DIFF_SCOPE');
  const pins = JSON.parse(snapshot.files.pins);
  need(keys(pins, ['services']) && plain(pins.services), 'PIN_SCHEMA');
  const roles = Object.keys(pins.services).sort();
  need(
    ROLE_SETS.some((set) => equal(set, roles)),
    'PIN_ROLE_SET_UNKNOWN',
  );
  for (const role of roles) {
    need(
      keys(pins.services[role], ['image']) &&
        typeof pins.services[role].image === 'string' &&
        IMAGE.test(pins.services[role].image),
      'PIN_NOT_IMMUTABLE',
    );
  }
  const descriptor = JSON.parse(snapshot.files.descriptor);
  need(
    keys(descriptor, [
      'envelopeVersion',
      'signer',
      'source',
      'schemaVersion',
      'artifactSha256',
      'metadataSha256',
      'dbSha256',
      'manifestDigest',
      'updatedAt',
      'downloadedAt',
      'nextUpdate',
    ]) &&
      descriptor.envelopeVersion === 1 &&
      descriptor.schemaVersion === 2 &&
      descriptor.signer === 'local-db-operator-v1' &&
      descriptor.source === `ghcr.io/aquasecurity/trivy-db@${binding.manifestDigest}` &&
      descriptor.manifestDigest === binding.manifestDigest &&
      descriptor.artifactSha256 === binding.artifactSha256 &&
      typeof descriptor.metadataSha256 === 'string' &&
      SHA.test(descriptor.metadataSha256) &&
      typeof descriptor.dbSha256 === 'string' &&
      SHA.test(descriptor.dbSha256) &&
      ['updatedAt', 'downloadedAt', 'nextUpdate'].every(
        (k) => typeof descriptor[k] === 'string' && Number.isFinite(Date.parse(descriptor[k])),
      ),
    'DESCRIPTOR_SCHEMA_OR_BINDING',
  );
  const publicPaths = new Set([
    root,
    STATE,
    `${STATE}/trust`,
    `${STATE}/db-releases`,
    ...['profile.json', 'compose.cve.json', 'compose.images.json'].map((n) => `${STATE}/${n}`),
    `${STATE}/${profile.cve.release}`,
    `${STATE}/${profile.cve.release}/db`,
    ...['descriptor.json', 'descriptor.sig', 'bundle.bin', 'db/metadata.json', 'db/trivy.db'].map(
      (n) => `${STATE}/${profile.cve.release}/${n}`,
    ),
    `${STATE}/trust/${profile.cve.publicKeySha256}.pub.pem`,
  ]);
  need(
    Array.isArray(snapshot.identities) &&
      snapshot.identities.length <= 64 &&
      snapshot.identities.every(
        (v) =>
          keys(v, ['path', 'identity']) &&
          typeof v.path === 'string' &&
          Array.isArray(v.identity) &&
          v.identity.length === 9 &&
          v.identity.every((n) => typeof n === 'string' && /^[0-9]+(?![\s\S])/.test(n)),
      ),
    'FS_PROTOCOL_REJECTED',
  );
  const identities = snapshot.identities
    .filter((v) => publicPaths.has(v.path))
    .map((v) => ({ path: v.path, identity: [...v.identity] }));
  const byteHashes = Object.entries(snapshot.files)
    .map(([key, bytes]) => ({
      path:
        key === 'descriptor'
          ? `${STATE}/${profile.cve.release}/descriptor.json`
          : `${STATE}/${{ profile: 'profile.json', overlay: 'compose.cve.json', pins: 'compose.images.json' }[key]}`,
      sha256: digest(bytes),
    }))
    .sort((a, b) => a.path.localeCompare(b.path));

  return {
    roles,
    pins,
    changes,
    oldOverlay,
    newOverlay,
    identities: () => identities,
    byteHashes: () => byteHashes,
  };
}

// Literal projection: NOT {{json .}}, NOT Config.Env, NOT State/Error/Health/logs.
export const CONTAINER_FORMAT =
  '{"name":{{json .Name}},"id":{{json .Id}},"image":{{json .Image}},"project":{{json (index .Config.Labels "com.docker.compose.project")}},"role":{{json (index .Config.Labels "com.docker.compose.service")}},"state":{"status":{{json .State.Status}},"running":{{json .State.Running}},"paused":{{json .State.Paused}},"restarting":{{json .State.Restarting}},"dead":{{json .State.Dead}},"exitCode":{{json .State.ExitCode}},"oomKilled":{{json .State.OOMKilled}}},"mounts":[{{range $i,$m := .Mounts}}{{if $i}},{{end}}{"type":{{json $m.Type}},"source":{{json $m.Source}},"target":{{json $m.Destination}},"rw":{{json $m.RW}},"name":{{json (index $m "Name")}}}{{end}}],"ports":{{json .HostConfig.PortBindings}},"networks":[{{range $n,$v := .NetworkSettings.Networks}}{"name":{{json $n}},"id":{{json $v.NetworkID}}},{{end}}null]}';
const LIST_FORMAT = '{{json .Names}}';

function dockerFailure(error) {
  const code = error && Object.getOwnPropertyDescriptor(error, 'code')?.value;

  return code === 'ENOENT'
    ? 'DOCKER_SPAWN_UNAVAILABLE'
    : code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER'
      ? 'DOCKER_OUTPUT_LIMIT'
      : error && Object.getOwnPropertyDescriptor(error, 'killed')?.value === true
        ? 'DOCKER_TIMEOUT'
        : 'DOCKER_EXIT_NONZERO';
}

// execute is injectable for tests; the caller cannot supply commands, context, env or formats.
export function createDockerMetadataObserver({ execute = execFile } = {}) {
  return async ({ root, roles }) => {
    need(safeRoot(root) && ROLE_SETS.some((set) => equal(set, roles)), 'OBSERVER_REQUEST');
    const call = (args) =>
      new Promise((done, fail) => {
        try {
          execute(
            'docker',
            ['--context', 'desktop-linux', ...args],
            {
              cwd: root,
              env: { HOME: homedir(), PATH: '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin', LANG: 'C' },
              shell: false,
              timeout: 10000,
              killSignal: 'SIGKILL',
              maxBuffer: MAX_BYTES,
              encoding: 'utf8',
            },
            (error, stdout) => {
              if (error) {
                fail(new Refusal(dockerFailure(error)));

                return;
              }

              if (typeof stdout !== 'string' || Buffer.byteLength(stdout) > MAX_BYTES) {
                fail(new Refusal('DOCKER_OUTPUT_LIMIT'));

                return;
              }

              done(stdout);
            },
          );
        } catch (error) {
          fail(new Refusal(dockerFailure(error)));
        }
      });
    try {
      const names = new Set();
      // Two scoped censuses catch both project-labelled extras and name collisions.
      for (const filter of [`label=com.docker.compose.project=${PROJECT}`, `name=^/${PROJECT}-`]) {
        const text = await call(['container', 'ls', '--all', '--filter', filter, '--format', LIST_FORMAT]);
        for (const line of text.split('\n').filter(Boolean)) {
          names.add(JSON.parse(line));
        }
      }
      const expected = roles.map((role) => `${PROJECT}-${role}-1`).sort();
      need(equal([...names].sort(), expected), 'PUBLIC_NAMESPACE_MISMATCH');
      const containers = [];
      for (const name of expected) {
        const value = JSON.parse(await call(['container', 'inspect', '--format', CONTAINER_FORMAT, name]));
        // A trailing null permits a projection without emitting full network objects.
        need(Array.isArray(value.networks) && value.networks.at(-1) === null, 'DOCKER_OUTPUT_INVALID');
        value.networks.pop();
        containers.push(value);
      }

      return { version: 1, context: 'desktop-linux', containers };
    } catch (error) {
      if (error instanceof Refusal) {
        throw error;
      }

      throw new Refusal('DOCKER_OUTPUT_INVALID');
    }
  };
}

function validateObservation(value, local, add) {
  need(
    keys(value, ['version', 'context', 'containers']) &&
      value.version === 1 &&
      value.context === 'desktop-linux' &&
      Array.isArray(value.containers) &&
      value.containers.length === local.roles.length,
    'OBSERVATION_SCHEMA',
  );
  const seen = new Set(),
    ids = new Set(),
    summary = [],
    volumes = new Set();
  for (const c of value.containers) {
    need(
      keys(c, ['name', 'id', 'image', 'project', 'role', 'state', 'mounts', 'ports', 'networks']) &&
        local.roles.includes(c.role) &&
        c.name === `/${PROJECT}-${c.role}-1` &&
        c.project === PROJECT &&
        !seen.has(c.role) &&
        typeof c.id === 'string' &&
        SHA.test(c.id) &&
        !ids.has(c.id),
      'PUBLIC_NAMESPACE_MISMATCH',
    );
    seen.add(c.role);
    ids.add(c.id);
    need(
      typeof c.image === 'string' && IMAGE.test(c.image) && c.image === local.pins.services[c.role].image,
      'CONTAINER_IMAGE_DRIFT',
    );
    const s = c.state;
    need(
      keys(s, ['status', 'running', 'paused', 'restarting', 'dead', 'exitCode', 'oomKilled']) &&
        ['created', 'running', 'paused', 'restarting', 'removing', 'exited', 'dead'].includes(s.status) &&
        ['running', 'paused', 'restarting', 'dead', 'oomKilled'].every((k) => typeof s[k] === 'boolean') &&
        Number.isInteger(s.exitCode) &&
        s.exitCode >= 0 &&
        s.exitCode <= 255,
      'CONTAINER_STATE_SCHEMA',
    );
    need(
      s.running === (s.status === 'running') && !s.paused && !s.restarting && !s.dead && !s.oomKilled,
      'CONTAINER_STATE_UNCLEAR',
    );

    if (['api', 'worker'].includes(c.role)) {
      need(s.status === 'exited' && !s.running, 'WRITERS_NOT_STOPPED');

      if (s.exitCode === 127) {
        add(`${c.role.toUpperCase()}_EXIT_127_UNCLEAR`);
      } else if (s.exitCode !== 0) {
        add(`${c.role.toUpperCase()}_STOP_NOT_CLEAN`);
      }
    } else if (c.role.endsWith('volume-init')) {
      need(s.status === 'exited' && s.exitCode === 0, 'INITIALIZER_NOT_CLEAN');
    } else {
      need(
        (s.status === 'running' && s.exitCode === 0) || (s.status === 'exited' && s.exitCode === 0),
        'PEER_STATE_UNCLEAR',
      );
    }

    need(Array.isArray(c.mounts) && c.mounts.length <= 16, 'MOUNTS_SCHEMA');
    const expected = local.oldOverlay.services[c.role]?.volumes ?? [],
      binds = c.mounts.filter((m) => m.type === 'bind');
    need(binds.length === expected.length, 'BIND_SCOPE_MISMATCH');
    const targets = new Set();
    for (const m of c.mounts) {
      need(
        keys(m, ['type', 'source', 'target', 'rw', 'name']) &&
          ['bind', 'volume'].includes(m.type) &&
          typeof m.rw === 'boolean' &&
          typeof m.target === 'string' &&
          m.target.startsWith('/') &&
          !targets.has(m.target),
        'MOUNTS_SCHEMA',
      );
      targets.add(m.target);

      if (m.type === 'bind') {
        // Only this exact Docker Desktop alias is accepted; no path normalization.
        const source =
          typeof m.source === 'string' && m.source.startsWith('/host_mnt/')
            ? m.source.slice('/host_mnt'.length)
            : m.source;
        need(
          expected.some((e) => e.target === m.target && e.source === source) &&
            m.rw === false &&
            (m.name === '' || m.name === null),
          'OLD_BIND_MISMATCH',
        );
      } else {
        // Source contracts: public-llm-source-build.mjs fixed provider names + bounded OpenRouter key name.
        need(
          typeof m.name === 'string' &&
            ([
              `${PROJECT}_auth_accounts`,
              `${PROJECT}_scan_ledger`,
              'openai-secrets',
              'moduleapi-secrets',
            ].includes(m.name) ||
              /^diplom-public-8081-llm-key-[a-f0-9]{32}(?![\s\S])/.test(m.name)),
          'VOLUME_SCOPE_UNKNOWN',
        );
        volumes.add(m.name);
      }
    }
    need(c.ports === null || plain(c.ports), 'PORTS_SCHEMA');
    need(c.role !== 'web' || keys(c.ports, ['8080/tcp']), 'PUBLIC_PORT_SCOPE');
    for (const [port, bindings] of Object.entries(c.ports ?? {})) {
      need(
        c.role === 'web' &&
          port === '8080/tcp' &&
          Array.isArray(bindings) &&
          bindings.length === 1 &&
          keys(bindings[0], ['HostIp', 'HostPort']) &&
          bindings[0].HostIp === '127.0.0.1' &&
          bindings[0].HostPort === '8081',
        'PUBLIC_PORT_SCOPE',
      );
    }
    need(Array.isArray(c.networks) && c.networks.length <= 8, 'NETWORK_SCHEMA');
    const initializer = ['auth-volume-init', 'scan-volume-init'].includes(c.role);
    // expectedConfig gives exactly these two roles network_mode:none, never a project network.
    need(!initializer || c.networks.length === 1, 'NETWORK_SCOPE_UNKNOWN');
    const networks = new Set();
    for (const n of c.networks) {
      need(
        keys(n, ['name', 'id']) &&
          (initializer
            ? n.name === 'none'
            : [
                'auth_internal',
                'scan_internal',
                'registry_uplink',
                'web_edge',
                'llm_internal',
                'llm_uplink',
                'openai_internal',
                'openai_uplink',
              ].some((name) => n.name === `${PROJECT}_${name}`)) &&
          typeof n.id === 'string' &&
          SHA.test(n.id) &&
          !networks.has(n.name),
        'NETWORK_SCOPE_UNKNOWN',
      );
      networks.add(n.name);
    }
    // Never propagate supplied names, mount strings or state diagnostics to output.
    summary.push({
      role: c.role,
      id: c.id,
      image: c.image,
      status: s.status,
      exitCode: s.exitCode,
      readOnlyOldBinds: binds.length,
      networks: c.networks
        .map((n) => ({ name: n.name, id: n.id }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      publicPort: Object.keys(c.ports ?? {}).length ? '127.0.0.1:8081->8080/tcp' : null,
    });
  }
  need(seen.size === local.roles.length, 'PUBLIC_NAMESPACE_MISMATCH');

  return {
    containers: summary.sort((a, b) => a.role.localeCompare(b.role)),
    volumeNames: [...volumes].sort(),
    coverage: 'exact-public-names-only',
    foreignConsumers: 'unknown',
    stores: 'unverified',
    freshness: 'unverified',
  };
}

export async function auditRelocation({
  oldRoot,
  root = ROOT,
  cwd = process.cwd(),
  metadata = createAnchoredMetadataReader(),
  uid = process.getuid(),
  observe = null,
} = {}) {
  const blockers = new Set(PREREQUISITES);
  const report = {
    version: 1,
    kind: 'read-only-relocation-audit',
    outcome: 'blocked',
    deploymentReady: false,
    mutationPerformed: false,
    coldRecoveryImplemented: false,
    metadataStable: false,
    plan: null,
    planSha256: null,
    observation: null,
    blockers: [],
    limitations: [
      'No payload hashes, signatures, keys, secrets, LLM selection, store contents or HTTP readiness inspected.',
      'Exact public namespace metadata is not a foreign-consumer census or a store/freshness proof.',
      'Unreviewed immediate state entries are skipped, not qualified; raw catalog names are compared privately only.',
      'Anchored no-follow FDs prevent ancestor-symlink read escapes; identity checks are not atomic snapshots or writer leases.',
      'No apply, unlock, rewrite, lifecycle, recovery, backup or deployment operation is implemented.',
    ],
  };
  let local, session;
  try {
    need(Number.isSafeInteger(uid) && uid >= 0, 'OWNER_UNAVAILABLE');
    need(
      safeRoot(root) && safeRoot(oldRoot) && !within(root, oldRoot) && !within(oldRoot, root),
      'ROOTS_INVALID_OR_OVERLAP',
    );
    need(cwd === root, 'CWD_OR_ROOT_NOT_CANONICAL');
    need(typeof metadata === 'function', 'FS_PROTOCOL_REJECTED');
    session = await metadata({ root, oldRoot, cwd, uid });
    need(
      session && typeof session.verify === 'function' && typeof session.close === 'function',
      'FS_PROTOCOL_REJECTED',
    );

    if (session.snapshot?.supervisorSentinel === true) {
      blockers.add('SUPERVISOR_OS_LEASE_UNVERIFIED');
    }

    if (session.snapshot?.unreviewedStateEntries === true) {
      blockers.add('UNREVIEWED_STATE_ENTRIES_PRESENT');
    }

    local = captureMetadata(session.snapshot, root, oldRoot);
    report.plan = {
      version: 1,
      authority: 'review-only',
      project: PROJECT,
      context: 'desktop-linux',
      oldRoot,
      newRoot: root,
      publishedOverlay: `${STATE}/compose.cve.json`,
      oldOverlaySha256: digest(JSON.stringify(local.oldOverlay)),
      proposedOverlaySha256: digest(JSON.stringify(local.newOverlay)),
      changes: local.changes,
      roles: local.roles.map((role) => ({
        role,
        name: `${PROJECT}-${role}-1`,
        image: local.pins.services[role].image,
      })),
      metadataIdentities: local.identities(),
      metadataByteHashes: local.byteHashes(),
    };
    report.planSha256 = digest(report.plan);

    if (observe === null) {
      blockers.add('DOCKER_OBSERVATION_NOT_COLLECTED');
    } else {
      need(typeof observe === 'function', 'OBSERVER_INVALID');
      const value = await observe({ root, roles: [...local.roles], context: 'desktop-linux' });
      report.observation = validateObservation(value, local, (code) => blockers.add(code));
      report.plan.observationSha256 = digest(report.observation);
      report.planSha256 = digest(report.plan);
    }
  } catch (error) {
    blockers.add(error instanceof Refusal ? error.message : 'METADATA_OR_OBSERVATION_UNAVAILABLE');
  } finally {
    if (session) {
      try {
        await session.verify();
        await session.close();
        report.metadataStable = Boolean(local);
      } catch {
        blockers.add('METADATA_CHANGED_OR_HOLD');
        report.plan = null;
        report.planSha256 = null;
        try {
          await session.close();
        } catch {
          /* No raw helper failure crosses the report boundary. */
        }
      }
    }
  }
  report.blockers = [...blockers].sort();

  return report;
}

export async function relocationCli(
  argv,
  { stdout = process.stdout, audit = auditRelocation, observe = createDockerMetadataObserver() } = {},
) {
  try {
    // Parse before filesystem or subprocess access, including --apply/--help/unknown arguments.
    const options = parseRelocationArguments(argv);
    const report = await audit({ ...options, observe });
    stdout.write(JSON.stringify(report) + '\n');

    return report.deploymentReady === false ? 2 : 1;
  } catch {
    stdout.write(
      JSON.stringify({
        version: 1,
        kind: 'read-only-relocation-audit',
        outcome: 'blocked',
        deploymentReady: false,
        mutationPerformed: false,
        coldRecoveryImplemented: false,
        blockers: ['ARGUMENTS_OR_AUDIT_REJECTED'],
      }) + '\n',
    );

    return 2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = await relocationCli(process.argv.slice(2));
}
