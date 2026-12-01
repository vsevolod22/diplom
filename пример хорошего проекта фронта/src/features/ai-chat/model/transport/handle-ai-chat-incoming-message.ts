import i18n from '@/shared/config/i18n/i18n';
import { type AiChatIncomingMessage } from '../types';
import { normalizeAiChatThreadId, resolveIncomingDoneThreadTransition } from './thread-flow';
import type {
  UseAiChatTransportConversationController,
  UseAiChatTransportOptions,
} from './types';

interface HandleAiChatIncomingMessageOptions {
  incoming: AiChatIncomingMessage;
  session: UseAiChatTransportOptions['session'];
  conversation: UseAiChatTransportConversationController;
}

export const handleAiChatIncomingMessage = ({
  incoming,
  session,
  conversation,
}: HandleAiChatIncomingMessageOptions) => {
  switch (incoming.type) {
    case 'chat_delta':
      conversation.appendToMessage(incoming.message_id, incoming.data.delta);
      break;
    case 'chat_done': {
      conversation.completeAssistantMessage(incoming.message_id, incoming.data.answer);

      const incomingThreadId = normalizeAiChatThreadId(incoming.data.thread_id);
      if (!incomingThreadId) {
        break;
      }

      const { flowStore } = session;
      const { newChatOriginThreadId, forceNewThread, threadId: activeThreadId } = flowStore.getState();
      const transition = resolveIncomingDoneThreadTransition({
        incomingThreadId,
        currentThreadId: activeThreadId,
        originThreadId: newChatOriginThreadId,
        forceNewThread,
      });

      if (transition.shouldCompleteForcedThread) {
        session.completeForcedThreadSession();
      }

      if (transition.nextThreadId) {
        session.setThreadId(transition.nextThreadId);
      }
      break;
    }
    case 'chat_error':
      conversation.failMessage(
        incoming.message_id,
        incoming.data.error_message.trim() ||
          i18n.t('ai-chat:errors.stream_failed', {
            defaultValue: 'Failed to receive AI response',
          }),
      );
      break;
    default:
      break;
  }
};
