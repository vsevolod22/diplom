import { memo } from 'react';
import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/shared/utils';

import { resolveAiChatThreadsPaneLabels } from '../ai-chat.constants';
import { formatAiChatThreadIdPreview } from './threads-pane.helpers';

interface ThreadsPaneProps {
  threadIds: string[];
  activeThreadId: string | null;
  isLoading: boolean;
  onSelectThread: (threadId: string) => void;
}

export const ThreadsPane = memo(
  ({ threadIds, activeThreadId, isLoading, onSelectThread }: ThreadsPaneProps) => {
    const { t } = useTranslation('ai-chat');
    const { titleLabel, loadingLabel, emptyLabel, formatThreadLabel } = resolveAiChatThreadsPaneLabels(t);

    return (
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-5 py-4">
        <div className="text-sm font-semibold text-text-tertiary">{titleLabel}</div>
        {isLoading ? (
          <div className="flex items-center gap-2 text-sm text-text-secondary">
            <Loader2 className="size-4 animate-spin" />
            {loadingLabel}
          </div>
        ) : threadIds.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-fill-tertiary bg-fill-secondary/40 p-4 text-sm text-text-secondary">
            {emptyLabel}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {threadIds.map((id, index) => {
              const isActive = activeThreadId === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectThread(id)}
                  className={cn(
                    'flex w-full flex-col gap-1 rounded-2xl border border-fill-quaternary bg-fill-secondary/30 px-4 py-3 text-left transition-colors hover:bg-fill-secondary',
                    isActive && 'border-primary/60 bg-fill-secondary',
                  )}
                >
                  <span className="text-sm font-semibold text-text-tertiary">
                    {formatThreadLabel(index + 1)}
                  </span>
                  <span className="text-xs text-text-secondary">{formatAiChatThreadIdPreview(id)}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  },
);

ThreadsPane.displayName = 'ThreadsPane';
