import { openAiResponseFormat, type OpenAiOperation } from './openai-response-contract.js';

// Markdown layout is permitted, not a new channel for ungrounded identifiers,
// numbers, URLs or commands. Exact technical facts stay in verified source cards.
export const MODULEAPI_CHAT_PATTERN = '^[А-Яа-яЁё .,;:!?«»—–#*_`\\n-]+$';
// Source-report chat is allowed to repeat exact identifiers from cited findings.
// This is still a finite alphabet: controls, HTML angle brackets, URLs and
// command-shaped text are rejected by the shared cleanText/grounding checks.
export const MODULEAPI_SOURCE_CHAT_PATTERN =
  '^[\\p{L}\\p{N} .,;:!?«»—–\\-#*_`\\n@/+~^%()[\\]{}=&$]+$';
const markdownNarrative = new RegExp(MODULEAPI_CHAT_PATTERN, 'u');
const sourceMarkdownNarrative = new RegExp(MODULEAPI_SOURCE_CHAT_PATTERN, 'u');
export function moduleApiChatNarrative(value: string, sourceChat = false): boolean {
  const pattern = sourceChat ? sourceMarkdownNarrative : markdownNarrative;
  return pattern.exec(value)?.[0] === value && (value.match(/[А-Яа-яЁё]/gu)?.length ?? 0) >= 3;
}
export function moduleApiResponseFormat(operation: OpenAiOperation, sourceChat = false) {
  const format = openAiResponseFormat(operation);
  if (operation === 'summary') return format;
  return { ...format, json_schema: { ...format.json_schema, schema: {
    ...format.json_schema.schema,
    properties: { ...format.json_schema.schema.properties,
      text: { type: 'string', pattern: sourceChat ? MODULEAPI_SOURCE_CHAT_PATTERN : MODULEAPI_CHAT_PATTERN,
        maxLength: 600 },
    },
  } } };
}
