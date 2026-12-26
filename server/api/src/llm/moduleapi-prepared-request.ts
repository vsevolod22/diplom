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
  checkedModuleApiPolicy,
  moduleApiConfigurationError,
  type ModuleApiPolicy,
  type ModuleApiPrompts,
} from './moduleapi-policy.js';
import { moduleApiReserve, type ModuleApiReserve } from './moduleapi-usage.js';
// These are provider-neutral schema/alphabet validators; policy authority stays separate.
import {
  openAiNarrative as moduleApiNarrative,
  type OpenAiOperation as ModuleApiOperation,
} from './openai-response-contract.js';
import {
  MODULEAPI_CHAT_TEXT_LIMIT,
  moduleApiChatNarrative,
  moduleApiResponseFormat,
} from './moduleapi-chat-format.js';
import { unsupportedModuleApiDockerClaim } from './moduleapi-docker-chat.js';
import { russianHumanText, withoutSourceIdentities } from './russian-text.js';
import { moduleApiHistoryWire } from './moduleapi-history-wire.js';
import { diagnostic } from './provider-diagnostic.js';
import { MODULEAPI_SUMMARY_CORRECTION } from './moduleapi-prompts.js';
import {
  GITHUB_FULL_CHAT_INSTRUCTION,
  GITHUB_FULL_SUMMARY_INSTRUCTION,
  GITHUB_SUMMARY_INSTRUCTION,
  validGitHubSummaryInput,
} from './github-summary-context.js';
import { GITHUB_SCAN_SCOPE } from '../github/github-report.js';

export type { OpenAiOperation as ModuleApiOperation } from './openai-response-contract.js';
export type ModuleApiPrepared = Readonly<{
  operation: ModuleApiOperation;
  body: string;
  hash: string;
  policyVersion: string;
  reserve: ModuleApiReserve;
}>;
const prepared = new WeakMap<ModuleApiPrepared, { policy: ModuleApiPolicy; report: ReportContext }>();
const fail = (): never => {
  throw moduleApiConfigurationError();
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
const optionalImageKeys = ['profile', 'findingCounts', 'identifierCounts', 'contextSelection'];

function matchesBinding(value: unknown, platform: unknown): boolean {
  return (
    object(value) &&
    isId(value.scanId) &&
    digest(value.digest) &&
    value.platform === platform &&
    hash(value.reportVersion)
  );
}

function validImageHeader(report: ReportContext) {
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
    ...optionalImageKeys.filter((key) => Object.hasOwn(report, key)),
  ];

  return (
    exact(report, keys) &&
    matchesBinding(report, 'linux/amd64') &&
    (report.profile === undefined || report.profile === PUBLIC_IMAGE_PROFILE) &&
    ['completed', 'partial', 'failed', 'cancelled'].includes(report.state) &&
    count(report.attempt, Number.MAX_SAFE_INTEGER)
  );
}

