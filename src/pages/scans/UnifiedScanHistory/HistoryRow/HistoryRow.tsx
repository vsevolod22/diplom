import { Box, ChevronRight, GitCommitHorizontal } from 'lucide-react';
import type { MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import { formatScanTime, shortScanId } from '@/features/scans/scanDisplay';
import { stateLabels } from '@/features/scans/scanStateLabels';
import { useSubmittedImageTag } from '@/features/scans/submittedImageTag';
import { ScanFavoriteButton, scanFavoriteKind } from '@/features/scan-favorites';
import type { ScanHistoryRow } from '@/shared/api/scans/scanHistoryTransport';
import { Badge } from '@/shared/ui/feedback/Badge';
import { presentHistoryRow, SOURCE_LABELS } from '../historyPresentation';

const STATE_TONES = {
  queued: 'neutral',
  running: 'info',
  completed: 'neutral',
  partial: 'warning',
  failed: 'danger',
  cancelled: 'neutral',
} as const;

export function HistoryRow({
  scan,
  repeatedCommit,
  rememberRow,
}: {
  scan: ScanHistoryRow;
  repeatedCommit: boolean;
  rememberRow: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  const github = scan.source === 'github';
  const Icon = github ? GitCommitHorizontal : Box;
  const submitted = useSubmittedImageTag(scan.scanId, github ? undefined : scan.target, false);
  const { action, target, fullTarget, identifier, digest, title, to } = presentHistoryRow(scan, submitted);

  return (
    <li className="scan-record-item">
      <Link
        id={`history-row-${scan.scanId}`}
        onClick={rememberRow}
        className="workbench-v2__record"
        to={to}
        title={title}
      >
        <span className="sr-only">{action}: </span>
        <div className="workbench-v2__target">
          <span className="workbench-v2__image-icon">
            <Icon size={21} aria-hidden="true" />
          </span>
          <h2>{target}</h2>
        </div>
        <div className="workbench-v2__state" data-state={scan.state}>
          <Badge tone={STATE_TONES[scan.state]}>{stateLabels[scan.state]}</Badge>
        </div>
        <p className="workbench-v2__metadata scan-history__metadata">
          <span>{SOURCE_LABELS[scan.source]}</span>{' '}
          {digest ? (
            <code title={digest} aria-hidden="true">
              {digest.slice(0, 19)}…
            </code>
          ) : null}{' '}
          {scan.createdAt ? (
            <time dateTime={scan.createdAt}>{formatScanTime(scan.createdAt)}</time>
          ) : (
            <span>Дата неизвестна</span>
          )}{' '}
          {repeatedCommit ? <span>Несколько запусков этого коммита</span> : null}
          <span title={scan.scanId} aria-hidden="true">
            ID {shortScanId(scan.scanId)}
          </span>
        </p>
        <span className="sr-only">
          {identifier ? `${identifier}, ` : ''}ID {scan.scanId}
        </span>
        <span className="workbench-v2__open" aria-hidden="true">
          <ChevronRight size={19} />
        </span>
      </Link>
      <ScanFavoriteButton
        scanId={scan.scanId}
        kind={scanFavoriteKind(scan.source)}
        demo={false}
        label={fullTarget}
      />
    </li>
  );
}
