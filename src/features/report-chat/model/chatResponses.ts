import { ChatError, type ChatClient } from '@/shared/api/scans/llmChatClient';
import {
  chatReceiptMatchesProvider,
  sameChatBinding,
  verifiedChatSources,
  type ChatContext,
  type ChatResult,
} from '@/shared/api/scans/llmChatContract';
import { policyFence } from './chatContext';
import type { ChatSnapshot } from './chatSnapshot';
import {
  chatRecoveryReason,
  matchChatRecovery,
  type ChatRecoveryOutcome,
  type SubmittedChat,
} from './scanChatRecovery';

export type RecoveredChat = { snapshot: ChatSnapshot; outcome: ChatRecoveryOutcome; error: ChatError };

type DeliveryOptions = {
  client: Pick<ChatClient, 'chat'>;
  signal: AbortSignal;
  current: () => boolean;
  readSnapshot: (signal: AbortSignal) => Promise<ChatSnapshot>;
  onVerifying: () => void;
  onRecovered: (recovery: RecoveredChat) => void;
};

// Only a failure of the original POST can enter recovery. A failed verification
// must leave the submitted attempt available for a later explicit history read.
export async function sendChatAttempt(
  attempt: SubmittedChat,
  grantRevision: string | undefined,
  { client, signal, current, readSnapshot, onVerifying, onRecovered }: DeliveryOptions,
) {
  const { context, question, mutationId } = attempt;
  const needsSavedConsent = context.requiresSavedConsent === true;
  try {
    return await client.chat(context, question, mutationId, signal, grantRevision);
  } catch (error) {
    if (signal.aborted || !current() || !(error instanceof ChatError)) {
      throw error;
    }

    // The grant may have been revoked after the last GET.
    if (needsSavedConsent && ['LLM_CONSENT_REQUIRED', 'ACCESS'].includes(error.code)) {
      throw new ChatError('CHAT_AUTHORIZATION_CHANGED');
    }

    const reason = chatRecoveryReason(error);

    if (!reason) {
      throw error;
    }

    onVerifying();
    const snapshot = await readSnapshot(signal).catch(() => {
      throw error;
    });
    const outcome = matchChatRecovery(reason, snapshot, context, mutationId, question);

    if (!outcome) {
      throw error;
    }

    onRecovered({ snapshot, outcome, error });

    return null;
  }
}

export function checkChatReceipt(result: ChatResult, before: ChatContext, accepted: ChatSnapshot) {
  if (
    'reply' in result &&
    (!verifiedChatSources(result.reply, accepted.sources) ||
      !chatReceiptMatchesProvider(result.usage, before))
  ) {
    throw new ChatError('INVALID');
  }
}

function checkSavedRevision(accepted: ChatContext, next: ChatSnapshot, revision: number) {
  if (
    policyFence(next.context) !== policyFence(accepted) ||
    next.history.epoch !== accepted.epoch ||
    next.history.revision < revision
  ) {
    throw new ChatError('STALE');
  }
}

export function checkSavedReply(
  accepted: ChatContext,
  next: ChatSnapshot,
  attempt: SubmittedChat,
  result: ChatResult,
) {
  checkSavedRevision(accepted, next, result.revision);

  if ('reply' in result) {
    const saved = next.history.turns.find(
      (t) => t.id === result.turnId && t.mutationId === attempt.mutationId,
    );

    if (
      !saved ||
      saved.state !== 'completed' ||
      saved.question !== attempt.question ||
      !sameChatBinding(saved.report, accepted) ||
      next.history.revision !== result.revision ||
      JSON.stringify(saved.reply) !== JSON.stringify(result.reply)
    ) {
      throw new ChatError('INVALID');
    }
  } else if (!('duplicate' in result)) {
    throw new ChatError('INVALID');
  }
}

export function checkSavedDecision(
  accepted: ChatContext,
  next: ChatSnapshot,
  mutationId: string,
  text: string,
  result: Awaited<ReturnType<ChatClient['decision']>>,
) {
  checkSavedRevision(accepted, next, result.revision);

  if (
    !('duplicate' in result) &&
    !next.history.decisions.some((entry) => entry.mutationId === mutationId && entry.text === text)
  ) {
    throw new ChatError('INVALID');
  }
}
