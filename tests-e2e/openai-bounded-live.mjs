// Explicit V6 READYGO only. No lifecycle commands, artifacts, credential reads or retries.
// Inert: node tests-e2e/openai-bounded-live.mjs --selfcheck
// Live: --run --ack-a7-v6-readygo --ack-served-ui --ack-paid-uncapped --ack-one-summary-then-one-chat
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import {
  ORIGIN,
  SCANS,
  CHECKS,
  TARGETS,
  BROWSER_ARGS,
  WORKER_MS,
  EligibilityFence,
  allowedApiGet,
  safeReadRequest,
  safeMutationRequest,
  validIntent,
  eligibilityReady,
  awaitEligibility,
  readLaunchForm,
  uiLaunchReady,
  awaitStableUiEligibility,
} from './public-product-live.mjs';
import { DIAGNOSTIC_PHASES, DIAGNOSTIC_REASONS } from './public-ai-translation-live.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ACKS = [
  '--run',
  '--ack-a7-v6-readygo',
  '--ack-served-ui',
  '--ack-paid-uncapped',
  '--ack-one-summary-then-one-chat',
];
const CHAT_ACKS = [
  '--run-chat-only',
  '--ack-a7-v6-readygo',
  '--ack-served-ui',
  '--ack-paid-uncapped',
  '--ack-one-chat-only',
];
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const HASH = /^[a-f0-9]{64}$/;
const ESTIMATE = 'server-estimated-configured-rates-not-invoice';
const MODEL = 'gpt-5.4-mini-2026-03-17';
const QUESTION = 'Кратко назови одно ограничение покрытия этого отчёта.';
const TOTAL_MS = 20 * 60_000,
  GENERATION_MS = 135_000,
  READ_MS = 45_000;
const CODES = new Set([
  'NOT_RUN',
  'INVALID_ARGUMENTS',
  'SELF_CHECK_FAILED',
  'UNSAFE_ENVIRONMENT',
  'BROWSER_UNAVAILABLE',
  'REQUEST_GUARD',
  'GLOBAL_DEADLINE',
  'INTERRUPTED',
  'READ_FAILED',
  'AUTH_FAILED',
  'PREFERENCES_FAILED',
  'ELIGIBILITY_NOT_READY',
  'LAUNCH_UNCONFIRMED_NO_RETRY',
  'WORKER_DEADLINE_NO_RELAUNCH',
  'REQUIRED_CHECK_NOT_CHECKED',
  'REPORT_INVALID',
  'CONTEXT_INVALID',
  'POLICY_MISMATCH',
  'READINESS_BLOCKED',
  'USAGE_INVALID',
  'UI_NOT_READY',
  'SUMMARY_NOT_MISSING',
  'GENERATION_UNKNOWN_NO_RETRY',
  'GENERATION_HTTP_ERROR',
  'GENERATION_INVALID',
  'SUMMARY_NOT_DURABLE',
  'CHAT_NOT_DURABLE',
  'RELOAD_EXTRA_POST',
  'COST_ESTIMATE_MISMATCH',
  'PAGE_ERROR',
  'CLEANUP_FAILED',
]);
const GROUNDING_PREDICATES = [
  'cvss_version',
  'package_label',
  'version_label',
  'update_target',
  'score_parentheses',
  'score_value',
  'score_boundary',
  'unmasked_tilde',
  'unmasked_dotted_number',
  'advisory_identifier',
];
const SOURCE_RELATIONS = ['cited_value_match', 'no_cited_value_match', 'indeterminate'];
const LEXICAL_CLASSES = [
  'unsigned_decimal',
  'signed_decimal',
  'dotted_numeric',
  'ascii_identity',
  'tilde',
  'indeterminate',
];
const BOUNDARY_CLASSES = [
  'end',
  'whitespace',
  'sentence_punctuation',
  'typography',
  'identity_continuation',
  'other',
  'indeterminate',
];
const LANGUAGE_REASONS = ['insufficient_russian', 'residual_latin', 'residual_other_script', 'mixed'];
const LANGUAGE_TOKEN_CLASSES = [
  'cited_identity',
  'cited_ecosystem',
  'conventional_report_term',
  'unknown',
  'indeterminate',
];
const PROVIDER_ERROR_CODES = [
  'invalid_json_schema',
  'invalid_request_error',
  'unsupported_parameter',
  'unsupported_value',
  'invalid_value',
  'context_length_exceeded',
  'model_not_found',
  'rate_limit_exceeded',
  'insufficient_quota',
  'invalid_api_key',
  'server_error',
];
const PROVIDER_ERROR_PARAMS = [
  'response_format',
  'response_format.type',
  'response_format.json_schema',
  'response_format.json_schema.schema',
  'response_format.json_schema.strict',
  'model',
  'messages',
  'max_completion_tokens',
  'reasoning_effort',
  'service_tier',
  'store',
  'stream',
  'n',
];
const UI_PREDICATES = new Set([
  'paid-widget-mounted-visible-settled',
  'paid-summary-copy',
  'paid-expanded-details',
]);
const UI_FLAGS = [
  'uiPanelPresent',
  'uiPanelUnique',
  'uiPanelVisible',
  'uiPanelSettled',
  'uiDisclosurePresent',
  'uiDisclosureUnique',
  'uiDisclosureVisible',
  'uiModelMatches',
  'uiUncappedVisible',
  'uiNotFreeVisible',
  'uiInputRateMatches',
  'uiOutputRateMatches',
  'uiEstimateVisible',
  'uiZdrVisible',
];
const exact = (value, keys) =>
  value !== null &&
  typeof value === 'object' &&
  !Array.isArray(value) &&
  isDeepStrictEqual(Object.keys(value).sort(), [...keys].sort());
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const fingerprint = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
class Stop extends Error {
  constructor(code, meta = {}) {
    super(CODES.has(code) ? code : 'GENERATION_INVALID');
    this.meta = meta;
  }
}
function need(condition, code) {
  if (!condition) {
    throw new Stop(code);
  }
}

async function bounded(promise, ms, code) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Stop(code)), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function parseMode(args) {
  if (isDeepStrictEqual(args, ['--selfcheck'])) {
    return 'selfcheck';
  }

  if (isDeepStrictEqual(args, ACKS)) {
    return 'live';
  }

  if (isDeepStrictEqual(args, CHAT_ACKS)) {
    return 'chat-only';
  }

  if (!args.length) {
    return 'inert';
  }

  throw new Stop('INVALID_ARGUMENTS');
}

function policyMatches(context) {
  const d = context?.disclosure;

  return (
    context?.enabled === true &&
    HASH.test(context.policyVersion ?? '') &&
    d?.provider === 'OpenAI' &&
    d.model === MODEL &&
    d.monetaryLimit === 'uncapped' &&
    d.requestBudgetMicros === null &&
    d.userBudgetMicros === null &&
    d.scanBudgetMicros === null &&
    d.estimatedPrice?.unit === 'microUSD-per-million-tokens' &&
    d.estimatedPrice.input === 750000 &&
    d.estimatedPrice.output === 4500000 &&
    d.costBasis === ESTIMATE &&
    d.retention === 'no-training' &&
    d.zeroDataRetentionVerified === false
  );
}

class Gate {
  constructor(chatOnly = false) {
    this.chatOnly = chatOnly;
  }
  summary = 0;
  chat = 0;
  summarySucceeded = false;
  halted = false;
  permit = null;
  arm(kind, path, matches) {
    need(
      !this.halted &&
        !this.permit &&
        (kind === 'summary'
          ? !this.chatOnly && this.summary === 0
          : (this.chatOnly || (this.summary === 1 && this.summarySucceeded)) && this.chat === 0),
      'REQUEST_GUARD',
    );
    this.permit = { kind, path, matches, used: false };
  }
  consume(path, body) {
    const p = this.permit;

    if (
      this.halted ||
      !p ||
      p.used ||
      p.path !== path ||
      !p.matches(body) ||
      (p.kind === 'summary'
        ? this.chatOnly || this.summary !== 0
        : (!this.chatOnly && !this.summarySucceeded) || this.chat !== 0)
    ) {
      return false;
    }

    p.used = true;
    this.permit = null;
    this[p.kind]++;

    return p.kind;
  }
}
async function schemas() {
  process.env.TSX_DISABLE_CACHE = '1';
  const require = createRequire(join(ROOT, 'server/api/package.json'));
  const manifest = require('tsx/package.json');
  const { tsImport } = await import(
    pathToFileURL(
      join(dirname(require.resolve('tsx/package.json')), manifest.exports['./esm/api'].import.default),
    ).href
  );
  const source = (path) =>
    tsImport(join(ROOT, path), { parentURL: import.meta.url, tsconfig: join(ROOT, 'tsconfig.json') });

  return {
    summary: await source('src/shared/api/scans/llmSummaryClient.ts'),
    chat: await source('src/shared/api/scans/llmChatContract.ts'),
    usage: await source('src/shared/api/scans/llmUsageClient.ts'),
    scan: await source('src/shared/api/scans/scanTransport.ts'),
    public: await source('src/shared/api/scans/llmPublicContract.ts'),
    diagnostics: await source('server/api/src/llm/provider-diagnostic.ts'),
    grounding: await source('server/api/src/llm/grounding-witness.ts'),
    language: await source('server/api/src/llm/language-rejection.ts'),
  };
}

