import type { AiChatConversationController } from '../conversation/conversation.types';
import type { AiChatThreadSessionController } from '../store/zustand/thread-session.types';
import type { AiChatSendMessageResponse } from '../types';

export interface AiChatSendContext {
  meetingId?: string | null;
  projectId?: string | null;
  tenantId?: string | null;
  userId?: string | null;
}

export interface AiChatTransportConnectOptions {
  force?: boolean;
}

export interface AiChatTransportSocketController {
  subscribe: (assistantMessageId: string) => void;
}

export type UseAiChatSendConversationController = Pick<
  AiChatConversationController,
  'clearError' | 'pushUserMessage' | 'startAssistantMessage' | 'reportContextError' | 'reportSendFailure'
>;

export interface UseAiChatSendOptions {
  context: AiChatSendContext;
  session: AiChatThreadSessionController;
  conversation: UseAiChatSendConversationController;
  connectTransportSession: (
    threadId: string,
    options?: AiChatTransportConnectOptions,
  ) => AiChatTransportSocketController;
}

export interface UseAiChatSendResult {
  isSending: boolean;
  send: (text: string) => Promise<void>;
  retryLast: () => void;
}

export interface UseAiChatTransportControlResult {
  setDisconnectHandler: (handler: () => void) => void;
  disconnectTransportSession: () => void;
}

export type UseAiChatTransportConversationController = Pick<
  AiChatConversationController,
  'appendToMessage' | 'completeAssistantMessage' | 'failMessage' | 'reportSocketError' | 'setStatus'
>;

export interface UseAiChatTransportOptions extends UseAiChatTransportControlResult {
  enabled: boolean;
  endpoint?: string | null;
  accessToken?: string | null;
  session: AiChatThreadSessionController;
  conversation: UseAiChatTransportConversationController;
}

export interface UseAiChatTransportResult {
  connectTransportSession: (
    threadId: string,
    options?: AiChatTransportConnectOptions,
  ) => AiChatTransportSocketController;
}

export interface BuildAiChatSendRequestBodyInput {
  meetingId?: string | null;
  projectId?: string | null;
  tenantId: string;
  userId: string;
  message: string;
  threadId: string | null;
  withoutThreadId?: boolean;
}

export interface ResolveAiChatResponseThreadTargetsInput {
  response: AiChatSendMessageResponse;
  currentThreadId: string | null;
  originThreadId: string | null;
  forceNewThread: boolean;
}

export interface ResolveIncomingDoneThreadTransitionInput {
  incomingThreadId: string;
  currentThreadId: string | null;
  originThreadId: string | null;
  forceNewThread: boolean;
}

export interface AiChatResponseThreadTargets {
  nextStateThreadId: string | null;
  socketThreadId: string | null;
}

export interface AiChatIncomingDoneThreadTransition {
  nextThreadId: string | null;
  shouldCompleteForcedThread: boolean;
}
