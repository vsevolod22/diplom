// OFFLINE ONLY: synthetic streams and injected guards; no browser, listener, HTTP or native state.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { link, mkdtemp, open, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import {
  loadContracts,
  awaitStableUiEligibility,
  readLaunchForm,
  uiLaunchReady,
} from './public-product-live.mjs';
import { ORIGIN, SCANS, CHECKS, TARGETS } from './public-product-live.mjs';
import {
  GLOBAL_MS,
  parseArgs,
  freshAttempt,
  readAllowed,
  MutationGate,
  ReplayLedger,
  assertReplaySnapshot,
  readSseInPage,
  evidencePacket,
  publishEvidence,
  requestCategory,
  deniedRequestDiagnostic,
  recordDeniedRequest,
  LAUNCH_STEPS,
  launchDiagnostic,
  launchGateDiagnostic,
  awaitLaunchEligibility,
  RECOVERY_STEPS,
  recoveryDiagnostic,
  realtimeDomSample,
  recoveryMethod,
} from './public-sse-recovery-live.mjs';

const id = '12345678-1234-4234-8234-123456789abc';
const flags = ['--run', '--ack-coordinator-readygo', '--ack-source-deployed', '--ack-no-llm-posts'];
const owner = { email: 'synthetic@example.invalid', password: 'synthetic-memory-only' };
const intent = {
  imageReference: TARGETS[0].reference,
  scope: 'image',
  checks: [...CHECKS],
  idempotencyKey: 'offline-intent',
};
const ready = {
  imageReference: TARGETS[0].reference,
  eligible: true,
  reason: 'READY',
  eligibility: 'public-hub-profile',
  allowedCheckSets: [[...CHECKS]],
};
const frame = (n, state = 'running', extra = {}) =>
  `id: ${n}\nevent: scan\ndata: ${JSON.stringify({ scanId: id, state, percent: null, ...extra })}\n\n`;
const event = (n, state = 'running') => ({ id: String(n), state, percent: null });
function streamReply(t, chunks, { status = 200, contentType = 'text/event-stream', hang = false } = {}) {
  let cancelled = false;
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    assert.equal(path, `${SCANS}/${id}/events`);
    assert.equal(options.credentials, 'same-origin');
    assert.equal(options.redirect, 'error');
    const bytes = chunks.map((chunk) =>
      typeof chunk === 'string' ? new TextEncoder().encode(chunk) : chunk,
    );
    const body = new ReadableStream({
      start(controller) {
        for (const chunk of bytes) {
          controller.enqueue(chunk);
        }

        if (!hang) {
          controller.close();
        } else {
          options.signal.addEventListener('abort', () => controller.error(new Error('synthetic-abort')), {
            once: true,
          });
        }
      },
      cancel() {
        cancelled = true;
      },
    });

    return new Response(body, { status, headers: { 'content-type': contentType } });
  });

  return () => cancelled;
}

const probe = (overrides) => ({
  path: `${SCANS}/${id}/events`,
  scanId: id,
  after: '0',
  first: false,
  timeoutMs: 1000,
  ...overrides,
});

