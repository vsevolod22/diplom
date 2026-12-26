import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { QueryClient, UseQueryResult } from '@tanstack/react-query';
import type { RateLimitWait } from '@/features/auth/model/useRateLimitWait';
import type { ChatConsentRevocation } from '@/features/auth/ui/ChatConsentPanel/ChatConsentPanel';
import type {
  ReportPreferencesEdit,
  ReportPreferencesSuspension,
} from '@/features/auth/ui/ReportPreferencesPanel/ReportPreferencesPanel';
import type { DemoUser } from '@/shared/api/auth/demoAuth';
import { BROWSER_SESSION_QUERY_KEY } from '@/shared/api/auth/readBrowserSession';
import { scanSession, subscribeScanSession } from '@/shared/api/auth/scanSession';
import type {
  AccountSecurityAction,
  AccountSecurityDraft,
} from './ui/AccountSecurityForm/AccountSecurityForm';
import { useAccountView } from './useAccountView';
import type { AuthMode, AuthOperation } from './useAuthOperation';

export const emptySecurityDraft: AccountSecurityDraft = {
  currentPassword: '',
  revokePassword: '',
  newPassword: '',
  confirmation: '',
};

// Keep drafts and focus guards above the private-data gate. A background /me removes the panels.
export function useAccountDrafts(queryClient: QueryClient, available: AuthOperation['available']) {
  const [rateLimit, setRateLimit] = useState<(RateLimitWait & { action: AccountSecurityAction }) | null>(
    null,
  );
  const [draft, setDraft] = useState({ owner: null as string | null, ...emptySecurityDraft });
  const [disclosure, setDisclosure] = useState<{
    owner: string | null;
    section: AccountSecurityAction | null;
  }>({ owner: null, section: null });
  const [preferences, setPreferences] = useState<{ owner: string | null; open: boolean }>({
    owner: null,
    open: false,
  });
  const suspension = useRef<ReportPreferencesSuspension>(null);
  const submittedEdit = useRef<ReportPreferencesEdit>(null);
  const pendingRevocation = useRef<ChatConsentRevocation | null>(null);
  const canSuspend = useCallback(() => {
    const check = queryClient.getQueryState(BROWSER_SESSION_QUERY_KEY);

    return available() && check?.status === 'success' && check.fetchStatus !== 'idle';
  }, [available, queryClient]);
  const view = useAccountView(canSuspend);
  const discardSuspension = useCallback(() => {
    const suspended = suspension.current;

    if (suspended && suspended !== 'stale') {
      suspended.focus?.guard.abort();
    }

    suspension.current = null;
  }, []);

  function prepareLogout() {
    setDisclosure({ owner: null, section: null });
    setPreferences({ owner: null, open: false });
    setRateLimit(null);
    discardSuspension();
    submittedEdit.current = null;
    pendingRevocation.current?.controller.abort();
    pendingRevocation.current = null;
    view.clear();
  }

  return {
    security: { draft, setDraft, disclosure, setDisclosure, rateLimit, setRateLimit },
    reports: {
      preferences,
      setPreferences,
      suspension,
      submittedEdit,
      canSuspend,
      discardSuspension,
      pendingRevocation,
    },
    view,
    prepareLogout,
  };
}

export type AccountDrafts = ReturnType<typeof useAccountDrafts>;

export function useAccountTransitions(
  mode: AuthMode,
  { release, setError }: AuthOperation,
  { reports: { pendingRevocation, discardSuspension }, security: { setRateLimit } }: AccountDrafts,
) {
  useLayoutEffect(
    () => () => {
      pendingRevocation.current?.controller.abort();
    },
    [pendingRevocation],
  );
  useLayoutEffect(() => {
    if (mode !== 'account') {
      return;
    }

    let lastOwner = scanSession().subject;
    const unsubscribe = subscribeScanSession(() => {
      discardSuspension();
      const owner = scanSession().subject;

      // Revalidation temporarily hides the owner. Retire the UI operation only on a real switch.
      if (!owner || owner === lastOwner) {
        return;
      }

      if (lastOwner) {
        release();
        setError('');
        setRateLimit(null);
      }

      lastOwner = owner;
    });

    return () => {
      unsubscribe();
      discardSuspension();
    };
  }, [mode, discardSuspension, release, setError, setRateLimit]);
}

export function useAccountDraftReset(
  { security, reports, view: { clear } }: AccountDrafts,
  session: UseQueryResult<DemoUser | null>,
  subject: string | null,
  checkingSession: boolean,
) {
  const { draft, setDraft, disclosure, setDisclosure } = security;
  const { preferences, setPreferences } = reports;
  useLayoutEffect(
    () =>
      subscribeScanSession(() => {
        const owner = scanSession().subject;
        clear();

        if (owner) {
          setDraft((previous) =>
            previous.owner && previous.owner !== owner ? { owner: null, ...emptySecurityDraft } : previous,
          );
          setDisclosure((previous) =>
            previous.owner && previous.owner !== owner ? { owner: null, section: null } : previous,
          );
          setPreferences((previous) =>
            previous.owner && previous.owner !== owner ? { owner: null, open: false } : previous,
          );
        }
      }),
    [clear, setDraft, setDisclosure, setPreferences],
  );

  // The password draft is discarded on confirmed anonymous data even when the query is paused.
  useLayoutEffect(() => {
    const anonymous = session.isSuccess && session.data === null && !session.isFetching;

    if (anonymous || (subject && draft.owner !== subject)) {
      setDraft((previous) =>
        previous.owner === null &&
        !previous.currentPassword &&
        !previous.revokePassword &&
        !previous.newPassword &&
        !previous.confirmation
          ? previous
          : { owner: null, ...emptySecurityDraft },
      );
    }
  }, [subject, draft.owner, session.isSuccess, session.data, session.isFetching, setDraft]);
  useLayoutEffect(() => {
    const anonymous = session.isSuccess && session.data === null && !checkingSession;

    if (anonymous || (subject && disclosure.owner && disclosure.owner !== subject)) {
      setDisclosure((previous) => (previous.owner === null ? previous : { owner: null, section: null }));
      clear();
    }
  }, [checkingSession, subject, disclosure.owner, session.isSuccess, session.data, clear, setDisclosure]);
  useLayoutEffect(() => {
    const anonymous = session.isSuccess && session.data === null && !checkingSession;

    if (anonymous || (subject && preferences.owner && preferences.owner !== subject)) {
      setPreferences((previous) => (previous.owner === null ? previous : { owner: null, open: false }));
    }
  }, [checkingSession, subject, preferences.owner, session.isSuccess, session.data, setPreferences]);
}
