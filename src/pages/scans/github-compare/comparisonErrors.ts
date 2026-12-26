import { canRetryGitHubRead, GitHubScanHttpError } from '@/shared/api/scans/githubScanTransport';
import { GitHubComparisonError } from './githubComparison';

export function temporaryReadFailure(error: unknown) {
  return error instanceof GitHubScanHttpError
    ? canRetryGitHubRead(error)
    : error instanceof TypeError || (error instanceof DOMException && error.name === 'TimeoutError');
}

export function requestMessage(error: unknown, fallback: string) {
  if (error instanceof GitHubComparisonError) {
    return error.message;
  }

  if (!(error instanceof GitHubScanHttpError)) {
    return fallback;
  }

  if (error.status === 401) {
    return 'Сессия истекла. Войдите снова.';
  }

  if (error.status === 429) {
    return 'Слишком много запросов. Повторите позже.';
  }

  return fallback;
}
