import { useLayoutEffect, useRef } from 'react';
import type { Location, NavigateFunction } from 'react-router-dom';

import { reportSourceTargets } from '@/features/report-sources/navigation';
import { filterForReportSource, reportAnchor } from '@/features/scans/report/navigation';

export function useFindingsCategory({
  initialCategory,
  location,
  navigate,
  demo,
  showSnapshot,
  staleSnapshot,
  filter,
  changeFilter,
}: {
  initialCategory: string | undefined;
  location: Location;
  navigate: NavigateFunction;
  demo: boolean;
  showSnapshot: boolean;
  staleSnapshot: boolean;
  filter: string;
  changeFilter: (value: string) => void;
}) {
  const restoreCategory = useRef(initialCategory);
  const findingsEntry = useRef(location.key);
  useLayoutEffect(() => {
    if (!showSnapshot || staleSnapshot) {
      return;
    }

    const anchor = reportAnchor(location.hash);
    const changed = findingsEntry.current !== location.key;
    findingsEntry.current = location.key;
    const previous = restoreCategory.current;
    restoreCategory.current = undefined;

    if (!anchor?.category) {
      if (previous) {
        changeFilter(previous);
      }

      return;
    }

    // Back can leave focus in a portalled menu instead of on the overview target.
    if (
      !changed ||
      !document.querySelector('.scan-report-sections .scan-report-view-controls [aria-expanded="true"]')
    ) {
      return;
    }

    const target = filterForReportSource(anchor.category, demo);

    if (target === filter || !anchor.focusId) {
      return;
    }

    changeFilter(target);
    const id = anchor.focusId;
    const section = reportSourceTargets[anchor.category];
    // Let the browser finish restoring focus to the fragment's section first.
    requestAnimationFrame(() => {
      if (findingsEntry.current !== location.key) {
        return;
      }

      const heading = document.getElementById(id);

      if (
        (document.activeElement === document.body || document.activeElement?.id === section) &&
        heading &&
        !heading.closest('[hidden], [inert]')
      ) {
        heading.focus();
      }
    });
  }, [showSnapshot, staleSnapshot, changeFilter, location.hash, location.key, demo, filter]);

  return function chooseCategory(value: string) {
    if (staleSnapshot) {
      return;
    }

    changeFilter(value);

    // A manually changed category supersedes the overview anchor in this history entry.
    if (reportAnchor(location.hash)?.category) {
      void navigate(
        { pathname: location.pathname, search: location.search, hash: '#scan-tab-findings' },
        { replace: true },
      );
    }
  };
}