function parsed(schema, value, code) {
  const result = schema.safeParse(value);
  need(result.success, code);

  return result.data;
}

function sameBinding(a, b) {
  return ['scanId', 'digest', 'platform', 'reportVersion'].every((key) => a?.[key] === b?.[key]);
}

function cost(input, output) {
  return Number((BigInt(input) * 750000n + BigInt(output) * 4500000n + 999999n) / 1000000n);
}

function diagnosticFromHeaders(h) {
  const phase = h['x-llm-failure-phase'],
    reason = h['x-llm-failure-reason'];
  const result = {
    ...(DIAGNOSTIC_PHASES.includes(phase) ? { failurePhase: phase } : {}),
    ...(DIAGNOSTIC_REASONS.includes(reason) ? { failureReason: reason } : {}),
  };
  const providerStatus = h['x-llm-provider-status'];

  if (
    phase === 'headers' &&
    reason === 'http_error' &&
    typeof providerStatus === 'string' &&
    /^(?:20[1-9]|2[1-9][0-9]|[3-5][0-9]{2})$/.test(providerStatus)
  ) {
    result.providerStatus = Number(providerStatus);

    if (PROVIDER_ERROR_CODES.includes(h['x-llm-provider-error-code'])) {
      result.providerErrorCode = h['x-llm-provider-error-code'];
    }

    if (PROVIDER_ERROR_PARAMS.includes(h['x-llm-provider-error-param'])) {
      result.providerErrorParam = h['x-llm-provider-error-param'];
    }
  }

  const index = (value) =>
    typeof value === 'string' && /^(?:[0-9]|1[01])$/.test(value) ? Number(value) : undefined;
  const predicate = h['x-llm-grounding-predicate'],
    groundingIndex = index(h['x-llm-grounding-index']);

  if (
    phase === 'grounding' &&
    reason === 'unknown_identifier' &&
    GROUNDING_PREDICATES.includes(predicate) &&
    groundingIndex !== undefined
  ) {
    result.groundingPredicate = predicate;
    result.groundingIndex = groundingIndex;
    const source = h['x-llm-grounding-source-relation'],
      lexical = h['x-llm-grounding-lexical-class'],
      boundary = h['x-llm-grounding-boundary-class'];

    if (
      SOURCE_RELATIONS.includes(source) &&
      LEXICAL_CLASSES.includes(lexical) &&
      BOUNDARY_CLASSES.includes(boundary)
    ) {
      result.groundingSourceRelation = source;
      result.groundingLexicalClass = lexical;
      result.groundingBoundaryClass = boundary;
    }
  }

  const languageIndex = index(h['x-llm-language-index']);
  const languageReason = h['x-llm-language-reason'],
    tokenClass = h['x-llm-language-token-class'];

  if (
    phase === 'language' &&
    reason === 'not_russian' &&
    languageIndex !== undefined &&
    LANGUAGE_REASONS.includes(languageReason) &&
    LANGUAGE_TOKEN_CLASSES.includes(tokenClass)
  ) {
    result.languageIndex = languageIndex;
    result.languageReason = languageReason;
    result.languageTokenClass = tokenClass;
  }

  return result;
}

function diagnostic(response) {
  return diagnosticFromHeaders(response.headers());
}

function accountingProjection(value, baseline) {
  const scope = value.scan;
  const projection = {
    accountingReadStatus: 'snapshot-only',
    accountingUsedInputTokens: scope.used.input,
    accountingUsedOutputTokens: scope.used.output,
    accountingUsedCostMicros: scope.used.costMicros,
    accountingHeldCostMicros: scope.held.costMicros,
    accountingCarriedCostMicros: scope.carried.costMicros,
    accountingCostBasis: ESTIMATE,
  };

  if (!baseline) {
    return projection;
  }

  if (!sameBinding(value, baseline)) {
    return { accountingReadStatus: 'binding-changed' };
  }

  if (value.window.start !== baseline.window.start) {
    return { accountingReadStatus: 'window-changed' };
  }

  const input = scope.used.input - baseline.scan.used.input,
    output = scope.used.output - baseline.scan.used.output;
  const used = scope.used.costMicros - baseline.scan.used.costMicros;
  const held =
    scope.held.costMicros +
    scope.carried.costMicros -
    baseline.scan.held.costMicros -
    baseline.scan.carried.costMicros;

  if (![input, output, used, held].every((number) => Number.isSafeInteger(number) && number >= 0)) {
    return { accountingReadStatus: 'delta-unconfirmed' };
  }

  return {
    ...projection,
    accountingReadStatus:
      used > 0 && input > 0 && held === 0
        ? 'settled-usage-delta-observed'
        : held > 0 && used === 0
          ? 'held-liability-delta-observed'
          : held > 0 && used > 0
            ? 'mixed-delta-observed'
            : 'no-positive-delta-observed',
    accountingAttemptUsedCostMicros: used,
    accountingAttemptHeldCostMicros: held,
  };
}

function uiNeed(flags, predicate, scope) {
  if (!Object.values(flags).every((value) => value === true)) {
    throw new Stop('UI_NOT_READY', { uiPredicate: predicate, uiScope: scope, ...flags });
  }
}

async function waitPaidWidget(panel, wait, scope) {
  const disclosure = panel.locator('[aria-label="Условия OpenAI"]');
  let flags = {};
  try {
    // Native status GET can finish before ScanDetailPage mounts the panel, and
    // the paid disclosure itself waits for SummaryScope's asynchronous context GET.
    await wait(
      async () => {
        const panels = await panel.count(),
          disclosures = await disclosure.count();
        flags = {
          uiPanelPresent: panels === 1,
          uiPanelUnique: panels <= 1,
          uiPanelVisible: panels === 1 && (await panel.isVisible()),
          uiPanelSettled: panels === 1 && (await panel.getAttribute('aria-busy')) !== 'true',
          uiDisclosurePresent: disclosures === 1,
          uiDisclosureUnique: disclosures <= 1,
          uiDisclosureVisible: disclosures === 1 && (await disclosure.isVisible()),
        };

        if (!flags.uiPanelUnique || !flags.uiDisclosureUnique) {
          throw new Stop('UI_NOT_READY', {
            uiPredicate: 'paid-widget-mounted-visible-settled',
            uiScope: scope,
            ...flags,
          });
        }

        return Object.values(flags).every((value) => value === true);
      },
      READ_MS,
      'UI_NOT_READY',
    );
  } catch (error) {
    if (error instanceof Stop && error.message === 'UI_NOT_READY') {
      throw new Stop('UI_NOT_READY', {
        uiPredicate: 'paid-widget-mounted-visible-settled',
        uiScope: scope,
        ...flags,
      });
    }

    throw error;
  }

  return disclosure;
}

