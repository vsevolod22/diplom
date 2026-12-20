// Synthetic-only successful recovery, produced by the REAL recovery coordinator.
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { ATTEMPT } from './deploy-exact-restore-b97d0c7.mjs';
import {
  OLD,
  DAEMON,
  prepareExactRestore,
  oldWorkerReadinessProgram,
} from './deploy-exact-restore-b97d0c7-cli.mjs';
import { PROJECT, STATE } from './public-image-stand.mjs';

const TARGETS = ['api', 'egress', 'llm-egress', 'openai-egress', 'web', 'worker'];
const WRITERS = ['api', 'worker', 'web'];
export const SYNTHETIC_JWT = '123abc'.repeat(16);
export async function restoredFixture(t, { borrowFromAdapter = false } = {}) {
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'exact-terminal-test-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const state = join(root, STATE),
    audit = join(state, 'deploy-adapter-v1', ATTEMPT),
    lock = join(state, '.operation.lock');
  const home = join(root, 'home'),
    settings = join(home, '.local/state/diplom-public-images/llm');
  for (const p of [audit, lock, settings, join(root, 'scripts')]) {
    fs.mkdirSync(p, { recursive: true, mode: 0o700 });
  }
  const put = (path, v) =>
    fs.writeFileSync(path, typeof v === 'string' ? v : JSON.stringify(v), { mode: 0o600 });
  const save = (name, v) => put(join(audit, name), v);
  put(join(root, 'scripts/synthetic.mjs'), '// synthetic source');
  const profile = { version: 1, project: PROJECT, cve: null },
    selection = { version: 6 };
  put(join(state, 'profile.json'), profile);
  put(join(state, 'llm-profile.json'), selection);
  put(join(state, 'compose.images.json'), {});
  put(join(state, 'compose.llm-env.json'), {});
  put(join(state, 'scan-jwt'), SYNTHETIC_JWT);
  put(join(settings, 'llm.env'), 'NEW-UNPUBLISHED-CONFIG');
  put(join(settings, 'openrouter.key'), 'NEVER-READ-KEY');
  fs.chmodSync(join(settings, 'openrouter.key'), 0o400);
  const identity = { dev: 7, ino: 11 };
  put(join(lock, 'deploy-adapter-owner.json'), { version: 2, nonce: ATTEMPT, kind: 'preserving-deployment' });
  save('lease.json', { version: 2, project: PROJECT, nonce: ATTEMPT });
  save('supervisor.json', { version: 1, session: 'a'.repeat(64), identity });
  const roles = [...TARGETS, 'auth-volume-init', 'scan-volume-init'];
  const old = roles.map((role, i) => ({
    role,
    id: OLD[role]?.[0] ?? String(i + 1).repeat(64),
    image: OLD[role]?.[1] ?? 'sha256:' + 'e'.repeat(64),
    startedAt: '2026-11-07T10:00:00.000Z',
  }));
  const previousNonce = '8'.repeat(32);
  const oldTag = (name) =>
    borrowFromAdapter ? `dip-deploy-${name}:candidate-${previousNonce}` : `synthetic-${name}:old-v6`;
  let origin = { kind: 'llm-retention', audit: 'deploy-' + '9'.repeat(32), sha256: 'd'.repeat(64) };

  if (borrowFromAdapter) {
    const previous = join(state, 'deploy-adapter-v1', previousNonce);
    fs.mkdirSync(join(previous, 'operation.lock'), { recursive: true, mode: 0o700 });
    const complete = {
      version: 2,
      project: PROJECT,
      nonce: previousNonce,
      outcome: 'published',
      references: TARGETS.map((name) => ({
        name,
        tag: oldTag(name),
        image: old.find((c) => c.role === name).image,
      })),
      evidence: [],
    };
    put(join(previous, 'complete.json'), complete);
    put(join(previous, 'operation.lock/deploy-adapter-owner.json'), {
      version: 2,
      nonce: previousNonce,
      kind: 'preserving-deployment',
    });
    origin = {
      kind: 'adapter-completion',
      nonce: previousNonce,
      sha256: createHash('sha256').update(JSON.stringify(complete)).digest('hex'),
    };
  }

  const oldReferences = TARGETS.map((name) => ({
    name,
    tag: oldTag(name),
    image: old.find((c) => c.role === name).image,
    origin,
  }));
  const legacy = borrowFromAdapter ? [] : oldReferences;
  const custody = {
    version: 1,
    old: oldReferences.map((r) => ({
      name: r.name,
      tag: r.tag,
      image: r.image,
      ownership: 'borrowed',
      origin,
    })),
    candidates: TARGETS.map((name) => ({ name, tag: `dip-deploy-${name}:candidate-${ATTEMPT}` })),
  };
  const candidates = Object.fromEntries(
    TARGETS.map((name) => [
      name,
      {
        image: 'sha256:' + 'c'.repeat(64),
        tag: `dip-deploy-${name}:candidate-${ATTEMPT}`,
        oldImage: old.find((c) => c.role === name).image,
        oldTag: oldReferences.find((r) => r.name === name).tag,
      },
    ]),
  );
  save('recovery.json', {
    version: 2,
    nonce: ATTEMPT,
    project: PROJECT,
    daemon: DAEMON,
    services: TARGETS,
    interruptedServices: TARGETS,
    oldRecipe: 'recipe-old.json',
    candidateRecipe: 'recipe-candidate.json',
    old,
    migration: false,
    historyMigration: 'none',
    historyVersion: 5,
    referenceCustody: custody,
  });
  save('intent.json', {
    version: 2,
    nonce: ATTEMPT,
    project: PROJECT,
    daemon: DAEMON,
    kind: 'preserving-deployment',
    mode: 'app',
    services: TARGETS,
    old: old.filter((c) => TARGETS.includes(c.role)).map(({ role, id, image }) => ({ role, id, image })),
    lifecycle: false,
    referenceCustody: custody,
  });
  save('built.json', {
    version: 1,
    nonce: ATTEMPT,
    lifecycle: false,
    outcome: 'candidate-built-old-site-unchanged',
    candidates,
    referenceCustody: custody,
  });
  save('reference-custody.json', custody);
  save('recipe-old.json', {});
  save('recipe-candidate.json', {});
  for (const role of TARGETS) {
    save(`built-${role}.json`, { role, ...candidates[role] });
    save(`borrow-${role}.json`, {});
    save(`build-${role}-submission.json`, {});
  }
  for (const role of WRITERS) {
    const c = old.find((c) => c.role === role);
    save(`stop-${role}-submission.json`, { role, id: c.id, image: c.image });
    save(`stop-${role}-complete.json`, {
      id: c.id,
      exit: 0,
      startedAt: c.startedAt,
      finishedAt: '2026-11-07T11:00:00.000Z',
    });
    save(`stop-${role}-observation.json`, {
      role,
      dispatch: 'exit-zero',
      acknowledgement: 'id',
      sameControl: true,
      sameStart: true,
      exited: true,
      running: false,
      zeroPid: true,
      cleanWriterStop: true,
      exitCode: 0,
    });
  }
  const codes = [
    ...Array(6).fill('CANDIDATE_BUILD_FAILED'),
    ...Array(3).fill(['STOP_DISPATCH_FAILED', 'STOP_INSPECT_FAILED']).flat(),
    'RETAINED_IMAGE_INSPECT_FAILED',
  ];
  const journal = codes.flatMap((code, i) => [
    { seq: i + 1, state: 'submitted', code },
    ...(i === codes.length - 1 ? [] : [{ seq: i + 1, state: 'settled', exit: 0 }]),
  ]);
  save('engine.jsonl', journal.map((r) => JSON.stringify(r)).join('\n') + '\n');
  const calls = [],
    starts = new Set(),
    topology = {
      network: [{ Name: 'synthetic-net', Id: 'd'.repeat(64), Containers: {} }],
      volume: [{ Name: 'synthetic-store', CreatedAt: '2026-11-07T09:00:00Z' }],
    };
  const containers = old.map((c) => {
    const running = !WRITERS.includes(c.role) && !c.role.endsWith('volume-init');

    return {
      Id: c.id,
      Image: c.image,
      Name: '/' + PROJECT + '-' + c.role + '-1',
      Path: 'node',
      Args: ['app'],
      Config: {
        Labels: { 'com.docker.compose.service': c.role },
        Entrypoint: ['node'],
        Cmd: ['app'],
        Env: c.role === 'api' ? ['SCAN_JWT_SECRET=' + SYNTHETIC_JWT] : [],
      },
      HostConfig: {},
      NetworkSettings: { Networks: { 'synthetic-net': { NetworkID: 'd'.repeat(64) } } },
      Mounts: [{ Type: 'volume', Name: 'synthetic-store', Destination: '/data', Source: '/synthetic-store' }],
      RestartCount: 0,
      State: {
        StartedAt: c.startedAt,
        FinishedAt: '2026-11-07T11:00:00.000Z',
        Running: running,
        Status: running ? 'running' : 'exited',
        Pid: running ? 10 : 0,
        ExitCode: 0,
        Error: '',
        OOMKilled: false,
        Paused: false,
        Restarting: false,
        Dead: false,
      },
    };
  });
  const tags = new Map([
    ...oldReferences.map((r) => [r.tag, r.image]),
    ...Object.values(candidates).map((r) => [r.tag, r.image]),
  ]);
  const run = async (args, options) => {
    calls.push(args);
    assert.ok(options.timeout > 0 && options.timeout <= 30000);

    if (args[0] === 'context') {
      return JSON.stringify('unix:///synthetic/docker.sock');
    }

    assert.equal(options.env.DOCKER_HOST, 'unix:///synthetic/docker.sock');

    if (['network', 'volume'].includes(args[0])) {
      return JSON.stringify(topology[args[0]]);
    }

    if (args[0] === 'image') {
      assert.equal(args[2], '--format');

      return args
        .slice(4)
        .map((tag) => JSON.stringify(tags.get(tag)))
        .join('\n');
    }

    if (args[1] === 'exec') {
      assert.equal(args[2], OLD.worker[0]);
      assert.equal(args[8], oldWorkerReadinessProgram(profile, selection));

      return '{"ready":true}';
    }

    if (args[1] === 'inspect') {
      if (!args.includes('--format')) {
        return JSON.stringify(containers);
      }

      return containers
        .map((c) =>
          JSON.stringify({
            ...c,
            Config: { ...c.Config, Env: [null], __keyPresent: false, __end: null },
            __end: null,
          }),
        )
        .join('\n');
    }

    assert.deepEqual(args.slice(0, 2), ['container', 'start']);
    assert.ok(!starts.has(args[2]));
    starts.add(args[2]);
    const c = containers.find((c) => c.Id === args[2]);
    Object.assign(c.State, {
      Running: true,
      Status: 'running',
      Pid: 42,
      StartedAt: '2026-11-07T12:00:00.000Z',
      FinishedAt: '0001-01-01T00:00:00Z',
    });

    return c.Id + '\n';
  };
  const adapterFactory = (options) => ({
    async status() {
      await options.run(['container', 'inspect', ...containers.map((c) => c.Id)], {
        root,
        env: { DOCKER_HOST: 'unix:///synthetic/docker.sock' },
        timeout: 30000,
      });

      return {
        project: PROJECT,
        daemon: DAEMON,
        hold: fs.existsSync(lock),
        services: containers.map((c) => ({
          name: c.Config.Labels['com.docker.compose.service'],
          id: c.Id,
          image: c.Image,
          running: c.State.Running,
          healthy: c.State.Running,
          restartCount: c.RestartCount,
        })),
      };
    },
  });
  const options = {
    root,
    home,
    run,
    adapterFactory,
    inspectSupervisor: () => identity,
    requireSupervisor: () => ({ identity, session: 'b'.repeat(64), verify() {} }),
    requestStatus: async (p) => (p === '/' ? 200 : 401),
  };
  const plan = await prepareExactRestore(options);
  const restore = await prepareExactRestore({ ...options, apply: true, review: plan.summary.review });
  assert.equal((await restore.execute()).outcome, 'restored-held');
  calls.length = 0;
  const terminalOptions = {
    ...options,
    expectedRecoveryReview: plan.summary.review,
    catalogReader: () => ({ verify() {} }),
    retentionsReader: () => ({ verify() {} }),
    legacyReader: () => legacy,
    otherHistoryCheck() {},
  };

  return {
    root,
    home,
    state,
    audit,
    lock,
    settings,
    options: terminalOptions,
    legacy,
    old,
    containers,
    topology,
    tags,
    calls,
    put,
    save,
    recoveryReview: plan.summary.review,
  };
}
