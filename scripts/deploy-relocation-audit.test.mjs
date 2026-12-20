import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  auditRelocation,
  parseRelocationArguments,
  relocationCli,
  createDockerMetadataObserver,
  createAnchoredMetadataReader,
  CONTAINER_FORMAT,
} from './deploy-relocation-audit.mjs';
import { publicImageCveConfig } from './public-image-stand-profile.mjs';
import { cveOverlay, expectedConfig } from './public-image-stand.mjs';
import {
  expectedPublicLlmConfig,
  expectedOpenAiConfig,
  expectedModuleApiConfig,
} from './public-llm-stand.mjs';
import {
  OPENAI_DEPLOYMENT,
  MODULEAPI_SLOT_DEPLOYMENT,
  openAiVolumeName,
  openAiRouterSelection,
  validateOpenAiDeployment,
  validateModuleApiDeployment,
} from './public-llm-source-build.mjs';
import { syntheticOpenAiDeployment, syntheticModuleApiDeployment } from './moduleapi-source.fixture.mjs';

const PROJECT = 'dip-public-images';
const hash = (value) => createHash('sha256').update(value).digest('hex');
const ordered = (value) =>
  Array.isArray(value)
    ? value.map(ordered)
    : value && typeof value === 'object'
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((key) => [key, ordered(value[key])]),
        )
      : value;
const id = (value) => hash(String(value));
const image = (value) => 'sha256:' + id(value);
const roles = [
  'api',
  'auth-volume-init',
  'egress',
  'llm-egress',
  'openai-egress',
  'scan-volume-init',
  'web',
  'worker',
];
const clone = (value) => structuredClone(value);
const portsFromSpec = (spec) =>
  Object.fromEntries(
    (spec.ports ?? []).map((p) => [
      `${p.target}/${p.protocol}`,
      [{ HostIp: p.host_ip, HostPort: p.published }],
    ]),
  );
function mountsFromModel(model, role) {
  return (model.services[role]?.volumes ?? [])
    .map((m) => ({
      type: m.type,
      source:
        m.type === 'bind' ? '/host_mnt' + m.source : '/synthetic/volumes/' + model.volumes[m.source].name,
      target: m.target,
      rw: !m.read_only,
      name: m.type === 'bind' ? null : model.volumes[m.source].name,
    }))
    .sort((a, b) => Number(a.type !== 'bind') - Number(b.type !== 'bind'));
}

function networksFromModel(model, role) {
  const spec = model.services[role] ?? {};

  if (spec.network_mode === 'none') {
    return [{ name: 'none', id: id('docker-builtin-network-none') }];
  }

  return Object.keys(spec.networks ?? {}).map((name) => ({
    name: model.networks[name].name,
    id: id('network-' + name),
  }));
}

function rawInspect(container) {
  return {
    Name: container.name,
    Id: container.id,
    Image: container.image,
    Config: {
      Labels: {
        'com.docker.compose.project': container.project,
        'com.docker.compose.service': container.role,
      },
      Env: ['SYNTHETIC_ENV_MUST_NOT_BE_PROJECTED'],
      ExposedPorts: container.role === 'web' ? { '80/tcp': {}, '8080/tcp': {} } : {},
    },
    State: {
      Status: container.state.status,
      Running: container.state.running,
      Paused: container.state.paused,
      Restarting: container.state.restarting,
      Dead: container.state.dead,
      ExitCode: container.state.exitCode,
      OOMKilled: container.state.oomKilled,
      Error: 'SYNTHETIC_ERROR_MUST_NOT_BE_PROJECTED',
    },
    Mounts: container.mounts.map((m) => ({
      Type: m.type,
      Source: m.source,
      Destination: m.target,
      RW: m.rw,
      ...(m.type === 'volume' ? { Name: m.name } : {}),
    })), // Real bind maps omit Name entirely.
    HostConfig: { PortBindings: container.ports, NetworkMode: container.networks[0]?.name ?? 'none' },
    NetworkSettings: {
      Ports: container.role === 'web' ? { '80/tcp': null, ...container.ports } : {},
      Networks: Object.fromEntries(
        container.networks.map((n) => [
          n.name,
          {
            NetworkID: n.id,
            EndpointID: n.name === 'none' ? '' : id('endpoint-' + container.role + n.name),
            IPAddress: n.name === 'none' ? '' : 'SYNTHETIC_ADDRESS_MUST_NOT_BE_PROJECTED',
          },
        ]),
      ),
    },
  };
}

// Strict evaluator of ONLY the Go-template constructs used by the literal fixture.
// No Go/Docker executable is available here. Unknown syntax and missing map fields fail;
// the index builtin alone permits a missing map key (nil -> JSON null).
function renderInspectTemplate(format, raw) {
  const tokens = format.split(/({{[\s\S]*?}})/).filter(Boolean);
  let position = 0;
  function parse(nested = false) {
    const nodes = [];
    while (position < tokens.length) {
      const token = tokens[position++];

      if (!token.startsWith('{{')) {
        nodes.push({ text: token });
        continue;
      }

      const action = token.slice(2, -2).trim();

      if (action === 'end') {
        assert(nested, 'unexpected end');

        return nodes;
      }

      const range = /^range (\$\w+),\s*(\$\w+) := (.+)$/.exec(action);

      if (range) {
        nodes.push({ range: range.slice(1), children: parse(true) });
        continue;
      }

      if (action.startsWith('if ')) {
        nodes.push({ condition: action.slice(3), children: parse(true) });
        continue;
      }

      assert(action.startsWith('json '), 'unsupported template action');
      nodes.push({ expression: action.slice(5) });
    }
    assert(!nested, 'unterminated template block');

    return nodes;
  }

  function reference(expression, scope) {
    assert(/^(?:\.[\w.]+|\$\w+(?:\.\w+)*)$/.test(expression), 'unsupported template reference');
    const parts = expression.startsWith('.')
      ? ['.', ...expression.slice(1).split('.')]
      : expression.split('.');
    let value = scope;
    for (const key of parts) {
      assert(
        value !== null && typeof value === 'object' && Object.hasOwn(value, key),
        `missing template map key: ${key}`,
      );
      value = value[key];
    }

    return value;
  }

  function evaluate(expression, scope) {
    const index = /^\(index (\.[\w.]+|\$\w+(?:\.\w+)*) "([^"]+)"\)$/.exec(expression);

    if (!index) {
      return reference(expression, scope);
    }

    const map = reference(index[1], scope);
    assert(map !== null && typeof map === 'object', 'index requires a map');

    return Object.hasOwn(map, index[2]) ? map[index[2]] : null;
  }

  function render(nodes, scope) {
    return nodes
      .map((node) => {
        if (node.text !== undefined) {
          return node.text;
        }

        if (node.range) {
          const [key, value, expression] = node.range,
            collection = reference(expression, scope);
          const entries = Array.isArray(collection)
            ? [...collection.entries()]
            : Object.entries(collection).sort(([a], [b]) => a.localeCompare(b));

          return entries
            .map(([k, v]) => render(node.children, { ...scope, '.': v, [key]: k, [value]: v }))
            .join('');
        }

        if (node.condition) {
          return evaluate(node.condition, scope) ? render(node.children, scope) : '';
        }

        const value = evaluate(node.expression, scope);
        assert.notEqual(value, undefined);

        return JSON.stringify(value);
      })
      .join('');
  }

  return render(parse(), { '.': raw });
}

function observerFromRawContainers(containers) {
  return createDockerMetadataObserver({
    execute(executable, args, _options, done) {
      assert.equal(executable, 'docker'); // Fake transport; this never launches Docker.

      if (args[3] === 'ls') {
        done(null, containers.map((c) => JSON.stringify(c.name.slice(1))).join('\n') + '\n');
      } else {
        assert.equal(args[3], 'inspect');
        assert.equal(args[4], '--format');
        const container = containers.find((c) => c.name === '/' + args.at(-1));
        assert(container);
        done(null, renderInspectTemplate(args[5], rawInspect(container)));
      }
    },
  });
}

const write = (path, value, mode = 0o600) => {
  if (fs.existsSync(path)) {
    fs.chmodSync(path, 0o600);
  }

  fs.writeFileSync(
    path,
    typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value),
    { mode },
  );
  fs.chmodSync(path, mode);
};
const directory = (path, mode = 0o700) => {
  fs.mkdirSync(path, { recursive: true, mode });
  fs.chmodSync(path, mode);
};
function cleanup(path) {
  const s = fs.lstatSync(path);

  if (!s.isSymbolicLink() && s.isDirectory()) {
    fs.chmodSync(path, 0o700);
    for (const name of fs.readdirSync(path)) {
      cleanup(join(path, name));
    }
    fs.rmdirSync(path);
  } else {
    fs.unlinkSync(path);
  }
}

