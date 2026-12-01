import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { CommentsSidebarStatusViewModel } from '../model/types/comments-sidebar-ui.types';

export const CommentsSidebarStatus = ({
  isConnecting,
  errorMessage,
  onRetry,
}: CommentsSidebarStatusViewModel) => {
  const { t } = useTranslation('meetings');
  if (!isConnecting) {
    return null;
  }

  return (
    <div className="flex flex-col gap-3 border-b border-comment-sidebar-border px-6 py-3">
      <div className="flex items-center gap-2 rounded-lg bg-comment-chip-bg px-3 py-2 text-comment-secondary text-xs font-semibold">
        <Loader2 className="size-3.5 animate-spin" /> {t('comments.connecting')}
      </div>
      {errorMessage ? (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-danger text-xs">
          <span>{errorMessage}</span>
          <button
            type="button"
            className="rounded-md px-2 py-1 text-danger text-xs font-semibold outline outline-1 outline-danger/50 transition-colors hover:bg-danger/10"
            onClick={onRetry}
          >
            {t('comments.retry')}
          </button>
        </div>
      ) : null}
    </div>
  );
};
