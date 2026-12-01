import { X } from 'lucide-react';
import { type CSSProperties, useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { useIsMobile } from '@/shared/hooks';
import { Drawer, DrawerClose, DrawerContent } from '@/shared/ui/Drawer/Drawer';
import { UnsavedChangesDialog } from '@/shared/ui/UnsavedChangesDialog/UnsavedChangesDialog';
import { cn } from '@/shared/utils';

import type { CommentsSidebarProps } from '../../model/types/comments-sidebar-ui.types';
import { useCommentsSidebarController } from '../../model/hooks/use-comments-sidebar-controller';
import { CommentsSidebarComposer } from '../../ui/CommentsSidebarComposer';
import { CommentsSidebarStatus } from '../../ui/CommentsSidebarStatus';
import { CommentsThread } from '../../ui/CommentsThread';

export const CommentsSidebar = ({
  open,
  onClose,
  chat,
  currentUserId,
  canDeleteOthers = false,
  pendingQuote,
  onPendingQuoteClear,
  onRequestHighlight,
  onQuoteNavigate,
  onConfirmDelete,
  targetCommentId,
  targetReplyToId,
  targetRequestId,
  mentionCandidates,
  mentionDirectory,
}: CommentsSidebarProps) => {
  const { t } = useTranslation('meetings');
  const isMobile = useIsMobile(1100);
  const {
    comments,
    errorMessage,
    isInitialLoading,
    refresh,
    isConnecting,
    highlightedCommentId,
    confirmState,
    commentsContainerRef,
    confirmDelete,
    handleCommentElementChange,
    handleHighlightedCommentDismiss,
    handleAddComment,
    handleReply,
    handleEdit,
    handleDelete,
    handleQuoteHover,
    handleQuoteNavigate,
    handleConfirmDialogConfirm,
    handleConfirmDialogCancel,
  } = useCommentsSidebarController({
    open,
    chat,
    pendingQuote,
    onRequestHighlight,
    onQuoteNavigate,
    onConfirmDelete,
    targetCommentId,
    targetReplyToId,
    targetRequestId,
  });

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      onRequestHighlight?.(null);
      onClose();
    }
  };

  useEffect(() => {
    if (isMobile || !open) {
      return;
    }
    const body = document.body;
    const clearPointerBlock = () => {
      if (body.style.pointerEvents === 'none') {
        body.style.pointerEvents = '';
      }
    };

    clearPointerBlock();
    const observer = new MutationObserver(clearPointerBlock);
    observer.observe(body, { attributes: true, attributeFilter: ['style'] });

    return () => observer.disconnect();
  }, [isMobile, open]);

  const drawerMotionStyle: CSSProperties = {
    animationDuration: '1.2s',
    animationTimingFunction: 'cubic-bezier(0.16, 1, 0.3, 1)',
    transitionDuration: '1.2s',
    transitionTimingFunction: 'cubic-bezier(0.16, 1, 0.3, 1)',
  };

  return (
    <>
      <Drawer
        open={open}
        onOpenChange={handleOpenChange}
        direction="right"
        modal={isMobile ? undefined : false}
        key={isMobile ? 'comments-drawer-mobile' : 'comments-drawer-desktop'}
      >
        <DrawerContent
          overlayClassName="comments-overlay-slow"
          overlayStyle={drawerMotionStyle}
          className={cn(
            'comments-drawer-slow h-screen max-h-screen rounded-none border-border border-l bg-comment-sidebar-bg p-0 max-sm:w-82 sm:max-w-sm lg:w-75 xl:w-82',
            !isMobile &&
              'data-[vaul-drawer-direction=right]:top-(--header-height) data-[vaul-drawer-direction=right]:h-(--main-height)',
          )}
          style={drawerMotionStyle}
        >
          <div className="flex h-full flex-col">
            <div className="relative z-20 flex items-center justify-between border-b border-comment-sidebar-border bg-comment-sidebar-bg px-6 py-4 lg:pb-4 lg:pt-9">
              <h3 className="text-comment-primary text-xl">{t('comments.title')}</h3>
              <DrawerClose asChild>
                <button
                  type="button"
                  aria-label={t('comments.close')}
                  className="absolute right-4 flex size-8 items-center justify-center rounded-full text-comment-secondary transition-colors cursor-pointer lg:top-2"
                  onClick={() => {
                    onRequestHighlight?.(null);
                  }}
                >
                  <X className="size-5" />
                </button>
              </DrawerClose>
            </div>
            <CommentsSidebarStatus
              isConnecting={isConnecting}
              errorMessage={errorMessage}
              onRetry={refresh}
            />

            <div
              ref={commentsContainerRef}
              data-comments-scroll-container="true"
              className="flex-1 overflow-y-auto"
            >
              <CommentsThread
                isLoading={isInitialLoading}
                comments={comments}
                currentUserId={currentUserId}
                canDeleteOthers={canDeleteOthers}
                onReply={handleReply}
                onEdit={handleEdit}
                onDelete={handleDelete}
                onQuoteHover={handleQuoteHover}
                onQuoteClick={handleQuoteNavigate}
                onConfirmDelete={confirmDelete}
                highlightedCommentId={highlightedCommentId}
                onCommentElementChange={handleCommentElementChange}
                onHighlightedCommentDismiss={handleHighlightedCommentDismiss}
                mentionCandidates={mentionCandidates}
                mentionDirectory={mentionDirectory}
              />
            </div>
            <CommentsSidebarComposer
              pendingQuote={pendingQuote}
              onPendingQuoteClear={onPendingQuoteClear}
              onRequestHighlight={onRequestHighlight}
              onSubmit={handleAddComment}
              mentionCandidates={mentionCandidates}
              mentionDirectory={mentionDirectory}
            />
          </div>
        </DrawerContent>
      </Drawer>
      <UnsavedChangesDialog
        open={confirmState.open}
        title={confirmState.message || t('comments.confirm_delete')}
        confirmLabel={t('global:common.delete')}
        cancelLabel={t('global:common.cancel')}
        onConfirm={handleConfirmDialogConfirm}
        onCancel={handleConfirmDialogCancel}
      />
    </>
  );
};
