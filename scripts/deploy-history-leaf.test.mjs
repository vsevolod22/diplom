import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import * as leaf from './deploy-history-leaf.mjs';
import * as adapter from './deploy-adapter.mjs';
import { namespaceMetadata, nonce, write } from './current-namespace-test.fixture.mjs';
import { createReferenceCustody, custodyCompletionReferences } from './deploy-reference-custody.mjs';
import { retirementReference } from './deploy-image-retirements.mjs';

const hash = (value) => createHash('sha256').update(value).digest('hex');
const read = (path) => JSON.parse(fs.readFileSync(path, 'utf8'));
const capture = (h) => leaf.captureBuildHistory(h.f.root, null, h.legacyReferences);
function caught(work) {
  try {
    work();
  } catch (error) {
    return error;
  }
  assert.fail('expected refusal');
}

test('HISTORY LEAF preserves exact strict evidence and legacy origin functions and adapter export identity', () => {
  assert.equal(adapter.captureBuildHistory, leaf.captureBuildHistory);
  const expected = {
    evidenceIndex: 'a5cba06f20b6d1ecb4a1cbd1118cd296599b158a80e7fb67489df29d8f1cc4a0',
    legacyReferenceOrigins: '65c3eb39568e4b4c488a67034fe66a1b4f68ebb7e964352daf61732108eba7b8',
  };
  for (const [name, sha] of Object.entries(expected)) {
    assert.equal(hash(leaf[name].toString()), sha);
    assert.equal(adapter[name], leaf[name]);
  }
});
for (const outcome of ['published', 'old-restored', 'pre-mutation-aborted']) {
  test('HISTORY LEAF preserves version2 outcome ' + outcome, (t) => {
    const h = namespaceMetadata(t, { adapter: false }),
      im = h.image('api', 'dip-deploy-api:candidate-' + nonce(4), outcome);
    h.completion(nonce(4), { outcome, references: [{ name: 'api', tag: im.RepoTags[0], image: im.Id }] });
    const history = capture(h);
    assert.equal(history.count, 1);
    assert.equal(history.references.length, 5);
    history.verify();
    assert.equal(history.completions[0].record.outcome, outcome);
  });
}
function withCustody(t, version) {
  const h = namespaceMetadata(t, { adapter: version === 4 }),
    previous = capture(h),
    id = nonce(5);
  const old = h.legacyReferences.find((r) => r.name === 'api');
  const candidate =
    version === 4
      ? previous.references.find((r) => r.origin.kind === 'adapter-completion')
      : {
          name: 'api',
          tag: 'dip-deploy-api:candidate-' + id,
          image: h.image('api', 'dip-deploy-api:candidate-' + id, 'owned-candidate').Id,
        };
  const custody = createReferenceCustody({
    nonce: id,
    targets: ['api'],
    published: { api: old.image },
    runtime: { api: old.image },
    references: previous.references,
    ...(version === 4 ? { candidateReferences: [candidate] } : {}),
  });
  const candidates = {
    api: { oldTag: custody.old[0].tag, oldImage: old.image, tag: candidate.tag, image: candidate.image },
  };
  const refs = custodyCompletionReferences(custody, id, candidates);
  const own = h.completion(id, { version, referenceCustody: custody, ...refs });

  return { h, own, old, candidate, custody };
}

for (const version of [3, 4]) {
  test('HISTORY LEAF validates rich custody and direct original origins v' + version, (t) => {
    const { h, own, candidate } = withCustody(t, version),
      history = capture(h);
    history.verify();
    assert.equal(history.completions.find((c) => c.nonce === own.nonce).record.version, version);
    const ref = history.references.find((r) => r.tag === candidate.tag);
    assert.equal(ref.origin.kind, 'adapter-completion');
    assert.equal(ref.origin.nonce, version === 4 ? nonce(2) : own.nonce);
    assert.equal(history.references.filter((r) => r.origin.kind === 'llm-retention').length, 4);
  });
}

test('HISTORY LEAF borrowed origin cannot be replaced by a self-consistent forged receipt chain', (t) => {
  const { h, own } = withCustody(t, 4),
    path = join(own.dir, 'complete.json'),
    record = read(path);
  record.referenceCustody.candidates[0].origin.sha256 = 'f'.repeat(64);
  record.borrowedReferences.find((r) => r.name === 'api' && r.tag.includes(':candidate-')).origin.sha256 =
    'f'.repeat(64);
  write(join(own.dir, 'reference-custody.json'), record.referenceCustody);
  record.evidence = leaf.evidenceIndex(own.dir);
  write(path, record);
  assert.match(caught(() => capture(h)).message, /BORROWED_ORIGIN_MISMATCH/);
});

