// Offline only: actual adapter/forward algorithm, fake engine/HTTP, disposable SQLite.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import {
  EXACT_FORWARD_AF1327,
  FORWARD_AF1327_CHILD,
  qualifyForwardAf1327Journal,
} from './deploy-forward-af1327.mjs';
import { parseForwardAf1327, forwardAf1327Main } from './deploy-forward-af1327-cli.mjs';
import { EXACT_FORWARD_432 } from './deploy-forward-432.mjs';
import { createDeployAdapter } from './deploy-adapter.mjs';
import { runDeployment } from './deploy-core.mjs';
import { runIsolatedDocker } from './public-image-stand.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const DB = createRequire(new URL('../server/api/package.json', import.meta.url))('better-sqlite3');
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const read = (path) => JSON.parse(fs.readFileSync(path, 'utf8'));
const targets = ['api', 'web'];
const failure = {
  code: 'READINESS_EXEC_FAILED',
  cause: 'EXIT_NONZERO',
  exitCode: 1,
  signal: null,
  stdoutBytes: 0,
  stderrBytes: 416,
};
const isMutation = (args) =>
  args[0] === 'build' ||
  args[0] === 'create' ||
  (args[0] === 'compose' && args.includes('up')) ||
  (args[0] === 'container' && ['start', 'stop', 'rm'].includes(args[1])) ||
  (['image', 'network', 'volume'].includes(args[0]) && !['inspect', 'ls'].includes(args[1]));
const current = (f) => Object.fromEntries(f.containers().map((c) => [f.role(c), structuredClone(c)]));
const journal = (last = 'READINESS_EXEC_FAILED', tail = []) => {
  const mutations = [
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
  ];
  const codes = [
    ...mutations,
    ...Array(EXACT_FORWARD_AF1327.pendingSeq - mutations.length - 1).fill('PEER_INSPECT_FAILED'),
  ];

  return (
    [
      ...codes.flatMap((code, index) => [
        { seq: index + 1, state: 'submitted', code },
        { seq: index + 1, state: 'settled', exit: 0 },
      ]),
      { seq: EXACT_FORWARD_AF1327.pendingSeq, state: 'submitted', code: last },
      ...tail,
    ]
      .map((row) => JSON.stringify(row))
      .join('\n') + '\n'
  );
};

function fileHashes(directory) {
  const rows = [];
  for (const name of fs.readdirSync(directory).sort()) {
    const path = join(directory, name);
    const stat = fs.lstatSync(path);
    assert.equal(stat.isSymbolicLink(), false, 'fixture evidence is directly owned');

    if (stat.isDirectory()) {
      rows.push(...fileHashes(path).map((row) => ({ ...row, path: name + '/' + row.path })));
    } else {
      rows.push({ path: name, sha256: sha(fs.readFileSync(path)), bytes: stat.size });
    }
  }

  return rows;
}

test('AF1327 selector is distinct from historical432 and pins the current non-timeout incident', () => {
  assert.equal(EXACT_FORWARD_AF1327.audit, 'af1327a8c93fbd10f62c742c7ed2cd5d');
  assert.notEqual(EXACT_FORWARD_AF1327.audit, EXACT_FORWARD_432.audit);
  assert.equal(
    EXACT_FORWARD_AF1327.source,
    'a945e920cf40bb78efda854b55372ebbdd462be869c96abdd158523ca4d48a91',
  );
  assert.equal(
    EXACT_FORWARD_AF1327.backend,
    '666df586fc5bda1065a8d0b987cc33d4176d005a8e87eb7c2ea1431f8fcdc0fb',
  );
  assert.deepEqual(EXACT_FORWARD_AF1327.services, targets);
  assert.deepEqual(EXACT_FORWARD_AF1327.interruptedServices, ['api', 'web', 'worker']);
  assert.equal(EXACT_FORWARD_AF1327.pendingSeq, 980);
  assert.deepEqual(EXACT_FORWARD_AF1327.failure, failure);
  assert.match(EXACT_FORWARD_AF1327.adapter, /^[a-f0-9]{64}$/);
  assert.match(EXACT_FORWARD_AF1327.worker.id, /^[a-f0-9]{64}$/);
  assert.match(EXACT_FORWARD_AF1327.worker.image, /^sha256:[a-f0-9]{64}$/);
  assert.ok(Number.isFinite(Date.parse(EXACT_FORWARD_AF1327.worker.startedAt)));
  assert.deepEqual(EXACT_FORWARD_AF1327.worker, {
    id: 'cc46dff439e7770fd8c7d3d7e9c7c1a2c0d5bd041029edefd7c820ef09d9e390',
    image: 'sha256:8cdd234cf7adb03c9563a16d692bd32bcbe2501da479d38a5f3a1d63fa8e6dc9',
    startedAt: '2026-11-11T02:22:32.595820096Z',
  });
  assert.notEqual(
    EXACT_FORWARD_AF1327.worker.startedAt,
    EXACT_FORWARD_432.worker.startedAt,
    'same worker ID is bound to a distinct process epoch',
  );
  assert.equal(
    Object.hasOwn(EXACT_FORWARD_AF1327, 'gateway'),
    false,
    'unchanged gateway is not a recreated target',
  );
});

