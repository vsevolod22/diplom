import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { JourneyGate, postAllowedPath, readAllowedHere, TOTAL_MS } from './non-ai-batch-acceptance.mjs';
import { ORIGIN, SCANS } from './public-product-live.mjs';
const own = '00000000-0000-4000-8000-000000000001';
const foreign = '00000000-0000-4000-8000-000000000002';
const owner = { email: 'offline@example.invalid', password: 'offline-test-only' };
test('all LLM/provider/preferences/unknown mutations fail before spending authority', async () => {
  const gate = new JourneyGate(owner, () => true);
  for (const path of [
    `${SCANS}/${own}/llm/summary`,
    `${SCANS}/${own}/llm/chat`,
    `${SCANS}/${own}/llm/translation`,
    '/api/v1/preferences',
    '/api/v1/auth/login',
    'https://api.openai.com/v1/responses',
  ]) {
    assert.equal(postAllowedPath(path), false);
    await assert.rejects(gate.admit(path, {}));
  }
  assert.equal(gate.permit.used, false);
  assert.equal(gate.launches, 0);
  assert.equal(await gate.admit('/api/v1/auth/register', owner), 'register');
  await assert.rejects(gate.admit('/api/v1/auth/register', owner));
});
test('cancel needs exact explicitly armed own ID, empty body, active session and is single-use', async () => {
  const gate = new JourneyGate(owner, () => true);
  await assert.rejects(gate.admit(`${SCANS}/${own}/cancel`, {}));
  gate.ownCancel = own;
  gate.cancelArmed = true;
  await assert.rejects(gate.admit(`${SCANS}/${foreign}/cancel`, {}));
  await assert.rejects(gate.admit(`${SCANS}/${own}/cancel`, { force: true }));
  assert.equal(await gate.admit(`${SCANS}/${own}/cancel`, {}), 'cancel');
  await assert.rejects(gate.admit(`${SCANS}/${own}/cancel`, {}));
  const inactive = new JourneyGate(owner, () => false);
  inactive.cancelArmed = true;
  inactive.ownCancel = own;
  await assert.rejects(inactive.admit(`${SCANS}/${own}/cancel`, {}));
});
test('logout explicitly armed, single-use; foreign ports/provider/foreign scan reads denied', async () => {
  const gate = new JourneyGate(owner, () => true);
  await assert.rejects(gate.admit('/api/v1/auth/logout', {}));
  gate.logoutArmed = true;
  assert.equal(await gate.admit('/api/v1/auth/logout', {}), 'logout');
  await assert.rejects(gate.admit('/api/v1/auth/logout', {}));
  const ids = new Set([own]);
  assert.equal(readAllowedHere(`${ORIGIN}${SCANS}/${own}`, ids, foreign), true);
  assert.equal(readAllowedHere('http://127.0.0.1:8080/scans', ids, foreign), false);
  assert.equal(readAllowedHere('https://api.openai.com/v1/models', ids, foreign), false);
  assert.equal(readAllowedHere(`${ORIGIN}${SCANS}/${foreign}/results`, ids, foreign), false);
});
test('bounded runner hardblocks before dispatch, caps total launches and never persists private evidence', () => {
  const source = readFileSync(new URL('./non-ai-batch-acceptance.mjs', import.meta.url), 'utf8');
  assert.equal(TOTAL_MS, 480000);
  assert.ok(
    source.indexOf("method === 'POST' && url.pathname.includes('/llm/')") <
      source.indexOf('const kind = await gate.admit'),
  );
  assert.match(source, /assert\.ok\(state\.launches < 2\);\s+state\.launches\+\+/);
  assert.ok(source.includes('assert.equal(state.launches, 2)'));
  assert.match(source, /\{\s*timeout: 90000,?\s*\}\)\s*\.catch\(\(\) => null\)/);
  assert.ok(source.includes("observeRunnerTask(close(), 'deadline-close', recordAsyncFailure)"));
  assert.ok(source.includes("observeRunnerTask(close(), 'ipc-finish', recordAsyncFailure)"));
  assert.match(source, /'ipc-diagnose',\s+recordAsyncFailure/);
  for (const forbidden of [
    /\.screenshot\(/,
    /storageState\s*\(/,
    /route\.fulfill\(/,
    /writeFile\(/,
    /console\.(?:log|error)\([^\n]*(?:owner|password|cookie)/,
  ]) {
    assert.equal(forbidden.test(source), false);
  }
});
