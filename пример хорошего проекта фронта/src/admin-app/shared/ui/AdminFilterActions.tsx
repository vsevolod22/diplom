import { Button } from '@/shared/ui';

interface AdminFilterActionsProps {
  isPending?: boolean;
  onReset: () => void;
  resetLabel?: string;
  submitLabel?: string;
}

export const AdminFilterActions = ({
  isPending = false,
  onReset,
  resetLabel = 'Сбросить',
  submitLabel = 'Применить',
}: AdminFilterActionsProps) => {
  return (
    <div className="flex gap-3">
      <Button
        type="submit"
        disabled={isPending}
        size="md"
        className="flex-1 justify-center"
      >
        {submitLabel}
      </Button>
      <Button
        type="button"
        onClick={onReset}
        disabled={isPending}
        variant="secondary"
        size="md"
        className="flex-1 justify-center"
      >
        {resetLabel}
      </Button>
    </div>
  );
};