test('AF1327 journal admits only its unresolved read-only tail, not gateway recreate or pending mutation', async (t) => {
  const proof = qualifyForwardAf1327Journal(journal());
  assert.equal(proof.pending.code, 'READINESS_EXEC_FAILED');
  assert.equal(proof.pending.readOnly, true);
  assert.equal(proof.pending.settlementUnknown, true);
  assert.equal(proof.sha256, sha(journal()));
  for (const [name, text] of [
    ['pending recreate', journal('SERVICE_RECREATE_FAILED')],
    ['pending resume', journal('SERVICE_RESUME_FAILED')],
    ['pending helper mutation', journal('HELPER_START_FAILED')],
    [
      'fabricated successful settlement',
      journal('READINESS_EXEC_FAILED', [{ seq: EXACT_FORWARD_AF1327.pendingSeq, state: 'settled', exit: 0 }]),
    ],
    [
      'failed settlement',
      journal('READINESS_EXEC_FAILED', [{ seq: EXACT_FORWARD_AF1327.pendingSeq, state: 'settled', exit: 1 }]),
    ],
    [
      'historical gateway-recreate prefix',
      journal().replace('HELPER_REMOVE_FAILED', 'SERVICE_RECREATE_FAILED'),
    ],
    ['sequence gap', journal().replace('"seq":2', '"seq":99')],
    ['missing final newline', journal().slice(0, -1)],
    ['empty journal', ''],
  ]) {
    await t.test(name, () => assert.throws(() => qualifyForwardAf1327Journal(text)));
  }
});

test('AF1327 CLI is inert by default, exact, acknowledgement-bound and diagnostic-sanitized', async () => {
  assert.deepEqual(parseForwardAf1327([]), { help: true });
  assert.deepEqual(parseForwardAf1327(['--help']), { help: true });
  assert.equal(parseForwardAf1327(['check', '--audit', EXACT_FORWARD_AF1327.audit]).apply, false);
  assert.deepEqual(
    parseForwardAf1327([
      'continue',
      '--audit',
      EXACT_FORWARD_AF1327.audit,
      '--review',
      'a'.repeat(64),
      '--ack-forward-only',
    ]),
    { apply: true, audit: EXACT_FORWARD_AF1327.audit, review: 'a'.repeat(64), ackForwardOnly: true },
  );
  for (const argv of [
    ['check'],
    ['check', '--audit', EXACT_FORWARD_432.audit],
    ['check', '--audit', 'b'.repeat(32)],
    ['continue', '--audit', EXACT_FORWARD_AF1327.audit],
    ['continue', '--audit', EXACT_FORWARD_AF1327.audit, '--review', 'a'.repeat(64)],
    ['continue', '--audit', EXACT_FORWARD_AF1327.audit, '--review', 'A'.repeat(64), '--ack-forward-only'],
    ['check', '--audit', EXACT_FORWARD_AF1327.audit, '--review', 'a'.repeat(64)],
    ['check', '--audit', EXACT_FORWARD_AF1327.audit, '--ack-forward-only'],
    ['check', '--audit', EXACT_FORWARD_AF1327.audit, '--audit', EXACT_FORWARD_AF1327.audit],
    ['check', '--audit', EXACT_FORWARD_AF1327.audit, '--apply'],
  ]) {
    assert.throws(() => parseForwardAf1327(argv));
  }
  const logs = [];
  const log = (message) => logs.push(message);
  assert.equal(
    await forwardAf1327Main([], { factory: () => assert.fail('help must not open current state'), log }),
    0,
  );
  assert.equal(
    await forwardAf1327Main(['check'], {
      factory: () => assert.fail('usage must not open current state'),
      log,
    }),
    1,
  );
  let received;
  assert.equal(
    await forwardAf1327Main(['check', '--audit', EXACT_FORWARD_AF1327.audit], {
      factory: () => ({
        exactForwardAf1327: (options) => {
          received = options;

          return { eligible: true, lifecycle: false };
        },
      }),
      log,
    }),
    0,
  );
  assert.deepEqual(received, { apply: false, audit: EXACT_FORWARD_AF1327.audit });
  assert.equal(
    await forwardAf1327Main(['check', '--audit', EXACT_FORWARD_AF1327.audit], {
      factory: () => ({
        exactForwardAf1327: () => {
          throw Error('PRIVATE_FAKE_ENGINE_DIAGNOSTIC');
        },
      }),
      log,
    }),
    1,
  );
  assert.equal(logs.join('\n').includes('PRIVATE_FAKE_ENGINE_DIAGNOSTIC'), false);
  const held = JSON.parse(logs.at(-1));
  assert.equal(held.hold, true);
  assert.equal(held.retry, false);
});

