import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { JourneyGate, postAllowedPath, readAllowedHere, TOTAL_MS, tabTo } from './non-ai-journey-audit.mjs';
import { ORIGIN, SCANS, TARGETS, CHECKS } from './public-product-live.mjs';
const id = '00000000-0000-4000-8000-000000000001';
const missing = '00000000-0000-4000-8000-000000000002';
const owner = { email: 'offline@example.invalid', password: 'offline-only' };
test('all LLM, preferences, cancellation and unknown POST paths refuse before a registration permit', async () => {
  const gate = new JourneyGate(owner, () => true);
  for (const path of [
    `${SCANS}/${id}/llm/summary`,
    `${SCANS}/${id}/llm/chat`,
    `${SCANS}/${id}/llm/translation`,
    `${SCANS}/${id}/cancel`,
    '/api/v1/auth/logout',
    '/api/v1/preferences',
    '/api/v1/auth/register?extra=1',
  ]) {
    assert.equal(postAllowedPath(path), false);
    await assert.rejects(gate.admit(path, owner));
  }
  assert.equal(gate.accounts, 0);
  assert.equal(gate.launches, 0);
  assert.equal(gate.permit.used, false);
  assert.equal(await gate.admit('/api/v1/auth/register', owner), 'register');
  await assert.rejects(gate.admit('/api/v1/auth/register', owner));
});
test('no scan can launch without exact armed eligibility authority or with foreign target/checks', async () => {
  const gate = new JourneyGate(owner, () => true);
  gate.targetEnabled = true;
  const intent = {
    imageReference: TARGETS[0].reference,
    checks: [...CHECKS],
    scope: 'image',
    idempotencyKey: id,
  };
  await assert.rejects(gate.admit(SCANS, intent));
  await assert.rejects(
    gate.admit(`${SCANS}/images/eligibility`, { imageReference: TARGETS[1].reference, checks: [...CHECKS] }),
  );
  await assert.rejects(
    gate.admit(`${SCANS}/images/eligibility`, { imageReference: TARGETS[0].reference, checks: ['unknown'] }),
  );
  assert.equal(gate.launches, 0);
});
test('GET allowlist rejects 8080/external and permits only owned IDs plus exact random missing scan probe', () => {
  const ids = new Set([id]);
  assert.equal(readAllowedHere(`${ORIGIN}${SCANS}/${id}`, ids, missing), true);
  assert.equal(readAllowedHere(`${ORIGIN}${SCANS}/${missing}`, ids, missing), true);
  assert.equal(readAllowedHere(`${ORIGIN}/scans/${missing}`, ids, missing), true);
  assert.equal(readAllowedHere(`${ORIGIN}${SCANS}/${missing}/results`, ids, missing), false);
  assert.equal(readAllowedHere(`${ORIGIN}${SCANS}/${missing}?extra=1`, ids, missing), false);
  assert.equal(readAllowedHere('http://127.0.0.1:8080/scans', ids, missing), false);
  assert.equal(readAllowedHere('https://example.invalid/scans', ids, missing), false);
});
test('keyboard tab search is finite and uses key traversal rather than forced focus', async () => {
  let calls = 0;
  const page = {
    keyboard: {
      press: async (key) => {
        assert.equal(key, 'Tab');
        calls++;
      },
    },
  };
  await assert.rejects(tabTo(page, { evaluate: async () => false }, 3), /KEYBOARD_UNREACHABLE/);
  assert.equal(calls, 3);
});
test('runner source hard-blocks LLM before gate/dispatch and never records screenshots/cookies/raw output', () => {
  const source = readFileSync(new URL('./non-ai-journey-audit.mjs', import.meta.url), 'utf8');
  assert.equal(TOTAL_MS, 480000);
  assert.ok(
    source.indexOf("method === 'POST' && url.pathname.includes('/llm/')") <
      source.indexOf('const kind = await gate.admit'),
  );
  for (const pattern of [
    /\.screenshot\(/,
    /storageState\s*\(/,
    /route\.fulfill\(/,
    /writeFile\(/,
    /console\.(?:log|error)\([^\n]*(?:owner|password|cookie)/,
  ]) {
    assert.equal(pattern.test(source), false);
  }
  assert.match(
    source,
    /setTimeout\(\(\) => \{\s*state\.phase = 'expired';\s*void close\(\);\s*\}, TOTAL_MS\)/,
  );
  assert.ok(source.includes("command === 'diagnose'"));
});
