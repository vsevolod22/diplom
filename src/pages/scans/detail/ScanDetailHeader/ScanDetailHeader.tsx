import { useId, useState, type MouseEvent, type ReactNode, type RefObject } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Box as BoxIcon } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';

import { scanWorkspacePaths } from '@/features/scans/navigation';
import { useHistoryReturnPath } from '@/features/scan-history';
import { repeatImageSelection } from '@/features/scan-create';
import { scanStatusQueryKey } from '@/features/scan-status';
import { useLiveScanSession } from '@/features/scans/liveScanContext';
import { isSameTabLinkClick } from '@/shared/ui/navigation/agreementNavigation';
import { scanImageTarget } from '@/features/scans/scanDisplay';
import { stateLabels } from '@/features/scans/scanStateLabels';
import { useSubmittedImageTag } from '@/features/scans/submittedImageTag';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';
import { useClickGuard } from '@/shared/hooks/useClickGuard';
import { Badge } from '@/shared/ui/feedback/Badge';
import { Skeleton } from '@/shared/ui/loading/Skeleton';

export function ScanDetailHeader({
  demo,
  title,
  headingRef,
  snapshot,
  stale,
  loadingReport,
  actions,
  children,
}: {
  demo: boolean;
  title: string;
  headingRef: RefObject<HTMLHeadingElement | null>;
  snapshot: ScanStatus | undefined;
  stale?: boolean;
  loadingReport: boolean;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const paths = scanWorkspacePaths(demo);
  const historyPath = useHistoryReturnPath(demo);
  const guard = useClickGuard();
  const repeat = !demo && !stale && snapshot && repeatImageSelection(snapshot);
  const repeatId = repeat ? snapshot.scanId : null;
  const destination = repeatId ? `${paths.create}?repeat=${encodeURIComponent(repeatId)}` : paths.create;
  const live = useLiveScanSession();
  const client = useQueryClient();
  const navigate = useNavigate();
  const [waiting, setWaiting] = useState(false);
  async function waitForStatus(event: MouseEvent<HTMLAnchorElement>) {
    if (!repeatId || !live || !isSameTabLinkClick(event)) {
      return;
    }

    const queryKey = scanStatusQueryKey(false, live.scope, repeatId);
    const query = client.getQueryCache().find({ queryKey, exact: true });

    // Leaving now would abort the status refresh after a cancellation conflict.
    if (!query?.state.isInvalidated || query.state.fetchStatus === 'idle' || !query.promise) {
      return;
    }

    event.preventDefault();

    if (waiting) {
      return;
    }

    const link = event.currentTarget;
    setWaiting(true);
    try {
      await query.promise;
      const current = client.getQueryState(queryKey);

      if (
        link.isConnected &&
        link.getAttribute('href') === destination &&
        current?.status === 'success' &&
        !current.isInvalidated
      ) {
        void navigate(destination, { state: { repeatImageScan: repeatId } });
      }
    } catch {
      // The report owns the status error and its retry action.
    } finally {
      setWaiting(false);
    }
  }

  const repeatDescription = useId();
  const tagged = useSubmittedImageTag(snapshot?.scanId, snapshot?.imageReference, demo);
  const target = snapshot?.imageReference ? scanImageTarget(snapshot.imageReference) : undefined;
  const digest = snapshot?.digest ?? target?.digest;

  return (
    <header className="report-v2__masthead">
      <div className="report-v2__topbar scan-journey-enter">
        <nav className="report-v2__breadcrumb" aria-label="Путь к отчёту">
          <Link to={historyPath}>
            <ArrowLeft size={16} aria-hidden="true" /> {demo ? 'Примеры проверок' : 'Мои проверки'}
          </Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{title === 'Ход проверки' ? title : 'Отчёт'}</span>
        </nav>
        <div className="report-v2__header-actions" onClickCapture={guard}>
          {actions}
          <Link
            className="report-v2__new-scan"
            to={destination}
            onClick={waitForStatus}
            aria-busy={waiting || undefined}
            aria-describedby={repeat ? repeatDescription : undefined}
            state={repeat ? { repeatImageScan: snapshot.scanId } : undefined}
          >
            {repeat ? (waiting ? 'Уточняем параметры…' : 'Повторить проверку…') : 'Новая проверка'}
          </Link>
          {repeat ? (
            <span id={repeatDescription} className="sr-only">
              Открыть форму с этой сборкой и набором проверок без запуска.
            </span>
          ) : null}
        </div>
      </div>
      <div className="scan-a1__lead scan-journey-enter">
        <div className="scan-a1__lead-copy">
          <h1
            id="scan-detail"
            ref={headingRef}
            tabIndex={-1}
            className="focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-(--a1-accent)"
          >
            {title}
          </h1>
          {demo ? <p className="text-sm">Учебный отчёт. Данные и время проверки смоделированы.</p> : null}
          {target ? (
            <p className="scan-a1__reference">
              <BoxIcon size={15} strokeWidth={1.8} aria-hidden="true" />
              <span>
                {tagged ?? target.image}
                {!demo && digest ? (
                  <>
                    {' '}
                    · <code title={digest}>{digest.slice(0, 19)}…</code>
                  </>
                ) : null}
              </span>
            </p>
          ) : loadingReport ? (
            <Skeleton className="h-4 w-40 max-w-full" />
          ) : null}
        </div>
        {children}
      </div>
    </header>
  );
}

const stateTone: Record<ScanStatus['state'], 'neutral' | 'info' | 'warning' | 'danger'> = {
  queued: 'neutral',
  running: 'info',
  cancelling: 'warning',
  completed: 'neutral',
  partial: 'warning',
  failed: 'danger',
  cancelled: 'neutral',
};

export function ScanDetailStatus({
  state,
  active,
  children,
}: {
  state: ScanStatus['state'];
  active: boolean;
  children: ReactNode;
}) {
  return (
    <div className="scan-a1__summary" data-terminal={!active}>
      <Badge tone={stateTone[state]}>{stateLabels[state]}</Badge>
      {children}
    </div>
  );
}
