import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, relative } from 'node:path';
import { namespaceMetadata, nonce, sha, write } from './current-namespace-test.fixture.mjs';
import { PROJECT, acquireLock } from './public-image-stand.mjs';
import {
  captureBuildHistory,
  evidenceIndex,
  offloadReceipt,
  SNAPSHOT_OFFLOADS,
} from './deploy-history-leaf.mjs';
import { runSnapshotOffload } from './deploy-snapshot-offload.mjs';

const read = (path) => JSON.parse(fs.readFileSync(path, 'utf8'));
const ids = (entries) => entries.map((entry) => entry.nonce);
const mkdir = (path) => fs.mkdirSync(path, { mode: 0o700, recursive: true });
const exists = (path) => fs.existsSync(path);

function fixture(t) {
  const base = namespaceMetadata(t, { adapter: false });
  const { root, stand } = base.f;
  const history = () => captureBuildHistory(root, null, base.legacyReferences);
  const plan = (archive) => runSnapshotOffload({ root, archive });
  const receipts = join(stand, SNAPSHOT_OFFLOADS);
  const staging = join(stand, 'snapshot-offload-staging-v1');
  const entry = (id, day, published = {}, extraFile, outcome = 'published') => {
    const tag = `dip-deploy-api:candidate-${nonce(id)}`;
    const completion = base.completion(nonce(id), {
      outcome,
      references: [{ name: 'api', tag, image: base.image('api', tag, String(id)).Id }],
    });
    const { dir, record } = completion;
    const snapshots = join(dir, 'snapshots');
    const files = [];
    for (const phase of ['after-api', 'before-api', 'fenced']) {
      for (const group of ['core', 'llm']) {
        const directory = join(snapshots, phase, group);
        mkdir(directory);
        for (const name of ['auth.sqlite', 'ledger.sqlite', 'private-manifest.json']) {
          const path = join(directory, name);
          write(path, `test-only:${id}:${phase}:${group}:${name}`);
          files.push(relative(root, path));
        }
      }
    }
    const completedAt = new Date(Date.UTC(2026, 10, day)).toISOString();
    write(join(dir, 'recovery.json'), { nonce: nonce(id) });
    write(join(dir, 'published.json'), {
      version: 2,
      project: PROJECT,
      nonce: nonce(id),
      mode: 'app',
      healthy: true,
      migration: false,
      historyMigration: 'none',
      completedAt,
      ...published,
    });

    if (extraFile) {
      write(join(dir, extraFile), {});
    }

    record.evidence = evidenceIndex(dir);
    const complete = join(dir, 'complete.json');
    write(complete, record);

    return { ...completion, snapshots, files, complete, receipt: join(receipts, nonce(id) + '.json') };
  };
  // Make nonce order disagree with completion order, as with production random nonces.
  const old = entry(9, 1),
    recent = entry(3, 2),
    latest = entry(2, 3);
  const zip = (paths, change = {}) => {
    const archive = join(root, 'backup.zip');
    const result = spawnSync(
      'python3',
      [
        '-I',
        '-c',
        `
import json, os, sys, warnings, zipfile
files, change = json.load(sys.stdin)
os.umask(0o077)
warnings.simplefilter('ignore', UserWarning)
with zipfile.ZipFile(sys.argv[1], 'w', compression=zipfile.ZIP_DEFLATED) as z:
    for file in files:
        with open(file, 'rb') as f:
            data = f.read()
        z.writestr(file, (b'x' + data[1:]) if file == change.get('modified') else data)
    for file in change.get('directories', []):
        z.writestr(file + '/', b'')
`,
        archive,
      ],
      { cwd: root, input: JSON.stringify([paths, change]), encoding: 'utf8', timeout: 5000 },
    );
    assert.equal(result.status, 0, result.stderr);

    return archive;
  };
  const stageReceipt = (item, archive) => {
    mkdir(receipts);
    const completion = history().completions.find((row) => row.nonce === item.nonce);
    write(item.receipt, offloadReceipt(completion, sha(fs.readFileSync(archive))));
  };

  return { root, stand, history, plan, receipts, staging, entry, old, recent, latest, zip, stageReceipt };
}

