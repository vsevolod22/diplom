import { createHash } from 'node:crypto';
import { PUBLIC_IMAGE_PROFILE } from '../oci/public-image-policy.js';
import type { ReportContext } from './report-context.js';
import type { HistoryContext } from './history-context.js';
import {
  HISTORY,
  chatReportSourcesFit,
  cleanQuestion,
  cleanText,
  isId,
  validateChatReply,
} from './history-contract.js';
import { chatSourcesWithinBudget } from './chat-source-budget.js';
import { safeHistoryFinding } from './history-sources.js';
import { exact, invalidChatReply, invalidReply, object, validateReply } from './response.js';
import {
  checkedOpenAiPolicy,
  openAiConfigurationError,
  type OpenAiPolicy,
  type OpenAiPrompts,
} from './openai-policy.js';
import { openAiReserve, type OpenAiReserve } from './openai-usage.js';
import { openAiNarrative, openAiResponseFormat, type OpenAiOperation } from './openai-response-contract.js';

export type { OpenAiOperation } from './openai-response-contract.js';
export type OpenAiPrepared = Readonly<{
  operation: OpenAiOperation;
  body: string;
  hash: string;
  policyVersion: string;
  reserve: OpenAiReserve;
}>;
const prepared = new WeakMap<OpenAiPrepared, { policy: OpenAiPolicy; report: ReportContext }>();
const fail = (): never => {
  throw openAiConfigurationError();
};
const digest = (value: unknown) => typeof value === 'string' && /^sha256:[a-f0-9]{64}$/.test(value);
const hash = (value: unknown) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const count = (value: unknown, max: number) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= max;
const MAX_FINDINGS = 1000;
const MAX_CHAT_CITATIONS = 3;

// Snapshot data, not executable objects. Bound traversal before JSON serialization;
// reject getters, toJSON/functions, cycles and exotic prototypes. Never mutate input.
function snapshot<T>(value: T, limit: number): T {
  let bytes = 0;
  let nodes = 0;
  const active = new Set<object>();
  function consume(size: number) {
    bytes += size;

    if (bytes > limit) {
      return fail();
    }
  }

  function cloneEntries(source: object, depth: number) {
    const descriptors = Object.getOwnPropertyDescriptors(source);

    if (Object.getOwnPropertySymbols(source).length) {
      return fail();
    }

    const entries: [string, unknown][] = [];
    for (const [key, descriptor] of Object.entries(descriptors)) {
      if (Array.isArray(source) && key === 'length') {
        continue;
      }

      if (!descriptor.enumerable || !('value' in descriptor)) {
        return fail();
      }

      consume(Buffer.byteLength(key));
      entries.push([key, clone(descriptor.value, depth + 1)]);
    }

    return entries;
  }

  function clone(item: unknown, depth: number): unknown {
    if (++nodes > 32_768 || depth > 24) {
      return fail();
    }

    consume(8);

    if (typeof item === 'string') {
      consume(Buffer.byteLength(item));

      return item;
    }

    if (item === null || typeof item === 'boolean' || (typeof item === 'number' && Number.isFinite(item))) {
      return item;
    }

    if ((!Array.isArray(item) && !object(item)) || active.has(item)) {
      return fail();
    }

    active.add(item);
    const entries = cloneEntries(item, depth);
    active.delete(item);

    if (Array.isArray(item)) {
      if (entries.length !== item.length || entries.some(([key], index) => key !== String(index))) {
        return fail();
      }

      return Object.freeze(entries.map(([, entry]) => entry));
    }

    return Object.freeze(Object.fromEntries(entries));
  }

  const result = clone(value, 0) as T;

  if (Buffer.byteLength(JSON.stringify(result)) > limit) {
    return fail();
  }

  return result;
}

const bindingKeys = ['scanId', 'digest', 'platform', 'reportVersion'];
const sourceKeys = [...bindingKeys, 'finding'];
const reportChecks = ['config', 'secret', 'vuln', 'sbom'];
const optionalReportKeys = ['profile', 'findingCounts', 'identifierCounts', 'contextSelection'];

function binding(value: unknown): boolean {
  return (
    object(value) &&
    isId(value.scanId) &&
    digest(value.digest) &&
    value.platform === 'linux/amd64' &&
    hash(value.reportVersion)
  );
}

function validReportHeader(report: ReportContext) {
  const keys = [
    ...bindingKeys,
    'state',
    'attempt',
    'requestedChecks',
    'coverage',
    'findings',
    'findingCount',
    'checkedIsNotSafe',
    'omittedEvidence',
    ...optionalReportKeys.filter((key) => Object.hasOwn(report, key)),
  ];

  return (
    exact(report, keys) &&
    binding(report) &&
    (report.profile === undefined || report.profile === PUBLIC_IMAGE_PROFILE) &&
    ['completed', 'partial', 'failed', 'cancelled'].includes(report.state) &&
    count(report.attempt, Number.MAX_SAFE_INTEGER)
  );
}

