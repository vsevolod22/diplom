import { COMMENT_QUOTE_TAG } from '../constants/chat.constants';
import type { CommentDTO, MeetingCommentQuote, MeetingCommentQuoteSourceTab } from '../types/chat.types';

const normalizeText = (value?: string | null) => {
  if (typeof value !== 'string') {
    return '';
  }
  const withBreaks = value
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<\/div>/gi, '\n');
  const withoutTags = withBreaks.replace(/<[^>]+>/g, ' ');
  return withoutTags
    .replace(/\u00A0/g, ' ')
    .replace(/\s+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
};

const isQuoteSourceTab = (value: string | null): value is MeetingCommentQuoteSourceTab => {
  return value === 'summary' || value === 'todo' || value === 'transcript';
};

const parseQuoteAttributes = (attributes: string | null | undefined) => {
  if (!attributes) {
    return { tab: null, blockId: null };
  }
  const attrMap = new Map<string, string>();
  const attrRegex = /([\w-]+)="([^"]*)"/g;
  let match: RegExpExecArray | null = null;
  while ((match = attrRegex.exec(attributes)) !== null) {
    attrMap.set(match[1], match[2]);
  }
  return {
    tab: attrMap.get('data-source-tab') ?? null,
    blockId: attrMap.get('data-source-block-id') ?? null,
  };
};

const buildQuoteFromText = (
  text: string,
  sourceInfo?: { tab: string | null; blockId: string | null },
): MeetingCommentQuote | undefined => {
  const normalizedText = normalizeText(text);
  if (!normalizedText) {
    return undefined;
  }
  const tab = sourceInfo?.tab && isQuoteSourceTab(sourceInfo.tab) ? sourceInfo.tab : undefined;
  const blockId = sourceInfo?.blockId ?? null;
  return tab ? { text: normalizedText, source: { tab, blockId } } : { text: normalizedText };
};

export const parseCommentHtml = (
  html?: string | null,
): { text: string; quoteFromHtml?: MeetingCommentQuote } => {
  if (typeof html !== 'string' || !html.trim()) {
    return { text: normalizeText(html) };
  }

  const quoteSelector = COMMENT_QUOTE_TAG;

  if (typeof window !== 'undefined' && typeof DOMParser !== 'undefined') {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(html, 'text/html');
      const quoteElement = doc.querySelector(quoteSelector);
      let quoteFromHtml: MeetingCommentQuote | undefined;
      if (quoteElement) {
        const sourceInfo = {
          tab: quoteElement.getAttribute('data-source-tab'),
          blockId: quoteElement.getAttribute('data-source-block-id'),
        };
        quoteFromHtml = buildQuoteFromText(quoteElement.textContent ?? '', sourceInfo);
        quoteElement.remove();
      }
      const remainingHtml = doc.body.innerHTML;
      const text = normalizeText(remainingHtml);
      return {
        text,
        quoteFromHtml,
      };
    } catch (error) {
      console.warn('Failed to parse comment HTML', error);
    }
  }

  const regex = new RegExp(`<${quoteSelector}([^>]*)>([\\s\\S]*?)<\\/${quoteSelector}>`, 'i');
  const match = html.match(regex);
  let quoteFromHtml: MeetingCommentQuote | undefined;
  let remainder = html;
  if (match) {
    const [, rawAttrs = '', quoteContent = ''] = match;
    const attrs = parseQuoteAttributes(rawAttrs);
    quoteFromHtml = buildQuoteFromText(quoteContent, attrs);
    remainder = html.replace(regex, '');
  }
  return {
    text: normalizeText(remainder),
    quoteFromHtml,
  };
};

const normalizeBlockId = (value?: string | null) => {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
};

export const normalizeCommentQuote = (quote?: MeetingCommentQuote | null): MeetingCommentQuote | undefined => {
  if (!quote) {
    return undefined;
  }
  const text = normalizeText(quote.text);
  if (!text) {
    return undefined;
  }

  const source = quote.source?.tab
    ? {
        tab: quote.source.tab,
        blockId: normalizeBlockId(quote.source.blockId ?? null),
      }
    : undefined;

  return source ? { text, source } : { text };
};

const mapDtoQuote = (dto: CommentDTO): MeetingCommentQuote | undefined => {
  const text = normalizeText(dto.quote_text);
  if (!text) {
    return undefined;
  }
  const source = dto.quote_source_tab
    ? {
        tab: dto.quote_source_tab,
        blockId: normalizeBlockId(dto.quote_source_block_id ?? null),
      }
    : undefined;
  return source ? { text, source } : { text };
};

export const resolveCommentQuoteFromDto = (dto: CommentDTO, quoteFromHtml?: MeetingCommentQuote) =>
  quoteFromHtml ?? mapDtoQuote(dto);

export const mapQuoteToPayloadFields = (quote?: MeetingCommentQuote | null) => {
  const normalized = normalizeCommentQuote(quote);
  if (!normalized) {
    return null;
  }

  return {
    quote: normalized,
    payload: {
      quote_text: normalized.text,
      quote_source_tab: normalized.source?.tab ?? null,
      quote_source_block_id: normalized.source?.blockId ?? null,
    },
  };
};
