// ONE offline normal-adapter qualification. No real Docker/HTTP/provider/state.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import fsDefault from 'node:fs';
import * as cp from 'node:child_process';
import cpDefault from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';
import { runDeployment } from './deploy-core.mjs';
import {
  PUBLIC_LLM_RESERVATION_BACKUP_PROGRAM,
  PUBLIC_LLM_EXPORT_PROGRAM,
  reservationLlmFingerprint,
  capturePublicLlmSource,
  publicAuthSchema,
  sealedSnapshotDatabase,
} from './public-llm-stand.mjs';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const OUT = join(ROOT, 'test-results/completion20261113-normal-adapter-actual-size');
const DB = createRequire(join(ROOT, 'server/api/package.json'))('better-sqlite3');
const PHASES = ['fenced', 'before-api', 'after-api'];
const BYTES = { auth: 118784, ledger: 100401152, history: 618496, quota: 172032 };
const KEEPER = "process.on('SIGTERM',()=>process.exit(0));setTimeout(()=>process.exit(73),300000);";
const hash = (b) => createHash('sha256').update(b).digest('hex');
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const role = (c) => c.Config?.Labels?.['com.docker.compose.service'];
function digestFile(path) {
  const fd = fs.openSync(path, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW),
    h = createHash('sha256'),
    b = Buffer.alloc(65536);
  try {
    let n;
    while ((n = fs.readSync(fd, b, 0, b.length, null))) {
      h.update(b.subarray(0, n));
    }
  } finally {
    fs.closeSync(fd);
  }

  return h.digest('hex');
}

