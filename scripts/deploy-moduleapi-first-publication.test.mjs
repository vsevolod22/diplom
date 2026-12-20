// Real deployment orchestration and SQLite; Docker and HTTP are fixture transports.
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import fsDefault from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import test from 'node:test';
import { readEngineJournal } from './deploy-authority.mjs';
import { runDeployment } from './deploy-core.mjs';
import { captureBuildHistory } from './deploy-history-leaf.mjs';
import { BOOTSTRAP_COMPLETION_VERSION } from './deploy-reference-custody.mjs';
import { adapterFixture } from './moduleapi-slot-transition-fixture.mjs';
import { loadCveRuntime } from './public-cve-bridge-runtime.mjs';
import { LABEL, PROJECT } from './public-image-stand.mjs';
import {
  publicAuthSchemaCurrent,
  publicLlmEnvironmentOverlay,
  readPublicLlmBinding,
} from './public-llm-stand.mjs';
import { validateModuleApiDeployment } from './public-llm-source-build.mjs';
import { PUBLIC_DRAIN_COUNTS_SQL } from './refresh-public-cve.mjs';

const DB = createRequire(new URL('../server/api/package.json', import.meta.url))('better-sqlite3');
const APPLY = Object.freeze({ mode: 'app', bootstrapModuleApi: true, apply: true });
const OLD_RUNTIME = ['api', 'egress', 'web', 'worker'];
const OLD_PEERS = [...OLD_RUNTIME, 'auth-volume-init', 'scan-volume-init'].sort();
const TARGETS = ['api', 'egress', 'llm-egress', 'openai-egress', 'web', 'worker'];
const NEW_NETWORKS = ['llm_internal', 'llm_uplink', 'openai_internal', 'openai_uplink'];
const TIMEOUT = 180_000;

const read = (path) => JSON.parse(fs.readFileSync(path, 'utf8'));
const peers = (f) =>
  Object.fromEntries(
    f
      .containers()
      .filter((c) => f.role(c))
      .map((c) => [f.role(c), structuredClone(c)]),
  );
const inspectsApiByName = (args) =>
  args[0] === 'container' && args[1] === 'inspect' && args.slice(2).includes(`${PROJECT}-api-1`);
const auditDir = (f) => {
  assert.equal(f.operationNonces.length, 1, 'one shared lease');

  return join(f.stand, 'deploy-adapter-v1', f.operationNonces[0]);
};
function detail(f, result) {
  const failurePath =
    f.operationNonces.length === 1 && join(auditDir(f), `failure-${result.phase.toLowerCase()}.json`);
  const failure = failurePath && fs.existsSync(failurePath) ? read(failurePath) : null;

  return JSON.stringify({ result, failure, events: f.events, diagnostics: f.diagnostics });
}

function replaceWithIdenticalFile(path) {
  const before = fs.statSync(path, { bigint: true });
  const substitute = path + '.substitute';
  fs.copyFileSync(path, substitute, fs.constants.COPYFILE_EXCL);
  fs.renameSync(substitute, path);
  assert.notEqual(fs.statSync(path, { bigint: true }).ino, before.ino);
}

function assertUnpublished(f) {
  assert.equal(readPublicLlmBinding(f.root), null);
  assert.equal(fs.existsSync(join(f.stand, 'compose.llm-env.json')), false);
  assert.equal(f.httpCalls.length, 0);
  assert.ok(!f.events.includes('up:web'));
}

function assertAbsentLlmFiles(f) {
  for (const kind of ['history', 'quota']) {
    for (const suffix of ['', '-journal', '-wal', '-shm']) {
      assert.equal(fs.lstatSync(f.paths[kind] + suffix, { throwIfNoEntry: false }), undefined);
    }
  }
}

function assertNoOldLifecycle(f, old) {
  const ids = new Set(Object.values(old).map((c) => c.Id));
  assert.ok(
    !f.calls.some(
      (args) =>
        args[0] === 'container' &&
        ['exec', 'start', 'stop', 'rm'].includes(args[1]) &&
        args.slice(2).some((value) => ids.has(value)),
    ),
    'no exec, stop, start or removal of any original ID',
  );
}

function assertRetainedLease(f, result, phase) {
  const diagnostic = detail(f, result);
  assert.equal(result.ok, false, diagnostic);
  assert.equal(result.phase, phase, diagnostic);
  assert.equal(result.lock, 'retained');
  assert.equal(result.needsRecovery, true);
  assert.ok(f.locked());
  const audit = auditDir(f);
  assert.ok(!fs.existsSync(join(audit, 'complete.json')));

  return audit;
}

