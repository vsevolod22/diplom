// One incident only. Imports/parsers are inert; execution is a separately reviewed capability.
import * as fs from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual as equal } from 'node:util';

export const EXACT_FORWARD_AF1327 = Object.freeze({
  audit: 'af1327a8c93fbd10f62c742c7ed2cd5d',
  source: 'a945e920cf40bb78efda854b55372ebbdd462be869c96abdd158523ca4d48a91',
  adapter: 'a440e33a0d7ae2bc060ee8cf6f55fab8fe299aa0b7440fdcfbeb796477aa81a6',
  backend: '666df586fc5bda1065a8d0b987cc33d4176d005a8e87eb7c2ea1431f8fcdc0fb',
  services: Object.freeze(['api', 'web']),
  interruptedServices: Object.freeze(['api', 'web', 'worker']),
  pendingSeq: 980,
  worker: Object.freeze({
    id: 'cc46dff439e7770fd8c7d3d7e9c7c1a2c0d5bd041029edefd7c820ef09d9e390',
    image: 'sha256:8cdd234cf7adb03c9563a16d692bd32bcbe2501da479d38a5f3a1d63fa8e6dc9',
    startedAt: '2026-11-11T02:22:32.595820096Z',
  }),
  failure: Object.freeze({
    code: 'READINESS_EXEC_FAILED',
    cause: 'EXIT_NONZERO',
    exitCode: 1,
    signal: null,
    stdoutBytes: 0,
    stderrBytes: 416,
  }),
});
export const FORWARD_AF1327_CHILD = 'forward-ready-worker-af1327';
const targets = EXACT_FORWARD_AF1327.services;
const interrupted = EXACT_FORWARD_AF1327.interruptedServices;
export const FORWARD_AF1327_PREFIX = Object.freeze(
  [
    ...targets.flatMap((name) => [
      'borrow-' + name + '.json',
      'build-' + name + '-submission.json',
      'built-' + name + '.json',
    ]),
    'built.json',
    'engine.jsonl',
    'failure-switchservices.json',
    'fenced.json',
    ...[
      'complete',
      'created',
      'remove-observation',
      'remove-submission',
      'start-observation',
      'start-submission',
      'stop-observation',
      'stop-submission',
      'submission',
    ].map((name) => 'helper-fenced-' + name + '.json'),
    'intent.json',
    'lease.json',
    'qualification.json',
    'recipe-candidate.json',
    'recipe-old.json',
    'recovery.json',
    'reference-custody.json',
    'snapshot-fenced.json',
    'snapshots',
    'start-worker-complete.json',
    'start-worker-observation.json',
    'start-worker-submission.json',
    ...['api', 'web', 'worker'].flatMap((name) => [
      'stop-' + name + '-complete.json',
      'stop-' + name + '-observation.json',
      'stop-' + name + '-submission.json',
    ]),
    'supervisor.json',
  ].sort(),
);
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const hash = (value) => sha(JSON.stringify(value));
const role = (container) => container.Config?.Labels?.['com.docker.compose.service'];
const failures = new WeakMap();
export const forwardAf1327Diagnostic = (error) => failures.get(error) ?? null;
const need = (ok, code = 'FORWARD_AF1327_REFUSED') => {
  if (!ok) {
    const error = new Error(code);
    failures.set(error, Object.freeze({ code }));
    throw error;
  }
};
const postResumeReads = new Set([
  'PEER_INSPECT_FAILED',
  'CONTAINER_INSPECT_FAILED',
  'CONTAINER_CENSUS_FAILED',
  'CONTAINER_NAME_CENSUS_FAILED',
  'IMAGE_INSPECT_FAILED',
  'NETWORK_CENSUS_FAILED',
  'NETWORK_INSPECT_FAILED',
  'VOLUME_INSPECT_FAILED',
  'VOLUME_CONSUMERS_FAILED',
  'DOCKER_INFO_FAILED',
  'RETAINED_IMAGE_INSPECT_FAILED',
  'IMAGE_REFERENCE_CENSUS_FAILED',
  'READINESS_INSPECT_FAILED',
  'SERVICE_RESUME_INSPECT_FAILED',
]);
const prefixReads = new Set([
  ...postResumeReads,
  'DOCKER_CONTEXT_FAILED',
  'RETAINED_IMAGE_VERIFY_FAILED',
  'IMAGE_REFERENCES_FAILED',
  'AUTH_SCHEMA_PROBE_FAILED',
  'HISTORY_SCHEMA_PROBE_FAILED',
  'IMAGE_TAG_CHECK_FAILED',
  'OLD_IMAGE_VERIFY_FAILED',
  'CANDIDATE_IMAGE_INSPECT_FAILED',
  'COMPOSE_RENDER_FAILED',
  'STOP_INSPECT_FAILED',
  'DRAIN_PROBE_FAILED',
  'HELPER_BATCH_INSPECT_FAILED',
  'HELPER_READY_FAILED',
  'SNAPSHOT_EXPORT_FAILED',
  'HELPER_REMOVE_CENSUS_FAILED',
]);
const mutationPrefix = Object.freeze([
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
]);