function validChecks(report: ReportContext) {
  const checks = report.requestedChecks;

  return (
    Array.isArray(checks) &&
    checks.length > 0 &&
    new Set(checks).size === checks.length &&
    checks.every((check) => reportChecks.includes(check)) &&
    exact(report.coverage, reportChecks) &&
    report.checkedIsNotSafe === true
  );
}

function findingIds(report: ReportContext) {
  return report.findings.map((finding) => finding.findingId);
}

function validFindings(report: ReportContext, policy: OpenAiPolicy) {
  return (
    count(report.findingCount, MAX_FINDINGS) &&
    Array.isArray(report.findings) &&
    report.findings.length > 0 &&
    report.findings.length <= policy.findings &&
    report.findings.length <= report.findingCount &&
    report.findings.every((finding) => safeHistoryFinding(finding)) &&
    new Set(findingIds(report)).size === report.findings.length
  );
}

function checkReport(report: ReportContext, policy: OpenAiPolicy): void {
  if (!validReportHeader(report) || !validChecks(report) || !validFindings(report, policy)) {
    return fail();
  }

  if (
    report.profile === undefined &&
    (report.contextSelection !== undefined ||
      report.findingCounts !== undefined ||
      report.identifierCounts !== undefined ||
      report.findings.some((f) => 'identifierKind' in f || 'packageName' in f) ||
      report.omittedEvidence !==
        'All free text, URLs, credentials, env, package strings and raw output excluded')
  ) {
    return fail();
  }

  if (
    report.profile === PUBLIC_IMAGE_PROFILE &&
    report.omittedEvidence !==
      'All free text, URLs, credentials, env and raw output excluded; package identities and versions are sanitized scanner facts'
  ) {
    return fail();
  }
}

function validHistorySources(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    chatSourcesWithinBudget(value) &&
    value.every(
      (source) => exact(source, sourceKeys) && binding(source) && safeHistoryFinding(source.finding),
    )
  );
}

function boundedList(value: unknown, limit: number) {
  return Array.isArray(value) && value.length <= limit;
}

function validHistoryHeader(history: HistoryContext['history']) {
  return (
    exact(history, ['epoch', 'revision', 'userTurns', 'decisions', 'optionalExplanations']) &&
    isId(history.epoch) &&
    count(history.revision, Number.MAX_SAFE_INTEGER) &&
    boundedList(history.userTurns, HISTORY.turns) &&
    boundedList(history.decisions, HISTORY.decisions) &&
    boundedList(history.optionalExplanations, HISTORY.turns)
  );
}

function validOmission(omission: HistoryContext['omission'], report: ReportContext) {
  return (
    exact(omission, ['findings', 'explanations', 'selectedFindingIds']) &&
    count(omission.findings, MAX_FINDINGS) &&
    count(omission.explanations, HISTORY.turns) &&
    Array.isArray(omission.selectedFindingIds) &&
    JSON.stringify(omission.selectedFindingIds) === JSON.stringify(findingIds(report)) &&
    omission.findings === report.findingCount - report.findings.length
  );
}

const entryFields = ['text', 'report', 'sources', 'sourceState'];
const entryKeys = {
  turn: ['id', ...entryFields],
  decision: ['id', 'mutationId', 'kind', ...entryFields],
};

function checkEntry(entry: unknown, kind: keyof typeof entryKeys) {
  if (
    !exact(entry, entryKeys[kind]) ||
    !isId(entry.id) ||
    !exact(entry.report, bindingKeys) ||
    !binding(entry.report) ||
    !validHistorySources(entry.sources) ||
    !['same-report', 'historical-unresolved'].includes(String(entry.sourceState))
  ) {
    return fail();
  }

  if (kind === 'turn') {
    cleanQuestion(entry.text);

    return;
  }

  if (!isId(entry.mutationId) || entry.kind !== 'user-decision') {
    return fail();
  }

  cleanText(entry.text);
}

function checkHistory(context: HistoryContext): void {
  const { history, omission } = context;

  if (
    !exact(context, ['version', 'report', 'history', 'question', 'omission']) ||
    context.version !== HISTORY.version ||
    !validHistoryHeader(history) ||
    !validOmission(omission, context.report)
  ) {
    return fail();
  }

  cleanQuestion(context.question);
  for (const turn of history.userTurns) {
    checkEntry(turn, 'turn');
  }
  for (const decision of history.decisions) {
    checkEntry(decision, 'decision');
  }
  for (const entry of history.optionalExplanations) {
    if (!exact(entry, ['id', 'text', 'kind']) || !isId(entry.id) || entry.kind !== 'hypothesis') {
      return fail();
    }

    cleanText(entry.text, HISTORY.replyBytes);
  }
}

type Preparation =
  | { operation: 'summary'; report: ReportContext }
  | { operation: 'chat'; context: HistoryContext };

// Inputs MUST come from the authorized ReportReader/selected history pipeline.
// These structural checks do not establish ownership or reconstruct scanner provenance.
// No raw messages/schema/model/prompt argument is accepted at preparation time.
export function prepareOpenAiSummary(report: ReportContext, policy: OpenAiPolicy): OpenAiPrepared {
  return prepare({ operation: 'summary', report }, policy);
}

