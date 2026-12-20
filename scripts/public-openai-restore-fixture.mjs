// OFFLINE TEST SUPPORT ONLY. No production imports this module; no CLI or engine fallback.
// Only public code is loaded. All state must be a disposable OS-temp fake-engine fixture.
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join, relative, isAbsolute, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire, isBuiltin } from 'node:module';
import ts from 'typescript';
import {
  OPENAI_PREBUILD_RESTORE,
  OPENAI_FAILED_FENCED,
  OPENAI_FAILED_READY_WORKER,
} from './public-openai-prebuild-restore.mjs';
import { runIsolatedDocker, STATE } from './public-image-stand.mjs';

const productionUrl = new URL('./public-openai-prebuild-restore.mjs', import.meta.url);
const productionRoot = dirname(dirname(fileURLToPath(productionUrl)));
const require = createRequire(import.meta.url);
const hex = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const canonical = (value) =>
  Array.isArray(value)
    ? value.map(canonical)
    : value && typeof value === 'object'
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((key) => [key, canonical(value[key])]),
        )
      : value;
const digest = (value) =>
  createHash('sha256')
    .update(JSON.stringify(canonical(value)))
    .digest('hex');

function temporaryDirectory(path) {
  assert.equal(typeof path, 'string');
  const real = fs.realpathSync(path),
    parent = fs.realpathSync(tmpdir()),
    rel = relative(parent, real);
  assert.ok(
    rel && rel !== '..' && !rel.startsWith('../') && !isAbsolute(rel),
    'fixture must be below OS tmpdir',
  );
  assert.notEqual(real, productionRoot);
  assert.ok(fs.statSync(real).isDirectory());

  return real;
}

function json(path, limit = 65536) {
  const s = fs.lstatSync(path);
  assert.ok(s.isFile() && !s.isSymbolicLink() && s.uid === process.getuid() && s.size <= limit);

  return JSON.parse(fs.readFileSync(path, 'utf8'));
}

// expectedReview/source MUST come from the first production-path synthetic check,
// not from recomputing authority after a test mutation. The hash check is not bypassed.
export function constructOpenAiRestoreFixtureBinding({ root, expectedReview, expectedSource, helper }) {
  const fixtureRoot = temporaryDirectory(root);
  assert.equal(fs.realpathSync(root), resolve(root), 'use the real fixture root, not a symlink alias');
  assert.ok(hex(expectedReview) && hex(expectedSource));
  const path = join(
    fixtureRoot,
    STATE,
    'llm-deployments',
    OPENAI_PREBUILD_RESTORE.audit,
    OPENAI_PREBUILD_RESTORE.attempt,
  );
  const authority = json(join(path, 'authority.json'));
  assert.equal(
    digest(authority),
    expectedReview,
    'saved synthetic authority must equal the previously reviewed hash',
  );
  assert.equal(authority.source, expectedSource);
  assert.equal(authority.audit, OPENAI_PREBUILD_RESTORE.audit);
  assert.equal(authority.kind, OPENAI_PREBUILD_RESTORE.authority);
  assert.equal(authority.historicalPeerAuthority, false);
  const receipt = json(join(path, 'helper-fenced.json'));
  const manifest = json(join(path, 'fenced/core/private-manifest.json'));
  const partial = fs.lstatSync(join(path, 'fenced/core/.ledger.sqlite.exporting'));
  assert.ok(
    partial.isFile() &&
      !partial.isSymbolicLink() &&
      partial.size > 0 &&
      partial.size < manifest.receipt.ledger.bytes,
  );
  assert.ok(hex(receipt.id));
  assert.equal(helper.Id, receipt.id);
  assert.equal(helper.Image, receipt.image);
  assert.equal(helper.State.Status, 'exited');
  assert.equal(helper.State.Running, false);
  assert.equal(helper.State.ExitCode, 73);
  assert.equal(helper.RestartCount, 0);
  assert.ok(
    Number.isFinite(Date.parse(helper.State.StartedAt)) &&
      Number.isFinite(Date.parse(helper.State.FinishedAt)),
  );

  return Object.freeze({
    review: expectedReview,
    source: expectedSource,
    helper: receipt.id,
    startedAt: helper.State.StartedAt,
    finishedAt: helper.State.FinishedAt,
    partialBytes: partial.size,
    ledgerBytes: manifest.receipt.ledger.bytes,
    attempt: OPENAI_FAILED_FENCED.attempt,
  });
}

export function constructOpenAiReadyWorkerFixtureBinding({
  root,
  expectedReview,
  expectedSource,
  helper,
  expectedContinuationSource,
  worker,
}) {
  const failedFenced = constructOpenAiRestoreFixtureBinding({ root, expectedReview, expectedSource, helper });
  assert.ok(hex(expectedContinuationSource));
  const path = join(
    temporaryDirectory(root),
    STATE,
    'llm-deployments',
    OPENAI_PREBUILD_RESTORE.audit,
    OPENAI_FAILED_FENCED.attempt,
  );
  const authority = json(join(path, 'authority.json')),
    started = json(join(path, 'started-worker.json'));
  assert.equal(authority.savedReview, expectedReview);
  assert.equal(authority.savedSource, expectedSource);
  assert.equal(authority.qualifiedSource, expectedContinuationSource);
  const peer = authority.authority.peers.find((p) => p.name === 'worker');
  assert.ok(peer && hex(peer.id));
  assert.equal(worker.Id, peer.id);
  assert.equal(worker.Image, peer.image);
  assert.deepEqual(started, {
    version: 1,
    id: worker.Id,
    epoch: [
      worker.Id,
      worker.State.StartedAt,
      worker.State.FinishedAt,
      worker.State.Pid,
      worker.RestartCount,
      worker.State.Running,
      worker.State.Status,
      worker.State.ExitCode,
      worker.State.Error,
    ],
  });
  assert.equal(worker.State.Running, true);
  assert.equal(worker.RestartCount, 0);
  assert.ok(Number.isFinite(Date.parse(worker.State.StartedAt)) && worker.State.StartedAt !== peer.epoch[1]);

  return Object.freeze({
    failedFenced,
    readyWorker: Object.freeze({
      source: expectedContinuationSource,
      worker: worker.Id,
      startedAt: worker.State.StartedAt,
      attempt: OPENAI_FAILED_READY_WORKER.attempt,
    }),
  });
}

