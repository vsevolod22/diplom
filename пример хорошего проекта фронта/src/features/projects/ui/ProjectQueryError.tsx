import { Button } from '@/shared/ui';
import { cn } from '@/shared/utils';

interface ProjectQueryErrorProps {
  message?: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}

/**
 * Показывает локальную ошибку загрузки секции с возможностью повторить запрос.
 */
export const ProjectQueryError = ({
  message,
  onRetry,
  retryLabel = 'Retry',
  className,
}: ProjectQueryErrorProps) => {
  if (!message) {
    return null;
  }

  return (
    <div
      className={cn(
        'flex flex-col items-start gap-3 rounded-2xl border border-danger/20 bg-danger/5 p-4',
        className,
      )}
    >
      <p className="font-medium text-sm text-text-tertiary">{message}</p>
      {onRetry ? (
        <Button type="button" variant="secondary" onClick={onRetry}>
          {retryLabel}
        </Button>
      ) : null}
    </div>
  );
};
