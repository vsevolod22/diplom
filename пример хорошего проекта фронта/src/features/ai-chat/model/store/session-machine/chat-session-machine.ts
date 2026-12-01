export interface AiChatSessionState {
  lastUserMessage: string | null;
  userSelectedThread: boolean;
  sessionVersion: number;
  forceNewThread: boolean;
  newChatOriginThreadId: string | null;
}

export const createAiChatSessionState = (): AiChatSessionState => ({
  lastUserMessage: null,
  userSelectedThread: false,
  sessionVersion: 0,
  forceNewThread: false,
  newChatOriginThreadId: null,
});

export const rememberAiChatLastUserMessage = (
  sessionState: AiChatSessionState,
  text: string | null,
): AiChatSessionState => ({
  ...sessionState,
  lastUserMessage: text,
});

export const prepareAiChatContextChange = (
  sessionState: AiChatSessionState,
): AiChatSessionState => ({
  ...sessionState,
  sessionVersion: sessionState.sessionVersion + 1,
  userSelectedThread: false,
  forceNewThread: false,
  newChatOriginThreadId: null,
  lastUserMessage: null,
});

export const prepareAiChatThreadSelection = (
  sessionState: AiChatSessionState,
): AiChatSessionState => ({
  ...sessionState,
  sessionVersion: sessionState.sessionVersion + 1,
  userSelectedThread: true,
  forceNewThread: false,
  newChatOriginThreadId: null,
  lastUserMessage: null,
});

export const prepareAiChatNewThreadSession = (
  sessionState: AiChatSessionState,
  currentThreadId: string | null,
): AiChatSessionState => ({
  ...sessionState,
  sessionVersion: sessionState.sessionVersion + 1,
  userSelectedThread: true,
  forceNewThread: true,
  newChatOriginThreadId: currentThreadId,
  lastUserMessage: null,
});

export const completeAiChatForcedThreadSession = (
  sessionState: AiChatSessionState,
): AiChatSessionState => ({
  ...sessionState,
  forceNewThread: false,
  newChatOriginThreadId: null,
});
