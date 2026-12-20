// PREPARED ONLY. Main coordinator must review, recover the incident and deploy the new build first.
// Offline: node --test tests-e2e/public-sse-recovery-live.test.mjs
// Native: --run --ack-coordinator-readygo --ack-source-deployed --ack-no-llm-posts --attempt-id NEW_UUID
// Zero cancels, no resubmission/recovery mutations. The server retains the one account/scan.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { link, open, readdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import {
  ORIGIN,
  SCANS,
  CHECKS,
  TARGETS,
  BROWSER_ARGS,
  fixedUrl,
  allowedApiGet,
  safeReadRequest,
  safeMutationRequest,
  consumePermit,
  validIntent,
  eligibilityReady,
  EligibilityFence,
  awaitEligibility,
  awaitStableUiEligibility,
  readLaunchForm,
  uiLaunchReady,
  assertAuthUser,
  trackBrowserReadPage,
  readBrowserJson,
  settleAuthNavigation,
  settleReportNavigation,
  loadContracts,
  progressExpectation,
  progressDomSample,
  progressSampleMatches,
  runtimeProbeRead,
  assertRuntimeOffReply,
} from './public-product-live.mjs';

export const GLOBAL_MS = 600_000; // Includes a reserved 10s for browser shutdown/evidence.
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const FLAGS = ['--run', '--ack-coordinator-readygo', '--ack-source-deployed', '--ack-no-llm-posts'];
const STATES = ['queued', 'running', 'completed', 'partial', 'failed', 'cancelled'];
const TERMINAL = STATES.slice(2);
const CASES = [
  'registration',
  'launch',
  'first_stream',
  'ui_recovery',
  'wire_replay',
  'snapshot',
  'exhausted_replay',
  'safety',
];
const CODES = [
  'NOT_RUN',
  'VERIFIED',
  'ASSERTION_FAILED',
  'WIRE_READ_FAILED',
  'UI_RECOVERY_UNOBSERVED',
  'GLOBAL_DEADLINE',
  'LAUNCH_ELIGIBILITY_TIMEOUT',
  'LAUNCH_ELIGIBILITY_NOT_READY',
  'INTERRUPTED',
  'REQUEST_GUARD',
  'CLEANUP_FAILED',
  'EVIDENCE_WRITE_FAILED',
];
const exact = (value, keys) =>
  value &&
  typeof value === 'object' &&
  !Array.isArray(value) &&
  isDeepStrictEqual(Object.keys(value).sort(), [...keys].sort());
