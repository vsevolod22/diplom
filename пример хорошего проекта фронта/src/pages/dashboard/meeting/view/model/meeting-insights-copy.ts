import type { TFunction } from 'i18next';
import type { MeetingSummaryResponse, MeetingTranscriptRow } from '@/features/meetings';
import { getMeetingSummaryContainPlainText } from '@/features/meetings/core';
import type { MeetingInsightTabValue, TodoFieldPreview } from '../modules/MeetingInsightsTabs.types';

export const getPlaceholderByTab = (t: TFunction<'meetings'>): Record<MeetingInsightTabValue, string> => ({
  summary: t('view.insights.search.summary'),
  transcript: t('view.insights.search.transcript'),
  todo: t('view.insights.search.todo'),
});

export const buildSummaryCopy = (summary: MeetingSummaryResponse | null) => {
  if (!summary) {
    return '';
  }

  const lines: string[] = [];
  const containText = getMeetingSummaryContainPlainText(summary.contain);
  if (containText) {
    lines.push(containText);
  }

  if (typeof summary.summary === 'string' && summary.summary.trim()) {
    lines.push(summary.summary.trim());
  }

  return lines.join('\n\n').trim();
};

export const buildTranscriptCopy = (rows: MeetingTranscriptRow[]) =>
  rows
    .map((row) => `${row.speaker}: ${row.text}`)
    .join('\n')
    .trim();

export const formatTodoDue = (value: string | null | undefined, locale: string, t: TFunction<'meetings'>) => {
  if (!value) {
    return t('edit_review.todo.no_deadline');
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return t('edit_review.todo.no_deadline');
  }
  return date.toLocaleString(locale || 'ru-RU', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const buildTodoAssigneeList = (field: TodoFieldPreview, t: TFunction<'meetings'>) => {
  const fromUsers = Array.isArray(field.assignee_users)
    ? field.assignee_users
        .map((user) => (user?.full_name?.trim() ? user.full_name.trim() : (user?.email ?? null)))
        .filter((name): name is string => Boolean(name))
    : [];
  if (fromUsers.length > 0) {
    return fromUsers.join(', ');
  }

  const fromIds = Array.isArray(field.assignee_ids)
    ? field.assignee_ids.filter((id): id is string => Boolean(id && id.trim()))
    : [];
  if (fromIds.length > 0) {
    return fromIds.join(', ');
  }

  return t('view.insights.todo.no_assignee');
};

export const buildTodoCopy = (fields: TodoFieldPreview[], locale: string, t: TFunction<'meetings'>) =>
  fields
    .map((field, index) => {
      const description = field.content?.trim() || t('view.insights.todo.no_description');
      const assignees = buildTodoAssigneeList(field, t);
      const dueLabel = formatTodoDue(field.due, locale, t);
      return `${index + 1}. ${description}\n${t('edit_review.todo.assignees', { value: assignees })}\n${t('view.insights.todo.due_label', { value: dueLabel })}`;
    })
    .join('\n\n')
    .trim();
