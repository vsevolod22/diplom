import type { Block, PartialBlock } from '@blocknote/core';
import { isRecord } from '@/shared/utils';

type BlockRecord = {
  id?: unknown;
  type?: unknown;
  props?: unknown;
  content?: unknown;
  children?: unknown;
};

const isBlockRecord = (value: unknown): value is BlockRecord =>
  isRecord(value) && typeof value.type === 'string';

const normalizeBlock = (value: BlockRecord): PartialBlock =>
  ({
    ...value,
    ...(Array.isArray(value.children)
      ? {
          children: value.children.filter(isBlockRecord).map((child) => normalizeBlock(child)),
        }
      : {}),
  }) as PartialBlock;

const inlineTextFromContent = (content?: unknown): string => {
  if (typeof content === 'string') {
    return content.replace(/\s+/g, ' ').trim();
  }

  if (!Array.isArray(content)) {
    return '';
  }

  return content
    .map((node) => {
      if (typeof node === 'string') {
        return node;
      }

      if (node && typeof (node as { text?: unknown }).text === 'string') {
        return (node as { text: string }).text;
      }

      if (node && typeof node === 'object' && 'content' in node) {
        return inlineTextFromContent((node as { content?: unknown }).content);
      }

      return '';
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
};

const tableTextFromContent = (content?: unknown): string => {
  if (!isRecord(content) || !Array.isArray(content.rows)) {
    return '';
  }

  return content.rows
    .map((row) => {
      if (!isRecord(row) || !Array.isArray(row.cells)) {
        return '';
      }

      return row.cells
        .map((cell) => (isRecord(cell) ? inlineTextFromContent(cell.content) : ''))
        .filter(Boolean)
        .join('\t');
    })
    .filter(Boolean)
    .join('\n');
};

const blockToPlainText = (block: PartialBlock): string => {
  const selfText = tableTextFromContent(block.content) || inlineTextFromContent(block.content);
  const childText = Array.isArray(block.children)
    ? block.children
        .map((child) => blockToPlainText(child))
        .filter(Boolean)
        .join('\n')
    : '';

  return [selfText, childText].filter(Boolean).join('\n').trim();
};

export const stringifyMeetingSummaryContainBlocks = (blocks: Block[] | PartialBlock[]): string =>
  JSON.stringify(blocks);

export const getMeetingSummaryBlocksPlainText = (blocks: Block[] | PartialBlock[]): string =>
  blocks
    .map((block) => blockToPlainText(block))
    .filter(Boolean)
    .join('\n\n')
    .trim();

export const parseMeetingSummaryContainBlocks = (contain?: string | null): PartialBlock[] | null => {
  if (typeof contain !== 'string') {
    return null;
  }

  const normalizedContain = contain.trim();
  if (!normalizedContain || !['[', '{'].includes(normalizedContain[0] ?? '')) {
    return null;
  }

  try {
    const parsed = JSON.parse(normalizedContain) as unknown;
    if (Array.isArray(parsed)) {
      const blocks = parsed.filter(isBlockRecord).map((block) => normalizeBlock(block));
      return blocks.length > 0 ? blocks : null;
    }

    if (isBlockRecord(parsed)) {
      return [normalizeBlock(parsed)];
    }
  } catch {
    return null;
  }

  return null;
};

export const normalizeMeetingSummaryContainSnapshot = (contain?: string | null): string | null => {
  const blocks = parseMeetingSummaryContainBlocks(contain);
  if (blocks) {
    return JSON.stringify(blocks);
  }

  const plainText = (contain ?? '').replace(/^\n+/, '').trim();
  return plainText || null;
};

export const getMeetingSummaryContainPlainText = (contain?: string | null): string => {
  const blocks = parseMeetingSummaryContainBlocks(contain);
  if (blocks) {
    return getMeetingSummaryBlocksPlainText(blocks);
  }

  return (contain ?? '').replace(/^\n+/, '').trim();
};