// Extend only a disposable TEST fixture's return shape, exactly as the432 test.
// Production algorithm/predicates are never mocked, rewritten or substituted.
let fixtureModule;
async function fixtureLibrary() {
  if (fixtureModule) {
    return fixtureModule;
  }

  const url = new URL('./moduleapi-slot-transition-fixture.mjs', import.meta.url);
  let code = fs.readFileSync(url, 'utf8');
  assert.equal(code.split('return {adapter,operationNonces,publicRun').length, 2);
  code = code.replace(
    'return {adapter,operationNonces,publicRun',
    'return {transport,adapter,operationNonces,publicRun',
  );
  const boundary = code.indexOf('const ROOT =');
  assert.ok(boundary > 0);
  code =
    code
      .slice(0, boundary)
      .replace(/from '(\.\/[^']+)'/g, (_, path) => 'from ' + JSON.stringify(new URL(path, url).href)) +
    code.slice(boundary);
  code = code.replace(
    'const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));',
    'const ROOT = ' + JSON.stringify(ROOT) + ';',
  );
  const directory = fs.mkdtempSync(join(tmpdir(), 'forward-af1327-fixture-library-'));
  after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, 'fixture.mjs');
  fs.writeFileSync(path, code);
  fixtureModule = await import(pathToFileURL(path).href);

  return fixtureModule;
}

