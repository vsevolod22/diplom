import { useEffect, useRef, useState } from 'react';
import { readChatConsent } from '@/shared/api/auth/chatConsent';
import { scanSession } from '@/shared/api/auth/scanSession';
import type { ReportPreferences } from '@/shared/api/preferences/reportPreferences';
import { reportPreferencesCurrent } from '@/shared/api/scans/reportAutomation';
import { allowsLegacyChat, ChatError, type ChatClient } from '@/shared/api/scans/llmChatClient';
import type { ChatContext } from '@/shared/api/scans/llmChatContract';
import { checkConsent, type ConsentResult } from './chatConsent';
import { chatErrorMessage } from './chatPresentation';
import {
  consentForSend,
  type ConsentCheck,
  type ConsentDecision,
  type ConsentIntent,
} from './chatSubmission';

export type SendConsent = { subject: string; policyVersion: string; key: string; intent: ConsentIntent };

type ConsentOptions = {
  client: ChatClient;
  preferences: ReportPreferences;
  context: ChatContext | undefined;
  reading: boolean;
  message: (text: string) => void;
  setConsentDialogOpen: (open: boolean) => void;
};

export function useScanChatConsent({
  client,
  preferences,
  context,
  reading,
  message,
  setConsentDialogOpen,
}: ConsentOptions) {
  const [consent, setConsent] = useState<ConsentCheck | null>(null);
  const consentRevision = useRef(0);
  const [consentCheckRevision, setConsentCheckRevision] = useState(0);
  const subject = scanSession().subject;
  const policyVersion = context?.requiresSavedConsent === true ? context.policyVersion : null;
  const consentKey = subject && policyVersion ? JSON.stringify([subject, policyVersion]) : null;
  const activeConsent =
    consent?.key === consentKey && consent.checkRevision === consentCheckRevision ? consent : null;
  const consentStatus = activeConsent?.status ?? 'checking';
  const legacyBlocked = !!context && context.requiresSavedConsent !== true && !allowsLegacyChat();
  // A read's own invalidation is expected during the initial load.
  const readConsentKey = reading ? null : consentKey;

  useEffect(() => {
    if (!readConsentKey || !subject || !policyVersion) {
      return;
    }

    const controller = new AbortController();
    const revision = consentCheckRevision;
    const publish = (result: ConsentResult) => {
      if (
        controller.signal.aborted ||
        revision !== consentRevision.current ||
        scanSession().subject !== subject ||
        !client.current() ||
        !reportPreferencesCurrent(preferences)
      ) {
        return;
      }

      setConsent({ key: readConsentKey, checkRevision: revision, ...result });
    };
    void readChatConsent(subject, controller.signal).then(
      (saved) => publish(checkConsent(saved, subject, policyVersion)),
      () => publish({ status: 'read-error' }),
    );

    return () => controller.abort();
  }, [client, consentCheckRevision, policyVersion, preferences, readConsentKey, subject]);

  // Session changes and cleanup must fence late reads without scheduling another GET.
  function invalidate() {
    return ++consentRevision.current;
  }

  function recheck() {
    setConsentCheckRevision(invalidate());
  }

  function prepare(confirmed: boolean): SendConsent | 'prompt' | 'blocked' {
    const intent = consentForSend(activeConsent, consentRevision.current, confirmed);

    if (intent === 'prompt') {
      return 'prompt';
    }

    if (!subject || !policyVersion || !consentKey) {
      message(chatErrorMessage(new ChatError('CONSENT_CHECK_FAILED')));

      return 'blocked';
    }

    return { subject, policyVersion, key: consentKey, intent };
  }

  function apply(key: string, outcome: ConsentDecision) {
    if (outcome.action === 'failed') {
      if (outcome.recheck) {
        recheck();
      }

      message(chatErrorMessage(new ChatError(outcome.code)));

      return;
    }

    setConsent({ key, checkRevision: consentRevision.current, ...outcome.result });

    if (outcome.action === 'changed') {
      if (outcome.result.status === 'saved') {
        message(chatErrorMessage(new ChatError('CONSENT_CHANGED')));
      } else {
        setConsentDialogOpen(true);
      }
    }
  }

  return {
    subject,
    consentKey,
    consentStatus,
    legacyBlocked,
    revision: consentRevision,
    invalidate,
    recheck,
    prepare,
    apply,
  };
}
