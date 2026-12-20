import { z } from 'zod';
import { scanSession, subscribeScanSession } from './scanSession';

const endpoint = '/api/v1/auth/chat-consent';
const invalidationKey = 'chat-consent:invalidate';
const changes = new EventTarget();
const policyVersionSchema = z
  .string()
  .length(64)
  .regex(/^[a-f0-9]{64}$/)
  .nullable();
const revisionSchema = z
  .string()
  .length(32)
  .regex(/^[a-f0-9]{32}$/i)
  .nullable();
const consentWriteSchema = z.strictObject({
  subject: z.string(),
  policyVersion: policyVersionSchema,
  revision: revisionSchema,
});
const consentSchema = consentWriteSchema
  .extend({
    source: z.enum(['github', 'docker']).nullable().optional(),
    acceptedAt: z.iso.datetime({ offset: true }).nullable().optional(),
  })
  .refine((value) => value.policyVersion !== null || (!value.source && !value.acceptedAt));
const conflictSchema = z.strictObject({ errorCode: z.literal('CHAT_CONSENT_CHANGED') });

export type ChatConsent = z.infer<typeof consentSchema>;

export class ChatConsentError extends Error {
  constructor(
    readonly code: 'invalid-input' | 'invalid-response' | 'request-failed' | 'CHAT_CONSENT_CHANGED',
    readonly status?: number,
  ) {
    super(`Chat consent: ${code}`);
    this.name = 'ChatConsentError';
  }
}

function notifyChange(subject: string) {
  changes.dispatchEvent(new CustomEvent('change', { detail: subject }));

  if (typeof window === 'undefined') {
    return;
  }

  try {
    // Other tabs re-read for their own session. Storage carries no subject or consent data.
    window.localStorage.setItem(invalidationKey, '1');
    window.localStorage.removeItem(invalidationKey);
  } catch {
    // Same-tab invalidation still works when storage is blocked.
  }
}

export function subscribeChatConsent(listener: (subject: string) => void): () => void {
  const onChange = (event: Event) => {
    const subject = scanSession().subject;

    if (subject && (event as CustomEvent<string>).detail === subject) {
      listener(subject);
    }
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key !== invalidationKey || event.oldValue !== '1' || event.newValue !== null) {
      return;
    }

    if (event.storageArea !== window.localStorage) {
      return;
    }

    const subject = scanSession().subject;

    if (subject) {
      listener(subject);
    }
  };
  changes.addEventListener('change', onChange);

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage);
  }

  return () => {
    changes.removeEventListener('change', onChange);

    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', onStorage);
    }
  };
}

async function requestConsent(
  subject: string,
  signal: AbortSignal,
  write?: z.infer<typeof consentWriteSchema>,
): Promise<ChatConsent> {
  const session = scanSession();
  const sessionAbort = new AbortController();
  const current = () => {
    signal.throwIfAborted();

    if (!subject || session.subject !== subject || scanSession().generation !== session.generation) {
      throw new DOMException('Chat consent session changed', 'AbortError');
    }
  };
  current();
  const unsubscribe = subscribeScanSession(() => sessionAbort.abort());
  try {
    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: write ? 'PUT' : 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.any([signal, sessionAbort.signal, AbortSignal.timeout(15_000)]),
        ...(write ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(write) } : {}),
      });
    } catch {
      current();
      throw new ChatConsentError('request-failed');
    }
    current();

    if (response.status !== 200) {
      if (write && response.status === 409) {
        const conflict = conflictSchema.safeParse(await response.json().catch(() => null));
        current();

        if (conflict.success) {
          throw new ChatConsentError(conflict.data.errorCode, response.status);
        }
      }

      throw new ChatConsentError('request-failed', response.status);
    }

    const data = await response.json().catch((error: unknown) => {
      current();

      // Fetch may resolve at headers and then lose the body of an already committed PUT.
      if (
        write &&
        (error instanceof TypeError || (error instanceof DOMException && error.name === 'TimeoutError'))
      ) {
        throw new ChatConsentError('request-failed');
      }

      return null;
    });
    current();
    const result = consentSchema.safeParse(data);

    if (
      !result.success ||
      result.data.subject !== subject ||
      (result.data.revision === null && (write || result.data.policyVersion !== null)) ||
      (write && result.data.policyVersion !== write.policyVersion)
    ) {
      throw new ChatConsentError('invalid-response');
    }

    if (write) {
      notifyChange(subject);
      current();
    }

    const source = response.headers.get('X-Chat-Consent-Source');

    if (result.data.policyVersion && (source === 'github' || source === 'docker')) {
      return { ...result.data, source };
    }

    return result.data;
  } finally {
    unsubscribe();
  }
}

export function readChatConsent(subject: string, signal: AbortSignal): Promise<ChatConsent> {
  return requestConsent(subject, signal);
}

export async function saveChatConsent(
  subject: string,
  policyVersion: string | null,
  revision: string | null,
  signal: AbortSignal,
): Promise<ChatConsent> {
  const write = consentWriteSchema.safeParse({ subject, policyVersion, revision });

  if (!write.success) {
    throw new ChatConsentError('invalid-input');
  }

  return requestConsent(subject, signal, write.data);
}
