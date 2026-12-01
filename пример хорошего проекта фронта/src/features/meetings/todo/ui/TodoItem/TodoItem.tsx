import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui';
import { cn } from '@/shared/utils';
import { Trash2 } from 'lucide-react';
import { memo, useMemo } from 'react';
import { Controller } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { priorityOptions } from '../../model';
import type { TodoItemProps } from '../../model/types/todo-tab';
import { buildTodoFallbackAssigneeMap } from '../../model/modules/todo-tab-utils';
import { TodoDueDatePicker } from '../TodoDueDatePicker/TodoDueDatePicker';
import { TodoItemAssigneesField } from '../TodoItemAssigneesField/TodoItemAssigneesField';

export const TodoItem = memo(
  ({
    field,
    index,
    control,
    errors,
    canEdit,
    projectAssignees,
    isProjectUsersLoading,
    projectId,
    renderAssigneeButtonLabel,
    tagsDraftRef,
    onRemoveTodo,
    handleToggleAssignee,
    isHighlighted,
    isLast,
    lastTodoRef,
  }: TodoItemProps) => {
    const { t } = useTranslation('meetings');

    const fallbackAssigneeMap = useMemo(
      () => buildTodoFallbackAssigneeMap(field.assignee_users, t),
      [field.assignee_users, t],
    );

    return (
      <article
        data-quote-block-id={field.id}
        className={cn(
          'flex flex-col gap-4 rounded-2xl border border-fill-tertiary bg-fill-primary p-4',
          isHighlighted && 'border-2 border-primary/60',
        )}
        ref={isLast ? lastTodoRef : undefined}
      >
        <div className="flex flex-col gap-2">
          <label className="text-sm font-semibold text-text-tertiary">
            {t('edit_review.todo.description_label')}
          </label>
          <Controller
            control={control}
            name={`to_do.${index}.content` as const}
            render={({ field: contentField }) => (
              <input
                type="text"
                value={contentField.value ?? ''}
                onChange={contentField.onChange}
                onBlur={contentField.onBlur}
                placeholder={t('edit_review.todo.description_placeholder')}
                disabled={!canEdit}
                className="h-12 rounded-2xl border border-fill-tertiary bg-fill-primary px-4 text-sm text-text-tertiary placeholder:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
              />
            )}
          />
          {errors.to_do?.[index]?.content?.message && (
            <span className="text-xs font-medium text-danger">{errors.to_do[index]?.content?.message}</span>
          )}
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-2">
            <label className="text-sm font-semibold text-text-tertiary">
              {t('edit_review.todo.deadline_label')}
            </label>
            <Controller
              control={control}
              name={`to_do.${index}.due` as const}
              render={({ field: dueField }) => (
                <TodoDueDatePicker value={dueField.value} onChange={dueField.onChange} disabled={!canEdit} />
              )}
            />
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-sm font-semibold text-text-tertiary">
              {t('edit_review.todo.priority_label')}
            </label>
            <Controller
              control={control}
              name={`to_do.${index}.priority` as const}
              render={({ field: priorityField }) => (
                <Select
                  value={priorityField.value}
                  onValueChange={priorityField.onChange}
                  disabled={!canEdit}
                >
                  <SelectTrigger className="h-12 rounded-xl border border-fill-tertiary bg-fill-primary px-3 text-sm font-medium text-text-tertiary focus-visible:ring-1 focus-visible:ring-primary disabled:opacity-60">
                    <SelectValue placeholder={t('edit_review.todo.priority_placeholder')} />
                  </SelectTrigger>
                  <SelectContent className="border border-fill-tertiary bg-fill-primary text-text-tertiary">
                    {priorityOptions.map((option) => (
                      <SelectItem key={option.value} value={option.value} className="text-text-tertiary">
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-2">
            <label className="text-sm font-semibold text-text-tertiary">
              {t('edit_review.todo.tags_label')}
            </label>
            <Controller
              control={control}
              name={`to_do.${index}.tags` as const}
              render={({ field: tagsField }) => (
                <input
                  type="text"
                  className="h-12 rounded-xl border border-fill-tertiary bg-transparent px-3 text-sm font-medium text-text-tertiary placeholder:text-text-secondary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary disabled:opacity-60"
                  placeholder={t('edit_review.todo.tags_hint')}
                  value={
                    tagsDraftRef.current.get(field.id) ??
                    (Array.isArray(tagsField.value) ? tagsField.value.join(', ') : (tagsField.value ?? ''))
                  }
                  onChange={(event) => {
                    const raw = event.target.value;
                    tagsDraftRef.current.set(field.id, raw);
                    const splitted = raw
                      .split(',')
                      .map((tag) => tag.trim())
                      .filter(Boolean);
                    tagsField.onChange(splitted);
                  }}
                  onBlur={() => {
                    tagsDraftRef.current.delete(field.id);
                  }}
                  disabled={!canEdit}
                />
              )}
            />
            <p className="text-xs text-text-secondary">{t('edit_review.todo.tags_hint')}</p>
          </div>

          <TodoItemAssigneesField
            control={control}
            index={index}
            canEdit={canEdit}
            projectId={projectId}
            projectAssignees={projectAssignees}
            isProjectUsersLoading={isProjectUsersLoading}
            fallbackAssigneeMap={fallbackAssigneeMap}
            renderAssigneeButtonLabel={renderAssigneeButtonLabel}
            handleToggleAssignee={handleToggleAssignee}
          />
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            className="inline-flex items-center gap-2 rounded-full px-3 py-2 text-sm font-medium text-text-secondary transition-colors hover:bg-fill-secondary hover:text-text-tertiary disabled:opacity-60"
            onClick={() => onRemoveTodo(index)}
            disabled={!canEdit}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            {t('edit_review.todo.delete')}
          </button>
        </div>
      </article>
    );
  },
);
