// Offline preparation core: no browser, credentials, fetch, or live CLI entry point.
import { createHash } from 'node:crypto';
import { open } from 'node:fs/promises';
import { constants } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SCAN,
  MODEL,
  ORIGIN,
  BASE,
  QUESTION,
  policyMatches,
  readinessMatches,
  fingerprint,
} from './native-h7v3-paid-sol.mjs';
import {
  REVIEW_FILES,
  initialHistory,
  completionPreserved,
  captureChatResponse,
  parseAnswer,
} from './batch26-native-chat.mjs';
export { SCAN, MODEL, ORIGIN, BASE };
const need = (ok, code) => {
  if (!ok) {
    throw Error(code);
  }
};
const same = (a, b) => ['scanId', 'digest', 'platform', 'reportVersion'].every((k) => a?.[k] === b?.[k]);
const hash = /^[a-f0-9]{64}$/;
export const SOURCE_FILES = [
  ...new Set([
    ...REVIEW_FILES,
    'tests-e2e/batch27-native-acceptance.mjs',
    'tests-e2e/batch27-native-acceptance.test.mjs',
    'server/api/src/llm/llm.controller.ts',
    'server/api/src/llm/llm.service.ts',
  ]),
].sort();
export async function sourceFingerprint() {
  const root = new URL('../', import.meta.url),
    rows = [];
  for (const path of SOURCE_FILES) {
    const f = await open(fileURLToPath(new URL(path, root)), constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      need((await f.stat()).isFile(), 'SOURCE_NOT_REGULAR');
      rows.push([
        path,
        createHash('sha256')
          .update(await f.readFile())
          .digest('hex'),
      ]);
    } finally {
      await f.close();
    }
  }

  return fingerprint(rows);
}
// The coordinator supplies one fixed attempt path. Never remove/reset it after any failure.
export async function exclusiveSpend(path, metadata) {
  const f = await open(path, 'wx', 0o600);
  try {
    await f.writeFile(JSON.stringify({ spent: true, ...metadata }));
    await f.sync();
  } finally {
    await f.close();
  }
  const directory = await open(dirname(path), constants.O_RDONLY);
  try {
    await directory.sync();
  } finally {
    await directory.close();
  }
}
export function authorize(go, observedFingerprint) {
  need(
    go?.coordinatorGO === true &&
      go.origin === ORIGIN &&
      go.scanId === SCAN &&
      /^[a-f0-9]{32}$/.test(go.deploymentId ?? '') &&
      hash.test(observedFingerprint) &&
      go.sourceFingerprint === observedFingerprint &&
      go.provider === 'OpenAI' &&
      go.model === MODEL &&
      go.monetaryLimit === 'uncapped' &&
      go.maxSummary === 1 &&
      go.maxChat === 1 &&
      ['fresh-summary', 'existing-current-summary'].includes(go.path) &&
      go.preserveHistoricalRows === true,
    'SCOPED_GO_REQUIRED',
  );
}
export class Attempt {
  constructor(spend) {
    this.spend = spend;
    this.started = false;
    this.stopped = false;
    this.summary = false;
    this.chat = false;
  }
  async start(go, source) {
    authorize(go, source);
    need(!this.started && !this.stopped, 'ATTEMPT_SPENT');
    this.started = true;
    try {
      await this.spend('attempt');
    } catch {
      this.stopped = true;
      throw Error('ATTEMPT_SPENT');
    }
  }
  async dispatch(kind, operation) {
    need(
      this.started &&
        !this.stopped &&
        ['summary', 'chat'].includes(kind) &&
        !this[kind] &&
        (kind !== 'chat' || this.summaryValidated === true),
      'DISPATCH_REFUSED',
    );
    this[kind] = true;
    try {
      await this.spend(kind);
      need(!this.stopped, 'STOPPED');

      return await operation();
    } catch {
      this.stopped = true;
      throw Error('DISPATCH_FAILED_NO_RETRY');
    }
  }
}
// Adapter must be independently qualified: public UI clicks only; install deny-by-default
// route guard BEFORE navigation, block every mutation except the armed exact request;
// no serviceWorkers, redirects, sockets, automatic generation, debug/capture or retries.
// This core is NOT a browser adapter and cannot establish native UI acceptance alone.
export async function prepareAcceptance({ go, source, attempt, io, contracts }) {
  await attempt.start(go, source); // persistent exclusive spend BEFORE any adapter access
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => {
      attempt.stopped = true;
      reject(Error('DEADLINE_NO_RETRY'));
    }, 330000);
  });
  const run = async () => {
    const first = await io.preflight();
    need(
      first.scan?.id === SCAN &&
        first.scan.state === 'completed' &&
        first.scan.vulnerabilityCount === 440 &&
        first.automationOff === true &&
        first.currentConsentVisible === true &&
        policyMatches(first.summaryContext) &&
        policyMatches(first.chatContext) &&
        same(first.summaryContext, first.chatContext) &&
        readinessMatches(first.readiness, first.chatContext) &&
        initialHistory(first.history, first.chatContext),
      'PREFLIGHT_REFUSED',
    );
    let summary;

    if (go.path === 'fresh-summary') {
      // A 404 does NOT choose this branch. Only an explicit new-path GO does.
      summary = await attempt.dispatch('summary', () =>
        io.summary({
          reportVersion: first.summaryContext.reportVersion,
          consent: { accepted: true, policyVersion: first.summaryContext.policyVersion },
        }),
      );
    } else {
      const result = await io.existingSummary();
      need(result.status === 200, 'CURRENT_SUMMARY_UNAVAILABLE_NO_REGENERATION');
      summary = result.value;
    }

    summary = contracts.summary.summaryReplySchema.parse(summary);
    need(!attempt.stopped && same(summary, first.summaryContext), 'SUMMARY_BINDING_CHANGED');
    attempt.summaryValidated = true;
    const fresh = await io.beforeChat();
    need(
      !attempt.stopped &&
        fingerprint(fresh.history) === fingerprint(first.history) &&
        fingerprint(fresh.context) === fingerprint(first.chatContext) &&
        fresh.currentConsentVisible === true &&
        fresh.mutationIsNew === true &&
        /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
          fresh.mutationId ?? '',
        ) &&
        !first.history.turns.some((turn) => turn.mutationId === fresh.mutationId),
      'BEFORE_CHAT_CHANGED',
    );
    const response = await attempt.dispatch('chat', () =>
      io.chat({
        epoch: fresh.context.epoch,
        revision: fresh.context.revision,
        mutationId: fresh.mutationId,
        reportVersion: fresh.context.reportVersion,
        question: QUESTION,
        consent: { accepted: true, policyVersion: fresh.context.policyVersion },
      }),
    );
    // Finite producer predicates and receipts durable BEFORE authoritative wire parser.
    const observed = await captureChatResponse(
      response,
      contracts,
      fresh.context,
      fresh.mutationId,
      io.publish,
    );
    need(
      !attempt.stopped && response.status() === 200 && !observed.diagnostics.currentTerminal,
      'CHAT_FAILED_NO_RETRY',
    );
    const answer = parseAnswer(observed.raw, contracts, fresh.context, fresh.mutationId);
    const after = await io.reloadReadOnly();
    need(
      !attempt.stopped &&
        completionPreserved(first.history, after.history, answer) &&
        fingerprint(after.summary) === fingerprint(summary) &&
        after.additionalPosts === 0 &&
        after.replyVisible === true,
      'RELOAD_CHANGED',
    );

    return {
      status: 'WIRE_AND_RELOAD_CHECKED_SEMANTICS_PENDING',
      summaryPosts: attempt.summary ? 1 : 0,
      chatPosts: 1,
      historicalRowPreservation: 'NOT_INDEPENDENTLY_MEASURED',
      accounting: 'REQUIRES_ADAPTER_RECEIPT_RECONCILIATION',
    };
  };
  try {
    return await Promise.race([run(), deadline]);
  } finally {
    clearTimeout(timer);
    attempt.stopped = true;
    await io.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.length === 3 && process.argv[2] === '--fingerprint') {
    console.log(
      JSON.stringify({
        sourceFingerprint: await sourceFingerprint(),
        liveExecuted: false,
        adapterQualified: false,
      }),
    );
  } else if (process.argv.length === 2) {
    console.log('PREPARED_ONLY_NO_LIVE_ADAPTER');
  } else {
    throw Error('LIVE_EXECUTION_NOT_IMPLEMENTED');
  }
}
