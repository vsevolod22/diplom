import { useEffect, type HTMLAttributes } from 'react';
import {
  Progress,
  ProgressTrack,
  ProgressValue,
} from '@/shared/ui/animate-ui/components/base/progress';
import { cn } from '@/shared/utils';

export interface ProcessingStateProps extends HTMLAttributes<HTMLDivElement> {
  label: string;
  progress?: number | null;
  stageLabel?: string | null;
  progressKey?: string;
}

const progressSnapshots = new Map<string, number>();

/**
 * Показывает унифицированный progress-state для summary и transcript processing.
 * @returns Плашку состояния с анимируемым процентом и optional stage label.
 */
export const ProcessingState = ({
  label,
  progress,
  stageLabel,
  progressKey,
  className,
  ...props
}: ProcessingStateProps) => {
  const hasProgress = typeof progress === 'number' && Number.isFinite(progress);
  const safeProgress = hasProgress ? Math.min(100, Math.max(0, progress)) : 0;
  const roundedProgress = Math.round(safeProgress);
  const snapshotKey = progressKey ?? label;
  const previousProgress = hasProgress ? progressSnapshots.get(snapshotKey) : null;
  const fromProgress = typeof previousProgress === 'number' ? previousProgress : safeProgress;

  useEffect(() => {
    if (!hasProgress) {
      return;
    }
    // Сохраняет последний прогресс по ключу, чтобы следующая анимация не стартовала с нуля.
    progressSnapshots.set(snapshotKey, safeProgress);
  }, [hasProgress, safeProgress, snapshotKey]);

  return (
    <div
      className={cn(
        'rounded-2xl border border-dashed border-fill-tertiary bg-fill-secondary/40 p-4 text-sm text-text-secondary',
        className,
      )}
      {...props}
    >
      <Progress
        value={hasProgress ? safeProgress : null}
        min={0}
        max={100}
        aria-label={label}
        aria-valuetext={hasProgress ? `${roundedProgress}%` : undefined}
      >
        <div className="flex items-center justify-between gap-3">
          <span>{label}</span>
          {hasProgress && (
            <span className="text-xs font-medium text-text-tertiary">
              <ProgressValue
                className="text-xs font-medium text-text-tertiary"
                fromNumber={fromProgress}
              />
              %
            </span>
          )}
        </div>
        {stageLabel && <div className="mt-1 text-xs text-text-tertiary">{stageLabel}</div>}
        <ProgressTrack className="mt-3" />
      </Progress>
    </div>
  );
};