function fixture(t, selectedRoles = roles) {
  const base = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'relocation-audit-'));
  fs.chmodSync(base, 0o700);
  t.after(() => cleanup(base));
  const root = join(base, 'current'),
    oldRoot = join(base, 'absent', 'old');
  directory(root);
  const state = join(root, '.local-public-images');
  directory(state);
  directory(join(state, 'trust'));
  directory(join(state, 'db-releases'));
  const binding = {
    version: 1,
    release: 'db-releases/selected',
    manifestDigest: image('manifest'),
    artifactSha256: id('artifact'),
    publicKeySha256: id('public-key'),
  };
  const oldCve = publicImageCveConfig(oldRoot, binding, 2),
    cve = publicImageCveConfig(root, binding, 2);
  directory(cve.releaseHostDir);
  directory(join(cve.releaseHostDir, 'db'));
  const descriptor = {
    envelopeVersion: 1,
    signer: 'local-db-operator-v1',
    source: `ghcr.io/aquasecurity/trivy-db@${binding.manifestDigest}`,
    schemaVersion: 2,
    artifactSha256: binding.artifactSha256,
    metadataSha256: id('db-metadata'),
    dbSha256: id('db'),
    manifestDigest: binding.manifestDigest,
    updatedAt: '2026-11-01T00:00:00Z',
    downloadedAt: '2026-11-01T01:00:00Z',
    nextUpdate: '2026-11-02T00:00:00Z',
  };
  // Synthetic payloads and keys are deliberately unusable: no authenticity claim is possible.
  write(cve.publicKeyPath, 'PUBLIC KEY CONTENT MUST NOT BE OPENED', 0o444);
  for (const name of ['bundle.bin', 'db/trivy.db', 'db/metadata.json']) {
    write(join(cve.releaseHostDir, name), 'PAYLOAD MUST NOT BE OPENED', 0o444);
  }
  write(join(cve.releaseHostDir, 'descriptor.sig'), Buffer.alloc(64), 0o444);
  write(join(cve.releaseHostDir, 'descriptor.json'), descriptor, 0o444);
  fs.chmodSync(join(cve.releaseHostDir, 'db'), 0o555);
  fs.chmodSync(cve.releaseHostDir, 0o555);
  const profile = { version: 2, project: PROJECT, cve: binding };
  const overlay = cveOverlay(oldCve);
  const model = selectedRoles.includes('openai-egress')
    ? expectedModuleApiConfig(root, oldCve, syntheticModuleApiDeployment())
    : selectedRoles.includes('llm-egress')
      ? expectedPublicLlmConfig(root, oldCve, syntheticOpenAiDeployment().openrouter)
      : expectedConfig(root, oldCve);
  const pins = { services: Object.fromEntries(selectedRoles.map((role) => [role, { image: image(role) }])) };
  write(join(state, 'profile.json'), profile);
  write(join(state, 'compose.cve.json'), overlay);
  write(join(state, 'compose.images.json'), pins);
  // Files are metadata-fenced, but neither parsed nor read.
  for (const name of ['scan-jwt', 'llm-profile.json', 'compose.llm-env.json', 'llm.env']) {
    write(join(state, name), 'SECRET_SENTINEL_NOT_JSON');
  }
  const containers = [...selectedRoles].sort().map((role) => ({
    name: `/${PROJECT}-${role}-1`,
    id: id('container-' + role),
    image: pins.services[role].image,
    project: PROJECT,
    role,
    state: {
      status: ['api', 'worker'].includes(role) || role.endsWith('volume-init') ? 'exited' : 'running',
      running: !['api', 'worker'].includes(role) && !role.endsWith('volume-init'),
      paused: false,
      restarting: false,
      dead: false,
      exitCode: 0,
      oomKilled: false,
    },
    mounts: mountsFromModel(model, role),
    ports: portsFromSpec(model.services[role] ?? {}),
    networks: networksFromModel(model, role),
  }));
  const observation = { version: 1, context: 'desktop-linux', containers };
  const opened = [],
    allowed = new Set(['profile.json', 'compose.cve.json', 'compose.images.json'].map((n) => join(state, n)));
  allowed.add(join(cve.releaseHostDir, 'descriptor.json'));
  const anchored = createAnchoredMetadataReader();
  const metadata = async (request) => {
    const session = await anchored(request);
    const record = () => {
      assert.deepEqual(Object.keys(session.snapshot.files).sort(), [
        'descriptor',
        'overlay',
        'pins',
        'profile',
      ]);
      opened.push(...allowed);
    };
    record();

    return {
      ...session,
      async verify() {
        await session.verify();
        record();
      },
    };
  };
  const run = (options = {}) =>
    auditRelocation({
      root,
      oldRoot,
      cwd: root,
      metadata,
      observe: async () => clone(observation),
      ...options,
    });

  return {
    base,
    root,
    oldRoot,
    state,
    binding,
    oldCve,
    cve,
    profile,
    descriptor,
    overlay,
    model,
    pins,
    observation,
    metadata,
    opened,
    allowed,
    run,
  };
}

const reasons = (report) => report.blockers.join(',');
function blocked(report, code) {
  assert.equal(report.outcome, 'blocked');
  assert.equal(report.deploymentReady, false);
  assert.equal(report.mutationPerformed, false);
  assert.equal(report.coldRecoveryImplemented, false);

  if (code) {
    assert(report.blockers.includes(code), `${code} absent from ${reasons(report)}`);
  }
}

function tree(path) {
  const values = [];
  function visit(path) {
    const s = fs.lstatSync(path, { bigint: true });
    values.push([
      path,
      String(s.mode),
      String(s.ino),
      String(s.nlink),
      String(s.size),
      String(s.mtimeNs),
      String(s.ctimeNs),
      s.isSymbolicLink() ? fs.readlinkSync(path) : s.isFile() ? hash(fs.readFileSync(path)) : null,
    ]);

    if (s.isDirectory()) {
      for (const n of fs.readdirSync(path).sort()) {
        visit(join(path, n));
      }
    }
  }

  visit(path);

  return values;
}

test('synthetic eight-role plan is exactly five source substitutions, deterministic, fenced and never deployment-ready', async (t) => {
  const f = fixture(t),
    before = tree(f.base),
    result = await f.run(),
    again = await f.run();
  blocked(result, 'FOREIGN_CONSUMERS_UNKNOWN');
  for (const code of [
    'STORE_PRESERVATION_UNVERIFIED',
    'RELEASE_AUTHENTICITY_AND_FRESHNESS_UNVERIFIED',
    'COLD_RECOVERY_NOT_IMPLEMENTED',
  ]) {
    blocked(result, code);
  }
  assert.equal(result.metadataStable, true);
  assert.equal(result.planSha256, again.planSha256);
  assert.equal(result.planSha256, hash(JSON.stringify(ordered(result.plan))));
  assert.deepEqual(result, again);
  assert.equal(result.plan.authority, 'review-only');
  assert.equal(result.plan.roles.length, 8);
  assert.equal(result.plan.changes.length, 5);
  assert.equal(result.plan.changes.filter((c) => c.role === 'api').length, 2);
  assert.equal(result.plan.changes.filter((c) => c.role === 'worker').length, 3);
  for (const c of result.plan.changes) {
    assert(c.oldSource.startsWith(f.oldRoot + '/'));
    assert(c.newSource.startsWith(f.root + '/'));
    assert.equal(c.readOnly, true);
    assert.equal(c.createHostPath, false);
  }
  const transformed = clone(f.overlay);
  for (const change of result.plan.changes) {
    const index = Number(change.field.split('.')[3]);
    transformed.services[change.role].volumes[index].source = change.newSource;
  }
  assert.deepEqual(transformed, cveOverlay(f.cve));
  assert.equal(result.plan.oldOverlaySha256, hash(JSON.stringify(f.overlay)));
  assert.equal(result.plan.proposedOverlaySha256, hash(JSON.stringify(transformed)));
  assert.equal(
    result.observation.containers
      .filter((c) => ['api', 'worker'].includes(c.role))
      .reduce((sum, c) => sum + c.readOnlyOldBinds, 0),
    5,
  );
  assert(!JSON.stringify(result).includes('SECRET_SENTINEL'));
  assert(!JSON.stringify(result).includes('PUBLIC KEY CONTENT'));
  assert.deepEqual(new Set(f.opened), f.allowed);
  assert.equal(f.opened.length, 16);
  assert.deepEqual(tree(f.base), before);
  assert(!('apply' in result));
});

test('supported pin sets are exact, never a loose subset or guessed from LLM selection', async (t) => {
  for (const selected of [
    roles.filter((r) => !['llm-egress', 'openai-egress'].includes(r)),
    roles.filter((r) => r !== 'openai-egress'),
  ]) {
    const f = fixture(t, selected),
      result = await f.run();
    assert.equal(result.plan.roles.length, selected.length);
    assert.equal(result.metadataStable, true);
  }
  for (const selected of [
    roles.filter((r) => r !== 'llm-egress'),
    [...roles, 'foreign'],
    roles.filter((r) => r !== 'worker'),
  ]) {
    const f = fixture(t, selected);
    blocked(await f.run(), 'PIN_ROLE_SET_UNKNOWN');
  }
});

