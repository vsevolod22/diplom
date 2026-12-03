import { REPORT_SEVERITIES, type VulnReportQuery } from '@/shared/api/scans/reportView';
import { ScanSelect } from '@/shared/ui/fields/ScanSelect';
import { Controls } from '../Controls/Controls';
import { SEVERITY_LABELS } from '../reportControlLabels';
import { useReportControlFocus } from '../useReportControlFocus';

export function VulnReportControls({
  query,
  onChange,
  disabled,
  label = 'CVE',
}: {
  query: VulnReportQuery;
  onChange: (query: VulnReportQuery) => void;
  disabled: boolean;
  label?: string;
}) {
  const selected = query.severity?.join(',') ?? '';
  const focusQueryKey = JSON.stringify(query);
  const quickFilters = useReportControlFocus(disabled, focusQueryKey);

  return (
    <>
      <fieldset ref={quickFilters} className="scan-report-quick-filters" disabled={disabled}>
        <legend>Показать уязвимости</legend>
        <button
          type="button"
          aria-pressed={selected === ''}
          onClick={() => onChange({ ...query, severity: null })}
        >
          Все уровни
        </button>
        <button
          type="button"
          aria-pressed={
            (query.severity?.length === 2 &&
              query.severity.includes('HIGH') &&
              query.severity.includes('CRITICAL')) ||
            false
          }
          onClick={() => onChange({ ...query, severity: ['HIGH', 'CRITICAL'] })}
        >
          Высокие и критические
        </button>
        <button
          type="button"
          aria-pressed={selected === 'UNKNOWN'}
          onClick={() => onChange({ ...query, severity: ['UNKNOWN'] })}
        >
          Опасность неизвестна
        </button>
      </fieldset>
      <Controls
        label={label}
        focusQueryKey={focusQueryKey}
        limit={query.limit ?? 25}
        sort={query.sort ?? 'severity:desc'}
        sorts={['severity:desc', 'severity:asc']}
        disabled={disabled}
        onLimit={(limit) => onChange({ ...query, limit })}
        onSort={(sort) => onChange({ ...query, sort: sort as VulnReportQuery['sort'] })}
      >
        <label>
          Уровень опасности · {label}
          <ScanSelect
            value={selected}
            onValueChange={(value) =>
              onChange({
                ...query,
                severity: value
                  ? REPORT_SEVERITIES.filter((item) => value.split(',').includes(item))
                  : null,
              })
            }
            options={[
              { value: '', label: 'Все уровни опасности' },
              { value: 'HIGH,CRITICAL', label: 'Высокие и критические' },
              ...REPORT_SEVERITIES.map((value) => ({ value, label: SEVERITY_LABELS[value] })),
            ]}
          />
        </label>
        <p className="scan-report-view-controls__hint">
          {query.sort === 'severity:asc' ? 'Сначала низкие оценки.' : 'Сначала критические оценки.'} Находки с
          неизвестным уровнем опасности — в конце списка.
        </p>
      </Controls>
    </>
  );
}
