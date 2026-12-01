import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  type ConfirmDeleteHandler,
  type DeleteCommentInput,
  type EditCommentInput,
  type MeetingCommentQuote,
} from '../types/chat.types';
import { isMeetingChatConnecting } from '../modules/meeting-chat-state';
import {
  type CommentReplyInput,
  type CommentInputSubmitValue,
  type CommentsSidebarConfirmState,
  type UseCommentsSidebarControllerParams,
  type UseCommentsSidebarControllerResult,
} from '../types/comments-sidebar-ui.types';
import {
  type PendingCommentTarget,
  resolvePendingCommentHighlight,
  resolvePendingCommentTarget,
} from '../modules/comments-sidebar-target';

export const useCommentsSidebarController = ({
  open,
  chat,
  pendingQuote,
  onRequestHighlight,
  onQuoteNavigate,
  onConfirmDelete,
  targetCommentId,
  targetReplyToId,
  targetRequestId,
}: UseCommentsSidebarControllerParams): UseCommentsSidebarControllerResult => {
  const { t } = useTranslation('meetings');
  const suppressHoverClearRef = useRef(false);
  const commentsContainerRef = useRef<HTMLDivElement | null>(null);
  const commentElementsRef = useRef<Map<string, HTMLLIElement>>(new Map());
  const pendingTargetRef = useRef<PendingCommentTarget | null>(null);
  const processedTargetRequestRef = useRef<number | null>(null);
  const confirmResolverRef = useRef<((result: boolean) => void) | null>(null);

  const {
    comments,
    status,
    errorMessage,
    isInitialLoading,
    addComment,
    editComment,
    deleteComment,
    refresh,
  } = chat;
  const isConnecting = isMeetingChatConnecting(status);
  const [highlightedCommentId, setHighlightedCommentId] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<CommentsSidebarConfirmState>({
    open: false,
    message: '',
  });

  useEffect(() => {
    if (pendingQuote) {
      onRequestHighlight?.(pendingQuote);
    }
  }, [onRequestHighlight, pendingQuote]);

  useEffect(() => {
    if (open) {
      return;
    }

    setHighlightedCommentId(null);
    pendingTargetRef.current = null;
  }, [open]);

  useEffect(() => {
    if (!open || targetRequestId === null || targetRequestId === undefined) {
      return;
    }

    if (processedTargetRequestRef.current === targetRequestId) {
      return;
    }

    processedTargetRequestRef.current = targetRequestId;

    const pendingTarget = resolvePendingCommentTarget({
      targetCommentId,
      targetReplyToId,
    });
    if (!pendingTarget) {
      pendingTargetRef.current = null;
      return;
    }

    pendingTargetRef.current = pendingTarget;
    setHighlightedCommentId(null);
  }, [open, targetCommentId, targetReplyToId, targetRequestId]);

  const handleCommentElementChange = useCallback((commentId: string, element: HTMLLIElement | null) => {
    if (element) {
      commentElementsRef.current.set(commentId, element);
      return;
    }

    commentElementsRef.current.delete(commentId);
  }, []);

  const handleHighlightedCommentDismiss = useCallback((commentId: string) => {
    setHighlightedCommentId((current) => (current === commentId ? null : current));
  }, []);

  useEffect(() => {
    if (!open) {
      return;
    }

    const pendingTarget = pendingTargetRef.current;
    const container = commentsContainerRef.current;
    if (!pendingTarget || !container) {
      return;
    }

    const resolveElement = (commentId: string): HTMLLIElement | null => {
      const element = commentElementsRef.current.get(commentId);
      return element && container.contains(element) ? element : null;
    };

    const highlightedTargetId = resolvePendingCommentHighlight(
      pendingTarget,
      (commentId) => resolveElement(commentId) !== null,
    );
    if (highlightedTargetId) {
      const highlightedElement = resolveElement(highlightedTargetId);
      highlightedElement?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      setHighlightedCommentId(highlightedTargetId);
      pendingTargetRef.current = null;
      return;
    }

    if (!isInitialLoading) {
      pendingTargetRef.current = null;
    }
  }, [comments, isInitialLoading, open, targetRequestId]);

  const handleAddComment = useCallback(async ({ text, mentions }: CommentInputSubmitValue) => {
    const payload = text.trim();
    if (!payload) {
      return;
    }

    await addComment({
      text: payload,
      mentions,
      quote: pendingQuote ?? undefined,
    });
  }, [addComment, pendingQuote]);

  const handleReply = useCallback(
    async ({ text, mentions, parentId }: CommentReplyInput) =>
      addComment({ text, mentions, parentId }),
    [addComment],
  );
  const handleEdit = useCallback(async (input: EditCommentInput) => editComment(input), [editComment]);
  const handleDelete = useCallback(
    async (input: DeleteCommentInput) => deleteComment(input),
    [deleteComment],
  );

  const handleQuoteHover = useCallback(
    (quote: MeetingCommentQuote | null) => {
      if (!quote && suppressHoverClearRef.current) {
        suppressHoverClearRef.current = false;
        return;
      }
      onRequestHighlight?.(quote);
    },
    [onRequestHighlight],
  );

  const handleQuoteNavigate = useCallback(
    (quote: MeetingCommentQuote) => {
      suppressHoverClearRef.current = true;
      onQuoteNavigate?.(quote);
    },
    [onQuoteNavigate],
  );

  const confirmDelete = useMemo<ConfirmDeleteHandler>(() => {
    if (onConfirmDelete) {
      return onConfirmDelete;
    }

    return ({ message }) =>
      new Promise<boolean>((resolve) => {
        confirmResolverRef.current = resolve;
        setConfirmState({
          open: true,
          message: message || t('comments.confirm_delete'),
        });
      });
  }, [onConfirmDelete, t]);

  const handleConfirmDialogConfirm = useCallback(() => {
    confirmResolverRef.current?.(true);
    confirmResolverRef.current = null;
    setConfirmState({ open: false, message: '' });
  }, []);

  const handleConfirmDialogCancel = useCallback(() => {
    confirmResolverRef.current?.(false);
    confirmResolverRef.current = null;
    setConfirmState({ open: false, message: '' });
  }, []);

  return {
    comments,
    status,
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
  };
};