async function selfcheck() {
  need(
    parseMode([]) === 'inert' && parseMode(ACKS) === 'live' && parseMode(CHAT_ACKS) === 'chat-only',
    'SELF_CHECK_FAILED',
  );
  const chatGate = new Gate(true);
  let summaryDenied = false;
  try {
    chatGate.arm('summary', '/summary', () => true);
  } catch {
    summaryDenied = true;
  }
  need(summaryDenied, 'SELF_CHECK_FAILED');
  chatGate.arm('chat', '/chat', () => true);
  need(chatGate.consume('/chat', {}) === 'chat' && !chatGate.consume('/chat', {}), 'SELF_CHECK_FAILED');
  const g = new Gate();
  let refused = false;
  try {
    g.arm('chat', '/chat', () => true);
  } catch {
    refused = true;
  }
  need(refused, 'SELF_CHECK_FAILED');
  g.arm('summary', '/summary', (body) => exact(body, ['allowed']) && body.allowed === true);
  need(!g.consume('/translation', {}) && !g.consume('/summary', { allowed: false }), 'SELF_CHECK_FAILED');
  need(
    g.consume('/summary', { allowed: true }) === 'summary' && !g.consume('/summary', { allowed: true }),
    'SELF_CHECK_FAILED',
  );
  g.summarySucceeded = true;
  g.arm('chat', '/chat', () => true);
  need(g.consume('/chat', {}) === 'chat' && !g.consume('/chat', {}), 'SELF_CHECK_FAILED');
  need(cost(1, 1) === 6 && cost(100, 100) === 525, 'SELF_CHECK_FAILED');
  const mountStates = [
    { panel: false, disclosure: false, busy: true },
    { panel: true, disclosure: false, busy: true },
    { panel: true, disclosure: true, busy: false },
  ];
  let polls = 0,
    mountState = mountStates[0];
  const fakeDisclosure = {
    count: async () => (mountState.disclosure ? 1 : 0),
    isVisible: async () => mountState.disclosure,
  };
  const fakePanel = {
    count: async () => {
      mountState = mountStates[Math.min(polls++, mountStates.length - 1)];

      return mountState.panel ? 1 : 0;
    },
    isVisible: async () => mountState.panel,
    getAttribute: async () => String(mountState.busy),
    locator: () => fakeDisclosure,
  };
  const observed = await waitPaidWidget(
    fakePanel,
    async (check) => {
      for (let i = 0; i < mountStates.length; i++) {
        if (await check()) {
          return;
        }
      }
      throw new Stop('SELF_CHECK_FAILED');
    },
    'summary',
  );
  need(observed === fakeDisclosure && polls === 3, 'SELF_CHECK_FAILED');
  let safeDiagnostic = false;
  try {
    uiNeed({ uiModelMatches: false, uiUncappedVisible: true }, 'paid-summary-copy', 'summary');
  } catch (error) {
    safeDiagnostic =
      error.meta?.uiPredicate === 'paid-summary-copy' &&
      error.meta?.uiModelMatches === false &&
      Object.values(error.meta).every(
        (value) => typeof value === 'boolean' || ['summary', 'paid-summary-copy'].includes(value),
      );
  }
  need(safeDiagnostic, 'SELF_CHECK_FAILED');
  const contracts = await schemas();
  need(
    typeof contracts.chat.createChatFrameParser === 'function' && !!contracts.summary.summaryReplySchema,
    'SELF_CHECK_FAILED',
  );
  for (const [local, authoritative] of [
    [GROUNDING_PREDICATES, contracts.diagnostics.GROUNDING_PREDICATES],
    [SOURCE_RELATIONS, contracts.grounding.GROUNDING_SOURCE_RELATIONS],
    [LEXICAL_CLASSES, contracts.grounding.GROUNDING_LEXICAL_CLASSES],
    [BOUNDARY_CLASSES, contracts.grounding.GROUNDING_BOUNDARY_CLASSES],
    [LANGUAGE_REASONS, contracts.language.LANGUAGE_REASONS],
    [LANGUAGE_TOKEN_CLASSES, contracts.language.LANGUAGE_TOKEN_CLASSES],
  ]) {
    need(isDeepStrictEqual(local, authoritative), 'SELF_CHECK_FAILED');
  }
  const binding = {
    scanId: '00000000-0000-4000-8000-000000000001',
    digest: `sha256:${'a'.repeat(64)}`,
    platform: 'linux/amd64',
    reportVersion: 'b'.repeat(64),
  };
  const finding = {
    check: 'secret',
    findingId: 'secret-0-1',
    severity: 'UNKNOWN',
    ruleId: 'rule-0123456789abcdef',
    line: 1,
    evidenceRef: 'result-0-secret-1',
  };
  const narrative = 'Требуется проверка находки.';
  const summaryShape = contracts.summary.summaryReplySchema.parse({
    ...binding,
    hypotheses: [{ kind: 'hypothesis', text: narrative, citations: [finding.findingId] }],
    scannerFacts: [finding],
  });
  need(
    summaryShape.scannerFacts.filter((f) => summaryShape.hypotheses[0].citations.includes(f.findingId))
      .length === 1,
    'SELF_CHECK_FAILED',
  );
  const epoch = '00000000-0000-4000-8000-000000000002',
    mutationId = '00000000-0000-4000-8000-000000000003',
    turnId = '00000000-0000-4000-8000-000000000004';
  const syntheticContext = { ...binding, epoch, revision: 0, disclosure: { provider: 'OpenAI' } };
  const parser = contracts.chat.createChatFrameParser(syntheticContext, mutationId);
  const frame = {
    ...binding,
    v: 1,
    deliveryMode: 'validated-completed-reply',
    nativeProviderStream: false,
    epoch,
    revision: 2,
    mutationId,
    turnId,
  };
  const receipt = { input: 100, output: 100, costMicros: 525, source: ESTIMATE };
  for (const item of [
    { type: 'usage', usage: receipt },
    { type: 'citation', index: 0, source: { ...binding, finding } },
    { type: 'delta', index: 0, text: narrative },
    {
      type: 'done',
      outcome: 'completed',
      kind: 'hypothesis',
      textBytes: Buffer.byteLength(narrative),
      citationCount: 1,
      deltaCount: 1,
    },
  ].entries()) {
    parser.accept({ ...frame, seq: item[0], ...item[1] });
  }
  const completed = parser.finish();
  need(
    completed.turnId === turnId &&
      completed.reply.sources[0].finding.findingId === finding.findingId &&
      completed.usage.costMicros === 525,
    'SELF_CHECK_FAILED',
  );
  const historyShape = contracts.chat.chatHistorySchema.parse({
    ...binding,
    epoch,
    revision: 2,
    turns: [
      {
        id: turnId,
        mutationId,
        question: QUESTION,
        report: binding,
        createdAt: 1,
        state: 'completed',
        reply: completed.reply,
      },
    ],
    decisions: [],
    pending: null,
    retention:
      'Confirmed history persists until separately authorized operator lifecycle; no automatic expiry or reset.',
  });
  need(isDeepStrictEqual(historyShape.turns[0].reply, completed.reply), 'SELF_CHECK_FAILED');
  const headers = {
    'x-llm-failure-phase': 'grounding',
    'x-llm-failure-reason': 'unknown_identifier',
    'x-llm-grounding-predicate': 'score_boundary',
    'x-llm-grounding-index': '11',
    'x-llm-grounding-source-relation': 'cited_value_match',
    'x-llm-grounding-lexical-class': 'unsigned_decimal',
    'x-llm-grounding-boundary-class': 'typography',
    'x-private': 'DO_NOT_EMIT',
  };
  need(
    isDeepStrictEqual(diagnosticFromHeaders(headers), {
      failurePhase: 'grounding',
      failureReason: 'unknown_identifier',
      groundingPredicate: 'score_boundary',
      groundingIndex: 11,
      groundingSourceRelation: 'cited_value_match',
      groundingLexicalClass: 'unsigned_decimal',
      groundingBoundaryClass: 'typography',
    }),
    'SELF_CHECK_FAILED',
  );
  for (const invalid of ['12', '-1', '01', '0.5', 'DO_NOT_EMIT']) {
    const projected = diagnosticFromHeaders({ ...headers, 'x-llm-grounding-index': invalid });
    need(
      projected.groundingPredicate === undefined && !JSON.stringify(projected).includes('DO_NOT_EMIT'),
      'SELF_CHECK_FAILED',
    );
  }
  need(
    diagnosticFromHeaders({ ...headers, 'x-llm-grounding-boundary-class': 'DO_NOT_EMIT' })
      .groundingSourceRelation === undefined,
    'SELF_CHECK_FAILED',
  );
  need(
    isDeepStrictEqual(
      diagnosticFromHeaders({
        'x-llm-failure-phase': 'language',
        'x-llm-failure-reason': 'not_russian',
        'x-llm-language-index': '0',
        'x-llm-language-reason': 'residual_latin',
        'x-llm-language-token-class': 'unknown',
      }),
      {
        failurePhase: 'language',
        failureReason: 'not_russian',
        languageIndex: 0,
        languageReason: 'residual_latin',
        languageTokenClass: 'unknown',
      },
    ),
    'SELF_CHECK_FAILED',
  );
  const httpHeaders = {
    'x-llm-failure-phase': 'headers',
    'x-llm-failure-reason': 'http_error',
    'x-llm-provider-status': '400',
    'x-llm-provider-error-code': 'invalid_json_schema',
    'x-llm-provider-error-param': 'response_format',
  };
  need(
    isDeepStrictEqual(diagnosticFromHeaders(httpHeaders), {
      failurePhase: 'headers',
      failureReason: 'http_error',
      providerStatus: 400,
      providerErrorCode: 'invalid_json_schema',
      providerErrorParam: 'response_format',
    }),
    'SELF_CHECK_FAILED',
  );
  const unknownHttp = diagnosticFromHeaders({
    ...httpHeaders,
    'x-llm-provider-error-code': 'DO_NOT_EMIT',
    'x-llm-provider-error-param': 'messages[0].content',
  });
  need(
    unknownHttp.providerStatus === 400 &&
      unknownHttp.providerErrorCode === undefined &&
      unknownHttp.providerErrorParam === undefined,
    'SELF_CHECK_FAILED',
  );
  need(
    diagnosticFromHeaders({ ...httpHeaders, 'x-llm-provider-status': '400 private' }).providerStatus ===
      undefined,
    'SELF_CHECK_FAILED',
  );
  const zero = { input: 0, output: 0, costMicros: 0 };
  const baseUsage = {
    scanId: 'synthetic',
    digest: 'synthetic',
    platform: 'synthetic',
    reportVersion: 'synthetic',
    window: { start: 0 },
    scan: { used: zero, held: zero, carried: zero },
  };
  const known = accountingProjection(
    { ...baseUsage, scan: { used: { input: 2, output: 1, costMicros: 6 }, held: zero, carried: zero } },
    baseUsage,
  );
  const unknown = accountingProjection(
    { ...baseUsage, scan: { used: zero, held: { input: 100, output: 20, costMicros: 165 }, carried: zero } },
    baseUsage,
  );
  need(
    known.accountingReadStatus === 'settled-usage-delta-observed' &&
      known.accountingAttemptUsedCostMicros === 6 &&
      unknown.accountingReadStatus === 'held-liability-delta-observed' &&
      unknown.accountingAttemptHeldCostMicros === 165,
    'SELF_CHECK_FAILED',
  );
  need(
    accountingProjection({ ...baseUsage, window: { start: 86400000 } }, baseUsage).accountingReadStatus ===
      'window-changed',
    'SELF_CHECK_FAILED',
  );
  console.log(
    JSON.stringify({
      status: 'PASS',
      scope: 'INERT_SELFCHECK',
      browserLaunched: false,
      networkRequests: 0,
      sourceWrites: false,
    }),
  );
}

