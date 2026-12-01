import type { MutableRefObject, RefObject } from 'react';
import type { Control, FieldArrayWithId, FieldErrors } from 'react-hook-form';

import type { MeetingTodoFormValues } from '../schema';
import type { ProjectAssignee } from './project-assignee';

export interface TodoTabProps {
  canEdit: boolean;
  allowEditing: boolean;
  control: Control<MeetingTodoFormValues>;
  errors: FieldErrors<MeetingTodoFormValues>;
  todoFields: FieldArrayWithId<MeetingTodoFormValues, 'to_do', 'id'>[];
  onAddTodo: () => void;
  onRemoveTodo: (index: number) => void;
  projectAssignees: ProjectAssignee[];
  isProjectUsersLoading: boolean;
  projectId?: string | null;
  isLoading: boolean;
  filterQuery?: string;
  scrollContext?: 'page' | 'dialog';
  highlightedTodoId?: string | null;
}

export type TodoAssigneeLabelRenderer = (
  selectedIds: string[],
  fallbackAssigneeMap: Map<string, string>,
) => string;

export type TodoAssigneeToggleHandler = (selectedIds: string[], assigneeId: string) => string[];

export interface TodoItemAssigneesFieldProps {
  control: Control<MeetingTodoFormValues>;
  index: number;
  canEdit: boolean;
  projectId?: string | null;
  projectAssignees: ProjectAssignee[];
  isProjectUsersLoading: boolean;
  fallbackAssigneeMap: Map<string, string>;
  renderAssigneeButtonLabel: TodoAssigneeLabelRenderer;
  handleToggleAssignee: TodoAssigneeToggleHandler;
}

export interface TodoItemProps {
  field: FieldArrayWithId<MeetingTodoFormValues, 'to_do', 'id'>;
  index: number;
  control: Control<MeetingTodoFormValues>;
  errors: FieldErrors<MeetingTodoFormValues>;
  canEdit: boolean;
  projectAssignees: ProjectAssignee[];
  isProjectUsersLoading: boolean;
  projectId?: string | null;
  renderAssigneeButtonLabel: TodoAssigneeLabelRenderer;
  tagsDraftRef: MutableRefObject<Map<string, string>>;
  onRemoveTodo: (index: number) => void;
  handleToggleAssignee: TodoAssigneeToggleHandler;
  isHighlighted: boolean;
  isLast: boolean;
  lastTodoRef: RefObject<HTMLDivElement | null>;
}

export interface TodoReadonlyListProps {
  filterQuery?: string;
  todoFields: TodoTabProps['todoFields'];
  assigneeMap: Map<string, ProjectAssignee>;
  listWrapperClassName: string;
  emptyStateWrapperClassName?: string;
  highlightedTodoId?: string | null;
}
