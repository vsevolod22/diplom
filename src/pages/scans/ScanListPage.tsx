import { ArrowUpRight, GitCompare, History } from 'lucide-react';
import { useCallback, useId, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import { ScanShell } from '@/widgets/scan-shell';
import { useScanListPages } from '@/features/scan-history';
import { ScanFavoritesList } from '@/features/scan-favorites';
import { useLiveScanSession } from '@/features/scans/liveScanContext';
import { readScanHistoryTab, scanWorkspacePaths } from '@/features/scans/navigation';
import { fixtureScanTransport, unavailableScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import type { ScanTransport } from '@/shared/api/scans/scanTransport';
import { compareDemoScans } from '@/shared/api/scans/scanComparisonFixture';
import { useFocusAfterRemoval } from '@/shared/hooks/useFocusAfterRemoval';
import { ScanBulletinChecklist, type BulletinDraft } from '@/features/scan-bulletin-checklist';
import { ScanPackageImpact } from '@/features/scan-package-impact';
import { ScanReleaseVerification } from '@/features/release-verification';
import { ScanFailureSummary } from './list/ScanFailureSummary/ScanFailureSummary';
import { ScanSbomWatchPanel } from '@/features/scan-sbom-watch';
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

const demoPackageScans = compareDemoScans().flatMap((scan) =>
  scan.imageReference ? [{ ...scan, targetLabel: scan.imageReference }] : [],
);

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
  const listTitle = demo ? 'Примеры проверок' : 'Мои проверки';
  const stateId = useId();
  const list = useScanListPages(transport, scope, demo);
  const canCreate = transport.capabilities.create || demo;
  const canList = transport.capabilities.list;
  const denied = list.error instanceof ScanAccessError;
  const snapshot = denied || !canList ? null : list.snapshot;
  const historyComplete =
    snapshot?.nextCursor === null && !list.pending && !list.error && !list.refreshFailed;
  const emptyHistory = snapshot?.scans.length === 0;
  const showEmptyHistory = emptyHistory && !list.pending && !list.error && !list.refreshFailed;
  const [bulletinDraft, setBulletinDraft] = useState<BulletinDraft | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const reload = useRef<HTMLButtonElement>(null);
  const { trackRemoval, restoreFocus } = useFocusAfterRemoval();
  const Heading = embedded ? 'h2' : 'h1';

  const rowRef = useCallback(
    (row: HTMLLIElement | null) => trackRemoval(row, () => heading.current),
    [trackRemoval],
  );
  const paginationActionRef = useCallback(
    (button: HTMLButtonElement | null) => trackRemoval(button, () => reload.current ?? heading.current),
    [trackRemoval],
  );

  useLayoutEffect(() => {
    restoreFocus(!denied && canList);
  });

  return (
    <ScanShell demo={demo} compact embedded={embedded}>
      <section
        aria-labelledby="scan-list"
        className="workbench-v2 workbench-v2--list scan-journey-list scan-list"
      >
        <ScanListErrorToast error={list.error} hasSnapshot={snapshot !== null} />
        <header className={embedded ? 'workbench-v2__heading' : 'workbench-v2__heading history-masthead'}>
          <Heading
            id="scan-list"
            ref={heading}
            tabIndex={-1}
            className="focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-(--wb-accent)"
          >
            {embedded ? 'Инструменты образов' : listTitle}
          </Heading>
          {!embedded ? (
            <div className="workbench-v2__list-actions scan-list__actions">
              {snapshot && snapshot.scans.length > 0 ? (
                <>
                  <WorkbenchLink to={paths.compare} aria-label="Сравнить проверки">
                    <GitCompare size={17} aria-hidden="true" />
                    <span className="scan-list__action-long" aria-hidden="true">
                      Сравнить проверки
                    </span>
                    <span className="scan-list__action-short" aria-hidden="true">
                      Сравнить
                    </span>
                  </WorkbenchLink>
                  <WorkbenchLink to={paths.timeline} aria-label="Хронология проверок">
                    <History size={17} aria-hidden="true" />
                    <span className="scan-list__action-long" aria-hidden="true">
                      Хронология проверок
                    </span>
                    <span className="scan-list__action-short" aria-hidden="true">
                      Хронология
                    </span>
                  </WorkbenchLink>
                </>
              ) : null}
              {canCreate ? (
                <Link className="workbench-v2__primary" to={paths.create} aria-label="Новая проверка">
                  <span className="scan-list__action-long" aria-hidden="true">
                    Новая проверка
                  </span>
                  <span className="scan-list__action-short" aria-hidden="true">
                    Новая
                  </span>
                  <ArrowUpRight size={18} aria-hidden="true" />
                </Link>
              ) : null}
            </div>
          ) : null}
        </header>
        {demo ? (
          <div className="scan-list-example">
            <div>
              <strong>Разбор сборки example-web</strong>
              <p>Индекс безопасности, план исправлений и граф зависимостей на учебных данных.</p>
            </div>
            <WorkbenchLink to="/demo/scans/full-demo">Открыть пример <ArrowUpRight size={16} aria-hidden="true" /></WorkbenchLink>
          </div>
        ) : null}
        {canList && !denied && !embedded ? <ScanFavoritesList demo={demo} /> : null}
        <ScanListAnnouncement
          canAnnounce={canList && !denied}
          pending={list.pending}
          scanCount={snapshot?.scans.length}
          showEmptyHistory={showEmptyHistory}
        />
        {snapshot && !emptyHistory ? <ScanListSnapshot scanCount={snapshot.scans.length} /> : null}
        {!canList ? <ScanListUnavailable /> : null}
        {canList && !denied && !snapshot && list.pending ? <ScanListLoading /> : null}
        {showEmptyHistory ? <ScanListEmpty /> : null}
        {snapshot && snapshot.scans.length > 0 ? (
          <ScanListRows
            scans={snapshot.scans}
            pending={list.pending}
            demo={demo}
            stateId={stateId}
            rowRef={rowRef}
          />
        ) : null}
        {canList && !denied ? (
          <ScanListPagination
            list={list}
            hasNextPage={!!snapshot?.nextCursor}
            actionRef={paginationActionRef}
            reloadRef={reload}
          />
        ) : null}
        {(!demo && owner && canList && !denied) || snapshot ? (
          <div className="scan-list__tools">
            {!demo && owner && canList && !denied ? (
              <ScanSbomWatchPanel owner={owner} scope={scope} transport={transport} />
            ) : null}
            {snapshot ? (
              <>
                {owner && !list.error ? (
                  <ScanFailureSummary scans={snapshot.scans} transport={transport} demo={demo} />
                ) : null}
                {!demo ? (
                  <ScanReleaseVerification
                    scans={snapshot.scans}
                    complete={historyComplete}
                    transport={transport}
                  />
                ) : null}
                {owner ? (
                  <>
                    <ScanPackageImpact
                      scans={demo ? demoPackageScans : snapshot.scans}
                      complete={historyComplete}
                      transport={transport}
                      scope={scope}
                      demo={demo}
                      onSaveBulletin={setBulletinDraft}
                    />
                    <ScanBulletinChecklist
                      owner={owner}
                      demo={demo}
                      scans={demo ? demoPackageScans : snapshot.scans}
                      transport={transport}
                      scope={scope}
                      draft={bulletinDraft}
                    />
                  </>
                ) : null}
              </>
            ) : null}
          </div>
        ) : null}
      </section>
    </ScanShell>
  );
}