const cursor = (value) =>
  typeof value === 'string' && /^(0|[1-9]\d{0,15})$/.test(value) && Number.isSafeInteger(Number(value));
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export const RECOVERY_STEPS = Object.freeze([
  'progress-before',
  'status-read',
  'status-http',
  'status-decode',
  'status-validate',
  'progress-dom',
  'progress-compare',
  'realtime-before',
  'offline-enter',
  'offline-hold',
  'online-enter',
  'recovery-get-first',
  'recovery-get-second',
  'progress-after',
  'realtime-after',
  'recovery-state',
  'recovered',
]);
export const LAUNCH_STEPS = Object.freeze([
  'navigate',
  'form-visible',
  'reference-fill',
  'checks-select',
  'eligibility-wait',
  'eligibility-recheck',
  'consent-check',
  'consent-recheck',
  'arm',
  'submit-click',
  'receipt',
  'report-navigation',
  'launched',
]);
export function launchDiagnostic(input = {}) {
  const out = {};

  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return out;
  }

  if (LAUNCH_STEPS.includes(input.step)) {
    out.step = input.step;
  }

  if (['timeout', 'not-ready', 'read-error', 'interrupted'].includes(input.waitFailure)) {
    out.waitFailure = input.waitFailure;
  }

  for (const key of ['eligibilityReads', 'eligibilitySequence', 'ignoredEligibility', 'checkIndex']) {
    if (Number.isInteger(input[key]) && input[key] >= 0 && input[key] <= (key === 'checkIndex' ? 3 : 25)) {
      out[key] = input[key];
    }
  }

  if (
    Number.isInteger(input.eligibilityHttpStatus) &&
    input.eligibilityHttpStatus >= 100 &&
    input.eligibilityHttpStatus <= 599
  ) {
    out.eligibilityHttpStatus = input.eligibilityHttpStatus;
  }

  for (const key of [
    'formPresent',
    'referenceMatches',
    'inputEnabled',
    'inputValid',
    'checksMatch',
    'checksEnabled',
    'consentEnabled',
    'consentChecked',
    'submitEnabled',
    'uiEligibilityReady',
    'hasAlert',
    'waitActive',
    'routeMatches',
    'authorityActive',
    'domReadPending',
    'sequenceStable',
    'targetEnabled',
    'armed',
    'fenceAdvanced',
    'grantPresent',
    'grantFresh',
    'eligibilityResultCurrent',
    'eligibilityFullChecks',
    'eligibilityResponseReady',
    'eligibilityRefused',
  ]) {
    if (typeof input[key] === 'boolean') {
      out[key] = input[key];
    }
  }

  if (out.eligibilityResultCurrent === false) {
    for (const key of [
      'eligibilityHttpStatus',
      'eligibilityFullChecks',
      'eligibilityResponseReady',
      'eligibilityRefused',
    ]) {
      delete out[key];
    }
  }

  return out;
}
export function launchGateDiagnostic(gate, after, now = Date.now()) {
  const current = gate.eligibilityResult?.sequence === gate.fence.sequence;

  return launchDiagnostic({
    eligibilityReads: gate.eligibilityReads,
    eligibilitySequence: gate.fence.sequence,
    ignoredEligibility: gate.ignoredEligibility,
    targetEnabled: gate.targetEnabled,
    armed: gate.armed !== null,
    fenceAdvanced: gate.fence.sequence > after,
    grantPresent: gate.fence.grant !== null,
    grantFresh: gate.fence.fresh(after, now),
    eligibilityResultCurrent: current,
    ...(current
      ? {
          eligibilityHttpStatus: gate.eligibilityResult.httpStatus,
          eligibilityFullChecks: gate.eligibilityResult.fullChecks,
          eligibilityResponseReady: gate.eligibilityResult.ready,
          eligibilityRefused: gate.eligibilityResult.refused,
        }
      : {}),
  });
}
export async function awaitLaunchEligibility(gate, after, read, active, observe = () => {}, options = {}) {
  const sample = async () => {
    const sequence = gate.fence.sequence;
    observe({ domReadPending: true });
    const value = await read();
    observe({ domReadPending: false, sequenceStable: gate.fence.sequence === sequence });

    return value;
  };
  try {
    return await awaitStableUiEligibility(gate, after, sample, active, observe, options);
  } catch (error) {
    const localTimeout = error?.message === 'GLOBAL_DEADLINE' && active();
    observe({
      waitFailure: localTimeout
        ? 'timeout'
        : error?.message === 'ELIGIBILITY_NOT_READY'
          ? 'not-ready'
          : active()
            ? 'read-error'
            : 'interrupted',
    });

    // The shared helper uses GLOBAL_DEADLINE for its 35s read/pause budget too.
    // Keep the global interrupt distinct; never turn missing readiness into success.
    if (localTimeout) {
      throw new Error('LAUNCH_ELIGIBILITY_TIMEOUT');
    }

    if (error?.message === 'ELIGIBILITY_NOT_READY') {
      throw new Error('LAUNCH_ELIGIBILITY_NOT_READY');
    }

    throw error;
  }
}
const REALTIME_MODES = ['connecting', 'connected', 'reconnecting', 'polling', 'stopped', 'unknown'];
export function recoveryDiagnostic(input = {}) {
  const out = {};

  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return out;
  }

  if (RECOVERY_STEPS.includes(input.step)) {
    out.step = input.step;
  }

  if (['before-offline', 'after-online', 'terminal-snapshot'].includes(input.progressContext)) {
    out.progressContext = input.progressContext;
  }

  if (['runner-get', 'ui-get-first', 'ui-get-second'].includes(input.statusSource)) {
    out.statusSource = input.statusSource;
  }

  for (const key of ['beforeState', 'afterState', 'snapshotState']) {
    if (STATES.includes(input[key])) {
      out[key] = input[key];
    }
  }

  if (REALTIME_MODES.includes(input.realtimeMode)) {
    out.realtimeMode = input.realtimeMode;
  }

  if (['sse-reconnected', 'get-snapshot'].includes(input.method)) {
    out.method = input.method;
  }

  for (const key of ['sample', 'uiGets', 'connectionsBefore', 'connectionsAfter']) {
    if (
      Number.isInteger(input[key]) &&
      input[key] >= 0 &&
      input[key] <= (key === 'sample' ? 8 : key === 'uiGets' ? 2 : 600)
    ) {
      out[key] = input[key];
    }
  }
  for (const key of [
    'statusOk',
    'decoded',
    'nativePercentUnknown',
    'scanMatches',
    'checksMatch',
    'profileMatches',
    'platformMatches',
    'digestValid',
    'digestStable',
    'referenceMatches',
    'hasProgress',
    'hasPerCheck',
    'snapshotsStable',
    'routeMatches',
    'domMatches',
    'stateMatches',
    'barMatches',
    'countsMatch',
    'remainingMatch',
    'percentMatches',
    'timeHonest',
    'indeterminate',
  ]) {
    if (typeof input[key] === 'boolean') {
      out[key] = input[key];
    }
  }

  return out;
}
// page.evaluate returns only this finite mode, never realtime copy/HTML.
export function realtimeDomSample(element) {
  const modes = {
    'SSE: подключаемся; статус обновляется через GET': 'connecting',
    'SSE: подключён; этап подтверждается GET': 'connected',
    'SSE: переподключение; статус обновляется через GET': 'reconnecting',
    'SSE: недоступен; статус обновляется через GET': 'polling',
    'Скан отменён; realtime остановлен': 'stopped',
    'Скан завершён; realtime остановлен': 'stopped',
  };
  const text = element.textContent?.trim();

  return Object.hasOwn(modes, text) ? modes[text] : 'unknown';
}
export function recoveryMethod({
  snapshotState,
  realtimeMode,
  uiGets,
  connectionsBefore,
  connectionsAfter,
  routeMatches,
  domMatches,
}) {
  assert.ok(STATES.includes(snapshotState) && routeMatches === true && domMatches === true);
  assert.ok(Number.isInteger(uiGets) && uiGets >= (TERMINAL.includes(snapshotState) ? 1 : 2) && uiGets <= 2);
  assert.ok(
    Number.isInteger(connectionsBefore) &&
      Number.isInteger(connectionsAfter) &&
      connectionsBefore >= 0 &&
      connectionsAfter >= connectionsBefore &&
      connectionsAfter <= 600,
  );
  assert.ok(
    TERMINAL.includes(snapshotState)
      ? realtimeMode === 'stopped'
      : ['connecting', 'connected', 'reconnecting', 'polling'].includes(realtimeMode),
  );

  return realtimeMode === 'connected' && connectionsAfter > connectionsBefore
    ? 'sse-reconnected'
    : 'get-snapshot';
}
export function parseArgs(args) {
  if (!args.length) {
    return null;
  }

  if (isDeepStrictEqual(args, ['--preflight'])) {
    return 'offline';
  }

  assert.ok(
    args.length === 6 &&
      isDeepStrictEqual(args.slice(0, 4), FLAGS) &&
      args[4] === '--attempt-id' &&
      UUID.test(args[5]),
  );

  return args[5];
}
export function freshAttempt(id, filenames) {
  assert.ok(UUID.test(id) && !filenames.some((name) => name.includes(id)));
}
export function readAllowed(input, ids) {
  if (!fixedUrl(input)) {
    return false;
  }

  const url = new URL(input);

  if (url.pathname.startsWith('/api/')) {
    return allowedApiGet(input, ids);
  }

  return (
    !url.search &&
    (['/', '/register', '/account', '/scans', '/scans/new', '/favicon.ico'].includes(url.pathname) ||
      [...ids].some((id) => UUID.test(id) && url.pathname === `/scans/${id}`) ||
      /^\/assets\/[A-Za-z0-9._-]+\.(?:js|css|svg|png|webp|woff2?)$/.test(url.pathname))
  );
}
// ScanCreatePage probes this exact example while its reference field is empty.
// Abort it locally, never dispatch it or let it contribute eligibility authority.
const BOOTSTRAP_REFERENCE =
  'registry-1.docker.io/library/nginx@sha256:0dcc88822d45581e65ae329f8be769762bf628d3b2bb7d2a077d4aa5c98b30e3';
