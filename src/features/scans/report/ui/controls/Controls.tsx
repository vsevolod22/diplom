import type { ReactNode } from 'react';
import { REPORT_LIMITS, type ReportLimit } from '@/shared/api/scans/reportView';
import { ScanSelect } from '@/shared/ui/fields/ScanSelect';
import { SORT_LABELS } from './reportControlLabels';
import { useReportControlFocus } from './useReportControlFocus';

export function Controls({
  label,
  limit,
  sort,
  sorts,
  disabled,
  focusQueryKey,
  onLimit,
  onSort,
  children,
}: {
  label: string;
  limit: ReportLimit;
  sort: string;
  sorts: readonly string[];
  disabled: boolean;
  focusQueryKey: string;
  onLimit: (limit: ReportLimit) => void;
  onSort: (sort: string) => void;
  children: ReactNode;
}) {
  const fieldset = useReportControlFocus(disabled, focusQueryKey);

  return (
    <details className="scan-report-filters">
      <summary>Фильтры и сортировка · {label}</summary>
      <fieldset ref={fieldset} className="scan-report-view-controls" disabled={disabled}>
        <legend className="sr-only">Весь отчёт {label} · фильтры и сортировка</legend>
        {label === 'Уязвимости' ? (
          <p className="scan-report-view-controls__page-size">По 7 находок на странице</p>
        ) : (
          <label>
            Строк на странице · {label}
            <ScanSelect
              value={String(limit)}
              onValueChange={(value) => onLimit(Number(value) as ReportLimit)}
              options={REPORT_LIMITS.map((size) => ({ value: String(size), label: String(size) }))}
            />
          </label>
        )}
        <label>
          Сортировка · {label}
          <ScanSelect
            value={sort}
            onValueChange={onSort}
            options={sorts.map((value) => ({ value, label: SORT_LABELS[value] }))}
          />
        </label>
        {children}
        <p className="scan-report-view-controls__hint">
          Фильтры применяются ко всему отчёту. При изменении открывается первая страница.
        </p>
      </fieldset>
    </details>
  );
}

export function UnsupportedReportControls() {
  return (
    <p className="scan-a1__muted">
      Демонстрационные данные. Фильтры и размер страницы в этом режиме недоступны.
    </p>
  );
}
