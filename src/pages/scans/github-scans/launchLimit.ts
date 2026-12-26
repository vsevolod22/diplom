import { toast } from 'sonner';
import type { readGitHubCreateLimit } from '@/shared/api/scans/githubPendingCreateIntent';
import type { GitHubCreationLimit, GitHubScanHttpError } from '@/shared/api/scans/githubScanTransport';

const CREATE_LIMIT_TOAST_ID = 'github-create-limit';
// Client pause when the server refuses a launch without Retry-After.
const CREATE_LIMIT_CLIENT_PAUSE_MS = 30_000;
const creationLimits: Record<GitHubCreationLimit, string> = {
  'account-minute': 'Исчерпан минутный лимит попыток аккаунта.',
  'account-active': 'Достигнут лимит одновременных проверок аккаунта.',
  'github-active': 'В аккаунте уже две проверки GitHub в очереди или в работе.',
  capacity: 'Все места для новых проверок сейчас заняты.',
};

export type LaunchLimit = NonNullable<ReturnType<typeof readGitHubCreateLimit>>;
export type LimitToast = { id: string | number | null; sequence: number };

export function secondsRemaining(deadline: number, now: number) {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

export function launchRefusal(error: GitHubScanHttpError, commitUrl: string, retained: boolean) {
  const refusedAt = Date.now();
  const retryAt = error.retryAt ?? refusedAt + CREATE_LIMIT_CLIENT_PAUSE_MS;
  const limit = { commitUrl, retryAt, retained, reason: error.creationLimit };

  return {
    limit,
    seconds: secondsRemaining(retryAt, refusedAt),
    refreshHistory: error.creationLimit === 'github-active' || error.creationLimit === 'account-active',
  };
}

function limitToastText(limit: LaunchLimit, seconds: number) {
  const head = limit.retained
    ? 'Запуск временно ограничен.'
    : limit.reason
      ? creationLimits[limit.reason]
      : 'Сервис ограничил запуск.';

  return seconds > 0 ? `${head} Повторите через ${seconds} с.` : `${head} Можно повторить запуск.`;
}

export function dismissLimitToast(notice: LimitToast) {
  if (notice.id !== null) {
    toast.dismiss(notice.id);
  }

  notice.id = null;
}

export function showLimitToast(notice: LimitToast, source: LaunchLimit, seconds: number, retry?: () => void) {
  // Sonner removes closed notifications asynchronously. Only update a still-visible toast.
  const id =
    notice.id ??
    (notice.sequence++ === 0 ? CREATE_LIMIT_TOAST_ID : `${CREATE_LIMIT_TOAST_ID}-${notice.sequence}`);
  notice.id = id;
  const forget = () => {
    if (notice.id === id) {
      notice.id = null;
    }
  };
  toast.error(limitToastText(source, seconds), {
    id,
    onDismiss: forget,
    onAutoClose: forget,
    closeButton: true,
    action: retry
      ? {
          label: 'Повторить',
          onClick: (event) => {
            event.preventDefault();

            if (notice.id === id) {
              retry();
            }
          },
        }
      : undefined,
  });
}
