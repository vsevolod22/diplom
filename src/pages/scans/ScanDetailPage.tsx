import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { renderScanReportBody } from './detail/ScanReportBody/ScanReportBody';
import { ScoreEvidenceContext } from '@/features/security-score/scoreEvidence';
import { usePdfEvidenceNavigation } from '@/features/report-pdf';
import { ScanShell } from '@/widgets/scan-shell';
import { useLiveScanSession } from '@/features/scans/liveScanContext';
import { ScanStatusAnnouncement } from '@/features/scans/ui/ScanStatusAnnouncement/ScanStatusAnnouncement';
import { Alert } from '@/shared/ui/feedback/Alert';
import { TextLoadingSkeleton } from '@/shared/ui/loading/TextLoadingSkeleton';
import { ScanReportEvidencePage } from './detail/ScanReportEvidencePage/ScanReportEvidencePage';
import { ScanSbomWatchToggle } from '@/features/scan-sbom-watch';
import { renderScanStatusHeader } from './detail/ScanStatusHeader/ScanStatusHeader';
import { detailTransport, unavailableScope, useScanDetail } from './detail/useScanDetail';
import { useHomeEntryScroll } from './useHomeEntryScroll';
import { parseScanReportEvidence } from '@/features/saved-report/evidence';
import './scan-detail-a1.css';
import '@/features/scans/scan-journey-motion.css';

export function ScanDetailPage({ demo = false }: { demo?: boolean }) {
  useHomeEntryScroll();
  const { scanId = '' } = useParams();
  const live = useLiveScanSession();
  const { hash } = useLocation();
  const evidence = parseScanReportEvidence(hash);
  const pageKey = JSON.stringify([demo, live?.scope, scanId]);

  if (evidence !== undefined) {
    return (
      <ScanReportEvidencePage
        key={JSON.stringify([pageKey, evidence])}
        demo={demo}
        scanId={scanId}
        evidence={evidence}
        transport={detailTransport(demo, live)}
        scope={demo ? ['fixture'] : (live?.scope ?? unavailableScope)}
      />
    );
  }

  // Remount all page state before requesting a different route, subject or session.
  return <ScanDetailContent key={pageKey} demo={demo} />;
}

function ScanDetailContent({ demo }: { demo: boolean }) {
  const { scanId = '' } = useParams();
  // Keep the router's layout effect ahead of the status retry focus effect.
  const navigate = useNavigate();
  const pdfNavigation = usePdfEvidenceNavigation();
  const {
    scan,
    live,
    enabled,
    status,
    readiness,
    evidence,
    transport,
    scope,
    onReportSessionExpired,
    panels,
  } = useScanDetail(demo, scanId, navigate);
  const { reportStatus, staleSnapshot, loadingReport } = status;

  return (
    <ScoreEvidenceContext.Provider value={evidence.capture}>
      <ScanShell demo={demo} compact>
        <section
          className="scan-a1-detail report-v2"
          aria-labelledby="scan-detail"
          onClickCapture={pdfNavigation.onClickCapture}
        >
          {pdfNavigation.dialog}
          {renderScanStatusHeader(demo, status, readiness, {
            transport,
            scope,
            onAccessLost: onReportSessionExpired,
            requestRef: pdfNavigation.requestRef,
          })}
          {reportStatus && !staleSnapshot ? (
            <ScanStatusAnnouncement key={JSON.stringify([demo, scope, scanId])} scan={reportStatus} />
          ) : null}
          {!enabled ? (
            <Alert tone="neutral">
              <Link to="/login" className="font-bold underline">
                Войдите, чтобы открыть отчёт
              </Link>
              .
            </Alert>
          ) : null}
          {loadingReport ? (
            <>
              <p role="status" className="sr-only">
                Загружаем отчёт…
              </p>
              <div className="scan-a1__panel grid gap-4" data-report-loading="">
                <TextLoadingSkeleton />
              </div>
            </>
          ) : null}
          {!demo && live?.scope[2] && reportStatus && !staleSnapshot && scan.isFetchedAfterMount ? (
            <ScanSbomWatchToggle owner={live.scope[2]} status={reportStatus} />
          ) : null}
          {panels ? renderScanReportBody(panels) : null}
        </section>
      </ScanShell>
    </ScoreEvidenceContext.Provider>
  );
}
