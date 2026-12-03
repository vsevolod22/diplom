import { ArrowRight } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { Link } from 'react-router-dom';
import { WorkbenchLink } from '@/shared/ui/WorkbenchLink';
import { ScanShell } from '@/widgets/scan-shell';
import { useScanListPages } from '@/features/scan-history';
import { useLiveScanSession } from '@/features/scans/liveScanContext';
import { scanWorkspacePaths } from '@/features/scans/navigation';
import { fixtureScanTransport, unavailableScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import type { ScanTransport } from '@/shared/api/scans/scanTransport';
import { compareDemoScans } from '@/shared/api/scans/scanComparisonFixture';
import { ScanBulletinChecklist, type BulletinDraft } from '@/features/scan-bulletin-checklist';
import { ScanPackageImpact } from '@/features/scan-package-impact';
import { ScanReleaseVerification } from '@/features/release-verification';
import { ScanFailureSummary } from './ScanFailureSummary';
import { ScanSbomWatchPanel } from '@/features/scan-sbom-watch';
import { ScanListErrorNotice, ScanListPagination } from './list/ScanListActions';
import {
  ScanListAnnouncement,
  ScanListEmpty,
  ScanListLoading,
  ScanListSnapshot,
  ScanListUnavailable,
} from './list/ScanListNotices';
import { ScanListRows } from './list/ScanListRows';
import './scan-workbench-v2.css';
import '@/features/scans/scan-journey-motion.css';


const demoPackageScans = compareDemoScans().flatMap((scan) =>
  scan.imageReference ? [{ ...scan, targetLabel: scan.imageReference }] : [],
);

export function ScanListPage({ demo = false }: { demo?: boolean }) {
  const live = useLiveScanSession();
  const transport = demo ? fixtureScanTransport : (live?.transport ?? unavailableScanTransport);
  const scope = demo ? ['scans', 'fixture'] : (live?.scope ?? ['live-scans', 'unavailable']);
  return (
    <ScanListSession
      key={JSON.stringify(scope)}
      transport={transport}
      scope={scope}
      demo={demo}
      owner={demo ? 'demo' : (live?.scope[2] ?? '')}
    />
  );
}

function ScanListSession({
  transport,
  scope,
  demo,
  owner,
}: {
  transport: ScanTransport;
  scope: readonly unknown[];
  demo: boolean;
  owner: string;
}) {
  const paths = scanWorkspacePaths(demo);
  const stateId = useId();
  const list = useScanListPages(transport, scope, demo);
  const canCreate = transport.capabilities.create || demo;
  const canList = transport.capabilities.list;
  const denied = list.error instanceof ScanAccessError;
  const snapshot = denied || !canList ? null : list.snapshot;
  const historyComplete = snapshot?.nextCursor === null && !list.pending && !list.error && !list.refreshError;
  const emptyHistory = snapshot?.scans.length === 0;
  const showEmptyHistory = emptyHistory && !list.pending && !list.error && !list.refreshError;
  const [retryingInitial, setRetryingInitial] = useState(false);
  const [bulletinDraft, setBulletinDraft] = useState<BulletinDraft | null>(null);
  const showInitialRetry = canList && !denied && !snapshot;
  const initialRetryPending = showInitialRetry && retryingInitial && list.pending;
  const heading = useRef<HTMLHeadingElement>(null);
  const reload = useRef<HTMLButtonElement>(null);
  const handoff = useRef<{ button: HTMLButtonElement; target: RefObject<HTMLElement | null> } | null>(null);

  useEffect(() => {
    if (retryingInitial && !initialRetryPending) setRetryingInitial(false);
  }, [initialRetryPending, retryingInitial]);

  // Check ownership before the DOM removes the button, not just whether focus ends up on the body.
  const trackRemoval = useCallback(
    (button: HTMLButtonElement | null, target: RefObject<HTMLElement | null>) => {
      if (!button) return;
      return () => {
        const doc = button.ownerDocument;
        if (doc.activeElement === button && doc.hasFocus()) handoff.current = { button, target };
      };
    },
    [],
  );
  const initialRetryRef = useCallback(
    (button: HTMLButtonElement | null) => trackRemoval(button, heading),
    [trackRemoval],
  );
  const paginationActionRef = useCallback(
    (button: HTMLButtonElement | null) => trackRemoval(button, reload),
    [trackRemoval],
  );

  useLayoutEffect(() => {
    const lost = handoff.current;
    handoff.current = null;
    if (!lost || lost.button.isConnected || denied || !canList) return;
    const doc = lost.button.ownerDocument;
    if (doc.activeElement === doc.body) (lost.target.current ?? heading.current)?.focus();
  });

  return (
    <ScanShell demo={demo} compact>
      <section aria-labelledby="scan-list" className="workbench-v2 workbench-v2--list scan-journey-list">
        <header className="workbench-v2__heading">
          <h1
            id="scan-list"
            ref={heading}
            tabIndex={-1}
            className="focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-(--wb-accent)"
          >
            Мои проверки
          </h1>
          <div className="workbench-v2__list-actions">
            {snapshot && snapshot.scans.length > 0 ? (
              <>
                <WorkbenchLink to={paths.compare}>
                  Сравнить проверки
                </WorkbenchLink>
                <WorkbenchLink to={paths.timeline}>
                  Хронология проверок
                </WorkbenchLink>
              </>
            ) : null}
            {canCreate ? (
              <Link className="workbench-v2__primary" to={paths.create}>
                Новая проверка <ArrowRight size={18} aria-hidden="true" />
              </Link>
            ) : null}
          </div>
        </header>
        {!demo && owner && canList && !denied ? (
          <ScanSbomWatchPanel owner={owner} scope={scope} transport={transport} />
        ) : null}
        <ScanListAnnouncement
          canAnnounce={canList && !denied}
          pending={list.pending}
          scanCount={snapshot?.scans.length}
          showEmptyHistory={showEmptyHistory}
        />
        {snapshot && (!emptyHistory || list.pending) ? (
          <ScanListSnapshot
            scanCount={snapshot.scans.length}
            pending={list.pending}
            refreshPending={list.refreshPending}
          />
        ) : null}
        {!canList ? <ScanListUnavailable /> : null}
        {list.error || initialRetryPending ? (
          <ScanListErrorNotice
            error={list.error}
            scanCount={snapshot?.scans.length}
            pending={list.pending}
            retry={
              showInitialRetry
                ? {
                    ref: initialRetryRef,
                    onActivate: () => {
                      // The request clears the error, but its retry button can stay mounted.
                      setRetryingInitial(true);
                      list.reload();
                    },
                  }
                : undefined
            }
          />
        ) : null}
        {list.pending && showInitialRetry ? <ScanListLoading retrying={initialRetryPending} /> : null}
        {showEmptyHistory ? <ScanListEmpty showCreateHint={canCreate && !demo} /> : null}
        {snapshot && owner && !list.error ? (
          <ScanFailureSummary scans={snapshot.scans} transport={transport} demo={demo} />
        ) : null}
        {!demo && snapshot ? (
          <ScanReleaseVerification
            scans={snapshot.scans}
            complete={historyComplete}
            transport={transport}
          />
        ) : null}
        {snapshot && owner ? (
          <>
            {demo ? <p>Для поиска пакетов в демо используется отдельный набор сохранённых SBOM.</p> : null}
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
        {snapshot && snapshot.scans.length > 0 ? (
          <ScanListRows scans={snapshot.scans} pending={list.pending} demo={demo} stateId={stateId} />
        ) : null}
        {snapshot ? (
          <ScanListPagination
            list={list}
            hasNextPage={snapshot.nextCursor !== null}
            actionRef={paginationActionRef}
            reloadRef={reload}
          />
        ) : null}
        {!demo ? (
          <p className="workbench-v2__footnote">
            Отчёт относится к проверенной сборке, не к будущим версиям. Отмена текущей проверки доступна на её
            странице.
          </p>
        ) : null}
      </section>
    </ScanShell>
  );
}
