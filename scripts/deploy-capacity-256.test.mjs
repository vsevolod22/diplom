// Pure contracts only: no Docker, credentials, or live deployment state.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as custody from './deploy-reference-custody.mjs';
import {
  DEPLOYMENT_CAPACITY_POLICY,
  DEPLOYMENT_ACTIVE_LIMIT,
  DEPLOYMENT_ARCHIVE_LIMIT,
  DEPLOYMENT_TOTAL_LIMIT,
  DEPLOYMENT_ARCHIVE_BATCH,
  DEPLOYMENT_RETAINED_REFERENCE_LIMIT,
} from './public-llm-deployment-catalog.mjs';

const image = (i) => 'sha256:' + i.toString(16).padStart(64, '0');
const nonce = (i) => i.toString(16).padStart(32, '0');
const refs = (count) =>
  Array.from({ length: count }, (_, i) => ({ name: 'web', tag: `fixture/web:${i}`, image: image(i) }));
const inventory = (rows) => rows.map((r) => `${r.tag}\t${r.image}`).join('\n');
const legacy = (count) =>
  refs(count).map((r) => ({
    ...r,
    origin: { kind: 'llm-retention', audit: 'deploy-' + nonce(1), sha256: 'a'.repeat(64) },
  }));

test('exports agree on bounded 256 references and retain independent history and record budgets', () => {
  assert.equal(custody.IMAGE_REFERENCE_LIMIT, 256);
  assert.equal(DEPLOYMENT_RETAINED_REFERENCE_LIMIT, 256);
  assert.deepEqual(DEPLOYMENT_CAPACITY_POLICY, {
    version: 2,
    active: 32,
    archived: 16,
    total: 48,
    archiveBatch: 8,
    retainedReferences: 256,
  });
  assert.deepEqual(
    [DEPLOYMENT_ACTIVE_LIMIT, DEPLOYMENT_ARCHIVE_LIMIT, DEPLOYMENT_TOTAL_LIMIT, DEPLOYMENT_ARCHIVE_BATCH],
    [32, 16, 48, 8],
  );
  assert.equal(custody.UNTAGGED_IMAGE_LIMIT, 16);
  assert.equal(custody.IMAGE_INVENTORY_ROW_LIMIT, 272);
  assert.equal(custody.ADAPTER_HISTORY_LIMIT, 70);
  custody.assertAdapterHistoryCapacity(69, { reserve: 1 });
  custody.assertAdapterHistoryCapacity(70);
  assert.throws(() => custody.assertAdapterHistoryCapacity(70, { reserve: 1 }), /ADAPTER_HISTORY_CAPACITY/);
  assert.throws(() => custody.assertAdapterHistoryCapacity(71), /ADAPTER_HISTORY_CAPACITY/);
  assert.equal(custody.DEPLOY_RECORD_LIMIT, 262144);
  assert.equal(custody.RECOVERY_AUTHORITY_RECORD_LIMIT, 8 * 1024 ** 2);
  assert.equal(custody.RECOVERY_FUTURE_RECORD_RESERVE, 4 * 262144 + 65536);
});

for (const count of [129, 200, 256, 257]) {
  test(`retained reference and concrete inventory boundary ${count}`, () => {
    const retained = legacy(count),
      before = structuredClone(retained);
    const action = () => {
      const history = custody.retainedReferenceHistory({ legacy: retained });
      assert.equal(history.length, count);
      assert.equal(
        custody.assertImageCapacity(custody.parseImageInventory(inventory(history)), history),
        true,
      );
    };

    if (count <= 256) {
      action();
    } else {
      assert.throws(action, /IMAGE_REFERENCE_CAPACITY/);
      assert.throws(() => custody.parseImageInventory(inventory(retained)), /IMAGE_REFERENCE_CAPACITY/);
    }

    assert.deepEqual(retained, before, 'capacity must not delete or rewrite obligations');
  });
}

test('planned tags reserve concrete names through 256 but not 257', () => {
  const retained = legacy(254),
    observed = custody.parseImageInventory(inventory(retained));
  assert.equal(custody.assertImageCapacity(observed, retained, ['fixture:new-a', 'fixture:new-b']), true);
  assert.throws(
    () =>
      custody.assertImageCapacity(observed, retained, ['fixture:new-a', 'fixture:new-b', 'fixture:new-c']),
    /IMAGE_REFERENCE_CAPACITY/,
  );
  for (const tags of [[retained[0].tag], ['fixture:new', 'fixture:new'], ['malformed']]) {
    assert.throws(() => custody.assertImageCapacity(observed, retained, tags), /IMAGE_TAG_ALREADY_PRESENT/);
  }
  assert.equal(
    custody.assertImageCapacity(custody.parseImageInventory(inventory(legacy(256))), legacy(256)),
    true,
  );
  assert.throws(
    () =>
      custody.assertImageCapacity(custody.parseImageInventory(inventory(legacy(256))), legacy(256), [
        'fixture:new',
      ]),
    /IMAGE_REFERENCE_CAPACITY/,
  );
});

