// Additional, explicitly authorized post-fix attempt. Never edits the old 1/1 ledger.
import { chromium } from '@playwright/test';
import { randomUUID, createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { access, mkdir, open, readFile, writeFile, appendFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BROWSER_ARGS } from './public-product-live.mjs';
import {
  diagnosticContracts,
  captureResponseDiagnostics,
  safeRunnerFailure,
} from './native-h7v3-finite-diagnostics.mjs';
import {
  ORIGIN,
  BASE,
  SCAN,
  MODEL,
  QUESTION,
  allowedRead,
  policyMatches,
  readinessMatches,
  fingerprint,
  contracts,
  collectVulnCorpus,
  safeDeniedRoute,
} from './native-h7v3-paid-sol.mjs';
export const WORK = 'c1b2445f-a66d-4ef4-8ff1-61abc86e6bb1';
const ROOT = fileURLToPath(new URL('../', import.meta.url)),
  DIR = join(ROOT, 'test-results/native-h7v3-recovery-7f');
const OLD = join(ROOT, 'test-results/native-h7v3-paid-sol/state.json');
const PROFILE = join(ROOT, 'test-results/native-h7v3-sol/browser');
const HASH = /^[a-f0-9]{64}$/,
  UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const need = (v, code) => {
  if (!v) {
    throw Error(code);
  }
};
const exact = (v, keys) =>
  !!v &&
  typeof v === 'object' &&
  !Array.isArray(v) &&
  Object.keys(v).sort().join(',') === [...keys].sort().join(',');
const same = (a, b) => ['scanId', 'digest', 'platform', 'reportVersion'].every((k) => a?.[k] === b?.[k]);
export const ACKS = Object.freeze([
  '--recovery-chat-once',
  '--ack-e412-deployed',
  '--ack-additional-one-chat-go',
  '--ack-paid-uncapped',
  '--ack-prior-ledger-preserved',
]);
export const DIAGNOSTIC_SLOT = 'after-589-593-diagnostic-chat-once-v1';
export const DIAGNOSTIC_ACKS = Object.freeze([
  '--diagnostic-chat-once',
  '--ack-new-diagnostic-paid-go',
  '--ack-history-one-failed-rev2',
  '--ack-paid-uncapped',
  '--ack-preserve-failed-turn-and-ledgers',
]);
export const recoveryMode = (args) => {
  if (!args.length) {
    return 'inert';
  }

  if (JSON.stringify(args) === JSON.stringify(DIAGNOSTIC_ACKS)) {
    return 'diagnostic';
  }

  need(JSON.stringify(args) === JSON.stringify(ACKS), 'EXACT_RECOVERY_ACKS_REQUIRED');

  return 'recovery';
};
export const diagnosticHistoryEligible = (h, c) =>
  !!h &&
  !h.pending &&
  h.revision === 2 &&
  Array.isArray(h.turns) &&
  h.turns.length === 1 &&
  h.turns[0].state === 'failed' &&
  Array.isArray(h.decisions) &&
  h.decisions.length === 0 &&
  (!c || (h.epoch === c.epoch && h.revision === c.revision));
export function historyAdmission(mode, h, c) {
  return mode === 'diagnostic'
    ? diagnosticHistoryEligible(h, c)
    : !!h && !h.pending && h.turns.length === 0 && h.revision === c.revision && h.epoch === c.epoch;
}
export function diagnosticCompletionPreserved(before, after) {
  return (
    diagnosticHistoryEligible(before) &&
    !after?.pending &&
    after?.revision === 4 &&
    after.epoch === before.epoch &&
    Array.isArray(after.turns) &&
    after.turns.length === 2 &&
    after.turns[1].state === 'completed' &&
    fingerprint(after.turns[0]) === fingerprint(before.turns[0]) &&
    fingerprint(after.decisions) === fingerprint(before.decisions)
  );
}
export async function captureVisualIfAllowed(mode, capture) {
  if (mode !== 'recovery') {
    return false;
  }

  await capture();

  return true;
}
export const priorIntact = (s) =>
  s?.summary === 1 && s.chat === 1 && s.summarySucceeded === true && HASH.test(s.summaryHash ?? '');
export function matchingChatBody(v, c) {
  return (
    exact(v, ['epoch', 'revision', 'mutationId', 'reportVersion', 'question', 'consent']) &&
    v.epoch === c.epoch &&
    v.revision === c.revision &&
    UUID.test(v.mutationId ?? '') &&
    v.reportVersion === c.reportVersion &&
    v.question === QUESTION &&
    exact(v.consent, ['accepted', 'policyVersion']) &&
    v.consent.accepted === true &&
    v.consent.policyVersion === c.policyVersion
  );
}
export class RecoveryChatGate {
  constructor(prior, reserve, { diagnostic = false } = {}) {
    need(priorIntact(prior), 'PRIOR_LEDGER_MISMATCH');
    this.reserve = reserve;
    this.context = null;
    this.spent = false;
    this.readOnly = true;
    this.halted = false;
    this.diagnostic = diagnostic;
    this.previousMutation = null;
  }
  arm(c, head) {
    need(!this.halted && !this.spent && policyMatches(c), 'RECOVERY_ARM_REFUSED');

    if (this.diagnostic) {
      need(diagnosticHistoryEligible(head, c), 'HISTORY_NOT_ONE_FAILED_REV2');
      this.previousMutation = head.turns[0].mutationId;
    }

    this.context = c;
    this.readOnly = false;
  }
  async consume(path, body) {
    if (
      this.halted ||
      this.readOnly ||
      this.spent ||
      path !== BASE + '/llm/chat' ||
      !this.context ||
      !matchingChatBody(body, this.context) ||
      (this.diagnostic && body.mutationId === this.previousMutation)
    ) {
      return false;
    }

    this.spent = true;
    this.readOnly = true;
    try {
      await this.reserve(this.context);
    } catch {
      this.halted = true;
      throw Error('APPEND_ONLY_INTENT_FAILED_NO_RETRY');
    }

    return true;
  }
  stop() {
    this.readOnly = true;
    this.halted = true;
  }
}
export function usageProjection(u) {
  return {
    available: u.available,
    status: u.reason,
    monetaryLimit: u.monetaryLimit ?? null,
    windowStart: u.window?.start ?? null,
    ...(u.available
      ? {
          user: { used: u.user.used, held: u.user.held, carried: u.user.carried },
          scan: { used: u.scan.used, held: u.scan.held, carried: u.scan.carried },
        }
      : {}),
  };
}
export function costDelta(before, after, receipt) {
  if (
    !before?.available ||
    !after?.available ||
    !same(before, after) ||
    before.window.start !== after.window.start
  ) {
    return { valid: false, reason: 'unavailable_binding_or_window_changed' };
  }

  const delta = {};
  for (const scope of ['user', 'scan']) {
    delta[scope] = {};
    for (const key of ['input', 'output', 'costMicros']) {
      const n = after[scope].used[key] - before[scope].used[key];

      if (!Number.isSafeInteger(n) || n < 0) {
        return { valid: false, reason: 'nonmonotonic_usage' };
      }

      delta[scope][key] = n;
    }

    if (
      ['input', 'output', 'costMicros'].some(
        (k) =>
          before[scope].held[k] !== after[scope].held[k] ||
          before[scope].carried[k] !== after[scope].carried[k],
      )
    ) {
      return { valid: false, reason: 'liabilities_changed', delta };
    }
  }
  const matches = Object.values(delta).every((v) =>
    ['input', 'output', 'costMicros'].every((k) => v[k] === receipt[k]),
  );

  return {
    valid: matches,
    reason: matches ? 'same_window_receipt_matched_server_accounting_not_invoice' : 'receipt_delta_mismatch',
    delta,
  };
}
async function usageContract() {
  process.env.TSX_DISABLE_CACHE = '1';
  const require = createRequire(join(ROOT, 'server/api/package.json')),
    m = require('tsx/package.json');
  const { tsImport } = await import(
    pathToFileURL(join(dirname(require.resolve('tsx/package.json')), m.exports['./esm/api'].import.default))
      .href
  );

  return (
    await tsImport(join(ROOT, 'src/shared/api/scans/llmUsageClient.ts'), {
      parentURL: import.meta.url,
      tsconfig: join(ROOT, 'tsconfig.json'),
    })
  ).usageSchema;
}

async function run(mode) {
  const slot = mode === 'diagnostic' ? DIAGNOSTIC_SLOT : WORK;
  process.umask(0o077);
  await mkdir(DIR, { recursive: true, mode: 0o700 });
  const lock = await open(join(DIR, slot + '.runner.lock'), 'wx', 0o600);
  const runId = randomUUID(),
    record = join(DIR, runId + '-evidence.json'),
    events = join(DIR, runId + '-events.ndjson'),
    intent = join(DIR, slot + '-dispatch-intent.json');
  const log = {
    runId,
    work: mode === 'diagnostic' ? null : WORK,
    authorizationSlot: slot,
    mode: mode === 'diagnostic' ? 'diagnostic-chat-once' : 'additional-recovery-chat-once',
    requests: 0,
    maxRequests: 400,
    manualGets: 0,
    maxManualGets: 40,
    postAttempts: 0,
    dispatched: 0,
    denied: 0,
    deniedRoutes: [],
    pageErrors: 0,
    phase: 'prepare',
    status: 'NOT_RUN',
  };
  const save = () => writeFile(record, JSON.stringify(log, null, 2), { mode: 0o600 });
  const event = (type, metadata = {}) =>
    appendFile(events, JSON.stringify({ type, at: Date.now(), ...metadata }) + '\n', { mode: 0o600 });
  let context, timer, gate, oldBytes, apiUsage, tools, diagnostics;
  let afterUsage, acceptedHistoryHash;
  try {
    await writeFile(record, JSON.stringify(log), { mode: 0o600, flag: 'wx' });
    await writeFile(
      events,
      JSON.stringify({ type: 'opened', runId, authorizationSlot: slot, at: Date.now() }) + '\n',
      { mode: 0o600, flag: 'wx' },
    );
    try {
      await access(intent);
      throw Error(
        mode === 'diagnostic' ? 'DIAGNOSTIC_ALREADY_SPENT_NO_RETRY' : 'RECOVERY_ALREADY_SPENT_NO_RETRY',
      );
    } catch (e) {
      if (e.code !== 'ENOENT') {
        throw e;
      }
    }
    oldBytes = await readFile(OLD);
    const prior = JSON.parse(oldBytes);
    need(priorIntact(prior), 'PRIOR_LEDGER_MISMATCH');
    log.prior = { summary: prior.summary, chat: prior.chat, summaryHash: prior.summaryHash };
    tools = await contracts();
    apiUsage = await usageContract();
    diagnostics = await diagnosticContracts();
    gate = new RecoveryChatGate(
      prior,
      async (c) => {
        const f = await open(intent, 'wx', 0o600);
        try {
          await f.writeFile(
            JSON.stringify({
              authorizationSlot: slot,
              runId,
              kind: 'chat',
              at: Date.now(),
              policyVersion: c.policyVersion,
              reportVersion: c.reportVersion,
            }),
          );
          await f.sync();
        } finally {
          await f.close();
        }
        await event('dispatch-reserved', { kind: 'chat' });
      },
      { diagnostic: mode === 'diagnostic' },
    );
    async function launch() {
      context = await chromium.launchPersistentContext(PROFILE, {
        headless: true,
        args: [...BROWSER_ARGS],
        serviceWorkers: 'block',
        acceptDownloads: false,
        viewport: { width: 1280, height: 960 },
        reducedMotion: 'reduce',
      });
      await context.route('**/*', async (route) => {
        const r = route.request(),
          u = new URL(r.url());
        const deny = async () => {
          log.denied++;

          if (log.deniedRoutes.length < 8) {
            log.deniedRoutes.push(safeDeniedRoute(r.url(), r.method()));
          }

          gate.stop();
          await route.abort();
        };

        if (
          ++log.requests > 400 ||
          r.redirectedFrom() ||
          u.origin !== ORIGIN ||
          u.username ||
          u.password ||
          u.hash
        ) {
          return deny();
        }

        if (r.method() === 'GET') {
          return allowedRead(r.url()) ? route.continue() : deny();
        }

        log.postAttempts++;

        if (r.method() !== 'POST' || u.search || u.pathname !== BASE + '/llm/chat') {
          return deny();
        }

        let body;
        try {
          body = r.postDataJSON();
        } catch {
          return deny();
        }
        try {
          if (!(await gate.consume(u.pathname, body))) {
            return deny();
          }
        } catch {
          await deny();

          return;
        }
        log.dispatched++;
        log.chatConsentAccepted = true;
        await save();

        return route.continue();
      });
      await context.routeWebSocket('**/*', (socket) => {
        log.denied++;
        gate.stop();
        socket.close();
      });
      for (const p of context.pages()) {
        await p.close();
      }
      const page = await context.newPage();
      page.setDefaultTimeout(20000);
      page.on('pageerror', () => log.pageErrors++);

      return page;
    }

    timer = setTimeout(() => {
      gate.stop();
      void context?.close();
    }, 420000);
    timer.unref();
    let page = await launch();
    const get = async (suffix) => {
      need(++log.manualGets <= 40, 'MANUAL_GET_BOUND');
      const r = await page.evaluate(async (path) => {
        const r = await fetch(path, { signal: AbortSignal.timeout(15000) });
        let value;
        try {
          value = await r.json();
        } catch {
          value = null;
        }

        return { status: r.status, value };
      }, BASE + suffix);
      need(r.status === 200, `GET_${r.status}`);

      return r.value;
    };
    async function current() {
      const c = tools.summary.summaryContextSchema.parse(await get('/llm/context')),
        h = tools.chat.chatContextSchema.parse(await get('/llm/chat/context')),
        r = tools.chat.chatReadinessSchema.parse(await get('/llm/readiness'));
      need(
        policyMatches(c) &&
          policyMatches(h) &&
          readinessMatches(r, c) &&
          same(c, h) &&
          c.scanId === SCAN &&
          !h.pending,
        'CURRENT_POLICY_OR_READINESS',
      );

      return { c, h, r };
    }

    const report = async () => {
      await page.goto(`${ORIGIN}/scans/${SCAN}`);
      await page.locator('.scan-report-overview').waitFor();
    };
    const savedSummary = async () => {
      const s = tools.summary.summaryReplySchema.parse(await get('/llm/summary'));
      need(fingerprint(s) === prior.summaryHash, 'EXISTING_SUMMARY_HASH_CHANGED');

      return s;
    };
    const history = async () => tools.chat.chatHistorySchema.parse(await get('/llm/history'));
    const usage = async () => apiUsage.parse(await get('/llm/usage'));
    log.phase = 'verify-preferences';
    await page.goto(ORIGIN + '/account');
    const d = page.locator('details.demo-auth__preferences');
    await d.waitFor({ state: 'visible' });

    if ((await d.getAttribute('open')) === null) {
      await d.locator(':scope > summary').click();
    }

    const prefs = d.getByRole('region', { name: 'Настройки отчётов', exact: true });
    need(
      (await prefs.getByLabel('ИИ-разбор', { exact: true }).inputValue()) === 'off' &&
        (await prefs.getByLabel('Язык исходных описаний уязвимостей', { exact: true }).inputValue()) ===
          'original',
      'AUTOMATION_NOT_OFF',
    );
    log.autoSummaryOff = true;
    log.phase = 'preflight';
    await report();
    const summary = await savedSummary(),
      initial = await current(),
      empty = await history();
    need(
      same(summary, initial.c) && historyAdmission(mode, empty, initial.h),
      mode === 'diagnostic' ? 'HISTORY_NOT_ONE_FAILED_REV2' : 'HISTORY_NOT_EMPTY_OR_BINDING_CHANGED',
    );
    const priorFailedHash = mode === 'diagnostic' ? fingerprint(empty.turns[0]) : null;

    if (priorFailedHash) {
      log.priorFailedTurnHash = priorFailedHash;
    }

    const snapshot = await get('');
    need(
      snapshot.state === 'completed' && snapshot.perCheck?.secret?.findingCount === 0,
      'UNEXPECTED_REPORT_OR_SECRET_DATA',
    );
    const corpus = new Map((snapshot.config?.findings ?? []).map((f) => [f.findingId, f]));
    const native = await collectVulnCorpus(get, snapshot.perCheck?.vuln?.findingCount);
    for (const [id, f] of native.findings) {
      corpus.set(id, f);
    }
    log.corpus = { pages: native.pages, findings: native.findings.size, complete: true };
    log.phase = 'fresh-consent';
    const fresh = await current(),
      head = await history();
    need(
      same(summary, fresh.c) &&
        fresh.h.policyVersion === initial.h.policyVersion &&
        fingerprint(fresh.h.disclosure) === fingerprint(initial.h.disclosure) &&
        historyAdmission(mode, head, fresh.h) &&
        (!priorFailedHash || fingerprint(head.turns[0]) === priorFailedHash),
      'PRE_DISPATCH_BINDING_OR_HISTORY_CHANGED',
    );
    const chat = () => page.getByRole('region', { name: 'Чат по отчёту', exact: true });
    const disclosure = chat().getByLabel('Условия OpenAI', { exact: true });
    await disclosure.waitFor({ state: 'visible' });
    const text = await disclosure.innerText();
    need(
      text.includes(MODEL) &&
        text.includes('без локального денежного лимита') &&
        text.includes('не бесплатный режим') &&
        text.includes('ZDR'),
      'CURRENT_PAID_DISCLOSURE_UI_MISMATCH',
    );
    need(
      (await chat().locator('#scan-chat-send-help').innerText()).includes('платный запрос OpenAI'),
      'CURRENT_CHAT_CONSENT_UI_MISMATCH',
    );
    const beforeUsage = await usage();
    need(beforeUsage.available && same(beforeUsage, fresh.h), 'USAGE_BASELINE_UNAVAILABLE_OR_STALE');
    log.usageBefore = usageProjection(beforeUsage);
    log.currentPolicy = {
      provider: 'OpenAI',
      model: MODEL,
      monetaryLimit: 'uncapped',
      paidDisclosureUi: true,
    };
    await event('preflight-complete', {
      summaryHashUnchanged: true,
      historyGate: mode === 'diagnostic' ? 'one-failed-rev2' : 'empty',
    });
    log.phase = 'one-additional-chat';
    await chat().getByRole('textbox', { name: 'Вопрос чату', exact: true }).fill(QUESTION);
    need(log.denied === 0 && log.postAttempts === 0, 'PRE_DISPATCH_GUARD');
    gate.arm(fresh.h, head);
    const pending = page
      .waitForResponse(
        (r) => r.request().method() === 'POST' && new URL(r.url()).pathname === BASE + '/llm/chat',
        { timeout: 150000 },
      )
      .catch(() => null);
    await chat().getByRole('button', { name: 'Отправить вопрос', exact: true }).click();
    const response = await pending;
    gate.stop();
    need(response, 'DISPATCH_UNKNOWN_NO_RETRY');
    log.chatHttpStatus = response.status();
    const observed = await captureResponseDiagnostics(response, diagnostics, async (finite) => {
      log.responseDiagnostics = finite;
      await save();
    });
    const raw = observed.raw;

    if (response.status() !== 200) {
      log.applicationError = observed.diagnostics.applicationFailure?.errorCode ?? null;
      throw Error('CHAT_HTTP_FAILED_NO_RETRY');
    }

    const parser = tools.chat.createChatFrameParser(fresh.h, response.request().postDataJSON().mutationId);
    need(raw.endsWith('\n') && !raw.endsWith('\n\n'), 'CHAT_EOF');
    const lines = raw.slice(0, -1).split('\n');
    need(lines.length <= 52, 'CHAT_FRAME_BOUND');
    for (const line of lines) {
      need(Buffer.byteLength(line) < 8192, 'CHAT_FRAME_BOUND');
      parser.accept(JSON.parse(line));
    }
    const answer = parser.finish();

    if (answer.errorCode) {
      log.applicationError = answer.errorCode;
      throw Error('CHAT_APPLICATION_FAILED_NO_RETRY');
    }

    need(answer.reply && !answer.duplicate, 'CHAT_NOT_COMPLETED_NO_RETRY');
    const facts = answer.reply.sources.map((s) => s.finding);
    need(facts.length > 0, 'EMPTY_CITATIONS');
    for (const f of facts) {
      const native = corpus.get(f.findingId);
      need(native, 'NON_NATIVE_CITATION');
      for (const k of [
        'cveId',
        'ecosystem',
        'severity',
        'packageName',
        'installedVersion',
        'fixedVersion',
        'provenanceRef',
        'ruleId',
        'classification',
        'location',
      ]) {
        if (k in f) {
          need(f[k] === native[k], 'CITED_FACT_MISMATCH');
        }
      }
    }
    need(!tools.language.publicReportLanguageFailure(answer.reply.text, facts), 'RUSSIAN_LANGUAGE_GUARD');
    log.chat = {
      wireValidated: true,
      languageGuardPassed: true,
      nativeCitationCount: facts.length,
      answerHash: fingerprint(answer.reply),
      receipt: answer.usage,
    };
    log.phase = 'durable-read';
    const complete = await history();
    const completedIndex = mode === 'diagnostic' ? 1 : 0;
    need(
      !complete.pending &&
        complete.turns.length === completedIndex + 1 &&
        complete.turns[completedIndex].state === 'completed' &&
        complete.turns[completedIndex].id === answer.turnId &&
        fingerprint(complete.turns[completedIndex].reply) === fingerprint(answer.reply),
      'CHAT_NOT_DURABLE',
    );

    if (priorFailedHash) {
      need(diagnosticCompletionPreserved(empty, complete), 'FAILED_TURN_CHANGED');
      log.priorFailedTurnPreserved = true;
    }

    acceptedHistoryHash = fingerprint(complete);
    log.historyHash = acceptedHistoryHash;
    afterUsage = await usage();
    log.usageAfter = usageProjection(afterUsage);
    log.costDelta = costDelta(beforeUsage, afterUsage, answer.usage);
    await chat()
      .getByRole('heading', { name: 'Ответ · проверьте по источникам', exact: true })
      .waitFor({ state: 'visible' });
    need((await chat().innerText()).includes(answer.reply.text), 'CHAT_REPLY_NOT_VISIBLE');
    log.chat.uiVisible = true;
    await event('completed', { historyHash: acceptedHistoryHash, summaryHashUnchanged: true });
    log.phase = 'reload';
    await page.reload();
    await savedSummary();
    need(
      fingerprint(await history()) === acceptedHistoryHash && log.postAttempts === 1 && log.denied === 0,
      'RELOAD_CHANGED_OR_POST',
    );
    log.reloadZeroPost = true;
    log.phase = 'browser-reopen';
    await context.close();
    context = null;
    page = await launch();
    await report();
    await savedSummary();
    const reopened = await history();
    need(
      fingerprint(reopened) === acceptedHistoryHash && log.postAttempts === 1 && log.denied === 0,
      'REOPEN_CHANGED_OR_POST',
    );
    log.browserReopenVerified = true;
    log.reopenZeroPost = true;
    log.summaryHashUnchanged = true;
    log.finalHistory = {
      turnCount: reopened.turns.length,
      pending: !!reopened.pending,
      revision: reopened.revision,
    };
    log.phase = mode === 'diagnostic' ? 'finite-json-only' : 'private-visual-capture';
    log.screenshots = [];
    log.layout = {};
    const captured = await captureVisualIfAllowed(mode, async () => {
      for (const width of [375, 1280]) {
        await page.setViewportSize({ width, height: 960 });
        await chat()
          .getByRole('heading', { name: 'Ответ · проверьте по источникам', exact: true })
          .waitFor({ state: 'visible' });
        const article = chat()
          .locator('article')
          .filter({
            has: page.getByRole('heading', { name: 'Ответ · проверьте по источникам', exact: true }),
          });
        const sources = article.getByText(`Источники (${facts.length})`, { exact: true }).locator('..');

        if ((await sources.getAttribute('open')) !== null) {
          await sources.locator(':scope > summary').click();
        }

        const replyFile = `${runId}-reply-${width}.png`;
        await article.screenshot({ path: join(DIR, replyFile), mask: [article.locator(':scope > p')] });
        log.screenshots.push(replyFile);
        await sources.locator(':scope > summary').click();
        const codes = await sources.locator('code').allTextContents();
        for (const f of facts) {
          for (const k of [
            'packageName',
            'installedVersion',
            'ecosystem',
            'fixedVersion',
            'ruleId',
            'location',
            'classification',
          ]) {
            if (typeof f[k] === 'string') {
              need(codes.includes(f[k]), 'SOURCE_FACT_NOT_VISIBLE');
            }
          }
        }
        const sourceFile = `${runId}-sources-${width}.png`;
        await sources.screenshot({ path: join(DIR, sourceFile) });
        log.screenshots.push(sourceFile);
        log.layout[width] = {
          documentOverflow: await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
          articleOverflow: await article.evaluate((el) => el.scrollWidth - el.clientWidth),
        };
      }
    });
    need(log.pageErrors === 0 && log.denied === 0 && log.dispatched === 1, 'PAGE_OR_REQUEST_GUARD');
    log.visualReview = captured ? 'CAPTURED_AWAITING_EYES' : 'DISABLED_DIAGNOSTIC_JSON_ONLY';
    log.status = 'SCOPED_RECOVERY_CHAT_VERIFIED';
  } catch (e) {
    gate?.stop();
    log.status = 'BLOCKED_OR_PARTIAL';
    log.failure = { phase: log.phase, ...safeRunnerFailure(e) };
    await event('stopped', { phase: log.phase, code: log.failure.code });
  } finally {
    clearTimeout(timer);
    await context?.close();
    log.browserClosed = true;

    if (oldBytes) {
      log.priorLedgerBytesUnchanged =
        createHash('sha256')
          .update(await readFile(OLD))
          .digest('hex') === createHash('sha256').update(oldBytes).digest('hex');
    }

    await save();
    await lock.close();
    await import('node:fs/promises').then((fs) => fs.unlink(join(DIR, slot + '.runner.lock')));
    console.log(JSON.stringify(log));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const mode = recoveryMode(process.argv.slice(2));

  if (mode === 'inert') {
    console.log(
      'INERT: recovery or DISTINCT diagnostic-chat-once requires new explicit paid GO; no browser/HTTP.',
    );
  } else {
    await run(mode);
  }
}