test('import/default/preflight are inert; exact explicit GO/deployment/no-LLM flags and v4 UUID required', () => {
  assert.equal(GLOBAL_MS, 600_000);
  assert.equal(parseArgs([]), null);
  assert.equal(parseArgs(['--preflight']), 'offline');
  assert.equal(parseArgs([...flags, '--attempt-id', id]), id);
  for (const args of [
    ['--run'],
    flags,
    [...flags, '--attempt-id', '../x'],
    [...flags, '--attempt-id', id, '--cancel'],
    [...flags, '--url', ORIGIN],
    ['--preflight', '--run'],
  ]) {
    assert.throws(() => parseArgs(args));
  }
  assert.doesNotThrow(() => freshAttempt(id, []));
  assert.throws(() => freshAttempt(id, [`public-other-${id}.json`]));
});
test('read allowlist reuses fixed-origin API guards and exact built assets; no protected port, discovery, arbitrary navigation or credential headers', () => {
  for (const path of [
    '/register',
    '/account',
    '/scans/new',
    `/scans/${id}`,
    '/assets/app-A1.js',
    `${SCANS}/${id}/events`,
    `${SCANS}/${id}`,
  ]) {
    assert.equal(readAllowed(`${ORIGIN}${path}`, new Set([id])), true);
  }
  for (const input of [
    'http://127.0.0.1:8080/',
    'https://example.invalid/',
    `${ORIGIN}/api/v1/admin`,
    `${ORIGIN}/scans/foreign`,
    `${ORIGIN}/assets/../private`,
    `${ORIGIN}${SCANS}/images?q=node`,
    `${ORIGIN}/account?x=1`,
    `${ORIGIN}${SCANS}/${id}/events?cursor=1`,
  ]) {
    assert.equal(readAllowed(input, new Set([id])), false);
  }
});
test('all LLM POSTs and cancellations refuse before any permit; one registration and no credential output', async () => {
  const gate = new MutationGate(owner, () => true);
  for (const suffix of ['summary', 'chat', 'translation', 'history/decision', 'unknown']) {
    await assert.rejects(gate.admit(`${SCANS}/${id}/llm/${suffix}`, owner));
  }
  await assert.rejects(gate.admit(`${SCANS}/${id}/cancel`, {}));
  assert.equal(await gate.admit('/api/v1/auth/register', owner), 'register');
  await assert.rejects(gate.admit('/api/v1/auth/register', owner));
  await assert.rejects(gate.admit('/api/v1/auth/login', owner));
  assert.equal(gate.accounts, 1);
  assert.equal(gate.launches, 0);
});
test('one launch needs distinct post-arm native eligibility and cannot retry even if receipt is lost', async () => {
  const gate = new MutationGate(owner, () => true);
  gate.targetEnabled = true;
  const before = gate.fence.start();
  gate.fence.accept(before, intent, ready, TARGETS[0]);
  gate.arm();
  await assert.rejects(gate.admit(SCANS, intent));
  const after = gate.fence.start();
  gate.fence.accept(after, intent, ready, TARGETS[0]);
  assert.equal(await gate.admit(SCANS, intent), 'scan');
  await assert.rejects(gate.admit(SCANS, intent));
  assert.equal(gate.launches, 1);
});
test('launch rechecks authority after awaiting the actual eligibility response; malformed/foreign targets fail closed', async () => {
  let active = true,
    finish;
  const gate = new MutationGate(owner, () => active);
  gate.targetEnabled = true;
  gate.arm();
  gate.eligibilityPending = new Promise((resolve) => {
    finish = resolve;
  });
  const pending = gate.admit(SCANS, intent);
  active = false;
  const sequence = gate.fence.start();
  gate.fence.accept(sequence, intent, ready, TARGETS[0]);
  finish();
  await assert.rejects(pending);
  assert.equal(gate.launches, 0);
  for (const body of [
    { ...intent, checks: ['secret'] },
    { ...intent, imageReference: TARGETS[1].reference },
    { ...intent, extra: true },
  ]) {
    await assert.rejects(gate.admit(SCANS, body));
  }
});
// Derive the fixture from the current UI, not an invented foreign-target exception.
const createPage = readFileSync(new URL('../src/pages/scans/ScanCreatePage.tsx', import.meta.url), 'utf8');
const bootstrapReference = createPage.match(/const pinnedExample = \{[^\n]*reference: '([^']+)'/)?.[1];
const bootstrapBody = { imageReference: bootstrapReference, checks: ['secret'] };
test('current empty create form schedules a different-target eligibility probe; it is aborted locally, never launch authority', async () => {
  // A fresh form has no restored intent; restored scan intent now has its own defaults.
  assert.ok(bootstrapReference);
  const defaultsStart = createPage.indexOf('    defaultValues: {');
  assert.ok(defaultsStart >= 0);
  const defaultsEnd = createPage.indexOf('\n    },', defaultsStart);
  assert.ok(defaultsEnd > defaultsStart);
  const defaults = createPage.slice(defaultsStart, defaultsEnd);
  assert.ok(defaults.includes("imageReference: initialIntent?.target ?? ''"));
  assert.ok(
    defaults.includes(
      "checks: initialIntent ? scanChecks.filter(check => initialIntent.checks.split(',').includes(check)) : ['secret']",
    ),
  );
  assert.ok(createPage.includes('? imageReference : pinnedExample.reference;'));
  assert.notEqual(bootstrapReference, TARGETS[0].reference); // The old exact-target guard necessarily rejected this request.
  const gate = new MutationGate(owner, () => true);
  gate.targetEnabled = true;
  const pending = gate.eligibilityPending;
  assert.equal(await gate.admit(`${SCANS}/images/eligibility`, bootstrapBody), 'ignore-eligibility');
  assert.equal(gate.ignoredEligibility, 1);
  assert.equal(gate.eligibilityReads, 1);
  assert.equal(gate.accounts, 0);
  assert.equal(gate.launches, 0);
  assert.equal(gate.permit.used, false);
  assert.equal(gate.fence.sequence, 0);
  assert.equal(gate.fence.grant, null);
  assert.equal(gate.eligibilityResult, null);
  assert.equal(gate.eligibilityPending, pending);
  await assert.rejects(gate.admit(SCANS, intent));
  // Only the selected target can produce the full-check grant; submit still needs another post-arm reply.
  assert.equal(
    await gate.admit(`${SCANS}/images/eligibility`, {
      imageReference: TARGETS[0].reference,
      checks: [...CHECKS],
    }),
    'eligibility',
  );
  const before = gate.fence.start();
  gate.fence.accept(before, intent, ready, TARGETS[0]);
  gate.arm();
  await assert.rejects(gate.admit(`${SCANS}/images/eligibility`, bootstrapBody), {
    message: 'eligibility-target',
  });
  await assert.rejects(gate.admit(SCANS, intent));
  const after = gate.fence.start();
  gate.fence.accept(after, intent, ready, TARGETS[0]);
  assert.equal(await gate.admit(SCANS, intent), 'scan');
  await assert.rejects(gate.admit(`${SCANS}/images/eligibility`, bootstrapBody), {
    message: 'eligibility-target',
  });
  await assert.rejects(gate.admit(SCANS, intent));
  assert.equal(gate.launches, 1);
});
test('bootstrap exception stays exact, shape-checked and in the shared finite eligibility budget', async () => {
  const gate = new MutationGate(owner, () => true);
  await assert.rejects(gate.admit(`${SCANS}/images/eligibility`, bootstrapBody), {
    message: 'eligibility-budget',
  });
  gate.targetEnabled = true;
  for (const body of [
    null,
    { ...bootstrapBody, checks: [] },
    { ...bootstrapBody, checks: ['vuln', 'secret'] },
    { ...bootstrapBody, checks: ['secret', 'secret'] },
    { ...bootstrapBody, checks: ['unknown'] },
    { ...bootstrapBody, extra: true },
  ]) {
    await assert.rejects(gate.admit(`${SCANS}/images/eligibility`, body), { message: 'eligibility-shape' });
  }
  for (const reference of [
    TARGETS[1].reference,
    bootstrapReference + ':other',
    'registry-1.docker.io/library/nginx@sha256:' + 'a'.repeat(64),
    undefined,
  ]) {
    await assert.rejects(
      gate.admit(`${SCANS}/images/eligibility`, { ...bootstrapBody, imageReference: reference }),
      { message: 'eligibility-target' },
    );
  }
  await assert.rejects(gate.admit(SCANS, { ...intent, imageReference: bootstrapReference }));
  await assert.rejects(gate.admit(`${SCANS}/images/eligibility?override=1`, bootstrapBody));
  assert.equal(gate.ignoredEligibility, 0);
  assert.equal(gate.launches, 0);
  const bounded = new MutationGate(owner, () => true);
  bounded.targetEnabled = true;
  for (let n = 0; n < 23; n++) {
    assert.equal(await bounded.admit(`${SCANS}/images/eligibility`, bootstrapBody), 'ignore-eligibility');
  }
  assert.equal(
    await bounded.admit(`${SCANS}/images/eligibility`, {
      imageReference: TARGETS[0].reference,
      checks: [...CHECKS],
    }),
    'eligibility',
  );
  await assert.rejects(bounded.admit(`${SCANS}/images/eligibility`, bootstrapBody), {
    message: 'eligibility-budget',
  });
  assert.equal(bounded.ignoredEligibility, 23);
  assert.equal(bounded.fence.sequence, 0);
  const stopped = new MutationGate(owner, () => false);
  stopped.targetEnabled = true;
  await assert.rejects(stopped.admit(`${SCANS}/images/eligibility`, bootstrapBody));
  assert.equal(stopped.ignoredEligibility, 0);
});
const launchUiReady = (confirmed = false) => ({
  formPresent: true,
  referenceMatches: true,
  inputEnabled: true,
  inputValid: true,
  checksMatch: true,
  checksEnabled: true,
  consentEnabled: true,
  consentChecked: confirmed,
  submitEnabled: confirmed,
  uiEligibilityReady: true,
  hasAlert: false,
  waitActive: false,
});
function launchWaitFixture() {
  let now = 1000;
  const gate = new MutationGate(owner, () => true);
  gate.targetEnabled = true;
  const grant = (checks = CHECKS) => {
    const sequence = gate.fence.start();
    gate.fence.accept(sequence, { imageReference: TARGETS[0].reference, checks }, ready, TARGETS[0], now);
    gate.eligibilityResult = {
      sequence,
      httpStatus: 200,
      fullChecks: isFull(checks),
      ready: true,
      refused: false,
    };
  };
  const isFull = (checks) => JSON.stringify(checks) === JSON.stringify(CHECKS);

  return {
    gate,
    grant,
    now: () => now,
    advance: (ms) => {
      now += ms;
    },
    options: {
      timeoutMs: 4,
      now: () => now,
      pause: async () => {
        now++;
      },
    },
  };
}

