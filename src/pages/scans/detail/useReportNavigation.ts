import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import type { QueryClient } from '@tanstack/react-query';
import { useLocation, useNavigationType, type NavigateFunction } from 'react-router-dom';

import type { ScanChatWidgetControl } from '@/features/report-chat';
import {
  isReportSourceCategory,
  reportSourceFocusId,
  reportSourceTargets,
  type ReportSourceCategory,
} from '@/features/report-sources/navigation';
import type { getStatusSnapshotGuard } from '@/features/scan-status';
import type { LiveContext } from '@/features/scans/liveScanContext';
import { filterForReportSource, reportAnchor } from '@/features/scans/report/navigation';
import { scanSession, scanSessionKey } from '@/shared/api/auth/scanSession';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';

function focusReportAnchor(id: string) {
  const target = document.getElementById(id);

  if (!target || target.closest('[hidden]')) {
    return;
  }

  target.focus({ preventScroll: true });
  target.scrollIntoView?.({ block: 'start', behavior: 'instant' });
}

export function useReportNavigation({
  navigate,
  demo,
  live,
  queryClient,
  scanId,
  snapshot,
  snapshotGuard,
  showSnapshot,
  staleSnapshot,
  tabbedReport,
  showSummary,
  showChat,
}: {
  navigate: NavigateFunction;
  demo: boolean;
  live: Pick<LiveContext, 'scope'> | null;
  queryClient: QueryClient;
  scanId: string;
  snapshot: ScanStatus | undefined;
  snapshotGuard: Pick<ReturnType<typeof getStatusSnapshotGuard>, 'accessFailure' | 'retainable'>;
  showSnapshot: boolean;
  staleSnapshot: boolean;
  tabbedReport: boolean;
  showSummary: boolean;
  showChat: boolean;
}) {
  const location = useLocation();
  const navigationType = useNavigationType();
  const [filter, setFilter] = useState('all');
  const [coverageOpen, setCoverageOpen] = useState(true);
  const handledAnchor = useRef(false);
  const overviewReturn = useRef<{
    key: string;
    link: HTMLAnchorElement;
    focusId: string;
    priorFilter?: string;
  } | null>(null);
  const chatWidget = useRef<ScanChatWidgetControl>(null);
  const chatOpener = useRef<HTMLAnchorElement>(null);
  const [sourceNavigation, setSourceNavigation] = useState<{
    category: ReportSourceCategory;
    snapshot: ScanStatus;
    session: string;
    fromKey: string;
  } | null>(null);

  const anchor = reportAnchor(location.hash);
  const activeTab = anchor && (anchor.tab !== 'ai' || showSummary) ? anchor.tab : 'findings';
  const anchorFocusId = anchor?.focusId;
  const anchorCategory = anchor?.category;
  const anchorTab = anchor?.tab;
  const tabList = useRef<HTMLDivElement>(null);
  const previousTab = useRef(activeTab);

  const changeFilter = (value: string) => {
    if (staleSnapshot) {
      return;
    }

    if (overviewReturn.current) {
      overviewReturn.current.priorFilter = undefined;
    }

    setFilter(value);
  };
  const openCoverage = () => setCoverageOpen(true);
  const goToReportHash = (hash: string, intent?: 'source') => {
    void navigate(
      { pathname: location.pathname, search: location.search, hash },
      { replace: location.hash === hash, state: intent },
    );
  };
  const activateTab = (value: string) => goToReportHash(`#scan-tab-${value}`);
  const handleOverviewFindings = (check: 'secret' | 'vuln' | 'config') => {
    if (!tabbedReport) {
      changeFilter(filterForReportSource(check, demo));
    }
  };
  const handleOverviewCoverage = () => {
    if (!tabbedReport) {
      openCoverage();
    }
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
    ) {
      return;
    }

    const link = event.target.closest('a');
    const hash = link?.getAttribute('href');
    const target = hash && reportAnchor(hash);

    if (!link || !hash || !target) {
      return;
    }

    event.preventDefault();

    if (target.focusId && hash !== location.hash) {
      overviewReturn.current = { key: location.key, link, focusId: target.focusId, priorFilter: filter };
    }

    goToReportHash(hash);
  };

  // A click or navigation commit can precede delivery of a changed query state to the page.
  const sourceNavigationCurrent = useCallback(() => {
    if (
      demo ||
      !live ||
      !showSnapshot ||
      staleSnapshot ||
      snapshotGuard.accessFailure ||
      !snapshotGuard.retainable
    ) {
      return false;
    }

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
      current.data === snapshot
    );
  }, [demo, live, queryClient, snapshot, scanId, showSnapshot, snapshotGuard, staleSnapshot]);

  const handleChatLink = (event: MouseEvent<HTMLAnchorElement>) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    event.preventDefault();

    if (sourceNavigationCurrent()) {
      chatWidget.current?.open(event.currentTarget);
    }
  };

  // Back/Forward can revisit the very same history key. Reset on navigation, not on a re-render.
  useEffect(() => {
    handledAnchor.current = false;
  }, [location.key, location.hash]);

  useEffect(() => {
    if (handledAnchor.current || !showSnapshot || staleSnapshot) {
      return;
    }

    const origin = overviewReturn.current;

    if (navigationType === 'POP' && origin?.key === location.key) {
      handledAnchor.current = true;

      if (
        origin.link.isConnected &&
        !origin.link.closest('[hidden], [inert]') &&
        (document.activeElement === document.body || document.activeElement?.id === origin.focusId)
      ) {
        if (origin.priorFilter) {
          setFilter(origin.priorFilter);
        }

        origin.link.focus({ preventScroll: true });
      }

      return;
    }

    // New source clicks are fenced by the snapshot/session check below. A history visit is a deep link.
    if (location.state === 'source' && navigationType !== 'POP') {
      return;
    }

    if (location.hash === '#scan-report-chat' && showChat && sourceNavigationCurrent()) {
      handledAnchor.current = true;
      chatWidget.current?.open(chatOpener.current ?? undefined);

      return;
    }

    if (!anchorFocusId) {
      return;
    }

    const targetFilter = anchorCategory ? filterForReportSource(anchorCategory, demo) : null;

    if (targetFilter && filter !== targetFilter) {
      setFilter(targetFilter);

      return;
    }

    if (anchorTab === 'coverage' && !coverageOpen) {
      setCoverageOpen(true);

      return;
    }

    if (document.getElementById(anchorFocusId)) {
      handledAnchor.current = true;
      focusReportAnchor(anchorFocusId);
    }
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
    if (!isReportSourceCategory(category) || !sourceNavigationCurrent() || !snapshot) {
      return false;
    }

    const checks = snapshot.checks ?? (snapshot.check ? [snapshot.check] : []);

    if (category === 'config' ? !snapshot.config : category !== 'all' && !checks.includes(category)) {
      return false;
    }

    changeFilter(filterForReportSource(category, demo));
    setSourceNavigation({
      category,
      snapshot,
      session: scanSessionKey(),
      fromKey: location.key,
    });
    goToReportHash(`#${reportSourceTargets[category]}`, 'source');

    return true;
  };
  useEffect(() => {
    if (!sourceNavigation || location.key === sourceNavigation.fromKey) {
      return;
    }

    const target = reportSourceTargets[sourceNavigation.category];

    if (
      location.hash === `#${target}` &&
      location.state === 'source' &&
      sourceNavigationCurrent() &&
      snapshot === sourceNavigation.snapshot &&
      sourceNavigation.session === scanSessionKey()
    ) {
      focusReportAnchor(reportSourceFocusId(sourceNavigation.category));
    }

    setSourceNavigation(null);
  }, [sourceNavigation, location.key, location.hash, location.state, snapshot, sourceNavigationCurrent]);

  useEffect(() => {
    const changed = previousTab.current !== activeTab;
    previousTab.current = activeTab;

    // Back/Forward to a tab can remove the focused control (including a dropdown portal).
    // Leave focus alone if the new section anchor or another visible control already owns it.
    if (changed && tabbedReport && navigationType === 'POP' && document.activeElement === document.body) {
      tabList.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
    }
  }, [activeTab, navigationType, tabbedReport]);

  return {
    location,
    activeTab,
    tabList,
    chatWidget,
    chatOpener,
    filter,
    coverageOpen,
    changeFilter,
    setCoverageOpen,
    openCoverage,
    activateTab,
    handleOverviewLink,
    handleOverviewFindings,
    handleOverviewCoverage,
    handleChatLink,
    navigateSource,
  };
}