test('plan retains two by publication time, never writes, and excludes migrations / exact recovery payloads', (t) => {
  const h = fixture(t);
  const pinned = h.entry(8, 1);
  mkdir(join(h.root, 'scripts'));
  write(join(h.root, 'scripts/deploy-forward-fixed.mjs'), `const attempt = '${pinned.nonce}';`);
  h.entry(11, 4, { authMigration: 'auth-a4-to-a5' });
  h.entry(12, 5, { historyMigration: 'history-reservations-v4-to-v5' });
  h.entry(13, 6, { migration: true });
  h.entry(14, 7, {}, 'auth-preferences-migration-intent.json');
  h.entry(15, 8, {}, 'recovery-adoption.json');
  h.entry(16, 9, {}, 'current-b1-equality.json');
  h.entry(17, 10, {}, undefined, 'old-restored');
  h.entry(18, 11, { mode: 'web' });
  const before = fs.readdirSync(h.stand).sort();
  const plan = h.plan();
  assert.equal(plan.mode, 'plan');
  assert.deepEqual(ids(plan.keep), [h.latest.nonce, h.recent.nonce]);
  assert.deepEqual(ids(plan.candidates), [h.old.nonce]);
  assert.deepEqual(plan.protectedByRecovery, [pinned.nonce]);
  assert.deepEqual(fs.readdirSync(h.stand).sort(), before);
  assert(exists(h.old.snapshots) && !exists(h.receipts) && !exists(h.staging));
});

for (const fault of ['partial', 'directory-only', 'modified', 'duplicate', 'unexpected']) {
  test(`${fault} ZIP leaves the entire batch unchanged`, (t) => {
    const h = fixture(t),
      older = h.entry(10, 1);
    const files = [...h.old.files, ...older.files];
    const change = {};

    if (fault === 'partial') {
      files.pop();
    }

    if (fault === 'directory-only') {
      files.splice(h.old.files.length);
      change.directories = [relative(h.root, older.snapshots)];
    }

    if (fault === 'modified') {
      change.modified = files.at(-1);
    }

    if (fault === 'duplicate') {
      files.push(files.at(-1));
    }

    if (fault === 'unexpected') {
      files.push(relative(h.root, join(older.snapshots, 'unexpected.sqlite')));
    }

    if (fault === 'unexpected') {
      write(join(h.root, files.at(-1)), 'extra');
    }

    const archive = h.zip(files, change);

    if (fault === 'unexpected') {
      fs.unlinkSync(join(h.root, files.at(-1)));
    }

    assert.throws(() => h.plan(archive), /SNAPSHOT_ARCHIVE_VERIFICATION_FAILED/);
    assert(exists(h.old.snapshots) && exists(older.snapshots));
    assert(!exists(h.receipts) && !exists(h.staging) && !exists(join(h.stand, '.operation.lock')));
  });
}

test('verified ZIP offloads only complete matching old trees; custody and original records are unchanged', (t) => {
  const h = fixture(t),
    notInZip = h.entry(10, 1);
  const archived = h.zip([...h.old.files, ...h.recent.files], {
    directories: [relative(h.root, h.old.snapshots)],
  });
  const complete = fs.readFileSync(h.old.complete);
  const before = h.history();
  const result = h.plan(archived);
  assert.deepEqual(ids(result.offloaded), [h.old.nonce]);
  assert(exists(h.recent.snapshots) && exists(h.latest.snapshots) && exists(notInZip.snapshots));
  assert(!exists(h.old.snapshots) && !exists(h.staging) && !exists(join(h.stand, '.operation.lock')));
  assert.deepEqual(fs.readFileSync(h.old.complete), complete);
  assert.equal(fs.statSync(h.old.receipt).mode & 0o7777, 0o600);
  assert.equal(read(h.old.receipt).archiveSha256, sha(fs.readFileSync(archived)));
  assert.throws(before.verify);
  const after = h.history();
  after.verify();
  assert.deepEqual(after.references, before.references);
  assert.deepEqual(after.allReferences, before.allReferences);
  assert.deepEqual(ids(h.plan().candidates), [notInZip.nonce]);
  assert.deepEqual(h.plan(archived).offloaded, []);
});

