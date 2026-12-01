import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import * as AlertDialog from '@radix-ui/react-alert-dialog';
import * as Tabs from '@radix-ui/react-tabs';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2, CircleDashed, CircleOff, LockKeyhole, XCircle } from 'lucide-react';
import { Link, useLocation, useNavigate, useNavigationType, useParams } from 'react-router-dom';

import { ScanChatWidget, type ScanChatWidgetControl } from '@/features/scans/ScanChatWidget';
import { ScanSummaryPanel } from '@/features/scans/ScanSummaryPanel';
import {
  isReportSourceCategory,
  reportSourceTargets,
  type ReportSourceCategory,
} from '@/features/scans/reportSourceNavigation';
import { scanSession } from '@/shared/api/auth/scanSession';
import { AdvisoryTranslationScope } from '@/features/scans/AdvisoryTranslationPanel';
import { ScanShell } from '@/features/scans/ScanShell';
import { useLiveScanSession } from '@/features/scans/liveScanContext';

import { ScanStatusAnnouncement } from '@/features/scans/ScanStatusAnnouncement';
import { ScanProgressPanel } from '@/features/scans/ScanProgressPanel';
import {
  scanCheckLabels,
  scanCheckSnapshot,
  scanReasonLabel,
} from '@/features/scans/scanProgressPresentation';
import { stateLabels } from '@/features/scans/scanStateLabels';
import { fixtureScanTransport, unavailableScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { ScanAccessError, ScanHttpError } from '@/shared/api/scans/httpScanTransport';
import type { ScanCoverage, ScanStatus } from '@/shared/api/scans/scanTransport';
import { Alert, Badge, Button, Skeleton } from '@/shared/ui/scan-primitives';
import { ScanInfoDialog } from '@/shared/ui/ScanInfoDialog';
import { ScanSelect, ScanSelectVisibility } from '@/shared/ui/ScanSelect';
import { ScanReportSections } from './ScanReportSections';
import { ScanReportOverview } from './ScanReportOverview';
import { ScanReportEvidencePage } from './ScanReportEvidencePage';
import { ScanSbomWatchToggle } from './ScanSbomWatchToggle';
import { parseScanReportEvidence } from './scanReportEvidence';
import './scan-detail-a1.css';
import '@/features/scans/scan-journey-motion.css';

import { identifierCountLabel } from '@/shared/api/scans/publicVulnerabilityIdentifiers';

const unavailableScope = ['live-scans', 'unavailable'] as const;
const terminalStates = new Set<ScanStatus['state']>(['completed', 'partial', 'failed', 'cancelled']);
import { summaryFragmentId } from '@/features/scans/summaryFragment';

const reportTabs = [
  { id: 'findings', label: 'Находки и исправления' },
  { id: 'coverage', label: 'Что проверено' },
  { id: 'ai', label: 'Объяснение ИИ' },
] as const;
type ReportTab = (typeof reportTabs)[number]['id'];

function reportAnchor(
  hash: string,
): { tab: ReportTab; focusId?: string; category?: ReportSourceCategory } | null {
  const tab = reportTabs.find(({ id }) => hash === `#scan-tab-${id}`);
  if (tab) return { tab: tab.id };
  const id = hash.slice(1);
  if (id === 'scan-a1-ai') return { tab: 'ai', focusId: id };
  // The summary owns its async targets so report-level navigation never moves focus to them.
  if (summaryFragmentId(hash)) return { tab: 'ai' };
  if (id === 'scan-a1-coverage' || id === 'report-coverage-heading') return { tab: 'coverage', focusId: id };
  for (const category of ['all', 'vuln', 'secret', 'config'] as const) {
    const target = reportSourceTargets[category];
    const focusId = category === 'all' ? target : `${target}-heading`;
    if (id === target || id === focusId) return { tab: 'findings', focusId, category };
  }
  return null;
}

function filterForReportSource(category: ReportSourceCategory, demo: boolean) {
  if (category === 'vuln') return demo ? 'vulnerability' : 'cve';
  return category === 'secret' ? 'secret' : 'all';
}

function focusReportAnchor(id: string) {
  const target = document.getElementById(id);
  if (!target || target.closest('[hidden]')) return;
  target.focus({ preventScroll: true });
  target.scrollIntoView?.({ block: 'start', behavior: 'instant' });
}

function ReportPanel({
  value,
  tabbed,
  selected,
  children,
}: {
  value: ReportTab;
  tabbed: boolean;
  selected: boolean;
  children: ReactNode;
}) {
  // Keep the same subtree (including pagers and in-flight reads) when a panel is hidden.
  const hidden = tabbed && !selected;
  return (
    <Tabs.Content
      value={value}
      forceMount
      hidden={hidden}
      inert={hidden}
      className="scan-a1__tab-panel"
      {...(!tabbed && { role: undefined, 'aria-labelledby': undefined, tabIndex: undefined, id: undefined })}
    >
      <ScanSelectVisibility hidden={hidden}>{children}</ScanSelectVisibility>
    </Tabs.Content>
  );
}

class StatusSnapshotGuard {
  accessFailure: ScanAccessError | null = null;
  constructor(public retainable: boolean) {}
}

function recoverableStatusError(error: unknown): boolean {
  if (error instanceof ScanAccessError) return false;
  if (error instanceof ScanHttpError) {
    // An auth-store outage does not confirm access, even when it uses HTTP 503.
    if (
      error.code &&
      (/(?:^|_)(?:AUTH|AUTHENTICATION|AUTHORIZATION|SESSION|ACCESS|UNAUTHORIZED|FORBIDDEN|CREDENTIALS)(?:_|$)/i.test(
        error.code,
      ) ||
        error.code === 'INVALID_ORIGIN')
    )
      return false;
    // GET status reports scanner availability as 503; unknown application codes stay fail-closed.
    if (error.code !== null) return error.status === 503 && error.code === 'SCANNER_UNAVAILABLE';
    // A proxy may return no application code; retain only for these transient server statuses.
    return [500, 502, 503, 504].includes(error.status);
  }
  // The existing transport does not type every HTTP failure. Unknown errors stay fail-closed;
  // only known browser fetch failures may preserve a previously validated snapshot.
  return (
    error instanceof TypeError &&
    [
      'Failed to fetch',
      'Load failed',
      'NetworkError when attempting to fetch resource.',
      'Network request failed',
      'fetch failed',
    ].includes(error.message)
  );
}

const coverageLabels: Record<ScanCoverage['status'], string> = {
  checked: 'Выполнено',
  failed: 'Сбой · не проверено',
  unsupported: 'Не поддерживается',
  not_authorized: 'Нет разрешения',
  skipped: 'Пропущено',
};
const coverageIcons = {
  checked: CheckCircle2,
  failed: XCircle,
  unsupported: CircleOff,
  not_authorized: LockKeyhole,
  skipped: CircleDashed,
} satisfies Record<ScanCoverage['status'], typeof CheckCircle2>;
const stateTone: Record<ScanStatus['state'], 'neutral' | 'info' | 'warning' | 'danger'> = {
  queued: 'neutral',
  running: 'info',
  cancelling: 'warning',
  completed: 'neutral',
  partial: 'warning',
  failed: 'danger',
  cancelled: 'neutral',
};

export function ScanDetailPage({ demo = false }: { demo?: boolean }) {
  const { scanId = '' } = useParams();
  const live = useLiveScanSession();
  const { hash } = useLocation();
  const evidence = parseScanReportEvidence(hash);
  const pageKey = JSON.stringify([demo, live?.scope, scanId]);
  if (evidence !== undefined) {
    return (
      <ScanReportEvidencePage
        key={JSON.stringify([pageKey, evidence])}
        demo={demo}
        scanId={scanId}
        evidence={evidence}
        transport={demo ? fixtureScanTransport : (live?.transport ?? unavailableScanTransport)}
        scope={demo ? ['fixture'] : (live?.scope ?? unavailableScope)}
      />
    );
  }
  // Remount all page state before requesting a different route, subject or session.
  return <ScanDetailContent key={pageKey} demo={demo} />;
}

function ScanDetailContent({ demo }: { demo: boolean }) {
  const { scanId = '' } = useParams();
  const location = useLocation();
  const navigationType = useNavigationType();
  const navigate = useNavigate();
  const [filter, setFilter] = useState('all');
  const [coverageOpen, setCoverageOpen] = useState(true);
  const handledAnchor = useRef(false);
  const chatWidget = useRef<ScanChatWidgetControl>(null);
  const chatOpener = useRef<HTMLAnchorElement>(null);
  const [sourceNavigation, setSourceNavigation] = useState<{
    category: ReportSourceCategory;
    snapshot: ScanStatus;
    session: string;
    fromKey: string;
  } | null>(null);

  const live = useLiveScanSession();
  const transport = demo ? fixtureScanTransport : (live?.transport ?? unavailableScanTransport);
  const enabled = !!scanId && (demo || transport.capabilities.list);
  const queryClient = useQueryClient();
  const scope = live?.scope ?? unavailableScope;
  const streamKey = `${scope.join(':')}:${scanId}`;

  const [realtime, setRealtime] = useState<'connecting' | 'connected' | 'reconnecting' | 'polling'>(
    'polling',
  );
  const scanQueryKey = demo ? ['scan', 'fixture', scanId] : [...scope, 'scan', scanId];
  const [snapshotGuard] = useState(() => {
    const cached = queryClient.getQueryCache().find({ queryKey: scanQueryKey, exact: true });
    const guard = cached?.meta?.statusSnapshotGuard;
    if (guard instanceof StatusSnapshotGuard) return guard;
    const state = queryClient.getQueryState<ScanStatus>(scanQueryKey);
    return new StatusSnapshotGuard(
      state?.status === 'success' && state.data?.scanId === scanId && state.dataUpdatedAt > 0,
    );
  });
  const cancellation = useMutation({
    mutationFn: (id: string) => {
      const current = queryClient.getQueryState<ScanStatus>(scanQueryKey);
      if (
        !enabled ||
        snapshotGuard.accessFailure ||
        current?.status !== 'success' ||
        current.data?.scanId !== id ||
        !['queued', 'running'].includes(current.data.state)
      ) {
        throw new Error('Для отмены требуется свежий подтверждённый статус');
      }
      return transport.cancel(id);
    },
    onSuccess: async (_, id) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [...scope, 'scan', id] }),
        queryClient.invalidateQueries({ queryKey: [...scope, 'results', id] }),
        queryClient.invalidateQueries({ queryKey: [...scope, 'sbom', id] }),
        queryClient.invalidateQueries({ queryKey: [...scope, 'vuln', id] }),
      ]);
    },
  });
  const scan = useQuery({
    queryKey: scanQueryKey,
    // The guard shares this exact session/owner/scan query's lifetime, including remounts and eviction.
    meta: { statusSnapshotGuard: snapshotGuard },
    queryFn: async ({ signal }) => {
      try {
        if (snapshotGuard.accessFailure) throw snapshotGuard.accessFailure;
        const next = await transport.get(scanId, signal);
        if (signal.aborted || next.scanId !== scanId) throw new Error('Снимок скана устарел');
        const current = queryClient.getQueryState<ScanStatus>(scanQueryKey);
        if (snapshotGuard.accessFailure) throw snapshotGuard.accessFailure;
        if (current?.error instanceof ScanAccessError) throw current.error;
        const previous = current?.data;
        if (
          previous &&
          (previous.scanId !== next.scanId ||
            (previous.digest && previous.digest !== next.digest) ||
            (previous.platform && previous.platform !== next.platform) ||
            (previous.imageReference && previous.imageReference !== next.imageReference))
        ) {
          throw new Error('Снимок скана устарел');
        }
        snapshotGuard.retainable = true;
        // An older in-flight poll must not reopen a scan after another GET confirmed its terminal state.
        if (previous && terminalStates.has(previous.state) && next.state !== previous.state) return previous;
        return next;
      } catch (error) {
        if (!signal.aborted) {
          if (error instanceof ScanAccessError) snapshotGuard.accessFailure = error;
          if (!recoverableStatusError(error)) snapshotGuard.retainable = false;
        }
        throw error;
      }
    },
    enabled,
    retry: false,
    refetchOnWindowFocus: false,
    refetchInterval: demo
      ? false
      : (query) => {
          if (
            snapshotGuard.accessFailure ||
            (query.state.error && !recoverableStatusError(query.state.error))
          )
            return false;
          const snapshot = query.state.data as ScanStatus | undefined;
          // Durable checkpoints do not emit SSE events; poll while active even when the stream is connected.
          return snapshot && ['queued', 'running', 'cancelling'].includes(snapshot.state) ? 2000 : false;
        },
  });
  const statusRequestPending = scan.fetchStatus !== 'idle';
  const loadingReport = scan.isPending && enabled;
  // With no data, a retry clears isError until it settles, but the query remembers the last failure.
  const showStatusRetry =
    enabled &&
    !snapshotGuard.accessFailure &&
    !(scan.error instanceof ScanAccessError) &&
    (scan.isError || (scan.isPending && statusRequestPending && scan.errorUpdateCount > 0));
  const statusHeading = useRef<HTMLHeadingElement>(null);
  const removedRetry = useRef<HTMLButtonElement | null>(null);
  const trackStatusRetry = useCallback((button: HTMLButtonElement | null) => {
    if (!button) return;
    return () => {
      // The body may have focus after removal even if the user had already left the button.
      const doc = button.ownerDocument;
      if (doc.activeElement === button && doc.hasFocus()) removedRetry.current = button;
    };
  }, []);
  useLayoutEffect(() => {
    const button = removedRetry.current;
    removedRetry.current = null;
    if (showStatusRetry || !enabled || !button || button.isConnected) return;
    const doc = button.ownerDocument;
    if (doc.activeElement === doc.body) statusHeading.current?.focus();
  }, [enabled, showStatusRetry]);

  const staleSnapshot =
    scan.isRefetchError &&
    snapshotGuard.retainable &&
    !snapshotGuard.accessFailure &&
    recoverableStatusError(scan.error);
  const showSnapshot =
    enabled &&
    !snapshotGuard.accessFailure &&
    scan.data?.scanId === scanId &&
    (scan.isSuccess || staleSnapshot);
  const checkSnapshot = showSnapshot && scan.data ? scanCheckSnapshot(scan.data) : undefined;
  const vulnEntry = checkSnapshot?.entries.find((entry) => entry.check === 'vuln');
  const vulnSubcoverage = vulnEntry?.result;
  const report = useQuery({
    queryKey: ['scan-results', 'fixture', scanId],
    queryFn: ({ signal }) => fixtureScanTransport.results(scanId, undefined, signal),
    enabled: demo && enabled && scan.isSuccess && scan.data.scanId === scanId,
    retry: false,
  });
  const active = showSnapshot && !!scan.data && ['queued', 'running', 'cancelling'].includes(scan.data.state);
  const tabbedReport = showSnapshot && !staleSnapshot && scan.data?.state === 'completed';
  const showSummary = tabbedReport && !demo && !!live;
  const showChat = !demo && !!live && showSnapshot && !staleSnapshot && !active;
  const anchor = reportAnchor(location.hash);
  const activeTab = anchor && (anchor.tab !== 'ai' || showSummary) ? anchor.tab : 'findings';
  const anchorFocusId = anchor?.focusId;
  const anchorCategory = anchor?.category;
  const anchorTab = anchor?.tab;
  const tabList = useRef<HTMLDivElement>(null);
  const previousTab = useRef(activeTab);

  useEffect(() => {
    if (demo || !active || !transport.capabilities.events || !transport.subscribeEvents) return;
    let mounted = true;
    let refreshing = false;
    let pending = false;
    let lastRefresh = Date.now();
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    setRealtime('connecting');
    const refresh = () => {
      pending = true;
      if (refreshing || refreshTimer || !mounted) return;
      refreshTimer = setTimeout(
        async () => {
          refreshTimer = undefined;
          if (!mounted) return;
          pending = false;
          refreshing = true;
          lastRefresh = Date.now();
          try {
            // Hints never replace status. Do not cancel/restart an overlapping GET.
            await queryClient.invalidateQueries(
              { queryKey: [...scope, 'scan', scanId] },
              { cancelRefetch: false },
            );
            if (mounted && queryClient.getQueryState([...scope, 'scan', scanId])?.status === 'success')
              await Promise.all([
                queryClient.invalidateQueries(
                  { queryKey: [...scope, 'results', scanId] },
                  { cancelRefetch: false },
                ),
                queryClient.invalidateQueries(
                  { queryKey: [...scope, 'sbom', scanId] },
                  { cancelRefetch: false },
                ),
                queryClient.invalidateQueries(
                  { queryKey: [...scope, 'vuln', scanId] },
                  { cancelRefetch: false },
                ),
              ]);
          } finally {
            refreshing = false;
            if (pending && mounted) refresh();
          }
        },
        Math.max(0, 1000 - (Date.now() - lastRefresh)),
      );
    };
    let close: () => void;
    try {
      close = transport.subscribeEvents(
        scanId,
        refresh,
        () => {
          if (!mounted) return;
          setRealtime('reconnecting');
          reconnectTimer ??= setTimeout(() => {
            if (mounted) setRealtime('polling');
          }, 15_000);
        },
        () => {
          if (!mounted) return;
          clearTimeout(reconnectTimer);
          reconnectTimer = undefined;
          setRealtime('connected');
          refresh();
        },
      );
    } catch {
      // Invalid ID or unavailable EventSource: keep polling the GET snapshot.
      setRealtime('polling');
      return;
    }
    return () => {
      mounted = false;
      clearTimeout(refreshTimer);
      clearTimeout(reconnectTimer);
      close();
    };
  }, [demo, active, transport, queryClient, scanId, streamKey, scope]);

  const reportData = demo && scan.isSuccess && report.isSuccess ? report.data : undefined;
  const pendingChecks = demo
    ? []
    : (checkSnapshot?.entries.filter((item) => item.outcome === null).map((item) => item.check) ?? []);
  const liveCoverage: Array<ScanCoverage & { pendingPublication?: boolean }> | undefined = demo
    ? undefined
    : checkSnapshot?.entries.flatMap(({ check, outcome, result }) =>
        outcome === null
          ? []
          : [
              {
                check: scanCheckLabels[check],
                status: outcome,
                reason: result?.reason ?? result?.errorCode ?? undefined,
                scannerVersion: result?.scannerVersion ?? undefined,
                checksVersion: result?.checksVersion,
                resourcePolicyVersion: result?.resourcePolicyVersion,
                pendingPublication: active && !!scan.data?.progress,
              },
            ],
      );
  const coverage: Array<ScanCoverage & { pendingPublication?: boolean }> =
    liveCoverage ?? reportData?.coverage ?? [];
  const changeFilter = (value: string) => {
    if (!staleSnapshot) setFilter(value);
  };
  const goToReportHash = (hash: string, intent?: 'source') => {
    void navigate(
      { pathname: location.pathname, search: location.search, hash },
      { replace: location.hash === hash, state: intent },
    );
  };
  const handleOverviewLink = (event: MouseEvent<HTMLDivElement>) => {
    if (
      !tabbedReport ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      !(event.target instanceof Element)
    )
      return;
    const hash = event.target.closest('a')?.getAttribute('href');
    if (!hash || !reportAnchor(hash)) return;
    event.preventDefault();
    goToReportHash(hash);
  };

  const sourceNavigationCurrent = useCallback(() => {
    if (
      demo ||
      !live ||
      !showSnapshot ||
      staleSnapshot ||
      snapshotGuard.accessFailure ||
      !snapshotGuard.retainable
    )
      return false;
    const session = scanSession();
    const current = queryClient.getQueryState<ScanStatus>([...live.scope, 'scan', scanId]);
    return (
      session.subject === live.scope[2] &&
      session.generation === live.scope[1] &&
      current?.status === 'success' &&
      current.error === null &&
      !current.isInvalidated &&
      current.fetchStatus === 'idle' &&
      current.dataUpdatedAt > 0 &&
      current.data === scan.data
    );
  }, [demo, live, queryClient, scan.data, scanId, showSnapshot, snapshotGuard, staleSnapshot]);

  // Back/Forward can revisit the very same history key. Reset on navigation, not on a re-render.
  useEffect(() => {
    handledAnchor.current = false;
  }, [location.key, location.hash]);

  useEffect(() => {
    if (handledAnchor.current || !showSnapshot || staleSnapshot) return;
    // New source clicks are fenced by the snapshot/session check below. A history visit is a deep link.
    if (location.state === 'source' && navigationType !== 'POP') return;
    if (location.hash === '#scan-report-chat' && showChat && sourceNavigationCurrent()) {
      handledAnchor.current = true;
      chatWidget.current?.open(chatOpener.current ?? undefined);
      return;
    }
    if (!anchorFocusId || !document.getElementById(anchorFocusId)) return;
    const targetFilter = anchorCategory ? filterForReportSource(anchorCategory, demo) : null;
    if (targetFilter && filter !== targetFilter) {
      setFilter(targetFilter);
      return;
    }
    if (anchorTab === 'coverage' && !coverageOpen) {
      setCoverageOpen(true);
      return;
    }
    handledAnchor.current = true;
    focusReportAnchor(anchorFocusId);
  }, [
    anchorCategory,
    anchorFocusId,
    anchorTab,
    coverageOpen,
    demo,
    filter,
    location.hash,
    location.key,
    location.state,
    navigationType,
    showChat,
    showSnapshot,
    sourceNavigationCurrent,
    staleSnapshot,
  ]);
  const navigateSource = (category: ReportSourceCategory): boolean => {
    if (!isReportSourceCategory(category) || !sourceNavigationCurrent() || !scan.data) return false;
    const checks = scan.data.checks ?? (scan.data.check ? [scan.data.check] : []);
    if (category === 'config' ? !scan.data.config : category !== 'all' && !checks.includes(category))
      return false;
    changeFilter(filterForReportSource(category, demo));
    setSourceNavigation({
      category,
      snapshot: scan.data,
      session: JSON.stringify(scanSession()),
      fromKey: location.key,
    });
    goToReportHash(`#${reportSourceTargets[category]}`, 'source');
    return true;
  };
  useEffect(() => {
    if (!sourceNavigation || location.key === sourceNavigation.fromKey) return;
    const target = reportSourceTargets[sourceNavigation.category];
    if (
      location.hash === `#${target}` &&
      location.state === 'source' &&
      sourceNavigationCurrent() &&
      scan.data === sourceNavigation.snapshot &&
      sourceNavigation.session === JSON.stringify(scanSession())
    ) {
      focusReportAnchor(sourceNavigation.category === 'all' ? target : `${target}-heading`);
    }
    setSourceNavigation(null);
  }, [sourceNavigation, location.key, location.hash, location.state, scan.data, sourceNavigationCurrent]);

  useEffect(() => {
    const changed = previousTab.current !== activeTab;
    previousTab.current = activeTab;
    // Back/Forward to a tab can remove the focused control (including a dropdown portal).
    // Leave focus alone if the new section anchor or another visible control already owns it.
    if (changed && tabbedReport && navigationType === 'POP' && document.activeElement === document.body) {
      tabList.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
    }
  }, [activeTab, navigationType, tabbedReport]);

  const statusDetails =
    showSnapshot && scan.data ? (
      <div className="scan-a1__state">
        <div className="scan-a1__state-main">
          {!active ? (
            <details className="scan-a1__technical scan-a1__terminal-progress">
              <summary>Подробности · ход завершённой проверки</summary>
              <ScanProgressPanel scan={scan.data} />
            </details>
          ) : null}
          <ScanInfoDialog presentation="sheet" title="Данные проверки" description="Цель и статус проверки.">
            <dl className="scan-a1__facts">
              <div>
                <dt>Указанная цель</dt>
                <dd>{scan.data.imageReference || 'Ещё не подтверждено'}</dd>
              </div>
              <div>
                <dt>Подтверждение цели</dt>
                <dd>
                  Закреплённая цель:{' '}
                  {scan.data.digest && scan.data.platform
                    ? `${scan.data.digest} · ${scan.data.platform}`
                    : 'Ещё не подтверждено'}
                </dd>
              </div>
              <div>
                <dt>Статус</dt>
                <dd>{stateLabels[scan.data.state]}</dd>
              </div>
              <div>
                <dt>Этап</dt>
                <dd>Этап: {scan.data.stage || 'не предоставлен'}</dd>
              </div>
              <div>
                <dt>ID сканирования</dt>
                <dd>{scanId}</dd>
              </div>
            </dl>
          </ScanInfoDialog>

          {!demo && scan.data.state === 'cancelled' ? (
            <Alert tone="neutral">
              {liveCoverage?.length
                ? 'Сканирование отменено. Сохранены результаты завершённых проверок.'
                : 'Сканирование отменено. Сохранённых результатов завершённых проверок нет.'}{' '}
              Без сохранённого результата завершение и число находок неизвестны.
            </Alert>
          ) : null}
        </div>
        <div className="scan-a1__state-aside">
          {!demo && transport.capabilities.cancel && ['queued', 'running'].includes(scan.data.state) ? (
            <AlertDialog.Root>
              <AlertDialog.Trigger asChild>
                <Button variant="secondary" type="button" disabled={staleSnapshot || cancellation.isPending}>
                  {cancellation.isPending ? 'Отменяем…' : 'Отменить скан'}
                </Button>
              </AlertDialog.Trigger>
              <AlertDialog.Portal>
                <AlertDialog.Overlay className="scan-info-overlay" />
                <AlertDialog.Content className="scan-info-dialog scan-cancel-dialog">
                  <AlertDialog.Title className="text-xl font-semibold">Отменить скан?</AlertDialog.Title>
                  <AlertDialog.Description className="text-sm leading-relaxed">
                    Сохранённые результаты завершённых проверок останутся доступны. Остальные проверки
                    прервутся после подтверждения сервером.
                  </AlertDialog.Description>
                  <div className="flex flex-wrap justify-end gap-3">
                    <AlertDialog.Cancel asChild>
                      <Button variant="secondary" type="button">
                        Продолжить сканирование
                      </Button>
                    </AlertDialog.Cancel>
                    <AlertDialog.Action asChild>
                      <Button
                        type="button"
                        disabled={staleSnapshot || cancellation.isPending}
                        onClick={() => {
                          if (!staleSnapshot && !cancellation.isPending) cancellation.mutate(scanId);
                        }}
                      >
                        Подтвердить отмену
                      </Button>
                    </AlertDialog.Action>
                  </div>
                </AlertDialog.Content>
              </AlertDialog.Portal>
            </AlertDialog.Root>
          ) : null}
          {cancellation.isError && !['cancelling', 'cancelled'].includes(scan.data.state) ? (
            <Alert role="alert" tone="warning">
              <p>
                {terminalStates.has(scan.data.state)
                  ? `Сервер подтвердил итог: ${stateLabels[scan.data.state]}. Отмена не подтверждена.`
                  : cancellation.error instanceof ScanAccessError
                    ? cancellation.error.status === 401
                      ? 'Сессия недействительна. Для проверки результата отмены войдите заново.'
                      : 'Нет разрешения проверить отмену этого скана.'
                    : cancellation.error instanceof ScanHttpError &&
                        [400, 409].includes(cancellation.error.status)
                      ? 'Сервер отклонил запрос отмены. Обновите статус скана.'
                      : 'Не удалось подтвердить отмену: результат запроса неизвестен. Проверьте статус перед повторной отменой.'}
              </p>
              {!terminalStates.has(scan.data.state) && !(cancellation.error instanceof ScanAccessError) ? (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={scan.isFetching}
                  onClick={() => void scan.refetch({ cancelRefetch: false })}
                >
                  {scan.isFetching ? 'Получаем статус…' : 'Проверить статус отмены'}
                </Button>
              ) : null}
            </Alert>
          ) : null}
        </div>
      </div>
    ) : null;

  const chatLink = showChat ? (
    <a
      ref={chatOpener}
      className="scan-a1__chat-action"
      href="#scan-report-chat"
      onClick={(event) => {
        event.preventDefault();
        if (sourceNavigationCurrent()) chatWidget.current?.open(event.currentTarget);
      }}
    >
      Задать вопрос
    </a>
  ) : null;

  return (
    <ScanShell demo={demo} compact>
      <section className="scan-a1-detail report-v2" aria-labelledby="scan-detail">
        <div className="report-v2__topbar scan-journey-enter">
          <nav className="report-v2__breadcrumb" aria-label="Путь к отчёту">
            <Link to={demo ? '/demo/scans' : '/scans'}>
              <ArrowLeft size={17} aria-hidden="true" /> Мои проверки
            </Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">Отчёт</span>
          </nav>
          <Link className="report-v2__new-scan" to={demo ? '/demo/scans/new' : '/scans/new'}>
            Новая проверка
          </Link>
        </div>
        <div className="scan-a1__lead scan-journey-enter">
          <div className="scan-a1__lead-copy">
            <h1
              id="scan-detail"
              ref={statusHeading}
              tabIndex={-1}
              className="focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-(--a1-accent)"
            >
              {!demo && active && !staleSnapshot ? 'Ход проверки' : 'Отчёт по образу'}
            </h1>
            <p className="scan-a1__reference">
              {showSnapshot && scan.data
                ? (scan.data.imageReference?.split('@')[0] ?? 'Образ не указан сервером')
                : loadingReport
                  ? <Skeleton className="h-4 w-40 max-w-full" />
                  : 'Образ не подтверждён'}
            </p>
          </div>

          {showSnapshot && scan.data ? (
            <div className="scan-a1__summary" data-terminal={!active}>
              <Badge tone={stateTone[scan.data.state]}>{stateLabels[scan.data.state]}</Badge>
              {active ? <ScanProgressPanel scan={scan.data} /> : null}
              {!demo ? (
                <span className="sr-only" role="status" aria-label="Состояние realtime">
                  {active
                    ? {
                        connecting: 'SSE: подключаемся; статус обновляется через GET',
                        connected: 'SSE: подключён; этап подтверждается GET',
                        reconnecting: 'SSE: переподключение; статус обновляется через GET',
                        polling: 'SSE: недоступен; статус обновляется через GET',
                      }[realtime]
                    : scan.data.state === 'cancelled'
                      ? 'Скан отменён; realtime остановлен'
                      : 'Скан завершён; realtime остановлен'}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
        {/* Keep transition history outside statusDetails, which moves after findings at completion. */}
        {showSnapshot && !staleSnapshot && scan.data ? (
          <ScanStatusAnnouncement key={JSON.stringify([demo, scope, scanId])} scan={scan.data} />
        ) : null}
        {!enabled ? (
          <Alert tone="neutral">
            <Link to="/login" className="font-bold underline">
              Войдите, чтобы открыть доступный вам отчёт
            </Link>
            .
          </Alert>
        ) : null}
        {loadingReport ? (
          <>
            <p role="status" className="sr-only">Загружаем отчёт…</p>
            <div className="scan-a1__panel grid gap-4" data-report-loading="">
              <Skeleton className="h-5 w-48 max-w-full" />
              <Skeleton className="h-3 w-full max-w-lg" />
              <Skeleton className="h-3 w-3/4 max-w-sm" />
            </div>
          </>
        ) : null}
        {scan.isError || showStatusRetry ? (
          <Alert role={scan.isError ? 'alert' : undefined} tone={scan.isError ? 'danger' : 'neutral'}>
            {scan.isError ? (
              <p>
                {staleSnapshot && showSnapshot
                  ? 'Не удалось обновить статус. Показан последний подтверждённый снимок. Отмена и действия с отчётом недоступны до успешного обновления.'
                  : 'Не удалось получить данные скана. Его существование и доступность не подтверждены.'}
              </p>
            ) : null}
            {showStatusRetry ? (
              <button
                ref={trackStatusRetry}
                type="button"
                className="scan-button scan-button--secondary aria-disabled:cursor-wait aria-disabled:opacity-75"
                aria-disabled={statusRequestPending || undefined}
                onClick={() => {
                  if (!statusRequestPending) void scan.refetch({ cancelRefetch: false });
                }}
              >
                {statusRequestPending ? 'Получаем статус…' : 'Обновить статус'}
              </button>
            ) : null}
          </Alert>
        ) : null}
        {!demo &&
        live?.scope[2] &&
        showSnapshot &&
        !staleSnapshot &&
        scan.isFetchedAfterMount &&
        scan.data ? (
          <ScanSbomWatchToggle owner={live.scope[2]} status={scan.data} />
        ) : null}
        {showSnapshot && scan.data ? (
          <Tabs.Root
            value={activeTab}
            activationMode="manual"
            onValueChange={(value) => {
              goToReportHash(`#scan-tab-${value}`);
            }}
          >
            <div onClick={handleOverviewLink}>
              <ScanReportOverview
                status={scan.data}
                onShowFindings={(check) => {
                  if (!tabbedReport) changeFilter(filterForReportSource(check, demo));
                }}
                onShowCoverage={() => {
                  if (!tabbedReport) setCoverageOpen(true);
                }}
              />
            </div>
            {tabbedReport ? (
              <div className="scan-a1__tab-bar">
                <Tabs.List ref={tabList} className="scan-a1__tab-list" aria-label="Разделы отчёта">
                  {reportTabs
                    .filter(({ id }) => id !== 'ai' || showSummary)
                    .map(({ id, label }) => (
                      <Tabs.Trigger key={id} value={id} className="scan-a1__tab">
                        {label}
                      </Tabs.Trigger>
                    ))}
                </Tabs.List>
                {chatLink}
              </div>
            ) : (
              <nav className="scan-a1__report-nav" aria-label="Разделы отчёта">
                <a href="#scan-a1-findings" onClick={() => changeFilter('all')}>
                  Находки и исправления
                </a>
                <a href="#scan-a1-coverage" onClick={() => setCoverageOpen(true)}>
                  Что проверено
                </a>
                {chatLink}
              </nav>
            )}

            {active ? statusDetails : null}

            <div className={tabbedReport ? 'scan-a1__tab-panels' : 'scan-a1__grid'}>
              <ReportPanel value="findings" tabbed={tabbedReport} selected={activeTab === 'findings'}>
                <section
                  className="scan-a1__panel scan-a1__findings-panel scan-journey-findings"
                  aria-labelledby="scan-a1-findings"
                >
                  <h2 id="scan-a1-findings" tabIndex={-1}>
                    Находки и исправления
                  </h2>
                  <fieldset disabled={staleSnapshot} className="scan-report-interactions">
                    <div className="scan-report-category">
                      <label htmlFor="finding-filter">Показать находки</label>
                      <ScanSelect
                        id="finding-filter"
                        value={filter}
                        disabled={staleSnapshot}
                        onValueChange={changeFilter}
                        options={[
                          { value: 'all', label: 'Все категории' },
                          { value: demo ? 'vulnerability' : 'cve', label: 'Уязвимости пакетов' },
                          { value: 'secret', label: 'Возможные секреты' },
                        ]}
                      />
                    </div>
                    <AdvisoryTranslationScope
                      status={!demo && live && !staleSnapshot && !active ? scan.data : null}
                    >
                      <ScanReportSections
                        status={scan.data}
                        transport={transport}
                        scope={scope}
                        demo={demo}
                        filter={filter}
                        onResetFilter={() => changeFilter('all')}
                      />
                    </AdvisoryTranslationScope>
                  </fieldset>
                  {!demo ? (
                    scan.data.config ? (
                      <section
                        id="scan-report-config"
                        tabIndex={-1}
                        aria-label="Настройки образа"
                        className="scan-report-section"
                      >
                        <h3 id="scan-report-config-heading" tabIndex={-1}>
                          Пользователь запуска контейнера
                        </h3>
                        <p>
                          {coverageLabels[scan.data.config.config.outcome]}
                          {scan.data.config.config.outcome !== 'checked'
                            ? ` · ${scanReasonLabel(scan.data.config.config.reason)}`
                            : ''}
                        </p>
                        <details className="scan-a1__coverage-technical">
                          <summary>Подробности проверки настроек</summary>
                          <p>
                            checks {scan.data.config.checksVersion} · policy{' '}
                            {scan.data.config.resourcePolicyVersion}
                          </p>
                          <p>
                            Правила: выполнено {scan.data.config.completedRuleIds.length} / поддерживается{' '}
                            {scan.data.config.supportedRuleIds.length}
                          </p>
                          <p>Поддерживаемые правила: {scan.data.config.supportedRuleIds.join(', ')}</p>
                          <p>
                            History: {scan.data.config.history.reason}. Dockerfile:{' '}
                            {scan.data.config.dockerfile.reason}. IaC: {scan.data.config.iac.reason}.
                          </p>
                        </details>
                        <p>
                          Проверены только настройки пользователя в образе, не права запущенного контейнера.
                          История сборки не анализируется. Dockerfile и файлы инфраструктуры не предоставлены.
                        </p>
                        {scan.data.config.findings.length ? (
                          <ul className="report-v2__config-findings">
                            {scan.data.config.findings.map((finding) => (
                              <li key={finding.findingId}>
                                <strong>
                                  {finding.classification === 'DEFAULT_ROOT'
                                    ? 'Не задан пользователь без прав администратора'
                                    : 'В образе явно указан пользователь root'}
                                </strong>
                                <p>
                                  Запуск с правами администратора усиливает последствия ошибок. Задайте
                                  ненулевой числовой ID пользователя и проверьте права при запуске.
                                </p>
                                <details>
                                  <summary>Подробности · данные сканера</summary>
                                  <p>
                                    {finding.ruleId} · {finding.classification} · {finding.severity}
                                  </p>
                                  <p>{finding.message}</p>
                                  <p>{finding.recommendation}</p>
                                  <p>
                                    Место: {finding.location} · ID: {finding.findingId}
                                  </p>
                                </details>
                              </li>
                            ))}
                          </ul>
                        ) : scan.data.config.config.outcome === 'checked' ? (
                          <p>
                            В метаданных не найдено указания на запуск от root. Это не гарантия безопасного
                            запуска.
                          </p>
                        ) : (
                          <p>Число замечаний неизвестно.</p>
                        )}
                      </section>
                    ) : null
                  ) : null}
                </section>
              </ReportPanel>
              <ReportPanel value="coverage" tabbed={tabbedReport} selected={activeTab === 'coverage'}>
                <aside
                  className="report-v2__coverage scan-journey-enter"
                  aria-labelledby="report-coverage-heading"
                >
                  <h2 id="report-coverage-heading" tabIndex={-1}>
                    Границы отчёта
                  </h2>
                  <p className="report-v2__coverage-intro">
                    Результаты только по запрошенным и выполненным проверкам этого образа.
                  </p>
                  <details
                    className="scan-a1__panel scan-a1__coverage-panel scan-journey-disclosure"
                    open={coverageOpen}
                    onToggle={(event) => setCoverageOpen(event.currentTarget.open)}
                  >
                    <summary id="scan-a1-coverage">Исходы и ограничения проверок</summary>
                    <div className="scan-journey-disclosure__body">
                      <p className="scan-a1__coverage-note">
                        «Выполнено» означает завершение проверки, а не гарантию безопасности.
                      </p>
                      {scan.data.identifierCounts ? (
                        <p>
                          Уязвимости · весь сохранённый отчёт:{' '}
                          {identifierCountLabel(scan.data.identifierCounts)}.
                        </p>
                      ) : null}
                      {pendingChecks.length ? (
                        <ul aria-label="Проверки без подтверждённого результата">
                          {pendingChecks.map((check) => (
                            <li key={check}>
                              {scanCheckLabels[check]}:{' '}
                              {active
                                ? 'ожидаем подтверждённый результат'
                                : scan.data.state === 'cancelled'
                                  ? 'завершение не подтверждено; сохранённого результата нет'
                                  : 'результат не предоставлен сервером'}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                      {vulnEntry ? (
                        <section aria-label="Покрытие системных пакетов и пакетов приложения">
                          <h3>Покрытие проверки уязвимостей</h3>
                          <ul>
                            {(
                              [
                                ['Системные пакеты', vulnSubcoverage?.os],
                                ['Пакеты приложения (Node/npm)', vulnSubcoverage?.node],
                              ] as const
                            ).map(([label, result]) => (
                              <li key={label}>
                                <strong>{label}: </strong>
                                {!result
                                  ? 'Покрытие неизвестно.'
                                  : result.outcome === 'checked'
                                    ? 'Выполнено.'
                                    : `Не поддерживается — ${scanReasonLabel(result.reason)}.`}
                                {result?.outcome === 'unsupported' &&
                                result.reason === 'NODE_INVENTORY_UNKNOWN'
                                  ? ' Отсутствие пакетов Node.js не доказано.'
                                  : null}
                              </li>
                            ))}
                          </ul>
                        </section>
                      ) : null}
                      {coverage.length > 0 ? (
                        <ul className="scan-a1__coverage" aria-label="Исходы проверок">
                          {coverage.map((item) => {
                            const StatusIcon = coverageIcons[item.status];
                            return (
                              <li key={item.check} data-outcome={item.status}>
                                <div className="scan-a1__coverage-heading">
                                  <strong>
                                    {Object.hasOwn(scanCheckLabels, item.check)
                                      ? scanCheckLabels[item.check as keyof typeof scanCheckLabels]
                                      : item.check}
                                  </strong>
                                  <span className="scan-a1__coverage-status">
                                    <StatusIcon size={16} aria-hidden="true" />
                                    {coverageLabels[item.status]}
                                  </span>
                                </div>
                                {item.pendingPublication ? (
                                  <p>Исход проверки подтверждён; отчёт ещё не опубликован.</p>
                                ) : null}
                                {item.reason ? (
                                  <p className="scan-a1__coverage-reason">
                                    {scanReasonLabel(item.reason) === item.reason
                                      ? 'Причина не описана сервером; код доступен в подробностях.'
                                      : scanReasonLabel(item.reason)}
                                  </p>
                                ) : null}
                                {item.reason ||
                                item.checksVersion ||
                                item.resourcePolicyVersion ||
                                item.scannerVersion ||
                                item.dbVersion ? (
                                  <details className="scan-a1__coverage-technical">
                                    <summary>
                                      Технические данные ·{' '}
                                      {Object.hasOwn(scanCheckLabels, item.check)
                                        ? scanCheckLabels[item.check as keyof typeof scanCheckLabels]
                                        : item.check}
                                    </summary>
                                    {item.reason ? <p>Причина: {item.reason}</p> : null}
                                    {item.checksVersion || item.resourcePolicyVersion ? (
                                      <p>
                                        checks {item.checksVersion ?? 'не предоставлена'} · policy{' '}
                                        {item.resourcePolicyVersion ?? 'не предоставлена'}
                                      </p>
                                    ) : null}
                                    {item.scannerVersion || item.dbVersion ? (
                                      <p>
                                        {item.scannerVersion ? `scanner ${item.scannerVersion}` : ''}
                                        {item.scannerVersion && item.dbVersion ? ' · ' : ''}
                                        {item.dbVersion ? `DB ${item.dbVersion}` : ''}
                                      </p>
                                    ) : null}
                                  </details>
                                ) : null}
                              </li>
                            );
                          })}
                        </ul>
                      ) : (
                        <p>Итоги проверок ещё не подтверждены.</p>
                      )}
                    </div>
                  </details>
                </aside>
              </ReportPanel>
              {showSummary ? (
                <ReportPanel value="ai" tabbed={tabbedReport} selected={activeTab === 'ai'}>
                  <ScanSummaryPanel
                    key={JSON.stringify(['summary', scope, scan.data])}
                    status={scan.data}
                    transport={transport}
                    onNavigateSource={navigateSource}
                  />
                </ReportPanel>
              ) : null}
            </div>
            {!active ? statusDetails : null}
            {showChat ? (
              <ScanChatWidget
                key={JSON.stringify(['chat', scope, scan.data])}
                controlRef={chatWidget}
                status={scan.data}
                transport={transport}
                onNavigateSource={navigateSource}
              />
            ) : null}
          </Tabs.Root>
        ) : null}
      </section>
    </ScanShell>
  );
}