function pad(path, bytes) {
  const db = new DB(path);
  try {
    db.pragma('journal_mode=DELETE');
    db.pragma('synchronous=FULL');
    db.exec('CREATE TABLE normal_adapter_qualification_padding(value BLOB NOT NULL)');
    const insert = db.prepare('INSERT INTO normal_adapter_qualification_padding VALUES(zeroblob(?))');
    db.transaction(() => {
      let count = 0;
      while (db.pragma('page_count', { simple: true }) * 4096 < bytes) {
        assert(++count < 30000);
        db.exec('SAVEPOINT padding');
        insert.run(3500);
        const size = db.pragma('page_count', { simple: true }) * 4096;

        if (size > bytes) {
          db.exec('ROLLBACK TO padding');
          insert.run(500);
        }

        db.exec('RELEASE padding');
        assert(db.pragma('page_count', { simple: true }) * 4096 <= bytes);
      }
    })();
    assert.equal(db.pragma('page_count', { simple: true }) * 4096, bytes);
    assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
    assert.equal(db.pragma('foreign_key_check').length, 0);
  } finally {
    db.close();
  }
  fs.chmodSync(path, 0o600);
  const fd = fs.openSync(path, 'r');
  try {
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  assert.equal(fs.statSync(path).size, bytes);
}

function fixtureCopy() {
  const sourcePath = join(ROOT, 'scripts/moduleapi-slot-transition-fixture.mjs'),
    original = fs.readFileSync(sourcePath, 'utf8');
  let source = original;
  const replace = (before, after) => {
    assert.equal(source.split(before).length, 2, 'exact test-seam edit must be unique');
    source = source.replace(before, after);
  };
  replace(
    'qualificationHook = null }',
    'qualificationHook = null, qualificationNow = ()=>performance.now(), nativeStart = null, runWrapper = (args,options,next)=>next(args,options) }',
  );
  const old =
    "          const program=h.program.replaceAll('/auth/',join(data,'auth')+'/').replaceAll(\"'/auth'\",JSON.stringify(join(data,'auth'))).replaceAll('/data/',join(data,'data')+'/').replaceAll('/backup',h.backup).replace(\"process.on('SIGTERM',()=>process.exit(0));\",'').replace('setTimeout(()=>process.exit(73),300000);','');\n          if(h.purpose==='backup')tamper?.({phase:c.Name.match(/-(fenced|post-migration|before-api|after-api)$/)?.[1],paths,DB});\n          child(root,program,{});";
  replace(
    old,
    "          assert.equal(h.purpose,'backup');assert.equal(typeof nativeStart,'function');\n          await nativeStart({program:h.program,backup:h.backup,paths,root,id:c.Id,phase:c.Name.match(/-(fenced|before-api|after-api)$/)?.[1]});",
  );
  replace(
    'run:transport,now:()=>{clockHook?.();return performance.now();}',
    'run:(args,options)=>runWrapper(args,options,transport),now:()=>{clockHook?.();return qualificationNow();}',
  );
  replace(
    'const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));',
    'const ROOT = ' + JSON.stringify(ROOT) + ';',
  );
  // Rewrite only actual top-level import literals, never imports inside native
  // constructor program strings. All production imports target current source.
  const ast = ts.createSourceFile(sourcePath, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS),
    edits = [];
  for (const node of ast.statements) {
    if (ts.isImportDeclaration(node) && node.moduleSpecifier.text.startsWith('.')) {
      edits.push({
        start: node.moduleSpecifier.getStart(ast),
        end: node.moduleSpecifier.getEnd(),
        text: JSON.stringify(pathToFileURL(join(ROOT, 'scripts', node.moduleSpecifier.text)).href),
      });
    }
  }
  for (const edit of edits.reverse()) {
    source = source.slice(0, edit.start) + edit.text + source.slice(edit.end);
  }
  assert(source.includes('await nativeStart('));
  assert(!source.includes(".replace('setTimeout(()=>process.exit(73),300000);','')"));
  const suffix = hash(source).slice(0, 12),
    path = join(OUT, 'native-fixture-' + suffix + '.mjs');
  assert(!fs.existsSync(path));
  fs.writeFileSync(path, source, { mode: 0o600 });
  fs.writeFileSync(
    join(OUT, 'fixture-seams-' + suffix + '.json'),
    JSON.stringify(
      {
        base: 'scripts/moduleapi-slot-transition-fixture.mjs',
        baseSha256: hash(original),
        generatedSha256: hash(source),
        edits: [
          'new test-only nativeStart/transport/clock parameters',
          'replace stripped synchronous helper child with intact async native producer',
          'wire test transport/clock',
          'fixed repository ROOT and AST top-level import URLs',
        ],
        productionPredicatesChanged: false,
        keeperDeleted: false,
      },
      null,
      2,
    ) + '\n',
  );

  return path;
}

test(
  'NORMAL actual-size native three-phase snapshots: 309 export RPC/phase, unchanged keeper300s, full lifetime <270s at modeled200ms/RPC',
  { timeout: 275000 },
  async (t) => {
    assert.equal(PUBLIC_LLM_RESERVATION_BACKUP_PROGRAM.split(KEEPER).length, 2);
    const source = capturePublicLlmSource(ROOT, { moduleapi: true }),
      sourceFiles = source.manifest.files
        .map((f) => ({ path: f.path, digest: f.digest }))
        .sort((a, b) => a.path.localeCompare(b.path));
    const productionFiles = [
      'deploy-adapter.mjs',
      'deploy-adapter-stores.mjs',
      'deploy-core.mjs',
      'public-llm-stand.mjs',
      'public-current-backup-transfer.mjs',
      'public-image-stand.mjs',
      'deploy-authority.mjs',
      'deploy-supervisor.mjs',
      'deploy-reference-custody.mjs',
      'deploy-history-leaf.mjs',
    ];
    const productionHashes = Object.fromEntries(
      productionFiles.map((n) => ['scripts/' + n, digestFile(join(ROOT, 'scripts', n))]),
    );
    const networkGuard = join(ROOT, 'test-results/completion20261111-cve-refresh-schema5/network-guard.mjs');
    // Constructors remain the real production constructors; inject ONLY the test's
    // network denial into their otherwise isolated child environments.
    const originalSpawnSync = cpDefault.spawnSync;
    const spawnMock = t.mock.method(cpDefault, 'spawnSync', (exe, args, options) =>
      originalSpawnSync(
        exe,
        args,
        exe === process.execPath
          ? {
              ...options,
              env: { ...options.env, NODE_OPTIONS: '--import=' + networkGuard, FULL_UI_EVIDENCE_DIR: OUT },
            }
          : options,
      ),
    );
    syncBuiltinESMExports();
    t.after(() => {
      spawnMock.mock.restore();
      syncBuiltinESMExports();
    });
    let latency = 0,
      f,
      active = null;
    const calls = [],
      captures = [],
      children = new Set(),
      nativeById = new Map();
    const actualStart = performance.now();
    const now = () => performance.now() + latency;
    const finish = () => {
      if (!active || !f) {
        return;
      }

      const nonce = f.operationNonces[0];

      if (!nonce) {
        return;
      }

      const complete = join(f.stand, 'deploy-adapter-v1', nonce, 'helper-' + active.phase + '-complete.json');

      if (!fs.existsSync(complete)) {
        return;
      }

      assert.deepEqual(read(complete), { id: active.id, exit: 0, removed: true, namespaceVerified: true });
      const ended = performance.now();
      active.wallMs = ended - active.wallStarted;
      active.rpcCount = calls.length - active.firstCall;
      active.simulatedRpcMs = active.rpcCount * 200;
      active.elapsedMs = ended + latency - active.started;
      active.cpuMicros = process.cpuUsage(active.cpuStarted);
      active.teardownComplete = true;
      assert(
        active.elapsedMs < 270000,
        active.phase + ' entire create-to-durable-completion interval must leave >=30s keeper margin',
      );
      active = null;
    };
    const nativeStart = async ({ program, backup, paths, root, id, phase }) => {
      assert.equal(program, PUBLIC_LLM_RESERVATION_BACKUP_PROGRAM);
      assert(PHASES.includes(phase));
      assert.equal(program.split(KEEPER).length, 2);
      assert(active && active.phase === phase && active.id === id);
      const code = program
        .replaceAll('/auth/', dirname(paths.auth) + '/')
        .replaceAll("'/auth'", JSON.stringify(dirname(paths.auth)))
        .replaceAll('/data/', dirname(paths.ledger) + '/')
        .replaceAll('/backup', backup);
      assert.equal(
        code.split(KEEPER).length,
        2,
        'real native producer retains original SIGTERM handler and300s keeper',
      );
      const c = cp.spawn(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', code], {
        cwd: join(root, 'server/api'),
        env: {
          PATH: '/usr/local/bin:/usr/bin:/bin',
          TMPDIR: backup,
          TSX_DISABLE_CACHE: '1',
          NODE_OPTIONS: '--import=' + networkGuard,
          FULL_UI_EVIDENCE_DIR: OUT,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      children.add(c);
      let stderr = '',
        stdout = '',
        ended = false;
      c.stderr.on('data', (b) => {
        stderr += b;
      });
      c.stdout.on('data', (b) => {
        stdout += b;
      });
      const native = {
        child: c,
        backup,
        programSha256: hash(program),
        spawnedAt: performance.now(),
        exit: null,
      };
      nativeById.set(id, native);
      native.done = new Promise((done) =>
        c.once('exit', (code, signal) => {
          ended = true;
          native.exit = { code, signal };
          native.exitedAt = performance.now();
          children.delete(c);
          done(native.exit);
        }),
      );
      const deadline = performance.now() + 30000;
      while (!fs.existsSync(join(backup, 'ready.json'))) {
        assert(!ended, 'native producer exited before readiness');
        assert(performance.now() < deadline, 'native producer readiness bound');
        await pause(20);
      }
      assert.deepEqual(read(join(backup, 'ready.json')), { ready: true, llmPresent: true });
      assert(!ended);
      native.readyMs = performance.now() - native.spawnedAt;
      native.stop = async () => {
        assert(!ended);
        assert(c.kill('SIGTERM'));
        const exit = await native.done;
        assert.deepEqual(exit, { code: 0, signal: null });
        assert.equal(stderr, '');
        assert.equal(stdout, '');
        native.lifetimeMs = native.exitedAt - native.spawnedAt;
      };
    };
    t.after(async () => {
      for (const c of children) {
        c.kill('SIGTERM');
      }
      await Promise.all([...nativeById.values()].map((n) => n.done));
    });
    const runWrapper = async (args, options, next) => {
      finish();
      const create = args[0] === 'create',
        name = create ? args[args.indexOf('--name') + 1] : null;

      if (create) {
        assert(!active);
        const phase = PHASES.find((p) => name.endsWith('-' + p));
        assert(phase);
        const began = performance.now();
        active = {
          phase,
          id: null,
          firstCall: calls.length,
          wallStarted: began,
          started: began + latency,
          cpuStarted: process.cpuUsage(),
          backendMs: 0,
          fsyncCount: 0,
          exportFsyncs: new Set(),
        };
        captures.push(active);
      }

      const owner = active,
        call = { kind: args[0] + ':' + args[1], args: [...args], phase: owner?.phase ?? null };
      calls.push(call);
      latency += 200;

      if (owner) {
        assert(now() - owner.started < 300000, 'modeled helper lifetime may not outlive intact keeper');
      }

      const n = nativeById.get(args.at(-1));

      if (args[0] === 'container' && args[1] === 'stop' && n) {
        assert.deepEqual(args.slice(2, 4), ['--timeout', '10']);
        await n.stop();
      }

      if (args[0] === 'container' && args[1] === 'rm' && nativeById.has(args[2])) {
        assert.deepEqual(nativeById.get(args[2]).exit, { code: 0, signal: null });
      }

      const start = performance.now();
      const text = await next(args, options);

      if (owner) {
        owner.backendMs += performance.now() - start;
      }

      if (create) {
        owner.id = text.trim();
        assert(/^[a-f0-9]{64}$/.test(owner.id));
      }

      if (args[0] === 'container' && args[1] === 'exec' && args.includes(PUBLIC_LLM_EXPORT_PROGRAM)) {
        call.export = JSON.parse(args.at(-1));
        const helper = nativeById.get(args[2]);
        assert(
          helper && helper.exit === null,
          'base64 exports must occur while real keeper child remains alive',
        );
      }

      if (args[0] === 'container' && args[1] === 'inspect' && owner && args.includes(owner.id)) {
        assert.equal(args.length, 11, 'one helper plus exactly eight genuine peers');
        assert.equal(new Set(args.slice(2)).size, 9);
        const rows = JSON.parse(text);
        assert.equal(rows.length, 9);
        assert.equal(rows.filter((c) => role(c)).length, 8);
      }

      return text;
    };
    const { adapterFixture } = await import(pathToFileURL(fixtureCopy()).href);
    f = await adapterFixture(t, {
      publishedVersion: 7,
      historyVersion: 5,
      nativeStart,
      runWrapper,
      qualificationNow: now,
    });
    assert.equal(f.publishedSelection.version, 7);
    // Same current-v7 fixture correction as b712Fixture: this volume already
    // exists in the v7 model, so the base fixture's v6 fallback did not label it.
    const credential = f.volumes.find((v) => v.Name === 'moduleapi-secrets');
    assert(credential);
    assert.deepEqual(credential.Labels, {
      'org.diplom.openai-secret': 'v1',
      'org.diplom.openai-secret.claim': 'f'.repeat(32),
    });
    credential.Labels = {
      'org.diplom.moduleapi-secret': 'v1',
      'org.diplom.moduleapi-secret.claim': 'e'.repeat(32),
    };
    assert.equal(f.quotaRows.length, 3);
    assert.deepEqual(f.quotaRows.map((r) => r.state).sort(), ['dispatched', 'reserved', 'settled']);
    assert(
      f.quotaRows.every((r) => r.cost > 0 && JSON.parse(r.quota_policy).paidAccounting.provider === 'OpenAI'),
    );
    // Real nonempty A3 rows and existing paid UNKNOWN/summary rows precede padding.
    const a = new DB(f.paths.auth);
    try {
      a.pragma('journal_mode=DELETE');
      a.pragma('foreign_keys=ON');
      a.transaction(() => {
        a.prepare('INSERT INTO users(id,email,salt,password_hash) VALUES(?,?,?,?)').run(
          'a'.repeat(32),
          'offline-snapshot@example.test',
          'b'.repeat(32),
          Buffer.alloc(64, 7),
        );
        a.prepare('INSERT INTO user_auth_state VALUES(?,1)').run('a'.repeat(32));
        a.prepare('INSERT INTO sessions VALUES(?,?,?,NULL)').run(
          'c'.repeat(64),
          'a'.repeat(32),
          Date.now() + 86400000,
        );
        a.prepare('INSERT INTO trusted_sessions VALUES(?,?,1)').run('c'.repeat(64), 'd'.repeat(32));
      })();
      assert.equal(publicAuthSchema(a), 3);
    } finally {
      a.close();
    }
    for (const [kind, path] of Object.entries(f.paths)) {
      pad(path, BYTES[kind]);
    }
    const before = Object.fromEntries(
      Object.entries(f.paths).map(([kind, path]) => [
        kind,
        {
          bytes: fs.statSync(path).size,
          sha256: digestFile(path),
          logicalSha256: reservationLlmFingerprint(DB, fs, { createHash }, path, kind),
        },
      ]),
    );
    assert.deepEqual(Object.fromEntries(Object.entries(before).map(([k, v]) => [k, v.bytes])), BYTES);
    const history = new DB(f.paths.history, { readonly: true });
    try {
      assert.equal(history.pragma('user_version', { simple: true }), 5);
      assert.equal(history.prepare('SELECT count(*) AS n FROM llm_summary').get().n, 2);
    } finally {
      history.close();
    }
    const syntheticKey = digestFile(join(f.stand, 'scan-jwt')),
      settings = digestFile(join(f.settings, 'moduleapi-deployment.json'));
    // Parent already owns build/source qualification. Existing fixture builds and
    // transport observations remain fake; every production snapshot/guard runs.
    const exportFds = new Map(),
      open = fsDefault.openSync,
      close = fsDefault.closeSync,
      fsync = fsDefault.fsyncSync;
    const fsMocks = [
      t.mock.method(fsDefault, 'openSync', (path, ...args) => {
        const fd = open(path, ...args);
        const match =
          /\/snapshots\/(fenced|before-api|after-api)\/(core|llm)\/\.(auth|ledger)\.sqlite\.exporting$/.exec(
            String(path),
          );

        if (match) {
          exportFds.set(fd, match.slice(1));
        }

        return fd;
      }),
      t.mock.method(fsDefault, 'closeSync', (fd) => {
        try {
          return close(fd);
        } finally {
          exportFds.delete(fd);
        }
      }),
      t.mock.method(fsDefault, 'fsyncSync', (fd) => {
        const result = fsync(fd);

        if (active) {
          active.fsyncCount++;
          const file = exportFds.get(fd);

          if (file) {
            assert.equal(file[0], active.phase);
            active.exportFsyncs.add(file.join('/'));
          }
        }

        return result;
      }),
    ];
    syncBuiltinESMExports();
    t.after(() => {
      fsMocks.forEach((m) => m.mock.restore());
      syncBuiltinESMExports();
    });
    const result = await runDeployment(f.adapter, { mode: 'app', services: ['web', 'api'], apply: true });
    finish();
    assert.equal(result.ok, true, JSON.stringify({ result, diagnostics: f.diagnostics }));
    assert.equal(f.locked(), false);
    assert.deepEqual(
      captures.map((c) => c.phase),
      PHASES,
    );
    assert.equal(active, null);
    assert.equal(nativeById.size, 3);
    const nonce = f.operationNonces[0],
      audit = join(f.stand, 'deploy-adapter-v1', nonce),
      Snapshot = sealedSnapshotDatabase(DB);
    const phaseProofs = captures.map((c) => {
      assert(c.teardownComplete);
      assert(
        Math.abs(c.elapsedMs - c.wallMs - c.simulatedRpcMs) < 0.001,
        'actual CPU/I-O wall cost plus ALL200ms RPC charges',
      );
      assert.equal(c.exportFsyncs.size, 4, 'all four real transferred destination files fsynced');
      const own = calls.slice(c.firstCall, c.firstCall + c.rpcCount),
        ready = own.findIndex(
          (x) => x.args[0] === 'container' && x.args[1] === 'exec' && x.args[2] === c.id && !x.export,
        ),
        exports = own.map((x, i) => ({ ...x, index: i })).filter((x) => x.export),
        chunks = exports.filter((x) => x.export.request.action === 'chunk'),
        manifests = exports.filter((x) => x.export.request.action === 'manifest');
      assert(ready >= 0);
      assert.equal(manifests.length, 4);
      assert.equal(chunks.length, 99);
      const exportRpcs = manifests.at(-1).index - ready;
      assert.equal(exportRpcs, 309);
      for (const chunk of chunks) {
        const guards = own.slice(chunk.index - 2, chunk.index);
        assert.equal(guards.length, 2);
        for (const guard of guards) {
          assert.equal(guard.args[0], 'container');
          assert.equal(guard.args[1], 'inspect');
          assert.equal(guard.args.length, 11);
          assert(guard.args.includes(c.id));
        }
      }
      assert.equal(own.filter((x) => x.args[1] === 'stop' && x.args.at(-1) === c.id).length, 1);
      assert.equal(own.filter((x) => x.args[1] === 'rm' && x.args[2] === c.id).length, 1);
      for (const [kind, relative] of Object.entries({
        auth: 'core/auth.sqlite',
        ledger: 'core/ledger.sqlite',
        history: 'llm/auth.sqlite',
        quota: 'llm/ledger.sqlite',
      })) {
        const p = join(audit, 'snapshots', c.phase, relative),
          [group, file] = relative.split('/'),
          m = read(join(dirname(p), 'private-manifest.json')),
          receipt = m.receipt[file.slice(0, -7)];
        assert.deepEqual(
          { bytes: fs.statSync(p).size, sha256: digestFile(p) },
          { bytes: receipt.bytes, sha256: receipt.sha256 },
        );
        assert.equal(receipt.integrity, 'ok');
        assert.equal(receipt.bytes, BYTES[kind]);
        assert.equal(reservationLlmFingerprint(DB, fs, { createHash }, p, kind), before[kind].logicalSha256);
        const db = new Snapshot(p, { readonly: true, fileMustExist: true });
        try {
          assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
        } finally {
          db.close();
        }
        assert(['core', 'llm'].includes(group));
      }
      const native = nativeById.get(c.id);
      assert.deepEqual(native.exit, { code: 0, signal: null });
      assert.equal(native.programSha256, hash(PUBLIC_LLM_RESERVATION_BACKUP_PROGRAM));

      return {
        phase: c.phase,
        exportRpcs,
        chunks: chunks.length,
        manifests: 4,
        setupReadyRpcs: ready + 1,
        teardownRpcs: c.rpcCount - (ready + 1) - exportRpcs,
        totalLifetimeRpcs: c.rpcCount,
        modeledRpcMs: c.simulatedRpcMs,
        realHostWallMs: Math.ceil(c.wallMs),
        entireLifetimeMs: Math.ceil(c.elapsedMs),
        keeperMs: 300000,
        keeperHeadroomMs: Math.floor(300000 - c.elapsedMs),
        actualParentFsyncs: c.fsyncCount,
        actualTransferredFilesFsynced: c.exportFsyncs.size,
        parentCpuMicros: c.cpuMicros,
        engineBackendWallMs: Math.ceil(c.backendMs),
        hostGuardTransferTeardownOutsideEngineMs: Math.ceil(c.wallMs - c.backendMs),
        nativeReadyMs: Math.ceil(native.readyMs),
        nativeActualLifetimeMs: Math.ceil(native.lifetimeMs),
        realNativeExit: native.exit,
      };
    });
    for (const [kind, path] of Object.entries(f.paths)) {
      assert.equal(digestFile(path), before[kind].sha256);
    }
    assert.equal(digestFile(join(f.stand, 'scan-jwt')), syntheticKey);
    assert.equal(digestFile(join(f.settings, 'moduleapi-deployment.json')), settings);
    assert.deepEqual(f.events.filter((e) => e.startsWith('build:')).sort(), ['build:api', 'build:web']);
    assert.equal(f.events.filter((e) => e.startsWith('up:')).at(-1), 'up:web');
    assert(!f.events.some((e) => e.startsWith('migration:')));
    const completed = read(join(audit, 'complete.json')),
      published = read(join(audit, 'published.json'));
    assert.equal(completed.outcome, 'published');
    assert.equal(published.historyMigration, 'none');
    assert.equal(published.migration, false);
    assert(!fs.readdirSync(audit).some((n) => n.includes('reuse')));
    source.verify();
    for (const [p, h] of Object.entries(productionHashes)) {
      assert.equal(digestFile(join(ROOT, p)), h);
    }
    const measurement = {
      kind: 'normal-adapter-actual-size-native',
      node: process.version,
      sourceReview: hash(JSON.stringify(sourceFiles)),
      sourceFiles,
      productionHashes,
      testSha256: digestFile(fileURLToPath(import.meta.url)),
      producerSha256: hash(PUBLIC_LLM_RESERVATION_BACKUP_PROGRAM),
      exporterSha256: hash(PUBLIC_LLM_EXPORT_PROGRAM),
      sourceStores: before,
      phases: phaseProofs,
      simulatedRpcMs: 200,
      actualRunWallMs: Math.ceil(performance.now() - actualStart),
      totalRpcCount: calls.length,
      historyMigration: 'none',
      authMigration: false,
      freshBuildTargets: ['api', 'web'],
      candidateReuse: false,
      originalSourceUnchanged: true,
      temporaryStoresAndKeysUnchanged: true,
      normalEightPeerGuardAssertions: true,
      keeperIntact: true,
      noLiveOperations: true,
      qualificationBounds:
        'Actual macOS native producer/export/base64/transfer/fsync and normal adapter guards; fake Docker/HTTP/ready/build transport; virtual200ms/RPC adds to real wall; not live daemon/actual CVE-readiness qualification.',
    };
    const destination = join(OUT, 'measurement.json');
    assert(!fs.existsSync(destination));
    fs.writeFileSync(destination, JSON.stringify(measurement, null, 2) + '\n');
    console.log('NORMAL_ADAPTER_ACTUAL_SIZE ' + JSON.stringify({ ...measurement, sourceFiles: undefined }));
  },
);
