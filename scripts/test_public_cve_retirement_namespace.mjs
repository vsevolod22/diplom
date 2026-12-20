// Independent retirement-aware namespace regressions. ONLY disposable metadata and fake read-only engine queries.
// No adapter factories, app constructors, SQLite, real Docker, HTTP, provider requests or operational-state reads.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import ts from 'typescript';
import { fixture as publicMetadataFixture } from './public-refresh-cve-fixtures.mjs';
import { PROJECT, LABEL } from './public-image-stand.mjs';
import { publicCveConfig } from './refresh-public-cve.mjs';
import {
  expectedPublicLlmConfig,
  publicLlmEnvironmentOverlay,
  publicLlmRetentionTag,
  capturePublicLlmRetentions,
  inspectPublicLlmNamespace,
  inspectCurrentPublicLlmNamespace,
  validateLlmSelection,
} from './public-llm-stand.mjs';
import {
  OPENAI_DEPLOYMENT,
  PUBLIC_IMAGE_OPERATIONS,
  validateOpenAiDeployment,
  validateModuleApiDeployment,
} from './public-llm-source-build.mjs';
import {
  IMAGE_RETIREMENTS,
  IMAGE_RETIREMENT_ACK,
  retirementReference,
  applyImageRetirements,
} from './deploy-image-retirements.mjs';
import { createReferenceCustody, custodyCompletionReferences } from './deploy-reference-custody.mjs';
import { inspectCurrentCveNamespace } from './public-cve-current-namespace.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))),
  sha = (b) => createHash('sha256').update(b).digest('hex');
const clone = (v) => structuredClone(v);
const write = (p, v) =>
  fs.writeFileSync(p, Buffer.isBuffer(v) || typeof v === 'string' ? v : JSON.stringify(v), { mode: 0o600 });
const mkdir = (p) => fs.mkdirSync(p, { recursive: true, mode: 0o700 });
const role = (c) => c.Config.Labels['com.docker.compose.service'];
const HISTORICAL_NAMESPACE_SHA = '8d0427c2cfc3d5e00aa05b0092571d566f944566caccf11f0857e77ae211fc13';
const CRITICAL = [
  'public-cve-current-namespace.mjs',
  'public-cve-bridge-runtime.mjs',
  'public-llm-stand.mjs',
  'public-llm-source-build.mjs',
  'deploy-adapter.mjs',
  'deploy-history-leaf.mjs',
  'deploy-image-retirements.mjs',
  'deploy-reference-custody.mjs',
  'public-llm-deployment-catalog.mjs',
];
const sourceBefore = new Map(
  CRITICAL.map((name) => [name, sha(fs.readFileSync(join(ROOT, 'scripts', name)))]),
);
test.after(() => {
  for (const [name, h] of sourceBefore) {
    assert.equal(
      sha(fs.readFileSync(join(ROOT, 'scripts', name))),
      h,
      'production changed during independent run; freeze then rerun: ' + name,
    );
  }
});

