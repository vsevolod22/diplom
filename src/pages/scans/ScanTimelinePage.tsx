import { useId } from 'react';
import { useLocation } from 'react-router-dom';
import { pairSearch } from '@/features/scans/comparison/navigation';
import { ScanShell } from '@/widgets/scan-shell';
import { useLiveScanSession } from '@/features/scans/liveScanContext';
import { scanWorkspacePaths } from '@/features/scans/navigation';
import { fixtureScanTransport, unavailableScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { compareDemoScans } from '@/shared/api/scans/scanComparisonFixture';
import type { ScanTransport } from '@/shared/api/scans/scanTransport';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import { TimelineBuilds, TimelineFilters } from './timeline/ScanTimelineSections/ScanTimelineSections';
import { ScanPackageHistory } from '@/features/scan-history/package-history';
import { useScanListPages } from '@/features/scan-history';
import { useTimeline } from './timeline/useTimeline';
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

  const {
    filters,
    track,
    pagination,
    hasOlder,
    activeCount,
    unverified,
    errorMessage,
    status,
    empty,
    showCreate,
  } = useTimeline(list, transport, scope, demo);
  const { compare: comparePath, create: createPath, list: historyPath } = scanWorkspacePaths(demo);
  useErrorToast(errorMessage);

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
      {status !== null ? <InlineStatus className="scan-timeline__status">{status}</InlineStatus> : null}
      {unverified > 0 ? (
        <p className="scan-timeline__status">Проверки без подтверждённой сборки: {unverified}</p>
      ) : null}
      {track.entries.length ? (
        <>
          <TimelineFilters filterId={filterId} {...filters} />
          <ScanPackageHistory
            {...track}
            platform={filters.platform}
            hasOlder={hasOlder}
            unverified={unverified}
            transport={transport}
            scope={scope}
            demo={demo}
          />
          <TimelineBuilds
            {...track}
            demo={demo}
            compareHref={(a, b) => `${comparePath}?${pairSearch({ a, b })}`}
          />
        </>
      ) : null}
      {empty ? (
        <div>
          <p>{empty}</p>
          {showCreate ? <WorkbenchLink to={createPath}>Запустить проверку образа</WorkbenchLink> : null}
        </div>
      ) : null}
      {pagination ? (
        <div className="scan-timeline__actions">
          {pagination.canPage ? (
            <GuardedButton
              ref={pagination.paginationActionRef}
              variant="secondary"
              aria-disabled={pagination.loading || undefined}
              onClick={list.next}
            >
              Показать ещё
            </GuardedButton>
          ) : null}
          <GuardedButton
            ref={pagination.reload}
            variant="secondary"
            aria-disabled={pagination.loading || undefined}
            onClick={list.reload}
          >
            Обновить историю
          </GuardedButton>
        </div>
      ) : null}
    </section>
  );
}