function validImageChecks(report: ReportContext) {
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

function validImageFindings(report: ReportContext, policy: ModuleApiPolicy) {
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

function checkImageReport(report: ReportContext, policy: ModuleApiPolicy): void {
  if (!validImageHeader(report) || !validImageChecks(report) || !validImageFindings(report, policy)) {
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

function validHistorySources(value: unknown, platform: string) {
  return (
    Array.isArray(value) &&
    chatSourcesWithinBudget(value) &&
    value.every(
      (source) =>
        exact(source, sourceKeys) && matchesBinding(source, platform) && safeHistoryFinding(source.finding),
    )
  );
}

const entryFields = ['text', 'report', 'sources', 'sourceState'];
const entryKeys = {
  turn: ['id', ...entryFields],
  decision: ['id', 'mutationId', 'kind', ...entryFields],
};

function checkEntry(entry: unknown, kind: keyof typeof entryKeys, platform: string) {
  if (
    !exact(entry, entryKeys[kind]) ||
    !isId(entry.id) ||
    !exact(entry.report, bindingKeys) ||
    !matchesBinding(entry.report, platform) ||
    !validHistorySources(entry.sources, platform) ||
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
  const platform = context.report.platform;

  if (
    !['linux/amd64', 'source'].includes(platform) ||
    !exact(context, ['version', 'report', 'history', 'question', 'omission']) ||
    context.version !== HISTORY.version ||
    !validHistoryHeader(history) ||
    !validOmission(omission, context.report)
  ) {
    return fail();
  }

  cleanQuestion(context.question);
  for (const turn of history.userTurns) {
    checkEntry(turn, 'turn', platform);
  }
  for (const decision of history.decisions) {
    checkEntry(decision, 'decision', platform);
  }
  for (const entry of history.optionalExplanations) {
    if (!exact(entry, ['id', 'text', 'kind']) || !isId(entry.id) || entry.kind !== 'hypothesis') {
      return fail();
    }

    cleanText(entry.text, HISTORY.replyBytes);
  }
}

type Preparation =
  | { operation: 'summary'; report: ReportContext; correction: boolean }
  | { operation: 'chat'; context: HistoryContext };

// Inputs MUST come from the authorized ReportReader/selected history pipeline.
// These structural checks do not establish ownership or reconstruct scanner provenance.
// No raw messages/schema/model/prompt argument is accepted at preparation time.
export function prepareModuleApiSummary(report: ReportContext, policy: ModuleApiPolicy): ModuleApiPrepared {
  return prepare({ operation: 'summary', report, correction: false }, policy);
}

export function prepareModuleApiSummaryCorrection(
  report: ReportContext,
  policy: ModuleApiPolicy,
): ModuleApiPrepared {
  return prepare({ operation: 'summary', report, correction: true }, policy);
}

export function prepareModuleApiChat(context: HistoryContext, policy: ModuleApiPolicy): ModuleApiPrepared {
  return prepare({ operation: 'chat', context }, policy);
}

function chatHasCitedIdentities(report: ReportContext) {
  return (
    report.sourceSelection === 'all' ||
    (report.profile === PUBLIC_IMAGE_PROFILE &&
      report.findings.some((row) => row.check === 'vuln' && typeof row.packageName === 'string'))
  );
}

function isSourceChat(
  report: ReportContext,
): report is ReportContext & { scope: typeof GITHUB_SCAN_SCOPE; sourceSelection: 'all' } {
  return report.scope === GITHUB_SCAN_SCOPE && report.sourceSelection === 'all';
}

function checkReport(report: ReportContext, input: Preparation, policy: ModuleApiPolicy) {
  if (report.scope === GITHUB_SCAN_SCOPE) {
    const allowed =
      input.operation === 'chat'
        ? report.sourceSelection === 'all'
        : !input.correction && policy.model === 'gpt-6-luna';

    if (!allowed || !validGitHubSummaryInput(report)) {
      return fail();
    }

    return;
  }

  if (report.scope !== undefined) {
    return fail();
  }

  checkImageReport(report, policy);
}

function summaryPrompt(report: ReportContext, system: string, correction: boolean) {
  if (correction) {
    system += `\n\n${MODULEAPI_SUMMARY_CORRECTION.instruction}`;
  }

  if (report.scope !== undefined) {
    const instruction =
      report.sourceSelection === 'all' ? GITHUB_FULL_SUMMARY_INSTRUCTION : GITHUB_SUMMARY_INSTRUCTION;

    return `${system}\n\n${instruction}`;
  }

  return system;
}

function checkedContent(input: Preparation, policy: ModuleApiPolicy, prompts: ModuleApiPrompts) {
  if (input.operation === 'chat') {
    const content = snapshot(input.context, policy.requestBytes);
    const report = content.report;
    const sourceChat = isSourceChat(report);
    checkReport(report, input, policy);

    if (!chatReportSourcesFit(report, MAX_CHAT_CITATIONS)) {
      return fail();
    }

    checkHistory(content);
    // Source chat uses its own cited-finding instructions, independent of the image prompt.
    const system = sourceChat ? GITHUB_FULL_CHAT_INSTRUCTION : prompts.chat;

    return { operation: input.operation, report, content, system } as const;
  }

  const report = snapshot(input.report, policy.requestBytes);
  checkReport(report, input, policy);

  if (
    report.profile === undefined &&
    report.sourceSelection !== 'all' &&
    report.findings.length !== report.findingCount
  ) {
    return fail();
  }

  const system = summaryPrompt(report, prompts.summary, input.correction);

  return { operation: input.operation, report, content: report, system } as const;
}

function requestBody(payload: ReturnType<typeof checkedContent>, policy: ModuleApiPolicy) {
  const { operation, report, content, system } = payload;

  return JSON.stringify({
    model: policy.model,
    max_completion_tokens: policy.outputTokens,
    reasoning_effort: 'none',
    n: 1,
    stream: false,
    store: false,
    service_tier: 'default',
    response_format: moduleApiResponseFormat(operation, chatHasCitedIdentities(report), report),
    messages: [
      { role: 'system', content: system },
      {
        role: 'user',
        content: JSON.stringify(operation === 'chat' ? moduleApiHistoryWire(content) : content),
      },
    ],
  });
}

function registerRequest(
  operation: ModuleApiOperation,
  body: string,
  policy: ModuleApiPolicy,
  report: ReportContext,
): ModuleApiPrepared {
  const bytes = Buffer.byteLength(body);

  if (bytes > policy.requestBytes) {
    return fail();
  }

  // The token reserve includes framing; the hash covers only the serialized body.
  const reserve = moduleApiReserve(bytes + 1024, policy);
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

function prepare(input: Preparation, policy: ModuleApiPolicy): ModuleApiPrepared {
  const prompts = checkedModuleApiPolicy(policy);
  try {
    const payload = checkedContent(input, policy, prompts);
    const body = requestBody(payload, policy);

    return registerRequest(payload.operation, body, policy, payload.report);
  } catch {
    return fail();
  }
}

function preparedReport(request: ModuleApiPrepared, policy: ModuleApiPolicy) {
  checkedModuleApiPolicy(policy);
  const origin = prepared.get(request);

  if (!origin || origin.policy !== policy) {
    return fail();
  }

  return origin.report;
}

export function checkedModuleApiPrepared(request: ModuleApiPrepared, policy: ModuleApiPolicy): void {
  preparedReport(request, policy);
}

function overstatesFileCoverage(text: string) {
  const plain = text.toLowerCase().replace(/[*_`]/g, '').replace(/\s+/g, ' ');

  return /(?:^|[.!;:]\s*)(?:проверка [а-яё ]{0,55}?(?<!не )(?:выполнена|завершена|проведена) полностью|(?:все файлы (?:архива |репозитория )?(?:проверены|проанализированы)|(?:проверены|проанализированы) все файлы))(?:[.,!;]|$)/u.test(
    plain,
  );
}

const candidateKeys = ['text', 'citations'];
const chatReplyKeys = [...bindingKeys, ...candidateKeys];

function checkChatLength(text: string) {
  if ([...text].length > MODULEAPI_CHAT_TEXT_LIMIT) {
    return invalidChatReply('chat_text_length');
  }
}

function checkCandidateWire(value: unknown): asserts value is { text: string; citations: string[] } {
  // Preserve the wire-cap pass before shared safety/grounding/language passes.
  // Name only the failed predicate, never a field value or an answer fragment.
  if (!exact(value, chatReplyKeys)) {
    return invalidChatReply('chat_shape');
  }

  if (typeof value.text !== 'string') {
    return invalidChatReply('chat_text');
  }

  checkChatLength(value.text);

  if (!Array.isArray(value.citations) || value.citations.some((id) => typeof id !== 'string')) {
    return invalidChatReply('chat_citation_type');
  }

  if (value.citations.length < 1 || value.citations.length > MAX_CHAT_CITATIONS) {
    return invalidChatReply('chat_citation_count');
  }
}

function validateCandidate(value: unknown, report: ReportContext) {
  checkCandidateWire(value);
  const reply = validateChatReply(value, report, true);
  const sourceChat = isSourceChat(report);

  // Shared localization can change the length of the returned text.
  checkChatLength(reply.text);
  const wireText = value.text;
  const citedIdentities = chatHasCitedIdentities(report);

  if (
    !moduleApiChatNarrative(wireText, citedIdentities) ||
    /\[[^\x5D\n]*\]\s*[(\x5B]|```|(?:^|[\s:])(?:запустите|выполните|введите)\s+[`«"“]*[@A-Za-z]/iu.test(
      value.text,
    ) ||
    (sourceChat
      ? report.omittedFiles && overstatesFileCoverage(reply.text)
      : unsupportedModuleApiDockerClaim(reply.text, report))
  ) {
    return invalidChatReply('chat_narrative');
  }

  if (!sourceChat && citedIdentities) {
    // Shared public validation protects tokens and labels. This stricter wire
    // permits only exact identities and version roles from cited rows, never
    // coverage numbers, CVSS or acronym-shaped untranslated prose.
    const prose = withoutSourceIdentities(
      reply.text,
      reply.sources.map((source) => source.finding),
      true,
    );

    if (/\p{N}/u.test(prose) || !russianHumanText(prose, '')) {
      return invalidChatReply('chat_narrative');
    }
  }

  return reply;
}

function checkPairMember(candidate: unknown, binding: Record<string, unknown>, report: ReportContext) {
  try {
    if (!exact(candidate, candidateKeys)) {
      return invalidChatReply('chat_shape');
    }

    const value = { ...binding, text: candidate.text, citations: candidate.citations };

    return { reply: validateCandidate(value, report) };
  } catch (error) {
    const phase = diagnostic(error)?.phase;

    if (phase !== 'content' && phase !== 'grounding' && phase !== 'language') {
      throw error;
    }

    return { error };
  }
}

function selectChatReply(value: unknown, report: ReportContext) {
  // A provider returning the original single-answer format must still pass
  // every local check. Never interpret a broken pair as a single answer.
  if (!object(value) || !Object.hasOwn(value, 'candidates')) {
    return validateCandidate(value, report);
  }

  if (
    !exact(value, [...bindingKeys, 'candidates']) ||
    !Array.isArray(value.candidates) ||
    value.candidates.length !== 2
  ) {
    return invalidChatReply('chat_shape');
  }

  // Check both alternatives, even if the first is valid: unexpected errors must propagate.
  const { candidates, ...binding } = value;
  const checked = candidates.map((candidate) => checkPairMember(candidate, binding, report));
  const accepted = checked[0].reply ?? checked[1].reply;

  if (!accepted) {
    throw checked[0].error;
  }

  return accepted;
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
  // Keep all shared safety/grounding checks; additionally enforce the strict wire
  // alphabet locally. Never strip, transliterate or otherwise repair model text.
  const texts = reply.hypotheses.map((item) => item.text);

  if (texts.some((text) => !moduleApiNarrative(text))) {
    return invalidReply();
  }

  return reply;
}

export function validateModuleApiPreparedReply(
  request: ModuleApiPrepared,
  policy: ModuleApiPolicy,
  value: unknown,
) {
  const report = preparedReport(request, policy);

  return request.operation === 'chat'
    ? { operation: 'chat' as const, value: selectChatReply(value, report) }
    : { operation: 'summary' as const, value: validateSummary(value, report) };
}
