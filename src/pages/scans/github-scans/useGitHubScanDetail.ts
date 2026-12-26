import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { skipToken, useQuery, type QueryClient } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';
import { canRetryGitHubRead, type GitHubScan } from '@/shared/api/scans/githubScanTransport';
import { useClickGuard } from '@/shared/hooks/useClickGuard';
import { useFocusAfterRemoval } from '@/shared/hooks/useFocusAfterRemoval';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import { rememberGitHubRepeat, rememberGitHubReport } from '../githubReportNavigation';
import { describeScanStatus } from './scanProgress';
import {
  isAccessDenied,
  isPendingScan,
  requestMessage,
  scanReadOptions,
  type GitHubScanSession,
} from './scanQueries';

const STATUS_INTERVAL_MS = 3000;
const MAX_STATUS_READS = 80;

export type GitHubScanDetailProps = GitHubScanSession & { scanId: string };

function acceptSnapshot(previous: GitHubScan | undefined, next: GitHubScan) {
  if (previous && previous.commitUrl !== next.commitUrl) {
    throw new Error('Цель проверки изменилась.');
  }

  if (previous && !isPendingScan(previous) && previous.state !== next.state) {
    return previous;
  }

  if (
    previous?.stageUpdatedAt &&
    next.stageUpdatedAt &&
    Date.parse(next.stageUpdatedAt) < Date.parse(previous.stageUpdatedAt)
  ) {
    return previous;
  }

  return next;
}

function useStatusQuery(
  client: QueryClient,
  { scope, scanId, transport }: GitHubScanDetailProps,
  cancelling: boolean,
) {
  const queryKey = [...scope, 'github', 'detail', scanId];
  const status = useQuery({
    ...scanReadOptions(transport),
    queryKey,
    queryFn: async ({ signal }) => {
      const next = await transport.get(scanId, signal);
      signal.throwIfAborted();

      return acceptSnapshot(client.getQueryData<GitHubScan>(queryKey), next);
    },
    refetchOnWindowFocus: (query) =>
      !cancelling &&
      isPendingScan(query.state.data) &&
      (!query.state.error || canRetryGitHubRead(query.state.error))
        ? 'always'
        : false,
    refetchIntervalInBackground: false,
    refetchInterval: (query) =>
      !cancelling &&
      !query.state.error &&
      isPendingScan(query.state.data) &&
      query.state.dataUpdateCount < MAX_STATUS_READS
        ? STATUS_INTERVAL_MS
        : false,
  });
  const denied = isAccessDenied(status.error);
  const staleProgress = status.isError && canRetryGitHubRead(status.error) && isPendingScan(status.data);
  const scan = status.isSuccess || staleProgress ? status.data : undefined;
  const pending = isPendingScan(scan);
  const exhausted = pending && (client.getQueryState(queryKey)?.dataUpdateCount ?? 0) >= MAX_STATUS_READS;
  const updatesPaused = exhausted || cancelling || staleProgress;
  const readAt = denied ? 0 : status.dataUpdatedAt;
  const canRefreshStatus =
    !denied && (status.isError || exhausted || (status.isPending && status.errorUpdateCount > 0));
  const readError = status.isError ? requestMessage(status.error, 'Не удалось загрузить статус.') : null;

  return {
    queryKey,
    refetch: status.refetch,
    snapshot: {
      scan,
      pending,
      cancelling,
      staleProgress,
      updatesPaused,
      readAt,
      loading: status.isPending,
      statusRequestPending: status.fetchStatus !== 'idle',
      canRefreshStatus,
      denied,
      readError,
    },
  };
}

export function useGitHubScanDetail(client: QueryClient, props: GitHubScanDetailProps) {
  const { scope, transport, scanId } = props;
  const [cancelling, setCancelling] = useState(false);
  const guardStatusClick = useClickGuard();
  const [cancelError, setCancelError] = useState<string | null>(null);
  const operation = useRef<AbortController | null>(null);
  useEffect(() => () => operation.current?.abort(), []);
  const statusHeading = useRef<HTMLHeadingElement>(null);
  const { trackRemoval, restoreFocus } = useFocusAfterRemoval();
  const actionRef = useCallback(
    (button: HTMLButtonElement | null) => trackRemoval(button, () => statusHeading.current),
    [trackRemoval],
  );
  useLayoutEffect(() => {
    restoreFocus(transport.isCurrent());
  });

  const { hash, key } = useLocation();
  const visitKey = useMemo(() => [...scope, 'github', 'report-visit', scanId, key], [scope, scanId, key]);
  // Start cache expiry on departure, even if the user spends a long time reading the report.
  useQuery({ queryKey: visitKey, queryFn: skipToken, notifyOnChangeProps: [] });
  const { queryKey, refetch, snapshot } = useStatusQuery(client, props, cancelling);
  const { scan, pending, staleProgress, denied, statusRequestPending, readError } = snapshot;
  const loadedId = scan?.scanId;
  useEffect(() => {
    if (hash !== '#github-status' || !loadedId) {
      return;
    }

    const heading = statusHeading.current;
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView?.({ block: 'center' });
  }, [hash, key, loadedId]);
  const cancellationNotice = pending ? cancelError : null;
  useErrorToast(
    denied || cancelling ? null : (cancellationNotice ?? (statusRequestPending ? null : readError)),
  );

  async function cancel() {
    if (!scan || !pending || staleProgress || operation.current || !transport.isCurrent()) {
      return;
    }

    const controller = new AbortController();
    const current = () => !controller.signal.aborted && transport.isCurrent();
    operation.current = controller;
    setCancelling(true);
    setCancelError(null);
    try {
      await client.cancelQueries({ queryKey, exact: true });
      const latest = client.getQueryState<GitHubScan>(queryKey);

      if (!current() || latest?.status !== 'success' || !isPendingScan(latest.data)) {
        return;
      }

      const { state } = await transport.cancel(scanId, controller.signal);
      await client.cancelQueries({ queryKey, exact: true });

      if (!current()) {
        return;
      }

      client.setQueryData<GitHubScan>(queryKey, {
        ...scan,
        state,
        stage: undefined,
        stageUpdatedAt: undefined,
      });
    } catch (error) {
      if (!current()) {
        return;
      }

      // Keep the pinned commit for identity checking while re-reading the authoritative state.
      const refreshed = await refetch({ cancelRefetch: false });

      if (current() && (!refreshed.isSuccess || isPendingScan(refreshed.data))) {
        setCancelError(requestMessage(error, 'Отмена не подтверждена.'));
      }
    } finally {
      operation.current = null;

      if (current()) {
        setCancelling(false);
      }
    }
  }

  function refreshStatus() {
    setCancelError(null);
    void refetch({ cancelRefetch: false });
  }

  function rememberComparison() {
    if (scan && transport.isCurrent()) {
      rememberGitHubReport(client, scope, scan);
    }
  }

  function rememberRepeat() {
    if (scan && transport.isCurrent()) {
      rememberGitHubRepeat(client, scope, scan);
    }
  }

  return {
    queryKey,
    visitKey,
    refetch,
    panel: {
      scanId,
      snapshot,
      view: describeScanStatus(snapshot),
      statusHeading,
      actionRef,
      guardStatusClick,
      cancel,
      refreshStatus,
      rememberComparison,
      rememberRepeat,
    },
  };
}
