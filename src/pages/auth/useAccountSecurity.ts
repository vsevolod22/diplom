import { useLayoutEffect } from 'react';
import type { QueryClient } from '@tanstack/react-query';
import type { NavigateFunction } from 'react-router-dom';
import {
  AuthSecurityError,
  changePassword,
  revokeAllSessions,
  securityErrorMessage,
  shouldRecheckSession,
} from '@/shared/api/auth/accountSecurity';
import {
  invalidateConfirmedBrowserSession,
  revalidateBrowserSession,
} from '@/shared/api/auth/revalidateBrowserSession';
import { scanSession } from '@/shared/api/auth/scanSession';
import { rateLimitWaitFromDeadline } from './authActions';
import { pendingAccountAction, startAccountAction } from './pendingAccountAction';
import type {
  AccountSecurityAction,
  AccountSecurityDraft,
} from './ui/AccountSecurityForm/AccountSecurityForm';
import { emptySecurityDraft, type AccountDrafts } from './useAccountDrafts';
import type { AuthMode, AuthOperation } from './useAuthOperation';

type SecurityContext = {
  queryClient: QueryClient;
  entryKey: string;
  navigate: NavigateFunction;
  operation: AuthOperation;
  owner: string | null;
  security: AccountDrafts['security'];
};

const notices = {
  'change-password': 'Пароль изменён. Все сессии завершены — войдите с новым паролем.',
  'revoke-all': 'Все сессии завершены. Войдите заново.',
};

function beginSecurityAction(
  action: AccountSecurityAction,
  { queryClient, entryKey, operation, owner, security }: SecurityContext,
) {
  const { draft, rateLimit, setRateLimit } = security;

  if (!operation.available() || operation.logoutPending) {
    return;
  }

  if (rateLimit?.action === action && rateLimit.retryAt > Date.now()) {
    return;
  }

  const initial = scanSession();

  if (!initial.subject || owner !== initial.subject || draft.owner !== initial.subject) {
    operation.setError('Введите текущий пароль.');

    return;
  }

  if (rateLimit?.action === action) {
    setRateLimit(null);
  }

  const finish = startAccountAction(queryClient, entryKey, initial.generation, action);
  const current = operation.claim();
  operation.showPending(action);
  operation.setError('');

  return { generation: initial.generation, current, finish };
}

async function submitSecurityAction(action: AccountSecurityAction, context: SecurityContext) {
  const started = beginSecurityAction(action, context);

  if (!started) {
    return;
  }

  const { current, generation, finish } = started;
  const { queryClient, navigate, operation, security } = context;
  const { draft, setDraft, setRateLimit } = security;
  const sessionNotice = notices[action];
  let resumedNotice: string | undefined;
  let resumedError: string | undefined;
  let completed = false;
  let leaving = false;
  try {
    if (action === 'change-password') {
      await changePassword(draft.currentPassword, draft.newPassword);
    } else {
      await revokeAllSessions(draft.revokePassword);
    }

    completed = true;

    if (current()) {
      setDraft({ owner: null, ...emptySecurityDraft });
    }

    const invalidated =
      current() && scanSession().generation === generation
        ? await invalidateConfirmedBrowserSession(queryClient)
        : false;

    if (current() && invalidated) {
      navigate('/login', { replace: true, state: { sessionNotice } });
      leaving = true;
    } else {
      // A late response may clear the cookie, but cannot act for a newly displayed owner.
      const sameSession = scanSession().generation === generation;
      const verified = await revalidateBrowserSession(queryClient);

      if (sameSession && verified === null) {
        resumedNotice = sessionNotice;
      }

      if (current()) {
        operation.setError('Запрос выполнен. Проверьте вход.');
      }
    }
  } catch (reason) {
    const message = completed
      ? 'Запрос выполнен. Не удалось подтвердить вход.'
      : securityErrorMessage(reason);
    resumedError = message;

    if (!completed && shouldRecheckSession(reason)) {
      try {
        await revalidateBrowserSession(queryClient);
      } catch {
        // Keep the action error while the account waits for the next session check.
      }
    }

    if (current()) {
      operation.setError(message);

      if (reason instanceof AuthSecurityError && reason.code === 'RATE_LIMITED') {
        setRateLimit({ action, ...rateLimitWaitFromDeadline(reason.retryAt) });
      }
    }
  } finally {
    finish({ generation: scanSession().generation, notice: resumedNotice, error: resumedError });

    // Keep the account gate from replacing this transition and dropping the success notice.
    if (current() && !leaving) {
      operation.release();
    }
  }
}

export function useAccountSecurity(mode: AuthMode, context: SecurityContext, view: AccountDrafts['view']) {
  const { queryClient, entryKey, navigate, operation, owner, security } = context;
  const { claimed, claim, showPending, release, setError } = operation;

  // Back can rejoin an operation for this history entry without replaying the POST or holding the password.
  useLayoutEffect(() => {
    if (mode !== 'account' || claimed()) {
      return;
    }

    const pending = pendingAccountAction(queryClient, entryKey, scanSession().generation);

    if (!pending) {
      return;
    }

    const ownsOperation = claim();
    showPending(pending.action);
    void pending.result.then(({ notice, error, generation }) => {
      if (!ownsOperation()) {
        return;
      }

      const current = scanSession();

      if (current.generation === generation && notice && current.subject === null) {
        navigate('/login', { replace: true, state: { sessionNotice: notice } });

        return;
      }

      release();

      if (current.generation === pending.generation && error) {
        setError(error);
      }
    });
  }, [mode, queryClient, entryKey, navigate, claimed, claim, showPending, release, setError]);

  return {
    draft: security.draft.owner === owner ? security.draft : emptySecurityDraft,
    openSection: security.disclosure.owner === owner ? security.disclosure.section : null,
    onSectionChange: (section: AccountSecurityAction | null) => security.setDisclosure({ owner, section }),
    onSuspendFocus: view.suspend,
    onResumeFocus: view.resume,
    onClearError: () => setError(''),
    rateLimit: security.rateLimit,
    onChange: (draft: AccountSecurityDraft) => security.setDraft({ ...draft, owner }),
    onSubmit: (action: AccountSecurityAction) => void submitSecurityAction(action, context),
  };
}