// AST edits are limited to incident-constant initializers and import resolution.
// Do not replace strings globally: embedded native helper programs contain imports.
function fixtureModule(source, binding, readyBinding) {
  const ast = ts.createSourceFile('restore.mjs', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  assert.equal(ast.parseDiagnostics.length, 0);
  const edits = [];
  let constants = 0;
  const visit = (node) => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      (node.name.text === 'OPENAI_FAILED_FENCED' ||
        (readyBinding && node.name.text === 'OPENAI_FAILED_READY_WORKER'))
    ) {
      assert.ok(
        node.initializer &&
          ts.isCallExpression(node.initializer) &&
          node.initializer.expression.getText(ast) === 'Object.freeze',
      );
      const value = node.name.text === 'OPENAI_FAILED_FENCED' ? binding : readyBinding;
      edits.push({
        start: node.initializer.getStart(ast),
        end: node.initializer.end,
        text: 'Object.freeze(' + JSON.stringify(value) + ')',
      });
      constants++;
    }

    if (ts.isImportDeclaration(node)) {
      assert.ok(ts.isStringLiteral(node.moduleSpecifier));
      const spec = node.moduleSpecifier.text;
      let target;

      if (spec.startsWith('.')) {
        target = new URL(spec, productionUrl).href;
      } else if (spec === 'typescript') {
        target = pathToFileURL(require.resolve('typescript')).href;
      } else {
        assert.ok(isBuiltin(spec), 'unexpected production import');
      }

      if (target) {
        edits.push({
          start: node.moduleSpecifier.getStart(ast),
          end: node.moduleSpecifier.end,
          text: JSON.stringify(target),
        });
      }
    }

    if (
      ts.isPropertyAccessExpression(node) &&
      node.name.text === 'url' &&
      ts.isMetaProperty(node.expression) &&
      node.expression.keywordToken === ts.SyntaxKind.ImportKeyword
    ) {
      edits.push({ start: node.getStart(ast), end: node.end, text: JSON.stringify(productionUrl.href) });
    }

    ts.forEachChild(node, visit);
  };
  visit(ast);
  assert.equal(constants, readyBinding ? 2 : 1);
  for (const edit of edits.sort((a, b) => b.start - a.start)) {
    source = source.slice(0, edit.start) + edit.text + source.slice(edit.end);
  }

  return source;
}

// No raw module with default Docker/fetch options is returned. Every entry below
// reuses mandatory caller-supplied fake run/request/Database and a temporary root.
export async function loadOpenAiRestoreContinuationFixture(input) {
  return loadFixture(input, false);
}
export async function loadOpenAiReadyWorkerContinuationFixture(input) {
  return loadFixture(input, true);
}
async function loadFixture(
  { options, expectedReview, expectedSource, helper, expectedContinuationSource, worker },
  readyWorker,
) {
  const root = temporaryDirectory(options.root),
    home = temporaryDirectory(options.home);
  assert.equal(root, options.root);
  assert.equal(home, options.home);
  assert.equal(typeof options.run, 'function');
  assert.notEqual(options.run, runIsolatedDocker);
  assert.equal(typeof options.request, 'function');
  assert.equal(typeof options.Database, 'function');
  const binding = constructOpenAiRestoreFixtureBinding({ root, expectedReview, expectedSource, helper });
  const readyBinding = readyWorker
    ? constructOpenAiReadyWorkerFixtureBinding({
        root,
        expectedReview,
        expectedSource,
        helper,
        expectedContinuationSource,
        worker,
      }).readyWorker
    : null;
  const source = fs.readFileSync(productionUrl, 'utf8');
  const module = await import(
    'data:text/javascript;base64,' +
      Buffer.from(fixtureModule(source, binding, readyBinding)).toString('base64')
  );
  const injected = () => {
    assert.equal(temporaryDirectory(options.root), root);
    assert.equal(options.root, root);
    assert.equal(temporaryDirectory(options.home), home);
    assert.equal(options.home, home);
    assert.equal(typeof options.run, 'function');
    assert.notEqual(options.run, runIsolatedDocker);
    assert.equal(typeof options.request, 'function');
    assert.equal(typeof options.Database, 'function');

    return { ...options, root, home, ambient: {} };
  };
  const suffix = readyWorker ? 'ready-worker' : 'fenced';

  return Object.freeze({
    binding,
    ...(readyBinding ? { readyBinding } : {}),
    check: () =>
      module.openAiPrebuildRestore(
        ['check-restore-v5-' + suffix, '--audit', OPENAI_PREBUILD_RESTORE.audit],
        injected(),
      ),
    prepare: () =>
      module.prepareOpenAiRestoreV5({
        ...injected(),
        continueFailedFenced: !readyWorker,
        continueReadyWorker: readyWorker,
      }),
    continue: (source) =>
      module.openAiPrebuildRestore(
        [
          'continue-restore-v5-' + suffix,
          '--audit',
          OPENAI_PREBUILD_RESTORE.audit,
          '--review',
          binding.review,
          '--source',
          source,
          '--ack-saved-authority',
          '--ack-restore-v5-only',
        ],
        injected(),
      ),
  });
}
