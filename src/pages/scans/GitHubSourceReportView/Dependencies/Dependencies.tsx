import { useMemo, useRef } from 'react';
import type { GitHubSourceReport } from '@/shared/api/scans/githubScanTransport';
import { filterPackages } from '../reportFilters';
import { ReportRows } from '../ReportRows/ReportRows';
import { stageHeadingIds, type GitHubReportVisit } from '../reportVisit';

type DependencyView = GitHubReportVisit['dependencies'];

export function Dependencies({
  result,
  message,
  view,
  onChange,
}: {
  result: GitHubSourceReport['dependencies'];
  message: string;
  view: DependencyView;
  onChange: (view: DependencyView) => void;
}) {
  const headingId = stageHeadingIds.dependencies;
  const { search, page } = view;
  const searchField = useRef<HTMLInputElement>(null);
  const query = search.trim().toLowerCase();
  const rows = useMemo(() => filterPackages(result.packages, query), [query, result.packages]);

  return (
    <section className="github-source-report__panel" aria-labelledby={headingId}>
      <h3 id={headingId} tabIndex={-1}>
        Зависимости
      </h3>
      <dl className="github-source-report__facts">
        <div>
          <dt>Пакеты</dt>
          <dd data-outcome={result.outcome}>{message}</dd>
        </div>
      </dl>
      <p className="github-source-report__scope">Lock-файлы npm-экосистемы.</p>
      {result.lockfiles.length > 0 ? (
        <details>
          <summary>Lock-файлы: {result.lockfiles.length}</summary>
          <ul className="github-source-report__lockfiles">
            {result.lockfiles.map((file) => (
              <li key={file}>
                <code>{file}</code>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {result.packages.length > 0 ? (
        <>
          <label className="github-source-report__field">
            Поиск по пакетам
            <input
              type="search"
              ref={searchField}
              placeholder="Название, версия или lock-файл"
              value={search}
              onChange={(event) => onChange({ search: event.target.value, page: 0 })}
            />
          </label>
          <ReportRows
            rows={rows}
            label="Пакеты"
            pageIndex={page}
            onPageChange={(nextPage) => onChange({ search, page: nextPage })}
            resetFilters={() => {
              onChange({ search: '', page: 0 });
              searchField.current?.focus();
            }}
            partial={result.outcome === 'partial'}
            renderRow={(item) => (
              <>
                <code>
                  {item.name}@{item.version}
                </code>
                <p className="github-source-report__muted">
                  Lock-файл: <code>{item.manifest}</code>
                </p>
              </>
            )}
          />
        </>
      ) : null}
    </section>
  );
}