function assertHold(f, result, phase) {
  const audit = assertRetainedLease(f, result, phase);
  assert.equal(result.state, 'recovery-required');
  assert.equal(result.publishAttempted, false);
  for (const name of ['publication-submission.json', 'published.json']) {
    assert.ok(!fs.existsSync(join(audit, name)), name);
  }
  assert.deepEqual(Object.keys(f.pins().services).sort(), OLD_PEERS);
  assertUnpublished(f);

  return audit;
}

function assertRetainedAccountAndReport(f) {
  const { subject, scanId } = f.retainedReport;
  const auth = new DB(f.paths.auth, { readonly: true, fileMustExist: true });
  const ledger = new DB(f.paths.ledger, { readonly: true, fileMustExist: true });
  try {
    assert.equal(publicAuthSchemaCurrent(auth), 5);
    assert.equal(
      auth.prepare('SELECT email FROM users WHERE id=?').pluck().get(subject),
      'first@example.test',
    );
    assert.equal(ledger.pragma('user_version', { simple: true }), 15);
    assert.deepEqual(ledger.prepare('SELECT subject,state FROM scans WHERE id=?').get(scanId), {
      subject,
      state: 'completed',
    });
    assert.deepEqual(
      ledger.prepare('SELECT finding_count,outcome FROM scan_results WHERE scan_id=?').get(scanId),
      { finding_count: 1, outcome: 'checked' },
    );
    assert.deepEqual(
      ledger
        .prepare('SELECT finding_id,rule_id,line,evidence_ref FROM scan_findings WHERE scan_id=?')
        .all(scanId),
      [{ finding_id: 'secret-0-0', rule_id: 'fixture-rule', line: 3, evidence_ref: 'result-0-secret-0' }],
    );
  } finally {
    ledger.close();
    auth.close();
  }
}

