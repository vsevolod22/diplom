import type { LiveContext } from '@/features/scans/liveScanContext';
import {
  canRetryGitHubRead,
  GitHubScanHttpError,
  type GitHubScan,
  type GitHubScanTransport,
} from '@/shared/api/scans/githubScanTransport';

export type GitHubScanSession = { scope: LiveContext['scope']; transport: GitHubScanTransport };
export const GITHUB_SCANS = '/scans/github';
export const GITHUB_COMPARE = `${GITHUB_SCANS}/compare`;

export function historyKey(scope: LiveContext['scope']) {
  return [...scope, 'github', 'list'];
}

export function scanReadOptions(transport: GitHubScanTransport, canRetry = canRetryGitHubRead) {
  return {
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    networkMode: 'always',
    retry: (count: number, error: unknown) => count === 0 && transport.isCurrent() && canRetry(error),
    retryDelay: 500,
  } as const;
}

export function isPendingScan(scan: GitHubScan | undefined): boolean {
  return scan?.state === 'queued' || scan?.state === 'running';
}

export function isAccessDenied(error: unknown) {
  return error instanceof GitHubScanHttpError && [401, 403, 404].includes(error.status);
}

export function requestMessage(error: unknown, fallback: string): string {
  if (!(error instanceof GitHubScanHttpError)) {
    return fallback;
  }

  switch (error.status) {
    case 401:
      return 'Сессия истекла. Войдите снова.';
    case 403:
      return 'У аккаунта нет доступа.';
    case 404:
      return 'Проверка недоступна.';
    case 429:
      return 'Слишком много запросов. Повторите позже.';
    default:
      return fallback;
  }
}
