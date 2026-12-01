import ArrowElbowDownLeft from '@/shared/assets/icons/ArrowElbowDownLeft.svg?react';
import { cn } from '@/shared/utils';

import type { QuotePreviewProps } from '../model/types/comments-sidebar-ui.types';

export const QuotePreview = ({ text, className, variant = 'input', onClick }: QuotePreviewProps) => {
  if (variant === 'message') {
    return (
      <div
        className={cn(
          'mb-2.5 flex min-w-0 items-stretch gap-1',
          onClick && 'cursor-pointer rounded-sm transition-colors hover:bg-comment-quote-bg/60',
          className,
        )}
        role={onClick ? 'button' : undefined}
        tabIndex={onClick ? 0 : undefined}
        onClick={onClick}
        onKeyDown={(event) => {
          if (!onClick) {
            return;
          }
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onClick();
          }
        }}
      >
        <span className="w-0.5 flex-shrink-0 self-stretch bg-comment-timeline" />
        <div className="flex-1 break-all break-words whitespace-pre-wrap rounded-sm border border-comment-quote-border px-3 py-2 text-comment-secondary text-xs leading-5">
          &ldquo;{text}&rdquo;
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'inline-flex min-w-0 w-full items-center gap-2 rounded-2xl bg-comment-quote-bg text-comment-primary text-xs leading-4',
        className,
      )}
    >
      <ArrowElbowDownLeft className="size-5 shrink-0 text-comment-secondary" />
      <p className="min-w-0 truncate whitespace-nowrap text-comment-primary text-sm">&ldquo;{text}&rdquo;</p>
    </div>
  );
};
