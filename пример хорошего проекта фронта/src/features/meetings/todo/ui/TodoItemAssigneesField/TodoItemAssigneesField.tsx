import { Check, ChevronDown } from 'lucide-react';
import { Controller } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/ui';
import type { TodoItemAssigneesFieldProps } from '../../model/types/todo-tab';

/**
 * Рендерит выбор исполнителей todo-пункта через popover со списком участников проекта.
 * @returns Поле формы с текущими assignees и состояниями empty/loading/project-required.
 */
export const TodoItemAssigneesField = ({
  control,
  index,
  canEdit,
  projectId,
  projectAssignees,
  isProjectUsersLoading,
  fallbackAssigneeMap,
  renderAssigneeButtonLabel,
  handleToggleAssignee,
}: TodoItemAssigneesFieldProps) => {
  const { t } = useTranslation('meetings');

  return (
    <div className="flex flex-col gap-2">
      <label className="text-sm font-semibold text-text-tertiary">{t('edit_review.todo.assignees_label')}</label>
      <Controller
        control={control}
        name={`to_do.${index}.assignee_ids` as const}
        render={({ field: assigneeField }) => {
          const selectedIds = Array.isArray(assigneeField.value) ? assigneeField.value : [];
          const buttonLabel = renderAssigneeButtonLabel(selectedIds, fallbackAssigneeMap);
          const handleToggle = (assigneeId: string) => {
            const current = Array.isArray(assigneeField.value) ? assigneeField.value : [];
            assigneeField.onChange(handleToggleAssignee(current, assigneeId));
          };

          return (
            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  className="inline-flex h-full w-full items-center justify-between gap-2 rounded-xl border border-fill-tertiary bg-fill-primary px-3 py-2 text-left text-sm font-medium text-text-tertiary transition-colors hover:bg-hover-primary disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={!canEdit || !projectId || projectAssignees.length === 0}
                >
                  <span className="line-clamp-2">{buttonLabel}</span>
                  <ChevronDown className="h-4 w-4 shrink-0 text-text-secondary" />
                </button>
              </PopoverTrigger>
              <PopoverContent className="w-80 border border-fill-tertiary bg-fill-primary p-3 text-text-tertiary" sideOffset={8}>
                {!projectId ? (
                  <p className="text-sm text-text-secondary">{t('edit_review.todo.project_required')}</p>
                ) : isProjectUsersLoading ? (
                  <p className="text-sm text-text-secondary">{t('edit_review.todo.loading_assignees')}</p>
                ) : projectAssignees.length === 0 ? (
                  <p className="text-sm text-text-secondary">{t('edit_review.todo.no_project_users')}</p>
                ) : (
                  <div
                    className="flex max-h-60 flex-col gap-1.5 overflow-y-auto pr-1"
                    onWheel={(event) => event.stopPropagation()}
                    onTouchMove={(event) => event.stopPropagation()}
                  >
                    {projectAssignees.map((assignee) => {
                      const checked = selectedIds.includes(assignee.id);
                      return (
                        <button
                          key={assignee.id}
                          type="button"
                          onClick={() => handleToggle(assignee.id)}
                          className="flex w-full items-center gap-3 rounded-lg border border-transparent px-2.5 py-1.5 text-left text-sm text-text-tertiary transition-colors hover:border-fill-tertiary hover:bg-fill-secondary data-[state=selected]:border-primary data-[state=selected]:bg-fill-secondary"
                          data-state={checked ? 'selected' : 'idle'}
                        >
                          <span
                            className={`flex size-4 items-center justify-center rounded-full border border-fill-tertiary text-primary transition-opacity ${checked ? 'opacity-100' : 'opacity-0'}`}
                            aria-hidden="true"
                          >
                            <Check className="h-3 w-3" />
                          </span>
                          <span className="flex-1">
                            <span className="block font-semibold text-text-tertiary">{assignee.name}</span>
                            {assignee.email && (
                              <span className="block text-xs text-text-secondary">{assignee.email}</span>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </PopoverContent>
            </Popover>
          );
        }}
      />
      <p className="text-xs text-text-secondary">{t('edit_review.todo.notify')}</p>
    </div>
  );
};