test('overlay must be exact canonical OLD bytes, not equivalent JSON or an already relocated overlay', async (t) => {
  const faults = [
    (overlay) => JSON.stringify(overlay) + '\n',
    (overlay) => JSON.stringify(overlay, null, 2),
    () => JSON.stringify(cveOverlay(faultFixture.cve)),
    (overlay) => {
      overlay.services.api.volumes.push(clone(overlay.services.api.volumes[0]));

      return JSON.stringify(overlay);
    },
    (overlay) => {
      overlay.services.api.volumes[0].read_only = false;

      return JSON.stringify(overlay);
    },
    (overlay) => {
      overlay.services.worker.volumes[0].source += '/wrong';

      return JSON.stringify(overlay);
    },
    (overlay) => {
      overlay.services.worker.volumes[0].bind.create_host_path = true;

      return JSON.stringify(overlay);
    },
    (overlay) => {
      overlay.services.api.environment.SCAN_VULN_ENABLED = 'false';

      return JSON.stringify(overlay);
    },
  ];
  let faultFixture;
  for (const fault of faults) {
    faultFixture = fixture(t);
    write(join(faultFixture.state, 'compose.cve.json'), fault(clone(faultFixture.overlay)));
    let observed = false;
    const result = await faultFixture.run({
      observe: async () => {
        observed = true;
      },
    });
    blocked(result, 'OLD_OVERLAY_NOT_BYTE_CANONICAL');
    assert.equal(observed, false);
    assert.equal(result.plan, null);
  }
});

test('reject wrong/equal/nested/noncanonical roots, extant and dangling old root, and noncanonical cwd', async (t) => {
  const f = fixture(t);
  for (const oldRoot of [
    f.root,
    join(f.root, 'missing'),
    f.base,
    f.oldRoot + '/',
    f.oldRoot + '/..',
    'relative',
    f.oldRoot + '\n',
  ]) {
    blocked(await f.run({ oldRoot }), 'ROOTS_INVALID_OR_OVERLAP');
  }
  directory(f.oldRoot);
  blocked(await f.run(), 'OLD_ROOT_PRESENT');
  fs.rmdirSync(f.oldRoot);
  fs.symlinkSync(join(f.base, 'missing'), f.oldRoot);
  blocked(await f.run(), 'ROOT_SYMLINK_OR_TYPE');
  fs.unlinkSync(f.oldRoot);
  fs.rmdirSync(join(f.base, 'absent'));
  fs.symlinkSync(f.root, join(f.base, 'absent'));
  blocked(await f.run(), 'ROOT_SYMLINK_OR_TYPE');
  fs.unlinkSync(join(f.base, 'absent'));
  blocked(await f.run({ cwd: f.base }), 'CWD_OR_ROOT_NOT_CANONICAL');
  const alias = join(f.base, 'root-alias');
  fs.symlinkSync(f.root, alias);
  blocked(await f.run({ root: alias, cwd: alias }), 'ROOT_SYMLINK_OR_TYPE');
});

test('symlinks, hardlinks, owner and exact modes fail closed without opening unsafe nodes', async (t) => {
  for (const kind of [
    'state',
    'profile',
    'trust',
    'release',
    'db',
    'key',
    'descriptor',
    'payload',
    'llm-profile',
  ]) {
    const f = fixture(t);
    const paths = {
      state: f.state,
      profile: join(f.state, 'profile.json'),
      trust: join(f.state, 'trust'),
      release: f.cve.releaseHostDir,
      db: join(f.cve.releaseHostDir, 'db'),
      key: f.cve.publicKeyPath,
      descriptor: join(f.cve.releaseHostDir, 'descriptor.json'),
      payload: join(f.cve.releaseHostDir, 'bundle.bin'),
      'llm-profile': join(f.state, 'llm-profile.json'),
    };
    const path = paths[kind],
      replacement = join(f.base, 'relocated-' + kind);
    const parent = dirname(path),
      parentMode = fs.statSync(parent).mode & 0o777;
    fs.chmodSync(parent, 0o700);

    if (fs.lstatSync(path).isDirectory()) {
      fs.chmodSync(path, 0o700);
    }

    fs.renameSync(path, replacement);
    fs.symlinkSync(replacement, path);
    fs.chmodSync(parent, parentMode);
    const result = await f.run();
    blocked(result, 'METADATA_SYMLINK');
  }
  for (const relative of [
    'profile.json',
    'compose.images.json',
    'llm.env',
    'trust/' + id('public-key') + '.pub.pem',
  ]) {
    const f = fixture(t),
      path = join(f.state, relative);
    fs.linkSync(path, join(f.base, 'hardlink'));
    blocked(await f.run(), 'METADATA_HARDLINK');
  }
  for (const [target, mode] of [
    ['state', 0o755],
    ['profile', 0o644],
    ['key', 0o600],
    ['release', 0o755],
    ['db', 0o700],
    ['payload', 0o644],
  ]) {
    const f = fixture(t),
      path = {
        state: f.state,
        profile: join(f.state, 'profile.json'),
        key: f.cve.publicKeyPath,
        release: f.cve.releaseHostDir,
        db: join(f.cve.releaseHostDir, 'db'),
        payload: join(f.cve.releaseHostDir, 'bundle.bin'),
      }[target];
    fs.chmodSync(path, mode);
    blocked(await f.run(), 'METADATA_OWNER_OR_MODE');
  }
  const f = fixture(t);
  blocked(await f.run({ uid: process.getuid() + 1 }), 'ROOT_OWNER_OR_MODE');
});

test('stale operation, pending and uncertainty markers are holds, never removed', async (t) => {
  for (const marker of [
    '.operation.lock',
    '.compose.cve.pending',
    '.profile.pending',
    '.compose.images.pending',
    '.reconcile-web.lock',
    'unclear.HOLD',
    'operation-journal',
  ]) {
    const f = fixture(t);
    directory(join(f.state, marker));
    const before = tree(f.base);
    blocked(await f.run(), 'OPERATION_OR_PENDING_HOLD');
    assert.deepEqual(tree(f.base), before);
  }
});

test('profile, immutable pins and selected descriptor are nonsecret bounded metadata, not authority', async (t) => {
  for (const mutate of [
    (p) => (p.services.api.image = 'api:latest'),
    (p) => (p.services.worker.image += '\n'),
    (p) => (p.services.api.extra = true),
  ]) {
    const f = fixture(t);
    mutate(f.pins);
    write(join(f.state, 'compose.images.json'), f.pins);
    blocked(await f.run(), 'PIN_NOT_IMMUTABLE');
  }
  for (const mutate of [
    (p) => (p.cve.release = '../outside'),
    (p) => (p.cve.release = 'db-releases/selected\n'),
    (p) => (p.cve.credentials = 'SECRET'),
  ]) {
    const f = fixture(t);
    mutate(f.profile);
    write(join(f.state, 'profile.json'), f.profile);
    blocked(await f.run(), 'PROFILE_CVE_SCHEMA');
  }
  for (const mutate of [
    (d) => (d.manifestDigest = image('other')),
    (d) => (d.artifactSha256 = id('other')),
    (d) => (d.extra = 'SECRET'),
    (d) => (d.schemaVersion = 3),
  ]) {
    const f = fixture(t);
    mutate(f.descriptor);
    write(join(f.cve.releaseHostDir, 'descriptor.json'), f.descriptor, 0o444);
    blocked(await f.run(), 'DESCRIPTOR_SCHEMA_OR_BINDING');
  }
  const f = fixture(t);
  write(join(f.state, 'compose.images.json'), 'x'.repeat(16385));
  blocked(await f.run(), 'METADATA_SIZE_LIMIT');
  const g = fixture(t);
  fs.unlinkSync(g.cve.publicKeyPath);
  blocked(await g.run(), 'METADATA_OR_OBSERVATION_UNAVAILABLE');
});

test('observation rejects image drift, writable/extra/wrong/missing bind and unsupported aliases', async (t) => {
  const faults = [
    [(o) => (o.containers[0].image = image('drift')), 'CONTAINER_IMAGE_DRIFT'],
    [(o) => (o.containers[0].mounts[0].rw = true), 'OLD_BIND_MISMATCH'],
    [(o) => (o.containers[0].mounts[0].source += '/wrong'), 'OLD_BIND_MISMATCH'],
    [(o) => (o.containers[0].mounts[0].source = '/host_mnt/host_mnt/invalid'), 'OLD_BIND_MISMATCH'],
    [
      (o) => (o.containers[0].mounts[0].source = '/tmp/../' + o.containers[0].mounts[0].source),
      'OLD_BIND_MISMATCH',
    ],
    [(o) => (o.containers[0].mounts[0].target = '/wrong'), 'OLD_BIND_MISMATCH'],
    [(o) => o.containers[0].mounts.splice(0, 1), 'BIND_SCOPE_MISMATCH'],
    [(o) => o.containers[0].mounts.push(clone(o.containers[0].mounts[0])), 'BIND_SCOPE_MISMATCH'],
    [(o) => o.containers[0].mounts.shift(), 'BIND_SCOPE_MISMATCH'],
    [
      (o) => o.containers.find((c) => c.role === 'web').mounts.push(clone(o.containers[0].mounts[0])),
      'BIND_SCOPE_MISMATCH',
    ],
  ];
  for (const [mutate, code] of faults) {
    const f = fixture(t);
    mutate(f.observation);
    const result = await f.run();
    blocked(result, code);

    if (code) {
      assert.equal(result.observation, null);
    }
  }
  const f = fixture(t);
  for (const c of f.observation.containers) {
    for (const m of c.mounts.filter((m) => m.type === 'bind')) {
      m.source = m.source.slice('/host_mnt'.length);
    }
  }
  assert.equal((await f.run()).observation.containers.length, 8);
});