async function incident(t) {
  const { adapterFixture } = await fixtureLibrary();
  const controls = {
    afterApiDrift: false,
    blockReady: false,
    drifted: false,
    original: null,
    published: null,
  };
  const f = await adapterFixture(t, {
    tamper({ phase, paths }) {
      if (controls.afterApiDrift && phase === 'after-api') {
        assert.equal(controls.drifted, false);
        const db = new DB(paths.quota);
        try {
          db.exec('CREATE TABLE synthetic_after_api_drift(value INTEGER)');
        } finally {
          db.close();
        }
        controls.drifted = true;
      }
    },
  });
  // Establish genuine published v7/custody through production rollout, not forged receipts.
  const first = await runDeployment(f.adapter, {
    mode: 'app',
    services: ['api', 'web', 'openai-egress'],
    apply: true,
  });
  assert.equal(first.ok, true, JSON.stringify({ first, diagnostics: f.diagnostics }));
  assert.equal(f.locked(), false);
  assert.equal(read(join(f.stand, 'llm-profile.json')).version, 7);
  f.verifyStores();
  const parent = join(f.stand, 'deploy-adapter-v1');
  const firstAudits = fs.readdirSync(parent);
  assert.equal(firstAudits.length, 1);
  const firstReceipt = join(parent, firstAudits[0], 'complete.json');
  const firstBytes = fs.readFileSync(firstReceipt);
  const before = current(f);
  const initialOffset = f.events.length;
  let injected = 0;
  let failedOriginal = false;
  let processWrapper = runIsolatedDocker;
  const trace = [];
  const run = async (args, options) => {
    const worker = f.containers().find((c) => f.role(c) === 'worker');
    const workerReady =
      args[0] === 'container' &&
      args[1] === 'exec' &&
      args[2] === worker.Id &&
      args.includes('--input-type=module');

    if (
      workerReady &&
      ((!failedOriginal && f.events.slice(initialOffset).includes('start:worker')) || controls.blockReady)
    ) {
      injected++;
      failedOriginal = true;
      trace.push('ready:worker:failed');

      return processWrapper(args, options, (executable, argv, _execution, callback) => {
        assert.equal(executable, 'docker');
        assert.deepEqual(argv, args);
        callback(Object.assign(Error('synthetic readiness failure'), { code: 1 }), '', 'x'.repeat(416));
      });
    }

    if (controls.original && args[0] === 'compose' && args.includes('up') && targets.includes(args.at(-1))) {
      const child = join(controls.original, FORWARD_AF1327_CHILD);
      assert.equal(f.locked(), true, 'owned lock must remain held through both candidate starts');
      assert.equal(
        fs.existsSync(join(controls.original, 'complete.json')),
        false,
        'completion cannot precede candidate starts',
      );
      assert.deepEqual(
        fs.readFileSync(join(f.stand, 'compose.images.json')),
        controls.published,
        'pins cannot publish before web',
      );
      assert.equal(read(join(child, 'fresh-original-equality.json')).equalOriginal, true);
      assert.equal(fs.existsSync(join(child, 'snapshot-before-api.json')), true);

      if (args.at(-1) === 'web') {
        assert.equal(fs.existsSync(join(child, 'snapshot-after-api.json')), true);
        assert.equal(
          read(join(child, 'preservation.json')).allFourStores,
          true,
          'preservation is durable BEFORE web dispatch',
        );
      }
    }

    trace.push({ args: [...args] });
    const result = await f.transport(args, options);

    if (workerReady) {
      trace.push('ready:worker:passed');
    }

    return result;
  };
  const make = (Factory) =>
    Factory({
      root: f.root,
      home: f.home,
      run,
      Database: DB,
      checkSource: async () => ({ typescript: true, bundle: true, moduleapi: true }),
      http: async (url) => {
        assert.equal(new URL(url).origin, 'http://127.0.0.1:8081');

        return { status: new URL(url).pathname === '/' ? 200 : 401, body: { cancel: async () => {} } };
      },
    });
  const failed = await runDeployment(make(createDeployAdapter), {
    mode: 'app',
    services: targets,
    apply: true,
  });
  assert.equal(injected, 1);
  assert.equal(failed.ok, false);
  assert.equal(failed.phase, 'switchServices');
  assert.equal(failed.lock, 'retained');
  assert.equal(f.locked(), true);
  const audits = fs.readdirSync(parent).filter((name) => !firstAudits.includes(name));
  assert.equal(audits.length, 1);
  const audit = audits[0];
  const original = join(parent, audit);
  const intent = read(join(original, 'intent.json'));
  assert.deepEqual(intent.services, targets);
  assert.deepEqual(read(join(original, 'failure-switchservices.json')), failure);
  assert.deepEqual(read(join(original, 'recovery.json')).interruptedServices, ['api', 'web', 'worker']);
  assert.deepEqual(Object.keys(read(join(original, 'built.json')).candidates).sort(), targets);
  assert.deepEqual(current(f)['openai-egress'], before['openai-egress']);
  assert.deepEqual(
    f.events
      .slice(initialOffset)
      .filter((event) => event.startsWith('build:'))
      .sort(),
    ['build:api', 'build:web'],
  );
  assert.deepEqual(
    f.events.slice(initialOffset).filter((event) => event.startsWith('up:')),
    [],
  );
  assert.equal(
    f.events.slice(initialOffset).some((event) => /(?:build|stop|start|up):openai-egress/.test(event)),
    false,
  );
  assert.equal(fs.existsSync(join(original, 'start-api-submission.json')), false);
  assert.equal(fs.existsSync(join(original, 'start-web-submission.json')), false);
  const worker = read(join(original, 'start-worker-complete.json'));
  const originalJournalRows = fs
    .readFileSync(join(original, 'engine.jsonl'), 'utf8')
    .trimEnd()
    .split('\n')
    .map((line) => JSON.parse(line));
  assert.deepEqual(originalJournalRows.at(-1), {
    seq: originalJournalRows.at(-1).seq,
    state: 'submitted',
    code: 'READINESS_EXEC_FAILED',
  });
  // Exact per-incident constants only: nonce, source/adapter/backend, observed sequence and worker epoch.
  const contract = {
    ...EXACT_FORWARD_AF1327,
    audit,
    source: intent.source,
    adapter: intent.adapter,
    backend: intent.backendSource,
    pendingSeq: originalJournalRows.at(-1).seq,
    worker: { id: worker.id, image: worker.image, startedAt: worker.startedAt },
  };
  controls.original = original;
  controls.published = fs.readFileSync(join(f.stand, 'compose.images.json'));
  const modulePath = join(f.root, 'scripts/deploy-forward-af1327.mjs');
  const code = fs.readFileSync(modulePath, 'utf8');
  const start = code.indexOf('export const EXACT_FORWARD_AF1327 = Object.freeze(');
  const end = code.indexOf('\nexport const FORWARD_AF1327_CHILD', start);
  assert.ok(start >= 0 && end > start, 'only the exported constant block may be rebound');
  fs.writeFileSync(
    modulePath,
    code.slice(0, start) +
      'export const EXACT_FORWARD_AF1327 = Object.freeze(' +
      JSON.stringify(contract) +
      ');' +
      code.slice(end),
  );
  const rebound = fs.readFileSync(modulePath, 'utf8');
  assert.equal(
    rebound.slice(rebound.indexOf('\nexport const FORWARD_AF1327_CHILD')),
    code.slice(end),
    'every predicate remains byte-identical',
  );
  const copied = await import(
    pathToFileURL(join(f.root, 'scripts/deploy-adapter.mjs')).href + '?fixture=' + audit
  );
  // Preserve the production wrapper's nominal failure/WeakMap identity in this copied module graph.
  processWrapper = (await import(pathToFileURL(join(f.root, 'scripts/public-image-stand.mjs')).href))
    .runIsolatedDocker;
  f.releaseSupervisor();

  return {
    f,
    audit,
    original,
    make: () => make(copied.createDeployAdapter),
    controls,
    trace,
    firstReceipt,
    firstBytes,
    journalBytes: fs.readFileSync(join(original, 'engine.jsonl')),
    failureBytes: fs.readFileSync(join(original, 'failure-switchservices.json')),
  };
}

