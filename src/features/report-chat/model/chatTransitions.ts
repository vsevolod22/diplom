import type { Dispatch, SetStateAction } from 'react';
import { ChatError } from '@/shared/api/scans/llmChatClient';
import type { ChatReadiness } from '@/shared/api/scans/llmChatContract';
import type { SnapshotInvalidation } from './chatHistoryReader';
import { chatErrorMessage, type ChatOperation } from './chatPresentation';
import type { RecoveredChat } from './chatResponses';
import { retainedDecisionSources, type ChatSnapshot } from './chatSnapshot';
import { reconcileSubmittedChat, type SubmittedChat } from './scanChatRecovery';

export type ChatFeedback = {
  message: string;
  tone: 'error' | 'status';
  interruptedMutationId?: string;
  chatFailure?: { mutationId?: string; recoverable?: boolean };
};
export type HistoryRefresh = 'reload' | 'preferences' | 'check-history';

type Setter<T> = Dispatch<SetStateAction<T>>;
type ChatUpdates = {
  setSnapshot: Setter<ChatSnapshot | null>;
  setReadiness: Setter<ChatReadiness | null>;
  setSelectedIds: Setter<string[]>;
  setQuestion: Setter<string>;
  setDecision: Setter<string>;
  setFeedback: Setter<ChatFeedback | null>;
};

const RECOVERED_MESSAGE = 'Ответ восстановлен из истории без повторной отправки.';

// Synchronous transitions only. The operation owner guards publication and
// retains the submitted attempt until a terminal turn has been observed.
export function createChatTransitions({
  setSnapshot,
  setReadiness,
  setSelectedIds,
  setQuestion,
  setDecision,
  setFeedback,
}: ChatUpdates) {
  function message(text: string, chatFailure?: ChatFeedback['chatFailure']) {
    setFeedback({ message: text, tone: 'error', chatFailure });
  }

  function discard(reason: SnapshotInvalidation) {
    setSnapshot(null);

    if (reason === 'changed') {
      setSelectedIds([]);
    }
  }

  function resetReport(draft: 'clear' | 'keep') {
    setSnapshot(null);
    setReadiness(null);
    setSelectedIds([]);

    if (draft === 'clear') {
      setQuestion('');
    }

    setDecision('');
  }

  function interrupted(submitted?: string) {
    setFeedback((previous) =>
      submitted
        ? { message: 'Вопрос уже мог быть отправлен.', tone: 'status', interruptedMutationId: submitted }
        : previous?.interruptedMutationId
          ? previous
          : null,
    );
  }

  function failed(kind: ChatOperation, error: unknown, mutationId?: string) {
    setSnapshot(null);
    // A history outage may retain setup blockers, never a generation permission.
    const historyUnavailable =
      kind === 'read' && error instanceof ChatError && error.code === 'LLM_HISTORY_UNAVAILABLE';
    setReadiness((value) => (historyUnavailable && !value?.localReady ? value : null));
    setSelectedIds([]);

    if (error instanceof ChatError && ['SESSION', 'ACCESS'].includes(error.code)) {
      setQuestion('');
      setDecision('');
    }

    message(chatErrorMessage(error, kind), kind === 'chat' ? { mutationId, recoverable: true } : undefined);
  }

  function acceptSnapshot(previous: ChatSnapshot | null, next: ChatSnapshot) {
    setSnapshot(next);
    setSelectedIds((ids) => retainedDecisionSources(previous, next, ids));
  }

  function clearMatchingDraft(question: string) {
    setQuestion((draft) => (draft === question ? '' : draft));
  }

  function refreshed(
    previous: ChatSnapshot | null,
    next: ChatSnapshot,
    attempt: SubmittedChat | null,
    mode: HistoryRefresh,
  ) {
    acceptSnapshot(previous, next);
    const outcome = attempt && reconcileSubmittedChat(next, attempt);

    if (attempt && outcome === 'completed') {
      clearMatchingDraft(attempt.question);
      setFeedback({ message: RECOVERED_MESSAGE, tone: 'status' });
    } else if (mode !== 'reload') {
      setFeedback((feedback) => {
        const interruptedId = feedback?.interruptedMutationId;

        if (interruptedId && next.history.turns.some((turn) => turn.mutationId === interruptedId)) {
          return null;
        }

        return mode === 'check-history' && feedback?.tone === 'error' ? null : feedback;
      });
    }

    return outcome;
  }

  function recovered(accepted: ChatSnapshot, attempt: SubmittedChat, recovery: RecoveredChat) {
    const { snapshot, outcome, error } = recovery;
    acceptSnapshot(accepted, snapshot);

    switch (outcome) {
      case 'completed':
        setQuestion('');
        setFeedback({ message: RECOVERED_MESSAGE, tone: 'status' });
        break;
      case 'failed':
        message(chatErrorMessage(error, 'chat'), { mutationId: attempt.mutationId, recoverable: true });
        break;
      case 'unchanged':
        message(chatErrorMessage(error, 'chat'));
        break;
      case 'pending':
        clearMatchingDraft(attempt.question);
        break;
    }
  }

  function confirmed(
    accepted: ChatSnapshot,
    next: ChatSnapshot,
    kind: 'chat' | 'decision',
    duplicate: boolean,
  ) {
    if (kind === 'chat') {
      acceptSnapshot(accepted, next);
      setQuestion('');
    } else {
      setSnapshot(next);
      setSelectedIds([]);
      setDecision('');
    }

    if (duplicate) {
      setFeedback({ message: 'Запрос уже зарегистрирован. История обновлена.', tone: 'status' });
    }
  }

  return { message, discard, resetReport, interrupted, failed, refreshed, recovered, confirmed };
}