for (const [fault, code] of [
  ['outcome', 'ADAPTER_HISTORY_INCOMPLETE'],
  ['nonce', 'ADAPTER_HISTORY_INCOMPLETE'],
  ['version', 'ADAPTER_HISTORY_INCOMPLETE'],
  ['evidence', 'ADAPTER_HISTORY_EVIDENCE_CHANGED'],
  ['owner', 'ADAPTER_HISTORY_OWNER_MISMATCH'],
  ['lock-extra', 'ADAPTER_HISTORY_LOCK_ARCHIVE_INVALID'],
  ['file-mode', 'FILE_UNSAFE'],
  ['directory-mode', 'STATE_DIRECTORY_UNSAFE'],
  ['hardlink', 'EVIDENCE_FILE'],
]) {
  test('HISTORY LEAF error code and adapter diagnostic parity: ' + fault, (t) => {
    const h = namespaceMetadata(t),
      dir = h.adapterCompletion.dir,
      path = join(dir, 'complete.json'),
      record = read(path);

    if (fault === 'outcome') {
      record.outcome = 'held';
      write(path, record);
    }

    if (fault === 'nonce') {
      record.nonce = nonce(77);
      write(path, record);
    }

    if (fault === 'version') {
      record.version = 1;
      write(path, record);
    }

    if (fault === 'evidence') {
      write(join(dir, 'proof.json'), { changed: true });
    }

    if (fault === 'owner') {
      write(join(dir, 'operation.lock/deploy-adapter-owner.json'), {
        version: 2,
        nonce: nonce(77),
        kind: 'preserving-deployment',
      });
    }

    if (fault === 'lock-extra') {
      write(join(dir, 'operation.lock/extra.json'), {});
    }

    if (fault === 'file-mode') {
      fs.chmodSync(path, 0o644);
    }

    if (fault === 'directory-mode') {
      fs.chmodSync(dir, 0o755);
    }

    if (fault === 'hardlink') {
      fs.linkSync(join(dir, 'proof.json'), join(dir, 'proof-copy.json'));
    }

    const error = caught(() => capture(h));
    assert.equal(error.message, code);
    assert.deepEqual(leaf.deploymentHistoryDiagnostic(error), { code });
    assert.deepEqual(adapter.deployAdapterDiagnostic(error), { code });
  });
}

for (const fault of [
  'completion',
  'evidence',
  'owner',
  'new-history',
  'retirement',
  'retirement-membership',
]) {
  test('HISTORY LEAF captured history refuses subsequent ' + fault + ' drift', (t) => {
    const h = namespaceMetadata(t),
      path = h.retire([h.legacyReferences[0]]),
      history = capture(h),
      dir = h.adapterCompletion.dir;

    if (fault === 'completion') {
      fs.appendFileSync(join(dir, 'complete.json'), '\n');
    }

    if (fault === 'evidence') {
      fs.appendFileSync(join(dir, 'proof.json'), '\n');
    }

    if (fault === 'owner') {
      fs.appendFileSync(join(dir, 'operation.lock/deploy-adapter-owner.json'), '\n');
    }

    if (fault === 'new-history') {
      h.completion(nonce(9), { references: [] });
    }

    if (fault === 'retirement') {
      fs.appendFileSync(path, '\n');
    }

    if (fault === 'retirement-membership') {
      fs.unlinkSync(path);
    }

    assert.throws(history.verify);
  });
}

test('HISTORY LEAF retirement changes only live obligations, preserving original references/origins', (t) => {
  const h = namespaceMetadata(t),
    original = capture(h),
    retired = original.references.slice(0, 2),
    before = JSON.stringify(original.allReferences);
  h.retire(retired);
  const current = capture(h);
  assert.equal(JSON.stringify(current.allReferences), before);
  assert.deepEqual(
    current.references,
    original.references.filter((r) => !retired.some((v) => v.tag === r.tag)),
  );
  for (const ref of retired) {
    assert(current.retiredTags.has(ref.tag));
  }
  assert.deepEqual(
    current.allReferences.map(retirementReference),
    original.allReferences.map(retirementReference),
  );
});
for (const fault of ['origin', 'image', 'unknown', 'duplicate', 'ack']) {
  test('HISTORY LEAF exact retirement parser still refuses ' + fault, (t) => {
    const h = namespaceMetadata(t),
      ref = h.legacyReferences[0],
      path = h.retire([ref]),
      record = read(path);

    if (fault === 'origin') {
      record.references[0].origin.sha256 = 'f'.repeat(64);
    }

    if (fault === 'image') {
      record.references[0].image = 'sha256:' + 'f'.repeat(64);
    }

    if (fault === 'unknown') {
      record.references[0].tag = 'dip-deploy-api:unreceipted';
    }

    if (fault === 'duplicate') {
      record.references.push(record.references[0]);
    }

    if (fault === 'ack') {
      record.acknowledgement = 'yes';
    }

    write(path, record);
    assert.match(caught(() => capture(h)).message, /IMAGE_RETIREMENT_INVALID/);
  });
}

test('HISTORY LEAF evidence excludes only original root completion/archived lock and retains deadline checks', (t) => {
  const h = namespaceMetadata(t),
    dir = h.adapterCompletion.dir;
  let checks = 0;
  const index = leaf.evidenceIndex(dir, () => {
    checks++;
  });
  assert.deepEqual(
    index.map((r) => r.path),
    ['proof.json'],
  );
  assert(checks >= 4);
  const sentinel = Error('OWNED_TEST_DEADLINE');
  assert.equal(
    caught(() =>
      leaf.evidenceIndex(dir, () => {
        throw sentinel;
      }),
    ),
    sentinel,
  );
  assert.equal(
    caught(() =>
      leaf.captureBuildHistory(h.f.root, null, h.legacyReferences, () => {
        throw sentinel;
      }),
    ),
    sentinel,
  );
});
