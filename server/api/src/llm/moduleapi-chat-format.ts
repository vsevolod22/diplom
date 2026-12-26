import { openAiResponseFormat, type OpenAiOperation } from './openai-response-contract.js';
import type { ReportContext } from './report-contract.js';

// Use explicit Cyrillic/ASCII ranges and hex punctuation escapes. The schema
// also runs outside JS: no Unicode property classes or nested-set punctuation.
const prose = 'А-Яа-яЁё .,;:!?«»“”„"—–‑→#*_`\\n\\x28\\x29\\x2D';
export const MODULEAPI_CHAT_PATTERN = `^[${prose}]+$`;
// Generate prose only. The UI renders package names, identifiers and versions
// directly from citations, never by asking the model to transcribe a table.
export const MODULEAPI_SOURCE_CHAT_PATTERN = '^[А-Яа-яЁё .,;:!?«»“”„"—–‑\\n\\x28\\x29\\x2D]+$';
// Providers may still emit inline identities. Accept these only after the
// independent local binding, version-role and language checks.
const inlineIdentityPattern = `^[${prose}A-Za-z0-9@+~\\x2F\\x5B\\x5D]+$`;
export const MODULEAPI_CHAT_TEXT_LIMIT = 600;
const markdownNarrative = new RegExp(MODULEAPI_CHAT_PATTERN, 'u');
const sourceMarkdownNarrative = new RegExp(inlineIdentityPattern, 'u');
export function moduleApiChatNarrative(value: string, citedIdentities = false): boolean {
  const pattern = citedIdentities ? sourceMarkdownNarrative : markdownNarrative;

  return pattern.exec(value)?.[0] === value && (value.match(/[А-Яа-яЁё]/gu)?.length ?? 0) >= 3;
}
export function moduleApiResponseFormat(
  operation: OpenAiOperation,
  citedIdentities = false,
  report?: ReportContext,
) {
  const format = openAiResponseFormat(operation);

  if (operation === 'summary') {
    return format;
  }

  // Constrain copying at generation time, especially on follow-ups where the
  // history may contain another report. Still verify every field locally.
  const field = (value?: string) =>
    value === undefined ? { type: 'string' } : { type: 'string', enum: [value] };
  const ids = report?.findings.map((f) => f.findingId);
  const answer = {
    citations: {
      type: 'array',
      minItems: 1,
      maxItems: Math.min(3, ids?.length ?? 3),
      items: ids && ids.length <= 200 ? { type: 'string', enum: ids } : field(),
    },
    text: {
      type: 'string',
      pattern: citedIdentities ? MODULEAPI_SOURCE_CHAT_PATTERN : MODULEAPI_CHAT_PATTERN,
      maxLength: MODULEAPI_CHAT_TEXT_LIMIT,
    },
  };
  // One provider choice/receipt. Share the immutable report binding and the
  // finding enum, but require a separate set of citations for each candidate.
  const properties = {
    scanId: field(report?.scanId),
    digest: field(report?.digest),
    platform: field(report?.platform),
    reportVersion: field(report?.reportVersion),
    candidates: {
      type: 'array',
      minItems: 2,
      maxItems: 2,
      items: {
        type: 'object',
        additionalProperties: false,
        properties: answer,
        required: Object.keys(answer),
      },
    },
  };

  return {
    ...format,
    json_schema: {
      ...format.json_schema,
      schema: {
        ...format.json_schema.schema,
        properties,
        required: Object.keys(properties),
      },
    },
  };
}
