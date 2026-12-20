// Production basename regression: never imports/rebinds the keeper continuation fixture.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as crypto from 'node:crypto';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { compileFunction } from 'node:vm';
import { isDeepStrictEqual } from 'node:util';
import ts from 'typescript';
import { evidenceIndex } from './deploy-adapter.mjs';
import { exactRestoreDirectory } from './deploy-exact-restore-b97d0c7-cli.mjs';
import { backupExportOperation } from './public-image-stand.mjs';
import { transferCurrentBackupSnapshot, currentBackupDiagnostic } from './public-current-backup-transfer.mjs';
import {
  EXPIRED_EXPORT_CORE_NAMES,
  EXPIRED_EXPORT_CORE_BYTES,
} from './deploy-compensate-af1327-export-continuation.mjs';
import { COMPENSATION_AF1327_CHILD } from './deploy-compensate-af1327.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))),
  MIB = 1024 ** 2;
const DB = createRequire(new URL('../server/api/package.json', import.meta.url))('better-sqlite3');
const hash = (value) => crypto.createHash('sha256').update(value).digest('hex');
const source = fs.readFileSync(
  join(ROOT, 'scripts/deploy-compensate-af1327-export-continuation.mjs'),
  'utf8',
);
const baseline = fs.readFileSync(
  join(
    ROOT,
    'test-results/completion20261111-compensation-af1327-retained-partial-tests/continuation-a748-accepted-before.mjs',
  ),
  'utf8',
);
assert.equal(hash(baseline), 'a748f57a63c30bb3ec43de1adb407e620325f93663fd8fe701c25e3d2f8f431f');