function selected(version) {
  if (version < 6) {
    return validateLlmSelection({ version: 1, keyVolume: null });
  }

  const environment = {
    LLM_PROVIDER: 'openai',
    OPENAI_ENABLED: 'true',
    OPENAI_MODEL: OPENAI_DEPLOYMENT.model,
    OPENAI_ROUTING_APPROVED: 'true',
    OPENAI_RETENTION: 'no-training',
    OPENAI_POLICY_REVISION: 'independent-v1',
    OPENAI_ACCOUNTING_REVISION: 'independent-v1',
    OPENAI_MONETARY_LIMIT: 'uncapped',
    OPENAI_INPUT_PRICE_MICROS_PER_MILLION: '1000000',
    OPENAI_OUTPUT_PRICE_MICROS_PER_MILLION: '2000000',
    OPENAI_TIMEOUT_MS: '1000',
    OPENAI_REQUEST_BYTES: '65536',
    OPENAI_RESPONSE_BYTES: '8192',
    OPENAI_INPUT_TOKENS: '4096',
    OPENAI_OUTPUT_TOKENS: '256',
    OPENAI_FINDINGS: '100',
    OPENAI_MAX_CONCURRENT: '2',
    LLM_QUOTA_ENABLED: 'true',
    LLM_QUOTA_REVISION: 'independent-v1',
    LLM_QUOTA_WINDOW: 'utc-day',
    LLM_QUOTA_MONETARY_LIMIT: 'uncapped',
    LLM_QUOTA_USER_INPUT: '100000',
    LLM_QUOTA_USER_OUTPUT: '10000',
    LLM_QUOTA_SCAN_INPUT: '100000',
    LLM_QUOTA_SCAN_OUTPUT: '10000',
    LLM_QUOTA_WARNING_PERCENT: '80',
    LLM_QUOTA_REQUEST_INPUT: '4096',
    LLM_QUOTA_OBSERVATION_TOKENS: '65536',
    LLM_QUOTA_OBSERVATION_COST_MICROS: '1000000',
    LLM_QUOTA_RECEIPT_MS: '30000',
    LLM_QUOTA_REPLAY_DAYS: '7',
    LLM_QUOTA_MAX_ROWS: '100',
    LLM_QUOTA_DB_BYTES: '1048576',
    LLM_QUOTA_DISK_HEADROOM_BYTES: '134217728',
    LLM_QUOTA_BUSY_MS: '10',
    LLM_QUOTA_CLEANUP_BATCH: '10',
    LLM_QUOTA_LIFETIME_USER_COST_MICROS: '5000000',
  };
  const prior = validateOpenAiDeployment({
    version: 6,
    provider: 'OpenAI',
    keyVolume: null,
    openrouter: { version: 1, keyVolume: null },
    monetaryLimit: 'uncapped',
    credentialVolume: 'openai-secrets',
    environment,
    operations: PUBLIC_IMAGE_OPERATIONS,
  });

  if (version === 6) {
    return prior;
  }

  const next = Object.fromEntries(
    Object.entries(environment).filter(([key]) => key.startsWith('LLM_QUOTA_')),
  );
  Object.assign(next, {
    LLM_PROVIDER: 'moduleapi',
    MODULEAPI_ENABLED: 'true',
    MODULEAPI_MODEL: 'gpt-5.4-mini',
    MODULEAPI_ROUTING_APPROVED: 'true',
    MODULEAPI_RETENTION: 'unknown',
    MODULEAPI_POLICY_REVISION: 'synthetic-moduleapi-v1',
    MODULEAPI_ACCOUNTING_REVISION: 'synthetic-moduleapi-v1',
    MODULEAPI_MONETARY_LIMIT: 'uncapped',
    MODULEAPI_INPUT_PRICE_MICROS_PER_MILLION: '1100000',
    MODULEAPI_OUTPUT_PRICE_MICROS_PER_MILLION: '2300000',
    MODULEAPI_TIMEOUT_MS: '1000',
    MODULEAPI_REQUEST_BYTES: '65536',
    MODULEAPI_RESPONSE_BYTES: '8192',
    MODULEAPI_INPUT_TOKENS: '4096',
    MODULEAPI_OUTPUT_TOKENS: '256',
    MODULEAPI_FINDINGS: '100',
    MODULEAPI_MAX_CONCURRENT: '2',
  });

  return validateModuleApiDeployment({
    version: 7,
    provider: 'ModuleAPI',
    keyVolume: null,
    openrouter: clone(prior.openrouter),
    openai: prior,
    monetaryLimit: 'uncapped',
    environment: next,
    credentialVolume: 'moduleapi-secrets',
    operations: PUBLIC_IMAGE_OPERATIONS,
  });
}

