import type { QueryClient } from '@tanstack/react-query';

import { MEETING_CHAT_QUERY_KEY } from '../constants/chat.constants';
import {
  ChatEvent,
  type ChatAction,
  type CommentDTO,
  type MeetingCommentTree,
  type SocketErrorPayload,
  type SocketIncomingMessage,
} from '../types/chat.types';
import {
  filterDeletedComments,
  findCommentById,
  mapCommentDtoToNode,
  mapCommentTree,
  removeCommentFromTree,
  removeOptimisticDuplicate,
  updateCommentInTree,
  upsertCommentInTree,
} from '../mappers/chat-tree';

const isObject = (value: unknown): value is Record<string, unknown> => {
  return Boolean(value) && typeof value === 'object';
};

const isCommentDto = (value: unknown): value is CommentDTO => {
  return isObject(value) && typeof value.id === 'string';
};

const extractCommentDto = (payload: unknown): CommentDTO | null => {
  if (isObject(payload) && isCommentDto(payload.comment)) {
    return payload.comment;
  }
  if (isCommentDto(payload)) {
    return payload;
  }
  return null;
};

const extractCommentId = (payload: unknown): string | null => {
  if (typeof payload === 'string') {
    return payload;
  }
  if (isObject(payload) && typeof payload.id === 'string') {
    return payload.id;
  }
  if (isObject(payload) && typeof payload.comment_id === 'string') {
    return payload.comment_id;
  }
  if (isObject(payload) && isObject(payload.comment) && typeof payload.comment.id === 'string') {
    return payload.comment.id;
  }
  return null;
};

const extractTreePayload = (payload: unknown): CommentDTO[] => {
  if (isObject(payload) && Array.isArray(payload.tree)) {
    return payload.tree as CommentDTO[];
  }
  if (Array.isArray(payload)) {
    return payload as CommentDTO[];
  }
  return [];
};

export interface MeetingChatAdapter {
  send: (action: ChatAction, payload?: Record<string, unknown>) => void;
  requestTree: () => void;
  disconnect: () => void;
}

interface CreateMeetingChatEventHandlerOptions {
  meetingId: string;
  queryClient: QueryClient;
  onServerError?: (error: SocketErrorPayload) => void;
}

export const createMeetingChatEventHandler = ({
  meetingId,
  queryClient,
  onServerError,
}: CreateMeetingChatEventHandlerOptions) => {
  const queryKey = MEETING_CHAT_QUERY_KEY(meetingId);

  return (message: SocketIncomingMessage) => {
    const { event, payload } = message;

    if (!event || typeof event !== 'string') {
      return;
    }

    const normalizedEvent = event.toLowerCase();

    if (normalizedEvent.startsWith('error')) {
      type RawErrorPayload = SocketErrorPayload & { msg?: string };
      const rawPayload = isObject(payload) ? (payload as RawErrorPayload) : null;
      const normalizedMessage =
        (rawPayload?.message && typeof rawPayload.message === 'string'
          ? rawPayload.message
          : rawPayload?.msg && typeof rawPayload.msg === 'string'
            ? rawPayload.msg
            : null) ?? 'Неизвестная ошибка';

      onServerError?.({
        code: rawPayload?.code ?? event,
        details: rawPayload?.details,
        message: normalizedMessage,
      });
      return;
    }

    switch (normalizedEvent) {
      case ChatEvent.ChatTree: {
        const dtoTree = extractTreePayload(payload);
        const mapped = mapCommentTree(dtoTree);
        queryClient.setQueryData<MeetingCommentTree>(queryKey, mapped);
        break;
      }
      case ChatEvent.CommentAdded: {
        const dto = extractCommentDto(payload);
        if (!dto) {
          return;
        }
        const mappedComment = mapCommentDtoToNode(dto);
        const normalizedComments = filterDeletedComments([mappedComment]);
        if (!normalizedComments.length) {
          queryClient.setQueryData<MeetingCommentTree>(queryKey, (prev) => {
            const base = Array.isArray(prev) ? prev : [];
            return removeCommentFromTree(base, mappedComment.id).nodes;
          });
          break;
        }
        const comment = normalizedComments[0];
        queryClient.setQueryData<MeetingCommentTree>(queryKey, (prev) => {
          const base = Array.isArray(prev) ? prev : [];
          const cleaned = removeOptimisticDuplicate(base, comment);
          return upsertCommentInTree(cleaned, {
            ...comment,
            meta: undefined,
          });
        });
        break;
      }
      case ChatEvent.CommentEdited: {
        const dto = extractCommentDto(payload);
        if (!dto) {
          return;
        }
        const mappedComment = mapCommentDtoToNode(dto);
        const normalizedComments = filterDeletedComments([mappedComment]);
        queryClient.setQueryData<MeetingCommentTree>(queryKey, (prev) => {
          const base = Array.isArray(prev) ? prev : [];
          if (!normalizedComments.length) {
            return removeCommentFromTree(base, mappedComment.id).nodes;
          }
          const comment = normalizedComments[0];
          const cleanedTree = removeOptimisticDuplicate(base, comment);
          const existing = findCommentById(cleanedTree, comment.id);
          if (!existing) {
            return upsertCommentInTree(cleanedTree, {
              ...comment,
              meta: {
                isOptimistic: false,
                isPending: false,
                isFailed: false,
              },
            });
          }
          return updateCommentInTree(cleanedTree, {
            id: comment.id,
            text: comment.text,
            mentions: comment.mentions,
            quote: comment.quote,
            createdAt: comment.createdAt,
            updatedAt: comment.updatedAt,
            author: comment.author,
            children: comment.children.length ? comment.children : undefined,
            meta: {
              ...(existing.meta ?? {}),
              isOptimistic: false,
              isPending: false,
              isFailed: false,
            },
          });
        });
        break;
      }
      case ChatEvent.CommentDeleted: {
        const id = extractCommentId(payload);
        if (!id) {
          return;
        }
        queryClient.setQueryData<MeetingCommentTree>(queryKey, (prev) => {
          const base = Array.isArray(prev) ? prev : [];
          const { nodes } = removeCommentFromTree(base, id);
          return nodes;
        });
        break;
      }
      default:
        break;
    }
  };
};