test(
  'actual AF1327 continuation: worker-ready → fresh equality → API → after equality → webLAST → publication and owned-lock archive',
  { timeout: 180000 },
  async (t) => {
    const s = await incident(t);
    const { f, audit, original, make, trace } = s;
    const offset = f.events.length;
    const traceOffset = trace.length;
    const peers = current(f);
    const originals = fileHashes(original);
    const published = fs.readFileSync(join(f.stand, 'compose.images.json'));
    const jwt = fs.readFileSync(join(f.stand, 'scan-jwt'));
    const lockBefore = fs.lstatSync(join(f.stand, '.operation.lock'));
    const plan = await make().exactForwardAf1327({ audit, apply: false });
    assert.equal(plan.eligible, true);
    assert.equal(plan.lifecycle, false);
    assert.equal(plan.restartWorker, false);
    assert.equal(plan.replaceGateway, false);
    assert.match(plan.review, /^[a-f0-9]{64}$/);
    assert.equal(f.events.length, offset, 'check performs no lifecycle');
    assert.equal(
      trace.slice(traceOffset).some((item) => typeof item === 'object' && isMutation(item.args)),
      false,
    );
    assert.deepEqual(fs.readFileSync(join(f.stand, 'compose.images.json')), published);
    assert.deepEqual(fileHashes(original), originals, 'check writes no incident evidence');
    f.acquireSupervisor();
    const result = await make().exactForwardAf1327({
      audit,
      apply: true,
      review: plan.review,
      ackForwardOnly: true,
    });
    assert.equal(result.recovered, true);
    assert.equal(result.phase, 'published');
    assert.equal(result.restartWorker, false);
    assert.equal(result.replaceGateway, false);
    assert.equal(result.migrationReplay, false);
    assert.equal(f.locked(), false);
    const child = join(original, FORWARD_AF1327_CHILD);
    assert.equal(read(join(child, 'ready-worker.json')).ready, true);
    assert.equal(read(join(child, 'ready-worker.json')).restarted, false);
    assert.equal(read(join(child, 'fresh-original-equality.json')).equalOriginal, true);
    assert.equal(read(join(child, 'preservation.json')).allFourStores, true);
    assert.equal(read(join(child, 'preservation.json')).migration, false);
    const events = f.events.slice(offset);
    assert.deepEqual(
      events.filter((event) => event.startsWith('up:')),
      ['up:api', 'up:web'],
    );
    assert.deepEqual(
      events.filter((event) => event.startsWith('snapshot:')),
      ['snapshot:fenced', 'snapshot:before-api', 'snapshot:after-api'],
    );
    assert.ok(events.indexOf('snapshot:before-api') < events.indexOf('up:api'));
    assert.ok(events.indexOf('up:api') < events.indexOf('snapshot:after-api'));
    assert.ok(events.indexOf('snapshot:after-api') < events.indexOf('up:web'));
    assert.equal(
      events.some(
        (event) =>
          event.startsWith('build:') ||
          event.startsWith('migration:') ||
          (event.startsWith('stop:') && event !== 'stop:helper') ||
          event === 'start:worker',
      ),
      false,
    );
    const freshTrace = trace.slice(traceOffset);
    const workerReadyIndex = freshTrace.indexOf('ready:worker:passed');
    const firstHelperIndex = freshTrace.findIndex(
      (item) => typeof item === 'object' && item.args[0] === 'create',
    );
    assert.ok(
      workerReadyIndex >= 0 && workerReadyIndex < firstHelperIndex,
      'fresh export cannot precede genuine worker readiness',
    );
    const after = current(f);
    for (const name of Object.keys(peers).filter((name) => !targets.includes(name))) {
      assert.deepEqual(after[name], peers[name], name + ' never restarted/replaced');
    }
    assert.notEqual(after.api.Id, peers.api.Id);
    assert.notEqual(after.web.Id, peers.web.Id);
    f.verifyStores();
    assert.deepEqual(fs.readFileSync(join(f.stand, 'scan-jwt')), jwt);
    assert.deepEqual(fs.readFileSync(join(original, 'engine.jsonl')), s.journalBytes);
    assert.deepEqual(fs.readFileSync(join(original, 'failure-switchservices.json')), s.failureBytes);
    for (const row of originals) {
      assert.equal(
        sha(fs.readFileSync(join(original, row.path))),
        row.sha256,
        row.path + ' original bytes preserved',
      );
    }
    const complete = read(join(original, 'complete.json'));
    assert.equal(complete.outcome, 'published');
    assert.equal(complete.nonce, audit);
    assert.deepEqual(complete.referenceCustody.old.map((row) => row.name).sort(), targets);
    assert.deepEqual(complete.referenceCustody.candidates.map((row) => row.name).sort(), targets);
    assert.equal(complete.borrowedReferences.length, 2);
    for (const row of complete.referenceCustody.old) {
      assert.ok(f.images.get(row.image).RepoTags.includes(row.tag));
    }
    const pins = f.pins();
    for (const name of targets) {
      assert.equal(pins.services[name].image, after[name].Image);
    }
    assert.equal(pins.services['openai-egress'].image, peers['openai-egress'].Image);
    const archivedLock = fs.lstatSync(join(original, 'operation.lock'));
    assert.deepEqual([archivedLock.dev, archivedLock.ino], [lockBefore.dev, lockBefore.ino]);
    assert.deepEqual(read(join(original, 'operation.lock/deploy-adapter-owner.json')), {
      version: 2,
      nonce: audit,
      kind: 'preserving-deployment',
    });
    assert.deepEqual(fs.readFileSync(s.firstReceipt), s.firstBytes, 'prior successful rollout is immutable');
    assert.equal(read(join(f.stand, 'llm-profile.json')).version, 7);
    const replayOffset = f.events.length;
    await assert.rejects(
      make().exactForwardAf1327({ audit, apply: true, review: plan.review, ackForwardOnly: true }),
    );
    assert.equal(f.events.length, replayOffset, 'published attempt is not replayable');
  },
);

