import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { pairSearch } from '@/features/scans/comparison/navigation';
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
import { useScanListPages } from '@/features/scan-history';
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
  const scope = demo ? demoScope : (live?.scope ?? ['live-scans', 'unavailable']);
  const transport = demo ? demoTransport : (live?.transport ?? unavailableScanTransport);
  return (
    <ScanShell demo={demo} compact embedded={embedded}>
      <TimelineSession key={JSON.stringify(scope)} transport={transport} scope={scope} demo={demo} embedded={embedded} />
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
  const [selection, setSelection] = useState({ repository: '', platform: '' });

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
  const checks = platforms?.get(platform);
  const { entries, builds } = useMemo(() => timelineEntries(checks ?? [], demo), [checks, demo]);
  const { compare: comparePath } = scanWorkspacePaths(demo);
  useErrorToast(
    list.error instanceof ScanAccessError && list.error.status === 403
      ? 'Нет доступа к истории'
      : list.error ? 'Не удалось загрузить историю' : null,
  );

  const Heading = embedded ? 'h2' : 'h1';
  return (
    <section className="workbench-v2 scan-timeline" aria-labelledby="scan-timeline-title">
      <header className="workbench-v2__heading">
        <div>
          <Heading id="scan-timeline-title">Хронология проверок</Heading>
        </div>
      </header>
      {!transport.capabilities.list ? <p>История недоступна</p> : null}
      {canRead ? (
        <InlineStatus className="scan-timeline__status">
          {loading
            ? 'Загружаем историю…'
            : hasOlder
              ? `Загружено: ${snapshot?.scans.length ?? 0}.`
              : ''}
        </InlineStatus>
      ) : null}
      {unverified > 0 ? (
        <p className="scan-timeline__status">
          Проверки без подтверждённой сборки: {unverified}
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
            ? 'В загруженной истории нет проверок с подтверждённой сборкой'
            : unverified
              ? 'Нет проверок с подтверждённой сборкой'
              : 'Проверок пока нет'}
        </p>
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
          <GuardedButton ref={reload} variant="secondary" aria-disabled={loading || undefined} onClick={list.reload}>
            Обновить историю
          </GuardedButton>
        </div>
      ) : null}
    </section>
  );
}
