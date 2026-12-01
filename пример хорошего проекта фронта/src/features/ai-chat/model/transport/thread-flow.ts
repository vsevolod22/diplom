import type { AiChatSendMessageRequest } from '../types';
import type {
  AiChatIncomingDoneThreadTransition,
  AiChatResponseThreadTargets,
  BuildAiChatSendRequestBodyInput,
  ResolveAiChatResponseThreadTargetsInput,
  ResolveIncomingDoneThreadTransitionInput,
} from './types';

export const normalizeAiChatThreadId = (value: unknown): string | null => {
  if (typeof value !== 'string') {
    return null;
  }

  const normalized = value.trim();
  return normalized ? normalized : null;
};

export const buildAiChatSendRequestBody = (
  input: BuildAiChatSendRequestBodyInput,
): AiChatSendMessageRequest => {
  const requestBody: AiChatSendMessageRequest = {
    meeting_id: input.meetingId ?? null,
    project_id: input.projectId ?? undefined,
    tenant_id: input.tenantId,
    user_id: input.userId,
    message: input.message,
  };

  const normalizedThreadId = normalizeAiChatThreadId(input.threadId);
  if (!input.withoutThreadId && normalizedThreadId) {
    requestBody.thread_id = normalizedThreadId;
  }

  return requestBody;
};

export const resolveAiChatResponseThreadTargets = ({
  response,
  currentThreadId,
  originThreadId,
  forceNewThread,
}: ResolveAiChatResponseThreadTargetsInput): AiChatResponseThreadTargets => {
  const responseThreadId = normalizeAiChatThreadId(response.thread_id);

  if (forceNewThread) {
    const nextStateThreadId =
      responseThreadId && responseThreadId !== originThreadId ? responseThreadId : null;

    return {
      nextStateThreadId,
      socketThreadId: responseThreadId,
    };
  }

  const nextStateThreadId = responseThreadId ?? currentThreadId;

  return {
    nextStateThreadId,
    socketThreadId: nextStateThreadId,
  };
};

export const resolveIncomingDoneThreadTransition = ({
  incomingThreadId,
  currentThreadId,
  originThreadId,
  forceNewThread,
}: ResolveIncomingDoneThreadTransitionInput): AiChatIncomingDoneThreadTransition => {
  if (forceNewThread) {
    const shouldSwitchThread = !originThreadId || incomingThreadId !== originThreadId;

    return {
      nextThreadId: shouldSwitchThread ? incomingThreadId : null,
      shouldCompleteForcedThread: shouldSwitchThread,
    };
  }

  const shouldSyncThread = !currentThreadId || currentThreadId === incomingThreadId;
  return {
    nextThreadId: shouldSyncThread ? incomingThreadId : null,
    shouldCompleteForcedThread: false,
  };
};
