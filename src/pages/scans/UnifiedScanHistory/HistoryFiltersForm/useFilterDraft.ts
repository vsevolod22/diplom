import { useState } from 'react';
import { isValidScanHistorySearch, type ScanHistoryFilters } from '@/shared/api/scans/scanHistoryTransport';
import { filtersToParams, searchError } from '../historyFilters';

const DEFAULT_FILTERS: ScanHistoryFilters = { source: 'all', state: '', q: '' };

function initialDraft(filterKey: string, values: ScanHistoryFilters) {
  return { filterKey, values, invalidSearch: false, removingTo: null as string | null };
}

export function useFilterDraft(filters: ScanHistoryFilters, filterKey: string) {
  const [draft, setDraft] = useState(() => initialDraft(filterKey, filters));

  // Back/Forward restores applied filters. A chip removal edits only its own field.
  if (draft.filterKey !== filterKey) {
    setDraft(
      draft.removingTo === filterKey
        ? { ...draft, filterKey, removingTo: null }
        : initialDraft(filterKey, filters),
    );
  }

  const error = draft.invalidSearch ? searchError(draft.values.q) : null;

  function editFilters(changes: Partial<ScanHistoryFilters>) {
    const values = { ...draft.values, ...changes };
    setDraft({
      ...draft,
      values,
      invalidSearch: draft.invalidSearch && !isValidScanHistorySearch(values.q.trim()),
    });

    return values;
  }

  function validate() {
    const q = draft.values.q.trim();

    if (!isValidScanHistorySearch(q)) {
      setDraft({ ...draft, invalidSearch: true });

      return null;
    }

    return editFilters({ q });
  }

  function reset() {
    setDraft(initialDraft(filterKey, DEFAULT_FILTERS));

    return DEFAULT_FILTERS;
  }

  function remove(key: keyof ScanHistoryFilters) {
    const next = { ...filters, [key]: DEFAULT_FILTERS[key] };
    setDraft({
      ...draft,
      removingTo: filtersToParams(next).toString(),
      values: { ...draft.values, [key]: DEFAULT_FILTERS[key] },
      invalidSearch: key !== 'q' && draft.invalidSearch,
    });

    return next;
  }

  return { values: draft.values, error, editFilters, validate, reset, remove };
}
