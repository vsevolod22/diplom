import { Switch } from '@/shared/ui';
import { cn } from '@/shared/utils';

interface SettingsNotificationRowProps {
  title: string;
  description: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  isPending?: boolean;
  unsupportedHint?: string;
  withTopBorder?: boolean;
}

export const SettingsNotificationRow = ({
  title,
  description,
  checked,
  onCheckedChange,
  disabled = false,
  isPending = false,
  unsupportedHint,
  withTopBorder = false,
}: SettingsNotificationRowProps) => {
  return (
    <div className={cn('flex items-start gap-4 py-5', withTopBorder && 'border-t border-border/70')}>
      <div className="flex-1 min-w-0 flex flex-col gap-1">
        <p className="font-semibold ">{title}</p>
        <p className="text-text-secondary text-sm ">{description}</p>
        {unsupportedHint && <p className="text-text-secondary text-xs">{unsupportedHint}</p>}
      </div>
      <Switch
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled || isPending}
        aria-label={title}
        className="mt-0.5 shrink-0"
      />
    </div>
  );
};