test(
  'stopped A5 B0 publishes Luna v7 directly, preserving the existing account and report and opening web last',
  { timeout: TIMEOUT },
  async (t) => {
    const f = await adapterFixture(t, { bootstrap: true });
    const old = peers(f);
    const oldPins = f.pins();
    const oldNetworks = structuredClone(f.networks);
    const oldVolumes = structuredClone(f.volumes);
    const jwt = fs.readFileSync(join(f.stand, 'scan-jwt'));
    const profile = fs.readFileSync(join(f.stand, 'profile.json'), 'utf8');
    const settings = Object.fromEntries(
      fs.readdirSync(f.settings).map((name) => [name, fs.readFileSync(join(f.settings, name))]),
    );
    assert.equal(profile, JSON.stringify({ version: 1, project: PROJECT, cve: null }));
    assert.deepEqual(Object.keys(old).sort(), OLD_PEERS);
    for (const [name, c] of Object.entries(old)) {
      assert.equal(c.State.Status, 'exited');
      assert.equal(c.State.Running, false);
      assert.equal(c.State.Pid, 0);
      assert.equal(c.State.ExitCode, 0);
      assert.ok(
        Date.parse(c.State.FinishedAt) > Date.parse(c.State.StartedAt) && Date.parse(c.State.StartedAt) > 0,
      );
      assert.equal(c.Config.Image, oldPins.services[name].image);
      assert.equal(c.Image, oldPins.services[name].image);
      assert.equal(c.Config.Labels[LABEL], 'v1');
      assert.equal(c.Config.Labels['com.docker.compose.project'], PROJECT);
    }
    assert.deepEqual(
      [...f.images.keys()].sort(),
      [...new Set(Object.values(old).map((c) => c.Image))].sort(),
    );
    assert.deepEqual(Object.keys(settings).sort(), [
      'llm.env',
      'moduleapi-deployment.json',
      'openai-deployment.json',
    ]);
    for (const name of Object.keys(settings)) {
      assert.equal(fs.statSync(join(f.settings, name)).mode & 0o777, 0o600);
    }
    assert.equal(oldNetworks.length, 4);
    assert.ok(oldNetworks.every((network) => Object.keys(network.Containers).length === 0));
    assert.deepEqual(oldVolumes.map((volume) => volume.Name).sort(), [
      `${PROJECT}_auth_accounts`,
      `${PROJECT}_scan_ledger`,
      'moduleapi-secrets',
    ]);
    assertAbsentLlmFiles(f);
    assertUnpublished(f);

    const plan = await runDeployment(f.adapter, { ...APPLY, apply: false });
    assert.equal(plan.ok, true, detail(f, plan));
    assert.equal(plan.firstPublication, 'moduleapi-v7');
    assert.deepEqual(plan.services, TARGETS);
    assert.deepEqual(plan.interruptedServices, OLD_RUNTIME);
    assert.equal(plan.migration, false);
    assert.equal(plan.historyVersion, null);
    assert.equal(f.locked(), false);
    assert.equal(fs.existsSync(join(f.stand, 'deploy-adapter-v1')), false);
    assert.deepEqual(f.events, []);
    assertNoOldLifecycle(f, old);

    const result = await runDeployment(f.adapter, APPLY);
    assert.equal(result.ok, true, detail(f, result));
    assert.equal(result.lock, 'released');
    assert.equal(result.receipt.firstPublication, 'moduleapi-v7');
    assert.equal(result.receipt.migration, false);
    assert.equal(result.receipt.historyMigration, 'none');
    assert.deepEqual(result.receipt.services, TARGETS);
    assert.deepEqual(result.receipt.interruptedServices, OLD_RUNTIME);
    assert.ok(!f.locked());
    assertNoOldLifecycle(f, old);
    assert.deepEqual(
      f.events
        .filter((event) => event.startsWith('build:'))
        .map((event) => event.slice(6))
        .sort(),
      TARGETS,
    );
    assert.deepEqual(
      f.events
        .filter((event) => event.startsWith('network:create:'))
        .map((event) => event.slice(15))
        .sort(),
      NEW_NETWORKS,
    );
    const starts = f.events.filter((event) => event.startsWith('up:'));
    assert.deepEqual(starts.map((event) => event.slice(3)).sort(), TARGETS);
    assert.equal(starts.at(-1), 'up:web');
    const order = [
      'snapshot:fenced',
      'initialize:ready',
      'ready:worker',
      'snapshot:before-api',
      'up:api',
      'ready:api',
      'snapshot:after-api',
      'up:web',
      'http:/',
    ];
    let previous = -1;
    for (const event of order) {
      const index = f.events.indexOf(event);
      assert.ok(index > previous, `${event} must follow ${f.events[previous]}`);
      previous = index;
    }

    const backupReceipts = f.helperReceipts
      .filter((row) => row.purpose === 'backup')
      .map(({ phase, receipt }) => [phase, receipt]);
    assert.deepEqual(backupReceipts, [
      ['fenced', { ready: true, llmPresent: false }],
      ['before-api', { ready: true, llmPresent: true }],
      ['after-api', { ready: true, llmPresent: true }],
    ]);
    const init = f.helperReceipts.find((row) => row.purpose === 'initialize-b0-llm').receipt;
    assert.equal(init.historyVersion, 5);
    const audit = auditDir(f);
    const baseline = read(join(audit, 'snapshot-fenced.json'));
    const beforeApi = read(join(audit, 'snapshot-before-api.json'));
    const afterApi = read(join(audit, 'snapshot-after-api.json'));
    const preservation = read(join(audit, 'preservation.json'));
    assert.deepEqual(
      { llm: baseline.llm, historyVersion: baseline.historyVersion },
      { llm: null, historyVersion: null },
    );
    assert.deepEqual(fs.readdirSync(join(audit, 'snapshots/fenced')), ['core']);
    assert.deepEqual(beforeApi.core, baseline.core);
    assert.deepEqual(beforeApi.llm, init.llm);
    assert.equal(beforeApi.historyVersion, 5);
    assert.deepEqual(afterApi, beforeApi);
    assert.equal(preservation.allFourStores, true);
    assert.deepEqual(preservation.before, baseline);
    assert.deepEqual(preservation.initialized, beforeApi);
    assert.deepEqual(preservation.after, afterApi);

    const current = peers(f);
    for (const name of ['auth-volume-init', 'scan-volume-init']) {
      assert.deepEqual(current[name], old[name]);
    }
    for (const name of OLD_RUNTIME) {
      assert.notEqual(current[name].Id, old[name].Id);
    }
    assert.ok(current.api.Config.Env.includes('SCAN_JWT_SECRET=' + jwt.toString('utf8')));
    assert.deepEqual(
      current.api.Mounts.filter((m) => ['/auth', '/data'].includes(m.Destination)),
      old.api.Mounts.filter((m) => ['/auth', '/data'].includes(m.Destination)),
    );
    assert.deepEqual(
      current.api.Mounts.filter((m) => m.Name === 'moduleapi-secrets').map((m) => [m.Destination, m.RW]),
      [['/run/moduleapi-secrets', false]],
    );
    assert.deepEqual(current.web.HostConfig.PortBindings, {
      '8080/tcp': [{ HostIp: '127.0.0.1', HostPort: '8081' }],
    });
    assert.deepEqual(f.volumes, oldVolumes);
    for (const network of oldNetworks) {
      const actual = f.networks.find((row) => row.Name === network.Name);
      assert.deepEqual({ ...actual, Containers: {} }, network);
    }
    const gateway = current['openai-egress'];
    assert.deepEqual(gateway.Config.Cmd, ['python', '-I', 'moduleapi.py', '--serve']);
    assert.ok(
      gateway.NetworkSettings.Networks[`${PROJECT}_openai_internal`].Aliases.includes('moduleapi-egress'),
    );
    assert.ok(
      !gateway.NetworkSettings.Networks[`${PROJECT}_openai_uplink`].Aliases?.includes('moduleapi-egress'),
    );
    assert.ok(
      f
        .containers()
        .every((c) =>
          c.Config.Env.every(
            (value) => !/^(?:MODULE_API_KEY|OPENAI_API_KEY|OPENROUTER_API_KEY)=/.test(value),
          ),
        ),
    );
    assert.deepEqual(
      f.httpCalls.map(({ path, status, method }) => [path, status, method]),
      [
        ['/', 200, 'GET'],
        ['/api/v1/auth/me', 401, 'GET'],
        ['/api/v1/browser/scans/00000000-0000-0000-0000-000000000000/llm/readiness', 401, 'GET'],
        ['/api/v1/auth/report-preferences', 401, 'GET'],
        ['/api/v1/auth/chat-consent', 401, 'GET'],
      ],
    );
    const selection = readPublicLlmBinding(f.root);
    assert.deepEqual(selection, validateModuleApiDeployment(f.desired));
    assert.equal(selection.version, 7);
    assert.equal(selection.keyVolume, null);
    assert.equal(selection.openai.credentialVolume, null);
    assert.equal(selection.openai.environment.OPENAI_ENABLED, 'false');
    assert.equal(selection.credentialVolume, 'moduleapi-secrets');
    assert.equal(selection.environment.MODULEAPI_ENABLED, 'true');
    assert.equal(selection.environment.MODULEAPI_MODEL, 'gpt-6-luna');
    assert.equal(selection.environment.LLM_QUOTA_LIFETIME_USER_COST_MICROS, '5000000');
    assert.deepEqual(read(join(f.stand, 'compose.llm-env.json')), publicLlmEnvironmentOverlay(selection));
    assert.deepEqual(
      f.pins().services,
      Object.fromEntries(Object.entries(current).map(([name, c]) => [name, { image: c.Image }])),
    );
    assert.equal(fs.readFileSync(join(f.stand, 'profile.json'), 'utf8'), profile);
    assert.deepEqual(fs.readFileSync(join(f.stand, 'scan-jwt')), jwt);
    for (const [name, bytes] of Object.entries(settings)) {
      assert.deepEqual(fs.readFileSync(join(f.settings, name)), bytes);
    }
    f.verifyStores();
    assertRetainedAccountAndReport(f);

    const history = captureBuildHistory(f.root);
    history.verify();
    const [completion] = history.completions;
    assert.equal(history.completions.length, 1);
    assert.equal(completion.nonce, f.operationNonces[0]);
    assert.equal(completion.record.version, BOOTSTRAP_COMPLETION_VERSION);
    assert.equal(completion.record.outcome, 'published');
    assert.equal(completion.record.references.length, OLD_RUNTIME.length + TARGETS.length);
    assert.deepEqual(completion.record.referenceCustody.old.map((row) => row.name).sort(), OLD_RUNTIME);
    for (const { name, image, tag } of completion.record.referenceCustody.old) {
      assert.equal(image, old[name].Image);
      assert.ok(f.images.get(image).RepoTags.includes(tag));
    }
    assert.deepEqual(completion.record.referenceCustody.candidates.map((row) => row.name).sort(), TARGETS);
    const built = read(join(audit, 'built.json'));
    for (const name of ['llm-egress', 'openai-egress']) {
      assert.equal(built.candidates[name].oldTag, null);
      assert.equal(built.candidates[name].oldImage, null);
    }
    assert.equal(read(join(audit, 'published.json')).firstPublication, 'moduleapi-v7');
    assert.ok(readEngineJournal(join(audit, 'engine.jsonl')).count > 0);
    const runtime = await loadCveRuntime(f.root);
    const inventory = await runtime.inspect(f.publicRun, { root: f.root, env: {} }, null);
    runtime.counts(inventory);
    runtime.membership(inventory);
  },
);

