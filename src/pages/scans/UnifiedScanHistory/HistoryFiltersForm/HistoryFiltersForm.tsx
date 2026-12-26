import { ChevronDown, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { stateLabels } from '@/features/scans/scanStateLabels';
import {
  MAX_SCAN_HISTORY_SEARCH_BYTES,
  scanHistorySources,
  scanHistoryStates,
  type ScanHistoryFilters,
} from '@/shared/api/scans/scanHistoryTransport';
import { Button } from '@/shared/ui/actions/Button';
import { ScanSelect } from '@/shared/ui/fields/ScanSelect';
import { filterSource, filterState } from '../historyFilters';
import { SOURCE_LABELS } from '../historyPresentation';
import { useFilterDraft } from './useFilterDraft';

const FILTER_NAMES = { source: 'Тип', state: 'Статус', q: 'Поиск' };
const SOURCE_OPTIONS = scanHistorySources.map((value) => ({ value, label: SOURCE_LABELS[value] }));
const STATE_OPTIONS = [
  { value: '', label: 'Все статусы' },
  ...scanHistoryStates.map((value) => ({ value, label: stateLabels[value] })),
];

export function HistoryFiltersForm({
  filters,
  filterKey,
  onApply,
}: {
  filters: ScanHistoryFilters;
  filterKey: string;
  onApply: (filters: ScanHistoryFilters) => void;
}) {
  const id = useId();
  const formId = `${id}-filters`;
  const searchErrorId = `${id}-search-error`;
  const { values, error, editFilters, validate, reset, remove } = useFilterDraft(filters, filterKey);
  const [open, setOpen] = useState(false);
  const filterToggle = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    function revealFocusedFilter() {
      const active = document.activeElement;

      if (active instanceof HTMLElement && searchInput.current?.form?.contains(active)) {
        active.scrollIntoView({ block: 'nearest' });
      }
    }

    window.addEventListener('resize', revealFocusedFilter);

    return () => window.removeEventListener('resize', revealFocusedFilter);
  }, [open]);

  function collapseFilters() {
    if (!open || !filterToggle.current?.offsetParent) {
      return;
    }

    setOpen(false);
    filterToggle.current.focus();
  }

  function closeOnEscape(event: KeyboardEvent<HTMLDivElement>) {
    // Selects render their listbox into a portal: React bubbles those key events here,
    // but the target is outside this shell and keeps its own Escape handling.
    if (!open || event.key !== 'Escape' || event.defaultPrevented || !filterToggle.current?.offsetParent) {
      return;
    }

    if (!event.currentTarget.contains(event.target as Node)) {
      return;
    }

    event.preventDefault();
    collapseFilters();
  }

  const activeFilters = (
    [
      { key: 'source', label: filters.source === 'all' ? '' : SOURCE_LABELS[filters.source] },
      { key: 'state', label: filters.state ? stateLabels[filters.state] : '' },
      { key: 'q', label: filters.q },
    ] as const
  ).filter(({ label }) => label);

  function submitFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = validate();

    if (!next) {
      searchInput.current?.focus();
      searchInput.current?.scrollIntoView?.({ block: 'center' });

      return;
    }

    collapseFilters();
    onApply(next);
  }

  function resetFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = reset();
    collapseFilters();
    onApply(next);
  }

  function removeFilter(key: keyof ScanHistoryFilters) {
    const toggle = filterToggle.current;

    if (!open && toggle?.offsetParent) {
      toggle.focus();
    } else {
      searchInput.current?.focus();
    }

    onApply(remove(key));
  }

  return (
    <div className="scan-history__filters-shell" onKeyDown={closeOnEscape}>
      <div className="scan-history__filters-bar">
        <button
          type="button"
          className="scan-history__filters-toggle"
          ref={filterToggle}
          aria-expanded={open}
          aria-controls={formId}
          onClick={() => setOpen(!open)}
        >
          <SlidersHorizontal size={16} aria-hidden="true" />
          <span>Фильтры</span>
          {activeFilters.length ? (
            <span className="scan-history__filters-count" aria-hidden="true">
              {activeFilters.length}
            </span>
          ) : null}
          <ChevronDown size={16} aria-hidden="true" className="scan-history__filters-chevron" />
        </button>
      </div>
      <div className="scan-history__filters-collapse" data-state={open ? 'open' : 'closed'}>
        <div className="scan-history__filters-collapse-inner">
          <form
            id={formId}
            className="scan-history__filters"
            aria-label="Фильтры проверок"
            onFocus={() => {
              // Keep the focused control mounted and visible when zoom switches to compact mode.
              if (!filterToggle.current?.offsetParent) {
                setOpen(true);
              }
            }}
            onBlur={(event) => {
              if (!filterToggle.current?.offsetParent && !event.currentTarget.contains(event.relatedTarget)) {
                setOpen(false);
              }
            }}
            onSubmit={submitFilters}
            onReset={resetFilters}
          >
            <div className="scan-history__field">
              <label htmlFor={`${id}-source`}>Тип проверки</label>
              <ScanSelect
                id={`${id}-source`}
                value={values.source}
                options={SOURCE_OPTIONS}
                onValueChange={(value) => editFilters({ source: filterSource(value) })}
              />
            </div>
            <div className="scan-history__field">
              <label htmlFor={`${id}-state`}>Статус</label>
              <ScanSelect
                id={`${id}-state`}
                value={values.state}
                options={STATE_OPTIONS}
                onValueChange={(value) => editFilters({ state: filterState(value) })}
              />
            </div>
            <div className="scan-history__field">
              <label htmlFor={`${id}-search`}>Поиск по цели</label>
              <input
                ref={searchInput}
                id={`${id}-search`}
                name="q"
                type="search"
                value={values.q}
                autoComplete="off"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? searchErrorId : undefined}
                maxLength={MAX_SCAN_HISTORY_SEARCH_BYTES}
                placeholder="Образ, репозиторий, SHA"
                onChange={(event) => editFilters({ q: event.target.value })}
              />
              {error ? (
                <p className="scan-history__search-error" id={searchErrorId} role="alert">
                  {error}
                </p>
              ) : null}
            </div>
            <div className="scan-history__filter-actions">
              <Button type="submit" variant="secondary">
                Применить
              </Button>
              <Button type="reset" variant="ghost">
                Сбросить
              </Button>
            </div>
          </form>
        </div>
      </div>
      {activeFilters.length ? (
        <div className="scan-history__filters-active" role="group" aria-label="Активные фильтры">
          {activeFilters.map(({ key, label }) => (
            <button
              type="button"
              key={key}
              aria-label={`Снять фильтр: ${FILTER_NAMES[key]}: ${label}`}
              onClick={() => removeFilter(key)}
            >
              {FILTER_NAMES[key]}: {label} <X size={15} aria-hidden="true" />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