// The pending original observation remains pending forever: no fabricated settlement.
export function qualifyForwardAf1327Journal(text) {
  need(
    typeof text === 'string' && Buffer.byteLength(text) <= 4 * 1024 ** 2 && text.endsWith('\n'),
    'FORWARD_JOURNAL_BYTES',
  );
  let rows;
  try {
    rows = text
      .slice(0, -1)
      .split('\n')
      .map((line) => JSON.parse(line));
  } catch {
    need(false, 'FORWARD_JOURNAL_ROW');
  }
  need(rows.length === EXACT_FORWARD_AF1327.pendingSeq * 2 - 1, 'FORWARD_JOURNAL_PENDING');
  const codes = [];
  for (let index = 0; index < rows.length; index += 2) {
    const row = rows[index];
    need(
      row &&
        Object.getPrototypeOf(row) === Object.prototype &&
        equal(Object.keys(row).sort(), ['code', 'seq', 'state']) &&
        row.seq === index / 2 + 1 &&
        row.state === 'submitted' &&
        /^[A-Z][A-Z0-9_]{1,79}$/.test(row.code),
      'FORWARD_JOURNAL_ROW',
    );
    codes.push(row.code);

    if (index + 1 < rows.length) {
      need(equal(rows[index + 1], { seq: row.seq, state: 'settled', exit: 0 }), 'FORWARD_JOURNAL_SETTLEMENT');
    }
  }
  need(codes.at(-1) === 'READINESS_EXEC_FAILED', 'FORWARD_JOURNAL_NOT_READONLY');
  const settled = codes.slice(0, -1);
  need(
    equal(
      settled.filter((code) => !prefixReads.has(code)),
      mutationPrefix,
    ),
    'FORWARD_LIFECYCLE_PREFIX',
  );
  const resume = settled.lastIndexOf('SERVICE_RESUME_FAILED');
  need(
    resume >= 0 && settled.slice(resume + 1).every((code) => postResumeReads.has(code)),
    'FORWARD_POST_WORKER_DISPATCH',
  );

  return {
    sha256: sha(text),
    settled: EXACT_FORWARD_AF1327.pendingSeq - 1,
    pending: {
      seq: EXACT_FORWARD_AF1327.pendingSeq,
      code: 'READINESS_EXEC_FAILED',
      readOnly: true,
      settlementUnknown: true,
    },
  };
}