export class MutationGate {
  accounts = 0;
  launches = 0;
  eligibilityReads = 0;
  ignoredEligibility = 0;
  targetEnabled = false;
  armed = null;
  fence = new EligibilityFence();
  eligibilityPending = Promise.resolve();
  eligibilityResult = null;
  constructor(owner, active) {
    this.active = active;
    this.permit = {
      path: '/api/v1/auth/register',
      used: false,
      matches: (body) => exact(body, ['email', 'password']) && isDeepStrictEqual(body, owner),
    };
  }
  arm() {
    assert.ok(this.active() && this.targetEnabled && this.launches === 0);
    this.armed = this.fence.sequence;
  }
  async admit(path, body) {
    assert.ok(this.active() && !path.includes('/llm/')); // Before ANY permit or asynchronous wait.

    if (
      path === '/api/v1/auth/register' &&
      this.accounts === 0 &&
      consumePermit(this.permit, 'POST', path, body)
    ) {
      this.accounts++;

      return 'register';
    }

    if (path === `${SCANS}/images/eligibility`) {
      assert.ok(this.targetEnabled && ++this.eligibilityReads <= 24, 'eligibility-budget');
      assert.ok(
        exact(body, ['imageReference', 'checks']) &&
          Array.isArray(body.checks) &&
          body.checks.length > 0 &&
          body.checks.every(
            (check, index) =>
              CHECKS.includes(check) &&
              (!index || CHECKS.indexOf(body.checks[index - 1]) < CHECKS.indexOf(check)),
          ),
        'eligibility-shape',
      );

      if (body.imageReference === BOOTSTRAP_REFERENCE && this.armed === null && this.launches === 0) {
        this.ignoredEligibility++;

        return 'ignore-eligibility';
      }

      assert.ok(body.imageReference === TARGETS[0].reference, 'eligibility-target');

      return 'eligibility';
    }

    assert.ok(path === SCANS && this.launches === 0 && this.armed !== null && validIntent(body, TARGETS[0]));
    const sequence = this.armed;
    assert.ok(
      await awaitEligibility(
        this.fence,
        sequence,
        this.eligibilityPending,
        () => this.active() && this.launches === 0 && this.armed === sequence,
        5000,
      ),
    );
    assert.ok(this.active() && this.launches === 0 && this.armed === sequence);
    this.launches++;
    this.armed = null; // Spent BEFORE dispatch; unknown response never authorizes retry.

    return 'scan';
  }
}
export class ReplayLedger {
  last = '0';
  count = 0;
  terminal = null;
  accept(events) {
    assert.ok(Array.isArray(events) && events.length <= 128);
    for (const event of events) {
      assert.ok(
        exact(event, ['id', 'state', 'percent']) &&
          cursor(event.id) &&
          Number(event.id) > Number(this.last) &&
          STATES.includes(event.state) &&
          event.percent === null &&
          !this.terminal &&
          ++this.count <= 128,
      );
      this.last = event.id;

      if (TERMINAL.includes(event.state)) {
        this.terminal = event;
      }
    }
  }
}
export function assertReplaySnapshot(ledger, snapshot) {
  assert.ok(ledger.terminal && ['completed', 'cancelled'].includes(ledger.terminal.state));
  assert.equal(snapshot.state, ledger.terminal.state);
  assert.equal(snapshot.percent, null);
  assert.deepEqual(snapshot.checks, CHECKS);

  if (snapshot.state === 'completed') {
    for (const check of CHECKS) {
      assert.equal(snapshot.perCheck?.[check]?.outcome, 'checked');
    }
  }
}
// Self-contained page.evaluate function; returns ONLY validated event metadata. No synthetic native replies.
export async function readSseInPage({ path, scanId, after, first, timeoutMs }) {
  const controller = new AbortController();
  let reader;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    if (
      !/^[a-f0-9-]{36}$/.test(scanId) ||
      path !== `/api/v1/browser/scans/${scanId}/events` ||
      !/^(0|[1-9]\d{0,15})$/.test(after) ||
      !Number.isSafeInteger(Number(after)) ||
      !Number.isInteger(timeoutMs) ||
      timeoutMs < 1 ||
      timeoutMs > 125_000
    ) {
      throw new Error();
    }

    const response = await fetch(path, {
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      signal: controller.signal,
      headers: after === '0' ? {} : { 'Last-Event-ID': after },
    });

    if (
      response.status !== 200 ||
      !/^text\/event-stream(?:;|$)/i.test(response.headers.get('content-type') ?? '')
    ) {
      throw new Error();
    }

    reader = response.body?.getReader();

    if (!reader) {
      throw new Error();
    }

    const decoder = new TextDecoder('utf-8', { fatal: true }),
      events = [];
    let buffer = '',
      bytes = 0,
      frames = 0,
      last = Number(after),
      terminal = false;
    for (;;) {
      const part = await reader.read();

      if (part.done) {
        buffer += decoder.decode();

        if (buffer.trim()) {
          throw new Error();
        }

        return { events, ended: true };
      }

      bytes += part.value.byteLength;

      if (bytes > 65_536) {
        throw new Error();
      }

      buffer = (buffer + decoder.decode(part.value, { stream: true })).replaceAll('\r\n', '\n');
      for (let end; (end = buffer.indexOf('\n\n')) >= 0; ) {
        const frame = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);

        if (++frames > 128 || frame.length > 4096) {
          throw new Error();
        }

        const fields = {};
        for (const line of frame.split('\n')) {
          if (!line || line.startsWith(':') || /^retry: \d+$/.test(line)) {
            continue;
          }

          const match = /^(id|event|data): ?(.*)$/.exec(line);

          if (!match || Object.hasOwn(fields, match[1])) {
            throw new Error();
          }

          fields[match[1]] = match[2];
        }

        if (!Object.keys(fields).length) {
          continue;
        }

        if (
          Object.keys(fields).sort().join(',') !== 'data,event,id' ||
          fields.event !== 'scan' ||
          !/^[1-9]\d{0,15}$/.test(fields.id) ||
          !Number.isSafeInteger(Number(fields.id)) ||
          Number(fields.id) <= last ||
          terminal
        ) {
          throw new Error();
        }

        const data = JSON.parse(fields.data);

        if (
          !data ||
          Object.keys(data).sort().join(',') !== 'percent,scanId,state' ||
          data.scanId !== scanId ||
          data.percent !== null ||
          !['queued', 'running', 'completed', 'partial', 'failed', 'cancelled'].includes(data.state)
        ) {
          throw new Error();
        }

        last = Number(fields.id);
        terminal = ['completed', 'partial', 'failed', 'cancelled'].includes(data.state);
        events.push({ id: fields.id, state: data.state, percent: null });

        if (first) {
          return { events, ended: false };
        } // finally cancels reader + aborts connection after first durable ID.
      }

      if (buffer.length > 4096) {
        throw new Error();
      }
    }
  } catch {
    throw new Error('WIRE_READ_FAILED');
  } finally {
    clearTimeout(timer);
    const cancelled = reader?.cancel();
    controller.abort();
    await cancelled?.catch(() => {});
  }
}
const GUARD_REASONS = [
  'url',
  'headers',
  'llm-post',
  'read-allowlist',
  'read-budget',
  'mutation-method',
  'mutation-headers',
  'mutation-body',
  'mutation-admission',
  'eligibility-budget',
  'eligibility-shape',
  'eligibility-target',
  'eligibility-response',
  'scan-response',
  'dispatch',
  'redirect',
  'runtime-reply',
  'websocket',
  'page-error',
];
export function requestCategory(input) {
  if (!fixedUrl(input)) {
    return 'external';
  }

  const path = new URL(input).pathname;

  if (path === '/api/v1/auth/register') {
    return 'register';
  }

  if (path === '/api/v1/auth/me') {
    return 'auth-me';
  }

  if (path === `${SCANS}/images/eligibility`) {
    return 'eligibility';
  }

  if (path === SCANS) {
    return 'scans';
  }

  if (path.startsWith(`${SCANS}/`) && path.includes('/llm/')) {
    return 'llm';
  }

  if (path.startsWith('/api/v1/browser/runtime/')) {
    return 'runtime';
  }

  if (path.startsWith('/api/')) {
    return 'api-other';
  }

  if (path.startsWith('/assets/')) {
    return 'asset';
  }

  return 'document';
}
export function deniedRequestDiagnostic(input = {}) {
  const out = {};

  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return out;
  }

  if (CASES.includes(input.phase)) {
    out.phase = input.phase;
  }

  if (GUARD_REASONS.includes(input.reason)) {
    out.reason = input.reason;
  }

  if (['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'OTHER'].includes(input.method)) {
    out.method = input.method;
  }

  if (
    [
      'document',
      'stylesheet',
      'image',
      'media',
      'font',
      'script',
      'texttrack',
      'xhr',
      'fetch',
      'eventsource',
      'websocket',
      'manifest',
      'other',
    ].includes(input.resourceType)
  ) {
    out.resourceType = input.resourceType;
  }

  if (
    [
      'external',
      'register',
      'auth-me',
      'eligibility',
      'scans',
      'llm',
      'runtime',
      'api-other',
      'asset',
      'document',
    ].includes(input.routeCategory)
  ) {
    out.routeCategory = input.routeCategory;
  }

  return out;
}
export function recordDeniedRequest(state, input) {
  state.deniedRequestDiagnostic ??= deniedRequestDiagnostic(input);
}
export function evidencePacket(state) {
  const result = {
    schemaVersion: 1,
    scope: 'native-public8081-sse-recovery',
    attemptId: UUID.test(state.attemptId) ? state.attemptId : null,
    actuallyRun: state.actual === true,
    origin: ORIGIN,
    target: TARGETS[0].reference,
    checks: [...CHECKS],
    globalBudgetMs: GLOBAL_MS,
    maxAccounts: 1,
    maxScans: 1,
    cancelPosts: 0,
    llmPostsDispatched: 0,
    autoSummaryOptIn: false,
    syntheticResponses: false,
    credentialsPersisted: false,
    screenshots: false,
    har: false,
    storageState: false,
    lifecycleOperations: 0,
    nativeScanMayRemainActive: state.launches > 0 && state.terminalConfirmed !== true,
    browserClosed: state.browserClosed === true,
    cases: {},
  };
  for (const key of ['startedAt', 'finishedAt']) {
    if (typeof state[key] === 'string' && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(state[key])) {
      result[key] = state[key];
    }
  }

  if (UUID.test(state.scanId)) {
    result.scanId = state.scanId;
  }

  if (typeof state.digest === 'string' && /^sha256:[a-f0-9]{64}$/.test(state.digest)) {
    result.digest = state.digest;
  }

  for (const key of [
    'launches',
    'accounts',
    'reads',
    'blockedRequests',
    'ignoredEligibility',
    'pageErrors',
    'wireConnections',
    'observedEvents',
    'uiStreamConnections',
  ]) {
    if (Number.isSafeInteger(state[key]) && state[key] >= 0 && state[key] <= 1000) {
      result[key] = state[key];
    }
  }
  for (const key of ['firstEventId', 'lastEventId']) {
    if (cursor(state[key])) {
      result[key] = state[key];
    }
  }

  if (typeof state.uiResumeWithCursor === 'boolean') {
    result.uiResumeWithCursor = state.uiResumeWithCursor;
  }

  if (state.uiRecoveryDiagnostic || state.recoveryDiagnostic) {
    result.recoveryDiagnostic = recoveryDiagnostic(state.uiRecoveryDiagnostic ?? state.recoveryDiagnostic);
  }

  if (state.deniedRequestDiagnostic) {
    result.deniedRequestDiagnostic = deniedRequestDiagnostic(state.deniedRequestDiagnostic);
  }

  if (state.launchDiagnostic) {
    result.launchDiagnostic = launchDiagnostic(state.launchDiagnostic);
  }

  if (['completed', 'cancelled'].includes(state.terminalState)) {
    result.terminalState = state.terminalState;
  }

  for (const name of CASES) {
    const item = state.cases?.[name];
    result.cases[name] = {
      status: ['PASS', 'FAIL', 'BLOCKED'].includes(item?.status) ? item.status : 'BLOCKED',
      code: CODES.includes(item?.code) ? item.code : 'NOT_RUN',
    };
  }

  return result;
}
async function bounded(promise, ms) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('GLOBAL_DEADLINE')), Math.max(1, ms));
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

