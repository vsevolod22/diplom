import { useSyncExternalStore } from 'react';
import { isLogoutPending, subscribeLogout } from './demoAuth';

export function useLogoutPending() {
  return useSyncExternalStore(subscribeLogout, isLogoutPending, isLogoutPending);
}
