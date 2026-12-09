import { useId, useMemo, useState } from 'react';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import { pairSearch } from '@/features/scans/comparison/navigation';
import { ScanShell } from '@/widgets/scan-shell';
import { useLiveScanSession } from '@/features/scans/liveScanContext';
import { scanWorkspacePaths } from '@/features/scans/navigation';
import { fixtureScanTransport, unavailableScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import { compareDemoScans } from '@/shared/api/scans/scanComparisonFixture';
import { ScanListIdentityError, type ScanTransport } from '@/shared/api/scans/scanTransport';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';
import { Alert } from '@/shared/ui/feedback/Alert';
import { TimelineBuilds, TimelineFilters } from './timeline/ScanTimelineSections/ScanTimelineSections';
import { ScanPackageHistory } from '@/features/scan-history/package-history';
import { groupTimeline, timelineEntries } from '@/features/scan-history/timeline';
import { useHistoryContinuation, useScanListPages } from '@/features/scan-history';
import './scan-workbench-v2.css';
import './scan-timeline.css';

const demoScope = ['scans', 'timeline-fixture'] as const;
const demoTransport: ScanTransport = {
  ...fixtureScanTransport,
  async list() {
    return compareDemoScans();
  },
  async listPage() {
    return { scans: compareDemoScans(), nextCursor: null };
  },
};

export function ScanTimelinePage({ demo = false }: { demo?: boolean }) {
  const live = useLiveScanSession();
  const scope = demo ? demoScope : (live?.scope ?? ['live-scans', 'unavailable']);
  const transport = demo ? demoTransport : (live?.transport ?? unavailableScanTransport);
  return (
    <ScanShell demo={demo} compact>
      <TimelineSession key={JSON.stringify(scope)} transport={transport} scope={scope} demo={demo} />
    </ScanShell>
  );
}

function TimelineSession({
  transport,
  scope,
  demo,
}: {
  transport: ScanTransport;
  scope: readonly unknown[];
  demo: boolean;
}) {
  const filterId = useId();
  const list = useScanListPages(transport, scope, demo, false);
  const [selection, setSelection] = useState({ repository: '', platform: '' });

  const denied = list.error instanceof ScanAccessError;
  const canRead = transport.capabilities.list && !denied;
  const snapshot = canRead ? list.snapshot : null;
  const hasOlder = Boolean(snapshot?.nextCursor);
  const { showContinuation, requestNextPage } = useHistoryContinuation(hasOlder, list.next);
  const loading = canRead && (list.pending || (!snapshot && !list.error));
  const canPage = hasOlder && !list.firstPageFailed && !(list.error instanceof ScanListIdentityError);
  const scans = snapshot?.scans;
  const { repositories, unverified } = useMemo(() => groupTimeline(scans ?? [], demo), [scans, demo]);
  const repository = repositories.has(selection.repository)
    ? selection.repository
    : (repositories.keys().next().value ?? '');
  const platforms = repositories.get(repository);
  const platform = platforms?.has(selection.platform)
    ? selection.platform
    : (platforms?.keys().next().value ?? '');
  const checks = platforms?.get(platform);
  const { entries, builds } = useMemo(() => timelineEntries(checks ?? [], demo), [checks, demo]);
  const { timeline: timelinePath, compare: comparePath } = scanWorkspacePaths(demo);

  return (
    <section className="workbench-v2 scan-timeline" aria-labelledby="scan-timeline-title">
      <header className="workbench-v2__heading">
        <div>
          <h1 id="scan-timeline-title">Хронология проверок</h1>
          <p>
            Сборки различаются по точному digest, а каждая сохранённая проверка остаётся отдельной записью.
          </p>
        </div>
      </header>
      {!transport.capabilities.list ? (
        <Alert role="status" tone="neutral">
          История доступна только в подтверждённой сессии.{' '}
          <WorkbenchLink to={scanWorkspacePaths(true).timeline}>
            Посмотреть демо
          </WorkbenchLink>
        </Alert>
      ) : list.error instanceof ScanAccessError ? (
        <Alert role="alert" tone="danger">
          {list.error.status === 401 ? (
            <>
              Сессия больше не действует.{' '}
              <WorkbenchLink to="/login" state={{ returnTo: timelinePath }}>
                Войдите заново
              </WorkbenchLink>
            </>
          ) : (
            <>
              История недоступна этому аккаунту.{' '}
              <WorkbenchLink to="/account">
                Открыть аккаунт
              </WorkbenchLink>
            </>
          )}
        </Alert>
      ) : list.error ? (
        <Alert role="alert" tone="warning">
          {!snapshot
            ? 'Не удалось загрузить историю. Пока неизвестно, есть ли сохранённые проверки.'
            : list.firstPageFailed || !canPage
              ? 'Не удалось обновить историю. Показаны последние загруженные записи. Обновите историю, чтобы продолжить.'
              : 'Не удалось загрузить более ранние записи. Показаны только успешно загруженные страницы.'}
        </Alert>
      ) : null}
      {canRead ? (
        <InlineStatus className="scan-timeline__status">
          {snapshot ? `Загружено записей: ${snapshot.scans.length}. ` : ''}
          {loading
            ? 'Загружаем историю…'
            : hasOlder
              ? 'Есть более ранние страницы. Сравнения построены только по загруженным записям.'
              : snapshot && !list.error
                ? 'Все страницы истории загружены.'
                : ''}
        </InlineStatus>
      ) : null}
      {unverified > 0 ? (
        <p className="scan-timeline__status">
          Не удалось подтвердить точную сборку у записей: {unverified}. Эти записи не участвуют в хронологии.
        </p>
      ) : null}
      {entries.length ? (
        <>
          <TimelineFilters
            filterId={filterId}
            repository={repository}
            platform={platform}
            repositoryNames={Array.from(repositories.keys())}
            platformNames={Array.from(platforms?.keys() ?? [])}
            onSelect={setSelection}
          />
          <ScanPackageHistory
            entries={entries}
            builds={builds}
            repository={repository}
            platform={platform}
            hasOlder={hasOlder}
            unverified={unverified}
            transport={transport}
            scope={scope}
            demo={demo}
          />
          <TimelineBuilds
            entries={entries}
            builds={builds}
            compareHref={(a, b) => `${comparePath}?${pairSearch({ a, b })}`}
          />
        </>
      ) : snapshot && !loading && (hasOlder || !list.error) ? (
        <p>
          {hasOlder
            ? 'На загруженных страницах нет сохранённых проверок с подтверждённым digest.'
            : unverified
              ? 'Нет сохранённых проверок с подтверждённым digest.'
              : 'В истории пока нет сохранённых проверок.'}
        </p>
      ) : null}
      {canRead && (!demo || list.error || hasOlder) ? (
        <div className="scan-timeline__actions">
          {showContinuation ? (
            <GuardedButton
              variant="secondary"
              aria-disabled={loading || !canPage || undefined}
              onClick={requestNextPage}
            >
              {loading
                ? 'Загружаем…'
                : !hasOlder
                  ? 'Более ранних страниц нет'
                  : !canPage
                    ? 'Сначала обновите историю'
                    : list.error
                      ? 'Повторить загрузку страницы'
                      : 'Загрузить более ранние записи'}
            </GuardedButton>
          ) : null}
          <GuardedButton variant="secondary" aria-disabled={loading || undefined} onClick={list.reload}>
            {list.firstPageFailed ? 'Повторить загрузку истории' : 'Обновить историю'}
          </GuardedButton>
        </div>
      ) : null}
    </section>
  );
}
