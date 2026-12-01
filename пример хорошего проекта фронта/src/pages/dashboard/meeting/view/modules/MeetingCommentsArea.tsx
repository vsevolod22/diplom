import { useCurrentUser } from '@/features/auth';
import { type MeetingCommentQuote, useMeetingChat } from '@/features/meetings';
import { CommentsSidebar } from '@/features/meetings';
import type { SelectionQuotePayload } from '@/features/meetings';
import { resolveCanDeleteMeetingComments } from '@/features/meetings/comments/model/modules/comment-permissions';
import { buildMeetingMentionContext } from '@/features/meetings/mentions/model/mappers/meeting-mention-members';
import { Button } from '@/shared/ui';
import { MessageSquareMore } from 'lucide-react';
import { type Dispatch, type SetStateAction, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

interface MeetingCommentsAreaProps {
  meetingId?: string;
  meetingMembers?: unknown[] | string[] | null;
  isSidebarOpen: boolean;
  onSidebarChange: Dispatch<SetStateAction<boolean>>;
  canDeleteOthers?: boolean;
  pendingQuote: SelectionQuotePayload | null;
  onPendingQuoteClear: () => void;
  onRequestHighlight: (quote: MeetingCommentQuote | null) => void;
  onQuoteNavigate: (quote: MeetingCommentQuote) => void;
  preserveHighlightOnClose: boolean;
  onResetPreserveHighlight: () => void;
  navigationTargetCommentId: string | null;
  navigationTargetReplyToId: string | null;
  navigationTargetRequestId: number | null;
}

/**
 * Управляет боковой панелью комментариев встречи и подсветкой выбранных цитат.
 * Принимает состояние sidebar и callbacks навигации, возвращает JSX кнопки и панели комментариев.
 */
export const MeetingCommentsArea = ({
  meetingId,
  meetingMembers,
  isSidebarOpen,
  onSidebarChange,
  canDeleteOthers = false,
  pendingQuote,
  onPendingQuoteClear,
  onRequestHighlight,
  onQuoteNavigate,
  preserveHighlightOnClose,
  onResetPreserveHighlight,
  navigationTargetCommentId,
  navigationTargetReplyToId,
  navigationTargetRequestId,
}: MeetingCommentsAreaProps) => {
  const { t } = useTranslation('meetings');
  const { user: currentUser } = useCurrentUser();
  const resolvedCanDeleteOthers = resolveCanDeleteMeetingComments({
    canDeleteOthers,
    currentUserRole: currentUser?.role ?? null,
  });
  const mentionContext = useMemo(
    () =>
      buildMeetingMentionContext(meetingMembers, {
        excludedIds: [currentUser?.id ?? null],
      }),
    [currentUser?.id, meetingMembers],
  );
  const meetingChat = useMeetingChat({
    meetingId: meetingId ?? null,
    enabled: Boolean(meetingId),
    currentUser,
    canDeleteOthers: resolvedCanDeleteOthers,
  });

  const handleToggleSidebar = useCallback(() => {
    onSidebarChange((prev) => !prev);
  }, [onSidebarChange]);

  const handleSidebarClose = useCallback(() => {
    onSidebarChange(false);
    if (!preserveHighlightOnClose) {
      onRequestHighlight(null);
    } else {
      onResetPreserveHighlight();
    }
  }, [onRequestHighlight, onResetPreserveHighlight, onSidebarChange, preserveHighlightOnClose]);

  return (
    <>
      <Button
        type="button"
        onClick={handleToggleSidebar}
        aria-label={t('comments.title')}
        className="fixed right-0 z-30 inline-flex h-8.5 w-14 items-center gap-1 rounded-l-full border border-border bg-fill-secondary p-1.5 text-text-tertiary outline-1 outline-fill-tertiary transition-colors hover:bg-hover-secondary max-md:top-20 md:top-20 md:h-12.5 md:w-20 md:px-4 md:py-2 lg:gap-2"
      >
        <MessageSquareMore className="size-4 md:size-5" />
        <span className="font-medium text-xs md:font-semibold md:text-sm">{meetingChat.totalCount}</span>
      </Button>
      <CommentsSidebar
        open={isSidebarOpen}
        onClose={handleSidebarClose}
        chat={meetingChat}
        currentUserId={currentUser?.id ?? null}
        canDeleteOthers={resolvedCanDeleteOthers}
        pendingQuote={pendingQuote}
        onPendingQuoteClear={onPendingQuoteClear}
        onRequestHighlight={onRequestHighlight}
        onQuoteNavigate={onQuoteNavigate}
        targetCommentId={navigationTargetCommentId}
        targetReplyToId={navigationTargetReplyToId}
        targetRequestId={navigationTargetRequestId}
        mentionCandidates={mentionContext.candidates}
        mentionDirectory={mentionContext.directory}
      />
    </>
  );
};
