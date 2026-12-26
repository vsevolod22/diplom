import type { ChatError } from '@/shared/api/scans/llmChatClient';
import { sameChatBinding, verifiedChatSources, type ChatContext } from '@/shared/api/scans/llmChatContract';
import { policyFence } from './chatContext';
import type { ChatSnapshot } from './chatSnapshot';

type RecoveryReason = 'context' | 'delivery' | 'terminal';
export type ChatRecoveryOutcome = 'unchanged' | 'pending' | 'failed' | 'completed';
export type SubmittedChat = { mutationId: string; question: string; context: ChatContext };

// A later refresh may include further turns. A terminal record retires the attempt,
// but only a verified answer to that exact question can clear its draft.
export function reconcileSubmittedChat(snapshot: ChatSnapshot, attempt: SubmittedChat) {
  const { context, history, sources } = snapshot;
  const turn = history.turns.find((entry) => entry.mutationId === attempt.mutationId);

  if (!turn || turn.state === 'pending') {
    return null;
  }

  if (
    turn.state === 'completed' &&
    turn.question === attempt.question &&
    sameChatBinding(turn.report, attempt.context) &&
    policyFence(context) === policyFence(attempt.context) &&
    history.epoch === attempt.context.epoch &&
    history.revision >= attempt.context.revision + 2 &&
    verifiedChatSources(turn.reply, sources)
  ) {
    return 'completed';
  }

  return 'settled';
}

export function chatRecoveryReason(error: ChatError): RecoveryReason | null {
  const deliveryFailure =
    ['DELIVERY', 'TIMEOUT'].includes(error.code) || error.generationFailure?.stage === 'publication';
  const terminalFailure =
    !deliveryFailure &&
    [
      'LLM_UNAVAILABLE',
      'LLM_PROVIDER_UNAVAILABLE',
      'LLM_INVALID_RESPONSE',
      'LLM_REQUEST_ABORTED',
      'LLM_PROVIDER_TIMEOUT',
      'LLM_PROVIDER_RATE_LIMITED',
      'LLM_PROVIDER_AUTH_FAILED',
    ].includes(error.code);

  if (error.code === 'LLM_CONTEXT_LIMIT') {
    return 'context';
  }

  return deliveryFailure ? 'delivery' : terminalFailure ? 'terminal' : null;
}

// Only an uncertain delivery can resolve to a pending or completed turn.
export function matchChatRecovery(
  reason: RecoveryReason,
  recovered: ChatSnapshot,
  before: ChatContext,
  mutationId: string,
  value: string,
): ChatRecoveryOutcome | null {
  if (reason === 'context') {
    if (
      policyFence(recovered.context) !== policyFence(before) ||
      recovered.context.epoch !== before.epoch ||
      recovered.context.pending ||
      recovered.history.revision !== before.revision
    ) {
      return null;
    }

    return 'unchanged';
  }

  const saved = recovered.history.turns.find((turn) => turn.mutationId === mutationId);

  if (
    reason === 'delivery' &&
    saved?.state === 'pending' &&
    saved.question === value &&
    sameChatBinding(saved.report, before) &&
    policyFence(recovered.context) === policyFence(before) &&
    recovered.context.epoch === before.epoch &&
    recovered.context.pending &&
    recovered.history.pending?.turnId === saved.id &&
    recovered.history.revision === before.revision + 1
  ) {
    return 'pending';
  }

  if (
    policyFence(recovered.context) !== policyFence(before) ||
    recovered.context.epoch !== before.epoch ||
    recovered.context.pending ||
    recovered.history.epoch !== before.epoch ||
    recovered.history.revision !== before.revision + 2 ||
    !saved ||
    saved.question !== value ||
    !sameChatBinding(saved.report, before)
  ) {
    return null;
  }

  if (reason === 'terminal') {
    return saved.state !== 'failed' && saved.state !== 'cancelled' ? null : 'failed';
  }

  if (saved.state !== 'completed' || !verifiedChatSources(saved.reply, recovered.sources)) {
    return null;
  }

  return 'completed';
}
