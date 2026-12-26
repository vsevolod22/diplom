import { useId, useRef } from 'react';
import { shortScanId } from '@/features/scans/scanDisplay';
import { CopyReportText } from '@/shared/ui/actions/CopyReportText';
import { formatReleaseReviewText } from '../../model/formatReleaseReviewText';
import { createReleaseEvidence } from '../../model/createReleaseEvidence';
import { DownloadReleaseEvidence } from './DownloadReleaseEvidence/DownloadReleaseEvidence';
import { BulletinPackage } from './BulletinPackage/BulletinPackage';
import { ReleaseRules, Outcome } from './ReleaseRules/ReleaseRules';
import type { ReleaseSummaryData } from './releaseSummaryTypes';
import './scan-release-summary.css';

export function ScanReleaseSummary(props: ReleaseSummaryData & { canCopy?: () => boolean }) {
  const { decision, snapshots, reports, canCopy } = props;
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const reviewText = canCopy ? formatReleaseReviewText(props, window.location.origin) : null;
  const evidence = canCopy ? createReleaseEvidence({ decision, snapshots, reports }) : null;

  return (
    <section className="scan-compare__delta scan-release-summary" aria-labelledby={headingId}>
      <header className="scan-release-summary__line">
        <h2 id={headingId} ref={headingRef} tabIndex={-1}>
          Сводка проверки релиза
        </h2>
        <Outcome value={decision.outcome} />
      </header>
      <ReleaseRules decision={decision} reports={reports} />
      <p>
        Сводка: A · {shortScanId(snapshots[0].status.scanId)} → B · {shortScanId(snapshots[1].status.scanId)}
      </p>
      {reviewText !== null ? (
        <CopyReportText
          key={reviewText}
          label="Скопировать сводку проверки релиза"
          getText={() => (canCopy?.() ? reviewText : null)}
        />
      ) : null}
      <DownloadReleaseEvidence evidence={evidence} canCopy={canCopy} headingRef={headingRef} />
      <BulletinPackage {...props} />
    </section>
  );
}