test('shared 35s eligibility budget can emit GLOBAL_DEADLINE without any global interrupt; wrapper names only the local timeout', async () => {
  const fixture = launchWaitFixture(),
    options = { timeoutMs: 2, pause: () => new Promise(() => {}) };
  await assert.rejects(
    awaitStableUiEligibility(
      fixture.gate,
      0,
      async () => launchUiReady(),
      () => true,
      () => {},
      options,
    ),
    { message: 'GLOBAL_DEADLINE' },
  );
  let diagnostic = {};
  await assert.rejects(
    awaitLaunchEligibility(
      fixture.gate,
      0,
      async () => launchUiReady(),
      () => true,
      (sample) => {
        diagnostic = launchDiagnostic({
          ...diagnostic,
          ...sample,
          step: 'eligibility-wait',
          ...launchGateDiagnostic(fixture.gate, 0),
        });
      },
      options,
    ),
    { message: 'LAUNCH_ELIGIBILITY_TIMEOUT' },
  );
  assert.equal(diagnostic.step, 'eligibility-wait');
  assert.equal(diagnostic.waitFailure, 'timeout');
  assert.equal(diagnostic.fenceAdvanced, false);
  assert.equal(diagnostic.grantPresent, false);
  assert.equal(diagnostic.uiEligibilityReady, true);
  assert.equal(fixture.gate.launches, 0);
  assert.equal(fixture.gate.armed, null);
  // A genuine global/authority interruption must not be renamed as a local budget expiry.
  let active = true;
  await assert.rejects(
    awaitLaunchEligibility(
      fixture.gate,
      0,
      async () => {
        active = false;
        throw new Error('GLOBAL_DEADLINE');
      },
      () => active,
    ),
    { message: 'GLOBAL_DEADLINE' },
  );
});
test('launch timeout diagnostics distinguish an unresolved DOM read from an exhausted readiness polling pause', async () => {
  const fixture = launchWaitFixture();
  for (const pending of [true, false]) {
    let diagnostic = {};
    await assert.rejects(
      awaitLaunchEligibility(
        fixture.gate,
        0,
        pending ? () => new Promise(() => {}) : async () => launchUiReady(),
        () => true,
        (sample) => {
          diagnostic = launchDiagnostic({ ...diagnostic, ...sample, step: 'eligibility-wait' });
        },
        { timeoutMs: 2, pause: () => new Promise(() => {}) },
      ),
      { message: 'LAUNCH_ELIGIBILITY_TIMEOUT' },
    );
    assert.equal(diagnostic.domReadPending, pending);
    assert.equal(diagnostic.waitFailure, 'timeout');
    assert.equal(fixture.gate.armed, null);
    assert.equal(fixture.gate.launches, 0);
  }
});
test('launch wait still needs two current DOM observations after full-check grant and never arms or posts', async () => {
  const fixture = launchWaitFixture();
  let samples = 0;
  const sequencesStable = [];
  const stable = await awaitLaunchEligibility(
    fixture.gate,
    0,
    async () => {
      samples++;

      if (samples === 1) {
        fixture.grant();
      }

      return launchUiReady();
    },
    () => true,
    (sample) => {
      if (typeof sample.sequenceStable === 'boolean') {
        sequencesStable.push(sample.sequenceStable);
      }
    },
    fixture.options,
  );
  assert.equal(samples, 3);
  assert.deepEqual(sequencesStable, [false, true, true]);
  assert.equal(stable.sequence, fixture.gate.fence.sequence);
  assert.equal(fixture.gate.armed, null);
  assert.equal(fixture.gate.launches, 0);
  assert.equal(fixture.gate.accounts, 0);
});
test('early target binding alone, subset grants, stale full-check grants and every missing DOM predicate remain refusals', async () => {
  for (const setup of [
    () => {},
    (fixture) => fixture.grant(['secret']),
    (fixture) => {
      fixture.grant();
      fixture.advance(30_001);
    },
  ]) {
    const fixture = launchWaitFixture();
    setup(fixture);
    await assert.rejects(
      awaitLaunchEligibility(
        fixture.gate,
        0,
        async () => launchUiReady(),
        () => true,
        () => {},
        fixture.options,
      ),
      { message: 'LAUNCH_ELIGIBILITY_NOT_READY' },
    );
    assert.equal(fixture.gate.launches, 0);
    assert.equal(fixture.gate.armed, null);
  }
  for (const key of Object.keys(launchUiReady())) {
    const fixture = launchWaitFixture();
    fixture.grant();
    let diagnostic = {};
    const changed = { ...launchUiReady(), [key]: !launchUiReady()[key] };
    assert.equal(uiLaunchReady(changed), false);
    await assert.rejects(
      awaitLaunchEligibility(
        fixture.gate,
        0,
        async () => changed,
        () => true,
        (sample) => {
          diagnostic = launchDiagnostic({
            ...diagnostic,
            ...sample,
            step: 'eligibility-wait',
            ...launchGateDiagnostic(fixture.gate, 0, fixture.now()),
          });
        },
        fixture.options,
      ),
      { message: 'LAUNCH_ELIGIBILITY_NOT_READY' },
    );
    assert.equal(diagnostic[key], changed[key]);
    assert.equal(diagnostic.grantFresh, true);
    assert.equal(diagnostic.waitFailure, 'not-ready');
    assert.equal(fixture.gate.armed, null);
    assert.equal(fixture.gate.launches, 0);
  }
});
test('launch diagnostics distinguish subset reply, fresh grant, stale grant and a superseding in-flight eligibility read', () => {
  const fixture = launchWaitFixture();
  fixture.grant(['secret']);
  let diagnostic = launchGateDiagnostic(fixture.gate, 0, fixture.now());
  assert.equal(diagnostic.eligibilityFullChecks, false);
  assert.equal(diagnostic.grantPresent, false);
  fixture.grant();
  diagnostic = launchGateDiagnostic(fixture.gate, 0, fixture.now());
  assert.equal(diagnostic.eligibilityFullChecks, true);
  assert.equal(diagnostic.grantFresh, true);
  fixture.advance(30_001);
  diagnostic = launchGateDiagnostic(fixture.gate, 0, fixture.now());
  assert.equal(diagnostic.grantPresent, true);
  assert.equal(diagnostic.grantFresh, false);
  fixture.gate.fence.start();
  diagnostic = launchDiagnostic({ ...diagnostic, ...launchGateDiagnostic(fixture.gate, 0, fixture.now()) });
  assert.equal(diagnostic.eligibilityResultCurrent, false);
  assert.equal(diagnostic.grantPresent, false);
  for (const key of [
    'eligibilityHttpStatus',
    'eligibilityFullChecks',
    'eligibilityResponseReady',
    'eligibilityRefused',
  ]) {
    assert.equal(key in diagnostic, false);
  }
});
test('real launch form sampler returns readiness booleans but only finite launch metadata is persisted', async () => {
  const marker = 'SYNTHETIC_PRIVATE_MARKER';
  const checks = CHECKS.map((value) => ({ value, disabled: false }));
  const confirmation = { checked: false, disabled: false };
  const nodes = {
    '#image-reference': { value: TARGETS[0].reference, disabled: false, validity: { valid: true } },
    'button[type="submit"]': { disabled: true },
  };
  const lists = {
    'input[name="checks"]:checked': checks,
    'input[name="checks"]': checks,
    label: [{ textContent: 'Подтверждаю выбранную цель и область', querySelector: () => confirmation }],
    '[role="status"]': [
      { textContent: 'Серверный допуск подтверждён; перед новым запуском проверяется повторно.' },
    ],
  };
  const sample = await readLaunchForm(
    {
      evaluate: async (fn, args) =>
        fn(
          {
            isConnected: true,
            querySelector: (selector) => nodes[selector] ?? null,
            querySelectorAll: (selector) => lists[selector] ?? [],
          },
          args,
        ),
    },
    TARGETS[0],
  );
  assert.equal(uiLaunchReady(sample), true);
  assert.equal(Object.hasOwn(sample, 'reference'), false);
  const fixture = launchWaitFixture();
  fixture.grant();
  const expected = launchDiagnostic({
    ...sample,
    step: 'eligibility-wait',
    ...launchGateDiagnostic(fixture.gate, 0, fixture.now()),
  });
  const packet = evidencePacket({
    launchDiagnostic: {
      ...sample,
      ...expected,
      reference: TARGETS[0].reference,
      checks: [...CHECKS],
      raw: marker,
      body: marker,
      headers: { cookie: marker },
      owner,
      error: new Error(marker),
    },
    cases: { launch: { status: 'FAIL', code: 'LAUNCH_ELIGIBILITY_TIMEOUT' } },
  });
  assert.deepEqual(packet.launchDiagnostic, expected);
  assert.equal(packet.cases.launch.status, 'FAIL');
  assert.equal(packet.cases.launch.code, 'LAUNCH_ELIGIBILITY_TIMEOUT');
  for (const value of [
    marker,
    owner.email,
    owner.password,
    'cookie',
    'headers',
    'body',
    'error',
    'reference',
    'checks',
  ]) {
    assert.equal(Object.hasOwn(packet.launchDiagnostic, value), false);
  }
  assert.equal(JSON.stringify(packet.launchDiagnostic).includes(marker), false);
  assert.equal(JSON.stringify(packet.launchDiagnostic).includes(TARGETS[0].reference), false);
  for (const step of LAUNCH_STEPS) {
    assert.equal(launchDiagnostic({ step }).step, step);
  }
  for (const invalid of [null, false, marker, []]) {
    assert.deepEqual(launchDiagnostic(invalid), {});
  }
  assert.deepEqual(
    launchDiagnostic({
      step: marker,
      waitFailure: marker,
      grantFresh: marker,
      eligibilityReads: 26,
      eligibilitySequence: -1,
      checkIndex: 4,
      eligibilityHttpStatus: 999,
    }),
    {},
  );
});
test('SSE first connection aborts its real reader after one event and sets no Last-Event-ID; reconnect sends exact cursor', async (t) => {
  const cancelled = streamReply(t, [frame(1) + frame(2)], { hang: true });
  const first = await readSseInPage(probe({ first: true }));
  assert.deepEqual(first, { events: [event(1)], ended: false });
  assert.equal(cancelled(), true);
  assert.equal(globalThis.fetch.mock.calls[0].arguments[1].headers['Last-Event-ID'], undefined);
  // This synthetic server ignored the cursor: reject it, never repair replay.
  await assert.rejects(readSseInPage(probe({ after: '1', first: true })), { message: 'WIRE_READ_FAILED' });
});

