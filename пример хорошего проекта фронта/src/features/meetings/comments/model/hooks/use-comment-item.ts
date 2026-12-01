import { useCallback, useEffect, useMemo, useState } from 'react';

import type { ConfirmDeleteHandler, MeetingComment } from '../types/chat.types';
import type { CommentInputSubmitValue } from '../types/comments-sidebar-ui.types';
import {
  canReplyToComment,
  getAuthorLabel,
  getCommentContent,
  isOwnComment,
} from '../services/comment-thread';
import {
  deleteCommentWithConfirmation,
  getReplyPlaceholder,
  submitEdit,
  submitReply,
} from '../services/comment-item-interactions';

interface UseCommentItemParams {
  comment: MeetingComment;
  currentUserId?: string | null;
  depth: number;
  parentAuthorLabel?: string | null;
  onReply: (input: { text: string; mentions: string[]; parentId: string }) => Promise<void>;
  onEdit: (input: { id: string; text: string; mentions: string[] }) => Promise<void>;
  onDelete: (input: { id: string }) => Promise<void>;
  onConfirmDelete: ConfirmDeleteHandler;
}

export const useCommentItem = ({
  comment,
  currentUserId,
  depth,
  parentAuthorLabel,
  onReply,
  onEdit,
  onDelete,
  onConfirmDelete,
}: UseCommentItemParams) => {
  const [replyValue, setReplyValue] = useState('');
  const [isReplySubmitting, setIsReplySubmitting] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState(comment.text ?? '');
  const [isEditSubmitting, setIsEditSubmitting] = useState(false);

  useEffect(() => {
    setEditValue(comment.text ?? '');
  }, [comment.text]);

  const label = useMemo(() => getAuthorLabel(comment), [comment]);
  const ownComment = useMemo(() => isOwnComment(comment, currentUserId), [comment, currentUserId]);
  const canReply = useMemo(
    () => canReplyToComment(depth) && comment.children.length === 0,
    [comment.children.length, depth],
  );
  const commentContent = useMemo(() => getCommentContent(comment.text), [comment.text]);
  const pending = comment.meta?.isPending;

  const replyPlaceholder = useMemo(
    () => getReplyPlaceholder({ isReplySubmitting, replyValue, parentAuthorLabel }),
    [isReplySubmitting, replyValue, parentAuthorLabel],
  );

  const handleDelete = useCallback(async () => {
    await deleteCommentWithConfirmation({
      confirmDelete: onConfirmDelete,
      commentId: comment.id,
      onDelete,
    });
  }, [comment.id, onDelete, onConfirmDelete]);

  const handleReplySubmit = useCallback(async ({ text, mentions }: CommentInputSubmitValue) => {
    await submitReply({
      replyValue: text,
      mentions,
      canReply,
      comment,
      depth,
      onReply,
      onStart: () => setIsReplySubmitting(true),
      onFinish: () => setIsReplySubmitting(false),
      onReset: () => setReplyValue(''),
    });
  }, [canReply, comment, depth, onReply]);

  const handleEditSubmit = useCallback(async ({ text, mentions }: CommentInputSubmitValue) => {
    await submitEdit({
      editValue: text,
      mentions,
      commentId: comment.id,
      onEdit,
      onStart: () => setIsEditSubmitting(true),
      onFinish: () => setIsEditSubmitting(false),
      onSuccess: () => setIsEditing(false),
    });
  }, [comment.id, onEdit]);

  const toggleEditing = useCallback(() => {
    setIsEditing((prev) => !prev);
  }, []);

  const cancelEditing = useCallback(() => {
    setIsEditing(false);
    setEditValue(comment.text ?? '');
  }, [comment.text]);

  return {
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
  };
};
