import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/shared/utils';

import { flattenMeetingCommentThreads } from '../model/services/comment-thread';
import type { CommentsThreadProps } from '../model/types/comments-sidebar-ui.types';
import { CommentItem } from './CommentItem';
import { CommentsSkeleton } from './CommentsSkeleton';

export const CommentsThread = ({
  isLoading,
  comments,
  currentUserId,
  canDeleteOthers = false,
  onReply,
  onEdit,
  onDelete,
  onQuoteHover,
  onQuoteClick,
  onConfirmDelete,
  highlightedCommentId,
  onCommentElementChange,
  onHighlightedCommentDismiss,
  mentionCandidates,
  mentionDirectory,
}: CommentsThreadProps) => {
  const { t } = useTranslation('meetings');
  const threadBuckets = useMemo(() => flattenMeetingCommentThreads(comments), [comments]);

  if (isLoading) {
    return <CommentsSkeleton />;
  }

  if (comments.length === 0) {
    return (
      <div className="grid h-full w-full place-content-center">
        <span className="font-medium text-text-secondary">{t('comments.empty')}</span>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-0" role="list">
      {threadBuckets.map((thread, index) => {
        const isFirst = index === 0;
        return (
          <ul
            key={`thread-${thread[0]?.comment.id ?? index}`}
            className={cn('flex flex-col border-comment-sidebar-border px-6 py-4', !isFirst && 'border-t')}
          >
            {thread.map(({ comment, depth, parentAuthorLabel }) => (
              <CommentItem
                key={comment.id}
                comment={comment}
                currentUserId={currentUserId}
                canDeleteOthers={canDeleteOthers}
                onReply={onReply}
                onEdit={onEdit}
                onDelete={onDelete}
                onQuoteHover={onQuoteHover}
                onQuoteClick={onQuoteClick}
                onConfirmDelete={onConfirmDelete}
                depth={depth}
                parentAuthorLabel={parentAuthorLabel}
                isHighlighted={highlightedCommentId === comment.id}
                onElementChange={onCommentElementChange}
                onHighlightedCommentDismiss={onHighlightedCommentDismiss}
                mentionCandidates={mentionCandidates}
                mentionDirectory={mentionDirectory}
              />
            ))}
          </ul>
        );
      })}
    </div>
  );
};
