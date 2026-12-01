import { Clock, X } from 'lucide-react';
import * as React from 'react';
import { useTranslation } from 'react-i18next';

import * as Editable from '@/shared/ui/Editable/Editable';
import { cn } from '@/shared/utils';
import { Button } from '../Button/Button';
import { Popover, PopoverContent, PopoverTrigger } from '../Popover/Popover';
import { Separator } from '../Separator/Separator';

interface TimePickerProps {
  value?: string;
  onChange?: (time: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

const toTwoDigits = (value: number) => value.toString().padStart(2, '0');

const parseTo24Hour = (raw?: string | null): string | null => {
  if (!raw) {
    return null;
  }
  const value = raw.trim();
  if (!value) {
    return null;
  }

  const amPmMatch = value.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (amPmMatch) {
    const [, hourPart, minutePart, periodRaw] = amPmMatch;
    let hours = Number.parseInt(hourPart, 10);
    const minutes = Number.parseInt(minutePart, 10);
    const period = periodRaw.toUpperCase();

    if (period === 'PM' && hours !== 12) {
      hours += 12;
    } else if (period === 'AM' && hours === 12) {
      hours = 0;
    }

    return `${toTwoDigits(hours)}:${toTwoDigits(minutes)}`;
  }

  const plainMatch = value.match(/^(\d{1,2}):(\d{2})$/);
  if (plainMatch) {
    const [, hourPart, minutePart] = plainMatch;
    const hours = Math.min(Math.max(Number.parseInt(hourPart, 10), 0), 23);
    const minutes = Math.min(Math.max(Number.parseInt(minutePart, 10), 0), 59);
    return `${toTwoDigits(hours)}:${toTwoDigits(minutes)}`;
  }

  return null;
};

const DEFAULT_TIME = '12:30';
const TIME_INPUT_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;
const sanitizeTimeInput = (value: string) => {
  const digits = value.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) {
    return digits;
  }
  return `${digits.slice(0, 2)}:${digits.slice(2)}`;
};

/**
 * Показывает выбор времени с часами, минутами и периодом AM/PM.
 * Принимает значение и callbacks изменения, возвращает JSX time picker-компонента.
 */
export const TimePicker: React.FC<TimePickerProps> = ({
  value = '',
  onChange,
  placeholder,
  disabled = false,
  className,
}) => {
  const { t } = useTranslation('global');
  const resolvedPlaceholder = placeholder ?? t('time_picker.placeholder');

  const [isOpen, setIsOpen] = React.useState(false);
  const initialTime = React.useMemo(() => parseTo24Hour(value) ?? DEFAULT_TIME, [value]);
  const [selectedTime, setSelectedTime] = React.useState(initialTime);
  const [manualInput, setManualInput] = React.useState(initialTime);

  React.useEffect(() => {
    const parsed = parseTo24Hour(value);
    if (parsed) {
      setSelectedTime(parsed);
      setManualInput(parsed);
    }
  }, [value]);

  const generateTimeSlots = React.useCallback(() => {
    const slots: string[] = [];
    for (let hour = 0; hour < 24; hour++) {
      for (let minute = 0; minute < 60; minute += 30) {
        slots.push(`${toTwoDigits(hour)}:${toTwoDigits(minute)}`);
      }
    }
    return slots;
  }, []);

  const timeSlots = React.useMemo(() => generateTimeSlots(), [generateTimeSlots]);

  const applyTime = (time: string, closePopover = true) => {
    const parsed = parseTo24Hour(time) ?? DEFAULT_TIME;
    setSelectedTime(parsed);
    setManualInput(parsed);
    onChange?.(parsed);
    if (closePopover) {
      setIsOpen(false);
    }
  };

  const handleTimeSelect = (time: string) => {
    applyTime(time, true);
  };

  const resolvedValue = parseTo24Hour(value);
  const displayValue = resolvedValue ?? '';
  const headerTime = resolvedValue ?? selectedTime ?? DEFAULT_TIME;

  const handleManualValueChange = React.useCallback((nextValue: string) => {
    setManualInput(sanitizeTimeInput(nextValue));
  }, []);

  const handleManualSubmit = React.useCallback(
    (nextValue: string) => {
      const sanitized = sanitizeTimeInput(nextValue);
      setManualInput(sanitized);
      if (TIME_INPUT_PATTERN.test(sanitized)) {
        applyTime(sanitized, true);
      }
    },
    [applyTime],
  );

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <button
          className={cn(
            'flex h-16 w-full items-center gap-3 rounded-xl border border-fill-quaternary p-4 text-left outline-none hover:bg-hover-primary',
            disabled &&
              'cursor-not-allowed border-fill-tertiary text-text-secondary hover:bg-fill-secondary/60 opacity-75',
            className,
          )}
          disabled={disabled}
        >
          <Clock className="size-6 text-foreground" />
          <div className="flex flex-1 flex-col">
            <div className="font-medium text-text-secondary text-xs leading-4">{t('time_picker.label')}</div>
            <div className="font-medium text-sm text-text-tertiary leading-5">
              {displayValue || resolvedPlaceholder}
            </div>
          </div>
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-64 rounded-2xl border-none bg-fill-primary px-5 shadow-[0px_32px_48px_-8px_rgба(0,0,0,0.10),0px_0px_14px_-4px_rgба(0,0,0,0.05)]"
      >
        <div className="flex text-xl items-center justify-between gap-3">
          <Editable.Root
            value={manualInput}
            onValueChange={handleManualValueChange}
            onSubmit={handleManualSubmit}
            placeholder={t('time_picker.input_placeholder')}
            className="flex-1 text-xl"
            disabled={disabled}
          >
            <Editable.Area className="w-full md:text-xl">
              <Editable.Preview className="inline-flex h-9 w-full cursor-pointer items-center rounded-md px-2 font-semibold text-text-tertiary text-xl md:text-xl" />
              <Editable.Input
                className="h-9 w-full rounded-md border border-fill-tertiary bg-fill-primary px-2 font-semibold text-lg text-text-tertiary placeholder:text-text-secondary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary md:text-xl"
                inputMode="numeric"
                pattern="^([01]\\d|2[0-3]):([0-5]\\d)$"
                disabled={disabled}
              />
            </Editable.Area>
          </Editable.Root>
          <Button
            variant="ghost"
            onClick={() => setIsOpen(false)}
            className="size-9 rounded-full bg-fill-secondary p-2 text-text-tertiary hover:bg-hover-secondary"
            aria-label={t('time_picker.close')}
          >
            <X className="size-4.5" />
          </Button>
        </div>
        <Separator className="my-4" />
        <div
          className="max-h-64 overflow-y-auto"
          onWheel={(event) => event.stopPropagation()}
          onTouchMove={(event) => event.stopPropagation()}
        >
          {timeSlots.map((time) => {
            const isSelected = time === (resolvedValue ?? selectedTime);

            return (
              <button
                key={time}
                onClick={() => handleTimeSelect(time)}
                className={cn(
                  'w-full rounded px-3 py-2 text-left font-semibold text-base leading-6 transition-colors cursor-pointer',
                  isSelected
                    ? 'bg-fill-secondary text-text-tertiary'
                    : 'bg-fill-primary text-text-secondary hover:bg-hover-primary',
                )}
              >
                {time}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
};