test(
  'actual AF1327 admission refuses wrong token/nonce/prefix/epoch/source/JWT and pending mutation before adoption',
  { timeout: 180000 },
  async (t) => {
    const s = await incident(t);
    const { f, original, audit, make } = s;
    const plan = await make().exactForwardAf1327({ audit, apply: false });
    f.acquireSupervisor();
    const offset = f.events.length;
    const assertHeld = async (options, pattern) => {
      await assert.rejects(make().exactForwardAf1327(options), pattern);
      assert.equal(f.events.length, offset, 'no new lifecycle for refused authority');
      assert.equal(f.locked(), true);
      assert.equal(fs.existsSync(join(original, FORWARD_AF1327_CHILD)), false);
      assert.equal(fs.existsSync(join(original, 'complete.json')), false);
    };
    await t.test('wrong review token', () =>
      assertHeld(
        { audit, apply: true, review: '0'.repeat(64), ackForwardOnly: true },
        /FORWARD_REVIEW_MISMATCH/,
      ),
    );
    await t.test('wrong nonce', () =>
      assertHeld({ audit: EXACT_FORWARD_432.audit, apply: false }, /FORWARD_EXACT_ARGUMENTS/),
    );
    await t.test('missing acknowledgement', () =>
      assertHeld({ audit, apply: true, review: plan.review }, /FORWARD_EXACT_ARGUMENTS/),
    );
    await t.test('observational check refuses an occupied supervisor', () =>
      assertHeld({ audit, apply: false }, /DEPLOY_SUPERVISOR_REQUIRED/),
    );
    // check observes a FREE OS lease; the independent retained operation lock stays owned/held.
    f.releaseSupervisor();
    assert.equal(f.locked(), true);
    await t.test('forbidden API submission prefix', async () => {
      const path = join(original, 'start-api-submission.json');
      fs.writeFileSync(path, '{}', { mode: 0o600 });
      try {
        await assertHeld({ audit, apply: false }, /FORWARD_EXACT_PREFIX/);
      } finally {
        fs.unlinkSync(path);
      }
    });
    await t.test(
      'failure diagnostic is exact, not the historical timeout or a different stderr bound',
      async () => {
        const path = join(original, 'failure-switchservices.json');
        const bytes = fs.readFileSync(path);
        for (const changed of [
          { ...failure, stderrBytes: 415 },
          { ...failure, cause: 'TIMEOUT', exitCode: null, signal: 'SIGKILL', stderrBytes: 0 },
        ]) {
          fs.writeFileSync(path, JSON.stringify(changed));
          try {
            await assertHeld({ audit, apply: false }, /FORWARD_EXACT_FAILURE/);
          } finally {
            fs.writeFileSync(path, bytes);
          }
        }
      },
    );
    await t.test('worker process epoch', async () => {
      const worker = f.containers().find((c) => f.role(c) === 'worker');
      const epoch = worker.State.StartedAt;
      worker.State.StartedAt = '2026-01-01T00:00:00Z';
      try {
        await assertHeld({ audit, apply: false }, /FORWARD_PEER_EPOCH/);
      } finally {
        worker.State.StartedAt = epoch;
      }
    });
    for (const [name, key] of [
      ['wrong original source', 'source'],
      ['wrong original adapter', 'adapter'],
    ]) {
      await t.test(name, async () => {
        const path = join(original, 'intent.json');
        const bytes = fs.readFileSync(path);
        fs.writeFileSync(path, JSON.stringify({ ...JSON.parse(bytes), [key]: 'f'.repeat(64) }));
        try {
          await assertHeld({ audit, apply: false }, /FORWARD_ORIGINAL_SOURCE/);
        } finally {
          fs.writeFileSync(path, bytes);
        }
      });
    }
    await t.test('current captured source bytes', async () => {
      const path = join(f.root, 'index.html');
      const bytes = fs.readFileSync(path);
      fs.appendFileSync(path, '\n<!-- synthetic source drift -->\n');
      try {
        await assertHeld({ audit, apply: false }, /FORWARD_PUBLIC_SOURCE_CHANGED/);
      } finally {
        fs.writeFileSync(path, bytes);
      }
    });
    await t.test('JWT binding', async () => {
      const path = join(f.stand, 'scan-jwt');
      const bytes = fs.readFileSync(path);
      const changed = bytes.toString() === 'ab'.repeat(48) ? 'cd'.repeat(48) : 'ab'.repeat(48);
      fs.writeFileSync(path, changed);
      try {
        await assertHeld({ audit, apply: false }, /FORWARD_JWT_BINDING/);
      } finally {
        fs.writeFileSync(path, bytes);
      }
    });
    await t.test('actual journal pending tail changed to mutation', async () => {
      const path = join(original, 'engine.jsonl');
      const bytes = fs.readFileSync(path);
      const rows = bytes
        .toString()
        .trimEnd()
        .split('\n')
        .map((line) => JSON.parse(line));
      assert.equal(rows.at(-1).code, 'READINESS_EXEC_FAILED');
      rows.at(-1).code = 'SERVICE_RECREATE_FAILED';
      fs.writeFileSync(path, rows.map((row) => JSON.stringify(row)).join('\n') + '\n');
      try {
        await assertHeld({ audit, apply: false }, /FORWARD_JOURNAL_NOT_READONLY/);
      } finally {
        fs.writeFileSync(path, bytes);
      }
    });
    assert.deepEqual(fs.readFileSync(join(original, 'engine.jsonl')), s.journalBytes);
    assert.deepEqual(fs.readFileSync(join(original, 'failure-switchservices.json')), s.failureBytes);
    f.verifyStores();
  },
);

