import type { ReactNode, RefObject } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';

import { scanWorkspacePaths } from '@/features/scans/navigation';
import { stateLabels } from '@/features/scans/scanStateLabels';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';
import { Badge } from '@/shared/ui/feedback/Badge';
import { Skeleton } from '@/shared/ui/loading/Skeleton';

export function ScanDetailHeader({
  demo,
  title,
  headingRef,
  snapshot,
  loadingReport,
  children,
}: {
  demo: boolean;
  title: string;
  headingRef: RefObject<HTMLHeadingElement | null>;
  snapshot: ScanStatus | undefined;
  loadingReport: boolean;
  children: ReactNode;
}) {
  const paths = scanWorkspacePaths(demo);
  return (
    <>
      <div className="report-v2__topbar scan-journey-enter">
        <nav className="report-v2__breadcrumb" aria-label="Путь к отчёту">
          <Link to={paths.list}>
            <ArrowLeft size={17} aria-hidden="true" /> Мои проверки
          </Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">Отчёт</span>
        </nav>
        <Link className="report-v2__new-scan" to={paths.create}>
          Новая проверка
        </Link>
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
          <p className="scan-a1__reference">
            {snapshot
              ? (snapshot.imageReference?.split('@')[0] ?? 'Образ не указан сервером')
              : loadingReport
                ? <Skeleton className="h-4 w-40 max-w-full" />
                : 'Образ не подтверждён'}
          </p>
        </div>
        {children}
      </div>
    </>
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
  realtimeLabel,
  children,
}: {
  state: ScanStatus['state'];
  active: boolean;
  realtimeLabel: string | undefined;
  children: ReactNode;
}) {
  return (
    <div className="scan-a1__summary" data-terminal={!active}>
      <Badge tone={stateTone[state]}>{stateLabels[state]}</Badge>
      {children}
      {realtimeLabel !== undefined ? (
        <span className="sr-only" role="status" aria-label="Состояние realtime">
          {realtimeLabel}
        </span>
      ) : null}
    </div>
  );
}
