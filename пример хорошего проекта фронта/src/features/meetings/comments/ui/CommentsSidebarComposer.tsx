import { X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { CommentsSidebarComposerViewModel } from '../model/types/comments-sidebar-ui.types';
import { CommentInput } from './CommentComposer';
import { QuotePreview } from './QuotePreview';

export const CommentsSidebarComposer = ({
  pendingQuote,
  onPendingQuoteClear,
  onRequestHighlight,
  onSubmit,
  mentionCandidates,
  mentionDirectory,
}: CommentsSidebarComposerViewModel) => {
  const { t } = useTranslation('meetings');
  const latestPendingQuoteRef = useRef(pendingQuote ?? null);
  const [commentValue, setCommentValue] = useState('');
  const [isSubmittingComment, setIsSubmittingComment] = useState(false);

  useEffect(() => {
    latestPendingQuoteRef.current = pendingQuote ?? null;
  }, [pendingQuote]);

  const handleSubmit = useCallback(
    async (input: Parameters<typeof onSubmit>[0]) => {
      const payload = input.text.trim();
      if (!payload) {
        return;
      }

      const submittedValue = input.text;
      const quoteToSend = pendingQuote ?? null;
      setIsSubmittingComment(true);
      try {
        await onSubmit({
          ...input,
          text: payload,
        });
        let shouldResetComposer = false;
        setCommentValue((current) => {
          shouldResetComposer = current === submittedValue;
          return shouldResetComposer ? '' : current;
        });
        if (quoteToSend && shouldResetComposer && latestPendingQuoteRef.current === quoteToSend) {
          onPendingQuoteClear?.();
          onRequestHighlight?.(null);
        }
      } finally {
        setIsSubmittingComment(false);
      }
    },
    [onPendingQuoteClear, onRequestHighlight, onSubmit, pendingQuote],
  );

  return (
    <div className="border-t border-comment-sidebar-border px-6 py-4">
      {pendingQuote ? (
        <div className="relative mb-3">
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-1">
              <p className="text-text-comment-secondary text-xs font-medium leading-4">
                {t('comments.quote_to_text')}
              </p>
            </div>
            {onPendingQuoteClear ? (
              <button
                type="button"
                aria-label={t('comments.cancel_comment')}
                className="absolute right-0 top-[-0.3125rem] flex size-7 items-center justify-center rounded-full text-comment-secondary transition-colors"
                onClick={() => {
                  onPendingQuoteClear();
                  onRequestHighlight?.(null);
                }}
              >
                <X className="size-3.5" />
              </button>
            ) : null}
          </div>
          <div className="mt-3 flex w-full items-center rounded-xl border border-comment-quote-border bg-comment-quote-bg px-3 py-2">
            <QuotePreview text={pendingQuote.text} />
          </div>
        </div>
      ) : null}
      <CommentInput
        value={commentValue}
        onChange={setCommentValue}
        placeholder={pendingQuote ? t('comments.quote_input_placeholder') : t('comments.input_placeholder')}
        isSubmitting={isSubmittingComment}
        onSubmit={handleSubmit}
        mentionCandidates={mentionCandidates}
        mentionDirectory={mentionDirectory}
      />
    </div>
  );
};