test(
  'actual AF1327 fresh quota drift retains HOLD and original failure before candidate API/web',
  { timeout: 180000 },
  async (t) => {
    const s = await incident(t);
    const { f, original, audit, make } = s;
    const plan = await make().exactForwardAf1327({ audit, apply: false });
    const db = new DB(f.paths.quota);
    try {
      db.exec('CREATE TABLE synthetic_fresh_drift(value INTEGER)');
    } finally {
      db.close();
    }
    const offset = f.events.length;
    const published = fs.readFileSync(join(f.stand, 'compose.images.json'));
    f.acquireSupervisor();
    await assert.rejects(
      make().exactForwardAf1327({ audit, apply: true, review: plan.review, ackForwardOnly: true }),
    );
    assert.equal(
      f.events.slice(offset).some((event) => event.startsWith('up:')),
      false,
    );
    assert.equal(f.locked(), true);
    assert.equal(fs.existsSync(join(original, 'complete.json')), false);
    assert.equal(read(join(original, FORWARD_AF1327_CHILD, 'failure.json')).code, 'STORE_MISMATCH');
    assert.equal(read(join(original, FORWARD_AF1327_CHILD, 'ready-worker.json')).ready, true);
    assert.equal(fs.existsSync(join(original, FORWARD_AF1327_CHILD, 'snapshot-fenced.json')), true);
    assert.equal(fs.existsSync(join(original, FORWARD_AF1327_CHILD, 'fresh-original-equality.json')), false);
    assert.deepEqual(fs.readFileSync(join(original, 'engine.jsonl')), s.journalBytes);
    assert.deepEqual(fs.readFileSync(join(original, 'failure-switchservices.json')), s.failureBytes);
    assert.deepEqual(fs.readFileSync(join(f.stand, 'compose.images.json')), published);
  },
);