test('127 is blocked unclear, never normalized to clean exit zero; stopped writers required', async (t) => {
  const f = fixture(t);
  for (const c of f.observation.containers.filter((c) => ['api', 'worker'].includes(c.role))) {
    c.state.exitCode = 127;
  }
  const report = await f.run();
  blocked(report, 'API_EXIT_127_UNCLEAR');
  blocked(report, 'WORKER_EXIT_127_UNCLEAR');
  assert.equal(report.observation.containers.find((c) => c.role === 'api').exitCode, 127);
  for (const mutate of [
    (s) => {
      s.running = true;
      s.status = 'running';
    },
    (s) => (s.status = 'created'),
    (s) => (s.oomKilled = true),
    (s) => (s.restarting = true),
  ]) {
    const g = fixture(t);
    mutate(g.observation.containers[0].state);
    const result = await g.run();
    blocked(result);
    assert.equal(result.observation, null);
  }
  const g = fixture(t);
  g.observation.containers[0].state.exitCode = 1;
  blocked(await g.run(), 'API_STOP_NOT_CLEAN');
});

test('exact public namespace, context, ports and narrow projection enforced; no raw diagnostics escape', async (t) => {
  const faults = [
    (o) => (o.context = 'default'),
    (o) => o.containers.pop(),
    (o) => o.containers.push(clone(o.containers[0])),
    (o) => (o.containers[0].project = 'dip-local'),
    (o) => (o.containers[0].name = '/dip-local-api-1'),
    (o) => (o.containers[0].role = 'foreign'),
    (o) => (o.containers[1].id = o.containers[0].id),
    (o) => (o.containers[0].state.error = 'RAW_SECRET_ERROR'),
    (o) => (o.containers[0].Config = { Env: ['RAW_SECRET_ENV'] }),
    (o) => (o.containers.find((c) => c.role === 'web').ports['8080/tcp'][0].HostPort = '8080'),
    (o) => (o.containers.find((c) => c.role === 'web').ports['8080/tcp'][0].HostIp = '0.0.0.0'),
    (o) => (o.containers[0].networks[0].name = 'dip-local_scan_internal'),
    (o) => (o.containers[0].mounts.find((m) => m.type === 'volume').name = 'foreign-store'),
    (o) => (o.containers[0].mounts.find((m) => m.type === 'volume').name = PROJECT + '_RAW_SECRET\n'),
    (o) => (o.containers.find((c) => c.role === 'web').ports = {}),
    (o) => (o.containers[0].networks[0].name = PROJECT + '_scan_internal\nRAW_SECRET'),
  ];
  for (const mutate of faults) {
    const f = fixture(t);
    mutate(f.observation);
    const result = await f.run();
    blocked(result);
    assert.equal(result.observation, null);
    assert(!JSON.stringify(result).includes('RAW_SECRET'));
  }
  const f = fixture(t),
    result = await f.run({
      observe: async () => {
        throw Error('RAW_SECRET_DOCKER_MESSAGE');
      },
    });
  blocked(result, 'METADATA_OR_OBSERVATION_UNAVAILABLE');
  assert(!JSON.stringify(result).includes('RAW_SECRET'));
  blocked(await f.run({ observe: null }), 'DOCKER_OBSERVATION_NOT_COLLECTED');
});

test('after-observation file identities, bytes, old-root absence and markers fenced without repair', async (t) => {
  for (const mutate of [
    (f) => write(join(f.state, 'compose.cve.json'), JSON.stringify(f.overlay) + '\n'),
    (f) => {
      const p = join(f.state, 'compose.images.json');
      fs.renameSync(p, join(f.base, 'original'));
      write(p, f.pins);
    },
    (f) => directory(join(f.state, '.operation.lock')),
    (f) => directory(f.oldRoot),
    (f) => fs.chmodSync(f.cve.publicKeyPath, 0o600),
    (f) => {
      const p = join(f.state, 'llm.env');
      fs.renameSync(p, join(f.base, 'old-llm'));
      write(p, 'REPLACED');
    },
  ]) {
    const f = fixture(t),
      result = await f.run({
        observe: async () => {
          mutate(f);

          return clone(f.observation);
        },
      });
    blocked(result, 'METADATA_CHANGED_OR_HOLD');
    assert.equal(result.plan, null);
    assert.equal(result.planSha256, null);
    assert.equal(result.metadataStable, false);
  }
});

test('unknown flags/apply/duplicates/positionals rejected before any audit or subprocess', async () => {
  assert.deepEqual(parseRelocationArguments(['--old-root', '/a/absent']), { oldRoot: '/a/absent' });
  const bad = [
    [],
    ['--apply'],
    ['--help'],
    ['--old-root', '/a/absent', '--apply'],
    ['--old-root=/a/absent'],
    ['--old-root', '/a/absent', '--old-root', '/b'],
    ['--new-root', '/b'],
    ['--old-root', 'relative'],
    ['--old-root', '/a/absent', '--context', 'default'],
    ['--old-root', '/a/absent', 'status'],
  ];
  for (const args of bad) {
    assert.throws(() => parseRelocationArguments(args), /ARGUMENTS_REJECTED/);
    let auditCalls = 0,
      output = '';
    assert.equal(
      await relocationCli(args, {
        stdout: {
          write: (v) => {
            output += v;
          },
        },
        audit: async () => {
          auditCalls++;
        },
      }),
      2,
    );
    assert.equal(auditCalls, 0);
    blocked(JSON.parse(output));
  }
});

test('CLI valid injected run remains nonzero and sanitized; no live audit', async (t) => {
  const f = fixture(t);
  let output = '';
  const exit = await relocationCli(['--old-root', f.oldRoot], {
    stdout: {
      write: (s) => {
        output += s;
      },
    },
    audit: (options) => f.run({ oldRoot: options.oldRoot, observe: options.observe }),
    observe: async () => clone(f.observation),
  });
  assert.equal(exit, 2);
  blocked(JSON.parse(output), 'FOREIGN_CONSUMERS_UNKNOWN');
});

test('Docker adapter uses ONLY literal metadata projections, fixed desktop-linux, exact names and bounded subprocesses (fake execute)', async (t) => {
  const f = fixture(t),
    calls = [],
    before = tree(f.base);
  const observe = createDockerMetadataObserver({
    execute(executable, args, options, callback) {
      calls.push({ executable, args, options });
      assert.equal(executable, 'docker');
      assert.deepEqual(args.slice(0, 2), ['--context', 'desktop-linux']);
      assert.equal(options.cwd, f.root);
      assert.equal(options.shell, false);
      assert.equal(options.timeout, 10000);
      assert.equal(options.maxBuffer, 65536);
      assert(!('DOCKER_HOST' in options.env));
      assert(!('DOCKER_CONTEXT' in options.env));

      if (args[3] === 'ls') {
        assert(args.includes('--filter'));
        assert.equal(args.at(-1), '{{json .Names}}');
        callback(
          null,
          f.observation.containers.map((c) => JSON.stringify(c.name.slice(1))).join('\n') + '\n',
          'RAW_STDERR_NOT_USED',
        );
      } else {
        assert.deepEqual(args.slice(2, 6), ['container', 'inspect', '--format', CONTAINER_FORMAT]);
        const c = f.observation.containers.find((c) => c.name === '/' + args.at(-1));
        assert(c);
        callback(null, renderInspectTemplate(args[5], rawInspect(c)), 'RAW_STDERR_NOT_USED');
      }
    },
  });
  const report = await f.run({ observe });
  assert.equal(report.observation.containers.length, 8);
  assert.equal(calls.length, 10);
  assert.deepEqual(tree(f.base), before);
  assert(!CONTAINER_FORMAT.includes('Config.Env'));
  assert(!CONTAINER_FORMAT.includes('Health'));
  assert(!CONTAINER_FORMAT.includes('.State.Error'));
  assert(!CONTAINER_FORMAT.includes('{{json .}}'));
  assert(!CONTAINER_FORMAT.includes('{{json .State}}'));
  assert(!CONTAINER_FORMAT.includes('{{json .Config}}'));
  for (const c of calls) {
    assert(
      !c.args.some((v) => ['exec', 'logs', 'start', 'stop', 'rm', 'run', 'compose', '8080'].includes(v)),
    );
  }
});