// A stage is never an acceptance receipt. Sync/close failures leave it intact and
// cannot reach publication; link is atomic/exclusive and never replaces a final.
export async function publishEvidence(file, stagePath, finalPath, state, publishFile = link) {
  try {
    await bounded(
      (async () => {
        await file.writeFile(JSON.stringify(evidencePacket(state), null, 2) + '\n');
        await file.sync();
      })(),
      1500,
    );
  } finally {
    await bounded(file.close(), 500);
  }
  await publishFile(stagePath, finalPath); // No retry, unlink or other fallible cleanup after commit.
}
async function runNative(attemptId) {
  freshAttempt(attemptId, [
    ...(await readdir(join(ROOT, 'docs'))),
    ...(await readdir(join(ROOT, 'tests-e2e/test-results'))),
  ]);
  assert.ok(
    ![
      'DEBUG',
      'PWDEBUG',
      'NODE_DEBUG',
      'NODE_OPTIONS',
      'NODE_PATH',
      'PLAYWRIGHT_TRACE_DIR',
      'PLAYWRIGHT_BROWSERS_PATH',
    ].some((key) => process.env[key]),
  );
  const state = {
    attemptId,
    startedAt: new Date().toISOString(),
    cases: {},
    reads: 0,
    blockedRequests: 0,
    pageErrors: 0,
    uiStreamConnections: 0,
    wireConnections: 0,
  };
  const finalPath = join(ROOT, `tests-e2e/test-results/public-sse-recovery-${attemptId}.json`),
    stagePath = `${finalPath}.stage`;
  const file = await open(stagePath, 'wx', 0o600); // Reserves the UUID before browser launch; failed stages prohibit reuse.
  const deadline = performance.now() + GLOBAL_MS - 10_000;
  let stopped = false,
    fatal,
    server,
    browser,
    context,
    page,
    phase = 'registration',
    pendingCreation = Promise.resolve(),
    epoch = 0,
    offline = false;
  const ids = new Set(),
    requestEpochs = new WeakMap(),
    ledger = new ReplayLedger();
  const active = () => !stopped && !fatal && performance.now() < deadline;
  let interrupt;
  const interrupted = new Promise((_, reject) => {
    interrupt = (code) => {
      if (!fatal) {
        fatal = code;
        stopped = true;
        reject(new Error(code));
      }
    };
  });
  const timer = setTimeout(() => interrupt('GLOBAL_DEADLINE'), GLOBAL_MS - 10_000);
  const signal = () => interrupt('INTERRUPTED');
  for (const name of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.once(name, signal);
  }
  const pass = (name) => {
    assert.ok(active());
    state.cases[name] = { status: 'PASS', code: 'VERIFIED' };
  };
  const owner = {
    email: `sse-${attemptId}@example.invalid`,
    password: randomBytes(40).toString('base64url'),
  };
  const gate = new MutationGate(owner, active);
  const noteDenied = (reason, request, input) => {
    // First denial wins; concurrent aborts/shutdown cannot erase the original cause.
    recordDeniedRequest(state, {
      phase,
      reason,
      method: request?.method(),
      resourceType: request?.resourceType(),
      routeCategory: input !== undefined || request ? requestCategory(input ?? request.url()) : undefined,
    });
  };
  let launchAfter;
  const diagnoseLaunch = (step, observations = {}) => {
    if (!stopped) {
      state.launchDiagnostic = launchDiagnostic({
        ...observations,
        step,
        ...launchGateDiagnostic(gate, launchAfter),
      });
    }
  };
  let progressContext,
    sample = 0;
  const diagnose = (step, observations = {}) => {
    state.recoveryDiagnostic = recoveryDiagnostic({ step, progressContext, sample, ...observations });
  };
  try {
    await Promise.race([
      interrupted,
      (async () => {
        const { chromium, expect } = await import('@playwright/test'),
          { decoder } = await loadContracts();
        const env = Object.fromEntries(
          ['PATH', 'HOME', 'TMPDIR', 'LANG', 'TZ', 'SystemRoot']
            .filter((key) => process.env[key] !== undefined)
            .map((key) => [key, process.env[key]]),
        );
        server = await chromium.launchServer({
          headless: true,
          timeout: 20_000,
          handleSIGINT: false,
          handleSIGTERM: false,
          handleSIGHUP: false,
          env,
          args: [...BROWSER_ARGS],
        });

        if (!active()) {
          await server.kill();
          throw new Error('INTERRUPTED');
        }

        browser = await chromium.connect(server.wsEndpoint());
        context = await browser.newContext({
          viewport: { width: 1280, height: 1000 },
          reducedMotion: 'reduce',
          serviceWorkers: 'block',
          acceptDownloads: false,
        });
        const responseJson = async (response, limit = 8192) => {
          assert.ok(response);
          const body = await bounded(response.body(), 10_000);
          assert.ok(body.length <= limit);

          return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body));
        };
        await context.route('**/*', async (route) => {
          const request = route.request();
          let approvedRead = false,
            guardStep = 'url';
          const deny = async (reason) => {
            noteDenied(reason, request);
            state.blockedRequests++;
            interrupt('REQUEST_GUARD');
            await route.abort('blockedbyclient').catch(() => {});
          };
          try {
            if (!fixedUrl(request.url())) {
              return await deny('url');
            }

            guardStep = 'headers';
            const url = new URL(request.url()),
              method = request.method(),
              headers = await request.allHeaders();

            if (method === 'POST' && url.pathname.includes('/llm/')) {
              return await deny('llm-post');
            } // Never waits or consumes a permit.

            if (!active()) {
              return await route.abort();
            }

            if (method === 'GET') {
              guardStep = 'read-allowlist';

              if (gate.launches && !state.scanId && !readAllowed(request.url(), ids)) {
                await bounded(pendingCreation, 10_000);
              }

              approvedRead = safeReadRequest(request.url(), headers) && readAllowed(request.url(), ids);
              assert.ok(approvedRead);
              guardStep = 'read-budget';
              assert.ok(++state.reads <= 600 && active());
              requestEpochs.set(request, epoch);

              if (
                epoch > 0 &&
                request.resourceType() === 'eventsource' &&
                cursor(headers['last-event-id']) &&
                headers['last-event-id'] !== '0'
              ) {
                state.uiResumeWithCursor = true;
              }

              guardStep = 'dispatch';

              return await route.continue();
            }

            guardStep = 'mutation-method';
            assert.equal(method, 'POST');
            guardStep = 'mutation-headers';
            assert.ok(safeMutationRequest(request.url(), headers));
            guardStep = 'mutation-body';
            const body = request.postDataJSON();
            guardStep = 'mutation-admission';
            const kind = await gate.admit(url.pathname, body);
            assert.ok(active());

            if (kind === 'ignore-eligibility') {
              return await route.abort('blockedbyclient').catch(() => {});
            }

            if (kind === 'eligibility') {
              approvedRead = true;
              guardStep = 'eligibility-response';
              const sequence = gate.fence.start();
              gate.eligibilityPending = (async () => {
                await route.continue();
                const response = await request.response(),
                  value = await responseJson(response);

                if (active() && response.status() === 200) {
                  gate.fence.accept(sequence, body, value, TARGETS[0]);
                }

                if (sequence === gate.fence.sequence) {
                  gate.eligibilityResult = {
                    sequence,
                    httpStatus: response.status(),
                    fullChecks: isDeepStrictEqual(body.checks, CHECKS),
                    ready: eligibilityReady(value, TARGETS[0]),
                    refused:
                      isDeepStrictEqual(body.checks, CHECKS) &&
                      (response.status() !== 200 || !eligibilityReady(value, TARGETS[0])),
                  };
                }
              })();

              return await gate.eligibilityPending;
            }

            if (kind === 'scan') {
              guardStep = 'scan-response';
              pendingCreation = (async () => {
                await route.continue();
                const response = await request.response();
                assert.equal(response?.status(), 202);
                const value = await responseJson(response);
                assert.ok(UUID.test(value?.scanId));
                state.scanId = value.scanId;
                ids.add(value.scanId);
              })();

              return await pendingCreation;
            }

            guardStep = 'dispatch';
            await route.continue();
          } catch (error) {
            if (
              active() &&
              !(approvedRead && (offline || request.failure()?.errorText === 'net::ERR_ABORTED'))
            ) {
              await deny(GUARD_REASONS.includes(error?.message) ? error.message : guardStep);
            } else {
              await route.abort().catch(() => {});
            }
          }
        });
        context.on('response', (response) => {
          state.actual = true;

          if (!fixedUrl(response.url()) || (response.status() >= 300 && response.status() < 400)) {
            noteDenied(!fixedUrl(response.url()) ? 'url' : 'redirect', response.request());
            interrupt('REQUEST_GUARD');
          }

          if (runtimeProbeRead(response.url(), response.request().method())) {
            try {
              assertRuntimeOffReply(response.url(), 'GET', response.status());
            } catch {
              noteDenied('runtime-reply', response.request());
              interrupt('REQUEST_GUARD');
            }
          }

          if (
            state.scanId &&
            response.url() === `${ORIGIN}${SCANS}/${state.scanId}/events` &&
            response.request().resourceType() === 'eventsource' &&
            response.status() === 200
          ) {
            state.uiStreamConnections++;
          }
        });
        await context.routeWebSocket('**/*', (socket) => {
          noteDenied('websocket', null, socket.url());
          state.blockedRequests++;
          interrupt('REQUEST_GUARD');
          socket.close();
        });
        page = await context.newPage();
        page.setDefaultTimeout(15_000);
        page.setDefaultNavigationTimeout(20_000);
        page.on('pageerror', () => {
          noteDenied('page-error');
          state.pageErrors++;
          interrupt('REQUEST_GUARD');
        });
        trackBrowserReadPage(page, { active, sessionVersion: () => 0 });
        await page.goto(`${ORIGIN}/register`);
        await page.getByLabel('Email', { exact: true }).fill(owner.email);
        await page.getByLabel('Пароль', { exact: true }).fill(owner.password);
        const registered = page.waitForResponse(
          (r) => r.url() === `${ORIGIN}/api/v1/auth/register` && r.request().method() === 'POST',
        );
        await page.getByRole('button', { name: 'Создать аккаунт', exact: true }).click();
        assert.equal((await registered).status(), 201);
        await settleAuthNavigation(page, active);
        const me = await readBrowserJson(page, '/api/v1/auth/me', ids);
        assert.equal(me.status, 200);
        assertAuthUser(me.value, owner.email);
        await expect(page.getByLabel('Краткая ИИ-сводка', { exact: true })).toHaveCount(0);
        await expect(page.getByLabel('Язык исходных описаний уязвимостей', { exact: true })).toHaveValue(
          'original',
        ); // Never save/enable automation.
        pass(phase);
        phase = 'launch';
        gate.targetEnabled = true;
        const after = (launchAfter = gate.fence.sequence);
        diagnoseLaunch('navigate');
        await page.goto(`${ORIGIN}/scans/new`);
        diagnoseLaunch('form-visible');
        const form = page.getByRole('form', { name: 'Параметры скана', exact: true });
        await expect(form).toBeVisible();
        diagnoseLaunch('reference-fill');
        await page
          .getByRole('textbox', { name: 'Canonical reference Docker Hub', exact: true })
          .fill(TARGETS[0].reference);
        for (const [checkIndex, check] of CHECKS.entries()) {
          diagnoseLaunch('checks-select', { checkIndex });
          await page.locator(`input[name="checks"][value="${check}"]`).check();
        }
        const read = () => readLaunchForm(form, TARGETS[0]);
        const authority = () => active() && page.url() === `${ORIGIN}/scans/new`;
        diagnoseLaunch('eligibility-wait');
        const stable = await awaitLaunchEligibility(gate, after, read, authority, (observations) =>
          diagnoseLaunch('eligibility-wait', {
            ...state.launchDiagnostic,
            ...observations,
            routeMatches: page.url() === `${ORIGIN}/scans/new`,
            authorityActive: active(),
          }),
        );
        diagnoseLaunch('eligibility-recheck');
        const eligible = await read();
        diagnoseLaunch('eligibility-recheck', {
          ...eligible,
          routeMatches: page.url() === `${ORIGIN}/scans/new`,
          authorityActive: active(),
          sequenceStable: gate.fence.sequence === stable.sequence,
        });
        assert.ok(
          uiLaunchReady(eligible) && gate.fence.sequence === stable.sequence && gate.fence.fresh(after),
        );
        diagnoseLaunch('consent-check');
        await page.getByRole('checkbox', { name: /Подтверждаю выбранную цель и область/ }).check();
        diagnoseLaunch('consent-recheck');
        const confirmed = await read();
        diagnoseLaunch('consent-recheck', {
          ...confirmed,
          routeMatches: page.url() === `${ORIGIN}/scans/new`,
          authorityActive: active(),
          sequenceStable: gate.fence.sequence === stable.sequence,
        });
        assert.ok(uiLaunchReady(confirmed, true) && authority() && gate.fence.sequence === stable.sequence);
        diagnoseLaunch('arm');
        gate.arm();
        const receipt = page.waitForResponse(
          (r) => r.url() === `${ORIGIN}${SCANS}` && r.request().method() === 'POST',
        );
        diagnoseLaunch('submit-click');
        await page.getByRole('button', { name: 'Запустить скан', exact: true }).click();
        diagnoseLaunch('receipt');
        assert.equal((await receipt).status(), 202);
        await pendingCreation;
        assert.ok(state.scanId);
        diagnoseLaunch('report-navigation');
        await settleReportNavigation(page, state.scanId, active);
        diagnoseLaunch('launched');
        pass(phase);
        const validateSnapshot = (value, statusSource) => {
          const nativePercentUnknown = value?.percent === undefined || value?.percent === null;
          diagnose('status-decode', { statusSource, nativePercentUnknown });
          assert.ok(nativePercentUnknown);
          const snapshot = decoder.parseCurrentStatus(value);
          const checks = {
            decoded: true,
            nativePercentUnknown: snapshot.percent === null,
            scanMatches: snapshot.scanId === state.scanId,
            checksMatch: isDeepStrictEqual(snapshot.checks, CHECKS),
            profileMatches: snapshot.profile === 'public-hub-amd64-v1',
            platformMatches: snapshot.platform === 'linux/amd64',
            digestValid: /^sha256:[a-f0-9]{64}$/.test(snapshot.digest ?? ''),
            referenceMatches:
              snapshot.imageReference === `${TARGETS[0].reference.split(':')[0]}@${snapshot.digest}`,
            digestStable: !state.digest || snapshot.digest === state.digest,
          };
          diagnose('status-validate', { statusSource, snapshotState: snapshot.state, ...checks });
          assert.ok(Object.values(checks).every((value) => value === true));
          state.digest = snapshot.digest;

          if (TERMINAL.includes(snapshot.state)) {
            state.terminalConfirmed = true;
          }

          return snapshot;
        };
        const status = async () => {
          diagnose('status-read', { statusSource: 'runner-get' });
          const response = await readBrowserJson(page, `${SCANS}/${state.scanId}`, ids);
          diagnose('status-http', { statusSource: 'runner-get', statusOk: response.status === 200 });
          assert.equal(response.status, 200);

          return validateSnapshot(response.value, 'runner-get');
        };
        const progress = async (context) => {
          progressContext = context;
          const group = page.getByRole('group', { name: `Ход сканирования ${state.scanId}`, exact: true });
          for (sample = 1; sample <= 8 && active(); sample++) {
            const before = await status();
            diagnose('progress-dom', { beforeState: before.state });
            const dom = await group.evaluate(progressDomSample, {
              expected: progressExpectation(before),
              state: before.state,
            });
            const after = await status();
            const snapshotsStable =
              before.state === after.state &&
              isDeepStrictEqual(before.progress, after.progress) &&
              isDeepStrictEqual(before.perCheck, after.perCheck);
            const routeMatches = new URL(page.url()).pathname === `/scans/${state.scanId}`;
            diagnose('progress-compare', {
              ...dom,
              beforeState: before.state,
              afterState: after.state,
              snapshotsStable,
              routeMatches,
              hasProgress: !!before.progress,
              hasPerCheck: before.perCheck !== undefined,
            });

            if (snapshotsStable && progressSampleMatches(dom)) {
              assert.ok(routeMatches);

              return after;
            }

            await pause(300);
          }
          throw new Error('ASSERTION_FAILED');
        };
        const wire = async (after, first = false) => {
          assert.ok(active() && ++state.wireConnections <= 8);

          return page.evaluate(readSseInPage, {
            path: `${SCANS}/${state.scanId}/events`,
            scanId: state.scanId,
            after,
            first,
            timeoutMs: Math.min(125_000, Math.floor(deadline - performance.now())),
          });
        };
        phase = 'first_stream';
        const first = await wire('0', true);
        assert.equal(first.events.length, 1);
        assert.equal(first.ended, false);
        ledger.accept(first.events);
        state.firstEventId = ledger.last;
        pass(phase);
        phase = 'ui_recovery';
        progressContext = 'before-offline';
        diagnose('progress-before');
        let snapshot = await progress('before-offline');

        if (['queued', 'running'].includes(snapshot.state)) {
          const realtime = page.getByRole('status', { name: 'Состояние realtime', exact: true });
          const beforeMode = await realtime.evaluate(realtimeDomSample),
            connectionsBefore = state.uiStreamConnections;
          diagnose('realtime-before', { realtimeMode: beforeMode, connectionsBefore });
          assert.ok(['connecting', 'connected', 'reconnecting', 'polling'].includes(beforeMode));
          diagnose('offline-enter');
          offline = true;
          await context.setOffline(true);
          diagnose('offline-hold');
          await pause(1200);
          epoch++;
          // Observe actual UI GETs only: no runner status()/progress() probes until this fence completes.
          const replies = [],
            recoveryEpoch = epoch;
          const capture = (response) => {
            if (
              active() &&
              replies.length < 2 &&
              response.url() === `${ORIGIN}${SCANS}/${state.scanId}` &&
              response.status() === 200 &&
              response.request().method() === 'GET' &&
              requestEpochs.get(response.request()) === recoveryEpoch
            ) {
              replies.push(response);
            }
          };
          const nextReply = async (count) => {
            const until = performance.now() + 15_000;
            while (active() && replies.length < count && performance.now() < until) {
              await pause(50);
            }
            assert.ok(active() && replies.length >= count);

            return replies[count - 1];
          };
          page.on('response', capture);
          let uiGets = 0;
          try {
            diagnose('online-enter');
            await context.setOffline(false);
            offline = false;
            progressContext = 'after-online';
            diagnose('recovery-get-first', { uiGets });
            snapshot = validateSnapshot(
              await responseJson(await nextReply(1), 4 * 1024 * 1024),
              'ui-get-first',
            );
            uiGets = 1;

            if (!TERMINAL.includes(snapshot.state)) {
              diagnose('recovery-get-second', { uiGets });
              snapshot = validateSnapshot(
                await responseJson(await nextReply(2), 4 * 1024 * 1024),
                'ui-get-second',
              );
              uiGets = 2;
            }
          } finally {
            page.off('response', capture);
          }
          diagnose('progress-after', { uiGets });
          snapshot = await progress('after-online');
          diagnose('realtime-after', { uiGets });
          const realtimeMode = await realtime.evaluate(realtimeDomSample);
          const observation = {
            snapshotState: snapshot.state,
            realtimeMode,
            uiGets,
            connectionsBefore,
            connectionsAfter: state.uiStreamConnections,
            routeMatches: new URL(page.url()).pathname === `/scans/${state.scanId}`,
            domMatches: true,
          };
          diagnose('recovery-state', observation);
          const method = recoveryMethod(observation); // Native replay is still separately mandatory below.
          diagnose('recovered', { ...observation, method });
          state.uiRecoveryDiagnostic = state.recoveryDiagnostic;
          pass(phase);
        } else {
          state.uiRecoveryDiagnostic = state.recoveryDiagnostic;
          state.cases[phase] = { status: 'BLOCKED', code: 'UI_RECOVERY_UNOBSERVED' }; // Fast terminal is not UI recovery proof.
        }

        phase = 'wire_replay';
        while (!ledger.terminal) {
          const reply = await wire(ledger.last);
          ledger.accept(reply.events);
          assert.ok(reply.ended);
        }
        assert.ok(['completed', 'cancelled'].includes(ledger.terminal.state));
        pass(phase);
        phase = 'snapshot';
        progressContext = 'terminal-snapshot';
        snapshot = await status();
        assertReplaySnapshot(ledger, snapshot);
        assert.equal((await progress('terminal-snapshot')).state, snapshot.state);
        state.terminalState = snapshot.state;
        pass(phase);
        phase = 'exhausted_replay';
        const exhausted = await wire(ledger.last);
        assert.equal(exhausted.ended, true);
        assert.deepEqual(exhausted.events, []);
        assert.equal((await status()).state, snapshot.state);
        state.observedEvents = ledger.count;
        state.lastEventId = ledger.last;
        pass(phase);
      })(),
    ]);
  } catch (error) {
    state.cases[phase] = {
      status: fatal ? 'BLOCKED' : 'FAIL',
      code: fatal ?? (CODES.includes(error?.message) ? error.message : 'ASSERTION_FAILED'),
    };
  } finally {
    stopped = true;
    clearTimeout(timer);

    if (state.launchDiagnostic && phase === 'launch') {
      state.launchDiagnostic = launchDiagnostic({
        ...state.launchDiagnostic,
        ...launchGateDiagnostic(gate, launchAfter),
      });
    }

    try {
      if (server) {
        await bounded(server.close(), 7000);
      }

      state.browserClosed = !browser || !browser.isConnected();
    } catch {
      server?.process()?.kill('SIGKILL');
      state.browserClosed = false;
    }
    state.launches = gate.launches;
    state.accounts = gate.accounts;
    state.ignoredEligibility = gate.ignoredEligibility;
    state.finishedAt = new Date().toISOString();
    state.observedEvents = ledger.count;
    state.lastEventId = ledger.last;
    state.cases.safety = {
      status: !fatal && state.browserClosed && !state.blockedRequests && !state.pageErrors ? 'PASS' : 'FAIL',
      code: !state.browserClosed
        ? 'CLEANUP_FAILED'
        : (fatal ?? (state.blockedRequests || state.pageErrors ? 'REQUEST_GUARD' : 'VERIFIED')),
    };
    try {
      await publishEvidence(file, stagePath, finalPath, state);
    } catch {
      state.cases.safety = { status: 'FAIL', code: 'EVIDENCE_WRITE_FAILED' };
    } finally {
      for (const name of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
        process.removeListener(name, signal);
      }
    }
    console.log(JSON.stringify(evidencePacket(state), null, 2)); // No raw exceptions, DOM, responses or account data.
  }

  return CASES.every((name) => state.cases[name]?.status === 'PASS') ? 0 : 2;
}

async function main() {
  try {
    const id = parseArgs(process.argv.slice(2));

    if (id === 'offline') {
      assert.equal(GLOBAL_MS, 600_000);
      assert.equal(parseArgs([]), null);
      console.log('{"status":"PASS","scope":"OFFLINE_PREFLIGHT_ONLY","nativeExecuted":false}');

      return 0;
    }

    if (!id) {
      console.log(
        '{"status":"PREPARED_NOT_RUN","requiresMainReviewAndNewDeploymentGo":true,"nativeExecuted":false}',
      );

      return 2;
    }

    return await runNative(id);
  } catch {
    console.log('{"status":"BLOCKED","code":"PREFLIGHT_OR_ARGUMENTS","rawDiagnosticsSuppressed":true}');

    return 2;
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  process.exitCode = await main();
}
