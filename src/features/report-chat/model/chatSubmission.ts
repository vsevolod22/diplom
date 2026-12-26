import { ChatConsentError } from '@/shared/api/auth/chatConsent';
import type { ChatReadiness } from '@/shared/api/scans/llmChatContract';
import { matchesConsentGrant, type ConsentResult } from './chatConsent';
import { needsContextReadiness } from './chatContext';
import { CHAT_NO_FUNDS_MESSAGE, CHAT_UNAVAILABLE_MESSAGE } from './chatPresentation';
import type { ChatSnapshot } from './chatSnapshot';

export function chatSubmissionBlocker(
  { context, sources, usage }: ChatSnapshot,
  publicReport: boolean,
  legacyBlocked: boolean,
  readiness: ChatReadiness | null,
) {
  if (
    !context.enabled ||
    !sources.length ||
    legacyBlocked ||
    (usage?.available && (usage.reason === 'policy_fault' || usage.admission.status === 'policy_fault')) ||
    (needsContextReadiness(publicReport, context) && !readiness?.localReady)
  ) {
    return CHAT_UNAVAILABLE_MESSAGE;
  }

  if (
    usage?.available &&
    (usage.reason === 'exhausted' ||
      usage.admission.status === 'insufficient' ||
      (usage.lifetimeBudget !== undefined && usage.lifetimeBudget.remainingMicros <= 0))
  ) {
    return CHAT_NO_FUNDS_MESSAGE;
  }

  return null;
}

export type ConsentCheck = ConsentResult & { key: string; checkRevision: number };
type SaveGrant = { action: 'save'; expected: string | null };
export type ConsentIntent = { action: 'verify'; grantRevision: string } | { action: 'read' } | SaveGrant;

export function consentForSend(
  active: ConsentCheck | null,
  revision: number,
  confirmed: boolean,
): ConsentIntent | 'prompt' {
  if (active?.status === 'saved' && active.checkRevision === revision) {
    return { action: 'verify', grantRevision: active.grantRevision };
  }

  if (!confirmed) {
    return 'prompt';
  }

  if (active?.status === 'offered' || active?.status === 'save-error') {
    return { action: 'save', expected: active.grantRevision };
  }

  return { action: 'read' };
}

type ConsentFailure = {
  action: 'failed';
  code: 'CONSENT_CHECK_FAILED' | 'CONSENT_CHANGED' | 'CONSENT_UNCERTAIN' | 'CONSENT_SAVE_FAILED';
  recheck: boolean;
};
export type ConsentDecision =
  | { action: 'granted'; result: Extract<ConsentResult, { status: 'saved' }> }
  | { action: 'changed'; result: Exclude<ConsentResult, { status: 'read-error' }> }
  | ConsentFailure;
export type ConsentStep = ConsentDecision | SaveGrant;

// Only an explicit confirmation may turn a fresh read into a write. Reusing an
// existing grant requires the exact same revision, even under the same policy.
export function afterConsentRead(
  intent: Exclude<ConsentIntent, SaveGrant>,
  result: ConsentResult,
): ConsentStep {
  if (result.status === 'read-error') {
    return { action: 'failed', code: 'CONSENT_CHECK_FAILED', recheck: intent.action === 'read' };
  }

  if (intent.action === 'verify' && !matchesConsentGrant(result, intent.grantRevision)) {
    return { action: 'changed', result };
  }

  if (result.status === 'saved') {
    return { action: 'granted', result };
  }

  return { action: 'save', expected: result.grantRevision };
}

export function consentSaveFailure(error: unknown): ConsentFailure {
  if (error instanceof ChatConsentError && error.code === 'CHAT_CONSENT_CHANGED') {
    return { action: 'failed', code: 'CONSENT_CHANGED', recheck: true };
  }

  if (
    error instanceof ChatConsentError &&
    error.code === 'request-failed' &&
    (error.status === undefined || error.status >= 500)
  ) {
    return { action: 'failed', code: 'CONSENT_UNCERTAIN', recheck: true };
  }

  return { action: 'failed', code: 'CONSENT_SAVE_FAILED', recheck: false };
}