test('literal inspect template handles missing bind Name, rejects the old field lookup, and projects no Env/Health/error data', (t) => {
  const f = fixture(t),
    api = rawInspect(f.observation.containers.find((c) => c.role === 'api'));
  assert(api.Mounts.filter((m) => m.Type === 'bind').every((m) => !Object.hasOwn(m, 'Name')));
  assert.equal(Object.hasOwn(api.State, 'Health'), false);
  const output = renderInspectTemplate(CONTAINER_FORMAT, api),
    value = JSON.parse(output);
  assert(value.mounts.filter((m) => m.type === 'bind').every((m) => m.name === null));
  assert(value.mounts.filter((m) => m.type === 'volume').every((m) => typeof m.name === 'string'));
  assert.deepEqual(value.networks.at(-1), null);
  assert(!output.includes('SYNTHETIC_ENV'));
  assert(!output.includes('SYNTHETIC_ERROR'));
  assert(!output.includes('SYNTHETIC_ADDRESS'));
  const broken = CONTAINER_FORMAT.replace('(index $m "Name")', '$m.Name');
  assert.notEqual(broken, CONTAINER_FORMAT);
  assert.throws(() => renderInspectTemplate(broken, api), /missing template map key: Name/);
  assert.throws(
    () => renderInspectTemplate('{{json .State.Health.Status}}', api),
    /missing template map key: Health/,
  );
  const namedBind = clone(api);
  namedBind.Mounts.find((m) => m.Type === 'bind').Name = '';
  assert.equal(
    JSON.parse(renderInspectTemplate(CONTAINER_FORMAT, namedBind)).mounts.find((m) => m.type === 'bind').name,
    '',
  );
});

test('authoritative expectedConfig web target is 8080/tcp -> host 127.0.0.1:8081; 80/tcp and protected host 8080 refuse', async (t) => {
  const f = fixture(t),
    model = expectedConfig(f.root, f.oldCve);
  assert.deepEqual(model.services.web.ports, [
    { host_ip: '127.0.0.1', published: '8081', target: 8080, protocol: 'tcp' },
  ]);
  const web = f.observation.containers.find((c) => c.role === 'web');
  assert.deepEqual(web.ports, portsFromSpec(model.services.web));
  const raw = rawInspect(web);
  assert.equal(raw.NetworkSettings.Ports['80/tcp'], null); // Exposed is not published.
  assert.deepEqual(JSON.parse(renderInspectTemplate(CONTAINER_FORMAT, raw)).ports, {
    '8080/tcp': [{ HostIp: '127.0.0.1', HostPort: '8081' }],
  });
  const accepted = await f.run({ observe: observerFromRawContainers(f.observation.containers) });
  blocked(accepted);
  assert.equal(
    accepted.observation.containers.find((c) => c.role === 'web').publicPort,
    '127.0.0.1:8081->8080/tcp',
  );
  for (const ports of [
    { '80/tcp': [{ HostIp: '127.0.0.1', HostPort: '8081' }] },
    { ...web.ports, '80/tcp': [{ HostIp: '127.0.0.1', HostPort: '8081' }] },
    { '8080/tcp': [{ HostIp: '127.0.0.1', HostPort: '8080' }] },
    { '8080/tcp': [{ HostIp: '0.0.0.0', HostPort: '8081' }] },
  ]) {
    const observation = clone(f.observation);
    observation.containers.find((c) => c.role === 'web').ports = ports;
    const result = await f.run({ observe: async () => observation });
    blocked(result, 'PUBLIC_PORT_SCOPE');
    assert.equal(result.observation, null);
  }
});

test('source-derived initializers project exactly the builtin none network with a nonempty ID; API exit127 remains blocked', async (t) => {
  const f = fixture(t),
    base = expectedConfig(f.root, f.oldCve);
  for (const role of ['auth-volume-init', 'scan-volume-init']) {
    assert.equal(base.services[role].network_mode, 'none');
    assert.equal(base.services[role].networks, undefined);
    assert.equal(f.model.services[role].network_mode, 'none');
    const initializer = f.observation.containers.find((c) => c.role === role),
      raw = rawInspect(initializer);
    assert.deepEqual(Object.keys(raw.NetworkSettings.Networks), ['none']);
    assert.equal(raw.HostConfig.NetworkMode, 'none');
    assert.match(raw.NetworkSettings.Networks.none.NetworkID, /^[a-f0-9]{64}$/);
    assert.equal(raw.NetworkSettings.Networks.none.EndpointID, '');
    assert.equal(raw.NetworkSettings.Networks.none.IPAddress, '');
    const projected = JSON.parse(renderInspectTemplate(CONTAINER_FORMAT, raw));
    assert.deepEqual(projected.networks, [
      { name: 'none', id: raw.NetworkSettings.Networks.none.NetworkID },
      null,
    ]);
  }
  f.observation.containers.find((c) => c.role === 'api').state.exitCode = 127;
  const result = await f.run({ observe: observerFromRawContainers(f.observation.containers) });
  blocked(result, 'API_EXIT_127_UNCLEAR');
  blocked(result, 'FOREIGN_CONSUMERS_UNKNOWN');
  assert.equal(result.metadataStable, true);
  assert.equal(result.plan.changes.length, 5);
  assert(!result.blockers.includes('NETWORK_SCOPE_UNKNOWN'));
  assert(result.observation);
  for (const role of ['auth-volume-init', 'scan-volume-init']) {
    assert.deepEqual(
      result.observation.containers.find((c) => c.role === role).networks,
      networksFromModel(base, role),
    );
  }
});

test('none network is denied on API/worker/web and every other non-initializer, alone or beside a public network', async (t) => {
  const f = fixture(t),
    none = { name: 'none', id: id('docker-builtin-network-none') };
  for (const role of roles.filter((role) => !['auth-volume-init', 'scan-volume-init'].includes(role))) {
    for (const additional of [false, true]) {
      const observation = clone(f.observation),
        c = observation.containers.find((c) => c.role === role);
      c.networks = additional ? [...c.networks, none] : [none];
      const result = await f.run({ observe: observerFromRawContainers(observation.containers) });
      blocked(result, 'NETWORK_SCOPE_UNKNOWN');
      assert.equal(result.observation, null);
      assert(result.plan);
    }
  }
});

test('initializer none exception refuses missing/multiple/other networks and empty, malformed or nonstring IDs', async (t) => {
  const f = fixture(t),
    none = { name: 'none', id: id('docker-builtin-network-none') };
  for (const role of ['auth-volume-init', 'scan-volume-init']) {
    const badNetworks = [
      [],
      [{ name: PROJECT + '_auth_internal', id: id('public-network') }],
      [none, { name: PROJECT + '_auth_internal', id: id('public-network') }],
      [none, { name: 'SYNTHETIC_FOREIGN_NETWORK', id: id('foreign') }],
      [{ name: 'NONE', id: none.id }],
      [{ name: 'none-extra', id: none.id }],
      [{ name: 'none', id: '' }],
      [{ name: 'none', id: null }],
      [{ name: 'none', id: [none.id] }],
      [{ name: 'none', id: 'not-an-id' }],
      [{ name: 'none', id: none.id + '\n' }],
    ];
    for (const networks of badNetworks) {
      const observation = clone(f.observation);
      observation.containers.find((c) => c.role === role).networks = networks;
      const result = await f.run({ observe: observerFromRawContainers(observation.containers) });
      blocked(result, 'NETWORK_SCOPE_UNKNOWN');
      assert.equal(result.observation, null);
      assert(!JSON.stringify(result).includes('SYNTHETIC_FOREIGN_NETWORK'));
    }
    // A real raw map cannot repeat its key; injected narrow observations still must not permit duplicates.
    const observation = clone(f.observation);
    observation.containers.find((c) => c.role === role).networks = [none, none];
    blocked(await f.run({ observe: async () => observation }), 'NETWORK_SCOPE_UNKNOWN');
  }
});

test('source-derived OpenAI/ModuleAPI models admit only normative credential-volume names without reading selections', async (t) => {
  const openai = validateOpenAiDeployment(syntheticOpenAiDeployment());
  const moduleapi = validateModuleApiDeployment(syntheticModuleApiDeployment());
  assert.equal(openai.credentialVolume, OPENAI_DEPLOYMENT.volumeKey);
  assert.equal(openAiVolumeName(openai.credentialVolume), true);
  assert.equal(moduleapi.credentialVolume, MODULEAPI_SLOT_DEPLOYMENT.volumeKey);
  assert.equal(openAiRouterSelection(openai.openrouter).keyVolume, openai.keyVolume);
  for (const [selection, expected] of [
    [openai, expectedOpenAiConfig],
    [moduleapi, expectedModuleApiConfig],
  ]) {
    const f = fixture(t),
      model = expected(f.root, f.oldCve, selection);
    assert.deepEqual(Object.keys(model.services).sort(), [...roles].sort());
    for (const c of f.observation.containers) {
      c.mounts = mountsFromModel(model, c.role);
      c.ports = portsFromSpec(model.services[c.role]);
      c.networks = networksFromModel(model, c.role);
    }
    const result = await f.run({ observe: observerFromRawContainers(f.observation.containers) });
    blocked(result);
    assert.equal(result.metadataStable, true);
    assert(result.observation);
    assert(result.observation.volumeNames.includes(selection.credentialVolume));
    assert(result.observation.volumeNames.includes(selection.keyVolume));
    assert(result.blockers.includes('RUNTIME_TOPOLOGY_AND_PROVIDER_CONFIGURATION_UNVERIFIED'));
  }
  const f = fixture(t);
  for (const name of [
    'openai-secrets-extra',
    'moduleapi-secrets-extra',
    'openai-secrets-' + 'a'.repeat(32),
    'moduleapi-secrets-' + 'a'.repeat(32),
    'diplom-public-8081-openai-key-' + 'a'.repeat(32),
    'diplom-public-8081-moduleapi-key-' + 'a'.repeat(32),
    'diplom-public-8081-llm-key-' + 'a'.repeat(31),
    'diplom-public-8081-llm-key-' + 'a'.repeat(33),
    'diplom-public-8081-llm-key-' + 'A'.repeat(32),
    'moduleapi-secrets\n',
    'diplom-public-8081-llm-key-' + 'a'.repeat(32) + '\n',
  ]) {
    assert.equal(openAiVolumeName(name), false);
    assert.throws(() => validateOpenAiDeployment({ ...openai, credentialVolume: name }));
    assert.throws(() => validateModuleApiDeployment({ ...moduleapi, credentialVolume: name }));
    const observation = clone(f.observation);
    observation.containers
      .find((c) => c.role === 'api')
      .mounts.push({
        type: 'volume',
        source: '/synthetic/private-volume',
        target: '/run/synthetic-credential',
        rw: false,
        name,
      });
    const result = await f.run({ observe: async () => observation });
    blocked(result, 'VOLUME_SCOPE_UNKNOWN');
    assert.equal(result.observation, null);
    assert(!JSON.stringify(result).includes(name));
  }
});