function fixture(t, version = 7) {
  const f = publicMetadataFixture(t),
    selection = selected(version),
    cve = publicCveConfig(f.root, f.current);
  const model = expectedPublicLlmConfig(f.root, cve, selection);
  f.images['llm-egress'] = clone(f.images.egress);
  Object.assign(f.images['llm-egress'], {
    Id: 'sha256:' + sha('independent router'),
    RepoTags: [PROJECT + '-llm-egress:local'],
  });
  f.images['llm-egress'].Config.Cmd = ['python', '-I', 'openrouter.py'];

  if (version >= 6) {
    f.images['openai-egress'] = clone(f.images.egress);
    Object.assign(f.images['openai-egress'], {
      Id: 'sha256:' + sha('independent gateway ' + version),
      RepoTags: [PROJECT + '-openai-egress:local'],
    });
    f.images['openai-egress'].Config.Cmd =
      version === 7 ? ['python', '-I', 'moduleapi.py', '--serve'] : [...OPENAI_DEPLOYMENT.gatewayCommand];
  }

  f.containers = Object.entries(model.services).map(([name, spec], i) => {
    const c = f.makeContainer(name, spec, i);
    c.Config.Entrypoint = spec.entrypoint ?? c.Config.Entrypoint;

    if (name.endsWith('egress')) {
      c.Config.Env = [...f.images[name].Config.Env];
    }

    const command = [...(c.Config.Entrypoint ?? []), ...c.Config.Cmd];
    c.Path = command[0];
    c.Args = command.slice(1);
    c.Created = '2026-11-01T00:00:00.000Z';
    c.State.FinishedAt = name.endsWith('volume-init') ? '2026-11-01T00:00:01.000Z' : '0001-01-01T00:00:00Z';

    if (spec.ulimits) {
      c.HostConfig.Ulimits = [{ Name: 'core', Soft: 0, Hard: 0 }];
    }

    if (spec.logging) {
      c.HostConfig.LogConfig = { Type: spec.logging.driver, Config: clone(spec.logging.options) };
    }

    for (const mount of c.Mounts.filter((m) => m.Type === 'volume')) {
      const declaration = c.HostConfig.Mounts.find((m) => m.Target === mount.Destination),
        key = spec.volumes.find((m) => m.target === mount.Destination).source;
      mount.Name = model.volumes[key].name;
      mount.Driver = 'local';
      mount.Source = '/fixture/volumes/' + mount.Name;
      declaration.Source = mount.Name;

      if (mount.Destination.startsWith('/run/')) {
        declaration.VolumeOptions = { NoCopy: true };
      }
    }
    for (const [network, options] of Object.entries(spec.networks ?? {})) {
      if (options?.aliases) {
        c.NetworkSettings.Networks[PROJECT + '_' + network].Aliases = [...options.aliases];
      }
    }

    return c;
  });
  const ownership = { [LABEL]: 'v1', 'com.docker.compose.project': PROJECT };
  f.networks = Object.values(model.networks).map((n) => ({
    Name: n.name,
    Id: sha(n.name),
    Driver: 'bridge',
    Labels: ownership,
    Internal: Boolean(n.internal),
    Options: null,
    Containers: {},
  }));
  f.volumes = Object.entries(model.volumes).map(([key, v]) => ({
    Name: v.name,
    Driver: 'local',
    Scope: 'local',
    Options: null,
    Mountpoint: '/fixture/volumes/' + v.name,
    Labels:
      key === 'openai-secrets'
        ? { 'org.diplom.openai-secret': 'v1', 'org.diplom.openai-secret.claim': 'f'.repeat(32) }
        : key === 'moduleapi-secrets'
          ? { 'org.diplom.moduleapi-secret': 'v1', 'org.diplom.moduleapi-secret.claim': 'e'.repeat(32) }
          : ownership,
  }));
  f.attachments();
  write(join(f.stand, 'llm-profile.json'), selection);
  write(join(f.stand, 'compose.llm-env.json'), publicLlmEnvironmentOverlay(selection));
  write(join(f.stand, 'compose.images.json'), {
    services: Object.fromEntries(f.containers.map((c) => [role(c), { image: c.Image }])),
  });
  const images = new Map(Object.values(f.images).map((i) => [i.Id, i])),
    calls = [];
  const run = async (args) => {
    calls.push([...args]);
    assert.ok(
      ['container', 'image', 'network', 'volume'].includes(args[0]) && ['ls', 'inspect'].includes(args[1]),
      'only read-only fake queries',
    );
    assert.ok(
      !args.some((a) => /\.local-auth|\.local-stand|dip-local-full/.test(a)),
      'no other profile traversal',
    );
    let text;

    if (args[1] === 'inspect') {
      const rows = args
        .slice(2)
        .map((ref) =>
          args[0] === 'image'
            ? (images.get(ref) ?? [...images.values()].find((i) => i.RepoTags.includes(ref)))
            : f[args[0] + 's'].find((v) => v.Id === ref || v.Name === ref || v.Name === '/' + ref),
        );

      if (rows.some((v) => !v)) {
        throw Error('SYNTHETIC_METADATA_NOT_FOUND');
      }

      text = JSON.stringify(rows);
    } else if (args[0] === 'image') {
      const filter = args.find((a) => a.startsWith('reference='))?.slice(10),
        withId = args[args.indexOf('--format') + 1] === '{{.Repository}}:{{.Tag}}\t{{.ID}}';
      text = [...images.values()]
        .flatMap((i) =>
          i.RepoTags.filter((tag) => !filter || tag === filter).map(
            (tag) => tag + (withId ? '\t' + i.Id : ''),
          ),
        )
        .join('\n');
    } else {
      let rows = f[args[0] + 's'];
      for (const filter of args.filter((_, i) => args[i - 1] === '--filter')) {
        if (filter.startsWith('volume=')) {
          rows = rows.filter((c) => c.Mounts.some((m) => m.Type === 'volume' && m.Name === filter.slice(7)));
        } else if (filter.startsWith('label=')) {
          const [key, value] = filter.slice(6).split('=');
          rows = rows.filter((v) => (v.Config?.Labels ?? v.Labels)?.[key] === value);
        } else {
          assert.fail('unexpected fake query filter');
        }
      }

      if (args[args.indexOf('--format') + 1] === '{{.ID}}') {
        text = rows.map((v) => v.Id).join('\n');
      } else {
        text = rows
          .map(
            (v) =>
              (args[0] === 'container' ? v.Name.slice(1) : v.Name) +
              '\t' +
              ((v.Config?.Labels ?? v.Labels)?.['com.docker.compose.project'] ?? ''),
          )
          .join('\n');
      }
    }

    if (f.afterRead) {
      await f.afterRead(args, text);
    }

    return text;
  };
  const inspect = (transport = run) => inspectCurrentCveNamespace(transport, {}, f.root, cve, selection, {});
  const legacyCurrent = (transport = run) =>
    inspectCurrentPublicLlmNamespace(transport, {}, f.root, cve, selection, {});
  const historical = (transport = run) =>
    inspectPublicLlmNamespace(transport, {}, f.root, cve, selection, {});

  return Object.assign(f, { selection, cve, model, images, calls, run, inspect, legacyCurrent, historical });
}

