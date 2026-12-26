import { ChatConsentError, type ChatConsent } from '@/shared/api/auth/chatConsent';

type ConsentAction = 'revoke' | 'check';
export type ConsentState =
  | { status: 'granted'; revision: string }
  | { status: 'checking'; action: ConsentAction | null }
  | {
      status:
        | 'initial'
        | 'missing'
        | 'checking-conflict'
        | 'not-granted'
        | 'revoking'
        | 'read-error'
        | 'revoke-error';
    };

const messages = {
  initial: null,
  missing: null,
  checking: 'Проверяем согласие…',
  'checking-conflict': 'Согласие изменилось. Проверяем состояние…',
  granted: 'Согласие сохранено.',
  'not-granted': 'Согласие не сохранено.',
  revoking: 'Отзываем согласие…',
  'read-error': 'Не удалось проверить согласие.',
  'revoke-error': 'Не удалось подтвердить отзыв.',
};

function actionFor(state: ConsentState): ConsentAction | null {
  switch (state.status) {
    case 'granted':
    case 'revoking':
    case 'checking-conflict':
      return 'revoke';
    case 'read-error':
    case 'revoke-error':
      return 'check';
    case 'checking':
      return state.action;
    default:
      return null;
  }
}

export function consentPresentation(state: ConsentState) {
  const { status } = state;
  const pending = status === 'revoking' || status === 'checking' || status === 'checking-conflict';

  return {
    status,
    action: actionFor(state),
    message: messages[status],
    error: status === 'read-error' || status === 'revoke-error',
    pending,
    settled: status !== 'initial' && !pending,
  };
}

export function startCheck(previous: ConsentState, reason?: 'conflict'): ConsentState {
  if (reason === 'conflict') {
    return { status: 'checking-conflict' };
  }

  if (previous.status === 'initial' || previous.status === 'missing') {
    return previous;
  }

  // Keep the initiating button in place while the read is pending.
  return { status: 'checking', action: actionFor(previous) };
}

export function checkedConsent(
  { policyVersion, revision }: ChatConsent,
  revokedRevision: string | null,
): ConsentState {
  if (policyVersion !== null && revision === revokedRevision) {
    // An older read cannot make the just-revoked revision actionable again.
    return { status: 'revoke-error' };
  }

  return policyVersion !== null && revision !== null
    ? { status: 'granted', revision }
    : { status: 'not-granted' };
}

function missingConsent(error: unknown) {
  return error instanceof ChatConsentError && error.status === 404;
}

export function readFailure(error: unknown): ConsentState {
  return { status: missingConsent(error) ? 'missing' : 'read-error' };
}

export type RevocationResult = 'revoked' | 'conflict' | 'missing' | 'unknown';

export function revocationFailure(error: unknown): RevocationResult {
  if (error instanceof ChatConsentError && error.code === 'CHAT_CONSENT_CHANGED') {
    return 'conflict';
  }

  return missingConsent(error) ? 'missing' : 'unknown';
}
