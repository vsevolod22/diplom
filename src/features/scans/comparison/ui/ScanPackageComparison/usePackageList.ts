import { useMemo } from 'react';
import { useComparisonState } from '../../model/useComparisonState';
import { groupComparedPackages, type ComparedPackage, type PackageComparisonResults } from '../../analysis';

const PAGE_SIZE = 20;

export function isAmbiguous(item: ComparedPackage) {
  return item.inventory?.state === 'ambiguous' || item.ambiguous.length > 0;
}

function hasChanges(item: ComparedPackage) {
  return (
    item.inventory?.state === 'changed' ||
    item.added.length > 0 ||
    item.removed.length > 0 ||
    item.retained.some((entry) => entry.changed)
  );
}

export function usePackageList({ inventory, cve }: PackageComparisonResults) {
  const [limit, setLimit] = useComparisonState('package-limit', PAGE_SIZE);
  const [changesOnly, setChangesOnly] = useComparisonState('package-changes', false);
  const packages = useMemo(() => groupComparedPackages({ inventory, cve }), [inventory, cve]);
  const displayed = changesOnly ? packages.filter((item) => hasChanges(item) || isAmbiguous(item)) : packages;
  const hasMore = limit < displayed.length;

  function filterChanges(checked: boolean) {
    setChangesOnly(checked);
    setLimit(PAGE_SIZE);
  }

  function showMore() {
    if (hasMore) {
      setLimit((value) => value + PAGE_SIZE);
    }
  }

  return {
    changesOnly,
    filterChanges,
    total: packages.length,
    matched: displayed.length,
    visible: displayed.slice(0, limit),
    showPagination: displayed.length > PAGE_SIZE,
    hasMore,
    showMore,
  };
}
