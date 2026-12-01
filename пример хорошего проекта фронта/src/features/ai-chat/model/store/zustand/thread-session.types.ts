import type { AiChatFlowStoreApi } from './store';

export interface AiChatThreadSessionController {
  flowStore: AiChatFlowStoreApi;
  threadId: string | null;
  setThreadId: (threadId: string | null) => void;
  completeForcedThreadSession: () => void;
}

export interface UseAiChatThreadSessionResult extends AiChatThreadSessionController {
  isLoadingLatest: boolean;
  resetSession: () => void;
  selectThread: (threadId: string | null) => void;
}
