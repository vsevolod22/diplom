import { Link } from 'react-router-dom';
import { formatScanTime } from '@/features/scans/scanDisplay';
import { stateLabels } from '@/features/scans/scanStateLabels';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import { ScanUpdatedStatus } from '../../detail/ScanUpdatedStatus/ScanUpdatedStatus';
import { gitHubCommitIdentity } from '../../github-compare/githubComparison';
import { GITHUB_COMPARE, GITHUB_SCANS, type GitHubScanSession } from '../scanQueries';
import { useGitHubScanHistory } from '../useGitHubScanHistory';

export function GitHubScanHistory(props: GitHubScanSession) {
  const { heading, rows, scans, denied, history, canLoadMore, loadMore, clearPendingFocus } =
    useGitHubScanHistory(props);

  return (
    <section
      className="github-scans__panel"
      aria-labelledby="github-history"
      aria-busy={history.isPending || history.isFetchingNextPage}
    >
      <div className="github-scans__actions">
        <h2 id="github-history" ref={heading} tabIndex={-1}>
          История GitHub
        </h2>
        {scans?.length ? <WorkbenchLink to={GITHUB_COMPARE}>Сравнить коммиты</WorkbenchLink> : null}
        {!denied ? (
          <GuardedButton
            variant="ghost"
            aria-disabled={history.isFetching || undefined}
            onClick={() => void history.refetch({ cancelRefetch: false })}
          >
            Обновить список
          </GuardedButton>
        ) : null}
      </div>
      {history.isPending ? <p role="status">Загружаем проверки…</p> : null}
      {!denied && history.dataUpdatedAt ? (
        <ScanUpdatedStatus history updatedAt={new Date(history.dataUpdatedAt).toISOString()} />
      ) : null}
      {!history.isError && scans?.length === 0 ? <p>Проверок пока нет.</p> : null}
      {scans?.length ? (
        <ul className="github-scans__rows" ref={rows}>
          {scans.map((scan) => {
            const { repository, sha } = gitHubCommitIdentity(scan.commitUrl);
            const createdAt = formatScanTime(scan.createdAt);
            const state = stateLabels[scan.state];

            return (
              <li key={scan.scanId}>
                <Link
                  to={`${GITHUB_SCANS}/${scan.scanId}`}
                  aria-label={`${repository} · ${sha} · ${state} · ${createdAt}`}
                  title={scan.commitUrl}
                >
                  {repository} · {sha.slice(0, 12)}
                </Link>
                <div>
                  <strong>{state}</strong> · <time dateTime={scan.createdAt}>{createdAt}</time>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
      {canLoadMore ? (
        <GuardedButton
          variant="secondary"
          aria-disabled={history.isFetching || undefined}
          onBlur={clearPendingFocus}
          onClick={({ currentTarget }) => loadMore(currentTarget)}
        >
          {history.isFetchingNextPage ? 'Загружаем…' : 'Показать ещё'}
        </GuardedButton>
      ) : null}
    </section>
  );
}
