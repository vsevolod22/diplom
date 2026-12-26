import { REPORT_ECOSYSTEMS, reportEcosystem } from '@/shared/api/scans/publicImageProfile';
import type { SbomReportQuery } from '@/shared/api/scans/reportView';
import { ScanSelect } from '@/shared/ui/fields/ScanSelect';
import { Controls } from '../Controls/Controls';
import type { SbomControlsProps } from './model/packageSearch';
import { usePackageSearch } from './model/usePackageSearch';
import { PackageSearch } from './PackageSearch/PackageSearch';

const ecosystemOptions = [
  { value: '', label: 'Все типы' },
  ...REPORT_ECOSYSTEMS.map((value) => ({ value, label: value })),
];

export function SbomReportControls(props: SbomControlsProps) {
  const { query, onChange, disabled, currentPage } = props;
  const search = usePackageSearch(props);

  function changeEcosystem(ecosystem: SbomReportQuery['ecosystem']) {
    onChange({ ...query, ecosystem });
  }

  return (
    <>
      {query.name || query.ecosystem ? (
        <div className="my-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-[var(--a1-line)] p-3 text-sm">
          {query.name ? (
            <span className="wrap-anywhere">Применённое название пакета: {query.name}</span>
          ) : null}
          {query.ecosystem ? (
            <>
              <span>Тип пакетов: {query.ecosystem}</span>
              <button
                type="button"
                className="scan-a1__link min-h-11"
                disabled={disabled}
                onClick={(event) => {
                  if (event.currentTarget === document.activeElement) {
                    search.formRef.current?.closest('details')?.querySelector('summary')?.focus();
                  }

                  changeEcosystem(null);
                }}
              >
                Сбросить тип
              </button>
            </>
          ) : null}
          {!disabled && currentPage?.length === 0 ? <strong>По фильтрам пакеты не найдены.</strong> : null}
        </div>
      ) : null}
      <Controls
        label="Пакеты"
        focusQueryKey={JSON.stringify(query)}
        limit={query.limit ?? 25}
        sort={query.sort ?? 'name:asc'}
        sorts={['name:asc', 'name:desc', 'ecosystem:asc', 'ecosystem:desc']}
        disabled={disabled}
        onLimit={(limit) => onChange({ ...query, limit })}
        onSort={(sort) => onChange({ ...query, sort: sort as SbomReportQuery['sort'] })}
      >
        <label>
          Тип пакетов
          <ScanSelect
            value={query.ecosystem ?? ''}
            onValueChange={(value) => changeEcosystem(reportEcosystem.safeParse(value).data ?? null)}
            options={ecosystemOptions}
          />
        </label>

        <PackageSearch search={search} />
      </Controls>
    </>
  );
}