for (const name of ['llm.env', 'openai-deployment.json', 'moduleapi-deployment.json']) {
  test(
    `first publication with missing ${name} refuses before taking the shared lease`,
    { timeout: TIMEOUT },
    async (t) => {
      const f = await adapterFixture(t, { bootstrap: true });
      const old = peers(f);
      fs.unlinkSync(join(f.settings, name));
      const result = await runDeployment(f.adapter, APPLY);
      assert.equal(result.ok, false, detail(f, result));
      assert.equal(result.code, 'DEPLOY_BOOTSTRAP_CONFIGURATION');
      assert.equal(result.lock, 'not-acquired');
      assert.ok(!f.locked());
      assert.deepEqual(f.calls, []);
      assert.deepEqual(peers(f), old);
      f.verifyStores();
      assertAbsentLlmFiles(f);
      assertUnpublished(f);
    },
  );
}

for (const { pendingWork, phase, code, counts } of [
  {
    pendingWork: 'queued',
    phase: 'snapshot',
    code: 'DEPLOY_SNAPSHOT',
    counts: { jobs: 1, outbox: 1, leases: 0 },
  },
  {
    pendingWork: 'outbox',
    phase: 'snapshot',
    code: 'DEPLOY_SNAPSHOT',
    counts: { jobs: 0, outbox: 1, leases: 0 },
  },
  {
    pendingWork: 'lease',
    phase: 'qualifyState',
    code: 'DEPLOY_QUALIFY',
    counts: { jobs: 0, outbox: 0, leases: 1 },
  },
]) {
  test(`fenced B0 with ${pendingWork} work holds before initialization`, { timeout: TIMEOUT }, async (t) => {
    const f = await adapterFixture(t, { bootstrap: true, pendingWork });
    const old = peers(f);
    const result = await runDeployment(f.adapter, APPLY);
    const audit = assertHold(f, result, phase);
    assert.equal(result.code, code);
    const snapshot = join(audit, 'snapshot-fenced.json');
    let ledgerPath = f.paths.ledger;

    if (phase === 'snapshot') {
      assert.ok(f.events.includes('helper:failed:fenced'));
      assert.ok(!fs.existsSync(snapshot));
    } else {
      assert.equal(read(snapshot).llm, null);
      ledgerPath = join(audit, 'snapshots/fenced/core/ledger.sqlite');
    }

    assert.ok(!fs.existsSync(join(audit, 'qualification.json')));
    const ledger = new DB(ledgerPath, { readonly: true, fileMustExist: true });
    try {
      assert.deepEqual(ledger.prepare(PUBLIC_DRAIN_COUNTS_SQL).get(), counts);
    } finally {
      ledger.close();
    }
    assert.deepEqual(peers(f), old);
    assertNoOldLifecycle(f, old);
    assert.ok(!f.calls.some((args) => args.includes('org.diplom.recovery-purpose=initialize-b0-llm')));
    assertAbsentLlmFiles(f);
    f.verifyStores();
  });
}