test('Docker failures expose safe category only, scoped extras stop inspection, malformed or oversized output refused', async (t) => {
  for (const [error, code] of [
    [Object.assign(Error('RAW_SECRET'), { code: 'ENOENT' }), 'DOCKER_SPAWN_UNAVAILABLE'],
    [Object.assign(Error('RAW_SECRET'), { killed: true }), 'DOCKER_TIMEOUT'],
    [
      Object.assign(Error('RAW_SECRET'), { code: 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' }),
      'DOCKER_OUTPUT_LIMIT',
    ],
    [Object.assign(Error('RAW_SECRET'), { code: 1 }), 'DOCKER_EXIT_NONZERO'],
  ]) {
    const f = fixture(t),
      observe = createDockerMetadataObserver({
        execute: (_e, _a, _o, cb) => cb(error, 'RAW_SECRET', 'RAW_SECRET'),
      });
    const result = await f.run({ observe });
    blocked(result, code);
    assert(!JSON.stringify(result).includes('RAW_SECRET'));
  }
  for (const [text, code] of [
    ['not-json RAW_SECRET', 'DOCKER_OUTPUT_INVALID'],
    ['x'.repeat(65537), 'DOCKER_OUTPUT_LIMIT'],
    [JSON.stringify('dip-public-images-foreign-1'), 'PUBLIC_NAMESPACE_MISMATCH'],
  ]) {
    const f = fixture(t);
    let calls = 0;
    const observe = createDockerMetadataObserver({
      execute: (_e, args, _o, cb) => {
        calls++;
        assert.equal(args[3], 'ls');
        cb(null, text);
      },
    });
    const result = await f.run({ observe });
    blocked(result, code);
    assert(calls <= 2);
    assert(!JSON.stringify(result).includes('RAW_SECRET'));
  }
});

const FS_HELPER = fileURLToPath(new URL('./deploy-relocation-audit-fs.py', import.meta.url));
const pythonProbe = (program, args, input) =>
  JSON.parse(
    execFileSync('/usr/bin/python3', ['-I', '-S', '-B', '-c', program, FS_HELPER, ...args], {
      cwd: '/',
      env: { LANG: 'C', LC_ALL: 'C', PATH: '/usr/bin:/bin' },
      shell: false,
      timeout: 15000,
      maxBuffer: 131072,
      encoding: 'utf8',
      input,
    }),
  );

test('R1: real ancestor swaps before descriptor stat/open or directory open read ZERO outside bytes', async (t) => {
  for (const phase of ['before-stat', 'before-open', 'before-dir-open']) {
    const f = fixture(t);
    const outside = join(f.base, 'synthetic-private-records');
    directory(outside);
    write(join(outside, 'descriptor.json'), 'SYNTHETIC_OUTSIDE_DESCRIPTOR_MUST_NOT_BE_READ', 0o444);
    const result = pythonProbe(
      `
import os, sys, json, runpy, stat
module = runpy.run_path(sys.argv[1], run_name='audit_race_test')
root, old, release, outside, phase = sys.argv[2:]
real_stat, real_open, real_read = os.stat, os.open, os.read
private = real_stat(outside + '/descriptor.json')
swapped, outside_bytes, allowed_bytes = False, 0, 0
opened_content = []
def swap():
    global swapped
    if swapped: return
    swapped = True
    os.chmod(release, 0o700)
    os.rename(release, release + '-retained')
    os.symlink(outside, release)
def guarded_stat(path, *args, **kwargs):
    if path == 'descriptor.json' and phase == 'before-stat': swap()
    return real_stat(path, *args, **kwargs)
def guarded_open(path, flags, *args, **kwargs):
    if path == 'descriptor.json' and phase == 'before-open': swap()
    if path == 'selected' and phase == 'before-dir-open': swap()
    assert flags & (os.O_WRONLY | os.O_RDWR | os.O_CREAT | os.O_TRUNC) == 0
    assert flags & os.O_NOFOLLOW
    assert path == '/' or (kwargs.get('dir_fd') is not None and '/' not in path)
    fd = real_open(path, flags, *args, **kwargs)
    if not stat.S_ISDIR(os.fstat(fd).st_mode):
        assert path in ('profile.json', 'compose.cve.json', 'compose.images.json', 'descriptor.json')
        opened_content.append(path)
    return fd
def guarded_read(fd, size):
    global outside_bytes, allowed_bytes
    s = os.fstat(fd)
    data = real_read(fd, size)
    if (s.st_dev, s.st_ino) == (private.st_dev, private.st_ino): outside_bytes += len(data)
    else: allowed_bytes += len(data)
    return data
os.stat, os.open, os.read = guarded_stat, guarded_open, guarded_read
reason = None
try:
    audit = module['Audit']({'root': root, 'oldRoot': old, 'cwd': root, 'uid': os.getuid()})
    audit.close()
except (module['Refusal'], OSError) as error:
    reason = str(error) if isinstance(error, module['Refusal']) else 'ANCHORED_OPEN_REFUSED'
finally:
    os.stat, os.open, os.read = real_stat, real_open, real_read
print(json.dumps({'swapped': swapped, 'outsideBytes': outside_bytes, 'allowedBytes': allowed_bytes,
                  'blocked': reason is not None, 'openedContent': opened_content}))
`,
      [f.root, f.oldRoot, f.cve.releaseHostDir, outside, phase],
    );
    assert.equal(result.swapped, true, phase);
    assert.equal(result.blocked, true, phase);
    assert.equal(result.outsideBytes, 0, phase);
    assert(result.allowedBytes > 0);
    assert(
      result.openedContent.every((n) =>
        ['profile.json', 'compose.cve.json', 'compose.images.json', 'descriptor.json'].includes(n),
      ),
    );
  }
});

test('R1: helper pins FDs across observation; revalidation never reopens content or secrets', async (t) => {
  const f = fixture(t),
    sentinel = join(f.state, '.deploy-supervisor-v1.lock');
  write(sentinel, 'SUPERVISOR_CONTENT_MUST_NOT_BE_READ');
  const result = pythonProbe(
    `
import os, sys, json, runpy, stat
module = runpy.run_path(sys.argv[1], run_name='audit_io_test')
root, old = sys.argv[2:]
real_open, real_read = os.open, os.read
opened, read_fds = [], set()
def guarded_open(path, flags, *args, **kwargs):
    assert path == '/' or (kwargs.get('dir_fd') is not None and '/' not in path)
    assert flags & os.O_NOFOLLOW
    assert not flags & (os.O_WRONLY | os.O_RDWR | os.O_CREAT | os.O_TRUNC)
    fd = real_open(path, flags, *args, **kwargs)
    if not stat.S_ISDIR(os.fstat(fd).st_mode):
        assert path in ('profile.json', 'compose.cve.json', 'compose.images.json', 'descriptor.json')
        opened.append(path)
    else: assert flags & os.O_DIRECTORY
    return fd
def guarded_read(fd, size):
    assert stat.S_ISREG(os.fstat(fd).st_mode)
    read_fds.add(fd)
    return real_read(fd, size)
os.open, os.read = guarded_open, guarded_read
try:
    audit = module['Audit']({'root': root, 'oldRoot': old, 'cwd': root, 'uid': os.getuid()})
    before = len(opened)
    pinned = {v[0] for v in audit.contents.values()}
    assert all(os.fstat(fd) for fd in pinned)
    audit.verify()
    assert pinned == {v[0] for v in audit.contents.values()}
    assert read_fds == pinned
    assert len(opened) == before == 4
    audit.close()
finally:
    os.open, os.read = real_open, real_read
print(json.dumps({'opened': opened, 'readHandles': len(read_fds), 'pinnedAcrossVerify': True}))
`,
    [f.root, f.oldRoot],
  );
  assert.deepEqual(result.opened.sort(), [
    'compose.cve.json',
    'compose.images.json',
    'descriptor.json',
    'profile.json',
  ]);
  assert.equal(result.readHandles, 4);
  assert.equal(result.pinnedAcrossVerify, true);
});

test('R2: unknown filenames never reach reports, hashes or protocol responses', async (t) => {
  for (const name of ['synthetic-private-token-NOT_A_CREDENTIAL', 'synthetic-private-hold-ID']) {
    const f = fixture(t);
    write(join(f.state, name), 'SYNTHETIC_PRIVATE_CONTENT');
    const before = tree(f.base);
    let output = '';
    await relocationCli(['--old-root', f.oldRoot], {
      stdout: {
        write: (s) => {
          output += s;
        },
      },
      audit: () => f.run({ observe: null }),
    });
    const report = JSON.parse(output);
    blocked(report);

    if (name.includes('hold')) {
      blocked(report, 'OPERATION_OR_PENDING_HOLD');
      assert.equal(report.plan, null);
    } else {
      blocked(report, 'UNREVIEWED_STATE_ENTRIES_PRESENT');
      assert.equal(report.metadataStable, true);
      assert.equal(report.plan.changes.length, 5);
      assert.equal(report.observation, null);
      assert.equal(report.planSha256, hash(JSON.stringify(ordered(report.plan))));
    }

    assert(!output.includes(name));
    assert(!output.includes('SYNTHETIC_PRIVATE_CONTENT'));
    assert.deepEqual(tree(f.base), before);
  }
  const f = fixture(t),
    name = 'synthetic-private-token-LATE';
  const report = await f.run({
    observe: async () => {
      write(join(f.state, name), 'PRIVATE');

      return clone(f.observation);
    },
  });
  blocked(report, 'METADATA_CHANGED_OR_HOLD');
  assert(!JSON.stringify(report).includes(name));
  assert.equal(report.plan, null);
  // Defense in depth for trusted adapter mistakes: unknown identity paths are filtered.
  const g = fixture(t);
  const metadata = async (request) => {
    const session = await createAnchoredMetadataReader()(request);
    session.snapshot.identities.push({
      path: 'synthetic-private-token-INJECTED',
      identity: Array(9).fill('1'),
    });

    return session;
  };
  const filtered = await g.run({ metadata });
  assert(filtered.plan);
  assert(!JSON.stringify(filtered).includes('synthetic-private-token'));
});

test('R3: pins, container/network IDs and descriptor hashes require primitive JSON strings', async (t) => {
  for (const value of [[image('api')], [], {}, { value: image('api') }, null, true, 123]) {
    const f = fixture(t);
    f.pins.services.api.image = value;
    write(join(f.state, 'compose.images.json'), f.pins);
    const report = await f.run({ observe: null });
    blocked(report, 'PIN_NOT_IMMUTABLE');
    assert.equal(report.plan, null);
  }
  for (const mutate of [
    (o) => (o.containers[0].id = [o.containers[0].id]),
    (o) => (o.containers[0].networks[0].id = [o.containers[0].networks[0].id]),
    (o) => (o.containers[0].image = [o.containers[0].image]),
  ]) {
    const f = fixture(t);
    mutate(f.observation);
    const result = await f.run();
    blocked(result);
    assert.equal(result.observation, null);
  }
  const f = fixture(t);
  f.descriptor.dbSha256 = [f.descriptor.dbSha256];
  write(join(f.cve.releaseHostDir, 'descriptor.json'), f.descriptor, 0o444);
  blocked(await f.run(), 'DESCRIPTOR_SCHEMA_OR_BINDING');
});

test('persistent supervisor sentinel is metadata-only, permits size zero, never proves an OS lease', async (t) => {
  for (const bytes of ['', 'SYNTHETIC_SENTINEL_CONTENT']) {
    const f = fixture(t);
    write(join(f.state, '.deploy-supervisor-v1.lock'), bytes);
    const before = tree(f.base),
      report = await f.run();
    blocked(report, 'SUPERVISOR_OS_LEASE_UNVERIFIED');
    assert(!report.blockers.includes('OPERATION_OR_PENDING_HOLD'));
    assert.equal(report.metadataStable, true);
    assert(report.plan);
    assert.equal(report.plan.changes.length, 5);
    assert(!JSON.stringify(report).includes('SYNTHETIC_SENTINEL_CONTENT'));
    assert.deepEqual(tree(f.base), before);
  }
  for (const mutate of [
    (f, p) => fs.chmodSync(p, 0o644),
    (f, p) => fs.linkSync(p, join(f.base, 'sentinel-hardlink')),
    (f, p) => {
      fs.unlinkSync(p);
      fs.symlinkSync(join(f.state, 'profile.json'), p);
    },
  ]) {
    const f = fixture(t),
      p = join(f.state, '.deploy-supervisor-v1.lock');
    write(p, '');
    mutate(f, p);
    const report = await f.run();
    blocked(report);
    assert.equal(report.plan, null);
  }
  const f = fixture(t);
  write(join(f.state, '.deploy-supervisor-v1.lock.pending'), '');
  blocked(await f.run(), 'OPERATION_OR_PENDING_HOLD');
});

test('filesystem subprocess is fixed isolated Python, no inherited env/shell; protocol cannot request arbitrary reads', async (t) => {
  const f = fixture(t);
  let launches = 0;
  const metadata = createAnchoredMetadataReader({
    launch(executable, args, options) {
      launches++;
      assert.equal(executable, '/usr/bin/python3');
      assert.deepEqual(args, ['-I', '-S', '-B', FS_HELPER]);
      assert.equal(options.cwd, '/');
      assert.equal(options.shell, false);
      assert.deepEqual(options.env, { LANG: 'C', LC_ALL: 'C', PATH: '/usr/bin:/bin' });
      assert.equal(options.timeout, 180000);
      assert.equal(options.killSignal, 'SIGKILL');

      return spawn(executable, args, options);
    },
  });
  const result = await f.run({ metadata });
  assert(result.plan);
  assert.equal(result.metadataStable, true);
  assert.equal(launches, 1);
  const response = execFileSync('/usr/bin/python3', ['-I', '-S', '-B', FS_HELPER], {
    cwd: '/',
    env: { LANG: 'C', LC_ALL: 'C', PATH: '/usr/bin:/bin' },
    shell: false,
    timeout: 15000,
    input:
      JSON.stringify({
        root: f.root,
        oldRoot: f.oldRoot,
        cwd: f.root,
        uid: process.getuid(),
        path: '/synthetic-private-record',
      }) + '\n',
    encoding: 'utf8',
  });
  assert.deepEqual(JSON.parse(response), { ok: false, code: 'FS_PROTOCOL_REJECTED' });
  assert(!response.includes('synthetic-private-record'));
});

test('partial audit: unreviewed entries retain a fixed blocker while narrow plan and observation proceed', async (t) => {
  const f = fixture(t),
    unknown = 'synthetic-private-token-UNREVIEWED';
  write(join(f.state, unknown), 'UNKNOWN_CONTENT_NOT_QUALIFIED');
  write(join(f.state, 'cve-refresh-status.json'), 'INVALID_UNREVIEWED_JSON');
  directory(join(f.state, 'synthetic-namespace-archive'));
  write(join(f.state, '.deploy-supervisor-v1.lock'), '');
  const before = tree(f.base);
  let observations = 0;
  const report = await f.run({
    observe: async () => {
      observations++;

      return clone(f.observation);
    },
  });
  blocked(report, 'UNREVIEWED_STATE_ENTRIES_PRESENT');
  blocked(report, 'SUPERVISOR_OS_LEASE_UNVERIFIED');
  assert.equal(observations, 1);
  assert.equal(report.metadataStable, true);
  assert.equal(report.plan.changes.length, 5);
  assert.equal(report.observation.containers.length, 8);
  assert.equal(report.plan.authority, 'review-only');
  assert(!report.blockers.includes('STATE_ENTRY_UNREVIEWED'));
  assert.equal(report.planSha256, hash(JSON.stringify(ordered(report.plan))));
  for (const value of [
    unknown,
    'UNKNOWN_CONTENT_NOT_QUALIFIED',
    'cve-refresh-status.json',
    'INVALID_UNREVIEWED_JSON',
    'synthetic-namespace-archive',
  ]) {
    assert(!JSON.stringify(report).includes(value));
  }
  assert.deepEqual(tree(f.base), before);
  // The same blocker survives an independent runtime failure and an unavailable observation.
  const runtimeFailure = await f.run({
    observe: async () => {
      const o = clone(f.observation);
      o.containers[0].state.exitCode = 127;

      return o;
    },
  });
  blocked(runtimeFailure, 'UNREVIEWED_STATE_ENTRIES_PRESENT');
  blocked(runtimeFailure, 'API_EXIT_127_UNCLEAR');
  blocked(await f.run({ observe: null }), 'UNREVIEWED_STATE_ENTRIES_PRESENT');
});

test('partial audit: unknown file/directory/symlink/FIFO get ZERO stat, open or content read; snapshot only adds a boolean', async (t) => {
  const f = fixture(t);
  const result = pythonProbe(
    `
import os, sys, json, runpy, stat
module = runpy.run_path(sys.argv[1], run_name='partial_audit_io_test')
root, old = sys.argv[2:]
state = root + '/.local-public-images'
names = ('synthetic-private-token-ZERO', 'synthetic-archive-UNREVIEWED', 'synthetic-private-link-UNREVIEWED',
         'synthetic-private-fifo-UNREVIEWED', 'cve-refresh-status.json')
private_text = 'UNREVIEWED_CONTENT_MUST_NOT_BE_OPENED'
for name in (names[0], names[4]):
    with open(state + '/' + name, 'w') as f: f.write(private_text)
    os.chmod(state + '/' + name, 0)
os.mkdir(state + '/' + names[1], 0)
os.symlink(state + '/' + names[0], state + '/' + names[2])
os.mkfifo(state + '/' + names[3], 0o600)
assert all(n not in module['STATE_FILES'] and n not in module['STATE_DIRS'] for n in names)
real_stat, real_lstat, real_open, real_read = os.stat, os.lstat, os.open, os.read
private_inodes = {(real_stat(state + '/' + n).st_dev, real_stat(state + '/' + n).st_ino) for n in (names[0], names[4])}
unknown_stats, unknown_opens, unknown_reads = 0, 0, 0
opened = []
def is_unknown(path):
    return isinstance(path, str) and any(n in path.split('/') for n in names)
def guarded_stat(path, *args, **kwargs):
    global unknown_stats
    if is_unknown(path):
        unknown_stats += 1
        raise AssertionError('unknown entry stat forbidden')
    return real_stat(path, *args, **kwargs)
def guarded_lstat(path, *args, **kwargs):
    global unknown_stats
    if is_unknown(path):
        unknown_stats += 1
        raise AssertionError('unknown entry lstat forbidden')
    return real_lstat(path, *args, **kwargs)
def guarded_open(path, flags, *args, **kwargs):
    global unknown_opens
    if is_unknown(path):
        unknown_opens += 1
        raise AssertionError('unknown entry open forbidden')
    fd = real_open(path, flags, *args, **kwargs)
    if stat.S_ISREG(os.fstat(fd).st_mode):
        assert path in ('profile.json', 'compose.cve.json', 'compose.images.json', 'descriptor.json')
        opened.append(path)
    return fd
def guarded_read(fd, size):
    global unknown_reads
    s = os.fstat(fd)
    if (s.st_dev, s.st_ino) in private_inodes:
        unknown_reads += 1
        raise AssertionError('unknown entry read forbidden')
    return real_read(fd, size)
os.stat, os.lstat, os.open, os.read = guarded_stat, guarded_lstat, guarded_open, guarded_read
try:
    audit = module['Audit']({'root': root, 'oldRoot': old, 'cwd': root, 'uid': os.getuid()})
    snapshot = audit.snapshot()
    assert set(snapshot) == {'files', 'identities', 'supervisorSentinel', 'unreviewedStateEntries'}
    assert snapshot['unreviewedStateEntries'] is True
    encoded = json.dumps(snapshot)
    assert all(n not in encoded for n in names) and private_text not in encoded
    assert all(n not in p for p in audit.nodes for n in names)
    audit.verify()
    assert audit.snapshot()['unreviewedStateEntries'] is True
    audit.close()
finally:
    os.stat, os.lstat, os.open, os.read = real_stat, real_lstat, real_open, real_read
print(json.dumps({'unknownStats': unknown_stats, 'unknownOpens': unknown_opens, 'unknownReads': unknown_reads,
                  'opened': opened, 'unreviewedStateEntries': True}))
`,
    [f.root, f.oldRoot],
  );
  assert.equal(result.unknownStats, 0);
  assert.equal(result.unknownOpens, 0);
  assert.equal(result.unknownReads, 0);
  assert.equal(result.unreviewedStateEntries, true);
  assert.deepEqual(result.opened.sort(), [
    'compose.cve.json',
    'compose.images.json',
    'descriptor.json',
    'profile.json',
  ]);
});

test('partial audit never bypasses marker holds or allowlisted metadata/schema/identity checks', async (t) => {
  for (const marker of [
    'synthetic-private-hold-ID',
    '.operation.lock',
    '.compose.images.pending',
    '.deploy-supervisor-v1.lock.extra',
  ]) {
    const f = fixture(t);
    write(join(f.state, 'synthetic-private-token-UNREVIEWED'), 'PRIVATE');
    write(join(f.state, marker), '');
    let calls = 0;
    const report = await f.run({
      observe: async () => {
        calls++;

        return clone(f.observation);
      },
    });
    blocked(report, 'OPERATION_OR_PENDING_HOLD');
    assert.equal(report.plan, null);
    assert.equal(calls, 0);
    assert(!JSON.stringify(report).includes(marker));
  }
  for (const mutate of [
    (f) => fs.chmodSync(join(f.state, 'profile.json'), 0o644),
    (f) => fs.linkSync(join(f.state, 'compose.images.json'), join(f.base, 'pins-hardlink')),
    (f) => {
      const p = join(f.state, 'compose.cve.json');
      fs.renameSync(p, join(f.base, 'overlay'));
      fs.symlinkSync(join(f.base, 'overlay'), p);
    },
  ]) {
    const f = fixture(t);
    write(join(f.state, 'synthetic-private-token-UNREVIEWED'), 'PRIVATE');
    mutate(f);
    let calls = 0;
    const report = await f.run({
      observe: async () => {
        calls++;

        return clone(f.observation);
      },
    });
    blocked(report);
    assert.equal(report.plan, null);
    assert.equal(calls, 0);
    assert(
      report.blockers.some((c) =>
        ['METADATA_OWNER_OR_MODE', 'METADATA_HARDLINK', 'METADATA_SYMLINK'].includes(c),
      ),
    );
  }
  const f = fixture(t);
  write(join(f.state, 'synthetic-private-token-UNREVIEWED'), 'PRIVATE');
  write(join(f.state, 'compose.cve.json'), JSON.stringify(f.overlay) + '\n');
  const drift = await f.run();
  blocked(drift, 'OLD_OVERLAY_NOT_BYTE_CANONICAL');
  blocked(drift, 'UNREVIEWED_STATE_ENTRIES_PRESENT');
  assert.equal(drift.plan, null);
  const g = fixture(t);
  write(join(g.state, 'synthetic-private-token-UNREVIEWED'), 'PRIVATE');
  const changed = await g.run({
    observe: async () => {
      const p = join(g.state, 'compose.images.json');
      fs.renameSync(p, join(g.base, 'original-pins'));
      write(p, g.pins);

      return clone(g.observation);
    },
  });
  blocked(changed, 'UNREVIEWED_STATE_ENTRIES_PRESENT');
  blocked(changed, 'METADATA_CHANGED_OR_HOLD');
  assert.equal(changed.plan, null);
  assert.equal(changed.planSha256, null);
  assert.equal(changed.metadataStable, false);
});

test('partial snapshot accepts only a boolean, never unknown-entry detail fields or required-name case aliases', async (t) => {
  for (const mutate of [
    (s) => {
      delete s.unreviewedStateEntries;
    },
    (s) => {
      s.unreviewedStateEntries = [true];
    },
    (s) => {
      s.unreviewedStateEntries = 'true';
    },
    (s) => {
      s.unreviewedStateEntries = 1;
    },
    (s) => {
      s.unreviewedEntries = ['SYNTHETIC_PRIVATE_IDENTIFIER'];
    },
    (s) => {
      s.unreviewedEntryCount = 23;
    },
  ]) {
    const f = fixture(t);
    const metadata = async (request) => {
      const session = await createAnchoredMetadataReader()(request);
      mutate(session.snapshot);

      return session;
    };
    const result = await f.run({ metadata });
    blocked(result, 'FS_PROTOCOL_REJECTED');
    assert.equal(result.plan, null);
    assert(!JSON.stringify(result).includes('SYNTHETIC_PRIVATE_IDENTIFIER'));
  }
  for (const name of ['profile.json', 'trust']) {
    const f = fixture(t);
    fs.renameSync(join(f.state, name), join(f.state, name.toUpperCase()));
    let calls = 0;
    const result = await f.run({
      observe: async () => {
        calls++;

        return clone(f.observation);
      },
    });
    blocked(result, 'REQUIRED_STATE_ENTRIES_MISSING');
    assert.equal(result.plan, null);
    assert.equal(calls, 0);
    assert(!JSON.stringify(result).includes(name.toUpperCase()));
  }
});

test('unreviewed catalog additions, removals and renames invalidate the plan without leaking names', async (t) => {
  for (const mutation of ['add', 'remove', 'rename']) {
    const f = fixture(t),
      name = 'synthetic-private-token-INITIAL',
      next = 'synthetic-private-token-REPLACED';
    write(join(f.state, name), 'PRIVATE');
    const report = await f.run({
      observe: async () => {
        if (mutation === 'add') {
          write(join(f.state, next), 'PRIVATE');
        } else if (mutation === 'remove') {
          fs.unlinkSync(join(f.state, name));
        } else {
          fs.renameSync(join(f.state, name), join(f.state, next));
        }

        return clone(f.observation);
      },
    });
    blocked(report, 'UNREVIEWED_STATE_ENTRIES_PRESENT');
    blocked(report, 'METADATA_CHANGED_OR_HOLD');
    assert.equal(report.plan, null);
    assert.equal(report.planSha256, null);
    assert(!JSON.stringify(report).includes(name));
    assert(!JSON.stringify(report).includes(next));
  }
});
