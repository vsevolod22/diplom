#!/usr/bin/env node
// Exact second phase: qualify serving OLD, complete custody, archive locks. No engine mutations.
import * as fs from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { isDeepStrictEqual as equal } from 'node:util';
import {
  createDeployAdapter,
  evidenceIndex,
  captureBuildHistory,
  legacyReferenceOrigins,
} from './deploy-adapter.mjs';
import {
  completionReferences,
  custodyCompletionReferences,
  retainedReferenceHistory,
  boundedDeploymentRecord,
} from './deploy-reference-custody.mjs';
import {
  captureDeploymentCatalog,
  DEPLOYMENT_RETAINED_REFERENCE_LIMIT,
} from './public-llm-deployment-catalog.mjs';
import { capturePublicLlmRetentions } from './public-llm-stand.mjs';
import { PROJECT, STATE, runIsolatedDocker, assertReconciliationHistory } from './public-image-stand.mjs';
import { validateCurrentAuditHistory } from './public-llm-stand.mjs';
import { writeExclusive, syncDirectory } from './setup-local-cve.mjs';
import {
  DEPLOY_SUPERVISOR_PROGRAM,
  hasDeploySupervisor,
  requireDeploySupervisor,
  inspectDeploySupervisor,
} from './deploy-supervisor.mjs';
import { SAFE_INSPECT, decodeInspect, restoredControl } from './deploy-reconcile-restored.mjs';
import { ATTEMPT, qualifyRestoreJournal } from './deploy-exact-restore-b97d0c7.mjs';
import {
  OLD,
  DAEMON,
  exactRestoreFile as file,
  exactRestoreDirectory as directory,
  bindApiJwt,
  oldWorkerReadinessProgram,
  httpStatus,
} from './deploy-exact-restore-b97d0c7-cli.mjs';

const ENTRY = fileURLToPath(import.meta.url),
  ROOT = dirname(dirname(ENTRY));
export const RECOVERY_REVIEW = '6b60eacd535791707276c5b0d73852ac0e0d9758d1d21cc1429fc3d96aab83c5';
export const RECOVERY_DIR = 'exact-old-restore-b97d0c7-v1';
export const GUARD = '.recover-build-and-redeploy.lock'; // Existing acquireLock recognizes this guard.
const ARCHIVE = 'adapter-exact-old-' + ATTEMPT;
const WRITERS = ['api', 'worker', 'web'];
const TARGETS = ['api', 'egress', 'llm-egress', 'openai-egress', 'web', 'worker'];
const HEX = /^[a-f0-9]{64}$/;
const need = (ok, code) => {
  if (!ok) {
    throw Error('TERMINAL_' + code);
  }
};
const canonical = (v) =>
  Array.isArray(v)
    ? v.map(canonical)
    : v && typeof v === 'object'
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, canonical(v[k])]),
        )
      : v;
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const digest = (v) => hash(JSON.stringify(canonical(v)));
const names = (path) => fs.readdirSync(path).sort();
const exists = (path) => fs.lstatSync(path, { throwIfNoEntry: false }) !== undefined;
const safeCode = (e) =>
  /^(TERMINAL|EXACT)_[A-Z0-9_]+$/.test(e?.message ?? '') ? e.message : 'TERMINAL_VALIDATION_REFUSED';
const epoch = (c) => [
  c.State.StartedAt,
  c.State.FinishedAt,
  c.State.Running,
  c.State.Status,
  c.State.Pid,
  c.RestartCount,
  c.State.ExitCode,
];
const originalFiles = () =>
  [
    'intent.json',
    'lease.json',
    'supervisor.json',
    'recipe-old.json',
    'recipe-candidate.json',
    'recovery.json',
    'reference-custody.json',
    'built.json',
    'engine.jsonl',
    ...TARGETS.flatMap((r) => [`borrow-${r}.json`, `build-${r}-submission.json`, `built-${r}.json`]),
    ...WRITERS.flatMap((r) => [
      `stop-${r}-submission.json`,
      `stop-${r}-observation.json`,
      `stop-${r}-complete.json`,
    ]),
  ].sort();
const recoveryFiles = () =>
  [
    'adoption.json',
    'reviewed-plan.json',
    'restored.json',
    'restored-held.json',
    'worker-readiness.json',
    ...WRITERS.flatMap((r) => [`start-${r}-intent.json`, `start-${r}-ack.json`, `start-${r}-ready.json`]),
  ].sort();

