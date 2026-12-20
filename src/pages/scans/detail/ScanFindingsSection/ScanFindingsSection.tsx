import type { ReactNode } from 'react';

import { reportSourceTargets } from '@/features/report-sources/navigation';
import { ScanSelect } from '@/shared/ui/fields/ScanSelect';

export function ScanFindingsSection({
  demo,
  vulnerabilitiesUnavailable,
  filter,
  disabled,
  onFilterChange,
  configuration,
  children,
}: {
  demo: boolean;
  vulnerabilitiesUnavailable?: boolean;
  filter: string;
  disabled: boolean;
  onFilterChange: (value: string) => void;
  configuration: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      className="scan-a1__panel scan-a1__findings-panel scan-journey-findings"
      aria-labelledby={reportSourceTargets.all}
    >
      <h2 id={reportSourceTargets.all} tabIndex={-1}>
        Находки и исправления
      </h2>
      <fieldset disabled={disabled} className="scan-report-interactions">
        <div className="scan-report-category">
          <label htmlFor="finding-filter">Показать находки</label>
          <ScanSelect
            id="finding-filter"
            value={filter}
            disabled={disabled}
            onValueChange={onFilterChange}
            options={[
              { value: 'all', label: 'Все категории' },
              {
                value: demo ? 'vulnerability' : 'cve',
                label: 'Уязвимости пакетов',
                disabled: vulnerabilitiesUnavailable,
              },
              { value: 'secret', label: 'Возможные секреты' },
            ]}
          />
        </div>
        {children}
      </fieldset>
      {filter === 'all' ? configuration : null}
    </section>
  );
}
