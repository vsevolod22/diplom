import { Button, Loader } from '@/shared/ui';
import { cn } from '@/shared/utils';
import { Check, RotateCcw } from 'lucide-react';

type FieldSaveButtonProps = {
  disabled?: boolean;
  isPending: boolean;
  onClick: () => void;
};

type FieldResetButtonProps = {
  disabled?: boolean;
  onClick: () => void;
};

const baseClasses =
  'size-7 rounded-full border border-border bg-background-secondary shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background';

/**
 * Показывает кнопку сохранения изменения одного поля формы настроек.
 * Принимает состояние поля и callbacks формы, возвращает JSX кнопки сохранения.
 */
export const FieldSaveButton = ({ disabled, isPending, onClick }: FieldSaveButtonProps) => {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        baseClasses,
        'bg-primary text-on-primary hover:bg-primary-hover hover:text-on-primary',
        'disabled:opacity-100 disabled:bg-primary disabled:text-on-primary disabled:hover:bg-primary',
      )}
    >
      {isPending ? (
        <Loader theme="white" size="small" classNameIcon="size-4" />
      ) : (
        <Check className="size-4" />
      )}
    </Button>
  );
};

/**
 * Показывает кнопку сброса изменения одного поля формы настроек.
 * Принимает флаг блокировки и callback клика, возвращает JSX кнопки сброса.
 */
export const FieldResetButton = ({ disabled, onClick }: FieldResetButtonProps) => (
  <Button
    type="button"
    variant="ghost"
    size="icon"
    onClick={onClick}
    disabled={disabled}
    className={cn(baseClasses, 'text-text-secondary hover:bg-fill-secondary hover:text-text-tertiary')}
  >
    <RotateCcw className="size-4" />
  </Button>
);
