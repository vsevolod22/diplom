import { type QueryClient, type QueryKey } from '@tanstack/react-query';
import { toast } from 'sonner';

import { normalizeMeetingMentionIds } from '@/features/meetings/mentions';
import i18n from '@/shared/config/i18n/i18n';

import {
  ChatAction,
  type AddCommentInput,
  type DeleteCommentInput,
  type EditCommentInput,
  type MeetingChatCurrentUser,
  type MeetingCommentTree,
} from '../types/chat.types';
import {
  createOptimisticComment,
  findCommentById,
  mapQuoteToPayloadFields,
  removeCommentFromTree,
  updateCommentInTree,
  upsertCommentInTree,
} from '../mappers/chat-tree';
import { buildCommentHtmlPayload } from './meeting-chat-formatting';
import { type MeetingChatAdapter } from '../api/chat-query-adapter';

interface MeetingChatDeps {
  meetingId?: string | null;
  currentUser?: MeetingChatCurrentUser | null;
  canDeleteOthers?: boolean;
  activeQueryKey: QueryKey;
  queryClient: QueryClient;
  getAdapter: () => MeetingChatAdapter | null;
  safeUpdateTree: (updater: (tree: MeetingCommentTree) => MeetingCommentTree) => void;
}

export const createAddCommentCommand = ({
  meetingId,
  currentUser,
  getAdapter,
  safeUpdateTree,
}: Pick<MeetingChatDeps, 'meetingId' | 'currentUser' | 'getAdapter' | 'safeUpdateTree'>) => {
  return async ({ text, mentions, parentId = null, quote }: AddCommentInput) => {
    if (!meetingId) {
      return;
    }
    const trimmed = text.trim();
    if (!trimmed) {
      toast.error(i18n.t('meetings:comments.validation_required'));
      return;
    }

    const tempId = crypto.randomUUID();
    const normalizedMentions = normalizeMeetingMentionIds(mentions);
    const quoteResult = mapQuoteToPayloadFields(quote);
    const formattedText = buildCommentHtmlPayload(trimmed, quoteResult?.quote ?? null);
    const optimistic = createOptimisticComment({
      id: tempId,
      meetingId,
      parentId,
      text: trimmed,
      mentions: normalizedMentions,
      user: currentUser ?? null,
      quote: quoteResult?.quote,
    });

    safeUpdateTree((tree) => upsertCommentInTree(tree, optimistic));

    getAdapter()?.send(ChatAction.CommentAdd, {
      id: tempId,
      parent_id: parentId,
      meeting_id: meetingId,
      text: formattedText,
      mentions: normalizedMentions,
      ...(quoteResult?.payload ?? {}),
    });
  };
};

export const createEditCommentCommand = ({
  meetingId,
  currentUser,
  activeQueryKey,
  queryClient,
  getAdapter,
  safeUpdateTree,
}: Pick<
  MeetingChatDeps,
  'meetingId' | 'currentUser' | 'activeQueryKey' | 'queryClient' | 'getAdapter' | 'safeUpdateTree'
>) => {
  return async ({ id, text, mentions }: EditCommentInput) => {
    if (!meetingId) {
      return;
    }
    const trimmed = text.trim();
    if (!trimmed) {
      toast.error(i18n.t('meetings:comments.validation_required'));
      return;
    }

    const tree = queryClient.getQueryData<MeetingCommentTree>(activeQueryKey) ?? [];
    const target = findCommentById(tree, id);
    if (!target) {
      toast.error(i18n.t('meetings:comments.not_found'));
      getAdapter()?.requestTree();
      return;
    }

    if (target.author.id && currentUser?.id && target.author.id !== currentUser.id) {
      toast.error(i18n.t('meetings:comments.edit_not_author'));
      return;
    }

    const normalizedMentions = normalizeMeetingMentionIds(mentions);
    safeUpdateTree((currentTree) =>
      updateCommentInTree(currentTree, {
        id,
        text: trimmed,
        mentions: normalizedMentions,
        meta: {
          ...(target.meta ?? {}),
          isPending: true,
        },
      }),
    );

    const quotePayload = mapQuoteToPayloadFields(target.quote);
    const formattedText = buildCommentHtmlPayload(trimmed, quotePayload?.quote ?? null);

    getAdapter()?.send(ChatAction.CommentEdit, {
      id,
      text: formattedText,
      mentions: normalizedMentions,
      ...(quotePayload?.payload ?? {}),
    });
  };
};

export const createDeleteCommentCommand = ({
  meetingId,
  currentUser,
  canDeleteOthers = false,
  activeQueryKey,
  queryClient,
  getAdapter,
  safeUpdateTree,
}: Pick<
  MeetingChatDeps,
  | 'meetingId'
  | 'currentUser'
  | 'canDeleteOthers'
  | 'activeQueryKey'
  | 'queryClient'
  | 'getAdapter'
  | 'safeUpdateTree'
>) => {
  return async ({ id }: DeleteCommentInput) => {
    if (!meetingId) {
      return;
    }

    const tree = queryClient.getQueryData<MeetingCommentTree>(activeQueryKey) ?? [];
    const target = findCommentById(tree, id);
    if (!target) {
      toast.error(i18n.t('meetings:comments.not_found'));
      getAdapter()?.requestTree();
      return;
    }

    const isOwnComment = Boolean(
      target.author.id && currentUser?.id && target.author.id === currentUser.id,
    );

    if (!isOwnComment && !canDeleteOthers) {
      toast.error(i18n.t('meetings:comments.delete_not_author'));
      return;
    }

    safeUpdateTree((currentTree) => removeCommentFromTree(currentTree, id).nodes);

    getAdapter()?.send(ChatAction.CommentDelete, {
      id,
    });
  };
};
