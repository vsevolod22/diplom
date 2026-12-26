import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { NavigateFunction } from 'react-router-dom';
import {
  getStatusSnapshotGuard,
  scanStatusQueryKey,
  statusQueryOptions,
  useScanStatusHints,
} from '@/features/scan-status';
import { useLiveScanSession, type LiveContext } from '@/features/scans/liveScanContext';
import { useFindingsVisit } from '@/features/scans/report/model/findingsVisit';
import { scanCheckSnapshot } from '@/features/scans/scanProgressPresentation';
import { useScoreEvidence } from '@/features/security-score/scoreEvidence';
import { fixtureScanTransport, unavailableScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { reportCoverage } from './scanDetailCoverage';
import { reportReadiness } from './scanDetailReadiness';
import { useCoverageFocus, useScoreDetails } from './useDetailFocus';
import { useDetailStatus } from './useDetailStatus';
import { useFindingsCategory } from './useFindingsCategory';
import { useReportSessionExpiry } from './useReportAccess';
import { useReportNavigation } from './useReportNavigation';
import { useScanCancellation } from './useScanCancellation';

export const unavailableScope = ['live-scans', 'unavailable'] as const;

export function detailTransport(demo: boolean, live: LiveContext | null) {
  return demo ? fixtureScanTransport : (live?.transport ?? unavailableScanTransport);
}

export function useScanDetail(demo: boolean, scanId: string, navigate: NavigateFunction) {
  const live = useLiveScanSession();
  const transport = detailTransport(demo, live);
  const enabled = !!scanId && (demo || transport.capabilities.list);
  const queryClient = useQueryClient();
  const scope = live?.scope ?? unavailableScope;
  const scanQueryKey = scanStatusQueryKey(demo, scope, scanId);
  const [snapshotGuard] = useState(() => getStatusSnapshotGuard(queryClient, scanQueryKey, scanId));
  const cancellation = useScanCancellation({
    queryClient,
    scanQueryKey,
    snapshotGuard,
    enabled,
    transport,
    scope,
  });
  const scan = useQuery(
    statusQueryOptions({ queryClient, scanQueryKey, scanId, transport, snapshotGuard, demo, enabled }),
  );
  const [reportSessionExpired, setReportSessionExpired] = useState(false);
  const snapshot = scan.data;
  const evidence = useScoreEvidence(snapshot);
  const score = useScoreDetails(snapshotGuard);
  const onReportSessionExpired = useReportSessionExpiry(
    { demo, live, queryClient, scanId, snapshot, snapshotGuard },
    setReportSessionExpired,
  );
  const status = useDetailStatus(
    { scan, scanId, enabled, snapshotGuard },
    cancellation,
    reportSessionExpired,
  );
  const { showSnapshot, reportStatus, staleSnapshot } = status;
  const checkSnapshot = reportStatus ? scanCheckSnapshot(reportStatus) : undefined;
  const vulnEntry = checkSnapshot?.entries.find((entry) => entry.check === 'vuln');
  const report = useQuery({
    queryKey: ['scan-results', 'fixture', scanId],
    queryFn: ({ signal }) => fixtureScanTransport.results(scanId, undefined, signal),
    enabled: demo && enabled && scan.isSuccess && scan.data.scanId === scanId,
    retry: false,
  });
  const readiness = reportReadiness(scan, status, demo, !!live);
  const { active, tabbedReport, showSummary, showChat } = readiness;

  useScanStatusHints({ demo, active, transport, queryClient, scanId, scope });
  useCoverageFocus(readiness);

  const reportData = demo && scan.isSuccess && report.isSuccess ? report.data : undefined;
  const coverage = reportCoverage({ demo, active, snapshot, checkSnapshot, reportData });
  const navigation = useReportNavigation({
    navigate,
    demo,
    live,
    queryClient,
    scanId,
    snapshot: scan.data,
    snapshotGuard,
    showSnapshot,
    staleSnapshot,
    tabbedReport,
    showSummary,
    showChat,
  });
  const { location, filter, changeFilter } = navigation;
  const visit = useFindingsVisit(scope, scanId, demo);
  const chooseCategory = useFindingsCategory({
    initialCategory: visit.initial?.category,
    location,
    navigate,
    demo,
    showSnapshot,
    staleSnapshot,
    filter,
    changeFilter,
  });

  // Both panels reset on any change to the full snapshot or its session.
  const snapshotKey = showSummary || showChat ? JSON.stringify([scope, reportStatus]) : null;

  function jumpToSummarySection(hash: string) {
    if (hash !== location.hash) {
      void navigate({ pathname: location.pathname, search: location.search, hash }, { replace: true });
    }
  }

  return {
    scan,
    live,
    enabled,
    status,
    readiness,
    evidence,
    transport,
    scope,
    onReportSessionExpired,
    panels: reportStatus
      ? {
          demo,
          scanId,
          scope,
          transport,
          reportStatus,
          staleSnapshot,
          snapshotGuard,
          readiness,
          navigation,
          onReportSessionExpired,
          focus: status.focus,
          cancellation,
          score,
          counts: evidence.counts,
          checkSnapshot,
          vulnEntry,
          coverage,
          visit,
          chooseCategory,
          snapshotKey,
          jumpToSummarySection,
        }
      : null,
  };
}