function seedLegacy(f) {
  const audit = 'deploy-' + 'a'.repeat(32),
    dir = join(f.stand, 'llm-deployments', audit);
  mkdir(dir);
  for (const phase of ['fenced', 'before-api', 'after-api']) {
    mkdir(join(dir, phase));
  }
  const imageMetadata = Object.fromEntries(
    ['api', 'worker', 'web', 'llm-egress'].map((name) => {
      const image = f.images.get(f.containers.find((c) => role(c) === name).Image);

      return [name, { Id: image.Id, Os: image.Os, Config: clone(image.Config) }];
    }),
  );
  const build = {
    version: 1,
    phase: 'validated-before-build',
    sourceBasis: 'validated-before-build',
    retirementPolicy: null,
    baseline: { historyVersion: 4, llm: {} },
    imageMetadata,
    jwtIdentity: {},
    peers: [],
    pins: {
      services: Object.fromEntries(
        Object.entries(imageMetadata).map(([name, image]) => [name, { image: image.Id }]),
      ),
    },
    publicProfile: { version: 2, project: PROJECT, cve: f.current },
    source: '1'.repeat(64),
  };
  write(join(dir, 'build-checkpoint.json'), build);
  write(join(dir, 'complete.json'), { version: 1, project: PROJECT, preserved: true });
  const receipt = {
    version: 1,
    project: PROJECT,
    audit,
    checkpointSha256: sha(fs.readFileSync(join(dir, 'build-checkpoint.json'))),
    images: Object.fromEntries(
      Object.entries(imageMetadata).map(([name, image]) => [
        name,
        { image, tag: publicLlmRetentionTag(audit, name) },
      ]),
    ),
  };
  for (const p of ['image-retention-intent.json', 'image-retention.json']) {
    write(join(dir, p), receipt);
  }
  for (const row of Object.values(receipt.images)) {
    f.images.get(row.image.Id).RepoTags.push(row.tag);
  }
  const digest = sha(fs.readFileSync(join(dir, 'image-retention.json')));
  const references = Object.entries(receipt.images).map(([name, row]) => ({
    name,
    tag: row.tag,
    image: row.image.Id,
    config: row.image.Config,
    origin: { kind: 'llm-retention', audit, sha256: digest },
  }));
  assert.equal(
    capturePublicLlmRetentions(f.root).tags.length,
    4,
    'real legacy validator accepts original receipt',
  );

  return { audit, dir, receipt, references };
}

function adapterEvidence(dir) {
  return fs
    .readdirSync(dir)
    .sort()
    .filter((name) => !['operation.lock', 'complete.json'].includes(name))
    .map((path) => {
      const b = fs.readFileSync(join(dir, path));

      return { path, bytes: b.length, sha256: sha(b) };
    });
}

function seedAdapter(f, legacy) {
  const nonce = 'b'.repeat(32),
    dir = join(f.stand, 'deploy-adapter-v1', nonce);
  mkdir(join(dir, 'operation.lock'));
  write(join(dir, 'operation.lock/deploy-adapter-owner.json'), {
    version: 2,
    nonce,
    kind: 'preserving-deployment',
  });
  const names = ['api', 'web'],
    published = Object.fromEntries(
      names.map((name) => [name, f.containers.find((c) => role(c) === name).Image]),
    );
  const custody = createReferenceCustody({
    nonce,
    targets: names,
    published,
    runtime: published,
    references: legacy.references,
  });
  const candidates = Object.fromEntries(
    names.map((name) => {
      const old = custody.old.find((r) => r.name === name),
        tag = custody.candidates.find((r) => r.name === name).tag;
      f.images.get(published[name]).RepoTags.push(tag);

      return [name, { image: published[name], tag, oldImage: old.image, oldTag: old.tag }];
    }),
  );
  write(join(dir, 'reference-custody.json'), custody);
  write(join(dir, 'receipt-proof.json'), { synthetic: true });
  write(join(dir, 'intent.json'), {
    version: 2,
    kind: 'preserving-deployment',
    project: PROJECT,
    nonce,
    mode: 'app',
    services: names,
    daemon: 'synthetic-daemon',
    source: '2'.repeat(64),
    adapter: '3'.repeat(64),
    entrySources: Array(8).fill('4'.repeat(64)),
    backendSource: '5'.repeat(64),
    old: names.map((role) => ({
      role,
      id: f.containers.find((c) => role === c.Config.Labels['com.docker.compose.service']).Id,
      image: published[role],
    })),
    referenceCustody: custody,
    lifecycle: false,
  });
  for (const [name, row] of Object.entries(candidates)) {
    write(join(dir, 'built-' + name + '.json'), { role: name, ...row });
  }
  write(join(dir, 'built.json'), {
    version: 1,
    nonce,
    outcome: 'candidate-built-old-site-unchanged',
    candidates,
    referenceCustody: custody,
    lifecycle: false,
  });
  const complete = {
    version: 3,
    project: PROJECT,
    nonce,
    outcome: 'published',
    ...custodyCompletionReferences(custody, nonce, candidates),
    referenceCustody: custody,
    evidence: adapterEvidence(dir),
  };
  write(join(dir, 'complete.json'), complete);

  return { nonce, dir, complete, custody, candidates };
}

