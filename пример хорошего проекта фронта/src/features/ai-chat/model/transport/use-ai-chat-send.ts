import { useCallback } from 'react';

import i18n from '@/shared/config/i18n/i18n';
import { resolveAiChatSendErrorMessage, useSendAiMessage } from '../api/use-send-ai-message';
import {
  buildAiChatSendRequestBody,
  resolveAiChatResponseThreadTargets,
} from './thread-flow';
import type { UseAiChatSendOptions, UseAiChatSendResult } from './types';

export const useAiChatSend = ({
  context,
  session,
  conversation,
  connectTransportSession,
}: UseAiChatSendOptions): UseAiChatSendResult => {
  const { sendMessageAsync, isPending } = useSendAiMessage();

  const send = useCallback(
    async (text: string) => {
      const { meetingId, projectId, tenantId, userId } = context;
      const { threadId, flowStore } = session;
      const { forceNewThread, newChatOriginThreadId, sessionVersion } = flowStore.getState();
      const hasContext = Boolean(meetingId || projectId);
      const shouldForceNewThread = forceNewThread;
      const originThreadId = newChatOriginThreadId;

      if (!text.trim()) {
        return;
      }

      if (!hasContext || !userId || !tenantId) {
        if (!hasContext) console.warn('Missing meetingId and projectId');
        if (!tenantId) console.warn('Missing tenantId');
        if (!userId) console.warn('Missing userId');
        conversation.reportContextError(
          i18n.t('ai-chat:errors.chat_context_missing', {
            defaultValue: 'Unable to determine chat context',
          }),
        );
        return;
      }

      conversation.clearError();
      flowStore.getState().rememberLastUserMessage(text);

      try {
        const requestBody = buildAiChatSendRequestBody({
          meetingId,
          projectId,
          tenantId,
          userId,
          message: text,
          threadId,
          withoutThreadId: shouldForceNewThread,
        });

        conversation.pushUserMessage(text);

        const response = await sendMessageAsync(requestBody, { withoutThreadId: shouldForceNewThread });
        if (sessionVersion !== flowStore.getState().sessionVersion) {
          return;
        }

        const { nextStateThreadId, socketThreadId } = resolveAiChatResponseThreadTargets({
          response,
          currentThreadId: threadId,
          originThreadId,
          forceNewThread: shouldForceNewThread,
        });

        if (!socketThreadId) {
          throw new Error('Missing thread_id in AI response');
        }

        const shouldForceReconnect =
          shouldForceNewThread || flowStore.getState().threadId !== socketThreadId;
        const socket = connectTransportSession(socketThreadId, { force: shouldForceReconnect });

        if (nextStateThreadId && nextStateThreadId !== threadId) {
          session.setThreadId(nextStateThreadId);
        }

        if (shouldForceNewThread && nextStateThreadId) {
          session.completeForcedThreadSession();
        }

        const assistantId = response.assistant_message_id;
        conversation.startAssistantMessage(assistantId);
        socket.subscribe(assistantId);
      } catch (err) {
        if (sessionVersion !== flowStore.getState().sessionVersion) {
          return;
        }

        console.error(err);
        const failMsg =
          resolveAiChatSendErrorMessage(err) ??
          i18n.t('ai-chat:errors.send_failed', {
            defaultValue: 'Failed to send message',
          });
        conversation.reportSendFailure(failMsg);
      }
    },
    [connectTransportSession, context, conversation, session, sendMessageAsync],
  );

  const retryLast = useCallback(() => {
    const lastUserMessage = session.flowStore.getState().lastUserMessage;

    if (lastUserMessage) {
      void send(lastUserMessage);
    }
  }, [send, session.flowStore]);

  return {
    isSending: isPending,
    send,
    retryLast,
  };
};