test(
  'native initializer refuses a newly colliding sidecar, retaining HOLD and the original stores',
  { timeout: TIMEOUT },
  async (t) => {
    let sidecar;
    const f = await adapterFixture(t, {
      bootstrap: true,
      engineHook({ args, containers, paths }) {
        if (args[0] !== 'container' || args[1] !== 'start') {
          return;
        }

        const helper = containers.find((c) => c.Id === args[2]);

        if (helper?.Config.Labels['org.diplom.recovery-purpose'] !== 'initialize-b0-llm') {
          return;
        }

        assert.equal(sidecar, undefined, 'initializer must not start a second time');
        sidecar = paths.quota + '-journal';
        fs.symlinkSync('inert-missing-fixture', sidecar);
      },
    });
    const result = await runDeployment(f.adapter, APPLY);
    const audit = assertHold(f, result, 'switchServices');
    assert.ok(f.events.includes('helper:failed:initialize-b0-llm'));
    assert.ok(!f.events.includes('initialize:ready'));
    assert.ok(fs.existsSync(join(audit, 'bootstrap-initialization-intent.json')));
    assert.ok(!fs.existsSync(join(audit, 'bootstrap-initialization-complete.json')));
    assert.equal(fs.readlinkSync(sidecar), 'inert-missing-fixture');
    assert.ok(!fs.existsSync(f.paths.history) && !fs.existsSync(f.paths.quota));
    assert.ok(!f.events.some((event) => /^(?:up:|network:create:)/.test(event)));
    f.verifyStores();
  },
);

