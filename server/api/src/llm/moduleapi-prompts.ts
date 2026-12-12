import { IMAGE_CHAT_INSTRUCTIONS } from './image-chat-prompts.js';
import { OPENAI_PROMPTS } from './openai-prompts.js';

const dockerChat = [
  IMAGE_CHAT_INSTRUCTIONS,
  'If present, resolve history sourceIds exactly through history.sourceCatalog records {id,source}; keep sourceState and bindings.',
  'In text use only А-Я а-я Ё ё, spaces, . , ; : ! ? « » — – -, newline and Markdown # * _ backticks. Use at least three Russian letters; plain text by default.',
  'Point to source cards for exact names, identifiers and numbers only if asked. Never write or transliterate them. Say «с правами суперпользователя» for root.',
  'The UI adds sources. Put IDs in citations ONLY. End text before any footer, source label, link, code or severity recap.',
].join(' ');

// Fixed server-authored correction only: never interpolate a rejected model reply.
export const MODULEAPI_SUMMARY_CORRECTION = Object.freeze({
  phase: 'content', reason: 'invalid_json', maxAdditionalAttempts: 1, rejectedOutput: 'excluded',
  instruction: 'The previous summary could not be parsed as JSON. Generate a fresh summary from the original report below. Return exactly one complete JSON object matching the strict response schema, with no Markdown fences, commentary, prefixes or trailing text. Preserve the exact report bindings and finding citations. All original evidence, grounding, Russian-language and safety constraints still apply. Do not reconstruct or quote the rejected response.',
});

export const MODULEAPI_PROMPTS = Object.freeze({
  summary: OPENAI_PROMPTS.summary,
  chat: dockerChat,
});
