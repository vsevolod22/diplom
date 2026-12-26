import { openAiNarrative } from './openai-response-contract.js';
import { MAX_CHAT_CITATIONS, REPORT_BINDING_KEYS } from './paid-request-input.js';
import type { ReportContext } from './report-contract.js';
import { exact, invalidChatReply, invalidReply, object, validateReply } from './response.js';

const chatReplyKeys = [...REPORT_BINDING_KEYS, 'text', 'citations'];

// Report only the first failed wire predicate, before any text is localized or grounded.
export function checkChatWire(
  value: unknown,
  textLimit: number,
): asserts value is { text: string; citations: string[] } {
  if (!exact(value, chatReplyKeys)) {
    return invalidChatReply('chat_shape');
  }

  if (typeof value.text !== 'string') {
    return invalidChatReply('chat_text');
  }

  if ([...value.text].length > textLimit) {
    return invalidChatReply('chat_text_length');
  }

  if (!Array.isArray(value.citations) || value.citations.some((id) => typeof id !== 'string')) {
    return invalidChatReply('chat_citation_type');
  }

  if (value.citations.length < 1 || value.citations.length > MAX_CHAT_CITATIONS) {
    return invalidChatReply('chat_citation_count');
  }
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

export function validateSummary(value: unknown, report: ReportContext) {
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
  // Both paid schemas use the same summary alphabet. Each chat schema has its own rules.
  const texts = reply.hypotheses.map((item) => item.text);

  if (texts.some((text) => !openAiNarrative(text))) {
    return invalidReply();
  }

  return reply;
}
