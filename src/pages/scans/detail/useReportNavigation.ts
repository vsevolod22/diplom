import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { useLocation, useNavigationType, type NavigateFunction } from 'react-router-dom';

import type { ScanChatWidgetControl } from '@/features/report-chat';
import {
  isReportSourceCategory,
  reportSourceFocusId,
  reportSourceTargets,
  type ReportSourceCategory,
} from '@/features/report-sources/navigation';
import { filterForReportSource, reportAnchor } from '@/features/scans/report/navigation';
import { scanSessionKey } from '@/shared/api/auth/scanSession';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';
import { isSameTabLinkClick } from '@/shared/utils/linkClick';
import { useSourceNavigationGuard, type SourceAccess } from './useReportAccess';
import { restoreOverviewLink, useReportOverview } from './useReportOverview';

function focusReportAnchor(id: string) {
  const target = document.getElementById(id);

  if (!target || target.closest('[hidden]')) {
    return;
  }

  target.focus({ preventScroll: true });
  target.scrollIntoView?.({ block: 'start', behavior: 'instant' });
}

type Options = SourceAccess & {
  navigate: NavigateFunction;
  tabbedReport: boolean;
  showSummary: boolean;
  showChat: boolean;
};

export function useReportNavigation(options: Options) {
  const { demo, snapshot, showSnapshot, staleSnapshot, tabbedReport, showSummary, showChat } = options;
  const location = useLocation();
  const navigationType = useNavigationType();
  const overview = useReportOverview(location, options);
  const { filter, setFilter, coverageOpen, setCoverageOpen, handledAnchor, overviewReturn, goToReportHash } =
    overview;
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

  const activateTab = (value: string) => goToReportHash(`#scan-tab-${value}`);
  const sourceNavigationCurrent = useSourceNavigationGuard(options);

  const handleChatLink = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!isSameTabLinkClick(event)) {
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
  }, [handledAnchor, location.key, location.hash]);

  useEffect(() => {
    if (handledAnchor.current || !showSnapshot || staleSnapshot) {
      return;
    }

    const origin = overviewReturn.current;

    if (navigationType === 'POP' && origin?.key === location.key) {
      handledAnchor.current = true;

      restoreOverviewLink(origin, setFilter);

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
    handledAnchor,
    location.hash,
    location.key,
    location.state,
    navigationType,
    overviewReturn,
    setCoverageOpen,
    setFilter,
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

    overview.changeFilter(filterForReportSource(category, demo));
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
    changeFilter: overview.changeFilter,
    setCoverageOpen,
    openCoverage: overview.openCoverage,
    activateTab,
    handleOverviewLink: overview.handleOverviewLink,
    handleOverviewFindings: overview.handleOverviewFindings,
    handleOverviewCoverage: overview.handleOverviewCoverage,
    handleChatLink,
    navigateSource,
  };
}
