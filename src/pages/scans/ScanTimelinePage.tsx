import { useCallback, useId, useLayoutEffect, useMemo, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { pairSearch } from '@/features/scans/comparison/navigation';
import { isSavedScan } from '@/features/saved-report/target';
import { ScanShell } from '@/widgets/scan-shell';
import { useLiveScanSession } from '@/features/scans/liveScanContext';
import { scanWorkspacePaths } from '@/features/scans/navigation';
import { fixtureScanTransport, unavailableScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import { compareDemoScans } from '@/shared/api/scans/scanComparisonFixture';
import { ScanListIdentityError, type ScanTransport } from '@/shared/api/scans/scanTransport';
import { useFocusAfterRemoval } from '@/shared/hooks/useFocusAfterRemoval';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import { TimelineBuilds, TimelineFilters } from './timeline/ScanTimelineSections/ScanTimelineSections';
import { ScanPackageHistory } from '@/features/scan-history/package-history';
import { groupTimeline, timelineEntries } from '@/features/scan-history/timeline';
import { useHistoryVisitState, useScanListPages } from '@/features/scan-history';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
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

export function ScanTimelinePage({ demo = false, embedded = false }: { demo?: boolean; embedded?: boolean }) {
  const live = useLiveScanSession();
  const { key } = useLocation();
  const scope = demo ? demoScope : (live?.scope ?? ['live-scans', 'unavailable']);
  const transport = demo ? demoTransport : (live?.transport ?? unavailableScanTransport);

  return (
    <ScanShell demo={demo} compact embedded={embedded}>
      <TimelineSession
        key={JSON.stringify([scope, key])}
        transport={transport}
        scope={scope}
        demo={demo}
        embedded={embedded}
      />
    </ScanShell>
  );
}

function TimelineSession({
  transport,
  scope,
  demo,
  embedded,
}: {
  transport: ScanTransport;
  scope: readonly unknown[];
  demo: boolean;
  embedded: boolean;
}) {
  const filterId = useId();
  const list = useScanListPages(transport, scope, demo, false);
  const [selection, setSelection] = useHistoryVisitState(scope, 'timeline-selection', {
    repository: '',
    platform: '',
  });

  const denied = list.error instanceof ScanAccessError;
  const canRead = transport.capabilities.list && !denied;
  const snapshot = canRead ? list.snapshot : null;
  const hasOlder = Boolean(snapshot?.nextCursor);
  const loading = canRead && (list.pending || (!snapshot && !list.error));
  const canPage = hasOlder && !list.firstPageFailed && !(list.error instanceof ScanListIdentityError);
  const reload = useRef<HTMLButtonElement>(null);
  const { trackRemoval, restoreFocus } = useFocusAfterRemoval();
  const continuationRef = useCallback(
    (button: HTMLButtonElement | null) => trackRemoval(button, () => reload.current),
    [trackRemoval],
  );
  useLayoutEffect(() => {
    restoreFocus(canRead);
  });
  const scans = snapshot?.scans;
  const { repositories, unverified } = useMemo(() => groupTimeline(scans ?? [], demo), [scans, demo]);
  const repository = repositories.has(selection.repository)
    ? selection.repository
    : (repositories.keys().next().value ?? '');
  const platforms = repositories.get(repository);
  const platform = platforms?.has(selection.platform)
    ? selection.platform
    : (platforms?.keys().next().value ?? '');

  // Pin the initial default as soon as it is known, so a newer check does not change it.
  if (repository && platform && (repository !== selection.repository || platform !== selection.platform)) {
    setSelection({ repository, platform });
  }

  const checks = platforms?.get(platform);
  const { entries, builds } = useMemo(() => timelineEntries(checks ?? [], demo), [checks, demo]);
  const { compare: comparePath, create: createPath, list: historyPath } = scanWorkspacePaths(demo);
  const activeCount = scans?.filter((scan) => !isSavedScan(scan)).length ?? 0;
  useErrorToast(
    list.error instanceof ScanAccessError && list.error.status === 403
      ? 'Нет доступа к истории'
      : list.error
        ? 'Не удалось загрузить историю'
        : null,
  );

  const Heading = embedded ? 'h2' : 'h1';

  return (
    <section className="workbench-v2 scan-timeline" aria-labelledby="scan-timeline-title">
      <header className="workbench-v2__heading">
        <div>
          <Heading id="scan-timeline-title">{demo ? 'Хронология проверок' : 'Хронология образов'}</Heading>
        </div>
      </header>
      {!demo ? (
        <p>
          Здесь показаны завершившиеся проверки Docker-образов с подтверждённой сборкой. Коммиты GitHub и
          текущие запуски доступны в <WorkbenchLink to={historyPath}>общей истории</WorkbenchLink>.
        </p>
      ) : null}
      {activeCount > 0 ? <p>Проверок образов в работе: {activeCount}.</p> : null}
      {!transport.capabilities.list ? <p>История недоступна</p> : null}
      {canRead ? (
        <InlineStatus className="scan-timeline__status">
          {loading
            ? 'Загружаем историю…'
            : canPage
              ? `Показано проверок образов: ${snapshot?.scans.length ?? 0}. Доступна следующая страница.`
              : ''}
        </InlineStatus>
      ) : null}
      {unverified > 0 ? (
        <p className="scan-timeline__status">Проверки без подтверждённой сборки: {unverified}</p>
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
            repository={repository}
            demo={demo}
            compareHref={(a, b) => `${comparePath}?${pairSearch({ a, b })}`}
          />
        </>
      ) : snapshot && !loading && (hasOlder || !list.error) ? (
        <div>
          <p>
            {hasOlder
              ? 'На загруженных страницах нет завершившихся проверок образов с подтверждённой сборкой.'
              : unverified || activeCount
                ? 'Пока нет завершившихся проверок образов с подтверждённой сборкой.'
                : 'Пока нет проверок образов.'}
          </p>
          {!demo && !scans?.length ? (
            <WorkbenchLink to={createPath}>Запустить проверку образа</WorkbenchLink>
          ) : null}
        </div>
      ) : null}
      {canRead && (!demo || list.error || hasOlder) ? (
        <div className="scan-timeline__actions">
          {canPage ? (
            <GuardedButton
              ref={continuationRef}
              variant="secondary"
              aria-disabled={loading || undefined}
              onClick={list.next}
            >
              Показать ещё
            </GuardedButton>
          ) : null}
          <GuardedButton
            ref={reload}
            variant="secondary"
            aria-disabled={loading || undefined}
            onClick={list.reload}
          >
            Обновить историю
          </GuardedButton>
        </div>
      ) : null}
    </section>
  );
}
