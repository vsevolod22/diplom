import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { useAuthStore } from '@/features/auth';

import {
  type AddCommentInput,
  type ChatConnectionStatus,
  type DeleteCommentInput,
  type EditCommentInput,
  type MeetingChatCurrentUser,
  type MeetingCommentTree,
  type SocketErrorPayload,
} from '../types/chat.types';
import { countComments } from '../mappers/chat-tree';
import {
  createMeetingChatEventHandler,
  type MeetingChatAdapter,
} from '../api/chat-query-adapter';
import {
  createAddCommentCommand,
  createDeleteCommentCommand,
  createEditCommentCommand,
} from '../services/meeting-chat-commands';
import {
  isMeetingChatInitialLoading,
  resolveMeetingChatQueryKeys,
} from '../modules/meeting-chat-state';
import { resolveCanDeleteMeetingComments } from '../modules/comment-permissions';
import { useMeetingChatSocket } from './use-meeting-chat-socket';

interface UseMeetingChatParams {
  meetingId?: string | null;
  enabled?: boolean;
  currentUser?: MeetingChatCurrentUser | null;
  canDeleteOthers?: boolean;
}

export interface UseMeetingChatResult {
  comments: MeetingCommentTree;
  totalCount: number;
  status: ChatConnectionStatus;
  errorMessage: string | null;
  isInitialLoading: boolean;
  addComment: (input: AddCommentInput) => Promise<void>;
  editComment: (input: EditCommentInput) => Promise<void>;
  deleteComment: (input: DeleteCommentInput) => Promise<void>;
  refresh: () => void;
}

export const useMeetingChat = ({
  meetingId,
  enabled = true,
  currentUser,
  canDeleteOthers = false,
}: UseMeetingChatParams): UseMeetingChatResult => {
  const queryClient = useQueryClient();
  const accessToken = useAuthStore((state) => state.access_token);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const adapterRef = useRef<MeetingChatAdapter | null>(null);
  const resolvedCanDeleteOthers = resolveCanDeleteMeetingComments({
    canDeleteOthers,
    currentUserRole: currentUser?.role ?? null,
  });

  const { queryKey, activeQueryKey } = useMemo(() => resolveMeetingChatQueryKeys(meetingId), [meetingId]);

  const query = useQuery<MeetingCommentTree>({
    queryKey,
    queryFn: async () => [],
    enabled: Boolean(meetingId),
    initialData: [],
    staleTime: Infinity,
    gcTime: Infinity,
  });

  const safeUpdateTree = useCallback(
    (updater: (tree: MeetingCommentTree) => MeetingCommentTree) => {
      queryClient.setQueryData<MeetingCommentTree>(activeQueryKey, (prev) => {
        const base = Array.isArray(prev) ? prev : [];
        return updater(base);
      });
    },
    [activeQueryKey, queryClient],
  );

  const handleServerError = useCallback((error: SocketErrorPayload) => {
    const message = error.message ?? 'Не удалось обновить чат';
    setErrorMessage(message);
    toast.error(message);
    adapterRef.current?.requestTree();
  }, []);

  const handleIncomingMessage = useMemo(() => {
    if (!meetingId) {
      return null;
    }

    return createMeetingChatEventHandler({
      meetingId,
      queryClient,
      onServerError: handleServerError,
    });
  }, [handleServerError, meetingId, queryClient]);

  const { status, sendAction, requestTree, disconnect } = useMeetingChatSocket({
    meetingId,
    accessToken,
    enabled,
    onConnected: () => {
      setErrorMessage(null);
    },
    onSocketError: (error) => {
      if (error.message) {
        toast.warning(error.message);
      }
    },
    onIncomingMessage: handleIncomingMessage ?? undefined,
  });

  useEffect(() => {
    adapterRef.current = {
      send: sendAction,
      requestTree,
      disconnect,
    };

    return () => {
      adapterRef.current = null;
    };
  }, [disconnect, requestTree, sendAction]);

  const getAdapter = useCallback(() => adapterRef.current, []);

  const addComment = useMemo(
    () =>
      createAddCommentCommand({
        meetingId,
        currentUser,
        getAdapter,
        safeUpdateTree,
      }),
    [meetingId, currentUser, getAdapter, safeUpdateTree],
  );

  const editComment = useMemo(
    () =>
      createEditCommentCommand({
        meetingId,
        currentUser,
        activeQueryKey,
        queryClient,
        getAdapter,
        safeUpdateTree,
      }),
    [meetingId, currentUser, activeQueryKey, queryClient, getAdapter, safeUpdateTree],
  );

  const deleteComment = useMemo(
    () =>
      createDeleteCommentCommand({
        meetingId,
        currentUser,
        canDeleteOthers: resolvedCanDeleteOthers,
        activeQueryKey,
        queryClient,
        getAdapter,
        safeUpdateTree,
      }),
    [
      meetingId,
      currentUser,
      resolvedCanDeleteOthers,
      activeQueryKey,
      queryClient,
      getAdapter,
      safeUpdateTree,
    ],
  );

  const refresh = useCallback(() => {
    if (adapterRef.current) {
      adapterRef.current.requestTree();
    } else if (meetingId) {
      queryClient.invalidateQueries({ queryKey: activeQueryKey });
    }
  }, [meetingId, activeQueryKey, queryClient]);

  const comments = query.data ?? [];
  const totalCount = useMemo(() => countComments(comments), [comments]);
  const isInitialLoading = isMeetingChatInitialLoading(status, totalCount);

  return {
    comments,
    totalCount,
    status,
    errorMessage,
    isInitialLoading,
    addComment,
    editComment,
    deleteComment,
    refresh,
  };
};
