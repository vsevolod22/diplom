import { buildMeetingMentionTextFragments } from '@/features/meetings/mentions';
import { Loader2 } from 'lucide-react';
import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import ArrowElbowDownLeft from '@/shared/assets/icons/ArrowElbowDownLeft.svg?react';
import { Avatar, AvatarFallback, AvatarImage } from '@/shared/ui';
import { cn, formatRelativeTime, getInitials } from '@/shared/utils';

import { useCommentItem } from '../model/hooks/use-comment-item';
import type { CommentItemProps } from '../model/types/comments-sidebar-ui.types';
import { CommentActions } from './CommentActions';
import { CommentInput } from './CommentComposer';
import { QuotePreview } from './QuotePreview';

export const CommentItem = ({
  comment,
  currentUserId,
  canDeleteOthers = false,
  onReply,
  onEdit,
  onDelete,
  onQuoteHover,
  onQuoteClick,
  depth = 0,
  parentAuthorLabel,
  onConfirmDelete,
  isHighlighted = false,
  onElementChange,
  onHighlightedCommentDismiss,
  mentionCandidates,
  mentionDirectory,
}: CommentItemProps) => {
  const { t } = useTranslation('meetings');
  const {
    label,
    ownComment,
    commentContent,
    pending,
    canReply,
    replyValue,
    setReplyValue,
    isReplySubmitting,
    replyPlaceholder,
    handleReplySubmit,
    isEditing,
    toggleEditing,
    cancelEditing,
    editValue,
    setEditValue,
    isEditSubmitting,
    handleEditSubmit,
    handleDelete,
  } = useCommentItem({
    comment,
    currentUserId,
    depth,
    parentAuthorLabel,
    onReply,
    onEdit,
    onDelete,
    onConfirmDelete,
  });
  const commentParagraphFragments = useMemo(
    () =>
      commentContent.map((paragraph, paragraphIndex) =>
        buildMeetingMentionTextFragments({
          text: paragraph,
          mentionIds: comment.mentions,
          directory: mentionDirectory ?? new Map(),
          keyPrefix: `${comment.id}-paragraph-${paragraphIndex}`,
        }),
      ),
    [comment.id, comment.mentions, commentContent, mentionDirectory],
  );

  const canDelete = ownComment || canDeleteOthers;
  const showActions = ownComment || canDeleteOthers;
  const handleMentionCopy = useCallback(
    async (mentionText: string) => {
      if (typeof navigator === 'undefined' || !navigator.clipboard) {
        return;
      }

      try {
        await navigator.clipboard.writeText(mentionText);
      } catch {
        // noop
      }
    },
    [],
  );

  return (
    <li
      className="flex flex-col gap-2"
      data-comment-id={comment.id}
      ref={(element) => {
        onElementChange?.(comment.id, element);
      }}
    >
      <div
        className={cn(
          'group relative flex flex-col rounded-2xl px-0 py-2 transition-colors',
          isHighlighted &&
            'ring-1 ring-[rgba(36,99,235,0.75)] shadow-[0_0_0_1px_rgba(36,99,235,0.55),0_0_14px_rgba(36,99,235,0.45)]',
        )}
        onClick={() => {
          if (!isHighlighted) {
            return;
          }

          onHighlightedCommentDismiss?.(comment.id);
        }}
        onMouseEnter={() => {
          if (comment.quote) {
            onQuoteHover?.(comment.quote);
          }
        }}
        onMouseLeave={() => {
          if (comment.quote) {
            onQuoteHover?.(null);
          }
        }}
      >
        {showActions ? (
          <CommentActions
            onEdit={ownComment ? toggleEditing : undefined}
            onDelete={canDelete ? handleDelete : undefined}
          />
        ) : null}
        {parentAuthorLabel && (
          <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-text-comment-secondary">
            <ArrowElbowDownLeft className="size-3.5 fill-text-comment-secondary text-text-comment-secondary" />
            <span>{t('comments.reply_to', { author: parentAuthorLabel })}</span>
          </div>
        )}
        <div className="flex items-start gap-3">
          <Avatar size="sm" className="mt-[-0.0625rem] rounded-md">
            {comment.author.avatarUrl ? (
              <AvatarImage src={comment.author.avatarUrl} alt={label} />
            ) : (
              <AvatarFallback className="text-xs font-semibold bg-comment-accent text-comment-primary">
                {getInitials(label) || '—'}
              </AvatarFallback>
            )}
          </Avatar>
          <div className="flex-1">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold text-comment-primary">{label}</p>
              <span className="flex items-center justify-center text-text-comment-secondary text-xs">
                {formatRelativeTime(comment.createdAt)}
              </span>
            </div>
            {comment.quote && (
              <QuotePreview
                text={comment.quote.text}
                variant="message"
                onClick={() => {
                  if (comment.quote) {
                    onQuoteClick?.(comment.quote);
                  }
                }}
              />
            )}
            {commentParagraphFragments.map((paragraphFragments, paragraphIndex) => (
              <p
                key={`${comment.id}-paragraph-${paragraphIndex}`}
                className="break-word break-words whitespace-pre-line text-comment-primary text-sm leading-5"
              >
                {paragraphFragments.map((fragment) =>
                  fragment.type === 'mention' ? (
                    <button
                      key={fragment.key}
                      type="button"
                      className="inline cursor-pointer rounded-md bg-comment-accent/15 px-0.5 font-semibold text-comment-primary transition-colors hover:bg-comment-accent/25 active:bg-comment-accent/30 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
                      aria-label={t('comments.copy_mention_aria', {
                        defaultValue: 'Скопировать упоминание',
                      })}
                      title={t('edit_review.actions.copy')}
                      onClick={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        void handleMentionCopy(fragment.value);
                      }}
                    >
                      {fragment.value}
                    </button>
                  ) : (
                    <span key={fragment.key}>{fragment.value}</span>
                  ),
                )}
              </p>
            ))}
            <div className="mt-2 flex flex-wrap items-center gap-4 text-comment-secondary text-xs font-semibold">
              {pending && (
                <span className="inline-flex items-center gap-1">
                  <Loader2 className="size-3 animate-spin" /> {t('comments.sending')}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {isEditing && (
        <CommentInput
          value={editValue}
          onChange={setEditValue}
          placeholder={t('comments.edit_placeholder')}
          submitLabel={t('comments.save')}
          isSubmitting={isEditSubmitting}
          onSubmit={handleEditSubmit}
          onCancel={cancelEditing}
          disabled={isEditSubmitting}
          initialMentionIds={comment.mentions}
          mentionCandidates={mentionCandidates}
          mentionDirectory={mentionDirectory}
        />
      )}

      {canReply && (
        <CommentInput
          value={replyValue}
          onChange={setReplyValue}
          onSubmit={handleReplySubmit}
          placeholder={replyPlaceholder}
          disabled={isReplySubmitting}
          sizeVariant="compact"
          mentionCandidates={mentionCandidates}
          mentionDirectory={mentionDirectory}
        />
      )}
    </li>
  );
};
