import { cn, normalizeSearchQuery } from '@/shared/utils';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { TodoReadonlyListProps } from '../../model/types/todo-tab';
import {
  buildTodoFallbackAssigneeMap,
  formatTodoDueDate,
  resolveTodoAssigneeNames,
  resolveTodoPriorityLabel,
} from '../../model/modules/todo-tab-utils';

/**
 * Показывает read-only список todo-пунктов, когда редактирование вкладки недоступно.
 * @returns Отфильтрованный список задач либо empty-state без мутации формы.
 */
export const TodoReadonlyList = ({
  filterQuery,
  todoFields,
  assigneeMap,
  listWrapperClassName,
  emptyStateWrapperClassName,
  highlightedTodoId = null,
}: TodoReadonlyListProps) => {
  const { t, i18n } = useTranslation('meetings');
  const normalizedFilter = useMemo(() => normalizeSearchQuery(filterQuery), [filterQuery]);

  const readonlyTodoFields = useMemo(
    () =>
      normalizedFilter.length > 0
        ? todoFields.filter((field) => (field.content ?? '').toLowerCase().includes(normalizedFilter))
        : todoFields,
    [normalizedFilter, todoFields],
  );

  if (normalizedFilter.length > 0 && readonlyTodoFields.length === 0) {
    return (
      <div className={emptyStateWrapperClassName}>
        <p className="w-full rounded-2xl border border-dashed border-fill-tertiary p-4 text-sm text-text-secondary">
          {t('edit_review.todo.no_results', { query: filterQuery ?? '' })}
        </p>
      </div>
    );
  }

  if (readonlyTodoFields.length === 0) {
    return (
      <div className={emptyStateWrapperClassName}>
        <p className="w-full rounded-2xl border border-dashed border-fill-tertiary p-4 text-sm text-text-secondary">
          {t('edit_review.todo.no_items')}
        </p>
      </div>
    );
  }

  const dueDateLocale = i18n.language?.startsWith('ru') ? 'ru-RU' : 'en-US';

  return (
    <div className={listWrapperClassName}>
      {readonlyTodoFields.map((field, index) => {
        const fallbackAssigneeMap = buildTodoFallbackAssigneeMap(field.assignee_users, t);
        const assigneeNames = resolveTodoAssigneeNames({
          fieldAssigneeIds: field.assignee_ids,
          assigneeMap,
          fallbackAssigneeMap,
          t,
        });
        const priorityLabel = resolveTodoPriorityLabel({ language: i18n.language, priority: field.priority });

        return (
          <article
            key={field.id}
            data-quote-block-id={field.id}
            className={cn(
              'rounded-2xl border border-fill-tertiary bg-fill-primary px-4 py-3',
              highlightedTodoId === field.id && 'border-2 border-primary/60',
            )}
          >
            <header className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-sm font-semibold text-text-tertiary">
                {index + 1}. {field.content || t('edit_review.todo.no_description')}
              </span>
              <span className="text-xs text-text-secondary">
                {formatTodoDueDate(field.due, dueDateLocale) ?? t('edit_review.todo.no_deadline')}
              </span>
            </header>
            <div className="mt-2 flex flex-wrap gap-3 text-xs text-text-secondary">
              <span className="inline-flex items-center rounded-full bg-fill-secondary px-2 py-0.5 text-[0.75rem] text-text-tertiary">
                {t('edit_review.todo.priority', { value: priorityLabel })}
              </span>
              {field.tags?.length ? (
                <span>{t('edit_review.todo.tags', { tags: field.tags.join(', ') })}</span>
              ) : (
                <span>{t('edit_review.todo.no_tags')}</span>
              )}
              <span>
                {t('edit_review.todo.assignees', {
                  value:
                    assigneeNames.length > 0
                      ? assigneeNames.join(', ')
                      : fallbackAssigneeMap.size
                        ? t('edit_review.todo.assignee_pending')
                        : t('edit_review.todo.assignee_none'),
                })}
              </span>
            </div>
          </article>
        );
      })}
    </div>
  );
};
