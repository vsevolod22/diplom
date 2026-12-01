import { useEffect, useMemo, useState } from 'react';
import { Calendar as CalendarIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  Button,
  Calendar,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  TimePicker,
} from '@/shared/ui';
import { combineTodoDueDateAndTime, parseTodoDueValue } from '../../model';

export interface TodoDueDatePickerProps {
  value?: string | null;
  onChange?: (value: string | null) => void;
  disabled?: boolean;
}

/**
 * Даёт выбрать дедлайн todo через связку календаря и time picker.
 * @param value ISO-значение дедлайна, которое разбирается в локальные draft date/time.
 * @returns JSX кнопки-активатора и диалога выбора даты и времени.
 */
export const TodoDueDatePicker = ({ value, onChange, disabled = false }: TodoDueDatePickerProps) => {
  const { t, i18n } = useTranslation('meetings');
  const [isOpen, setIsOpen] = useState(false);
  const parsed = useMemo(() => parseTodoDueValue(value), [value]);
  const [tempDate, setTempDate] = useState<Date | null>(parsed.date);
  const [tempTime, setTempTime] = useState(parsed.time);

  // Синхронизирует локальный draft с внешним controlled значением дедлайна.
  useEffect(() => {
    setTempDate(parsed.date);
    setTempTime(parsed.time);
  }, [parsed.date, parsed.time]);

  const dateLabel = tempDate
    ? tempDate.toLocaleDateString(i18n.language?.startsWith('ru') ? 'ru-RU' : 'en-US', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      })
    : t('edit_review.todo.date_placeholder');

  const handleDateSelect = (nextDate?: Date) => {
    const normalized = nextDate ?? null;
    setTempDate(normalized);
    const iso = combineTodoDueDateAndTime(normalized, tempTime);
    onChange?.(iso);
  };

  const handleTimeChange = (nextTime: string) => {
    setTempTime(nextTime);
    const iso = combineTodoDueDateAndTime(tempDate, nextTime);
    onChange?.(iso);
  };

  const handleClear = () => {
    setTempDate(null);
    setTempTime('');
    onChange?.(null);
    setIsOpen(false);
  };

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen} modal={false}>
      <DialogTrigger asChild>
        <button
          type="button"
          className="flex h-12 w-full items-center gap-3 rounded-xl border border-fill-tertiary bg-fill-primary p-4 text-left outline-none transition-colors hover:bg-hover-primary disabled:cursor-not-allowed disabled:opacity-60"
          disabled={disabled}
        >
          <CalendarIcon className="size-6 text-text-secondary" />
          <div className="flex flex-1 flex-col">
            <div className="text-xs font-medium leading-4 text-text-secondary">
              {t('edit_review.todo.date_time_label')}
            </div>
            <div className="flex items-center gap-4 text-sm font-semibold text-text-tertiary">
              {dateLabel}
              <div className="text-xs text-text-secondary">
                {tempTime ? tempTime : tempDate ? '00:00' : t('edit_review.todo.time_placeholder')}
              </div>
            </div>
          </div>
        </button>
      </DialogTrigger>
      <DialogContent className="max-w-100" showCloseButton={false} data-deadline-dialog>
        <DialogHeader className="pb-2">
          <DialogTitle className="text-xl mb-4">{t('edit_review.todo.date_dialog_title')}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-6 justify-center items-center">
          <Calendar
            mode="single"
            selected={tempDate ?? undefined}
            onSelect={handleDateSelect}
            className="rounded-2xl bg-transparent p-9 text-base shadow-none"
          />
          <div className="flex w-full flex-col gap-2">
            <span className="text-xs font-semibold uppercase text-text-secondary">
              {t('edit_review.todo.time_label')}
            </span>
            <TimePicker
              value={tempTime}
              onChange={handleTimeChange}
              placeholder={t('edit_review.todo.time_placeholder')}
              disabled={disabled}
            />
          </div>
        </div>
        <DialogFooter className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            className="text-sm font-semibold text-text-secondary transition-colors hover:text-text-tertiary"
            onClick={handleClear}
          >
            {t('edit_review.todo.reset')}
          </button>
          <Button type="button" size="sm" onClick={() => setIsOpen(false)}>
            {t('edit_review.todo.done')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
