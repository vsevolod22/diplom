import { Button } from '@/shared/ui';
import { cn } from '@/shared/utils';

interface AskAiButtonProps {
  onClick: () => void;
  className?: string;
}

export const AskAiButton = ({ onClick, className }: AskAiButtonProps) => (
  <Button
    type="button"
    onClick={onClick}
    className={cn(
      'fixed right-6 bottom-6 rounded-2xl bg-linear-to-r from-purple-400 via-indigo-500 to-primary px-7 py-2 font-medium text-base text-white leading-5 transition-opacity hover:opacity-90',
      className,
    )}
  >
    Ask AI
  </Button>
);