export function prepareOpenAiChat(context: HistoryContext, policy: OpenAiPolicy): OpenAiPrepared {
  return prepare({ operation: 'chat', context }, policy);
}

function checkedContent(input: Preparation, policy: OpenAiPolicy) {
  if (input.operation === 'chat') {
    const content = snapshot(input.context, policy.requestBytes);
    const report = content.report;
    checkReport(report, policy);

    if (!chatReportSourcesFit(report, MAX_CHAT_CITATIONS)) {
      return fail();
    }

    checkHistory(content);

    return { report, content };
  }

  const report = snapshot(input.report, policy.requestBytes);
  checkReport(report, policy);

  if (report.profile === undefined && report.findings.length !== report.findingCount) {
    return fail();
  }

  return { report, content: report };
}

function requestBody(
  operation: OpenAiOperation,
  content: ReportContext | HistoryContext,
  policy: OpenAiPolicy,
  prompts: OpenAiPrompts,
) {
  return JSON.stringify({
    model: policy.model,
    max_completion_tokens: policy.outputTokens,
    reasoning_effort: 'none',
    n: 1,
    stream: false,
    store: false,
    service_tier: 'default',
    response_format: openAiResponseFormat(operation),
    messages: [
      { role: 'system', content: prompts[operation] },
      { role: 'user', content: JSON.stringify(content) },
    ],
  });
}

function registerRequest(
  operation: OpenAiOperation,
  body: string,
  policy: OpenAiPolicy,
  report: ReportContext,
): OpenAiPrepared {
  const bytes = Buffer.byteLength(body);

  if (bytes > policy.requestBytes) {
    return fail();
  }

  // The token reserve includes framing; the hash covers only the serialized body.
  const reserve = openAiReserve(bytes + 1024, policy);
  const request = Object.freeze({
    operation,
    body,
    hash: createHash('sha256').update(body).digest('hex'),
    policyVersion: policy.version,
    reserve,
  });
  prepared.set(request, { policy, report });

  return request;
}

function prepare(input: Preparation, policy: OpenAiPolicy): OpenAiPrepared {
  const prompts = checkedOpenAiPolicy(policy);
  try {
    const { report, content } = checkedContent(input, policy);
    const body = requestBody(input.operation, content, policy, prompts);

    return registerRequest(input.operation, body, policy, report);
  } catch {
    return fail();
  }
}

function preparedReport(request: OpenAiPrepared, policy: OpenAiPolicy) {
  checkedOpenAiPolicy(policy);
  const origin = prepared.get(request);

  if (!origin || origin.policy !== policy) {
    return fail();
  }

  return origin.report;
}

export function checkedOpenAiPrepared(request: OpenAiPrepared, policy: OpenAiPolicy): void {
  preparedReport(request, policy);
}

// Check the wire limits before shared safety, grounding and language checks.
function validateChat(value: unknown, report: ReportContext) {
  if (!exact(value, [...bindingKeys, 'text', 'citations'])) {
    return invalidChatReply('chat_shape');
  }

  if (typeof value.text !== 'string') {
    return invalidChatReply('chat_text');
  }

  if ([...value.text].length > 600) {
    return invalidChatReply('chat_text_length');
  }

  if (!Array.isArray(value.citations) || value.citations.some((id) => typeof id !== 'string')) {
    return invalidChatReply('chat_citation_type');
  }

  if (value.citations.length < 1 || value.citations.length > MAX_CHAT_CITATIONS) {
    return invalidChatReply('chat_citation_count');
  }

  const reply = validateChatReply(value, report, true);

  if (!openAiNarrative(reply.text)) {
    return invalidChatReply('chat_narrative');
  }

  return reply;
}

function fitsSummaryParagraph(item: unknown) {
  return (
    object(item) &&
    typeof item.text === 'string' &&
    [...item.text].length <= 320 &&
    Array.isArray(item.citations) &&
    item.citations.length >= 1 &&
    item.citations.length <= 2
  );
}

function validateSummary(value: unknown, report: ReportContext) {
  // Do not trust provider-side schema enforcement to honor the narrower wire caps.
  if (
    !object(value) ||
    !Array.isArray(value.hypotheses) ||
    value.hypotheses.length < 1 ||
    value.hypotheses.length > 6 ||
    value.hypotheses.some((item) => !fitsSummaryParagraph(item))
  ) {
    return invalidReply();
  }

  const reply = validateReply(value, report, true);
  // Keep all shared safety/grounding checks; additionally enforce the OpenAI wire
  // alphabet locally. Never strip, transliterate or otherwise repair model text.
  const texts = reply.hypotheses.map((item) => item.text);

  if (texts.some((text) => !openAiNarrative(text))) {
    return invalidReply();
  }

  return reply;
}

export function validateOpenAiPreparedReply(request: OpenAiPrepared, policy: OpenAiPolicy, value: unknown) {
  const report = preparedReport(request, policy);

  return request.operation === 'chat'
    ? { operation: 'chat' as const, value: validateChat(value, report) }
    : { operation: 'summary' as const, value: validateSummary(value, report) };
}
