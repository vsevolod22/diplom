import type { QueryClient } from '@tanstack/react-query';
import { currentDemoUser } from './demoAuth';
import { transitionScanSession } from './scanSession';

export const BROWSER_SESSION_QUERY_KEY = ['demo-auth', 'me'] as const;

export function requestBrowserSessionCheck(client: QueryClient) {
  return client.invalidateQueries(
    { queryKey: BROWSER_SESSION_QUERY_KEY, exact: true },
    { cancelRefetch: false },
  );
}

export async function readBrowserSession(client: QueryClient, signal: AbortSignal) {
  try {
    const user = await currentDemoUser(signal);

    if (signal.aborted) {
      throw new Error('Проверка сессии отменена');
    }

    transitionScanSession(user?.id ?? null, client);

    return user;
  } catch (error) {
    if (!signal.aborted) {
      transitionScanSession(null, client, false, 'unverified');
    }

    throw error;
  }
}
