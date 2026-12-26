import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { compareActiveObservation } from './non-ai-friendly-active-comparison.mjs';
import { JourneyGate, postAllowedPath, readAllowedHere, TOTAL_MS } from './non-ai-friendly-native.mjs';
import { ORIGIN, SCANS, CHECKS, TARGETS } from './public-product-live.mjs';
const own = '00000000-0000-4000-8000-000000000001';
const missing = '00000000-0000-4000-8000-000000000002';
const owner = { email: 'offline@example.invalid', password: 'offline-test-only' };
test('all generation/cancel/logout/provider/unknown mutations are denied before a registration permit', async () => {
  const gate = new JourneyGate(owner, () => true);
  for (const path of [
    `${SCANS}/${own}/llm/summary`,
    `${SCANS}/${own}/llm/chat`,
    `${SCANS}/${own}/llm/translation`,
    `${SCANS}/${own}/cancel`,
    '/api/v1/auth/logout',
    '/api/v1/preferences',
    'https://api.openai.com/v1/responses',
  ]) {
    assert.equal(postAllowedPath(path), false);
    await assert.rejects(gate.admit(path, {}));
  }
  assert.equal(gate.permit.used, false);
  assert.equal(await gate.admit('/api/v1/auth/register', owner), 'register');
  await assert.rejects(gate.admit('/api/v1/auth/register', owner));
});
test('one scan needs exact eligibility authority; spent launch cannot rearm or dispatch again', async () => {
  const gate = new JourneyGate(owner, () => true);
  gate.targetEnabled = true;
  const intent = {
    imageReference: TARGETS[0].reference,
    checks: [...CHECKS],
    scope: 'image',
    idempotencyKey: own,
  };
  await assert.rejects(gate.admit(SCANS, intent));
  gate.launches = 1;
  assert.throws(() => gate.arm());
  await assert.rejects(gate.admit(SCANS, intent));
});
test('GET guard is fixed8081 and only own data; external/8080/foreign report never dispatches', () => {
  const ids = new Set([own]);
  assert.equal(
    readAllowedHere(
      `${ORIGIN}${SCANS}/${own}/vuln?view=report-v1&limit=25&sort=severity%3Adesc`,
      ids,
      missing,
    ),
    true,
  );
  for (const url of [
    'http://127.0.0.1:8080/scans',
    'https://api.openai.com/v1/models',
    `${ORIGIN}${SCANS}/${missing}/vuln`,
  ]) {
    assert.equal(readAllowedHere(url, ids, missing), false);
  }
});
// Follow page imports and barrel exports without evaluating browser code or matching unrelated pages.
function pageSources(page) {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const config = ts.readConfigFile(`${root}tsconfig.json`, ts.sys.readFile);
  const { options } = ts.convertCompilerOptionsFromJson(config.config.compilerOptions, root);
  const files = new Set([`${root}src/pages/scans/${page}.tsx`]);
  const sources = [];
  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    sources.push(source);
    for (const { fileName } of ts.preProcessFile(source).importedFiles) {
      if (!fileName.startsWith('.') && !fileName.startsWith('@/')) {
        continue;
      }

      const path = ts.resolveModuleName(fileName, file, options, ts.sys).resolvedModule?.resolvedFileName;

      if (path?.startsWith(`${root}src/`)) {
        files.add(path);
      }
    }
  }

  return sources;
}

test('create selectors match the form; terminal progress has a disclosure and the frozen runner retains its original selector', () => {
  const runner = readFileSync(new URL('./non-ai-friendly-native.mjs', import.meta.url), 'utf8');
  const create = pageSources('ScanCreatePage');
  const detail = pageSources('ScanDetailPage');
  for (const label of ['Адрес образа в Docker Hub', 'Запустить проверку']) {
    assert.ok(
      create.some((source) => source.includes(label)),
      label,
    );
    assert.ok(runner.includes(label));
  }
  assert.ok(
    detail.some((source) =>
      /<details\b[^>]*>\s*<summary>Ход проверки<\/summary>\s*<ScanProgressPanel\b[^>]*\/>\s*<\/details>/.test(
        source,
      ),
    ),
  );
  assert.ok(runner.includes('Подробности · ход завершённой проверки'));
  assert.ok(runner.includes('sample.countsBottom <= 900'));
  assert.match(runner, /compareActiveObservation\(\s*before,\s*dom,\s*after,\s*CHECKS,\s*labels,/);
  const snapshot = { state: 'running', percent: null };
  assert.deepEqual(
    compareActiveObservation(snapshot, { state: 'running', hasBar: true, value: 50 }, snapshot, CHECKS, []),
    { kind: 'invalid', reason: 'non-indeterminate-native-progress' },
  );
});
test('bounded hard guard precedes dispatch; no screenshot/private evidence or recovery relaunch', () => {
  const source = readFileSync(new URL('./non-ai-friendly-native.mjs', import.meta.url), 'utf8');
  assert.equal(TOTAL_MS, 360000);
  assert.ok(
    source.indexOf("method === 'POST' && url.pathname.includes('/llm/')") <
      source.indexOf('const kind = await gate.admit'),
  );
  assert.ok(source.includes('assert.equal(state.http.scanPOST++, 0)'));
  assert.ok(source.includes("observeRunnerTask(close(), 'deadline-close', recordAsyncFailure)"));
  assert.match(source, /if \(!launched && !scanId\) \{\s*return;\s*\}/);
  for (const forbidden of [
    /\.screenshot\(/,
    /route\.fulfill\(/,
    /storageState\s*\(/,
    /writeFile\(/,
    /console\.(?:log|error)\([^\n]*(?:owner|password|cookie)/,
  ]) {
    assert.equal(forbidden.test(source), false);
  }
});
test('same-session continuation has no launch/account/provider authority or private screenshots', () => {
  const source = readFileSync(new URL('./non-ai-friendly-readonly.mjs', import.meta.url), 'utf8');
  assert.ok(source.includes('state.http.registerPOST === 1 && state.http.scanPOST === 1'));
  for (const forbidden of [
    /\.screenshot\(/,
    /storageState\s*\(/,
    /route\.fulfill\(/,
    /gate\.arm\(/,
    /method:\s*['"]POST['"]/,
    /getByRole\(['"]button['"],\s*\{\s*name:\s*['"]Запустить/,
  ]) {
    assert.equal(forbidden.test(source), false);
  }
  assert.ok(source.includes("sourceStage = 'decode-report'"));
  assert.ok(source.includes("sourceStage = 'visible-card'"));
  assert.ok(source.includes("sourceStage = 'source-assessments'"));
});