export function parseTerminalArgs(argv) {
  if (equal(argv, ['--plan'])) {
    return { apply: false };
  }

  need(
    argv.length === 6 &&
      argv[0] === '--apply' &&
      argv[1] === '--nonce' &&
      argv[2] === ATTEMPT &&
      argv[3] === '--review' &&
      HEX.test(argv[4]) &&
      argv[5] === '--ack-archive-exact-old-restored',
    'USAGE',
  );

  return { apply: true, review: argv[4] };
}

// All injectable capabilities below are library-only test seams; CLI flags cannot replace them.
export async function prepareExactTerminalization({
  root = ROOT,
  home = homedir(),
  apply = false,
  review,
  expectedRecoveryReview = RECOVERY_REVIEW,
  run = runIsolatedDocker,
  adapterFactory = createDeployAdapter,
  requireSupervisor = requireDeploySupervisor,
  inspectSupervisor = inspectDeploySupervisor,
  requestStatus = httpStatus,
  now = () => performance.now(),
  checkpoint = () => {},
  catalogReader = captureDeploymentCatalog,
  retentionsReader = capturePublicLlmRetentions,
  legacyReader = legacyReferenceOrigins,
  otherHistoryCheck = (root) => {
    validateCurrentAuditHistory(root);
    assertReconciliationHistory(root);
  },
} = {}) {
  need(resolve(root) === root && fs.realpathSync(root) === root, 'ROOT');
  const lease = apply ? requireSupervisor(root) : null;
  lease?.verify();
  const supervisorIdentity = lease ? lease.identity : inspectSupervisor(root);
  const end = now() + 10 * 60 * 1000;
  const time = (cap) => {
    const ms = Math.floor(Math.min(cap, end - now()));
    need(ms > 0, 'DEADLINE');

    return ms;
  };
  const state = join(root, STATE),
    parent = join(state, 'deploy-adapter-v1'),
    audit = join(parent, ATTEMPT);
  const recoveryPath = join(audit, RECOVERY_DIR),
    lock = join(state, '.operation.lock'),
    guardPath = join(state, GUARD);
  const archiveParent = join(state, 'exact-recovery-compensations'),
    archive = join(archiveParent, ARCHIVE);
  const archivedLock = join(audit, 'operation.lock');
  const otherGuards = [
    '.reconcile-build-only.lock',
    '.reconcile-network-only.lock',
    '.reconcile-running-build-only.lock',
  ].map((n) => join(state, n));
  need(
    otherGuards.every((path) => !exists(path)),
    'OTHER_RECOVERY_GUARD',
  );
  const guards = [state, parent, audit, recoveryPath].map(directory);
  let lockGuard = directory(lock),
    moved = false,
    claimed = false,
    guardArchived = false;
  const initialLock = fs.lstatSync(lock);
  const operationLock = {
    dev: initialLock.dev,
    ino: initialLock.ino,
    uid: initialLock.uid,
    mode: initialLock.mode,
  };
  need(
    !exists(guardPath) && !exists(archivedLock) && !exists(join(audit, 'complete.json')) && !exists(archive),
    'ALREADY_ATTEMPTED',
  );
  need(equal(names(lock), ['deploy-adapter-owner.json']), 'OWNER_FILESET');
  need(
    equal(names(audit), [...originalFiles(), RECOVERY_DIR].sort()) &&
      equal(names(recoveryPath), recoveryFiles()),
    'AUDIT_FILESET',
  );
  const proofs = new Map(),
    seals = {},
    added = new Set();
  const capture = (key, path, options) => {
    const f = file(path, options);
    proofs.set(key, f);
    seals[key] = f.seal;

    return f;
  };
  const json = (key) => JSON.parse(proofs.get(key).bytes);
  for (const name of originalFiles()) {
    capture('audit/' + name, join(audit, name));
  }
  for (const name of recoveryFiles()) {
    capture('restore/' + name, join(recoveryPath, name));
  }
  const ownerPath = () => join(moved ? archivedLock : lock, 'deploy-adapter-owner.json');
  capture('owner', ownerPath());
  need(equal(json('owner'), { version: 2, nonce: ATTEMPT, kind: 'preserving-deployment' }), 'OWNER');
  const reviewed = json('restore/reviewed-plan.json'),
    historical = reviewed.plan;
  need(
    HEX.test(expectedRecoveryReview) &&
      reviewed.review === expectedRecoveryReview &&
      digest(historical) === expectedRecoveryReview,
    'RECOVERY_REVIEW',
  );
  need(
    historical.version === 1 &&
      historical.attempt === ATTEMPT &&
      historical.root === root &&
      historical.home === home &&
      historical.operation === 'restore-exact-old-only' &&
      historical.daemon === DAEMON &&
      equal(historical.order, WRITERS) &&
      historical.lockRetained === true &&
      historical.snapshots === false &&
      historical.databaseRollback === false &&
      historical.publication === false &&
      historical.terminalization === false &&
      equal(historical.supervisorIdentity, supervisorIdentity),
    'RECOVERY_PLAN_SCOPE',
  );
  need(
    equal(json('restore/restored-held.json'), {
      outcome: 'restored-held',
      attempt: ATTEMPT,
      review: expectedRecoveryReview,
      siteServing: true,
      lockRetained: true,
      terminalized: false,
      publishedProfileUnchanged: true,
      databaseRollback: false,
      snapshots: false,
    }),
    'RESTORED_HELD',
  );
  need(
    equal(json('restore/adoption.json'), {
      version: 1,
      attempt: ATTEMPT,
      kind: 'exact-old-restore',
      lockRetained: true,
    }),
    'ADOPTION',
  );
  need(
    equal(json('restore/restored.json'), {
      version: 1,
      attempt: ATTEMPT,
      outcome: 'old-restored-maintenance-hold',
      lockRetained: true,
      publishedProfileUnchanged: true,
      migration: false,
      databaseRollback: false,
    }),
    'RESTORED_RECEIPT',
  );
  const recovery = json('audit/recovery.json'),
    intent = json('audit/intent.json'),
    built = json('audit/built.json');
  need(
    recovery.nonce === ATTEMPT &&
      recovery.project === PROJECT &&
      recovery.daemon === DAEMON &&
      recovery.migration === false &&
      recovery.historyMigration === 'none' &&
      recovery.historyVersion === 5 &&
      equal(recovery.services, TARGETS) &&
      equal(intent.services, TARGETS) &&
      intent.nonce === ATTEMPT &&
      intent.daemon === DAEMON &&
      intent.mode === 'app' &&
      intent.kind === 'preserving-deployment' &&
      built.nonce === ATTEMPT &&
      built.lifecycle === false &&
      built.outcome === 'candidate-built-old-site-unchanged' &&
      equal(Object.keys(built.candidates).sort(), TARGETS),
    'ORIGINAL_SCOPE',
  );
  need(
    equal(json('audit/reference-custody.json'), recovery.referenceCustody) &&
      equal(intent.referenceCustody, recovery.referenceCustody) &&
      equal(built.referenceCustody, recovery.referenceCustody),
    'CUSTODY',
  );
  need(
    recovery.old.length === 8 &&
      new Set(recovery.old.map((c) => c.id)).size === 8 &&
      new Set(recovery.old.map((c) => c.role)).size === 8 &&
      equal(Object.keys(historical.runtime).sort(), recovery.old.map((c) => c.role).sort()),
    'OLD_NAMESPACE',
  );
  for (const role of WRITERS) {
    const old = recovery.old.find((c) => c.role === role),
      stopped = json(`audit/stop-${role}-complete.json`),
      obs = json(`audit/stop-${role}-observation.json`);
    need(
      old.id === OLD[role][0] &&
        old.image === OLD[role][1] &&
        stopped.id === old.id &&
        stopped.startedAt === old.startedAt &&
        obs.sameControl === true &&
        obs.sameStart === true &&
        obs.cleanWriterStop === true &&
        obs.dispatch === 'exit-zero' &&
        obs.acknowledgement === 'id' &&
        obs.exited === true &&
        obs.running === false &&
        obs.zeroPid === true &&
        obs.exitCode === stopped.exit &&
        (role === 'web' ? [0, 143] : [0]).includes(stopped.exit),
      'STOP_PROOF',
    );
    need(
      equal(json(`restore/start-${role}-intent.json`), { version: 1, role, id: old.id, image: old.image }) &&
        equal(json(`restore/start-${role}-ack.json`), { id: old.id, acknowledgement: 'id' }) &&
        equal(json(`restore/start-${role}-ready.json`), { version: 1, role, id: old.id }),
      'START_RECEIPTS',
    );
  }
  need(
    equal(json('restore/worker-readiness.json'), {
      id: OLD.worker[0],
      ready: true,
      authority: 'published-old-profile',
    }),
    'WORKER_RECEIPT',
  );
  qualifyRestoreJournal(proofs.get('audit/engine.jsonl').bytes); // Phase-specific check only; never settle/rewrite the journal.
  const absent = [];
  const jwtPath = join(state, 'scan-jwt'),
    settings = join(home, '.local/state/diplom-public-images/llm');
  guards.push(directory(settings));
  const settingsNames = names(settings);
  for (const [key, seal] of Object.entries(historical.seals)) {
    if (key.startsWith('source/')) {
      continue;
    } // Historical source is review-bound; this phase has its OWN current-source review.

    if (key.startsWith('published/')) {
      need(
        /^published\/(profile|llm-profile|compose\.images|compose\.llm-env|compose\.cve)\.json$/.test(key),
        'HISTORICAL_PATH',
      );
      const path = join(state, key.slice('published/'.length));

      if (seal === null) {
        need(!exists(path), 'PUBLICATION_DRIFT');
        seals[key] = null;
        absent.push(path);
        continue;
      }

      capture(key, path);
    } else if (key.startsWith('unpublished-identity/')) {
      need(/^unpublished-identity\/[a-zA-Z0-9_.-]{1,100}$/.test(key), 'HISTORICAL_PATH');
      capture(key, join(settings, key.slice('unpublished-identity/'.length)), { opaque: true });
    } else if (key === 'jwt-identity-only') {
      capture(key, jwtPath, { opaque: true });
    } else {
      need(key === 'owner' || originalFiles().some((n) => key === 'audit/' + n), 'HISTORICAL_PATH');
    }

    need(equal(seals[key], seal), 'HISTORICAL_FILE_CHANGED');
  }
  need(
    originalFiles().every((n) => historical.seals['audit/' + n]) &&
      historical.seals.owner &&
      historical.seals['jwt-identity-only'] &&
      ['profile.json', 'llm-profile.json', 'compose.images.json', 'compose.llm-env.json'].every(
        (n) => historical.seals['published/' + n],
      ) &&
      equal(
        settingsNames,
        Object.keys(historical.seals)
          .filter((k) => k.startsWith('unpublished-identity/'))
          .map((k) => k.slice('unpublished-identity/'.length))
          .sort(),
      ),
    'HISTORICAL_SEALS',
  );
  const profile = json('published/profile.json'),
    selection = json('published/llm-profile.json');
  const workerProgram = oldWorkerReadinessProgram(profile, selection);
  const scripts = join(root, 'scripts'),
    sourceNames = names(scripts).filter((n) => n.endsWith('.mjs'));
  for (const name of sourceNames) {
    capture('source/' + name, join(scripts, name), { source: true, limit: 2 * 1024 ** 2 });
  }
  const baselineEvidence = evidenceIndex(audit, () => time(1));
  const catalog = catalogReader(root),
    retentions = retentionsReader(root),
    legacy = legacyReader(catalog, retentions);
  const history = captureBuildHistory(root, ATTEMPT, legacy, () => time(1));
  otherHistoryCheck(root);
  const references = custodyCompletionReferences(recovery.referenceCustody, ATTEMPT, built.candidates);
  const completionBase = {
    version: recovery.referenceCustody.version === 2 ? 4 : 3,
    project: PROJECT,
    nonce: ATTEMPT,
    outcome: 'old-restored',
    ...references,
    referenceCustody: recovery.referenceCustody,
  };
  completionReferences(completionBase, ATTEMPT);
  const retained = retainedReferenceHistory({
    legacy,
    completions: [
      ...history.completions,
      { nonce: ATTEMPT, sha256: digest(completionBase), record: completionBase },
    ],
  });
  need(retained.length <= DEPLOYMENT_RETAINED_REFERENCE_LIMIT, 'REFERENCE_CAPACITY');
  let guardFence = null,
    archiveFence = exists(archiveParent) ? directory(archiveParent) : null;
  const stable = () => {
    time(1);
    lease?.verify();
    guards.forEach((g) => g());
    lockGuard();
    proofs.forEach((p) => p.verify());
    absent.forEach((path) => need(!exists(path), 'PUBLICATION_DRIFT'));
    need(
      otherGuards.every((path) => !exists(path)),
      'OTHER_RECOVERY_GUARD',
    );
    need(equal(names(moved ? archivedLock : lock), ['deploy-adapter-owner.json']), 'OWNER_CHANGED');
    need(equal(names(recoveryPath), recoveryFiles()), 'RECOVERY_CHANGED');
    need(
      equal(
        names(audit),
        [...originalFiles(), RECOVERY_DIR, ...added, ...(moved ? ['operation.lock'] : [])].sort(),
      ),
      'AUDIT_CHANGED',
    );
    need(
      equal(
        evidenceIndex(audit, () => time(1)).filter((e) => !added.has(e.path)),
        baselineEvidence,
      ),
      'ORIGINAL_EVIDENCE_CHANGED',
    );
    need(
      equal(names(settings), settingsNames) &&
        equal(
          names(scripts).filter((n) => n.endsWith('.mjs')),
          sourceNames,
        ),
      'SETTINGS_OR_SOURCE_CHANGED',
    );

    if (claimed) {
      guardFence();
    } else {
      need(!exists(guardPath), 'GUARD_COLLISION');
    }

    catalog.verify();
    retentions.verify();
    history.verify();
  };
  const env = {
    PATH: '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin',
    HOME: home,
    COMPOSE_DISABLE_ENV_FILE: '1',
  };
  const endpoint = historical.endpoint;
  need(typeof endpoint === 'string' && /^unix:\/\/\/[^\s\0]+$/.test(endpoint), 'ENDPOINT');
  const privateRun = async (args, options) => {
    stable();
    let text;
    try {
      text = await run(args, { ...options, timeout: time(Math.min(options.timeout ?? 30000, 30000)) });
    } catch {
      throw Error('TERMINAL_ENGINE_FAILED');
    }
    stable();

    return text; // Private captured stdout ONLY, never logged or persisted.
  };
  let jwtObserved = false;
  const adapter = adapterFactory({
    root,
    home,
    run: async (args, options) => {
      const context = args[0] === 'context' && args[1] === 'inspect' && args[2] === 'desktop-linux';
      need(
        context ||
          args[0] === 'info' ||
          (args[0] === 'container' && ['inspect', 'ls'].includes(args[1])) ||
          (args[0] === 'image' && args[1] === 'inspect') ||
          (args[0] === 'network' && ['inspect', 'ls'].includes(args[1])) ||
          (args[0] === 'volume' && args[1] === 'inspect'),
        'STATUS_MUTATION_FORBIDDEN',
      );

      if (!context) {
        need(options.env.DOCKER_HOST === endpoint, 'CONTEXT_CHANGED');
      }

      const text = await privateRun(args, options);

      if (context) {
        need(JSON.parse(text) === endpoint, 'CONTEXT_CHANGED');
      }

      if (args[0] === 'container' && args[1] === 'inspect' && !args.includes('--format')) {
        const raw = JSON.parse(text);
        need(Array.isArray(raw), 'RAW_INSPECT');
        const apis = raw.filter(
          (c) => c.Id === OLD.api[0] || c.Config?.Labels?.['com.docker.compose.service'] === 'api',
        );

        if (apis.length) {
          need(apis.length === 1, 'API_CARDINALITY');
          bindApiJwt(jwtPath, apis[0]);
          jwtObserved = true;
        }
      }

      return text;
    },
  });
  const query = (args, timeout = 30000) =>
    privateRun(args, { root, env: { ...env, DOCKER_HOST: endpoint }, timeout });
  let observation = null;
  const observe = async () => {
    stable();
    jwtObserved = false;
    const status = await adapter.status();
    need(
      jwtObserved &&
        status.project === PROJECT &&
        status.daemon === DAEMON &&
        status.hold === !moved &&
        status.services.length === 8,
      'STATUS',
    );
    const refs = recovery.old.map((c) => c.id);
    const containers = decodeInspect(
      await query(['container', 'inspect', '--format', SAFE_INSPECT, ...refs]),
      refs,
      'Id',
    );
    const peers = {};
    for (const old of recovery.old) {
      const c = containers.find((c) => c.Id === old.id),
        s = c.State,
        summary = status.services.find((s) => s.name === old.role);
      need(
        c.Image === old.image &&
          summary?.id === old.id &&
          summary.image === old.image &&
          c.Config.Labels['com.docker.compose.service'] === old.role &&
          c.RestartCount === 0 &&
          !s.OOMKilled &&
          !s.Paused &&
          !s.Restarting &&
          !s.Dead &&
          !s.Error,
        'PEER_IDENTITY',
      );
      const control = restoredControl(c);
      need(control === historical.runtime[old.role].control, 'HISTORICAL_CONTROL');

      if (old.role.endsWith('volume-init')) {
        need(!s.Running && s.Status === 'exited' && s.Pid === 0 && s.ExitCode === 0, 'INITIALIZER');
      } else {
        need(
          summary.running &&
            summary.healthy &&
            s.Running &&
            s.Status === 'running' &&
            s.Pid > 0 &&
            s.ExitCode === 0,
          'PEER_UNHEALTHY',
        );
      }

      if (WRITERS.includes(old.role)) {
        need(
          Date.parse(s.StartedAt) > Date.parse(json(`audit/stop-${old.role}-complete.json`).finishedAt),
          'RESTORED_EPOCH',
        );
      } else {
        need(equal(epoch(c), historical.runtime[old.role].epoch), 'UNTOUCHED_EPOCH');
      }

      peers[old.role] = { id: c.Id, image: c.Image, control, epoch: epoch(c) };
    }
    const topology = async (kind, refs) => {
      if (!refs.length) {
        return [];
      }

      const values = JSON.parse(await query([kind, 'inspect', ...refs]));
      need(Array.isArray(values) && equal(values.map((v) => v.Name).sort(), refs), 'TOPOLOGY_CARDINALITY');

      return values
        .sort((a, b) => a.Name.localeCompare(b.Name))
        .map((v) => {
          if (kind === 'volume') {
            return v;
          }

          const { Containers, ...rest } = v;

          return rest;
        });
    };
    const networkNames = [
      ...new Set(containers.flatMap((c) => Object.keys(c.NetworkSettings.Networks))),
    ].sort();
    const volumeNames = [
      ...new Set(containers.flatMap((c) => c.Mounts.filter((m) => m.Type === 'volume').map((m) => m.Name))),
    ].sort();
    const topologyHash = digest({
      networks: await topology('network', networkNames),
      volumes: await topology('volume', volumeNames),
    });
    need(topologyHash === historical.topology, 'HISTORICAL_TOPOLOGY');
    const images = await query([
      'image',
      'inspect',
      '--format',
      '{{json .Id}}',
      ...retained.map((r) => r.tag),
    ]);
    need(
      Buffer.byteLength(images) <= 65536 &&
        equal(
          images
            .trim()
            .split('\n')
            .map((s) => JSON.parse(s)),
          retained.map((r) => r.image),
        ),
      'RETAINED_IMAGES',
    );
    const current = { peers, topology: topologyHash };

    if (observation) {
      need(equal(observation, current), 'RUNTIME_EPOCH_DRIFT');
    } else {
      observation = current;
    }

    stable();

    return current;
  };
  const qualify = async () => {
    await observe();
    const text = await query(
      [
        'container',
        'exec',
        OLD.worker[0],
        'node',
        '--import',
        'tsx',
        '--input-type=module',
        '-e',
        workerProgram,
      ],
      15000,
    );
    need(Buffer.byteLength(text) <= 4096, 'WORKER_RECEIPT_SIZE');
    const receipt = JSON.parse(text);
    need(
      receipt.ready === true &&
        (!profile.cve ||
          (receipt.manifest === profile.cve.manifestDigest && receipt.bundle === profile.cve.artifactSha256)),
      'WORKER_NOT_READY',
    );
    await observe();
    for (const [path, expected] of [
      ['/', 200],
      ['/api/v1/auth/me', 401],
    ]) {
      need((await requestStatus(path, time(5000))) === expected, 'HTTP_READINESS');
      stable();
    }
    await observe();
  };
  await qualify();

  if (!apply) {
    need(equal(inspectSupervisor(root), supervisorIdentity), 'SUPERVISOR_CHANGED');
  }

  const authority = {
    version: 1,
    kind: 'exact-b97d0c7-old-restored-terminalization',
    attempt: ATTEMPT,
    root,
    home,
    recoveryReview: expectedRecoveryReview,
    recoveryReceipt: seals['restore/restored-held.json'],
    seals: structuredClone(seals),
    supervisorIdentity,
    operationLock,
    originalEvidence: baselineEvidence,
    observation,
    references: completionBase,
    priorHistory: history.completions.map((c) => ({ nonce: c.nonce, sha256: c.sha256 })),
    catalog: { active: catalog.active, archived: catalog.archived, records: catalog.records },
    retainedReferences: retained.map((r) => ({ name: r.name, tag: r.tag, image: r.image, origin: r.origin })),
    pendingJournal: {
      sha256: seals['audit/engine.jsonl'].sha256,
      ...qualifyRestoreJournal(proofs.get('audit/engine.jsonl').bytes),
    },
    lifecycle: false,
    migration: false,
    databaseRollback: false,
    publication: false,
  };
  const planReview = digest(authority);

  if (apply) {
    need(review === planReview, 'REVIEW_MISMATCH');
  }

  const summary = {
    outcome: 'terminalization-eligible-held',
    attempt: ATTEMPT,
    recoveryReview: expectedRecoveryReview,
    review: planReview,
    lockRetained: true,
    journalUnmodified: true,
    completionVersion: completionBase.version,
    ownedReferences: references.references.length,
    borrowedReferences: references.borrowedReferences.length,
    lifecycle: false,
  };

  return {
    summary,
    async execute() {
      need(apply && !claimed, 'APPLY_REQUIRED');
      await qualify();
      stable();
      fs.mkdirSync(guardPath, { mode: 0o700 });
      writeExclusive(
        join(guardPath, 'intent.json'),
        JSON.stringify({
          version: 1,
          attempt: ATTEMPT,
          review: planReview,
          command: 'terminalize-exact-old-restored',
        }),
        0o600,
      );
      syncDirectory(guardPath);
      syncDirectory(state);
      claimed = true;
      const guardIdentity = directory(guardPath),
        guardIntent = file(join(guardPath, 'intent.json'));
      guardFence = () => {
        if (guardArchived) {
          return;
        }

        guardIdentity();
        guardIntent.verify();
        need(equal(names(guardPath), ['intent.json']), 'GUARD_CHANGED');
      };
      const record = (name, value) => {
        stable();
        need(!added.has(name) && !exists(join(audit, name)), 'RECORD_COLLISION');
        writeExclusive(join(audit, name), boundedDeploymentRecord(name, value), 0o600);
        syncDirectory(audit);
        added.add(name);
        capture('terminal/' + name, join(audit, name));
        stable();
      };
      await checkpoint('guard-created');
      record('exact-terminalization-authority.json', authority);
      record('exact-terminalization-result.json', {
        version: 1,
        attempt: ATTEMPT,
        review: planReview,
        recoveryReview: expectedRecoveryReview,
        outcome: 'old-restored',
        journalUnmodified: true,
        pendingReadOnlySubmissionPreserved: true,
        web: 200,
        auth: 401,
        workerReady: true,
        lifecycle: false,
        migration: false,
        databaseRollback: false,
        publication: false,
      });
      await qualify();
      stable();
      guardFence();

      if (archiveFence) {
        archiveFence();
      } else {
        fs.mkdirSync(archiveParent, { mode: 0o700 });
        syncDirectory(state);
        archiveFence = directory(archiveParent);
      }

      need(
        !exists(archive) && fs.lstatSync(archiveParent).dev === fs.lstatSync(lock).dev,
        'ARCHIVE_DESTINATION',
      );
      fs.mkdirSync(archive, { mode: 0o700 });
      syncDirectory(archiveParent);
      const destinationGuard = directory(archive);
      await checkpoint('before-completion');
      const complete = { ...completionBase, evidence: evidenceIndex(audit, () => time(1)) };
      completionReferences(complete, ATTEMPT);
      record('complete.json', complete);
      await checkpoint('completion-written');
      await qualify();
      stable();
      guardFence();
      destinationGuard();
      need(!exists(archivedLock), 'ARCHIVE_COLLISION');
      await checkpoint('before-lock-rename');
      stable();
      fs.renameSync(lock, archivedLock);
      moved = true;
      syncDirectory(audit);
      syncDirectory(state);
      lockGuard = directory(archivedLock);
      const originalOwnerSeal = seals.owner;
      proofs.set('owner', file(ownerPath()));
      need(equal(proofs.get('owner').seal, originalOwnerSeal), 'ARCHIVED_OWNER_CHANGED');
      await checkpoint('operation-archived');
      stable();
      // The ordinary production reader accepts recursive evidence + v3 custody.
      // Do NOT feed this odd journal into readEngineJournal or fabricate a settlement.
      const completedHistory = captureBuildHistory(root, null, legacy, () => time(1));
      completedHistory.verify();
      need(
        completedHistory.completions.some((c) => c.nonce === ATTEMPT && c.record.outcome === 'old-restored'),
        'COMPLETION_NOT_VISIBLE',
      );
      otherHistoryCheck(root);
      await qualify();
      stable();
      guardFence();
      destinationGuard();
      archiveFence();
      need(
        equal(
          evidenceIndex(audit, () => time(1)),
          complete.evidence,
        ),
        'FINAL_EVIDENCE',
      );
      await checkpoint('before-guard-archive');
      stable();
      destinationGuard();
      need(equal(names(archive), []), 'GUARD_ARCHIVE_COLLISION');
      const guardStat = fs.lstatSync(guardPath),
        guardSeal = guardIntent.seal;
      fs.renameSync(guardPath, join(archive, 'operation.lock'));
      guardArchived = true;
      syncDirectory(archive);
      syncDirectory(state);
      const archivedGuard = join(archive, 'operation.lock'),
        archivedStat = fs.lstatSync(archivedGuard);
      need(
        archivedStat.dev === guardStat.dev &&
          archivedStat.ino === guardStat.ino &&
          equal(names(archivedGuard), ['intent.json']) &&
          equal(file(join(archivedGuard, 'intent.json')).seal, guardSeal),
        'ARCHIVED_GUARD_CHANGED',
      );
      completedHistory.verify();

      // No audit entries may be added after complete.json. Both locks are preserved by rename.
      return {
        outcome: 'old-restored-terminalized',
        attempt: ATTEMPT,
        recoveryReview: expectedRecoveryReview,
        review: planReview,
        siteServing: true,
        lockRetained: false,
        locksArchived: true,
        journalUnmodified: true,
        completion: `${STATE}/deploy-adapter-v1/${ATTEMPT}/complete.json`,
      };
    },
  };
}

