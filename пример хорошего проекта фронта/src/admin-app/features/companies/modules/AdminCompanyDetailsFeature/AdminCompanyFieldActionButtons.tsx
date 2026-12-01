import { Check, RotateCcw } from 'lucide-react';
import { Button, Loader } from '@/shared/ui';
import { cn } from '@/shared/utils';

const ACTION_BUTTON_BASE_CLASS =
  'size-7 rounded-full border border-border bg-background-secondary shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background';

interface AdminCompanyFieldActionButtonsProps {
  className?: string;
  disabled: boolean;
  isPending: boolean;
  onReset: () => void;
  onSave: () => void;
}

export const AdminCompanyFieldActionButtons = ({
  className,
  disabled,
  isPending,
  onReset,
  onSave,
}: AdminCompanyFieldActionButtonsProps) => {
  return (
    <div className={cn('flex gap-2', className)}>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Сохранить поле"
        disabled={disabled}
        className={cn(
          ACTION_BUTTON_BASE_CLASS,
          'bg-primary text-on-primary hover:bg-primary-hover hover:text-on-primary',
        )}
        onClick={onSave}
      >
        {isPending ? (
          <Loader theme="white" size="small" classNameIcon="size-4" />
        ) : (
          <Check className="size-4" />
        )}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Сбросить поле"
        disabled={disabled}
        className={cn(
          ACTION_BUTTON_BASE_CLASS,
          'text-text-secondary hover:bg-fill-secondary hover:text-text-tertiary',
        )}
        onClick={onReset}
      >
        <RotateCcw className="size-4" />
      </Button>
    </div>
  );
};
