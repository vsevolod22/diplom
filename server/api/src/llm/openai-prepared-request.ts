import type { ReportContext } from './report-contract.js';
import type { HistoryContext } from './history-context.js';
import { chatReportSourcesFit, validateChatReply } from './history-contract.js';
import { invalidChatReply } from './response.js';
import {
  checkedOpenAiPolicy,
  openAiConfigurationError,
  type OpenAiPolicy,
  type OpenAiPrompts,
} from './openai-policy.js';
import { openAiReserve } from './openai-usage.js';
import { createPreparedRegistry, type PaidPreparedRequest } from './paid-prepared-request.js';
import { openAiNarrative, openAiResponseFormat, type OpenAiOperation } from './openai-response-contract.js';
import { checkHistory, checkImageReport, MAX_CHAT_CITATIONS, snapshot } from './paid-request-input.js';
import { checkChatWire, validateSummary } from './paid-reply.js';

export type { OpenAiOperation } from './openai-response-contract.js';
export type OpenAiPrepared = PaidPreparedRequest;
const fail = (): never => {
  throw openAiConfigurationError();
};
const { registerRequest, preparedReport } = createPreparedRegistry(checkedOpenAiPolicy, openAiReserve, fail);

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
    const content = snapshot(input.context, policy.requestBytes, fail);
    const report = content.report;
    checkImageReport(report, policy.findings, fail);

    if (!chatReportSourcesFit(report, MAX_CHAT_CITATIONS)) {
      return fail();
    }

    checkHistory(content, 'linux/amd64', fail);

    return { report, content };
  }

  const report = snapshot(input.report, policy.requestBytes, fail);
  checkImageReport(report, policy.findings, fail);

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

export function checkedOpenAiPrepared(request: OpenAiPrepared, policy: OpenAiPolicy): void {
  preparedReport(request, policy);
}

function validateChat(value: unknown, report: ReportContext) {
  checkChatWire(value, 600);
  const reply = validateChatReply(value, report, true);

  if (!openAiNarrative(reply.text)) {
    return invalidChatReply('chat_narrative');
  }

  return reply;
}

export function validateOpenAiPreparedReply(request: OpenAiPrepared, policy: OpenAiPolicy, value: unknown) {
  const report = preparedReport(request, policy);

  return request.operation === 'chat'
    ? { operation: 'chat' as const, value: validateChat(value, report) }
    : { operation: 'summary' as const, value: validateSummary(value, report) };
}