export async function superviseTerminalization(root, argv, spawnChild = spawn) {
  const env = { ...process.env };
  delete env.DIP_DEPLOY_SUPERVISOR_FD;
  delete env.DIP_DEPLOY_SUPERVISOR_SESSION;

  return new Promise((resolveExit) => {
    const child = spawnChild(
      '/usr/bin/python3',
      [
        '-I',
        '-c',
        DEPLOY_SUPERVISOR_PROGRAM,
        root,
        join(root, STATE),
        process.execPath,
        ENTRY,
        'recover',
        ...argv,
      ],
      { cwd: root, env, stdio: 'inherit' },
    );
    child.once('error', () => {
      console.log(
        JSON.stringify({
          outcome: 'terminalization-hold',
          attempt: ATTEMPT,
          code: 'TERMINAL_SUPERVISOR_UNAVAILABLE',
        }),
      );
      resolveExit(1);
    });
    child.once('exit', (code, signal) => resolveExit(!signal && Number.isInteger(code) ? code : 1));
  });
}
export async function main(argv = process.argv.slice(2), dependencies = {}) {
  try {
    const options = parseTerminalArgs(argv),
      root = dependencies.root ?? ROOT;

    if (options.apply && !(dependencies.hasSupervisor ?? hasDeploySupervisor)()) {
      return await (dependencies.supervise ?? superviseTerminalization)(root, argv);
    }

    const prepared = await (dependencies.prepare ?? prepareExactTerminalization)({
      ...dependencies,
      root,
      ...options,
    });
    (dependencies.print ?? console.log)(
      JSON.stringify(options.apply ? await prepared.execute() : prepared.summary),
    );

    return 0;
  } catch (error) {
    (dependencies.print ?? console.log)(
      JSON.stringify({
        outcome: 'terminalization-hold',
        attempt: ATTEMPT,
        code: safeCode(error),
        nextAction:
          'Preserve both guards and all evidence. Do not retry or infer unlock from complete.json alone.',
      }),
    );

    return 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === ENTRY) {
  process.exitCode = await main();
}
