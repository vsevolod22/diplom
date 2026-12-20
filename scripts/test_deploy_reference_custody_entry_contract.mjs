// Pure offline contract tests; digest positions are authenticated by the caller.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import * as custody from './deploy-reference-custody.mjs';

const sha = (value) => createHash('sha256').update(value).digest('hex');
const legacyPaths = [
  'deploy.mjs',
  'deploy-core.mjs',
  'deploy-adapter-stores.mjs',
  'public-llm-stand.mjs',
  'deploy-supervisor.mjs',
  'deploy-authority.mjs',
  'deploy-reference-custody.mjs',
];
const currentPaths = [...legacyPaths, 'deploy-image-retirements.mjs'];
const entries = (count, label) => Array.from({ length: count }, (_, i) => sha(label + ' entry ' + i));
const files = [
  { path: 'server/api/src/main.ts', digest: sha('api') },
  { path: 'src/main.tsx', digest: sha('web') },
  { path: 'scripts/deploy-core.mjs', digest: sha('orchestration') },
];
const args = (original = 7, current = 7) => ({
  originalSource: sha(JSON.stringify(files)),
  files,
  originalAdapter: sha('old adapter'),
  originalEntrySources: entries(original, 'old'),
  currentAdapter: sha('current adapter'),
  currentEntrySources: entries(current, 'current'),
});
const rejected = (value) =>
  assert.throws(
    () => custody.candidateSourceEquivalence(value),
    (error) =>
      error.message === 'CANDIDATE_ORCHESTRATION_PROOF' &&
      custody.referenceCustodyDiagnostic(error) === 'CANDIDATE_ORCHESTRATION_PROOF',
  );

test('contracts are exactly versioned legacy-7 and current-8, with immutable ordered paths', () => {
  assert.deepEqual(custody.CANDIDATE_ENTRY_SOURCE_CONTRACTS, [
    { version: 1, paths: legacyPaths },
    { version: 2, paths: currentPaths },
  ]);
  assert.ok(Object.isFrozen(custody.CANDIDATE_ENTRY_SOURCE_CONTRACTS));
  for (const contract of custody.CANDIDATE_ENTRY_SOURCE_CONTRACTS) {
    assert.ok(Object.isFrozen(contract));
    assert.ok(Object.isFrozen(contract.paths));
    assert.throws(() => contract.paths.push('unknown.mjs'), TypeError);
  }
});

test('both actual adapter producers use the exact current-8 positional contract', () => {
  const tree = ts.createSourceFile(
      'deploy-adapter.mjs',
      readFileSync(new URL('./deploy-adapter.mjs', import.meta.url), 'utf8'),
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.JS,
    ),
    producers = [];
  function visit(node) {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === 'entryProofs') {
      const call = node.initializer;
      assert.ok(
        ts.isCallExpression(call) &&
          ts.isPropertyAccessExpression(call.expression) &&
          call.expression.name.text === 'map',
      );
      const paths = call.expression.expression;
      assert.ok(ts.isArrayLiteralExpression(paths));
      assert.ok(paths.elements.every(ts.isStringLiteral));
      producers.push(paths.elements.map((n) => n.text));
    }

    ts.forEachChild(node, visit);
  }

  visit(tree);
  assert.deepEqual(producers, [currentPaths, currentPaths]);
});

test('legacy 7/7 reconstructs the exact old version1 wire object and JSON key order', () => {
  const input = args(),
    shippedFiles = files.slice(0, 2);
  const old = {
    version: 1,
    basis: 'exact-sealed-ordered-source-path-digests',
    originalSource: input.originalSource,
    currentSource: input.originalSource,
    originalAdapter: input.originalAdapter,
    originalEntrySources: input.originalEntrySources,
    currentAdapter: input.currentAdapter,
    currentEntrySources: input.currentEntrySources,
    shippedFiles,
    shippedSource: sha(JSON.stringify(shippedFiles)),
  };
  assert.deepEqual(custody.candidateSourceEquivalence(input), old);
  assert.equal(JSON.stringify(custody.candidateSourceEquivalence(input)), JSON.stringify(old));
});

for (const [original, current] of [
  [7, 8],
  [8, 7],
  [8, 8],
]) {
  test('exact ' + original + '/' + current + ' preserves both commitments and labels each shape', () => {
    const input = args(original, current),
      before = structuredClone(input),
      proof = custody.candidateSourceEquivalence(input);
    assert.equal(proof.version, 2);
    assert.deepEqual(proof.entrySourceVersions, {
      original: original === 7 ? 1 : 2,
      current: current === 7 ? 1 : 2,
    });
    assert.deepEqual(proof.originalEntrySources, input.originalEntrySources);
    assert.deepEqual(proof.currentEntrySources, input.currentEntrySources);
    assert.equal(proof.currentSource, input.originalSource);
    assert.equal(proof.shippedSource, sha(JSON.stringify(files.slice(0, 2))));
    assert.deepEqual(input, before);
    assert.deepEqual(custody.candidateSourceEquivalence(JSON.parse(JSON.stringify(input))), proof);
  });
}

for (const field of ['originalEntrySources', 'currentEntrySources']) {
  for (const count of [0, 1, 6, 9, 10]) {
    test(field + ' refuses unknown/missing entry count ' + count, () => {
      rejected({ ...args(), [field]: entries(count, 'bad') });
    });
  }
  for (const count of [7, 8]) {
    for (const fault of [
      'duplicate',
      'hole',
      'undefined',
      'null',
      'short',
      'long',
      'uppercase',
      'nonhex',
      'named-row',
      'versioned-envelope',
      'unknown-property',
      'symbol-property',
    ]) {
      test(field + ' exact' + count + ' refuses ' + fault, () => {
        const input = args(count, count),
          rows = input[field];

        if (fault === 'duplicate') {
          rows[count - 1] = rows[0];
        }

        if (fault === 'hole') {
          delete rows[count - 1];
        }

        if (fault === 'undefined') {
          rows[0] = undefined;
        }

        if (fault === 'null') {
          rows[0] = null;
        }

        if (fault === 'short') {
          rows[0] = 'a'.repeat(63);
        }

        if (fault === 'long') {
          rows[0] = 'a'.repeat(65);
        }

        if (fault === 'uppercase') {
          rows[0] = 'A'.repeat(64);
        }

        if (fault === 'nonhex') {
          rows[0] = 'g'.repeat(64);
        }

        if (fault === 'named-row') {
          rows[0] = { path: 'unknown.mjs', digest: sha('unknown') };
        }

        if (fault === 'versioned-envelope') {
          input[field] = { version: 99, entries: rows };
        }

        if (fault === 'unknown-property') {
          rows.unknown = sha('unknown');
        }

        if (fault === 'symbol-property') {
          rows[Symbol('unknown')] = sha('unknown');
        }

        rejected(input);
      });
    }
  }
}
for (const field of ['originalAdapter', 'currentAdapter']) {
  test(field + ' still requires a valid adapter commitment', () =>
    rejected({ ...args(8, 8), [field]: 'not a digest' }),
  );
}
test('known entry shape cannot excuse changed, reordered or missing committed source bytes', () => {
  for (const changed of [
    [...files].reverse(),
    files.slice(0, -1),
    files.map((r, i) => (i === 0 ? { ...r, digest: sha('changed') } : r)),
  ]) {
    assert.throws(
      () => custody.candidateSourceEquivalence({ ...args(8, 8), files: changed }),
      /CANDIDATE_SOURCE_EQUIVALENCE_UNPROVEN/,
    );
  }
});
