import { Box, ChevronRight } from 'lucide-react';
import type { RefCallback } from 'react';
import { Link } from 'react-router-dom';
import { ScanFavoriteButton } from '@/features/scan-favorites';
import { isActiveScanState } from '@/features/scan-status/state';
import { scanExecutionLabel } from '@/features/scans/scanProgressPresentation';
import { stateLabels } from '@/features/scans/scanStateLabels';
import type { ScanSummary } from '@/shared/api/scans/scanTransport';
import { Badge } from '@/shared/ui/feedback/Badge';
import './scan-records.css';

const stateTone: Record<ScanSummary['state'], 'neutral' | 'info' | 'warning' | 'danger'> = {
  queued: 'neutral',
  running: 'info',
  cancelling: 'warning',
  completed: 'neutral',
  partial: 'warning',
  failed: 'danger',
  cancelled: 'neutral',
};
const dateFormat = new Intl.DateTimeFormat('ru', { dateStyle: 'medium', timeStyle: 'short' });

export function ScanListRows({
  scans,
  pending,
  demo,
  stateId,
  rowRef,
}: {
  scans: readonly ScanSummary[];
  pending: boolean;
  demo: boolean;
  stateId: string;
  rowRef: RefCallback<HTMLLIElement>;
}) {
  return (
    <div className="workbench-v2__history scan-records" aria-busy={pending}>
      <div className="workbench-v2__columns" aria-hidden="true">
        <span>Образ</span>
        <span>Состояние</span>
      </div>
      <ol className="workbench-v2__records">
        {scans.map((scan) => (
          <ScanListRow key={scan.scanId} scan={scan} demo={demo} stateId={stateId} rowRef={rowRef} />
        ))}
      </ol>
    </div>
  );
}

function ScanListRow({
  scan,
  demo,
  stateId,
  rowRef,
}: {
  scan: ScanSummary;
  demo: boolean;
  stateId: string;
  rowRef: RefCallback<HTMLLIElement>;
}) {
  const active = isActiveScanState(scan.state);
  const action = active ? 'Ход проверки' : 'Открыть отчёт';
  const phaseInBadge = scan.state === 'queued' || scan.state === 'cancelling';
  const id = encodeURIComponent(scan.scanId);
  return (
    <li ref={rowRef} className="scan-record-item">
      <Link
        className="workbench-v2__record"
        to={`${demo ? '/demo' : ''}/scans/${id}`}
        aria-label={`${action}: ${scan.targetLabel}, ID ${scan.scanId}`}
        aria-describedby={`${stateId}-${id}`}
      >
        <div className="workbench-v2__target">
          <span className="workbench-v2__image-icon">
            <Box size={21} aria-hidden="true" />
          </span>
          <h2>{scan.targetLabel.replace(/@sha256:[a-f0-9]{64}/g, ' · точная сборка')}</h2>
        </div>
        <div className="workbench-v2__state" data-state={scan.state} id={`${stateId}-${id}`}>
          <Badge
            tone={stateTone[scan.state]}
            className={phaseInBadge ? 'workbench-v2__state-detail' : undefined}
          >
            {phaseInBadge ? scanExecutionLabel(scan) : stateLabels[scan.state]}
          </Badge>
          {scan.state === 'running' ? (
            <span className="workbench-v2__state-detail">{scanExecutionLabel(scan)}</span>
          ) : scan.state === 'partial' ? (
            <span className="workbench-v2__state-detail">Есть непроверенные области</span>
          ) : null}
        </div>
        <p className="workbench-v2__metadata">
          <span title={scan.scanId}>
            {'ID'}{' '}
            {scan.scanId.length > 16 ? `${scan.scanId.slice(0, 8)}…${scan.scanId.slice(-4)}` : scan.scanId}
          </span>
          {scan.digest ? <span title={scan.digest}>{scan.digest.slice(0, 19)}…</span> : null}
          {scan.createdAt ? (
            <time dateTime={scan.createdAt}>{dateFormat.format(new Date(scan.createdAt))}</time>
          ) : null}
        </p>
        <span className="workbench-v2__open" aria-hidden="true">
          <ChevronRight size={19} />
        </span>
      </Link>
      <ScanFavoriteButton
        scanId={scan.scanId}
        kind="docker"
        demo={demo}
        label={scan.targetLabel}
      />
    </li>
  );
}