function waive(f, references) {
  const parent = join(f.stand, IMAGE_RETIREMENTS);
  mkdir(parent);
  const nonce = 'c'.repeat(32),
    path = join(parent, nonce + '.json');
  const value = {
    version: 1,
    project: PROJECT,
    nonce,
    acknowledgement: IMAGE_RETIREMENT_ACK,
    createdAt: 1794528000000,
    references: references.map(retirementReference),
  };
  write(path, value);
  assert.equal(applyImageRetirements(references, [value]).retiredTags.size, references.length);

  return { parent, path, value };
}

function removeTag(f, tag) {
  const image = [...f.images.values()].find((i) => i.RepoTags.includes(tag));
  assert.ok(image, 'fixture tag exists before simulated removal');
  image.RepoTags = image.RepoTags.filter((t) => t !== tag);

  return () => image.RepoTags.push(tag);
}

function preserve(paths) {
  const before = paths.map((p) => [p, fs.readFileSync(p)]);

  return () => {
    for (const [p, b] of before) {
      assert.deepEqual(fs.readFileSync(p), b, 'reader rewrote retained evidence');
    }
  };
}

function findHistoryLeaf() {
  const parse = (p) =>
    ts.createSourceFile(p, fs.readFileSync(p, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const edges = (p) => {
    const result = [];
    const visit = (n) => {
      if (
        (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) &&
        n.moduleSpecifier &&
        ts.isStringLiteral(n.moduleSpecifier) &&
        n.moduleSpecifier.text.startsWith('.')
      ) {
        result.push(resolve(dirname(p), n.moduleSpecifier.text));
      }

      ts.forEachChild(n, visit);
    };
    visit(parse(p));

    return [...new Set(result)];
  };
  const adapter = join(ROOT, 'scripts/deploy-adapter.mjs'),
    publicPath = join(ROOT, 'scripts/public-cve-current-namespace.mjs');
  const leaves = edges(adapter).filter(
    (p) =>
      p.endsWith('.mjs') &&
      fs.existsSync(p) &&
      parse(p).statements.some((n) => ts.isFunctionDeclaration(n) && n.name?.text === 'captureBuildHistory'),
  );
  assert.equal(
    leaves.length,
    1,
    'author must extract one shared read-only captureBuildHistory leaf, not import the adapter',
  );
  const leaf = leaves[0],
    seen = new Set(),
    todo = [publicPath];
  while (todo.length) {
    const p = todo.pop();

    if (seen.has(p)) {
      continue;
    }

    seen.add(p);
    for (const next of edges(p)) {
      if (next.endsWith('.mjs')) {
        todo.push(next);
      }
    }
  }
  assert.ok(seen.has(leaf), 'actual current namespace imports shared history leaf');
  const visited = new Set(),
    walk = (p) => {
      if (visited.has(p)) {
        return;
      }

      visited.add(p);
      for (const next of edges(p)) {
        assert.notEqual(next, leaf, 'new static import cycle reaches history leaf');
        assert.notEqual(next, adapter, 'read-only history imports the mutation adapter');
        assert.notEqual(next, publicPath, 'history leaf imports its current namespace caller');

        if (next.endsWith('.mjs')) {
          walk(next);
        }
      }
    };
  walk(leaf);
  for (const p of [leaf, publicPath]) {
    assert.ok(
      !/import\s*\(\s*['"][^'"]*deploy-adapter\.mjs['"]\s*\)/.test(fs.readFileSync(p, 'utf8')),
      'no lazy adapter import',
    );
  }

  return leaf;
}

test('actual source matches author frozen receipt ae3e4d52 and protected historical inspectors', () => {
  const path = join(
      ROOT,
      'test-results/completion20261111-cve-refresh-schema5/current-retirement-namespace/freeze.receipt.json',
    ),
    bytes = fs.readFileSync(path);
  assert.equal(sha(bytes), 'ae3e4d52a7bef03ba9d95eefc62d0f2dc17945dfee8500692ab3c5f3915313a2');
  const receipt = JSON.parse(bytes);
  for (const [name, expected] of Object.entries({
    ...receipt.sourceHashes,
    ...receipt.protectedHashesUnchanged,
  })) {
    assert.equal(
      sha(fs.readFileSync(join(ROOT, name))),
      expected,
      'frozen production/test baseline drift: ' + name,
    );
  }
});
test('actual runtime inspect body selects the current entry for v6/v7 and unchanged historical fallback', async (t) => {
  const path = join(ROOT, 'scripts/public-cve-bridge-runtime.mjs'),
    source = fs.readFileSync(path, 'utf8');
  const tree = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  let inspectSource;
  const guards = {};
  const visit = (n) => {
    if (
      ts.isPropertyAssignment(n) &&
      n.name.getText(tree) === 'inspect' &&
      ts.isArrowFunction(n.initializer)
    ) {
      inspectSource = n.initializer.getText(tree);
    }

    if (ts.isVariableDeclaration(n) && ['safe', 'ordered', 'equal'].includes(n.name.getText(tree))) {
      guards[n.name.getText(tree)] = n.initializer.getText(tree);
    }

    ts.forEachChild(n, visit);
  };
  visit(tree);
  assert.ok(
    tree.statements.some(
      (n) =>
        ts.isImportDeclaration(n) &&
        n.moduleSpecifier.text === './public-cve-current-namespace.mjs' &&
        n.importClause?.namedBindings?.elements?.some((e) => e.name.text === 'inspectCurrentCveNamespace'),
    ),
    'runtime imports actual agreed production entry',
  );
  assert.ok(inspectSource, 'one real runtime.inspect arrow exists');
  assert.deepEqual(Object.keys(guards).sort(), ['equal', 'ordered', 'safe']);
  const runtimeInspect = Function(
    'root',
    'selection',
    'roles',
    'llm',
    'inspectCurrentCveNamespace',
    'PROJECT',
    'const safe=' +
      guards.safe +
      ';const ordered=' +
      guards.ordered +
      ';const equal=' +
      guards.equal +
      ';return (' +
      inspectSource +
      ')',
  );
  for (const version of [6, 7]) {
    const f = fixture(t, version),
      legacy = seedLegacy(f);
    seedAdapter(f, legacy);
    waive(f, [legacy.references[0]]);
    removeTag(f, legacy.references[0].tag);
    const method = runtimeInspect(
      f.root,
      f.selection,
      Object.keys(f.model.services),
      { inspectCurrentPublicLlmNamespace },
      inspectCurrentCveNamespace,
      PROJECT,
    );
    assert.equal(
      (await method(f.run, {}, f.cve, {})).containers.length,
      8,
      'actual runtime body invokes retirement-aware entry',
    );
  }
  const legacy = fixture(t, 1),
    original = seedLegacy(legacy);
  waive(legacy, [original.references[0]]);
  removeTag(legacy, original.references[0].tag);
  const historical = runtimeInspect(
    legacy.root,
    legacy.selection,
    Object.keys(legacy.model.services),
    { inspectCurrentPublicLlmNamespace },
    inspectCurrentCveNamespace,
    PROJECT,
  );
  await assert.rejects(
    historical(legacy.run, {}, legacy.cve, {}),
    'actual runtime historical fallback must not adopt retirements',
  );
});
for (const version of [6, 7]) {
  test(`v${version} actual current namespace baseline validates real legacy/custody evidence read-only`, async (t) => {
    const f = fixture(t, version),
      legacy = seedLegacy(f),
      adapter = seedAdapter(f, legacy),
      unchanged = preserve([
        join(legacy.dir, 'image-retention.json'),
        join(adapter.dir, 'complete.json'),
        join(adapter.dir, 'reference-custody.json'),
      ]);
    const found = await f.inspect();
    assert.equal(found.containers.length, 8);
    assert.equal(found.networks.length, Object.keys(f.model.networks).length);
    unchanged();
    assert.ok(f.calls.length > 0);
    assert.ok(f.calls.every((a) => ['ls', 'inspect'].includes(a[1])));
    assert.equal(fs.existsSync(join(f.stand, '.operation.lock')), false);
  });
}
for (const version of [6, 7]) {
  test(`v${version} missing retired legacy reference is admitted only by exact valid waiver`, async (t) => {
    const f = fixture(t, version),
      legacy = seedLegacy(f);
    seedAdapter(f, legacy);
    const reference = legacy.references.find((r) => r.name === 'api');
    const waiver = waive(f, [reference]),
      unchanged = preserve([join(legacy.dir, 'image-retention.json'), waiver.path]);
    removeTag(f, reference.tag);
    const found = await f.inspect();
    assert.equal(found.containers.length, 8);
    unchanged();
    assert.ok(
      !f.calls.some((a) => a[0] === 'image' && a[1] === 'inspect' && a[2] === reference.tag),
      'missing waived tag is not inspected or synthesized',
    );
    const bytes = fs.readFileSync(waiver.path);
    fs.unlinkSync(waiver.path);
    await assert.rejects(f.inspect(), 'missing unretired tag refuses');
    write(waiver.path, bytes);
  });
}
for (const version of [6, 7]) {
  test(`v${version} one valid waiver cannot excuse another missing legacy or active adapter reference`, async (t) => {
    const f = fixture(t, version),
      legacy = seedLegacy(f),
      adapter = seedAdapter(f, legacy);
    waive(f, [legacy.references[0]]);
    removeTag(f, legacy.references[0].tag);
    const restoreLegacy = removeTag(f, legacy.references.find((r) => r.name === 'web').tag);
    await assert.rejects(f.inspect());
    restoreLegacy();
    const restoreCurrent = removeTag(f, adapter.candidates.api.tag);
    await assert.rejects(f.inspect());
    restoreCurrent();
    assert.equal((await f.inspect()).containers.length, 8);
  });
}
for (const version of [6, 7]) {
  test(`v${version} arbitrary adapter-looking aliases are not namespace authority`, async (t) => {
    const f = fixture(t, version),
      legacy = seedLegacy(f);
    seedAdapter(f, legacy);
    const image = f.images.get(f.containers.find((c) => role(c) === 'api').Image);
    for (const tag of [
      'dip-deploy-api:candidate-' + 'f'.repeat(32),
      'dip-deploy-web:old-' + 'e'.repeat(32),
      PROJECT + '-api:retained-' + 'd'.repeat(32),
    ]) {
      image.RepoTags.push(tag);
      await assert.rejects(f.inspect(), 'unknown concrete tag rejected: ' + tag.split(':')[0]);
      image.RepoTags = image.RepoTags.filter((t) => t !== tag);
    }
    assert.equal((await f.inspect()).containers.length, 8);
  });
}
for (const version of [6, 7]) {
  test(`v${version} receipt-bound current tag ID Config and tag-presence drift refuse on actual query path`, async (t) => {
    const f = fixture(t, version),
      legacy = seedLegacy(f),
      adapter = seedAdapter(f, legacy);
    const target = adapter.candidates.api.tag;
    for (const fault of ['ID', 'Config', 'tag']) {
      let reached = false;
      const transport = async (args) => {
        const text = await f.run(args);

        if (args[0] !== 'image' || args[1] !== 'inspect' || !args.slice(2).includes(target)) {
          return text;
        }

        reached = true;
        const rows = JSON.parse(text),
          row = rows.find((i) => i.RepoTags.includes(target));
        assert.ok(row);

        if (fault === 'ID') {
          row.Id = 'sha256:' + 'f'.repeat(64);
        }

        if (fault === 'Config') {
          row.Config.Cmd = ['unapproved-command'];
        }

        if (fault === 'tag') {
          row.RepoTags = row.RepoTags.filter((t) => t !== target);
        }

        return JSON.stringify(rows);
      };
      await assert.rejects(f.inspect(transport), fault + ' drift accepted');
      assert.equal(
        reached,
        true,
        'production must inspect actual receipt-bound tag, not bypass ID/config validation',
      );
    }
    assert.equal((await f.inspect()).containers.length, 8);
  });
}
test('malformed waivers cannot excuse an actually missing legacy image alias', async (t) => {
  const f = fixture(t),
    legacy = seedLegacy(f);
  seedAdapter(f, legacy);
  const ref = legacy.references[0],
    w = waive(f, [ref]);
  removeTag(f, ref.tag);
  const cases = {
    ack: (v) => {
      v.acknowledgement = 'yes';
    },
    project: (v) => {
      v.project = 'another-project';
    },
    origin: (v) => {
      v.references[0].origin.sha256 = 'f'.repeat(64);
    },
    image: (v) => {
      v.references[0].image = 'sha256:' + 'e'.repeat(64);
    },
    role: (v) => {
      v.references[0].name = 'web';
    },
    unknown: (v) => {
      v.references[0].tag = 'unrelated:old';
    },
    duplicate: (v) => {
      v.references.push(clone(v.references[0]));
    },
    empty: (v) => {
      v.references = [];
    },
    extra: (v) => {
      v.allowAll = true;
    },
  };
  for (const [name, change] of Object.entries(cases)) {
    await t.test(name, async () => {
      const bad = clone(w.value);
      change(bad);
      write(w.path, bad);
      await assert.rejects(f.inspect(), name);
    });
  }
  write(w.path, w.value);
  assert.equal((await f.inspect()).containers.length, 8);
  fs.chmodSync(w.path, 0o644);
  await assert.rejects(f.inspect());
  fs.chmodSync(w.path, 0o600);
  fs.renameSync(w.path, w.path + '.saved');
  fs.symlinkSync(w.path + '.saved', w.path);
  await assert.rejects(f.inspect());
  fs.unlinkSync(w.path);
  fs.renameSync(w.path + '.saved', w.path);
});
test('coherently resealed malformed borrowed custody cannot grant current tag authority', async (t) => {
  const f = fixture(t),
    legacy = seedLegacy(f),
    a = seedAdapter(f, legacy),
    path = join(a.dir, 'complete.json'),
    original = fs.readFileSync(path),
    custodyBytes = fs.readFileSync(join(a.dir, 'reference-custody.json'));
  const bad = clone(a.complete);
  bad.referenceCustody.old[0].origin.sha256 = 'f'.repeat(64);
  bad.borrowedReferences[0].origin.sha256 = 'f'.repeat(64);
  write(join(a.dir, 'reference-custody.json'), bad.referenceCustody);
  bad.evidence = adapterEvidence(a.dir);
  write(path, bad);
  await assert.rejects(f.inspect(), 'coherent hashes cannot replace real original provenance');
  write(join(a.dir, 'reference-custody.json'), custodyBytes);
  write(path, original);
  assert.equal((await f.inspect()).containers.length, 8);
});
test('tampered indexed evidence, original custody bytes or operation owner fail closed', async (t) => {
  const f = fixture(t),
    legacy = seedLegacy(f),
    a = seedAdapter(f, legacy);
  for (const file of [
    'receipt-proof.json',
    'reference-custody.json',
    'operation.lock/deploy-adapter-owner.json',
  ]) {
    const p = join(a.dir, file),
      before = fs.readFileSync(p);
    write(
      p,
      file.includes('owner')
        ? { version: 2, nonce: 'f'.repeat(32), kind: 'preserving-deployment' }
        : Buffer.concat([before, Buffer.from(' ')]),
    );
    await assert.rejects(f.inspect(), file);
    write(p, before);
  }
  assert.equal((await f.inspect()).containers.length, 8);
});
test('retirement bytes remain fenced across actual namespace awaits', async (t) => {
  const f = fixture(t),
    legacy = seedLegacy(f);
  seedAdapter(f, legacy);
  const w = waive(f, [legacy.references[0]]);
  removeTag(f, legacy.references[0].tag);
  let changed = false;
  f.afterRead = (args) => {
    if (!changed && args[0] === 'container' && args[1] === 'inspect') {
      changed = true;
      fs.appendFileSync(w.path, ' ');
    }
  };
  await assert.rejects(f.inspect());
  assert.equal(changed, true);
  f.afterRead = null;
  write(w.path, w.value);
  assert.equal((await f.inspect()).containers.length, 8);
});
test('historical namespace implementation is byte-identical and does not gain retirement authority', async (t) => {
  assert.equal(sha(inspectPublicLlmNamespace.toString()), HISTORICAL_NAMESPACE_SHA);
  const f = fixture(t, 1),
    legacy = seedLegacy(f);
  waive(f, [legacy.references[0]]);
  removeTag(f, legacy.references[0].tag);
  await assert.rejects(f.legacyCurrent(), 'historical current-wrapper branch remains legacy-strict');
  await assert.rejects(f.historical());
});
test('shared history leaf has no new static cycle or adapter dependency; real import closure is inert', () => {
  const leaf = findHistoryLeaf();
  const program = `import fs from 'node:fs';import cp from 'node:child_process';import net from 'node:net';import http from 'node:http';import https from 'node:https';import {syncBuiltinESMExports} from 'node:module';
const deny=()=>{throw Error('IMPORT_SIDE_EFFECT');};
for(const key of ['writeFile','writeFileSync','appendFile','appendFileSync','mkdir','mkdirSync','mkdtemp','mkdtempSync','rename','renameSync','unlink','unlinkSync','rm','rmSync','rmdir','rmdirSync'])fs[key]=deny;
for(const key of ['exec','execSync','execFile','execFileSync','spawn','spawnSync','fork'])cp[key]=deny;
for(const key of ['connect','createConnection','createServer'])net[key]=deny;
for(const obj of [http,https])for(const key of ['request','get','createServer'])obj[key]=deny;
globalThis.fetch=deny;
for(const key of ['readFileSync','readFile','readdirSync','readdir','lstatSync','statSync','existsSync','openSync','open']){const original=fs[key];fs[key]=function(p,...args){if(typeof p==='string'&&/(?:\\.local-public-images|\\.local-stand|\\.local-auth|scan-jwt|\\.env$|\\.pem$)/.test(p))deny();return original.call(this,p,...args);};}
for(const key of ['writeFile','appendFile','mkdir','mkdtemp','rename','unlink','rm','rmdir','chmod','chown','link','symlink','truncate'])fs.promises[key]=deny;
for(const key of ['readFile','readdir','lstat','stat','open','access']){const original=fs.promises[key];fs.promises[key]=function(p,...args){if(typeof p==='string'&&/(?:\\.local-public-images|\\.local-stand|\\.local-auth|scan-jwt|\\.env$|\\.pem$)/.test(p))deny();return original.call(this,p,...args);};}
syncBuiltinESMExports();await import(${JSON.stringify(pathToFileURL(leaf).href)});await import(${JSON.stringify(pathToFileURL(join(ROOT, 'scripts/public-cve-current-namespace.mjs')).href)});await import(${JSON.stringify(pathToFileURL(join(ROOT, 'scripts/public-cve-bridge-runtime.mjs')).href)});console.log('IMPORT_INERT_OK');`;
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', program], {
    cwd: ROOT,
    env: { PATH: '/usr/bin:/bin' },
    encoding: 'utf8',
    timeout: 15000,
    maxBuffer: 16384,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, 'actual import closure produced side effect or cycle');
  assert.equal(result.stderr, '');
  assert.equal(result.stdout.trim(), 'IMPORT_INERT_OK');
});
