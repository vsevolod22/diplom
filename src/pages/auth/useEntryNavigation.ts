import { useCallback, useContext, useLayoutEffect, type MouseEvent } from 'react';
import type { QueryClient } from '@tanstack/react-query';
import type { NavigationType } from 'react-router-dom';
import { AgreementNavigationContext, isSameTabLinkClick } from '@/shared/ui/navigation/agreementNavigation';
import { bindGuestEmail, rememberGuestEmail } from './guestEmail';
import {
  bindRegistrationLogin,
  consumeRegistrationDraft,
  preserveRegistration,
  resumeRegistration,
  type RegistrationFlow,
} from './registrationFlow';
import type { AuthMode } from './useAuthOperation';

export type AuthEntryContext = {
  mode: AuthMode;
  queryClient: QueryClient;
  entryKey: string;
  registration: RegistrationFlow;
};

export function useEntryHistory(
  { mode, queryClient, entryKey, registration }: AuthEntryContext,
  navigationType: NavigationType,
) {
  useLayoutEffect(() => {
    if (mode === 'login') {
      bindGuestEmail(queryClient, 'login', entryKey);
      bindRegistrationLogin(queryClient, entryKey);
    }

    if (mode === 'register') {
      consumeRegistrationDraft(queryClient, registration, entryKey);

      if (navigationType === 'PUSH') {
        const frame = window.requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'instant' }));

        return () => window.cancelAnimationFrame(frame);
      }
    }
  }, [mode, queryClient, registration, entryKey, navigationType]);
}

// Only the address and agreement choice may follow a visit to a related page.
export function useEntryLinks(
  { mode, queryClient, entryKey, registration }: AuthEntryContext,
  email: string,
  agreementAccepted: boolean,
) {
  const beforeAgreement = useContext(AgreementNavigationContext);
  const preserveRegisterDraft = useCallback(() => {
    preserveRegistration(queryClient, registration, { email, agreementAccepted });
  }, [queryClient, registration, email, agreementAccepted]);
  const preserveLoginDraft = useCallback(() => {
    rememberGuestEmail(queryClient, 'login', entryKey, email);
  }, [queryClient, entryKey, email]);
  useLayoutEffect(() => {
    if (mode === 'account' || !beforeAgreement) {
      return;
    }

    beforeAgreement.current = mode === 'register' ? preserveRegisterDraft : preserveLoginDraft;

    return () => {
      beforeAgreement.current = null;
    };
  }, [beforeAgreement, preserveRegisterDraft, preserveLoginDraft, mode]);

  function toRecovery(event: MouseEvent<HTMLAnchorElement>) {
    if (isSameTabLinkClick(event)) {
      rememberGuestEmail(queryClient, 'login', entryKey, email, 'recovery');
    }
  }

  function switchMode(event: MouseEvent<HTMLAnchorElement>) {
    if (!isSameTabLinkClick(event)) {
      return;
    }

    if (mode === 'register') {
      preserveRegistration(queryClient, registration, { email, agreementAccepted }, true);
    } else {
      resumeRegistration(queryClient, entryKey);
    }
  }

  return { preserveRegisterDraft, toRecovery, switchMode };
}

export type EntryLinks = ReturnType<typeof useEntryLinks>;
