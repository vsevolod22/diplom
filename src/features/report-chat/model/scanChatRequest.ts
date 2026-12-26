import type { RefObject } from 'react';
import { ChatError } from '@/shared/api/scans/llmChatClient';
import { startReportDeadline } from '@/shared/api/scans/reportDeadline';
import type { VerifiedChatSources } from './chatHistoryReader';
import type { ChatOperation } from './chatPresentation';
import type { SubmittedChat } from './scanChatRecovery';
import type { ChatAction, ChatSync } from './scanChatSync';

export type ChatRequest = { controller: AbortController; kind: ChatOperation; sentMutationId?: string };

type RequestScope = {
  request: RefObject<ChatRequest | null>;
  generation: RefObject<number>;
  verifiedSources: RefObject<VerifiedChatSources | null>;
  current: () => boolean;
  invalidateConsent: () => void;
  setOperation: (kind: ChatOperation) => void;
  setPending: (pending: boolean) => void;
  setOutgoing: (outgoing: null) => void;
};

// Each render captures its own session and preferences. Only the refs belong to
// the mounted report, so callbacks from older renders cannot release a newer request.
export function createChatRequest(
  {
    request,
    generation,
    verifiedSources,
    current,
    invalidateConsent,
    setOperation,
    setPending,
    setOutgoing,
  }: RequestScope,
  { transitions, submittedChat }: ChatSync,
) {
  function invalidate() {
    invalidateConsent();
    generation.current++;
    verifiedSources.current = null;
    request.current?.controller.abort();
    request.current = null;
  }

  function recordSubmission(signal: AbortSignal, attempt: SubmittedChat) {
    if (request.current?.controller.signal === signal) {
      request.current.sentMutationId = attempt.mutationId;
      submittedChat.current = attempt;
    }
  }

  async function operate(kind: ChatOperation, action: ChatAction) {
    if (request.current || !current()) {
      return;
    }

    const controller = new AbortController();
    request.current = { controller, kind };
    const version = ++generation.current;
    setOperation(kind);
    setPending(true);
    setOutgoing(null);
    const timeoutMs = kind === 'chat' ? 120_000 : 45_000;
    const deadline = startReportDeadline(controller, timeoutMs, (code) => new ChatError(code));
    // Guard even clients that ignore AbortSignal.
    const publish = (value: () => void) => {
      if (generation.current === version && !controller.signal.aborted && current()) {
        value();
      }
    };
    try {
      await deadline.wait(action(controller.signal, publish));
    } catch (error) {
      if (generation.current === version && current()) {
        transitions.failed(kind, error, request.current?.sentMutationId);
      }
    } finally {
      deadline.clear();
      controller.abort();

      if (generation.current === version) {
        request.current = null;
        setOutgoing(null);
        setPending(false);
      }
    }
  }

  return { operate, invalidate, recordSubmission };
}
