import { ChatConsentError, readChatConsent, saveChatConsent } from '@/shared/api/auth/chatConsent';
import { scanSession } from '@/shared/api/auth/scanSession';
import { ChatError } from '@/shared/api/scans/llmChatClient';
import { checkConsent, type ConsentResult } from './chatConsent';
import { needsContextReadiness, readinessMatchesContext } from './chatContext';
import { CHAT_UNAVAILABLE_MESSAGE, type ChatRequestPhase } from './chatPresentation';
import { checkChatReceipt, checkSavedReply, sendChatAttempt } from './chatResponses';
import type { ChatSnapshot } from './chatSnapshot';
import { afterConsentRead, consentSaveFailure, type ConsentStep } from './chatSubmission';
import type { SubmittedChat } from './scanChatRecovery';
import type { ChatAction, ChatSession, ChatSync } from './scanChatSync';
import type { SendConsent, useScanChatConsent } from './useScanChatConsent';

type QuestionSend = {
  question: string;
  authorization: SendConsent | null;
  consent: Pick<ReturnType<typeof useScanChatConsent>, 'revision' | 'apply'>;
  onPhase: (mutationId: string, phase: ChatRequestPhase) => void;
  onSubmitted: (signal: AbortSignal, attempt: SubmittedChat) => void;
};

// Capture the attempt before starting the deadline. Keep preflight and dispatch in one async
// continuation so a consent change cannot slip between checking the grant and starting the POST.
export function prepareQuestionSend(
  { client, status, current }: ChatSession,
  { history, transitions, setReadiness, submittedChat }: ChatSync,
  accepted: ChatSnapshot,
  { question, authorization, consent, onPhase, onSubmitted }: QuestionSend,
): ChatAction {
  const mutationId = crypto.randomUUID();
  const initialRevision = consent.revision.current;

  return async (signal, publish) => {
    const showPhase = (phase: ChatRequestPhase) => {
      publish(() => onPhase(mutationId, phase));
    };
    // Display the local attempt without changing verified history or the retry draft.
    showPhase('checking');

    if (needsContextReadiness(history.publicReport, accepted.context)) {
      const ready = await history.readReadiness(signal);
      publish(() => setReadiness(ready));

      if (!ready?.localReady) {
        publish(() => transitions.message(CHAT_UNAVAILABLE_MESSAGE, { recoverable: true }));

        return;
      }

      if (!readinessMatchesContext(ready, accepted.context)) {
        throw new ChatError('STALE');
      }
    }

    const before = await client.context(status.scanId, signal);
    history.checkBeforeMutation(before, accepted.context, signal);
    let grantRevision: string | undefined;

    if (authorization) {
      const { subject, policyVersion, intent, key } = authorization;

      if (scanSession().subject !== subject) {
        return;
      }

      let step: ConsentStep;

      if (intent.action === 'save') {
        step = intent;
      } else {
        let result: ConsentResult;
        try {
          result = checkConsent(await readChatConsent(subject, signal), subject, policyVersion);
        } catch {
          if (signal.aborted) {
            return;
          }

          result = { status: 'read-error' };
        }

        step = afterConsentRead(intent, result);
      }

      if (step.action === 'save') {
        try {
          const saved = await saveChatConsent(subject, policyVersion, step.expected, signal);
          const checked = checkConsent(saved, subject, policyVersion);

          if (checked.status !== 'saved') {
            throw new ChatConsentError('invalid-response');
          }

          step = { action: 'granted', result: checked };
        } catch (error) {
          if (signal.aborted) {
            return;
          }

          step = consentSaveFailure(error);
        }
      }

      const outcome = step;

      if (outcome.action !== 'granted' || intent.action !== 'verify') {
        publish(() => consent.apply(key, outcome));
      }

      if (outcome.action !== 'granted') {
        return;
      }

      grantRevision = outcome.result.grantRevision;
    }

    // Saving a grant invalidates its own read. All other sends require the original revision.
    if (
      (!authorization || authorization.intent.action === 'verify') &&
      initialRevision !== consent.revision.current
    ) {
      return;
    }

    showPhase('answering');
    const attempt: SubmittedChat = { mutationId, question, context: before };
    onSubmitted(signal, attempt);
    const result = await sendChatAttempt(attempt, grantRevision, {
      client,
      signal,
      current,
      readSnapshot: history.readSnapshot,
      onVerifying: () => showPhase('verifying'),
      onRecovered: (recovery) => publish(() => transitions.recovered(accepted, attempt, recovery)),
    });

    if (!result) {
      if (submittedChat.current?.mutationId === mutationId) {
        submittedChat.current = null;
      }

      return;
    }

    if (signal.aborted || !current()) {
      throw new ChatError('STALE');
    }

    checkChatReceipt(result, before, accepted);
    showPhase('verifying');
    const next = await history.readSnapshot(signal);
    checkSavedReply(accepted.context, next, attempt, result);
    publish(() => {
      transitions.confirmed(accepted, next, 'chat', 'duplicate' in result);
      submittedChat.current = null;
    });
  };
}
