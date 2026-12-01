import { Button } from '@/shared/ui';
import { Plus } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import {
  createProjectAssigneeMap,
  getTodoAssigneeButtonLabel,
  toggleTodoAssignee,
} from '../../model/modules/todo-tab-utils';
import type {
  TodoAssigneeLabelRenderer,
  TodoAssigneeToggleHandler,
  TodoTabProps,
} from '../../model/types/todo-tab';
import { TodoReadonlyList } from '../../ui/TodoReadonlyList/TodoReadonlyList';
import { TodoItem } from '../../ui/TodoItem/TodoItem';

export const TodoTab = ({
  canEdit,
  allowEditing,
  control,
  errors,
  todoFields,
  onAddTodo,
  onRemoveTodo,
  projectAssignees,
  isProjectUsersLoading,
  projectId,
  isLoading,
  filterQuery,
  scrollContext = 'page',
  highlightedTodoId = null,
}: TodoTabProps) => {
  const { t } = useTranslation('meetings');
  const assigneeMap = useMemo(() => createProjectAssigneeMap(projectAssignees), [projectAssignees]);

  const isDialogContext = scrollContext === 'dialog';
  const lastTodoRef = useRef<HTMLDivElement | null>(null);
  const listContainerRef = useRef<HTMLDivElement | null>(null);
  const prevLengthRef = useRef(todoFields.length);
  const tagsDraftRef = useRef<Map<string, string>>(new Map());
  const rootClassName = isDialogContext ? 'flex flex-1 min-h-0 flex-col gap-4' : 'flex flex-col gap-4';
  const listWrapperClassName = isDialogContext
    ? 'flex h-154 flex-col gap-4 overflow-y-auto pr-1'
    : 'flex flex-col gap-4';
  const emptyStateWrapperClassName = isDialogContext ? 'flex h-154 items-center justify-center' : undefined;

  const addButton = useMemo(
    () => (
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="gap-1.5"
        onClick={onAddTodo}
        disabled={!canEdit}
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        {t('edit_review.todo.add')}
      </Button>
    ),
    [canEdit, onAddTodo, t],
  );

  useEffect(() => {
    const listElement = listContainerRef.current;
    const lastTodoElement = lastTodoRef.current;
    if (
      scrollContext === 'dialog' &&
      allowEditing &&
      todoFields.length > prevLengthRef.current &&
      listElement &&
      lastTodoElement
    ) {
      requestAnimationFrame(() => {
        listElement.scrollTo({ top: lastTodoElement.offsetTop, behavior: 'smooth' });
      });
    }
    prevLengthRef.current = todoFields.length;
  }, [allowEditing, scrollContext, todoFields.length]);

  const handleRemoveTodo = useCallback(
    (index: number) => {
      onRemoveTodo(index);
      toast.success(t('edit_review.todo.removed'));
    },
    [onRemoveTodo, t],
  );

  const handleToggleAssignee = useCallback<TodoAssigneeToggleHandler>(
    (selectedIds, assigneeId) => toggleTodoAssignee(selectedIds, assigneeId),
    [],
  );

  const renderAssigneeButtonLabel = useCallback<TodoAssigneeLabelRenderer>(
    (selectedIds, fallbackAssigneeMap) =>
      getTodoAssigneeButtonLabel({
        selectedIds,
        fallbackAssigneeMap,
        assigneeMap,
        projectId,
        projectAssigneesCount: projectAssignees.length,
        t,
      }),
    [assigneeMap, projectAssignees.length, projectId, t],
  );

  if (!canEdit) {
    return (
      <p className="rounded-2xl border border-dashed border-fill-tertiary bg-fill-secondary/30 p-4 text-sm text-text-secondary">
        {t('edit_review.todo.empty_after_processing')}
      </p>
    );
  }

  if (isLoading) {
    return (
      <div className="animate-pulse rounded-2xl border border-dashed border-fill-tertiary bg-fill-secondary/40 p-4 text-sm text-text-secondary">
        {t('edit_review.todo.loading')}
      </div>
    );
  }

  if (!allowEditing) {
    return (
      <div className={rootClassName}>
        <h3 className="text-base font-semibold text-text-tertiary">{t('edit_review.todo.title')}</h3>
        <TodoReadonlyList
          filterQuery={filterQuery}
          todoFields={todoFields}
          assigneeMap={assigneeMap}
          listWrapperClassName={listWrapperClassName}
          emptyStateWrapperClassName={emptyStateWrapperClassName}
          highlightedTodoId={highlightedTodoId}
        />
      </div>
    );
  }

  return (
    <div className={rootClassName}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h3 className="text-base font-semibold text-text-tertiary">{t('edit_review.todo.title')}</h3>
        {addButton}
      </div>

      {todoFields.length === 0 ? (
        <div className={emptyStateWrapperClassName}>
          <p className="w-full rounded-2xl border border-dashed border-fill-tertiary p-4 text-sm text-text-secondary">
            {t('edit_review.todo.create_hint')}
          </p>
        </div>
      ) : (
        <div className={listWrapperClassName} ref={isDialogContext ? listContainerRef : undefined}>
          {todoFields.map((field, index) => (
            <TodoItem
              key={field.id}
              field={field}
              index={index}
              control={control}
              errors={errors}
              canEdit={canEdit}
              projectAssignees={projectAssignees}
              isProjectUsersLoading={isProjectUsersLoading}
              projectId={projectId}
              renderAssigneeButtonLabel={renderAssigneeButtonLabel}
              tagsDraftRef={tagsDraftRef}
              onRemoveTodo={handleRemoveTodo}
              handleToggleAssignee={handleToggleAssignee}
              isHighlighted={highlightedTodoId === field.id}
              isLast={index === todoFields.length - 1}
              lastTodoRef={lastTodoRef}
            />
          ))}
        </div>
      )}
    </div>
  );
};
