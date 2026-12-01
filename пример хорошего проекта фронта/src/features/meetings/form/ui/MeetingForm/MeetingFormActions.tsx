import type { ComponentProps } from 'react';

import { Button } from '@/shared/ui';
import { cn } from '@/shared/utils';
import { useTranslation } from 'react-i18next';

export interface MeetingFormActionsProps {
  /** Отмена сценария (назад/закрыть/удалить черновик). */
  onCancel: () => void;
  /** Основное действие сценария (следующий шаг/сохранение). */
  onPrimaryAction: () => void;
  /** Принудительная блокировка основной кнопки. */
  primaryActionDisabled?: boolean;
  /** Текст основной кнопки. */
  primaryActionText?: string;
  /** Текст кнопки отмены. */
  cancelText?: string;
  /** Режим только чтение. */
  readOnly?: boolean;
  /** Причина блокировки в виде поясняющего текста. */
  disabledReason?: string;
  /** Вариант внешнего вида кнопки отмены. */
  cancelVariant?: ComponentProps<typeof Button>['variant'];
  /** Принудительная блокировка кнопки отмены. */
  cancelDisabled?: boolean;
}

/**
 * Унифицированный блок нижних действий формы встречи.
 */
export const MeetingFormActions = ({
  onCancel,
  onPrimaryAction,
  primaryActionDisabled = false,
  primaryActionText,
  cancelText,
  readOnly = false,
  disabledReason,
  cancelVariant = 'secondary',
  cancelDisabled = false,
}: MeetingFormActionsProps) => {
  const { t } = useTranslation();
  const primaryLabel = primaryActionText ?? t('global:common.next');
  const cancelLabel = cancelText ?? t('global:common.cancel');
  const isPrimaryDisabled = readOnly || primaryActionDisabled;

  return (
    <div
      className={cn(
        'flex flex-col items-center gap-3 sm:flex-row',
        disabledReason ? 'justify-between' : 'justify-end',
      )}
    >
      {disabledReason ? (
        <span className="text-text-secondary text-xs leading-4">{disabledReason}</span>
      ) : null}
      <div className="flex items-start gap-3 sm:self-end">
        <Button variant={cancelVariant} onClick={onCancel} disabled={cancelDisabled}>
          {cancelLabel}
        </Button>
        <div className="flex items-start flex-col gap-1">
          <Button onClick={onPrimaryAction} disabled={isPrimaryDisabled} aria-disabled={isPrimaryDisabled}>
            {primaryLabel}
          </Button>
        </div>
      </div>
    </div>
  );
};
