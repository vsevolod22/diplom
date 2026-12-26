import { useId } from 'react';
import { useLocation } from 'react-router-dom';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import { ScanShell } from '@/widgets/scan-shell';
import { useHistoryReturnPath, useScanListPages } from '@/features/scan-history';
import { ScanFavoritesList, ScanFavoritesWarning } from '@/features/scan-favorites';
import { useLiveScanSession } from '@/features/scans/liveScanContext';
import { ScanUpdatedStatus } from './detail/ScanUpdatedStatus/ScanUpdatedStatus';
import { readScanHistoryTab, scanWorkspacePaths } from '@/features/scans/navigation';
import { fixtureScanTransport, unavailableScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import type { ScanTransport } from '@/shared/api/scans/scanTransport';
import { useBulletinWorkspace } from '@/features/scan-bulletin-checklist';
import { ScanListTools } from './list/ScanListTools/ScanListTools';
import { ScanListHeader } from './list/ScanListHeader/ScanListHeader';
import { historyPageState } from './list/historyPageState';
import { useHistoryFocus } from './list/useHistoryFocus';
import { isSavedScan } from '@/features/saved-report/target';
import { ScanListErrorToast, ScanListPagination } from './list/ScanListActions/ScanListActions';
import {
  ScanListAnnouncement,
  ScanListEmpty,
  ScanListLoading,
  ScanListSnapshot,
  ScanListUnavailable,
} from './list/ScanListNotices/ScanListNotices';
import { ScanListRows } from './list/ScanListRows/ScanListRows';
import { UnifiedScanHistory } from './UnifiedScanHistory/UnifiedScanHistory';
import './scan-workbench-v2.css';
import './list/scan-list.css';
import './list/history-masthead.css';
import '@/features/scans/scan-journey-motion.css';

export function ScanListPage({ demo = false, embedded = false }: { demo?: boolean; embedded?: boolean }) {
  const { pathname, search } = useLocation();
  const live = useLiveScanSession();

  if (embedded && live && readScanHistoryTab(pathname, search) === 'history') {
    return <UnifiedScanHistory key={JSON.stringify(live.scope)} scope={live.scope} />;
  }

  const transport = demo ? fixtureScanTransport : (live?.transport ?? unavailableScanTransport);
  const scope = demo ? ['scans', 'fixture'] : (live?.scope ?? ['live-scans', 'unavailable']);

  return (
    <ScanListSession
      key={JSON.stringify(scope)}
      transport={transport}
      scope={scope}
      demo={demo}
      owner={demo ? 'demo' : (live?.scope[2] ?? '')}
      embedded={embedded}
    />
  );
}

function ScanListSession({
  transport,
  scope,
  demo,
  owner,
  embedded,
}: {
  transport: ScanTransport;
  scope: readonly unknown[];
  demo: boolean;
  owner: string;
  embedded: boolean;
}) {
  const paths = scanWorkspacePaths(demo);
  const historyPath = useHistoryReturnPath(demo);
  const stateId = useId();
  const list = useScanListPages(transport, scope, demo);
  const canCreate = transport.capabilities.create || demo;
  const canList = transport.capabilities.list;

  const { canRead: canShowList, snapshot, hasNextPage } = historyPageState(list, canList);
  const hasRows = snapshot !== null && snapshot.scans.length > 0;
  const historyReady = !list.pending && !list.error && !list.refreshFailed;
  const historyComplete = snapshot?.nextCursor === null && historyReady;
  const showEmptyHistory = snapshot?.scans.length === 0 && historyReady;
  const savedImages = snapshot?.scans.some(isSavedScan);
  const bulletin = useBulletinWorkspace(scope);
  const { heading, reload, rowRef, paginationActionRef } = useHistoryFocus(canShowList);
  const announcement = (
    <ScanListAnnouncement
      demo={demo}
      canAnnounce={canShowList}
      pending={list.pending}
      scanCount={snapshot?.scans.length}
      showEmptyHistory={showEmptyHistory}
      hasNextPage={hasNextPage}
      imagesOnly={embedded}
    />
  );

  return (
    <ScanShell demo={demo} compact embedded={embedded}>
      <section
        aria-labelledby="scan-list"
        className="workbench-v2 workbench-v2--list scan-journey-list scan-list"
      >
        <ScanListErrorToast error={list.error} hasSnapshot={snapshot !== null} />

        <ScanListHeader
          demo={demo}
          embedded={embedded}
          paths={paths}
          heading={heading}
          announcement={announcement}
          hasRows={hasRows}
          canCreate={canCreate}
          showArchive={!demo && Boolean(owner) && canCreate}
        />
        {embedded ? (
          <div>
            <p>
              Инструменты используют отчёты по Docker-образам.
              {showEmptyHistory ? null : (
                <>
                  {' '}
                  Коммиты GitHub доступны в <WorkbenchLink to={historyPath}>общей истории</WorkbenchLink>.
                </>
              )}
            </p>
            {snapshot && !savedImages ? (
              <p>
                Для сверки релиза и поиска пакетов нужен сохранённый отчёт по образу.{' '}
                <WorkbenchLink to={paths.create}>Запустить проверку образа</WorkbenchLink>
              </p>
            ) : null}
          </div>
        ) : null}
        {canShowList && embedded ? <ScanFavoritesWarning demo={demo} /> : null}
        {canShowList && !embedded ? (
          <ScanFavoritesList
            demo={demo}
            scans={snapshot?.scans.map((scan) => ({ ...scan, source: 'image', target: scan.targetLabel }))}
          />
        ) : null}
        {!demo ? announcement : null}
        {!demo && snapshot ? <ScanUpdatedStatus updatedAt={snapshot.updatedAt} history /> : null}
        {!demo && hasRows ? (
          <ScanListSnapshot
            scanCount={snapshot.scans.length}
            hasNextPage={hasNextPage}
            imagesOnly={embedded}
          />
        ) : null}
        {!canList ? <ScanListUnavailable /> : null}
        {canShowList && !snapshot && list.pending ? <ScanListLoading /> : null}
        {showEmptyHistory ? <ScanListEmpty imagesOnly={embedded} /> : null}
        {hasRows ? (
          <ScanListRows
            scans={snapshot.scans}
            pending={list.pending}
            demo={demo}
            stateId={stateId}
            rowRef={rowRef}
          />
        ) : null}
        {canShowList ? (
          <ScanListPagination
            list={list}
            hasNextPage={Boolean(hasNextPage)}
            actionRef={paginationActionRef}
            reloadRef={reload}
          />
        ) : null}

        <ScanListTools
          demo={demo}
          owner={owner}
          scope={scope}
          transport={transport}
          scans={snapshot?.scans}
          historyComplete={historyComplete}
          showImageTools={!embedded || Boolean(savedImages)}
          showWatchPanel={!demo && Boolean(owner) && canShowList}
          showFailures={Boolean(owner) && !list.error}
          bulletin={bulletin}
        />
      </section>
    </ScanShell>
  );
}
