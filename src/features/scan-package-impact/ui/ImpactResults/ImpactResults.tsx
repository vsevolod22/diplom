import { useId } from 'react';

import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import type { PackageQuery } from '@/features/saved-package-lookup/query';
import { formatScanTime } from '@/features/scans/scanDisplay';
import { impactReportLinks, shortImage, unavailableReason } from '../../impactDisplay';
import {
  impactTargetKey,
  type ImpactGroup,
  type ImpactGroups,
  type ImpactRow,
} from '../../scanPackageImpactModel';

const groupTitles: Record<ImpactGroup, string> = {
  found: 'Версия найдена',
  absent: 'Не найдена в проверенном SBOM',
  unavailable: 'Нет достоверного SBOM',
};
const groupOrder = ['found', 'absent', 'unavailable'] as const;

export function ImpactResults({
  groups,
  query,
  demo,
}: {
  groups: ImpactGroups;
  query: PackageQuery;
  demo: boolean;
}) {
  const id = useId();

  return (
    <section className="scan-package-impact__results" aria-labelledby={id}>
      <h2 id={id}>Результаты поиска пакета</h2>
      <p>
        Запрос:{' '}
        <code>
          {query.ecosystem} {query.name} {query.version}
        </code>
        .
      </p>
      {groupOrder
        .filter((group) => groups[group].length > 0)
        .map((group) => (
          <section
            key={group}
            className={`scan-package-impact__group scan-package-impact__group--${group}`}
            aria-labelledby={`${id}-${group}`}
          >
            <h3 id={`${id}-${group}`}>
              {groupTitles[group]} ({groups[group].length})
            </h3>
            <ul className="scan-package-impact__rows">
              {groups[group].map((row) => (
                <ImpactResultRow
                  key={row.target.line ?? impactTargetKey(row.target)}
                  row={row}
                  group={group}
                  version={query.version}
                  demo={demo}
                />
              ))}
            </ul>
          </section>
        ))}
    </section>
  );
}

function ImpactResultRow({
  row,
  group,
  version,
  demo,
}: {
  row: ImpactRow;
  group: ImpactGroup;
  version: string;
  demo: boolean;
}) {
  const id = useId();
  const { target, lookup, checkedAt } = row;
  const { report, versions } = impactReportLinks(row, demo);

  return (
    <li>
      <p id={id}>
        {target.line !== undefined ? `Строка ${target.line}: ` : null}
        <code title={target.image}>{shortImage(target.image)}</code> <code>{target.platform}</code>
      </p>
      <p>
        Дата SBOM:{' '}
        {checkedAt && Number.isFinite(Date.parse(checkedAt)) ? (
          <time dateTime={checkedAt}>{formatScanTime(checkedAt)}</time>
        ) : (
          'недоступна'
        )}
        .
      </p>
      {group === 'unavailable' ? <p>{unavailableReason(row, demo)}</p> : null}
      {versions.length > 0 ? (
        <>
          <p>Найденные версии:</p>
          <ul className="scan-package-impact__versions" aria-label="Найденные версии">
            {versions.map((entry) => (
              <li key={entry.version}>
                <WorkbenchLink
                  aria-describedby={id}
                  aria-label={`Открыть версию ${entry.version} в SBOM`}
                  to={entry.to}
                >
                  {entry.version === version ? <strong>{entry.version}</strong> : entry.version}
                </WorkbenchLink>
              </li>
            ))}
          </ul>
        </>
      ) : lookup?.kind === 'verified' ? (
        <p>В этом SBOM нет версий указанного пакета.</p>
      ) : null}
      {report && group !== 'found' ? (
        <WorkbenchLink aria-describedby={id} to={report}>
          Открыть весь отчёт
        </WorkbenchLink>
      ) : null}
    </li>
  );
}