export async function runExactForwardAf1327(api, options = {}) {
  const apply = options?.apply === true;
  need(
    options &&
      Object.getPrototypeOf(options) === Object.prototype &&
      (options.apply === undefined || typeof options.apply === 'boolean') &&
      Object.keys(options).every((key) => ['audit', 'apply', 'review', 'ackForwardOnly'].includes(key)) &&
      options.audit === EXACT_FORWARD_AF1327.audit &&
      (apply
        ? options.ackForwardOnly === true && /^[a-f0-9]{64}$/.test(options.review ?? '')
        : options.review === undefined && options.ackForwardOnly === undefined),
    'FORWARD_EXACT_ARGUMENTS',
  );
  api.rootCheck();
  const supervisor = apply ? api.requireSupervisor() : null;
  const supervisorIdentity = supervisor?.identity ?? api.inspectSupervisor();
  const original = join(api.root, api.STATE, 'deploy-adapter-v1', options.audit);
  const child = join(original, FORWARD_AF1327_CHILD);
  const lockPath = join(api.root, api.STATE, '.operation.lock');
  const originalGuard = api.protectedDirectory(original),
    lockGuard = api.protectedDirectory(lockPath);
  need(
    !fs.existsSync(child) && equal(fs.readdirSync(original).sort(), FORWARD_AF1327_PREFIX),
    'FORWARD_EXACT_PREFIX',
  );
  const proofs = [];
  const read = (name) => {
    const proof = api.captureFile(join(original, name), {
      limit: name === 'engine.jsonl' ? 4 * 1024 ** 2 : 262144,
    });
    proofs.push(proof);

    return name === 'engine.jsonl' ? proof.bytes.toString() : JSON.parse(proof.bytes);
  };
  const owner = api.captureFile(join(lockPath, 'deploy-adapter-owner.json'));
  need(
    equal(JSON.parse(owner.bytes), { version: 2, nonce: options.audit, kind: 'preserving-deployment' }) &&
      equal(fs.readdirSync(lockPath), ['deploy-adapter-owner.json']),
    'FORWARD_LOCK_OWNER',
  );
  const intent = read('intent.json'),
    recovery = read('recovery.json'),
    built = read('built.json');
  const qualification = read('qualification.json'),
    baseline = read('snapshot-fenced.json');
  need(equal(read('failure-switchservices.json'), EXACT_FORWARD_AF1327.failure), 'FORWARD_EXACT_FAILURE');
  const journal = qualifyForwardAf1327Journal(read('engine.jsonl'));
  const oldSupervisor = read('supervisor.json');
  need(
    oldSupervisor.version === 1 &&
      equal(oldSupervisor.identity, supervisorIdentity) &&
      /^[a-f0-9]{64}$/.test(oldSupervisor.session) &&
      (!apply || oldSupervisor.session !== supervisor.session),
    'FORWARD_SUPERVISOR',
  );
  need(
    equal(read('lease.json'), { version: 2, project: api.PROJECT, nonce: options.audit }),
    'FORWARD_LEASE',
  );
  need(
    intent.version === 2 &&
      intent.kind === 'preserving-deployment' &&
      intent.project === api.PROJECT &&
      intent.nonce === options.audit &&
      intent.mode === 'app' &&
      equal(intent.services, targets) &&
      intent.lifecycle === false &&
      intent.source === EXACT_FORWARD_AF1327.source &&
      intent.adapter === EXACT_FORWARD_AF1327.adapter &&
      intent.backendSource === EXACT_FORWARD_AF1327.backend,
    'FORWARD_ORIGINAL_SOURCE',
  );
  need(
    recovery.version === 2 &&
      recovery.project === api.PROJECT &&
      recovery.nonce === options.audit &&
      recovery.daemon === intent.daemon &&
      equal(recovery.services, targets) &&
      equal(recovery.interruptedServices, interrupted) &&
      recovery.migration === false &&
      recovery.historyMigration === 'none' &&
      recovery.historyVersion === 5 &&
      recovery.automaticDatabaseRollback === false &&
      recovery.oldRecipe === 'recipe-old.json' &&
      recovery.candidateRecipe === 'recipe-candidate.json',
    'FORWARD_ORIGINAL_SCOPE',
  );
  need(
    built.version === 1 &&
      built.nonce === options.audit &&
      built.outcome === 'candidate-built-old-site-unchanged' &&
      built.lifecycle === false &&
      equal(Object.keys(built.candidates).sort(), targets),
    'FORWARD_BUILT_SCOPE',
  );
  need(
    qualification.auth?.migration === 'none' &&
      qualification.auth.constructorPasses === 2 &&
      qualification.auth.before === qualification.auth.expected &&
      qualification.constructorPasses === 2 &&
      qualification.ledgerUnchanged === true &&
      qualification.historyUnchanged === true &&
      qualification.quotaUnchanged === true &&
      qualification.historyProof === null &&
      qualification.liveMigration === false &&
      baseline.historyVersion === 5 &&
      baseline.core.auth.logicalSha256 === qualification.auth.before,
    'FORWARD_QUALIFICATION',
  );
  api.assertFourStoreTransition(baseline, baseline);
  const completedHelper = read('helper-fenced-complete.json');
  need(
    completedHelper.exit === 0 &&
      completedHelper.removed === true &&
      completedHelper.namespaceVerified === true,
    'FORWARD_HELPER_UNSETTLED',
  );
  need(
    equal(fs.readdirSync(join(original, 'snapshots')), ['fenced']) &&
      equal(fs.readdirSync(join(original, 'snapshots/fenced')).sort(), ['core', 'llm']),
    'FORWARD_SNAPSHOT_PREFIX',
  );
  const resumed = read('start-worker-complete.json');
  need(equal(resumed, { role: 'worker', ...EXACT_FORWARD_AF1327.worker }), 'FORWARD_STARTED_RECEIPTS');
  need(
    equal(read('start-worker-submission.json'), {
      role: 'worker',
      previous: resumed.id,
      image: resumed.image,
      recreate: false,
    }),
    'FORWARD_WORKER_RESUME',
  );
  const workerOrigin = recovery.old?.find((container) => container.role === 'worker');
  need(
    workerOrigin?.id === resumed.id &&
      workerOrigin.image === resumed.image &&
      workerOrigin.startedAt !== resumed.startedAt &&
      Number.isFinite(Date.parse(workerOrigin.startedAt)),
    'FORWARD_WORKER_ORIGIN',
  );
  const evidence = api.evidenceIndex(original);
  const stamps = evidence.map((entry) => {
    const path = join(original, entry.path),
      value = fs.lstatSync(path);

    return {
      path,
      stamp: [
        value.dev,
        value.ino,
        value.mode,
        value.uid,
        value.nlink,
        value.size,
        value.mtimeMs,
        value.ctimeMs,
      ],
      directory: !!entry.directory,
    };
  });
  let childCreated = false,
    terminal = false;
  const verifyOriginal = () => {
    originalGuard();
    lockGuard();
    owner.verify();
    proofs.forEach((proof) => proof.verify());
    need(
      equal(
        fs
          .readdirSync(original)
          .filter(
            (name) =>
              !(childCreated && name === FORWARD_AF1327_CHILD) && !(terminal && name === 'complete.json'),
          )
          .sort(),
        FORWARD_AF1327_PREFIX,
      ),
      'FORWARD_ORIGINAL_PREFIX_CHANGED',
    );
    for (const { path, stamp, directory } of stamps) {
      const value = fs.lstatSync(path);
      need(
        equal(
          [
            value.dev,
            value.ino,
            value.mode,
            value.uid,
            value.nlink,
            value.size,
            value.mtimeMs,
            value.ctimeMs,
          ],
          stamp,
        ) && value.isDirectory() === directory,
        'FORWARD_ORIGINAL_EVIDENCE_CHANGED',
      );
    }
  };
  const config = api.loadConfiguration(true),
    next = api.expectedConfig(config.profile.cve, config.next);
  need(
    config.selection.version === 7 && config.next.version === 7 && equal(config.selection, config.next),
    'FORWARD_PROVIDER_SCOPE',
  );
  const source = api.captureSource(),
    self = api.captureSelf(),
    entryProofs = api.captureEntries();
  need(
    hash(source.manifest.files.map((file) => ({ path: file.path, digest: file.digest }))) === intent.source &&
      equal(
        entryProofs.map((proof) => sha(proof.bytes)),
        intent.entrySources,
      ),
    'FORWARD_PUBLIC_SOURCE_CHANGED',
  );
  const codeProofs = ['deploy-forward-af1327.mjs', 'deploy-forward-af1327-cli.mjs'].map((name) =>
    api.captureFile(join(api.root, 'scripts', name), { privateMode: false, limit: 1024 ** 2 }),
  );
  const contract = api.sourceContract(),
    catalog = api.catalog(),
    retentions = api.retentions();
  const history = api.history(options.audit, catalog, retentions);
  need(
    contract.digest === EXACT_FORWARD_AF1327.backend && contract.digest === intent.backendSource,
    'FORWARD_BACKEND_CONTRACT',
  );
  const custody = api.validateCustody(read('reference-custody.json'), options.audit, history.references);
  need(
    equal(custody, intent.referenceCustody) &&
      equal(custody, built.referenceCustody) &&
      equal(custody, recovery.referenceCustody),
    'FORWARD_CUSTODY',
  );
  api.custodyCompletion(custody, options.audit, built.candidates);
  const oldModel = read('recipe-old.json'),
    newModel = read('recipe-candidate.json');
  const connection = await api.connect();
  need(connection.initial.id === intent.daemon, 'FORWARD_DAEMON');
  const names = Object.keys(config.model.services).sort();
  need(
    names.length === 8 &&
      recovery.old.length === 8 &&
      equal(recovery.old.map((container) => container.role).sort(), names) &&
      new Set(recovery.old.map((container) => container.id)).size === 8,
    'FORWARD_ORIGINAL_PEERS',
  );
  const current = JSON.parse(
    await api.request(
      ['container', 'inspect', ...names.map((name) => `${api.PROJECT}-${name}-1`)],
      connection.options,
      'FORWARD_PEER_INSPECT_FAILED',
    ),
  );
  need(
    current.length === 8 &&
      equal(current.map(role).sort(), names) &&
      new Set(current.map((container) => container.Id)).size === 8,
    'FORWARD_CURRENT_PEERS',
  );
  const oldImages = {},
    candidateImages = {};
  for (const name of names) {
    const old = recovery.old.find((container) => container.role === name);
    need(config.pins.services[name].image === old.image, 'FORWARD_PUBLISHED_IMAGE');
    const rows = JSON.parse(
      await api.request(['image', 'inspect', old.image], connection.options, 'FORWARD_OLD_IMAGE_FAILED'),
    );
    need(rows.length === 1 && rows[0].Id === old.image, 'FORWARD_OLD_IMAGE_ID');
    api.validateImage(rows[0], name, config.selection);
    oldImages[name] = rows[0];
    candidateImages[name] = rows[0];
  }
  for (const name of targets) {
    const candidate = built.candidates[name],
      old = custody.old.find((reference) => reference.name === name);
    need(
      candidate.oldImage === oldImages[name].Id &&
        candidate.oldImage === old.image &&
        candidate.oldTag === old.tag,
      'FORWARD_OLD_CUSTODY_BINDING',
    );
    const rows = JSON.parse(
      await api.request(
        ['image', 'inspect', candidate.image],
        connection.options,
        'FORWARD_CANDIDATE_IMAGE_FAILED',
      ),
    );
    need(
      rows.length === 1 && rows[0].Id === candidate.image && rows[0].RepoTags?.includes(candidate.tag),
      'FORWARD_CANDIDATE_IMAGE_ID',
    );
    api.validateImage(rows[0], name, config.next);
    candidateImages[name] = rows[0];
  }
  need(
    equal(oldModel, api.recipe(config.model, oldImages)) &&
      equal(newModel, api.recipe(next, candidateImages)),
    'FORWARD_RECIPE_CHANGED',
  );
  need(
    equal(
      intent.old,
      targets.map((name) => {
        const container = recovery.old.find((old) => old.role === name);

        return { role: name, id: container.id, image: container.image };
      }),
    ),
    'FORWARD_TARGET_ORIGINS',
  );
  const authorities = new Map(),
    images = { ...oldImages };
  for (const container of current) {
    const name = role(container),
      old = recovery.old.find((value) => value.role === name);
    const started = name === 'worker' ? resumed : null;
    need(
      container.Id === (started?.id ?? old.id) &&
        container.Image === (started?.image ?? old.image) &&
        container.State.StartedAt === (started?.startedAt ?? old.startedAt),
      'FORWARD_PEER_EPOCH',
    );

    if (targets.includes(name)) {
      const stopped = read('stop-' + name + '-complete.json');
      need(
        api.cleanStopped(container) &&
          container.State.ExitCode === 0 &&
          stopped.id === container.Id &&
          stopped.exit === 0 &&
          stopped.startedAt === container.State.StartedAt &&
          stopped.finishedAt === container.State.FinishedAt,
        'FORWARD_STOPPED_WRITER',
      );
    } else if (!name.endsWith('volume-init')) {
      need(api.healthy(container), 'FORWARD_RUNNING_PEER');
    }

    authorities.set(name, { model: config.model, selection: config.selection });
  }
  const jwt = api.captureFile(join(api.root, api.STATE, 'scan-jwt'), { limit: 96 });
  need(
    /^[a-f0-9]{96}$/.test(jwt.bytes.toString()) &&
      current
        .find((container) => role(container) === 'api')
        .Config.Env.includes('SCAN_JWT_SECRET=' + jwt.bytes.toString()),
    'FORWARD_JWT_BINDING',
  );
  proofs.push(jwt, ...codeProofs);
  const verify = () => {
    verifyOriginal();
    config.verify();
    source.verify();
    self.verify();
    entryProofs.forEach((proof) => proof.verify());
    contract.verify();
    catalog.verify();
    retentions.verify();
    history.verify();
  };
  verify();
  const plan = {
    mode: 'app',
    nonce: options.audit,
    targets,
    config,
    next,
    source,
    self,
    entryProofs,
    contract,
    catalog,
    retentions,
    history,
    connection,
    before: { containers: current, images: oldImages, networks: [], volumes: [] },
    referenceCustody: custody,
    custodyNonce: options.audit,
    peers: new Map(current.map((container) => [role(container), container])),
    authorities,
    images,
    candidateImages,
    candidates: built.candidates,
    oldRecipe: join(original, 'recipe-old.json'),
    newRecipe: join(original, 'recipe-candidate.json'),
    apiReady: false,
    mutated: true,
    migration: false,
    historyMigration: 'none',
    historyVersion: 5,
    historyConsent: false,
    baseline,
    auth: null,
    jwt,
    extraGuard: verifyOriginal,
    proofs,
  };
  const observed = await api.namespace(config, connection, plan);
  plan.before = { ...observed, images: oldImages };
  await api.retained(plan);
  verify();
  const authority = {
    version: 1,
    kind: 'exact-forward-ready-worker-af1327',
    audit: options.audit,
    originalSource: intent.source,
    originalAdapter: intent.adapter,
    backendSource: intent.backendSource,
    qualifiedAdapter: sha(self.bytes),
    adapterDelta: {
      basis: 'fresh-review-token-for-separate-af1327-seam',
      prior: intent.adapter,
      next: sha(self.bytes),
    },
    code: codeProofs.map((proof) => sha(proof.bytes)),
    source: intent.source,
    entrySources: intent.entrySources,
    evidence: hash(evidence),
    journal,
    failure: EXACT_FORWARD_AF1327.failure,
    lock: api.operationIdentity(lockPath),
    supervisor: supervisorIdentity,
    historicalAuthority: 'original-recovery-identities-plus-persisted-worker-start-receipt',
    currentControlsBasis: 'new-current-validated-not-historical-controls',
    current: api.authority(observed),
    published: config.selection,
    desired: config.next,
    baseline,
    referenceCustody: custody,
  };
  const review = hash(authority);

  if (!apply) {
    return {
      eligible: true,
      audit: options.audit,
      review,
      phase: 'worker-resumed-no-gateway-replacement',
      historicalControls: false,
      restartWorker: false,
      replaceGateway: false,
      migrationReplay: false,
      lifecycle: false,
    };
  }

  need(options.review === review, 'FORWARD_REVIEW_MISMATCH');
  verify();
  supervisor.verify();
  const environment = Object.fromEntries(
    [
      'AUTH_ORIGIN',
      'AUTH_ALLOW_INSECURE_LOCAL_HTTP',
      'SCAN_BROWSER_ALLOWED_USER_IDS',
      'SCAN_BROWSER_ALLOW_ALL_LOCAL_ACCOUNTS',
    ].map((key) => [key, next.services.api.environment[key]]),
  );
  plan.auth = api.qualifyAuth({
    snapshotPath: join(original, 'snapshots/fenced/core/auth.sqlite'),
    environment,
    migrate: false,
  });
  need(
    plan.auth.migration === 'none' &&
      plan.auth.before === baseline.core.auth.logicalSha256 &&
      plan.auth.expected === plan.auth.before,
    'FORWARD_AUTH_BASELINE',
  );
  const stores = api.qualifyStores({
    directory: join(original, 'snapshots/fenced'),
    environment: config.next.environment,
    baseline,
    verify,
    migrateHistory: false,
  });
  need(
    stores.historyUnchanged &&
      stores.quotaUnchanged &&
      stores.ledgerUnchanged &&
      stores.constructorPasses === 2 &&
      stores.historyProof === null,
    'FORWARD_ORIGINAL_STORES',
  );
  verify();
  fs.mkdirSync(child, { mode: 0o700 });
  childCreated = true;
  api.syncDirectory(original);
  const childGuard = api.protectedDirectory(child);
  const record = (name, value) => {
    supervisor.verify();
    lockGuard();
    owner.verify();
    childGuard();
    verify();
    need(/^[a-z][a-z0-9-]{0,79}\.json$/.test(name), 'FORWARD_RECORD_NAME');
    api.writeExclusive(join(child, name), api.boundedRecord(name, value), 0o600);
    api.syncDirectory(child);
    proofs.push(api.captureFile(join(child, name), { limit: api.recordLimit(name) }));
  };
  record('adoption.json', { ...authority, review, newSupervisorSession: supervisor.session });
  const context = api.installForward(plan, {
    original,
    child,
    owner,
    lockGuard,
    supervisor,
    record,
    verifyOriginal,
    writeCompletion(name, value) {
      need(name === 'complete.json' && !terminal && plan.phase === 'published', 'FORWARD_TERMINAL_SCOPE');
      verify();
      terminal = true;
      api.writeExclusive(join(original, name), api.boundedRecord(name, value), 0o600);
      api.syncDirectory(original);
    },
  });
  try {
    await api.boundary(plan);
    await api.ready(plan, 'worker');
    record('ready-worker.json', {
      id: resumed.id,
      startedAt: resumed.startedAt,
      ready: true,
      restarted: false,
    });
    const directory = join(child, 'snapshots');
    fs.mkdirSync(directory, { mode: 0o700 });
    api.syncDirectory(child);
    plan.snapshots = api.snapshots(plan, directory, record);
    const fresh = await plan.snapshots.capture('fenced');
    api.assertFourStoreTransition(baseline, fresh);
    record('fresh-original-equality.json', { version: 1, equalOriginal: true, stores: fresh });
    const beforeApi = await plan.snapshots.capture('before-api');
    api.assertFourStoreTransition(baseline, beforeApi);
    plan.phase = 'switching';
    await api.startService(plan, 'api');
    plan.after = await plan.snapshots.capture('after-api');
    api.assertFourStoreTransition(baseline, plan.after, plan.auth);
    record('preservation.json', {
      version: 1,
      baseline,
      after: plan.after,
      allFourStores: true,
      migration: false,
    });
    await api.startService(plan, 'web');
    plan.phase = 'switched';
    await api.health({ ...context, target: 'candidate' });
    context.receipt = {
      version: 1,
      mode: 'app',
      services: targets,
      interruptedServices: interrupted,
      migration: false,
      historyMigration: 'none',
      verified: false,
      healthy: true,
      completedAt: new Date().toISOString(),
    };
    context.publishAttempted = true;
    await api.publish(context);
    await api.release(context);

    return {
      recovered: true,
      audit: options.audit,
      review,
      phase: 'published',
      restartWorker: false,
      replaceGateway: false,
      migrationReplay: false,
      generationVerified: false,
    };
  } catch (error) {
    try {
      record('failure.json', {
        version: 1,
        phase: plan.phase,
        ...(forwardAf1327Diagnostic(error) ?? api.diagnostic(error)),
      });
    } catch {
      /* Leave original evidence, new attempt and operation lock held. */
    }
    throw error;
  }
}
