import { priorityOptions } from '../schema';
import type { ProjectAssignee } from '../types/project-assignee';

type TodoAssigneeUser =
  | {
      id?: string | null;
      email?: string | null;
      full_name?: string | null;
    }
  | null
  | undefined;

export const formatTodoDueDate = (value?: string | null, locale = 'ru-RU') => {
  if (!value) {
    return null;
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
};

export const buildTodoFallbackAssigneeMap = (
  assignees: TodoAssigneeUser[] | null | undefined,
  t: (key: string) => string,
) =>
  new Map(
    (assignees ?? [])
      .map((assignee) => {
        const id = assignee?.id ?? assignee?.email ?? null;
        if (!id) {
          return null;
        }
        return [
          id,
          assignee?.full_name ?? assignee?.email ?? t('edit_review.todo.assignee_unknown'),
        ] as const;
      })
      .filter((entry): entry is readonly [string, string] => Boolean(entry)),
  );

export const resolveTodoAssigneeNames = ({
  fieldAssigneeIds,
  assigneeMap,
  fallbackAssigneeMap,
  t,
}: {
  fieldAssigneeIds?: string[] | null;
  assigneeMap: Map<string, ProjectAssignee>;
  fallbackAssigneeMap: Map<string, string>;
  t: (key: string) => string;
}) => {
  const names = (fieldAssigneeIds ?? []).map(
    (id) =>
      assigneeMap.get(id)?.name ?? fallbackAssigneeMap.get(id) ?? t('edit_review.todo.assignee_unknown'),
  );

  return names.length > 0 ? names : Array.from(fallbackAssigneeMap.values());
};

export const resolveTodoPriorityLabel = ({
  language,
  priority,
}: {
  language?: string;
  priority?: string | null;
}) => {
  if (language?.startsWith('ru')) {
    return (
      priorityOptions.find((option) => option.value === priority)?.label ??
      priorityOptions.find((option) => option.value === 'medium')?.label ??
      priority ??
      'Средний'
    );
  }

  return (priority === 'high' && 'High') || (priority === 'low' && 'Low') || 'Medium';
};

export const createProjectAssigneeMap = (projectAssignees: ProjectAssignee[]) =>
  new Map<string, ProjectAssignee>(projectAssignees.map((assignee) => [assignee.id, assignee]));

export const toggleTodoAssignee = (selectedIds: string[], assigneeId: string) => {
  const exists = selectedIds.includes(assigneeId);
  return exists ? selectedIds.filter((id) => id !== assigneeId) : [...selectedIds, assigneeId];
};

interface TodoAssigneeButtonLabelParams {
  selectedIds: string[];
  fallbackAssigneeMap: Map<string, string>;
  assigneeMap: Map<string, ProjectAssignee>;
  projectId?: string | null;
  projectAssigneesCount: number;
  t: (key: string) => string;
}

export const getTodoAssigneeButtonLabel = ({
  selectedIds,
  fallbackAssigneeMap,
  assigneeMap,
  projectId,
  projectAssigneesCount,
  t,
}: TodoAssigneeButtonLabelParams) => {
  const selectedNames = selectedIds.map(
    (id) => assigneeMap.get(id)?.name ?? fallbackAssigneeMap.get(id) ?? t('edit_review.todo.assignee_unknown'),
  );

  if (selectedNames.length > 0) {
    return selectedNames.join(', ');
  }
  if (fallbackAssigneeMap.size > 0) {
    return Array.from(fallbackAssigneeMap.values()).join(', ');
  }
  if (!projectId) {
    return t('edit_review.todo.assignee_no_project');
  }
  if (projectAssigneesCount === 0) {
    return t('edit_review.todo.assignee_no_users');
  }
  return t('edit_review.todo.assignee_placeholder');
};
