import { cn } from '@/shared/utils';

interface InfoBadgeProps {
  text: string;
  className?: string;
}

/**
 * Универсальный информационный бейдж с иконкой
 */
export const InfoAlert = ({ text, className }: InfoBadgeProps) => {
  if (!text) {
    return null;
  }

  return (
    <div
      className={cn(
        '-outline-offset-1 flex items-start gap-3 rounded-2xl bg-fill-secondary p-3 outline-1 outline-fill-quaternary',
        className,
      )}
    >
      <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary">
        <div className="text-on-primary">!</div>
      </div>
      <p className="flex-1 py-0.5 font-medium text-sm text-text-tertiary leading-5">{text}</p>
    </div>
  );
};
