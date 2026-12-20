import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, open, readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  ACKS,
  recoveryMode,
  priorIntact,
  RecoveryChatGate,
  matchingChatBody,
  costDelta,
} from './native-h7v3-recovery-7f.mjs';
import { MODEL, SCAN, BASE, QUESTION } from './native-h7v3-paid-sol.mjs';
const prior = () => ({ summary: 1, chat: 1, summarySucceeded: true, summaryHash: 'a'.repeat(64) });
const ctx = () => ({
  scanId: SCAN,
  digest: 'sha256:' + 'b'.repeat(64),
  platform: 'linux/amd64',
  reportVersion: 'c'.repeat(64),
  epoch: '00000000-0000-4000-8000-000000000001',
  revision: 0,
  enabled: true,
  policyVersion: 'd'.repeat(64),
  disclosure: {
    provider: 'OpenAI',
    model: MODEL,
    monetaryLimit: 'uncapped',
    requestBudgetMicros: null,
    userBudgetMicros: null,
    scanBudgetMicros: null,
    costBasis: 'server-estimated-configured-rates-not-invoice',
    retention: 'no-training',
    zeroDataRetentionVerified: false,
  },
});
const body = () => ({
  epoch: ctx().epoch,
  revision: 0,
  mutationId: '00000000-0000-4000-8000-000000000002',
  reportVersion: ctx().reportVersion,
  question: QUESTION,
  consent: { accepted: true, policyVersion: ctx().policyVersion },
});
test('inert default and exact additional postdeploy acknowledgements only', () => {
  assert.equal(recoveryMode([]), 'inert');
  assert.equal(recoveryMode([...ACKS]), 'recovery');
  assert.throws(() => recoveryMode(ACKS.slice(0, -1)));
  assert.throws(() => recoveryMode(['--generate']));
  assert.throws(() => recoveryMode([...ACKS, '--retry']));
});
test('old summary1/chat1 must remain intact, not reset to zero', () => {
  assert.equal(priorIntact(prior()), true);
  for (const v of [{ chat: 0 }, { summary: 0 }, { summarySucceeded: false }, { summaryHash: null }]) {
    assert.equal(Boolean(priorIntact({ ...prior(), ...v })), false);
  }
});
test('default recovery gate is read-only, cannot send before current consent UI', async () => {
  const p = prior(),
    g = new RecoveryChatGate(p, async () => {});
  assert.equal(await g.consume(BASE + '/llm/chat', body()), false);
  assert.deepEqual(p, prior());
});
test('no summary/translation/decision or foreign endpoint is ever admissible', async () => {
  const g = new RecoveryChatGate(prior(), async () => {});
  g.arm(ctx());
  for (const path of [
    BASE + '/llm/summary',
    BASE + '/llm/translation',
    BASE + '/llm/decision',
    BASE.replace(SCAN, '00000000-0000-4000-8000-000000000003') + '/llm/chat',
  ]) {
    assert.equal(await g.consume(path, body()), false);
  }
  assert.equal(g.spent, false);
});
test('current direct OpenAI uncapped policy only, no paid fallback', () => {
  for (const patch of [
    { provider: 'OpenRouter' },
    { model: 'other' },
    { monetaryLimit: 'capped' },
    { scanBudgetMicros: 1 },
  ]) {
    const c = ctx();
    Object.assign(c.disclosure, patch);
    assert.throws(() => new RecoveryChatGate(prior(), async () => {}).arm(c));
  }
});
test('exact current question/policy/epoch/revision/mutation and no extra consent fields', () => {
  assert.equal(matchingChatBody(body(), ctx()), true);
  for (const patch of [
    { revision: 1 },
    { epoch: '00000000-0000-4000-8000-000000000003' },
    { question: 'other' },
    { mutationId: 'invalid' },
    { consent: { accepted: false, policyVersion: ctx().policyVersion } },
    { consent: { accepted: true, policyVersion: 'e'.repeat(64) } },
    { consent: { accepted: true, policyVersion: ctx().policyVersion, freeOnly: true } },
    { extra: true },
  ]) {
    assert.equal(matchingChatBody({ ...body(), ...patch }, ctx()), false);
  }
});
test('append reservation finishes before request is allowed and prior ledger never changes', async () => {
  const p = prior(),
    before = structuredClone(p);
  let reserved = false;
  const g = new RecoveryChatGate(p, async () => {
    reserved = true;
  });
  g.arm(ctx());
  assert.equal(await g.consume(BASE + '/llm/chat', body()), true);
  assert.equal(reserved, true);
  assert.equal(g.spent, true);
  assert.deepEqual(p, before);
  assert.equal(await g.consume(BASE + '/llm/chat', body()), false);
  assert.throws(() => g.arm(ctx()));
});
test('concurrent duplicated chat cannot reserve twice', async () => {
  let release,
    calls = 0;
  const wait = new Promise((r) => (release = r));
  const g = new RecoveryChatGate(prior(), async () => {
    calls++;
    await wait;
  });
  g.arm(ctx());
  const first = g.consume(BASE + '/llm/chat', body());
  assert.equal(await g.consume(BASE + '/llm/chat', body()), false);
  release();
  assert.equal(await first, true);
  assert.equal(calls, 1);
});
test('failed immutable intent creation halts without allow or replay', async () => {
  const g = new RecoveryChatGate(prior(), async () => {
    throw Error('EEXIST');
  });
  g.arm(ctx());
  await assert.rejects(g.consume(BASE + '/llm/chat', body()), /APPEND_ONLY_INTENT_FAILED_NO_RETRY/);
  assert.equal(g.halted, true);
  assert.equal(g.spent, true);
  assert.equal(await g.consume(BASE + '/llm/chat', body()), false);
});
test('real wx intent survives new gate and blocks second invocation without overwrite', async () => {
  const dir = fileURLToPath(new URL('../test-results/native-h7v3-recovery-7f/offline/', import.meta.url));
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const path = dir + randomUUID() + '.json';
  const reserve = async () => {
    const f = await open(path, 'wx', 0o600);
    try {
      await f.writeFile('{"kind":"offline-fixture","spent":true}');
      await f.sync();
    } finally {
      await f.close();
    }
  };
  const first = new RecoveryChatGate(prior(), reserve);
  first.arm(ctx());
  assert.equal(await first.consume(BASE + '/llm/chat', body()), true);
  const saved = await readFile(path, 'utf8');
  const next = new RecoveryChatGate(prior(), reserve);
  next.arm(ctx());
  await assert.rejects(next.consume(BASE + '/llm/chat', body()), /APPEND_ONLY_INTENT_FAILED_NO_RETRY/);
  assert.equal(await readFile(path, 'utf8'), saved);
});
test('reload/reopen stop gate cannot be rearmed', async () => {
  const g = new RecoveryChatGate(prior(), async () => {});
  g.arm(ctx());
  g.stop();
  assert.equal(await g.consume(BASE + '/llm/chat', body()), false);
  assert.throws(() => g.arm(ctx()));
});
const vec = (input = 0, output = 0, costMicros = 0) => ({ input, output, costMicros });
const usage = () => ({
  ...ctx(),
  available: true,
  window: { start: 0 },
  user: { used: vec(100, 10, 1000), held: vec(), carried: vec() },
  scan: { used: vec(100, 10, 1000), held: vec(), carried: vec() },
});
test('same-window accounting delta valid only when both scopes match receipt', () => {
  const a = usage(),
    b = usage(),
    receipt = vec(20, 5, 30);
  for (const s of ['user', 'scan']) {
    b[s].used = vec(120, 15, 1030);
  }
  const d = costDelta(a, b, receipt);
  assert.equal(d.valid, true);
  assert.deepEqual(d.delta.scan, receipt);
  assert.match(d.reason, /not_invoice/);
});
test('no zero-cost inference without baseline or with changed window/binding', () => {
  assert.equal(costDelta(null, usage(), vec()).valid, false);
  const b = usage();
  b.window.start = 1;
  assert.equal(costDelta(usage(), b, vec()).valid, false);
  b.window.start = 0;
  b.reportVersion = 'f'.repeat(64);
  assert.equal(costDelta(usage(), b, vec()).valid, false);
});
test('liabilities changed, counters rolled back or receipt mismatch never claim valid charge delta', () => {
  const b = usage();
  b.scan.held.costMicros = 3;
  assert.equal(costDelta(usage(), b, vec()).valid, false);
  b.scan.held.costMicros = 0;
  b.scan.used.input = 99;
  assert.equal(costDelta(usage(), b, vec()).valid, false);
  assert.equal(costDelta(usage(), usage(), vec(1, 1, 1)).valid, false);
});