test('raw rows are bounded before deduplication and untagged16 remains independent', () => {
  const dangling = Array.from({ length: 16 }, (_, i) => ({ tag: '<none>:<none>', image: image(1000 + i) }));
  const observed = custody.parseImageInventory(inventory([...refs(256), ...dangling]));
  assert.equal(observed.rows, 272);
  assert.equal(observed.untagged.size, 16);
  assert.throws(
    () => custody.parseImageInventory(inventory([...dangling, { tag: '<none>:<none>', image: image(2000) }])),
    /UNTAGGED_IMAGE_CAPACITY/,
  );
  assert.equal(custody.parseImageInventory(inventory(Array(272).fill(refs(1)[0]))).concrete.size, 1);
  assert.throws(
    () => custody.parseImageInventory(inventory(Array(273).fill(refs(1)[0]))),
    /IMAGE_INVENTORY_ROWS/,
  );
  assert.throws(() => custody.parseImageInventory('x'.repeat(131073)), /IMAGE_INVENTORY_BYTES/);
});

test('larger census still rejects malformed rows, conflicting tags, missing and retargeted obligations', () => {
  const retained = legacy(200),
    text = inventory(retained);
  for (const row of [
    'bad',
    'fixture:bad\tbad',
    `fixture:bad\t${image(1)}\textra`,
    `<none>:tag\t${image(1)}`,
    '',
  ]) {
    assert.throws(() => custody.parseImageInventory(text + '\n' + row + '\n'), /IMAGE_INVENTORY_INVALID/);
  }
  assert.throws(
    () => custody.parseImageInventory(text + `\n${retained[0].tag}\t${image(999)}`),
    /IMAGE_INVENTORY_CONFLICT/,
  );
  for (const changed of [retained.slice(1), retained.map((r, i) => (i ? r : { ...r, image: image(999) }))]) {
    assert.throws(
      () => custody.assertImageCapacity(custody.parseImageInventory(inventory(changed)), retained),
      /IMAGE_REFERENCE_CAPACITY_OR_LOSS/,
    );
  }
  assert.throws(
    () => custody.referenceUnion([...retained, { ...retained[0], image: image(999) }]),
    /REFERENCE_CONFLICT/,
  );
});

test('completion origins remain direct original owners above128; earlier evidence obligations survive', () => {
  const n = nonce(2),
    next = nonce(3);
  const record = {
    version: 2,
    nonce: n,
    references: [{ name: 'web', tag: `dip-deploy-web:candidate-${n}`, image: image(999) }],
  };
  const owner = { nonce: n, sha256: 'b'.repeat(64), record };
  const retained = legacy(200),
    references = custody.retainedReferenceHistory({ legacy: retained, completions: [owner] });
  const plan = custody.createReferenceCustody({
    nonce: next,
    targets: ['web'],
    published: { web: image(999) },
    runtime: { web: image(999) },
    references,
  });
  const completion = {
    version: 3,
    nonce: next,
    referenceCustody: plan,
    ...custody.custodyCompletionReferences(plan, next, {
      web: { tag: plan.candidates[0].tag, image: image(1000), oldTag: plan.old[0].tag, oldImage: image(999) },
    }),
  };
  const borrower = { nonce: next, sha256: 'c'.repeat(64), record: completion };
  const history = custody.retainedReferenceHistory({ legacy: retained, completions: [owner, borrower] });
  assert.equal(history.length, 202);
  assert.deepEqual(history.find((r) => r.tag === record.references[0].tag).origin, {
    kind: 'adapter-completion',
    nonce: n,
    sha256: owner.sha256,
  });
  assert.equal(custody.assertImageCapacity(custody.parseImageInventory(inventory(history)), history), true);
  assert.throws(
    () => custody.retainedReferenceHistory({ legacy: retained, completions: [borrower] }),
    /BORROWED_ORIGIN_MISMATCH/,
  );
  assert.throws(
    () =>
      custody.retainedReferenceHistory({
        legacy: retained,
        completions: [{ ...owner, sha256: 'd'.repeat(64) }, borrower],
      }),
    /BORROWED_ORIGIN_MISMATCH/,
  );
  assert.throws(
    () => custody.assertImageCapacity(custody.parseImageInventory(inventory(history.slice(1))), history),
    /IMAGE_REFERENCE_CAPACITY_OR_LOSS/,
  );
  assert.throws(
    () => custody.retainedReferenceHistory({ completions: Array(71).fill(owner) }),
    /REFERENCE_HISTORY_SCOPE/,
  );
});
