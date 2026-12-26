import { useRef, useState, type MouseEvent } from 'react';
import type { Location, NavigateFunction } from 'react-router-dom';
import { filterForReportSource, reportAnchor } from '@/features/scans/report/navigation';
import { isSameTabLinkClick } from '@/shared/utils/linkClick';

type OverviewReturn = {
  key: string;
  link: HTMLAnchorElement;
  focusId: string;
  priorFilter?: string;
};

export function restoreOverviewLink(origin: OverviewReturn, setFilter: (filter: string) => void) {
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
}

type Options = {
  navigate: NavigateFunction;
  demo: boolean;
  staleSnapshot: boolean;
  tabbedReport: boolean;
};

export function useReportOverview(
  location: Location,
  { navigate, demo, staleSnapshot, tabbedReport }: Options,
) {
  const [filter, setFilter] = useState('all');
  const [coverageOpen, setCoverageOpen] = useState(true);
  const handledAnchor = useRef(false);
  const overviewReturn = useRef<OverviewReturn | null>(null);

  function changeFilter(value: string) {
    if (staleSnapshot) {
      return;
    }

    if (overviewReturn.current) {
      overviewReturn.current.priorFilter = undefined;
    }

    setFilter(value);
  }

  const openCoverage = () => setCoverageOpen(true);

  function goToReportHash(hash: string, intent?: 'source') {
    void navigate(
      { pathname: location.pathname, search: location.search, hash },
      { replace: location.hash === hash, state: intent },
    );
  }

  function handleOverviewFindings(check: 'secret' | 'vuln' | 'config') {
    if (!tabbedReport) {
      changeFilter(filterForReportSource(check, demo));
    }
  }

  function handleOverviewCoverage() {
    if (!tabbedReport) {
      openCoverage();
    }
  }

  function handleOverviewLink(event: MouseEvent<HTMLDivElement>) {
    if (!tabbedReport || !isSameTabLinkClick(event) || !(event.target instanceof Element)) {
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
  }

  return {
    filter,
    setFilter,
    coverageOpen,
    setCoverageOpen,
    handledAnchor,
    overviewReturn,
    goToReportHash,
    changeFilter,
    openCoverage,
    handleOverviewLink,
    handleOverviewFindings,
    handleOverviewCoverage,
  };
}
