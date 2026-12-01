import i18n from '@/shared/config/i18n/i18n';

import { normalizeMeetingMentionIds } from '@/features/meetings/mentions';

import type { ConfirmDeleteHandler, MeetingComment } from '../types/chat.types';
import { getReplyParentId } from './comment-thread';

interface ReplyPlaceholderParams {
  isReplySubmitting: boolean;
  replyValue: string;
  parentAuthorLabel?: string | null;
}

export const getReplyPlaceholder = ({
  isReplySubmitting,
  replyValue,
  parentAuthorLabel,
}: ReplyPlaceholderParams) => {
  if (isReplySubmitting && replyValue.length > 0) {
    return i18n.t('meetings:comments.sending');
  }
  if (parentAuthorLabel) {
    return i18n.t('meetings:comments.reply_to', { author: parentAuthorLabel });
  }
  return i18n.t('meetings:comments.placeholder');
};

interface DeleteCommentParams {
  confirmDelete: ConfirmDeleteHandler;
  commentId: string;
  onDelete: (input: { id: string }) => Promise<void>;
}

export const deleteCommentWithConfirmation = async ({
  confirmDelete,
  commentId,
  onDelete,
}: DeleteCommentParams) => {
  const confirmed = await confirmDelete({
    message: i18n.t('meetings:comments.confirm_delete'),
  });
  if (!confirmed) {
    return;
  }
  await onDelete({ id: commentId });
};

interface SubmitReplyParams {
  replyValue: string;
  mentions: string[];
  canReply: boolean;
  comment: MeetingComment;
  depth: number;
  onReply: (input: { text: string; mentions: string[]; parentId: string }) => Promise<void>;
  onStart: () => void;
  onFinish: () => void;
  onReset: () => void;
}

export const submitReply = async ({
  replyValue,
  mentions,
  canReply,
  comment,
  depth,
  onReply,
  onStart,
  onFinish,
  onReset,
}: SubmitReplyParams) => {
  if (!canReply) {
    return;
  }
  const payload = replyValue.trim();
  if (!payload) {
    return;
  }
  onStart();
  try {
    await onReply({
      text: payload,
      mentions: normalizeMeetingMentionIds(mentions),
      parentId: getReplyParentId(comment, depth),
    });
    onReset();
  } finally {
    onFinish();
  }
};

interface SubmitEditParams {
  editValue: string;
  mentions: string[];
  commentId: string;
  onEdit: (input: { id: string; text: string; mentions: string[] }) => Promise<void>;
  onStart: () => void;
  onFinish: () => void;
  onSuccess: () => void;
}

export const submitEdit = async ({
  editValue,
  mentions,
  commentId,
  onEdit,
  onStart,
  onFinish,
  onSuccess,
}: SubmitEditParams) => {
  const payload = editValue.trim();
  if (!payload) {
    return;
  }
  onStart();
  try {
    await onEdit({
      id: commentId,
      text: payload,
      mentions: normalizeMeetingMentionIds(mentions),
    });
    onSuccess();
  } finally {
    onFinish();
  }
};
