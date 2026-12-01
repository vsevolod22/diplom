import { zodResolver } from '@hookform/resolvers/zod';
import type { Block, PartialBlock } from '@blocknote/core';
import type { Resolver } from 'react-hook-form';
import { z } from 'zod';

import type {
  MeetingSummaryPayload,
  MeetingSummaryResponse,
  MeetingTranscriptChunk,
} from '@/features/meetings/core';
import {
  getMeetingSummaryBlocksPlainText,
  parseMeetingSummaryContainBlocks,
  stringifyMeetingSummaryContainBlocks,
} from '@/features/meetings/core';
import { summaryTodoSchema, todoPrioritySchema } from '@/features/meetings/todo';

export const editReviewFormSchema = z.object({
  to_do: z.array(summaryTodoSchema).default([]),
});

export type EditReviewFormValues = z.infer<typeof editReviewFormSchema>;

export const defaultEditReviewFormValues: EditReviewFormValues = {
  to_do: [],
};

export const editReviewFormResolver = zodResolver(editReviewFormSchema) as Resolver<EditReviewFormValues>;

export const isPriority = (value: unknown): value is EditReviewFormValues['to_do'][number]['priority'] =>
  todoPrioritySchema.safeParse(value).success;

export const normalizeTodos = (todos?: MeetingSummaryResponse['to_do']) => {
  if (!Array.isArray(todos)) {
    return [];
  }

  return todos.map((todo) => ({
    todo_id: typeof todo?.id === 'string' && todo.id.trim() ? todo.id.trim() : undefined,
    content: (todo?.content ?? '').trim(),
    due: todo?.due ?? null,
    priority: isPriority(todo?.priority) ? (todo?.priority ?? 'medium') : 'medium',
    tags: Array.isArray(todo?.tags)
      ? todo.tags
          .map((tag) => (typeof tag === 'string' ? tag.trim() : ''))
          .filter((tag): tag is string => Boolean(tag))
      : [],
    assignee_ids: Array.isArray(todo?.assignee_ids)
      ? todo.assignee_ids
          .map((id) => (typeof id === 'string' ? id.trim() : ''))
          .filter((id): id is string => Boolean(id))
      : [],
    assignee_users: Array.isArray(todo?.assignee_users)
      ? todo.assignee_users
          .map((user) => ({
            id: user?.id ?? undefined,
            full_name: user?.full_name ?? null,
            email: user?.email ?? null,
          }))
          .filter((user) => Boolean(user.id || user.full_name || user.email))
      : [],
  }));
};

export const mapResponseToFormValues = (response?: MeetingSummaryResponse | null): EditReviewFormValues => ({
  to_do: normalizeTodos(response?.to_do),
});

type SummaryBlockType = 'paragraph' | 'heading' | 'bulletListItem';

const textBlock = (type: SummaryBlockType, text: string, props?: Record<string, unknown>): PartialBlock => ({
  type,
  ...(props ? { props } : {}),
  content: text,
});

const EMPTY_SUMMARY_BLOCKS: PartialBlock[] = [textBlock('paragraph', '')];

const markdownLineToHeadingLevel = (rawLevel: number) => {
  if (rawLevel <= 1) return 1;
  if (rawLevel === 2) return 2;
  return 3;
};

const markdownToBlocks = (markdown?: string | null): PartialBlock[] => {
  if (!markdown) {
    return [];
  }

  const blocks: PartialBlock[] = [];
  const lines = markdown.replace(/\r/g, '').split('\n');
  let listItems: string[] = [];

  const flushList = () => {
    if (!listItems.length) {
      return;
    }
    listItems.forEach((item) => blocks.push(textBlock('bulletListItem', item)));
    listItems = [];
  };

  lines.forEach((rawLine) => {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      return;
    }

    const headingMatch = line.match(/^(#{1,6})\s+(.*)$/);
    if (headingMatch) {
      flushList();
      const level = markdownLineToHeadingLevel(headingMatch[1].length);
      blocks.push(textBlock('heading', headingMatch[2].trim(), { level }));
      return;
    }

    if (/^[-*+]\s+/.test(line)) {
      listItems.push(line.replace(/^[-*+]\s+/, '').trim());
      return;
    }

    flushList();
    blocks.push(textBlock('paragraph', line));
  });

  flushList();
  return blocks;
};

export const blocksFromSummary = (response?: MeetingSummaryResponse | null): PartialBlock[] => {
  if (!response) {
    return EMPTY_SUMMARY_BLOCKS;
  }

  const blocks: PartialBlock[] = [];
  const containBlocks = parseMeetingSummaryContainBlocks(response.contain);
  if (containBlocks?.length) {
    return containBlocks;
  } else {
    const containText = (response.contain ?? '').replace(/^\n+/, '');
    if (containText.trim()) {
      containText.split(/\n+/).forEach((paragraph) => {
        if (paragraph.trim()) {
          blocks.push(textBlock('paragraph', paragraph));
        }
      });
    } else {
      blocks.push(textBlock('paragraph', ''));
    }
  }

  blocks.push(...markdownToBlocks(response.summary));
  return blocks.length > 0 ? blocks : EMPTY_SUMMARY_BLOCKS;
};

export const extractSummaryFromBlocks = (
  blocks: Block[],
): Pick<MeetingSummaryPayload, 'contain' | 'summary'> => {
  const normalizedContain = blocks.length > 0 ? stringifyMeetingSummaryContainBlocks(blocks) : null;
  const summaryText = getMeetingSummaryBlocksPlainText(blocks);

  return {
    contain: normalizedContain,
    summary: summaryText || null,
  };
};

export const buildSummaryPayload = (
  values: EditReviewFormValues,
  blocks: Block[],
  transcript: MeetingTranscriptChunk[] | null,
): MeetingSummaryPayload => {
  const todos = Array.isArray(values.to_do) ? values.to_do : [];
  const { contain, summary } = extractSummaryFromBlocks(blocks);
  const normalizedSummary = summary ?? '';
  const normalizeTags = (value: unknown) => {
    if (Array.isArray(value)) {
      return value.map((tag) => (typeof tag === 'string' ? tag.trim() : '')).filter(Boolean);
    }
    if (typeof value === 'string') {
      return value
        .split(/[,\\n]/)
        .map((tag) => tag.trim())
        .filter(Boolean);
    }
    return [];
  };
  const normalizeAssigneeIds = (value: unknown) =>
    Array.isArray(value) ? value.map((id) => (typeof id === 'string' ? id.trim() : '')).filter(Boolean) : [];

  return {
    contain,
    summary: normalizedSummary,
    to_do: todos
      .map((todo) => {
        const todoId = typeof todo.todo_id === 'string' ? todo.todo_id.trim() : '';
        return {
          ...(todoId ? { id: todoId } : {}),
          content: (todo.content ?? '').trim(),
          due: todo.due ?? null,
          priority: todo.priority,
          tags: normalizeTags(todo.tags),
          assignee_ids: normalizeAssigneeIds(todo.assignee_ids),
        };
      })
      .filter((todo) => Boolean(todo.content)),
    transcribe: transcript && transcript.length > 0 ? transcript : null,
  };
};
