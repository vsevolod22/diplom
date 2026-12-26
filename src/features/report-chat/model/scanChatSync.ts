import type { RefObject } from 'react';
import { ChatError, type ChatClient } from '@/shared/api/scans/llmChatClient';
import type { ChatReadiness } from '@/shared/api/scans/llmChatContract';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';
import type { createChatHistoryReader } from './chatHistoryReader';
import { checkSavedDecision } from './chatResponses';
import type { ChatSnapshot } from './chatSnapshot';
import type { createChatTransitions, HistoryRefresh } from './chatTransitions';
import type { SubmittedChat } from './scanChatRecovery';

export type ChatSession = {
  client: ChatClient;
  status: ScanStatus;
  current: () => boolean;
};

export type ChatSync = {
  history: ReturnType<typeof createChatHistoryReader>;
  transitions: ReturnType<typeof createChatTransitions>;
  setReadiness: (ready: ChatReadiness | null) => void;
  submittedChat: RefObject<SubmittedChat | null>;
};

// The coordinator supplies the same cancellation signal and publication guard for the entire operation.
export type ChatAction = (signal: AbortSignal, publish: (action: () => void) => void) => Promise<void>;

export function synchronizeChat(
  { history, transitions, setReadiness, submittedChat }: ChatSync,
  snapshot: ChatSnapshot | null,
  mode: HistoryRefresh,
): ChatAction {
  return (signal, publish) =>
    history.synchronize(signal, snapshot, {
      readiness: (ready) => publish(() => setReadiness(ready)),
      discard: (reason) => publish(() => transitions.discard(reason)),
      accept: (next) =>
        publish(() => {
          const settled = transitions.refreshed(snapshot, next, submittedChat.current, mode);

          if (settled) {
            submittedChat.current = null;
          }
        }),
    });
}

export function prepareDecisionSave(
  { client, status, current }: ChatSession,
  { history, transitions }: ChatSync,
  accepted: ChatSnapshot,
  value: string,
  selectedIds: string[],
): ChatAction {
  const mutationId = crypto.randomUUID();
  const ids = [...selectedIds];

  return async (signal, publish) => {
    const before = await client.context(status.scanId, signal);
    history.checkBeforeMutation(before, accepted.context, signal);
    const result = await client.decision(before, value, ids, mutationId, signal);

    if (signal.aborted || !current()) {
      throw new ChatError('STALE');
    }

    const next = await history.readSnapshot(signal);
    checkSavedDecision(accepted.context, next, mutationId, value, result);
    publish(() => transitions.confirmed(accepted, next, 'decision', 'duplicate' in result));
  };
}