test('wire parser handles split UTF-8/CRLF frames, heartbeat/retry and exclusive replay through terminal', async (t) => {
  const text = `retry: 2000\r\n\r\n: heartbeat\r\n\r\n${frame(2).replaceAll('\n', '\r\n')}${frame(3, 'completed')}`;
  const bytes = new TextEncoder().encode(text);
  streamReply(t, [bytes.slice(0, 17), bytes.slice(17, 79), bytes.slice(79)]);
  const reply = await readSseInPage(probe({ after: '1' }));
  assert.deepEqual(reply, { events: [event(2), event(3, 'completed')], ended: true });
  assert.equal(globalThis.fetch.mock.calls[0].arguments[1].headers['Last-Event-ID'], '1');
  const ledger = new ReplayLedger();
  ledger.accept([event(1)]);
  ledger.accept(reply.events);
  assert.equal(ledger.terminal.state, 'completed');
  assert.equal(ledger.last, '3');
  assert.throws(() => ledger.accept([event(3, 'completed')]));
  assert.throws(() => ledger.accept([event(4)]));
});
for (const [name, text] of Object.entries({
  duplicate: frame(2) + frame(2),
  stale: frame(1),
  wrongScan: frame(2, 'running', { scanId: 'foreign' }),
  fake100: frame(2, 'running', { percent: 100 }),
  raw: frame(2, 'running', { findings: ['never-persist'] }),
  unknown: frame(2, 'bogus'),
  truncated: frame(2).slice(0, -2),
  oversized: 'x'.repeat(65537),
})) {
  test(`wire rejects ${name} without returning raw data`, async (t) => {
    streamReply(t, [text]);
    await assert.rejects(readSseInPage(probe({ after: '1' })), { message: 'WIRE_READ_FAILED' });
  });
}
test('bounded stream rejects HTTP errors/content type and aborts a stalled reader', async (t) => {
  streamReply(t, [], { hang: true });
  await assert.rejects(readSseInPage(probe({ timeoutMs: 10 })), { message: 'WIRE_READ_FAILED' });
});
test('wrong HTTP status cannot masquerade as an empty terminal replay', async (t) => {
  streamReply(t, [], { status: 401 });
  await assert.rejects(readSseInPage(probe()));
});
test('wrong media type cannot masquerade as SSE', async (t) => {
  streamReply(t, [frame(1)], { contentType: 'application/json' });
  await assert.rejects(readSseInPage(probe()));
});
test('empty terminal-cursor replay ends; all previous IDs stay exclusive across connections', async (t) => {
  streamReply(t, ['retry: 2000\n\n']);
  assert.deepEqual(await readSseInPage(probe({ after: '3' })), { events: [], ended: true });
  const ledger = new ReplayLedger();
  ledger.accept([event(1)]);
  ledger.accept([event(2)]);
  ledger.accept([event(3, 'completed')]);
  assert.throws(() => ledger.accept([event(2)]));
  assert.equal(ledger.count, 3);
});
test('terminal must match the authoritative decoded GET; SSE/counts never fabricate completion', () => {
  const ledger = new ReplayLedger();
  ledger.accept([event(1), event(2, 'completed')]);
  const snapshot = {
    state: 'completed',
    percent: null,
    checks: [...CHECKS],
    perCheck: Object.fromEntries(CHECKS.map((check) => [check, { outcome: 'checked' }])),
  };
  assert.doesNotThrow(() => assertReplaySnapshot(ledger, snapshot));
  for (const wrong of [
    { ...snapshot, state: 'running' },
    { ...snapshot, percent: 100 },
    { ...snapshot, checks: ['secret'] },
    { ...snapshot, perCheck: { secret: { outcome: 'checked' } } },
  ]) {
    assert.throws(() => assertReplaySnapshot(ledger, wrong));
  }
  assert.throws(() => assertReplaySnapshot(new ReplayLedger(), snapshot));
  const cancelled = new ReplayLedger();
  cancelled.accept([event(1, 'cancelled')]);
  assert.doesNotThrow(() =>
    assertReplaySnapshot(cancelled, { state: 'cancelled', percent: null, checks: [...CHECKS] }),
  );
});
test('single-byte fragmentation preserves UTF-8 heartbeat and never exposes its text', async (t) => {
  const bytes = new TextEncoder().encode(': пульс\n\n' + frame(2, 'completed'));
  streamReply(
    t,
    Array.from(bytes, (byte) => Uint8Array.of(byte)),
  );
  const reply = await readSseInPage(probe({ after: '1' }));
  assert.deepEqual(reply.events, [event(2, 'completed')]);
  assert.equal(JSON.stringify(reply).includes('пульс'), false);
});
test('invalid UTF-8 is rejected, not replacement-decoded as accepted evidence', async (t) => {
  streamReply(t, [Uint8Array.of(0xc3, 0x28)]);
  await assert.rejects(readSseInPage(probe()));
});
test('frame count budget also bounds heartbeats with no events', async (t) => {
  streamReply(t, [': heartbeat\n\n'.repeat(129)]);
  await assert.rejects(readSseInPage(probe()));
});
test('eligibility has a finite request budget and never authorizes another target/check grammar', async () => {
  const gate = new MutationGate(owner, () => true);
  gate.targetEnabled = true;
  const body = { imageReference: TARGETS[0].reference, checks: [...CHECKS] };
  for (let n = 0; n < 24; n++) {
    assert.equal(await gate.admit(`${SCANS}/images/eligibility`, body), 'eligibility');
  }
  await assert.rejects(gate.admit(`${SCANS}/images/eligibility`, body));
  const other = new MutationGate(owner, () => true);
  other.targetEnabled = true;
  for (const invalid of [
    { ...body, imageReference: TARGETS[1].reference },
    { ...body, checks: [] },
    { ...body, checks: ['vuln', 'secret'] },
    { ...body, checks: ['secret', 'secret'] },
    { ...body, extra: true },
  ]) {
    await assert.rejects(other.admit(`${SCANS}/images/eligibility`, invalid));
  }
});
test('metadata serializer is closed: no raw errors, credentials, snapshots, events payloads or findings persist', () => {
  const packet = evidencePacket({
    attemptId: id,
    phase: 'snapshot',
    error: new Error(owner.password),
    owner,
    snapshot: { findings: ['private'] },
    scanId: id,
    terminalConfirmed: false,
    launches: 1,
    browserClosed: true,
    cases: { snapshot: { status: 'FAIL', code: 'ASSERTION_FAILED', raw: owner.password } },
  });
  const text = JSON.stringify(packet);
  assert.equal(packet.nativeScanMayRemainActive, true);
  for (const secret of [owner.email, owner.password, 'private', 'findings', 'raw']) {
    assert.equal(text.includes(secret), false);
  }
  assert.equal(evidencePacket({ launches: 0 }).nativeScanMayRemainActive, false);
  assert.equal(evidencePacket({ launches: 1, terminalConfirmed: true }).nativeScanMayRemainActive, false);
});
test('controlled actual SSE transport can close after its retry deadline without a new connection; old mandatory-reconnect predicate rejects fallback', async (t) => {
  const require = createRequire(new URL('../server/api/package.json', import.meta.url)),
    ts = require('typescript');
  const { decoder, view } = await loadContracts();
  const js = ts.transpileModule(
    readFileSync(new URL('../src/shared/api/scans/httpScanTransport.ts', import.meta.url), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
  ).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', js)(
    (name) => ({ './scanTransport': decoder, './reportView': view })[name] ?? require(name),
    module,
    module.exports,
  );
  const previousSource = globalThis.EventSource,
    previousWindow = globalThis.window,
    previousFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = previousFetch;

    if (previousSource === undefined) {
      delete globalThis.EventSource;
    } else {
      globalThis.EventSource = previousSource;
    }

    if (previousWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = previousWindow;
    }
  });
  let connections = 0,
    source,
    errors = 0;
  globalThis.window = { location: { origin: ORIGIN } };
  globalThis.fetch = () => {
    throw new Error('Unexpected network in controlled transport proof');
  };
  globalThis.EventSource = class {
    handlers = new Map();
    closed = false;
    constructor() {
      connections++;
      source = this;
    }
    addEventListener(type, callback) {
      this.handlers.set(type, callback);
    }
    close() {
      this.closed = true;
    }
  };
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const close = module.exports
    .createAuthorizedScanTransport({ subject: 'synthetic-owner', currentSubject: () => 'synthetic-owner' })
    .subscribeEvents(
      id,
      () => {},
      () => {
        errors++;
      },
      () => {},
    );
  t.after(close);
  source.handlers.get('open')();
  const before = connections;
  source.handlers.get('error')();
  t.mock.timers.tick(15_000);
  assert.equal(errors, 1);
  assert.equal(source.closed, true);
  assert.equal(connections, before);
  assert.throws(() => assert.ok(connections > before)); // Original runner assertion: invalid for the source-supported fallback.
  const detail = readFileSync(new URL('../src/pages/scans/ScanDetailPage.tsx', import.meta.url), 'utf8');
  const pollingStart = detail.indexOf('    refetchInterval: demo ? false');
  assert.ok(pollingStart >= 0);
  const pollingEnd = detail.indexOf('\n    },', pollingStart);
  assert.ok(pollingEnd > pollingStart);
  const polling = detail.slice(pollingStart, pollingEnd);
  assert.match(polling, /\? 2000 : false/);
  assert.equal(polling.includes('realtime'), false);
  assert.ok(detail.includes("polling: 'SSE: недоступен; статус обновляется через GET'"));
  assert.equal(
    recoveryMethod({
      snapshotState: 'running',
      realtimeMode: 'polling',
      uiGets: 2,
      connectionsBefore: before,
      connectionsAfter: connections,
      routeMatches: true,
      domMatches: true,
    }),
    'get-snapshot',
  );
});
test('fallback recovery still requires actual UI GET observations and matching authoritative progress/route; SSE count alone never passes', () => {
  const observation = {
    snapshotState: 'running',
    realtimeMode: 'reconnecting',
    uiGets: 2,
    connectionsBefore: 1,
    connectionsAfter: 1,
    routeMatches: true,
    domMatches: true,
  };
  assert.equal(recoveryMethod(observation), 'get-snapshot');
  assert.equal(
    recoveryMethod({ ...observation, realtimeMode: 'connected', connectionsAfter: 2 }),
    'sse-reconnected',
  );
  for (const patch of [
    { uiGets: 0 },
    { uiGets: 1 },
    { uiGets: 1, connectionsAfter: 2, realtimeMode: 'connected' },
    { routeMatches: false },
    { domMatches: false },
    { realtimeMode: 'unknown' },
    { realtimeMode: 'stopped' },
    { connectionsAfter: 0 },
    { snapshotState: 'invented' },
  ]) {
    assert.throws(() => recoveryMethod({ ...observation, ...patch }));
  }
  const terminal = { ...observation, snapshotState: 'completed', realtimeMode: 'stopped', uiGets: 1 };
  assert.equal(recoveryMethod(terminal), 'get-snapshot');
  assert.throws(() => recoveryMethod({ ...terminal, uiGets: 0 }));
  assert.throws(() => recoveryMethod({ ...terminal, realtimeMode: 'connected' }));
});
test('realtime evaluation returns a finite mode only; unknown or injected markup never becomes connected', () => {
  assert.equal(
    realtimeDomSample({ textContent: 'SSE: недоступен; статус обновляется через GET' }),
    'polling',
  );
  assert.equal(realtimeDomSample({ textContent: 'SSE: подключён; этап подтверждается GET' }), 'connected');
  assert.equal(realtimeDomSample({ textContent: 'Скан отменён; realtime остановлен' }), 'stopped');
  assert.equal(realtimeDomSample({ textContent: '<script>private</script> SSE: подключён' }), 'unknown');
  for (const textContent of ['constructor', '__proto__', 'toString', null]) {
    assert.equal(realtimeDomSample({ textContent }), 'unknown');
  }
});
test('diagnostics locate a pre-offline progress mismatch without changing its FAIL into recovery PASS', () => {
  const diagnostics = {
    step: 'progress-compare',
    progressContext: 'before-offline',
    sample: 8,
    beforeState: 'running',
    afterState: 'running',
    snapshotsStable: true,
    routeMatches: true,
    stateMatches: true,
    barMatches: true,
    countsMatch: false,
    remainingMatch: true,
    percentMatches: true,
    timeHonest: true,
    hasProgress: false,
    hasPerCheck: true,
    rawHTML: '<p>private</p>',
    credentials: owner,
  };
  const packet = evidencePacket({
    attemptId: id,
    launches: 1,
    recoveryDiagnostic: diagnostics,
    cases: { ui_recovery: { status: 'FAIL', code: 'ASSERTION_FAILED' } },
  });
  assert.equal(packet.cases.ui_recovery.status, 'FAIL');
  assert.equal(packet.recoveryDiagnostic.step, 'progress-compare');
  assert.equal(packet.recoveryDiagnostic.progressContext, 'before-offline');
  assert.equal(packet.recoveryDiagnostic.countsMatch, false);
  assert.equal(packet.nativeScanMayRemainActive, true);
  for (const key of ['private', 'rawHTML', owner.email, owner.password]) {
    assert.equal(JSON.stringify(packet).includes(key), false);
  }
});
test('all diagnostic steps and status predicates are closed, bounded metadata; successful UI evidence survives later status observations', () => {
  for (const step of RECOVERY_STEPS) {
    assert.equal(recoveryDiagnostic({ step }).step, step);
  }
  for (const invalid of [null, false, 'PRIVATE', []]) {
    assert.deepEqual(recoveryDiagnostic(invalid), {});
  }
  const observed = {
    step: 'status-validate',
    statusSource: 'ui-get-second',
    snapshotState: 'running',
    statusOk: true,
    decoded: true,
    profileMatches: false,
    nativePercentUnknown: true,
  };
  assert.deepEqual(
    recoveryDiagnostic({
      ...observed,
      body: 'PRIVATE',
      sample: 99,
      uiGets: 99,
      answer: 'PRIVATE',
      error: new Error('PRIVATE'),
    }),
    observed,
  );
  assert.deepEqual(
    recoveryDiagnostic({
      step: 'PRIVATE',
      statusSource: 'PRIVATE',
      realtimeMode: 'PRIVATE',
      snapshotState: 'PRIVATE',
      method: 'PRIVATE',
      scanMatches: 'yes',
    }),
    {},
  );
  const accepted = {
    step: 'recovered',
    progressContext: 'after-online',
    method: 'get-snapshot',
    uiGets: 2,
    realtimeMode: 'polling',
  };
  const packet = evidencePacket({
    attemptId: id,
    uiRecoveryDiagnostic: accepted,
    recoveryDiagnostic: observed,
  });
  assert.deepEqual(packet.recoveryDiagnostic, accepted);
});
test('denied request diagnostics classify finite metadata only, never private URL/header/body/error values', () => {
  const marker = 'SYNTHETIC_PRIVATE_MARKER';
  for (const [input, category] of [
    [`https://outside.invalid/${marker}?token=${marker}`, 'external'],
    [`http://${marker}:${marker}@127.0.0.1:8081/`, 'external'],
    [`${ORIGIN}/api/v1/auth/register?token=${marker}`, 'register'],
    [`${ORIGIN}/api/v1/auth/me`, 'auth-me'],
    [`${ORIGIN}${SCANS}/images/eligibility`, 'eligibility'],
    [`${ORIGIN}${SCANS}`, 'scans'],
    [`${ORIGIN}${SCANS}/${id}/llm/chat?token=${marker}`, 'llm'],
    [`${ORIGIN}/api/v1/browser/runtime/capabilities`, 'runtime'],
    [`${ORIGIN}/api/private/${marker}`, 'api-other'],
    [`${ORIGIN}/assets/${marker}.js`, 'asset'],
    [`${ORIGIN}/${marker}?token=${marker}`, 'document'],
  ]) {
    assert.equal(requestCategory(input), category);
  }
  const expected = {
    phase: 'launch',
    reason: 'eligibility-target',
    method: 'POST',
    resourceType: 'fetch',
    routeCategory: 'eligibility',
  };
  const privateInput = {
    ...expected,
    url: `${ORIGIN}/${marker}`,
    headers: { authorization: marker, cookie: marker },
    body: bootstrapBody,
    owner,
    error: new Error(marker),
  };
  assert.deepEqual(deniedRequestDiagnostic(privateInput), expected);
  const state = {
    attemptId: id,
    blockedRequests: 1,
    ignoredEligibility: 1,
    cases: {
      launch: { status: 'BLOCKED', code: 'REQUEST_GUARD' },
      safety: { status: 'FAIL', code: 'REQUEST_GUARD' },
    },
  };
  recordDeniedRequest(state, privateInput);
  recordDeniedRequest(state, { phase: 'safety', reason: 'dispatch', method: 'GET' }); // Cannot hide the first cause during cleanup.
  const packet = evidencePacket(state);
  assert.deepEqual(packet.deniedRequestDiagnostic, expected);
  assert.equal(packet.ignoredEligibility, 1);
  assert.deepEqual(packet.cases.safety, { status: 'FAIL', code: 'REQUEST_GUARD' });
  assert.equal(packet.cases.launch.code, 'REQUEST_GUARD');
  for (const secret of [
    marker,
    bootstrapReference,
    owner.email,
    owner.password,
    'authorization',
    'cookie',
    'headers',
    'body',
    'error',
  ]) {
    assert.equal(JSON.stringify(packet).includes(secret), false);
  }
  assert.deepEqual(
    evidencePacket({ deniedRequestDiagnostic: privateInput }).deniedRequestDiagnostic,
    expected,
  ); // Re-sanitize at publication too.
  for (const invalid of [null, false, marker, []]) {
    assert.deepEqual(deniedRequestDiagnostic(invalid), {});
  }
  assert.deepEqual(
    deniedRequestDiagnostic({
      phase: marker,
      reason: marker,
      method: marker,
      resourceType: marker,
      routeCategory: marker,
    }),
    {},
  );
  assert.ok(JSON.stringify(packet.deniedRequestDiagnostic).length < 200);
});
const publicationState = {
  attemptId: id,
  cases: Object.fromEntries(
    [
      'registration',
      'launch',
      'first_stream',
      'ui_recovery',
      'wire_replay',
      'snapshot',
      'exhausted_replay',
      'safety',
    ].map((name) => [name, { status: 'PASS', code: 'VERIFIED' }]),
  ),
};
async function publicationFixture(t, failAt) {
  const directory = await mkdtemp(join(tmpdir(), 'sse-publication-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const finalPath = join(directory, `public-sse-recovery-${id}.json`),
    stagePath = `${finalPath}.stage`;
  const handle = await open(stagePath, 'wx', 0o600),
    calls = [];

  return {
    directory,
    stagePath,
    finalPath,
    calls,
    file: {
      writeFile: async (value) => {
        calls.push('write');
        await handle.writeFile(value);
      },
      sync: async () => {
        calls.push('sync');

        if (failAt === 'sync') {
          throw new Error('injected-sync');
        }

        await handle.sync();
      },
      close: async () => {
        calls.push('close');
        await handle.close();

        if (failAt === 'close') {
          throw new Error('injected-close');
        }
      },
    },
    publish: async (stage, final) => {
      calls.push('publish');
      await link(stage, final);
    },
  };
}

for (const failure of ['sync', 'close']) {
  test(`publication ${failure} failure preserves only the stage; final never exists and publish is never invoked`, async (t) => {
    const fixture = await publicationFixture(t, failure);
    await assert.rejects(
      publishEvidence(fixture.file, fixture.stagePath, fixture.finalPath, publicationState, fixture.publish),
      { message: `injected-${failure}` },
    );
    assert.deepEqual(fixture.calls, ['write', 'sync', 'close']);
    await assert.rejects(stat(fixture.finalPath), { code: 'ENOENT' });
    const staged = JSON.parse(await readFile(fixture.stagePath, 'utf8'));
    assert.ok(Object.values(staged.cases).every((item) => item.status === 'PASS')); // Reproduces the dangerous candidate, never published.
    assert.deepEqual(await readdir(fixture.directory), [fixture.stagePath.split('/').at(-1)]);
    assert.throws(() => freshAttempt(id, [fixture.stagePath.split('/').at(-1)]));
    await assert.rejects(open(fixture.stagePath, 'wx', 0o600), { code: 'EEXIST' }); // No stage overwrite/retry.
  });
}
test('publication links exclusively only after successful write/sync/close, retaining the same small stage inode', async (t) => {
  const fixture = await publicationFixture(t);
  await publishEvidence(
    fixture.file,
    fixture.stagePath,
    fixture.finalPath,
    publicationState,
    fixture.publish,
  );
  assert.deepEqual(fixture.calls, ['write', 'sync', 'close', 'publish']);
  assert.deepEqual(JSON.parse(await readFile(fixture.finalPath, 'utf8')), evidencePacket(publicationState));
  const stage = await stat(fixture.stagePath),
    final = await stat(fixture.finalPath);
  assert.equal(stage.ino, final.ino);
  assert.equal(stage.nlink, 2);
  assert.equal(stage.mode & 0o777, 0o600);
});
test('a final-path collision never overwrites earlier evidence or retries publication; the closed stage remains', async (t) => {
  const fixture = await publicationFixture(t);
  await writeFile(fixture.finalPath, 'previous-evidence', { flag: 'wx', mode: 0o600 });
  await assert.rejects(
    publishEvidence(fixture.file, fixture.stagePath, fixture.finalPath, publicationState, fixture.publish),
    { code: 'EEXIST' },
  );
  assert.deepEqual(fixture.calls, ['write', 'sync', 'close', 'publish']);
  assert.equal(await readFile(fixture.finalPath, 'utf8'), 'previous-evidence');
  assert.deepEqual(JSON.parse(await readFile(fixture.stagePath, 'utf8')), evidencePacket(publicationState));
});
test('entrypoint and source fences require native review; offline tests never call runNative', () => {
  const source = readFileSync(new URL('./public-sse-recovery-live.mjs', import.meta.url), 'utf8');
  assert.ok(
    source.includes('BROWSER_ARGS') &&
      source.includes('awaitStableUiEligibility') &&
      source.includes('readBrowserJson'),
  );
  assert.equal(source.includes('route.fulfill'), false);
  assert.equal(source.includes('window.confirm'), false);
  assert.equal(source.includes('storageState('), false);
  assert.equal(source.includes('screenshot('), false);
  assert.equal(source.includes('cancelPosts: 0'), true);
  assert.ok(
    source.includes("diagnose('progress-before')") &&
      source.includes("diagnose('recovery-get-first'") &&
      source.includes("diagnose('recovery-get-second'"),
  );
  const ignore = source.search(
    /if \(kind === 'ignore-eligibility'\) \{\s*return await route\.abort\('blockedbyclient'\)\.catch\(\(\) => \{\}\);\s*\}/,
  );
  assert.ok(ignore > 0 && ignore < source.indexOf('const sequence = gate.fence.start()'));
  assert.match(source, /approvedRead = true;\s+guardStep = 'eligibility-response'/);
  const launch = source.slice(
    source.search(/pass\(phase\);\s+phase = 'launch'/),
    source.indexOf('const validateSnapshot'),
  );
  const automation = readFileSync(new URL('./public-automation-live.mjs', import.meta.url), 'utf8');
  assert.ok(launch.indexOf('gate.targetEnabled = true') < launch.indexOf('await page.goto('));
  assert.ok(
    automation.indexOf('own.scanTarget = target') <
      automation.indexOf('await own.page.goto(`${ORIGIN}/scans/new`)'),
  );
  for (const step of LAUNCH_STEPS) {
    assert.ok(launch.includes(`diagnoseLaunch('${step}'`), step);
  }
  assert.ok(
    launch.indexOf('await awaitLaunchEligibility(') < launch.indexOf("diagnoseLaunch('consent-check')"),
  );
  assert.ok(launch.indexOf('uiLaunchReady(confirmed, true)') < launch.indexOf('gate.arm()'));
  assert.equal((launch.match(/\.click\(/g) ?? []).length, 1);
  for (const forbidden of [
    'force:',
    'setChecked',
    'Проверить допуск снова',
    'dispatchEvent',
    'route.fulfill',
  ]) {
    assert.equal(launch.includes(forbidden), false);
  }
  assert.ok(source.includes('requestEpochs.get(response.request()) === recoveryEpoch'));
  assert.ok(
    source.indexOf("page.off('response', capture)") <
      source.indexOf("snapshot = await progress('after-online')"),
  );
});