test(
  'actual AF1327 still-failing worker readiness cannot export fresh stores, start API or publish',
  { timeout: 180000 },
  async (t) => {
    const s = await incident(t);
    const { f, original, audit, make, controls } = s;
    const plan = await make().exactForwardAf1327({ audit, apply: false });
    controls.blockReady = true;
    const offset = f.events.length;
    f.acquireSupervisor();
    await assert.rejects(
      make().exactForwardAf1327({ audit, apply: true, review: plan.review, ackForwardOnly: true }),
    );
    assert.deepEqual(f.events.slice(offset), [], 'readiness must precede every helper and service mutation');
    assert.equal(fs.existsSync(join(original, FORWARD_AF1327_CHILD, 'ready-worker.json')), false);
    assert.equal(fs.existsSync(join(original, FORWARD_AF1327_CHILD, 'fresh-original-equality.json')), false);
    const held = read(join(original, FORWARD_AF1327_CHILD, 'failure.json'));
    for (const [key, value] of Object.entries(failure)) {
      assert.equal(held[key], value, 'finite worker readiness diagnostic: ' + key);
    }
    assert.equal(fs.existsSync(join(original, 'complete.json')), false);
    assert.equal(f.locked(), true);
    assert.deepEqual(fs.readFileSync(join(original, 'engine.jsonl')), s.journalBytes);
    assert.deepEqual(fs.readFileSync(join(original, 'failure-switchservices.json')), s.failureBytes);
    f.verifyStores();
  },
);

test(
  'actual AF1327 after-API store drift prevents web/publication and never compensates with stale databases',
  { timeout: 180000 },
  async (t) => {
    const s = await incident(t);
    const { f, original, audit, make, controls } = s;
    const plan = await make().exactForwardAf1327({ audit, apply: false });
    controls.afterApiDrift = true;
    const offset = f.events.length;
    const published = fs.readFileSync(join(f.stand, 'compose.images.json'));
    f.acquireSupervisor();
    await assert.rejects(
      make().exactForwardAf1327({ audit, apply: true, review: plan.review, ackForwardOnly: true }),
    );
    assert.equal(controls.drifted, true, 'the test actually reaches and changes after-API live state');
    assert.equal(read(join(original, FORWARD_AF1327_CHILD, 'failure.json')).code, 'STORE_MISMATCH');
    assert.equal(fs.existsSync(join(original, FORWARD_AF1327_CHILD, 'snapshot-after-api.json')), true);
    assert.equal(fs.existsSync(join(original, FORWARD_AF1327_CHILD, 'preservation.json')), false);
    assert.equal(fs.existsSync(join(original, FORWARD_AF1327_CHILD, 'start-web-submission.json')), false);
    assert.deepEqual(
      f.events.slice(offset).filter((event) => event.startsWith('up:')),
      ['up:api'],
    );
    assert.equal(f.locked(), true);
    assert.equal(fs.existsSync(join(original, 'complete.json')), false);
    assert.deepEqual(fs.readFileSync(join(f.stand, 'compose.images.json')), published);
    assert.deepEqual(fs.readFileSync(join(original, 'engine.jsonl')), s.journalBytes);
    assert.deepEqual(fs.readFileSync(join(original, 'failure-switchservices.json')), s.failureBytes);
    const db = new DB(f.paths.quota, { readonly: true });
    try {
      assert.equal(
        db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name='synthetic_after_api_drift'").get().n,
        1,
        'no stale DB rollback',
      );
    } finally {
      db.close();
    }
  },
);