test(
  'a restarted original API seen by the initializer namespace check holds before writable start',
  { timeout: TIMEOUT },
  async (t) => {
    let helperId;
    const f = await adapterFixture(t, {
      bootstrap: true,
      engineHook({ args, containers, refreshAttachments }) {
        if (helperId || !inspectsApiByName(args)) {
          return;
        }

        const helper = containers.find(
          (c) => c.Config.Labels['org.diplom.recovery-purpose'] === 'initialize-b0-llm',
        );

        if (!helper) {
          return;
        }

        assert.equal(helper.State.Status, 'created');
        helperId = helper.Id;
        const api = containers.find((c) => c.Name === `/${PROJECT}-api-1`);
        assert.equal(api.State.Status, 'exited');
        Object.assign(api.State, {
          Running: true,
          Status: 'running',
          Pid: 4242,
          Health: { Status: 'healthy' },
          StartedAt: new Date(Date.parse(api.State.StartedAt) + 60_000).toISOString(),
          FinishedAt: '0001-01-01T00:00:00Z',
        });
        refreshAttachments();
      },
    });
    const old = peers(f);
    const result = await runDeployment(f.adapter, APPLY);
    const audit = assertHold(f, result, 'switchServices');
    assert.ok(helperId, 'the fault must run after helper creation');
    assert.equal(read(join(audit, 'helper-initialize-b0-llm-created.json')).id, helperId);
    assert.equal(read(join(audit, 'failure-switchservices.json')).code, 'PEER_CHANGED');
    assert.ok(
      !f.calls.some((args) => args[0] === 'container' && args[1] === 'start' && args[2] === helperId),
    );
    assert.ok(!f.events.includes('initialize:ready'));
    const current = peers(f);
    assert.equal(current.api.Id, old.api.Id);
    assert.equal(current.api.State.Running, true);
    assertNoOldLifecycle(f, old);
    assertAbsentLlmFiles(f);
    f.verifyStores();
  },
);

test(
  'auth volume identity drift after initialization holds before candidate API or web',
  { timeout: TIMEOUT },
  async (t) => {
    let changed = false;
    const f = await adapterFixture(t, {
      bootstrap: true,
      engineHook({ args, events, volumes }) {
        if (
          changed ||
          !events.includes('initialize:ready') ||
          args[0] !== 'volume' ||
          args[1] !== 'inspect'
        ) {
          return;
        }

        changed = true;
        volumes.find((volume) => volume.Name === `${PROJECT}_auth_accounts`).CreatedAt =
          '2026-10-12T00:00:00Z';
      },
    });
    const result = await runDeployment(f.adapter, APPLY);
    const audit = assertHold(f, result, 'switchServices');
    assert.ok(changed && f.events.includes('initialize:ready'));
    assert.equal(read(join(audit, 'failure-switchservices.json')).code, 'VOLUME_REPLACED');
    assert.ok(!f.events.includes('up:api'));
    f.verifyStores();
  },
);

