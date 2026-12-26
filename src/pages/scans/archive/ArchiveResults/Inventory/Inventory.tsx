import type { ArchiveReport } from '@/shared/api/scans/archiveTransport';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { useReportSearch } from '../useReportSearch';

const packageBatchSize = 25;

export function Inventory({ packages }: Pick<ArchiveReport, 'packages'>) {
  const {
    search,
    query,
    onSearch,
    position: limit,
    setPosition: setLimit,
  } = useReportSearch(packageBatchSize);
  const results = query
    ? packages.filter((row) => `${row.name} ${row.version}`.toLowerCase().includes(query))
    : packages;
  const allShown = limit >= results.length;

  return (
    <details className="archive-extra">
      <summary>Пакеты · {packages.length}</summary>
      <input
        type="search"
        aria-label="Поиск по пакетам"
        placeholder="Название или версия"
        value={search}
        onChange={onSearch}
      />
      {!results.length ? <p role="status">Совпадений нет.</p> : null}
      <ul>
        {results.slice(0, limit).map((p, i) => (
          <li key={i}>
            <strong>{p.name}</strong>{' '}
            <span>
              {p.version} · {p.type}
            </span>
          </li>
        ))}
      </ul>
      {results.length > packageBatchSize ? (
        <GuardedButton aria-disabled={allShown} onClick={() => setLimit((n) => n + packageBatchSize)}>
          {allShown ? 'Все пакеты показаны' : 'Показать ещё'}
        </GuardedButton>
      ) : null}
    </details>
  );
}