async function live(chatOnly = false) {
  const evidence = {
    status: 'BLOCKED',
    phase: 'tooling',
    code: 'NOT_RUN',
    accountsCreated: 0,
    scanLaunches: 0,
    summaryPosts: 0,
    chatPosts: 0,
    translationPosts: 0,
    blockedRequests: 0,
    ignoredEligibility: 0,
    pageErrors: 0,
    nativeCompleted: false,
    servedUiVerified: false,
    paidConsentVerified: false,
    uncappedVerified: false,
    summaryAccepted: false,
    summaryGetRestored: false,
    summaryReloadNoPost: false,
    chatAccepted: false,
    historyReloadNoPost: false,
    completedTurns: 0,
    costBasis: ESTIMATE,
    browserClosed: false,
  };
  let browser,
    context,
    page,
    closing = false,
    stopped = false,
    fatal = null,
    scanId = '',
    ownerId = '',
    snapshot;
  const gate = new Gate(chatOnly),
    target = TARGETS[0],
    ids = new Set(),
    state = { fence: new EligibilityFence(), eligibilityPending: Promise.resolve(), target };
  const generation = new Map(),
    observations = new Map();
  let creation = Promise.resolve(),
    launch = null,
    authPermit = false;
  let acceptedSummary, acceptedChat;
  let lastAccountingBaseline, lastAttemptKind, lastResponseDiagnostic;
  const account = {
    email: `bounded-openai-${randomUUID()}@example.invalid`,
    password: randomBytes(32).toString('base64url'),
  };
  const started = Date.now();
  function active() {
    if (fatal) {
      throw fatal;
    }

    if (stopped || Date.now() - started > TOTAL_MS) {
      throw new Stop('GLOBAL_DEADLINE');
    }

    return true;
  }

  function phase(value) {
    active();
    evidence.phase = value;
    console.log(JSON.stringify({ status: 'RUNNING', phase: value }));
  }

  function halt(error) {
    gate.halted = true;
    fatal ??= error instanceof Stop ? error : new Stop('REQUEST_GUARD');
  }

  async function until(check, ms, code) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      active();

      if (await check()) {
        return;
      }

      await pause(100);
    }
    throw new Stop(code);
  }

  async function read(path, diagnosticRead = false) {
    if (diagnosticRead) {
      need(
        !closing && !stopped && page && !page.isClosed() && Date.now() - started < TOTAL_MS,
        'READ_FAILED',
      );
    } else {
      active();
    }

    need(
      allowedApiGet(`${ORIGIN}${path}`, ids) || path === `${SCANS}/${scanId}/llm/translation/readiness`,
      'REQUEST_GUARD',
    );
    const result = await bounded(
      page.evaluate(
        async ({ path, timeoutMs }) => {
          try {
            const response = await fetch(path, {
              credentials: 'same-origin',
              cache: 'no-store',
              redirect: 'error',
              signal: AbortSignal.timeout(timeoutMs),
            });

            if (!/^application\/json(?:;|$)/i.test(response.headers.get('content-type') ?? '')) {
              return { failed: true };
            }

            const reader = response.body?.getReader();

            if (!reader) {
              return { failed: true };
            }

            const chunks = [];
            let size = 0;
            try {
              for (;;) {
                const part = await reader.read();

                if (part.done) {
                  break;
                }

                size += part.value.byteLength;

                if (size > 4 * 1024 * 1024) {
                  return { failed: true };
                }

                chunks.push(part.value);
              }
            } finally {
              await reader.cancel().catch(() => {});
            }
            const bytes = new Uint8Array(size);
            let offset = 0;
            for (const part of chunks) {
              bytes.set(part, offset);
              offset += part.byteLength;
            }

            return {
              status: response.status,
              value: JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)),
            };
          } catch {
            return { failed: true };
          }
        },
        { path, timeoutMs: diagnosticRead ? 6000 : 40000 },
      ),
      diagnosticRead ? 7000 : READ_MS,
      'READ_FAILED',
    );
    need(!result.failed, 'READ_FAILED');

    return result;
  }

  async function ok(path) {
    const r = await read(path);
    need(r.status === 200, 'READ_FAILED');

    return r.value;
  }

  let tools;
  function usage(value) {
    const u = parsed(tools.usage.usageSchema, value, 'USAGE_INVALID');
    need(
      u.available && u.integrationEnabled && u.quotaEnabled && u.monetaryLimit === 'uncapped',
      'USAGE_INVALID',
    );
    for (const s of [u.user, u.scan]) {
      need(
        s.limits.costMicros === null &&
          s.remaining.costMicros === null &&
          Number.isSafeInteger(s.limits.input) &&
          s.limits.input > 0 &&
          Number.isSafeInteger(s.limits.output) &&
          s.limits.output > 0,
        'USAGE_INVALID',
      );
    }

    return u;
  }

  async function readyFor(c) {
    need(policyMatches(c), 'POLICY_MISMATCH');
    const ready = parsed(
      tools.chat.chatReadinessSchema,
      await ok(`${SCANS}/${scanId}/llm/readiness`),
      'CONTEXT_INVALID',
    );
    need(
      sameBinding(ready, c) &&
        ready.localReady &&
        ready.blockers.length === 0 &&
        ready.accounting === 'configured' &&
        ready.provider.name === 'OpenAI' &&
        ready.provider.model === MODEL &&
        ready.provider.liveVerified === false,
      'READINESS_BLOCKED',
    );
  }

  async function responseValue(response, limit) {
    const headers = response.headers(),
      length = headers['content-length'];
    need(length === undefined || (/^\d+$/.test(length) && Number(length) <= limit), 'GENERATION_INVALID');
    const bytes = await bounded(response.body(), GENERATION_MS, 'GENERATION_UNKNOWN_NO_RETRY');
    need(bytes.length <= limit, 'GENERATION_INVALID');

    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  }

  function failure(response, value) {
    const safe = tools.public.llmJsonErrorSchema.safeParse(value);

    return new Stop('GENERATION_HTTP_ERROR', {
      httpStatus: response.status(),
      ...(safe.success ? { errorCode: safe.data.errorCode } : {}),
      ...diagnostic(response),
    });
  }

  async function observeGeneration(request, kind, body, admittedContext) {
    const response = await bounded(request.response(), GENERATION_MS, 'GENERATION_UNKNOWN_NO_RETRY');
    need(response, 'GENERATION_UNKNOWN_NO_RETRY');
    // Retain only allowlisted scalars immediately, even if bounded body decoding later fails.
    lastResponseDiagnostic = diagnostic(response);
    const text = await responseValue(response, kind === 'chat' ? 196608 : 65536);

    if (response.status() !== 200) {
      let value;
      try {
        value = JSON.parse(text);
      } catch {
        value = null;
      }
      throw failure(response, value);
    }

    if (kind === 'summary') {
      need(/^application\/json(?:;|$)/i.test(response.headers()['content-type'] ?? ''), 'GENERATION_INVALID');
      const reply = parsed(tools.summary.summaryReplySchema, JSON.parse(text), 'GENERATION_INVALID');
      need(sameBinding(reply, admittedContext), 'GENERATION_INVALID');

      return reply;
    }

    need(
      /^application\/x-ndjson(?:;|$)/i.test(response.headers()['content-type'] ?? ''),
      'GENERATION_INVALID',
    );
    need(text.endsWith('\n') && !text.endsWith('\n\n'), 'GENERATION_INVALID');
    const parser = tools.chat.createChatFrameParser(admittedContext, body.mutationId);
    for (const line of text.slice(0, -1).split('\n')) {
      need(Buffer.byteLength(line) < 8192, 'GENERATION_INVALID');
      parser.accept(JSON.parse(line));
    }
    const result = parser.finish();

    if ('errorCode' in result) {
      throw failure(response, result);
    }

    need(
      !result.duplicate &&
        result.usage?.source === ESTIMATE &&
        result.usage.costMicros > 0 &&
        result.usage.costMicros === cost(result.usage.input, result.usage.output),
      'COST_ESTIMATE_MISMATCH',
    );

    return result;
  }

  async function verifySourceDetails(details, findings) {
    await details.locator(':scope > summary').click();
    need((await details.getAttribute('open')) !== null, 'UI_NOT_READY');
    const visible = await details.innerText();
    for (const finding of findings) {
      const codes = await details.locator('code').allTextContents();
      for (const key of [
        'packageName',
        'installedVersion',
        'ecosystem',
        'fixedVersion',
        'ruleId',
        'evidenceRef',
        'location',
        'classification',
      ]) {
        if (typeof finding[key] === 'string') {
          need(codes.includes(finding[key]), 'UI_NOT_READY');
        }
      }
      for (const assessment of finding.assessments ?? []) {
        if (assessment.cvss) {
          need(
            visible.includes(`CVSS ${assessment.cvss.version ?? assessment.cvss.family}:`),
            'UI_NOT_READY',
          );

          if (assessment.cvss.scoreState === 'available') {
            need(visible.includes(String(assessment.cvss.reportedScore)), 'UI_NOT_READY');
          }
        }
      }
    }
  }

  async function showPaid(panel, scope) {
    const disclosure = await waitPaidWidget(panel, until, scope);
    const visible = await disclosure.innerText();
    uiNeed(
      {
        uiModelMatches: visible.includes(MODEL),
        uiUncappedVisible: visible.includes('без локального денежного лимита'),
        uiNotFreeVisible: visible.includes('не бесплатный режим'),
      },
      'paid-summary-copy',
      scope,
    );
    const details = disclosure.locator('details');

    if (!(await details.evaluate((element) => element.open))) {
      await details.locator('summary').click();
    }

    const text = await disclosure.innerText();
    uiNeed(
      {
        uiInputRateMatches: text.includes('750000'),
        uiOutputRateMatches: text.includes('4500000'),
        uiEstimateVisible: text.includes('оценка'),
        uiZdrVisible: text.includes('ZDR'),
      },
      'paid-expanded-details',
      scope,
    );
  }

  const signals = ['SIGINT', 'SIGTERM'];
  const interrupt = () => {
    stopped = true;
    gate.halted = true;
  };
  let watchdog;
  try {
    need(
      ![
        'DEBUG',
        'PWDEBUG',
        'NODE_DEBUG',
        'NODE_OPTIONS',
        'NODE_PATH',
        'PLAYWRIGHT_TRACE_DIR',
        'PLAYWRIGHT_BROWSERS_PATH',
      ].some((key) => process.env[key]),
      'UNSAFE_ENVIRONMENT',
    );
    tools = await schemas();
    const { chromium } = await import('@playwright/test');
    const env = Object.fromEntries(
      ['PATH', 'HOME', 'TMPDIR', 'LANG', 'TZ', 'SystemRoot']
        .filter((key) => process.env[key] !== undefined)
        .map((key) => [key, process.env[key]]),
    );
    try {
      browser = await chromium.launch({
        headless: true,
        timeout: 20000,
        env,
        args: [...BROWSER_ARGS],
        handleSIGINT: false,
        handleSIGTERM: false,
        handleSIGHUP: false,
      });
    } catch {
      throw new Stop('BROWSER_UNAVAILABLE');
    }
    context = await browser.newContext({
      viewport: { width: 1280, height: 1000 },
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
      acceptDownloads: false,
    });
    for (const sig of signals) {
      process.once(sig, interrupt);
    }
    watchdog = setTimeout(() => {
      interrupt();
      void context.close().catch(() => {});
    }, TOTAL_MS);
    await context.routeWebSocket('**/*', (socket) => {
      halt(new Stop('REQUEST_GUARD'));
      socket.close();
    });
    await context.route('**/*', async (route) => {
      const request = route.request();
      let approvedRead = false;
      const deny = async () => {
        if (!closing) {
          evidence.blockedRequests++;
          halt(new Stop('REQUEST_GUARD'));
        }

        await route.abort().catch(() => {});
      };
      try {
        const u = new URL(request.url()),
          method = request.method(),
          path = u.pathname;

        if (closing || stopped) {
          return route.abort().catch(() => {});
        }

        if (u.origin !== ORIGIN || u.username || u.password || u.hash || request.redirectedFrom()) {
          return deny();
        }

        if (method === 'GET') {
          if (!safeReadRequest(request.url(), await request.allHeaders())) {
            return deny();
          }

          if (path.startsWith(`${SCANS}/`) && evidence.scanLaunches === 1 && !ids.has(path.split('/')[5])) {
            await bounded(creation, READ_MS, 'LAUNCH_UNCONFIRMED_NO_RETRY');
          }

          const navigation =
            ['/', '/register', '/account', '/scans', '/scans/new'].includes(path) ||
            [...ids].some((id) => path === `/scans/${id}`);
          const asset = /^\/(?:assets\/)?[A-Za-z0-9._/-]+\.(?:js|css|svg|ico|png|webp|woff2?)$/.test(path);
          approvedRead =
            (!u.search && (navigation || asset)) ||
            allowedApiGet(request.url(), ids) ||
            [...ids].some((id) => path === `${SCANS}/${id}/llm/translation/readiness` && !u.search);

          if (!approvedRead) {
            return deny();
          }

          return route.continue();
        }

        if (
          method !== 'POST' ||
          gate.halted ||
          fatal ||
          !safeMutationRequest(request.url(), await request.allHeaders()) ||
          u.search
        ) {
          return deny();
        }

        let body;
        try {
          body = request.postDataJSON();
        } catch {
          return deny();
        }

        if (path === '/api/v1/auth/register') {
          if (
            !authPermit ||
            evidence.accountsCreated !== 0 ||
            !exact(body, ['email', 'password']) ||
            body.email !== account.email ||
            body.password !== account.password
          ) {
            return deny();
          }

          authPermit = false;
          evidence.accountsCreated++;

          return route.continue();
        }

        if (path === `${SCANS}/images/eligibility`) {
          if (body?.imageReference !== target.reference) {
            evidence.ignoredEligibility++;

            return route.abort();
          }

          if (
            !exact(body, ['checks', 'imageReference']) ||
            !Array.isArray(body.checks) ||
            !body.checks.length ||
            !body.checks.every(
              (check, i) =>
                CHECKS.includes(check) && (!i || CHECKS.indexOf(body.checks[i - 1]) < CHECKS.indexOf(check)),
            )
          ) {
            return deny();
          }

          approvedRead = true;
          const sequence = state.fence.start();
          state.eligibilityPending = (async () => {
            await route.continue();
            const response = await request.response();
            const value = response?.status() === 200 ? await response.json() : null;

            if (response?.status() === 200) {
              state.fence.accept(sequence, body, value, target);
            }

            if (sequence === state.fence.sequence) {
              state.eligibilityResult = {
                sequence,
                refused: isDeepStrictEqual(body.checks, CHECKS) && !eligibilityReady(value, target),
              };
            }
          })();
          await state.eligibilityPending;

          return;
        }

        if (path === SCANS) {
          const grant = launch;

          if (!grant?.armed || evidence.scanLaunches !== 0 || !validIntent(body, target)) {
            return deny();
          }

          const fresh = await awaitEligibility(
            state.fence,
            grant.sequence,
            state.eligibilityPending,
            () => !stopped && !fatal && launch === grant && grant.armed,
          );

          if (!fresh) {
            return deny();
          }

          grant.armed = false;
          evidence.scanLaunches++;
          creation = (async () => {
            await route.continue();
            const response = await request.response();
            need(response?.status() === 202, 'LAUNCH_UNCONFIRMED_NO_RETRY');
            const value = await response.json();
            need(UUID.test(value?.scanId ?? ''), 'LAUNCH_UNCONFIRMED_NO_RETRY');
            scanId = value.scanId;
            ids.add(scanId);
          })();
          await creation;

          return;
        }

        const admitted = gate.permit?.context;
        const kind = gate.consume(path, body);

        if (!kind || !ownerId || !policyMatches(admitted)) {
          return deny();
        }

        evidence.summaryPosts = gate.summary;
        evidence.chatPosts = gate.chat;
        await route.continue();
        const observation = observeGeneration(request, kind, body, admitted);
        // Store a resolved outcome to consume exactly once, never an unhandled raw rejection.
        observations.set(
          kind,
          observation.then(
            (value) => ({ value }),
            (error) => {
              gate.halted = true;

              return { error: error instanceof Stop ? error : new Stop('GENERATION_INVALID') };
            },
          ),
        );
        generation.set(kind, true);
      } catch (error) {
        if (!closing && !(approvedRead && request.failure()?.errorText === 'net::ERR_ABORTED')) {
          halt(error);
        }

        await route.abort().catch(() => {});
      }
    });
    page = await context.newPage();
    page.setDefaultTimeout(15000);
    page.setDefaultNavigationTimeout(45000);
    page.on('pageerror', () => {
      if (!closing) {
        evidence.pageErrors++;
        halt(new Stop('PAGE_ERROR'));
      }
    });
    page.on('download', (download) => {
      void download.cancel();
      halt(new Stop('REQUEST_GUARD'));
    });
    phase('owner_registration');
    await page.goto(`${ORIGIN}/register`);
    await page.getByLabel('Email', { exact: true }).fill(account.email);
    await page.getByLabel('Пароль', { exact: true }).fill(account.password);
    authPermit = true;
    const authResponse = page.waitForResponse(
      (r) => r.url() === `${ORIGIN}/api/v1/auth/register` && r.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Создать аккаунт', exact: true }).click();
    need((await authResponse).status() === 201, 'AUTH_FAILED');
    await page.waitForURL(`${ORIGIN}/account`);
    const me = await ok('/api/v1/auth/me');
    need(me?.email === account.email && typeof me.id === 'string' && me.id.length > 0, 'AUTH_FAILED');
    ownerId = me.id;
    const session = (await context.cookies(ORIGIN)).find((item) => item.name === 'demo_session');
    need(session?.httpOnly === true && session.sameSite === 'Lax', 'AUTH_FAILED');
    phase('preferences_original');
    const preferences = page.getByRole('region', { name: 'Настройки отчётов', exact: true });
    await preferences
      .getByLabel('Язык исходных описаний уязвимостей', { exact: true })
      .selectOption('original');
    await preferences.getByLabel('ИИ-разбор', { exact: true }).selectOption('off');
    await preferences.getByRole('button', { name: 'Сохранить настройки отчётов', exact: true }).click();
    need(
      (await preferences.getByRole('status').innerText()).includes('Настройки сохранены'),
      'PREFERENCES_FAILED',
    );
    phase('native_node_scan');
    const after = state.fence.sequence;
    await page.goto(`${ORIGIN}/scans/new`);
    const form = page.getByRole('form', { name: 'Параметры скана', exact: true });
    await page.getByRole('textbox', { name: 'Canonical reference Docker Hub' }).fill(target.reference);
    for (const check of CHECKS) {
      await page.locator(`input[name="checks"][value="${check}"]`).check();
    }
    const stable = await awaitStableUiEligibility(
      state,
      after,
      () => readLaunchForm(form, target),
      () => active() && page.url() === `${ORIGIN}/scans/new`,
    );
    need(
      state.fence.fresh(after) && uiLaunchReady(await readLaunchForm(form, target)),
      'ELIGIBILITY_NOT_READY',
    );
    await page.getByRole('checkbox', { name: /Подтверждаю выбранную цель и область/ }).check();
    need(uiLaunchReady(await readLaunchForm(form, target), true), 'ELIGIBILITY_NOT_READY');
    launch = { armed: true, sequence: stable.sequence };
    await page.getByRole('button', { name: 'Запустить скан', exact: true }).click();
    await until(() => !!scanId, READ_MS, 'LAUNCH_UNCONFIRMED_NO_RETRY');
    await creation;
    await page.waitForURL(`${ORIGIN}/scans/${scanId}`);
    const end = Date.now() + WORKER_MS;
    do {
      active();
      const raw = await ok(`${SCANS}/${scanId}`);
      try {
        snapshot = tools.scan.parseCurrentStatus(raw);
      } catch {
        throw new Stop('REPORT_INVALID');
      }

      if (['completed', 'partial', 'failed', 'cancelled'].includes(snapshot.state)) {
        break;
      }

      await pause(1500);
    } while (Date.now() < end);
    need(
      snapshot?.state === 'completed',
      snapshot && ['partial', 'failed', 'cancelled'].includes(snapshot.state)
        ? 'REQUIRED_CHECK_NOT_CHECKED'
        : 'WORKER_DEADLINE_NO_RELAUNCH',
    );
    need(
      snapshot.scanId === scanId &&
        snapshot.profile === 'public-hub-amd64-v1' &&
        isDeepStrictEqual(snapshot.checks, CHECKS) &&
        CHECKS.every((check) => snapshot.perCheck?.[check]?.outcome === 'checked'),
      'REQUIRED_CHECK_NOT_CHECKED',
    );
    evidence.nativeCompleted = true;
    phase('served_ui_readiness');
    const summaryPanel = page.getByRole('region', { name: 'ИИ-отчёт', exact: true });
    await showPaid(summaryPanel, 'summary');
    const initialContext = parsed(
      tools.summary.summaryContextSchema,
      await ok(`${SCANS}/${scanId}/llm/context`),
      'CONTEXT_INVALID',
    );
    need(
      initialContext.scanId === scanId &&
        initialContext.digest === snapshot.digest &&
        initialContext.platform === snapshot.platform &&
        initialContext.summaryResultRead === true,
      'CONTEXT_INVALID',
    );
    await readyFor(initialContext);
    const initialUsage = usage(await ok(`${SCANS}/${scanId}/llm/usage`));
    for (const name of ['user', 'scan']) {
      for (const kind of ['used', 'held', 'carried']) {
        need(
          Object.values(initialUsage[name][kind]).every((n) => n === 0),
          'USAGE_INVALID',
        );
      }
    }
    const missing = await read(`${SCANS}/${scanId}/llm/summary`);
    need(
      missing.status === 404 &&
        exact(missing.value, ['errorCode']) &&
        missing.value.errorCode === 'LLM_SUMMARY_MISSING',
      'SUMMARY_NOT_MISSING',
    );
    evidence.servedUiVerified = true;
    evidence.uncappedVerified = true;

    if (!chatOnly) {
      phase('one_paid_summary');
      const help = await summaryPanel.locator('#scan-summary-send-help').innerText();
      need(
        help.includes('платный') && help.includes('Старое бесплатное согласие не применяется'),
        'UI_NOT_READY',
      );
      lastAccountingBaseline = structuredClone(initialUsage);
      lastAttemptKind = 'summary';
      gate.arm(
        'summary',
        `${SCANS}/${scanId}/llm/summary`,
        (body) =>
          exact(body, ['reportVersion', 'consent']) &&
          body.reportVersion === initialContext.reportVersion &&
          exact(body.consent, ['accepted', 'policyVersion']) &&
          body.consent.accepted === true &&
          body.consent.policyVersion === initialContext.policyVersion,
      );
      gate.permit.context = initialContext;
      await summaryPanel
        .getByRole('button', { name: 'Включить платный авторазбор OpenAI', exact: true })
        .click();
      evidence.paidConsentVerified = true;
      await until(() => generation.has('summary'), GENERATION_MS, 'GENERATION_UNKNOWN_NO_RETRY');
      const summaryObserved = await bounded(
        observations.get('summary'),
        GENERATION_MS,
        'GENERATION_UNKNOWN_NO_RETRY',
      );

      if (summaryObserved.error) {
        throw summaryObserved.error;
      }

      const summary = summaryObserved.value;
      acceptedSummary = summary;
      evidence.summaryHttpStatus = 200;
      evidence.summaryWireValidated = true;
      const summaryOutput = page.locator('[aria-label="ИИ-разбор отчёта"]');
      await until(() => summaryOutput.isVisible(), 15000, 'UI_NOT_READY');
      for (const paragraph of summary.hypotheses) {
        need((await summaryOutput.innerText()).includes(paragraph.text), 'UI_NOT_READY');
      }
      const paragraphDetails = summaryOutput.locator('details');
      need((await paragraphDetails.count()) === summary.hypotheses.length, 'UI_NOT_READY');
      for (let i = 0; i < summary.hypotheses.length; i++) {
        const paragraph = summary.hypotheses[i];
        await verifySourceDetails(
          paragraphDetails.nth(i),
          summary.scannerFacts.filter((finding) => paragraph.citations.includes(finding.findingId)),
        );
      }
      evidence.summaryExactSourcesVisible = true;
      const retained = await ok(`${SCANS}/${scanId}/llm/summary`);
      need(isDeepStrictEqual(retained, summary), 'SUMMARY_NOT_DURABLE');
      const summaryUsage = usage(await ok(`${SCANS}/${scanId}/llm/usage`));
      need(summaryUsage.window.start === initialUsage.window.start, 'USAGE_INVALID');
      for (const name of ['user', 'scan']) {
        need(
          summaryUsage[name].held.costMicros === 0 &&
            summaryUsage[name].carried.costMicros === 0 &&
            summaryUsage[name].used.input > 0 &&
            summaryUsage[name].used.costMicros > 0 &&
            summaryUsage[name].used.costMicros ===
              cost(summaryUsage[name].used.input, summaryUsage[name].used.output),
          'COST_ESTIMATE_MISMATCH',
        );
      }
      evidence.summaryEstimatedCostMicros = summaryUsage.scan.used.costMicros;
      evidence.summaryAccepted = true;
      gate.summarySucceeded = true;
      phase('summary_get_reload');
      await page.goto(`${ORIGIN}/account`);
      await page.getByLabel('ИИ-разбор', { exact: true }).selectOption('off');
      await page.getByRole('button', { name: 'Сохранить настройки отчётов', exact: true }).click();
      await page.goto(`${ORIGIN}/scans/${scanId}`);
      await page.reload();
      const restored = await ok(`${SCANS}/${scanId}/llm/summary`);
      need(isDeepStrictEqual(restored, summary), 'SUMMARY_NOT_DURABLE');
      await until(() => page.locator('[aria-label="ИИ-разбор отчёта"]').isVisible(), 15000, 'UI_NOT_READY');
      need(gate.summary === 1 && gate.chat === 0, 'RELOAD_EXTRA_POST');
      evidence.summaryGetRestored = true;
      evidence.summaryReloadNoPost = true;
    }

    phase('one_paid_chat');
    const chatContext = parsed(
      tools.chat.chatContextSchema,
      await ok(`${SCANS}/${scanId}/llm/chat/context`),
      'CONTEXT_INVALID',
    );
    await readyFor(chatContext);
    need(sameBinding(chatContext, initialContext), 'CONTEXT_INVALID');
    const beforeHistory = parsed(
      tools.chat.chatHistorySchema,
      await ok(`${SCANS}/${scanId}/llm/history`),
      'CONTEXT_INVALID',
    );
    need(
      beforeHistory.turns.length === 0 &&
        !beforeHistory.pending &&
        beforeHistory.epoch === chatContext.epoch &&
        beforeHistory.revision === chatContext.revision,
      'CONTEXT_INVALID',
    );
    const chatPanel = page.getByRole('region', { name: 'Чат по отчёту', exact: true });
    await showPaid(chatPanel, 'chat');
    need(
      (await chatPanel.locator('#scan-chat-send-help').innerText()).includes('отдельное согласие'),
      'UI_NOT_READY',
    );
    await chatPanel.getByRole('textbox', { name: 'Вопрос чату', exact: true }).fill(QUESTION);
    lastAccountingBaseline = structuredClone(usage(await ok(`${SCANS}/${scanId}/llm/usage`)));
    lastAttemptKind = 'chat';
    gate.arm(
      'chat',
      `${SCANS}/${scanId}/llm/chat`,
      (body) =>
        exact(body, ['epoch', 'revision', 'mutationId', 'reportVersion', 'question', 'consent']) &&
        body.epoch === chatContext.epoch &&
        body.revision === chatContext.revision &&
        UUID.test(body.mutationId ?? '') &&
        body.reportVersion === chatContext.reportVersion &&
        body.question === QUESTION &&
        exact(body.consent, ['accepted', 'policyVersion']) &&
        body.consent.accepted === true &&
        body.consent.policyVersion === chatContext.policyVersion,
    );
    gate.permit.context = chatContext;
    evidence.paidConsentVerified = true;
    await chatPanel.getByRole('button', { name: 'Отправить вопрос', exact: true }).click();
    await until(() => generation.has('chat'), GENERATION_MS, 'GENERATION_UNKNOWN_NO_RETRY');
    const chatObserved = await bounded(
      observations.get('chat'),
      GENERATION_MS,
      'GENERATION_UNKNOWN_NO_RETRY',
    );

    if (chatObserved.error) {
      throw chatObserved.error;
    }

    const answer = chatObserved.value;
    acceptedChat = answer;
    evidence.chatHttpStatus = 200;
    evidence.chatWireValidated = true;
    const history = parsed(
      tools.chat.chatHistorySchema,
      await ok(`${SCANS}/${scanId}/llm/history`),
      'CHAT_NOT_DURABLE',
    );
    need(
      history.turns.length === 1 &&
        !history.pending &&
        history.turns[0].state === 'completed' &&
        history.turns[0].id === answer.turnId &&
        isDeepStrictEqual(history.turns[0].reply, answer.reply),
      'CHAT_NOT_DURABLE',
    );
    evidence.chatAccepted = true;
    evidence.completedTurns = 1;
    evidence.chatEstimatedCostMicros = answer.usage.costMicros;
    gate.halted = true;
    phase('history_get_reload');
    const beforeReload = fingerprint(history);
    await page.reload();
    const reloadedHistory = parsed(
      tools.chat.chatHistorySchema,
      await ok(`${SCANS}/${scanId}/llm/history`),
      'CHAT_NOT_DURABLE',
    );
    need(fingerprint(reloadedHistory) === beforeReload, 'CHAT_NOT_DURABLE');
    const completedUi = page
      .getByRole('region', { name: 'Чат по отчёту', exact: true })
      .getByRole('heading', { name: 'Ответ · проверьте по источникам', exact: true });
    await until(() => completedUi.isVisible(), 15000, 'UI_NOT_READY');
    const chatDetails = page
      .getByRole('region', { name: 'Чат по отчёту', exact: true })
      .locator('details')
      .filter({ has: page.locator('summary', { hasText: /^Источники \(/ }) });
    need((await chatDetails.count()) === 1, 'UI_NOT_READY');
    await verifySourceDetails(
      chatDetails,
      answer.reply.sources.map((source) => source.finding),
    );
    evidence.chatExactSourcesVisible = true;
    await pause(750);
    active();
    need(
      gate.summary === (chatOnly ? 0 : 1) &&
        gate.chat === 1 &&
        evidence.translationPosts === 0 &&
        evidence.blockedRequests === 0,
      'RELOAD_EXTRA_POST',
    );
    const finalUsage = usage(await ok(`${SCANS}/${scanId}/llm/usage`));
    need(
      finalUsage.scan.used.costMicros ===
        (evidence.summaryEstimatedCostMicros ?? 0) + evidence.chatEstimatedCostMicros &&
        finalUsage.scan.held.costMicros === 0 &&
        finalUsage.scan.carried.costMicros === 0,
      'USAGE_INVALID',
    );
    evidence.historyReloadNoPost = true;
    evidence.totalEstimatedCostMicros = finalUsage.scan.used.costMicros;
    evidence.status = 'PASS';
    evidence.code = 'VERIFIED';
  } catch (error) {
    gate.halted = true;
    const safe = fatal ?? (error instanceof Stop ? error : new Stop('GENERATION_INVALID'));
    evidence.code = CODES.has(safe.message) ? safe.message : 'GENERATION_INVALID';

    if (Number.isInteger(safe.meta?.httpStatus)) {
      evidence.httpStatus = safe.meta.httpStatus;
    }

    if (typeof safe.meta?.errorCode === 'string' && /^[A-Z_]{1,64}$/.test(safe.meta.errorCode)) {
      evidence.errorCode = safe.meta.errorCode;
    }

    if (DIAGNOSTIC_PHASES.includes(safe.meta?.failurePhase)) {
      evidence.failurePhase = safe.meta.failurePhase;
    }

    if (DIAGNOSTIC_REASONS.includes(safe.meta?.failureReason)) {
      evidence.failureReason = safe.meta.failureReason;
    }

    if (UI_PREDICATES.has(safe.meta?.uiPredicate)) {
      evidence.uiPredicate = safe.meta.uiPredicate;
    }

    if (['summary', 'chat'].includes(safe.meta?.uiScope)) {
      evidence.uiScope = safe.meta.uiScope;
    }

    for (const key of UI_FLAGS) {
      if (typeof safe.meta?.[key] === 'boolean') {
        evidence[key] = safe.meta[key];
      }
    }

    if (lastResponseDiagnostic) {
      Object.assign(evidence, lastResponseDiagnostic);
      evidence.failureHeadersCaptured = Object.keys(lastResponseDiagnostic).length > 0;
    }

    // A valid paid answer must still get bounded passive durability checks even if a UI assertion failed.
    if ((acceptedSummary || acceptedChat) && page && !page.isClosed() && !fatal) {
      try {
        await bounded(
          (async () => {
            const posts = gate.summary + gate.chat;

            if (acceptedSummary) {
              const restored = await ok(`${SCANS}/${scanId}/llm/summary`);
              evidence.summaryGetRestored = isDeepStrictEqual(restored, acceptedSummary);
            }

            if (acceptedChat) {
              const history = parsed(
                tools.chat.chatHistorySchema,
                await ok(`${SCANS}/${scanId}/llm/history`),
                'CHAT_NOT_DURABLE',
              );
              evidence.chatRecoveryDurable = history.turns.some(
                (turn) =>
                  turn.state === 'completed' &&
                  turn.id === acceptedChat.turnId &&
                  isDeepStrictEqual(turn.reply, acceptedChat.reply),
              );
            }

            await page.reload();

            if (acceptedSummary) {
              evidence.summaryRecoveryReloadEqual = isDeepStrictEqual(
                await ok(`${SCANS}/${scanId}/llm/summary`),
                acceptedSummary,
              );
            }

            if (acceptedChat) {
              const history = parsed(
                tools.chat.chatHistorySchema,
                await ok(`${SCANS}/${scanId}/llm/history`),
                'CHAT_NOT_DURABLE',
              );
              evidence.chatRecoveryReloadEqual = history.turns.some(
                (turn) =>
                  turn.state === 'completed' &&
                  turn.id === acceptedChat.turnId &&
                  isDeepStrictEqual(turn.reply, acceptedChat.reply),
              );
            }

            evidence.recoveryNoAdditionalPost =
              gate.summary + gate.chat === posts && evidence.blockedRequests === 0;
          })(),
          45000,
          'READ_FAILED',
        );
      } catch {
        evidence.passiveRecoveryIncomplete = true;
      }
    }

    // Generation is permanently halted. Keep this same in-memory authenticated
    // page alive only for two bounded read-only probes; never save or export its session.
    evidence.failureAccountingReadAttempted = false;
    evidence.accountingReadStatus = 'not-attempted';

    if (
      page &&
      !page.isClosed() &&
      ownerId &&
      ids.has(scanId) &&
      !stopped &&
      Date.now() - started + 15000 < TOTAL_MS
    ) {
      evidence.failureAccountingReadAttempted = true;
      try {
        await bounded(
          (async () => {
            const identity = await read('/api/v1/auth/me', true);

            if (identity.status !== 200 || identity.value?.id !== ownerId) {
              evidence.accountingReadStatus = 'owner-not-confirmed';

              return;
            }

            evidence.failureAccountingOwnerVerified = true;
            const response = await read(`${SCANS}/${scanId}/llm/usage`, true);
            evidence.accountingUsageHttpStatus = response.status;

            if (response.status !== 200) {
              evidence.accountingReadStatus = 'usage-read-refused';

              return;
            }

            const snapshot = tools.usage.usageSchema.safeParse(response.value);

            if (!snapshot.success || !snapshot.data.available || snapshot.data.scanId !== scanId) {
              evidence.accountingReadStatus = 'usage-unavailable-or-invalid';

              return;
            }

            Object.assign(evidence, accountingProjection(snapshot.data, lastAccountingBaseline));
          })(),
          15000,
          'READ_FAILED',
        );
      } catch {
        evidence.accountingReadStatus = 'read-failed';
      }
    }
  } finally {
    closing = true;
    stopped = true;
    gate.halted = true;
    clearTimeout(watchdog);
    for (const sig of signals) {
      process.removeListener(sig, interrupt);
    }
    try {
      await bounded(browser?.close() ?? Promise.resolve(), 15000, 'CLEANUP_FAILED');
      evidence.browserClosed = true;
    } catch {
      evidence.code = 'CLEANUP_FAILED';
      evidence.status = 'BLOCKED';
    }
    evidence.summaryPosts = gate.summary;
    evidence.chatPosts = gate.chat;
    console.log(JSON.stringify(evidence));
  }

  return evidence.status === 'PASS' ? 0 : 1;
}

async function main() {
  let mode;
  try {
    mode = parseMode(process.argv.slice(2));
  } catch {
    console.log(JSON.stringify({ status: 'BLOCKED', code: 'INVALID_ARGUMENTS', browserLaunched: false }));

    return 2;
  }

  if (mode === 'inert') {
    console.log(
      JSON.stringify({ status: 'NOT_RUN', browserLaunched: false, requiresExplicitV6ReadyGo: true }),
    );

    return 0;
  }

  if (mode === 'selfcheck') {
    try {
      await selfcheck();

      return 0;
    } catch {
      console.log(JSON.stringify({ status: 'BLOCKED', code: 'SELF_CHECK_FAILED', browserLaunched: false }));

      return 1;
    }
  }

  return live(mode === 'chat-only');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  process.exitCode = await main();
}
