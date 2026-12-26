import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { useLogoutPending } from '@/shared/api/auth/useLogoutPending';
import type { AccountSecurityAction } from './ui/AccountSecurityForm/AccountSecurityForm';

export type AuthMode = 'register' | 'login' | 'account';
export type PendingAccountAction = AccountSecurityAction | 'logout' | null;

/** One synchronous lock for the mounted route. Registration can outlive it in registrationFlow. */
export function useAuthOperation(mode: AuthMode, registrationBusy: boolean) {
  const mounted = useRef(false);
  const operation = useRef<symbol | null>(null);
  useLayoutEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
      operation.current = null;
    };
  }, []);

  const [localBusy, setBusy] = useState(false);
  const logoutPending = useLogoutPending();
  const [localAction, setPendingAction] = useState<PendingAccountAction>(null);
  const [error, setError] = useState('');
  const accountLogout = mode === 'account' && logoutPending;
  const busy = mode === 'register' ? registrationBusy : localBusy || accountLogout;
  const pendingAction: PendingAccountAction = accountLogout ? 'logout' : localAction;

  const available = useCallback(() => mounted.current && !operation.current, []);
  const claimed = useCallback(() => operation.current !== null, []);
  const claim = useCallback(() => {
    const token = Symbol();
    operation.current = token;

    return () => mounted.current && operation.current === token;
  }, []);
  const showPending = useCallback((action: PendingAccountAction) => {
    setBusy(true);
    setPendingAction(action);
  }, []);
  const release = useCallback(() => {
    operation.current = null;
    setBusy(false);
    setPendingAction(null);
  }, []);

  return {
    busy,
    pendingAction,
    logoutPending,
    error,
    setError,
    available,
    claimed,
    claim,
    showPending,
    release,
  };
}

export type AuthOperation = ReturnType<typeof useAuthOperation>;