test('without a receipt, or with the wrong receipt, missing snapshots are rejected', (t) => {
  const h = fixture(t);
  const archive = h.zip(h.old.files);
  h.stageReceipt(h.old, archive);
  const receipt = read(h.old.receipt);
  fs.renameSync(h.old.snapshots, join(h.root, 'saved-snapshots'));
  fs.unlinkSync(h.old.receipt);
  assert.throws(h.history, /ADAPTER_HISTORY_EVIDENCE_CHANGED/);
  write(h.old.receipt, { ...receipt, completionSha256: 'f'.repeat(64) });
  assert.throws(h.history, /SNAPSHOT_OFFLOAD_MISMATCH/);
  write(h.old.receipt, receipt);
  h.history().verify();
  fs.appendFileSync(join(h.old.dir, 'proof.json'), '\n');
  assert.throws(h.history, /ADAPTER_HISTORY_EVIDENCE_CHANGED/);
});

test('even a matching receipt cannot remove a hot snapshot', (t) => {
  const h = fixture(t),
    archive = h.zip(h.latest.files);
  assert.deepEqual(h.plan(archive).offloaded, []);
  h.stageReceipt(h.latest, archive);
  fs.renameSync(h.latest.snapshots, join(h.root, 'hot-snapshots'));
  assert.throws(h.history, /SNAPSHOT_HOT_COPY_MISSING/);
});

test('receipt before rename leaves the local tree in use and refuses to replace its archive proof', (t) => {
  const h = fixture(t),
    archive = h.zip(h.old.files);
  h.stageReceipt(h.old, archive);
  h.history().verify();
  const receipt = read(h.old.receipt),
    original = fs.readFileSync(archive);
  h.zip([...h.old.files].reverse());
  assert.throws(() => h.plan(archive), /SNAPSHOT_OFFLOAD_ARCHIVE_MISMATCH/);
  assert.deepEqual(read(h.old.receipt), receipt);
  assert(exists(h.old.snapshots) && !exists(h.staging));
  fs.writeFileSync(archive, original);
  assert.deepEqual(ids(h.plan(archive).offloaded), [h.old.nonce]);
  assert.deepEqual(read(h.old.receipt), receipt);
});

test('post-rename staging is retained until reviewed; returning the complete tree restores normal evidence', (t) => {
  const h = fixture(t),
    archive = h.zip(h.old.files);
  h.stageReceipt(h.old, archive);
  mkdir(h.staging);
  const staged = join(h.staging, h.old.nonce);
  fs.renameSync(h.old.snapshots, staged);
  h.history().verify();
  assert.equal(h.plan().stagingPresent, true);
  assert.throws(() => h.plan(archive), /SNAPSHOT_OFFLOAD_STAGING_PRESENT/);
  assert(exists(join(staged, 'fenced/core/auth.sqlite')));
  fs.renameSync(staged, h.old.snapshots);
  fs.rmdirSync(h.staging);
  h.history().verify();
  assert.deepEqual(ids(h.plan().candidates), [h.old.nonce]);
});

test('apply respects the existing operation lock and dry run does not acquire it', (t) => {
  const h = fixture(t),
    archive = h.zip(h.old.files),
    lock = acquireLock(h.root);
  try {
    assert.deepEqual(ids(h.plan().candidates), [h.old.nonce]);
    assert.throws(() => h.plan(archive), /operation locked/);
    lock.verify();
    assert(exists(h.old.snapshots) && !exists(h.receipts));
  } finally {
    lock.release();
  }
});
