import type { ChatConsent } from '@/shared/api/auth/chatConsent';
import { chatGrantRevisionSchema } from '@/shared/api/scans/llmChatContract';

export type ConsentResult =
  | { status: 'read-error' }
  | { status: 'offered' | 'save-error'; grantRevision: string | null; replacesConsent: boolean }
  | { status: 'saved'; grantRevision: string };

export function checkConsent(value: ChatConsent, subject: string, policyVersion: string): ConsentResult {
  const revision = chatGrantRevisionSchema.nullable().safeParse(value.revision);

  if (value.subject !== subject || !revision.success) {
    return { status: 'read-error' };
  }

  if (value.policyVersion !== policyVersion) {
    return {
      status: 'offered',
      grantRevision: revision.data,
      replacesConsent: value.policyVersion !== null,
    };
  }

  return revision.data === null
    ? { status: 'read-error' }
    : { status: 'saved', grantRevision: revision.data };
}

export function matchesConsentGrant(result: ConsentResult, grantRevision: string | undefined) {
  return result.status === 'saved' && result.grantRevision === grantRevision;
}