function parsed(text) {
  return ts.createSourceFile('actual-continuation.mjs', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
}

function namedInitializer(text, name) {
  const tree = parsed(text),
    found = [];
  const visit = (node) => {
    if (ts.isVariableDeclaration(node) && node.name.getText(tree) === name) {
      found.push(node.initializer);
    }

    ts.forEachChild(node, visit);
  };
  visit(tree);
  assert.equal(found.length, 1);
  const node = found[0];

  return { text: node.getText(tree), start: node.getStart(tree), end: node.end };
}

function retainedGate(text, namesBinding) {
  const tree = parsed(text),
    prepare = tree.statements.find(
      (node) => ts.isFunctionDeclaration(node) && node.name?.text === 'prepareAf1327ExportContinuation',
    );
  assert.ok(prepare);
  const statements = prepare.body.statements,
    start = statements.findIndex((node) =>
      node.getText(tree).startsWith("need(equal(names(join(failedCompensation,'snapshots'))"),
    );
  const end = statements.findIndex(
    (node) =>
      ts.isForOfStatement(node) &&
      node.expression.getText(tree) === 'Object.entries(EXPIRED_EXPORT_CORE_BYTES)',
  );
  assert.equal(
    end - start,
    2,
    'the exact production layout/retained-index gate remains three contiguous statements',
  );
  const body = statements
    .slice(start, end + 1)
    .map((node) => node.getText(tree))
    .join('\n');
  const need = tree.statements
    .find((node) => ts.isFunctionDeclaration(node) && node.name?.text === 'need')
    .getText(tree);
  // Execute VERBATIM production need/layout/index predicates. Only surrounding unrelated admission work is omitted.
  const execute = compileFunction('const errors=new WeakMap();\n' + need + '\n' + body + '\nreturn true;', [
    'originalEvidence',
    'failedCompensation',
    'EXPIRED_EXPORT_CORE_NAMES',
    'EXPIRED_EXPORT_CORE_BYTES',
    'COMPENSATION_AF1327_CHILD',
    'join',
    'names',
    'equal',
  ]);

  return {
    body,
    run: (fixture) =>
      execute(
        evidenceIndex(fixture.original),
        fixture.failed,
        namesBinding,
        EXPIRED_EXPORT_CORE_BYTES,
        COMPENSATION_AF1327_CHILD,
        join,
        (path) => fs.readdirSync(path).sort(),
        isDeepStrictEqual,
      ),
  };
}

const productionGate = retainedGate(source, EXPIRED_EXPORT_CORE_NAMES);
const oldNames = compileFunction(
  'return ' + namedInitializer(baseline, 'EXPIRED_EXPORT_CORE_NAMES').text + ';',
)();
const historicalGate = retainedGate(baseline, oldNames);

function temporary(t) {
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'af1327-unrebound-partial-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  return root;
}

function directories(root) {
  const original = join(root, 'incident'),
    failed = join(original, COMPENSATION_AF1327_CHILD),
    core = join(failed, 'snapshots/fenced/core'),
    llm = join(failed, 'snapshots/fenced/llm');
  fs.mkdirSync(core, { recursive: true, mode: 0o700 });
  fs.mkdirSync(llm, { mode: 0o700 });

  return { original, failed, core, llm };
}

async function genuineFailedTransfer(t) {
  const root = temporary(t),
    fixture = directories(root),
    backup = join(root, 'backup'),
    live = join(root, 'generated-source');
  fs.mkdirSync(backup, { mode: 0o700 });
  fs.mkdirSync(live, { mode: 0o700 });
  const paths = { backup, auth: join(live, 'auth.sqlite'), ledger: join(live, 'ledger.sqlite') },
    receipt = {};
  for (const role of ['auth', 'ledger']) {
    const db = new DB(paths[role]);
    try {
      db.exec('CREATE TABLE retained(value BLOB NOT NULL);INSERT INTO retained VALUES(zeroblob(0));');

      if (role === 'auth') {
        let bytes = 0;
        while (fs.statSync(paths[role]).size < 118784) {
          bytes += 2048;
          assert.ok(bytes < 150000);
          db.prepare('UPDATE retained SET value=zeroblob(?)').run(bytes);
        }
        assert.equal(
          fs.statSync(paths[role]).size,
          118784,
          'real SQLite page geometry, no appended file padding',
        );
      } else {
        const insert = db.prepare('INSERT INTO retained VALUES(zeroblob(?))');
        db.transaction(() => {
          for (let n = 0; n < 32; n++) {
            insert.run(MIB);
          }
        }).immediate();
      }

      assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
    } finally {
      db.close();
    }
    fs.chmodSync(paths[role], 0o600);
    const bytes = fs.readFileSync(paths[role]);
    fs.writeFileSync(join(backup, role + '.sqlite'), bytes, { mode: 0o600 });
    receipt[role] = { bytes: bytes.length, sha256: hash(bytes), logicalSha256: hash(bytes), integrity: 'ok' };
  }
  assert.ok(receipt.ledger.bytes > 32505856);
  fs.writeFileSync(join(backup, 'ready.json'), JSON.stringify(receipt), { mode: 0o600 });
  const original = backupExportOperation(fs, crypto, { action: 'manifest' }, paths),
    manifest = structuredClone(original);
  // Existing wire contract uses the helper UID65532; real host files retain their actual UID.
  for (const role of ['auth', 'ledger']) {
    manifest.files[role].uid = '65532';
    for (const part of manifest.sources[role]) {
      part.stamp.uid = '65532';
    }
  }
  const serialized = JSON.stringify(manifest);
  assert.ok(
    Buffer.byteLength(serialized) <= 1525,
    'local genuine manifest must fit fixed parent-reported manifest length',
  );
  const manifestBytes = serialized + ' '.repeat(1525 - Buffer.byteLength(serialized));
  assert.deepEqual(
    JSON.parse(manifestBytes),
    manifest,
    'JSON whitespace does not change the generated manifest',
  );
  fs.writeFileSync(join(fixture.core, 'private-manifest.json'), manifestBytes, { mode: 0o600 });
  const directoryGuard = exactRestoreDirectory(fixture.core),
    sourceIdentity = (role) => {
      const s = fs.lstatSync(paths[role], { bigint: true });

      return ['dev', 'ino', 'uid', 'mode', 'nlink', 'size', 'mtimeNs', 'ctimeNs'].map((key) =>
        String(s[key]),
      );
    };
  const initial = Object.fromEntries(['auth', 'ledger'].map((role) => [role, sourceIdentity(role)]));
  let guards = 0;
  const verify = () => {
    guards++;
    directoryGuard();
    for (const role of ['auth', 'ledger']) {
      assert.deepEqual(sourceIdentity(role), initial[role]);
    }
  };
  const requests = [];
  const readChunk = (request) => {
    requests.push({ role: request.role, offset: request.offset, bytes: request.bytes });

    if (request.role === 'ledger' && request.offset === 32505856) {
      throw Error('OFFLINE_FAILURE_AFTER_EXACT_31_MIB');
    }

    return backupExportOperation(fs, crypto, { ...request, stamp: original.files[request.role] }, paths);
  };
  await transferCurrentBackupSnapshot({
    dir: fixture.core,
    role: 'auth',
    manifest,
    readChunk,
    verify,
    phase: 'fenced',
    group: 'core',
  });
  let failure;
  try {
    await transferCurrentBackupSnapshot({
      dir: fixture.core,
      role: 'ledger',
      manifest,
      readChunk,
      verify,
      phase: 'fenced',
      group: 'core',
    });
  } catch (error) {
    failure = error;
  }
  assert.ok(failure);
  const diagnostic = currentBackupDiagnostic(failure);
  assert.equal(diagnostic.stage, 'dispatch');
  assert.equal(diagnostic.requestedOffset, 32505856);
  assert.equal(diagnostic.writtenBytes, 32505856);
  assert.equal(diagnostic.validatedBytes, 32505856);
  assert.equal(diagnostic.published, false);
  assert.equal(diagnostic.partialRemoved, false);
  const partial = join(fixture.core, '.ledger.sqlite.exporting'),
    stat = fs.lstatSync(partial);
  assert.equal(stat.isFile(), true);
  assert.equal(stat.uid, process.getuid());
  assert.equal(stat.mode & 0o7777, 0o600);
  assert.equal(stat.nlink, 1);
  assert.equal(stat.size, 32505856);
  assert.equal(fs.existsSync(join(fixture.core, 'ledger.sqlite')), false);
  assert.equal(
    hash(fs.readFileSync(partial)),
    hash(fs.readFileSync(paths.ledger).subarray(0, 32505856)),
    'retained artifact is the exact genuine transferred SQLite prefix',
  );
  assert.deepEqual(
    requests.filter((row) => row.role === 'ledger').map((row) => row.offset),
    Array.from({ length: 32 }, (_, index) => index * MIB),
  );
  assert.ok(guards >= 33);

  return {
    ...fixture,
    root,
    diagnostic,
    requests,
    guards,
    manifestSerializedBytes: Buffer.byteLength(serialized),
  };
}

function clonePartial(t, master) {
  const fixture = directories(temporary(t));
  for (const name of fs.readdirSync(master.core)) {
    fs.copyFileSync(join(master.core, name), join(fixture.core, name));
  }

  return fixture;
}

test('UNREBOUND production retained basename is exact exporting and source differs from accepted90 by only that DATA initializer', (t) => {
  assert.deepEqual(EXPIRED_EXPORT_CORE_NAMES, {
    auth: 'auth.sqlite',
    ledger: '.ledger.sqlite.exporting',
    manifest: 'private-manifest.json',
  });
  assert.equal(Object.isFrozen(EXPIRED_EXPORT_CORE_NAMES), true);
  assert.deepEqual(EXPIRED_EXPORT_CORE_BYTES, { auth: 118784, ledger: 32505856, manifest: 1525 });
  const current = namedInitializer(source, 'EXPIRED_EXPORT_CORE_NAMES'),
    prior = namedInitializer(baseline, 'EXPIRED_EXPORT_CORE_NAMES');
  const reconstructed = source.slice(0, current.start) + prior.text + source.slice(current.end);
  assert.equal(
    reconstructed,
    baseline,
    'no predicate/algorithm/source changes beyond this constant initializer',
  );
  assert.equal(productionGate.body, historicalGate.body);
  assert.equal(
    hash(fs.readFileSync(join(ROOT, 'scripts/deploy-compensate-af1327-export-continuation-cli.mjs'))),
    '610f194810bf1618e2889e0bd1fd9c514787e7bae77d649aa9564418f203c832',
  );
  t.diagnostic(
    JSON.stringify({
      kind: 'one-constant-source-reuse',
      sourceSha256: hash(source),
      reconstructedAccepted90Sha256: hash(reconstructed),
      retainedGateSha256: hash(productionGate.body),
      productionNames: EXPIRED_EXPORT_CORE_NAMES,
      productionBytes: EXPIRED_EXPORT_CORE_BYTES,
      namesRebound: false,
    }),
  );
});

test(
  'UNREBOUND real failed transfer retains31MiB exporting index; old production pin RED, corrected actual production gate GREEN',
  { timeout: 30000 },
  async (t) => {
    const fixture = await genuineFailedTransfer(t),
      before = evidenceIndex(fixture.original);
    assert.throws(() => historicalGate.run(fixture), { message: 'EXPORT_CONTINUATION_RETAINED_PARTIAL' });
    assert.equal(productionGate.run(fixture), true);
    assert.deepEqual(
      evidenceIndex(fixture.original),
      before,
      'readonly admission never writes/publishes/removes old partials',
    );
    t.diagnostic(
      JSON.stringify({
        kind: 'genuine-unrebound-retained-partial',
        sourceSha256: hash(source),
        actualIndex: before,
        transferDiagnostic: fixture.diagnostic,
        ledgerChunkRequests: fixture.requests.filter((row) => row.role === 'ledger').length,
        guards: fixture.guards,
        manifestSerializedBytes: fixture.manifestSerializedBytes,
        manifestFixtureBytes: 1525,
        publishedLedgerAbsent: true,
        namesRebound: false,
        oldPin: 'RED',
        correctedPin: 'GREEN',
      }),
    );
    const variants = [
      [
        'missing partial',
        (value) => fs.rmSync(join(value.core, '.ledger.sqlite.exporting')),
        'EXPORT_CONTINUATION_RETAINED_PARTIAL',
      ],
      [
        'wrong published basename only',
        (value) =>
          fs.renameSync(join(value.core, '.ledger.sqlite.exporting'), join(value.core, 'ledger.sqlite')),
        'EXPORT_CONTINUATION_RETAINED_PARTIAL',
      ],
      [
        'partial one byte short',
        (value) => fs.truncateSync(join(value.core, '.ledger.sqlite.exporting'), 32505855),
        'EXPORT_CONTINUATION_RETAINED_PARTIAL',
      ],
      [
        'partial one byte long',
        (value) => fs.truncateSync(join(value.core, '.ledger.sqlite.exporting'), 32505857),
        'EXPORT_CONTINUATION_RETAINED_PARTIAL',
      ],
      [
        'auth size drift',
        (value) => fs.truncateSync(join(value.core, 'auth.sqlite'), 118783),
        'EXPORT_CONTINUATION_RETAINED_PARTIAL',
      ],
      [
        'manifest size drift',
        (value) => fs.appendFileSync(join(value.core, 'private-manifest.json'), ' '),
        'EXPORT_CONTINUATION_RETAINED_PARTIAL',
      ],
      [
        'wrong store group',
        (value) =>
          fs.renameSync(
            join(value.core, '.ledger.sqlite.exporting'),
            join(value.llm, '.ledger.sqlite.exporting'),
          ),
        'EXPORT_CONTINUATION_RETAINED_PARTIAL',
      ],
      [
        'ambiguous suffix prefix',
        (value) =>
          fs.writeFileSync(join(value.core, '.ledger.sqlite.exporting.old'), 'not an admitted artifact', {
            mode: 0o600,
          }),
        'EXPORT_CONTINUATION_PARTIAL_LAYOUT',
      ],
      [
        'foreign snapshot prefix',
        (value) => fs.mkdirSync(join(value.failed, 'snapshots', 'fenced-extra'), { mode: 0o700 }),
        'EXPORT_CONTINUATION_PARTIAL_LAYOUT',
      ],
      [
        'ambiguous published decoy cannot replace wrong-size exact partial',
        (value) => {
          fs.copyFileSync(join(value.core, '.ledger.sqlite.exporting'), join(value.core, 'ledger.sqlite'));
          fs.truncateSync(join(value.core, '.ledger.sqlite.exporting'), 32505855);
        },
        'EXPORT_CONTINUATION_RETAINED_PARTIAL',
      ],
    ];
    let decoyRejected = false;
    for (const [name, mutate, expected] of variants) {
      await t.test(name, (st) => {
        const value = clonePartial(st, fixture);
        mutate(value);

        if (name === 'ambiguous published decoy cannot replace wrong-size exact partial') {
          assert.equal(
            historicalGate.run(value),
            true,
            'old wrong pin accepts the published decoy despite the invalid exact partial',
          );
        }

        assert.throws(() => productionGate.run(value), { message: expected });

        if (name === 'ambiguous published decoy cannot replace wrong-size exact partial') {
          decoyRejected = true;
        }
      });
    }
    const dual = clonePartial(t, fixture);
    fs.copyFileSync(join(dual.core, '.ledger.sqlite.exporting'), join(dual.core, 'ledger.sqlite'));
    const dualValidAccepted = productionGate.run(dual);
    t.diagnostic(
      JSON.stringify({
        kind: 'ambiguity-scope-observation',
        validPartialAlongsidePublishedAccepted: dualValidAccepted,
        exclusivityGuardClaimed: false,
        publishedDecoyCannotReplaceInvalidExactPartial: decoyRejected,
        productionPredicateChanged: false,
      }),
    );
    assert.deepEqual(
      evidenceIndex(fixture.original),
      before,
      'negative clones never change the genuine retained original',
    );
  },
);
