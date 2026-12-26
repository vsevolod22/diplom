import { PUBLIC_IMAGE_PROFILE } from '../oci/public-image-policy.js';
import type { ReportContext } from './report-contract.js';
import type { HistoryContext } from './history-context.js';
import { chatReportSourcesFit, validateChatReply } from './history-contract.js';
import { exact, invalidChatReply, object } from './response.js';
import {
  checkedModuleApiPolicy,
  moduleApiConfigurationError,
  type ModuleApiPolicy,
  type ModuleApiPrompts,
} from './moduleapi-policy.js';
import { moduleApiReserve } from './moduleapi-usage.js';
import { createPreparedRegistry, type PaidPreparedRequest } from './paid-prepared-request.js';
import {
  checkHistory,
  checkImageReport,
  MAX_CHAT_CITATIONS,
  REPORT_BINDING_KEYS,
  snapshot,
} from './paid-request-input.js';
import { checkChatWire, validateSummary } from './paid-reply.js';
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
export type ModuleApiPrepared = PaidPreparedRequest;
const fail = (): never => {
  throw moduleApiConfigurationError();
};
const { registerRequest, preparedReport } = createPreparedRegistry(
  checkedModuleApiPolicy,
  moduleApiReserve,
  fail,
);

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

  checkImageReport(report, policy.findings, fail);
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
    const content = snapshot(input.context, policy.requestBytes, fail);
    const report = content.report;
    const sourceChat = isSourceChat(report);
    checkReport(report, input, policy);

    if (!chatReportSourcesFit(report, MAX_CHAT_CITATIONS)) {
      return fail();
    }

    checkHistory(content, report.platform, fail);
    // Source chat uses its own cited-finding instructions, independent of the image prompt.
    const system = sourceChat ? GITHUB_FULL_CHAT_INSTRUCTION : prompts.chat;

    return { operation: input.operation, report, content, system } as const;
  }

  const report = snapshot(input.report, policy.requestBytes, fail);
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

function validateCandidate(value: unknown, report: ReportContext) {
  checkChatWire(value, MODULEAPI_CHAT_TEXT_LIMIT);
  const reply = validateChatReply(value, report, true);
  const sourceChat = isSourceChat(report);

  // Shared localization can change the length of the returned text.
  if ([...reply.text].length > MODULEAPI_CHAT_TEXT_LIMIT) {
    return invalidChatReply('chat_text_length');
  }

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
    !exact(value, [...REPORT_BINDING_KEYS, 'candidates']) ||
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
