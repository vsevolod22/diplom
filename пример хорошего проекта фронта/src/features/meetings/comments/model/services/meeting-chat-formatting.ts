import { COMMENT_QUOTE_TAG } from '../constants/chat.constants';
import { type MeetingCommentQuote } from '../types/chat.types';

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const formatCommentBodyToHtml = (text: string) => {
  const trimmed = text.trim();
  if (!trimmed) {
    return '<p></p>';
  }

  return trimmed
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => `<p>${escapeHtml(block).replace(/\n/g, '<br />')}</p>`)
    .join('');
};

export const buildCommentHtmlPayload = (text: string, quote?: MeetingCommentQuote | null) => {
  const body = formatCommentBodyToHtml(text);
  if (!quote) {
    return body;
  }

  const attrs = [
    quote.source?.tab ? `data-source-tab="${quote.source.tab}"` : '',
    quote.source?.blockId ? `data-source-block-id="${quote.source.blockId}"` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const quoteTag = `<${COMMENT_QUOTE_TAG}${attrs ? ` ${attrs}` : ''}>${escapeHtml(quote.text)}</${COMMENT_QUOTE_TAG}>`;
  return `${quoteTag}\n${body}`;
};
