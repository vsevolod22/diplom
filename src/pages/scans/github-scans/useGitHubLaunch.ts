import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { announceLaunch } from '@/features/scan-notifications/events';
import {
  hasPendingGitHubCreate,
  readGitHubCreateLimit,
  readPendingGitHubCommits,
  releasePendingGitHubCreate,
  rememberGitHubCreateLimit,
  reservePendingGitHubCreate,
} from '@/shared/api/scans/githubPendingCreateIntent';
import { canRetryGitHubRead, GitHubScanHttpError } from '@/shared/api/scans/githubScanTransport';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import { useRepositoryPicker } from '../useRepositoryPicker';
import { clearFormDraft, useSaveFormDraft, type GitHubScanFormProps } from './formDraft';
import {
  dismissLimitToast,
  launchRefusal,
  secondsRemaining,
  showLimitToast,
  type LaunchLimit,
  type LimitToast,
} from './launchLimit';
import { GITHUB_SCANS, historyKey, requestMessage } from './scanQueries';

type LaunchMode = 'launch' | 'receipt';
type Reservation = ReturnType<typeof reservePendingGitHubCreate>;

export function useGitHubLaunch(props: GitHubScanFormProps) {
  const { scope, transport, previous, initialDraft } = props;
  const client = useQueryClient();
  const navigate = useNavigate();
  const { key: entryKey } = useLocation();
  const [, generation, subject] = scope;
  const session = { generation, subject };
  // Restore the deadline silently. Only a refusal or a manual retry can show its toast.
  const [limit, setLimit] = useState(() => readGitHubCreateLimit(session));
  const pendingCommits = readPendingGitHubCommits(session);
  const picker = useRepositoryPicker(
    () =>
      initialDraft ?? {
        input: previous?.commitUrl ?? limit?.commitUrl ?? pendingCommits[0] ?? '',
        head: null,
      },
    scope,
  );
  useSaveFormDraft(client, props, entryKey, picker.draft);
  const [authorized, setAuthorized] = useState(false);
  const [permissionError, setPermissionError] = useState(false);
  const permissionRef = useRef<HTMLInputElement>(null);
  const [submitting, setSubmitting] = useState<LaunchMode | null>(null);
  const [error, setError] = useState<string | null>(null);
  useErrorToast(error);
  const operation = useRef<AbortController | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const launchRef = useRef<(target: string) => void>(() => {});
  const limitToast = useRef<LimitToast>({ id: null, sequence: 0 });
  useEffect(() => {
    const notice = limitToast.current;

    return () => {
      operation.current?.abort();
      dismissLimitToast(notice);
    };
  }, []);

  const normalized = picker.commit;
  const retryAt = limit?.retryAt ?? null;
  const unconfirmed = Boolean(normalized && hasPendingGitHubCreate(session, normalized));
  const otherPending = pendingCommits.filter((url) => url !== normalized);
  const commitReady = Boolean(normalized) && !(picker.loading && picker.name);

  function resetPermission() {
    dismissLimitToast(limitToast.current);
    setAuthorized(false);
    setPermissionError(false);
    setError(null);
  }

  function changeCommitUrl(value: string) {
    resetPermission();
    picker.change(value);
  }

  function refreshHead() {
    resetPermission();
    picker.search(0);
  }

  function requirePermission() {
    if (!authorized) {
      setPermissionError(true);
      permissionRef.current?.focus();
    }
  }

  function changePermission(checked: boolean) {
    setPermissionError(false);
    setAuthorized(checked);
  }

  function rememberLimit(next: LaunchLimit | null) {
    rememberGitHubCreateLimit(session, next);
    setLimit(next);
  }

  function notifyLimit(source: LaunchLimit, seconds: number) {
    const retry = source.commitUrl === normalized ? () => launchRef.current(source.commitUrl) : undefined;
    showLimitToast(limitToast.current, source, seconds, retry);
  }

  function launch() {
    if (submitting || operation.current || !transport.isCurrent()) {
      return;
    }

    if (limit && retryAt !== null) {
      const remaining = secondsRemaining(retryAt, Date.now());

      if (remaining > 0) {
        notifyLimit(limit, remaining);

        return;
      }
    }

    if (!commitReady || !authorized) {
      return;
    }

    void submit(formRef.current, unconfirmed ? 'receipt' : 'launch');
  }

  useLayoutEffect(() => {
    launchRef.current = (target) => {
      if (target === normalized) {
        launch();
      }
    };

    return () => {
      launchRef.current = () => {};
    };
  });

  function refreshHistory() {
    void client.invalidateQueries({ queryKey: historyKey(scope), exact: true });
  }

  function handleRefusal(reason: unknown, reservation: Reservation) {
    const limited = reason instanceof GitHubScanHttpError && reason.status === 429;
    const rejected = reason instanceof GitHubScanHttpError && [400, 401, 403, 409].includes(reason.status);

    // A replay's rejection does not establish whether the original request committed.
    if ((limited || rejected) && reservation && !reservation.retained) {
      releasePendingGitHubCreate(session, reservation.intent);
    }

    if (limited && reservation) {
      const { intent, retained } = reservation;
      const refusal = launchRefusal(reason, intent.commitUrl, retained);
      rememberLimit(refusal.limit);
      picker.change(intent.commitUrl);
      notifyLimit(refusal.limit, refusal.seconds);

      if (refusal.refreshHistory) {
        refreshHistory();
      }

      return;
    }

    if (rejected) {
      setAuthorized(false);
      setError(
        requestMessage(
          reason,
          reason.status === 400
            ? 'Проверьте ссылку и подтвердите разрешение.'
            : 'Запуск отклонён. Проверьте историю.',
        ),
      );

      return;
    }

    const retryable = canRetryGitHubRead(reason);

    if (!reservation || !retryable) {
      setError(requestMessage(reason, 'Запуск не подтверждён.'));
    }

    if (retryable) {
      setAuthorized(false);
      refreshHistory();
    }
  }

  async function submit(form: HTMLFormElement | null, mode: LaunchMode) {
    if (!form || !normalized || !authorized || operation.current || !transport.isCurrent()) {
      return;
    }

    if (retryAt !== null && Date.now() < retryAt) {
      return;
    }

    if (hasPendingGitHubCreate(session, normalized) !== (mode === 'receipt')) {
      return;
    }

    const controller = new AbortController();
    const current = () => !controller.signal.aborted && form.isConnected && transport.isCurrent();
    setError(null);
    let reservation: Reservation = null;
    try {
      reservation = reservePendingGitHubCreate(session, normalized);

      if (!reservation) {
        setError(
          'Слишком много запусков без подтверждения. Проверьте историю или повторите предыдущий запуск.',
        );

        return;
      }

      operation.current = controller;
      setSubmitting(mode);
      rememberLimit(null);
      dismissLimitToast(limitToast.current);
      const { intent } = reservation;
      const { scanId } = await transport.create({ ...intent, authorized: true }, controller.signal);

      if (!current()) {
        return;
      }

      releasePendingGitHubCreate(session, intent);
      clearFormDraft(client, scope, entryKey);

      if (reservation.retained) {
        toast.success('Проверка открыта');
      } else {
        announceLaunch('github', scanId, intent.commitUrl);
      }

      const { activeElement, body } = form.ownerDocument;
      const handOffFocus = activeElement === body || form.contains(activeElement);
      navigate(`${GITHUB_SCANS}/${scanId}`, {
        state: {
          ...(handOffFocus ? { launchFocusGeneration: generation } : {}),
        },
      });
    } catch (reason) {
      operation.current = null;

      if (!current()) {
        return;
      }

      setSubmitting(null);
      handleRefusal(reason, reservation);
    }
  }

  return {
    formRef,
    picker,
    changeCommitUrl,
    refreshHead,
    commitReady,
    permission: {
      ref: permissionRef,
      authorized,
      error: permissionError,
      require: requirePermission,
      change: changePermission,
    },
    submitting,
    unconfirmed,
    otherPending,
    limitedTarget: limit?.commitUrl === normalized,
    launch,
  };
}