test(
  'quota drift after candidate API starts holds at the fresh comparison, before web',
  { timeout: TIMEOUT },
  async (t) => {
    let changed = false;
    const f = await adapterFixture(t, {
      bootstrap: true,
      tamper({ phase, paths, DB }) {
        if (phase !== 'after-api') {
          return;
        }

        changed = true;
        const db = new DB(paths.quota, { fileMustExist: true });
        try {
          assert.equal(db.prepare('UPDATE quota_meta SET clock=1 WHERE id=1').run().changes, 1);
        } finally {
          db.close();
        }
      },
    });
    const result = await runDeployment(f.adapter, APPLY);
    const audit = assertHold(f, result, 'switchServices');
    assert.ok(changed && f.events.includes('ready:api') && f.events.includes('snapshot:after-api'));
    assert.notEqual(
      read(join(audit, 'snapshot-before-api.json')).llm.quota,
      read(join(audit, 'snapshot-after-api.json')).llm.quota,
    );
    assert.equal(read(join(audit, 'failure-switchservices.json')).code, 'STORE_MISMATCH');
    assert.ok(!fs.existsSync(join(audit, 'preservation.json')));
    f.verifyStores();
  },
);

test(
  'a settled candidate API dispatch that exits before readiness retains HOLD without opening web',
  { timeout: TIMEOUT },
  async (t) => {
    const f = await adapterFixture(t, { bootstrap: true, failedStart: 'api' });
    const old = peers(f);
    const result = await runDeployment(f.adapter, APPLY);
    const audit = assertHold(f, result, 'switchServices');
    const current = peers(f);
    assert.ok(f.events.includes('failed-start:api'));
    assert.ok(!f.events.includes('ready:api') && !f.events.includes('snapshot:after-api'));
    assert.equal(read(join(audit, 'failure-switchservices.json')).code, 'START_NOT_PROVEN');
    assert.ok(fs.existsSync(join(audit, 'start-api-submission.json')));
    assert.ok(!fs.existsSync(join(audit, 'start-api-complete.json')));
    assert.notEqual(current.api.Id, old.api.Id);
    assert.equal(current.api.State.Status, 'exited');
    assert.deepEqual(current.web, old.web);
    assertNoOldLifecycle(f, old);
    f.verifyStores();
  },
);

test(
  'an inode change to a sealed snapshot during the release boundary keeps the published operation locked',
  { timeout: TIMEOUT },
  async (t) => {
    let replaced = false;
    const f = await adapterFixture(t, {
      bootstrap: true,
      engineHook({ args }) {
        if (replaced || !inspectsApiByName(args) || f.operationNonces.length === 0) {
          return;
        }

        const audit = auditDir(f);

        if (!fs.existsSync(join(audit, 'published.json'))) {
          return;
        }

        replaceWithIdenticalFile(join(audit, 'snapshots/after-api/llm/ledger.sqlite'));
        replaced = true;
      },
    });
    const result = await runDeployment(f.adapter, APPLY);
    const audit = assertRetainedLease(f, result, 'releaseLock');
    assert.ok(replaced, 'replace evidence during the namespace read for release');
    assert.equal(result.code, 'DEPLOY_UNLOCK');
    assert.equal(read(join(audit, 'failure-releaselock.json')).code, 'ADAPTER_RELEASELOCK_FAILED');
    assert.equal(read(join(audit, 'published.json')).firstPublication, 'moduleapi-v7');
    assert.equal(readPublicLlmBinding(f.root).version, 7);
    f.verifyStores();
  },
);

test(
  'a substituted staged pin inode at publication prevents receipt and unlock',
  { timeout: TIMEOUT },
  async (t) => {
    const f = await adapterFixture(t, { bootstrap: true });
    const staged = join(f.stand, '.adapter-pending-compose.images.json');
    const pins = join(f.stand, 'compose.images.json');
    const rename = fsDefault.renameSync;
    let replaced = false;
    const mock = t.mock.method(fsDefault, 'renameSync', (from, to) => {
      rename(from, to);

      if (from === staged && to === pins) {
        replaceWithIdenticalFile(pins);
        replaced = true;
      }
    });
    syncBuiltinESMExports();
    t.after(() => {
      mock.mock.restore();
      syncBuiltinESMExports();
    });

    const result = await runDeployment(f.adapter, APPLY);
    const audit = assertRetainedLease(f, result, 'publishReceipt');
    assert.ok(replaced, 'substitute the pin file after its staged rename');
    assert.equal(result.code, 'DEPLOY_RECEIPT');
    assert.equal(read(join(audit, 'failure-publishreceipt.json')).code, 'BOOTSTRAP_PUBLICATION_FILE_CHANGED');
    assert.equal(result.state, 'publication-uncertain');
    assert.ok(fs.existsSync(join(audit, 'publication-submission.json')));
    assert.ok(!fs.existsSync(join(audit, 'published.json')));
    f.verifyStores();
  },
);
