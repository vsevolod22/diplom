import { useCallback, useRef, useState, type Ref } from 'react';
import { hashKey, useQueryClient } from '@tanstack/react-query';
import type { ScanChatWidgetControl } from '@/features/report-chat';
import { prepareGitHubReport, ReportPdfButton } from '@/features/report-pdf';
import { subscribeScanSession } from '@/shared/api/auth/scanSession';
import type { GitHubScan } from '@/shared/api/scans/githubScanTransport';
import {
  GitHubSourceReportView,
  type GitHubReportVisit,
  type FindingReveal,
} from '../../GitHubSourceReportView/GitHubSourceReportView';
import { GitHubLunaAnalysis } from '../../GitHubLunaAnalysis/GitHubLunaAnalysis';
import { GitHubReportChat } from '../../GitHubReportChat/GitHubReportChat';
import { GitHubScanDetailHeader } from '../GitHubScanDetailHeader/GitHubScanDetailHeader';
import { GitHubScanStatus } from '../GitHubScanStatus/GitHubScanStatus';
import { useGitHubScanDetail, type GitHubScanDetailProps } from '../useGitHubScanDetail';

type Props = GitHubScanDetailProps & { headingRef: Ref<HTMLHeadingElement> };

export function GitHubScanDetail(props: Props) {
  const { scope, transport, scanId, headingRef } = props;
  const client = useQueryClient();
  const [revealFinding, setRevealFinding] = useState<FindingReveal | null>(null);
  const chatWidget = useRef<ScanChatWidgetControl>(null);
  const { panel, visitKey, queryKey, refetch } = useGitHubScanDetail(client, props);
  const { scan, pending } = panel.snapshot;
  const { title, hasFindings } = panel.view;
  const rememberVisit = useCallback(
    (visit: GitHubReportVisit) => {
      if (transport.isCurrent()) {
        client.setQueryData(visitKey, visit);
      }
    },
    [client, visitKey, transport],
  );
  const queryHash = hashKey(queryKey);
  const subscribePdf = useCallback(
    (notify: () => void) => {
      // Refetch, invalidation and removal must abort export even when the data reference is reused.
      const unsubscribeCache = client.getQueryCache().subscribe(({ query }) => {
        if (query.queryHash === queryHash) {
          notify();
        }
      });
      const unsubscribeSession = subscribeScanSession(notify);

      return () => {
        unsubscribeCache();
        unsubscribeSession();
      };
    },
    [client, queryHash],
  );

  function pdfAction(saved: GitHubScan) {
    return (
      <ReportPdfButton
        key={JSON.stringify(queryKey)}
        prepare={() => prepareGitHubReport(saved)}
        isCurrent={() => {
          const current = client.getQueryState<GitHubScan>(queryKey);

          return (
            transport.isCurrent() &&
            current?.data === saved &&
            current.status === 'success' &&
            current.fetchStatus === 'idle' &&
            !current.isInvalidated
          );
        }}
        subscribe={subscribePdf}
        confirm={async (signal) => {
          const latest = await transport.get(scanId, signal);

          if (JSON.stringify(latest) !== JSON.stringify(saved)) {
            // Rebind retry to a fresh validated snapshot instead of the stale proof.
            void refetch({ cancelRefetch: false });
            throw new Error('The saved scan changed');
          }
        }}
      />
    );
  }

  return (
    <>
      <GitHubScanDetailHeader title={title} headingRef={headingRef} commitUrl={scan?.commitUrl} />
      <GitHubScanStatus panel={panel} />
      {!pending && scan?.report ? (
        <>
          <GitHubReportChat controlRef={chatWidget} scan={scan} report={scan.report} />
          <GitHubSourceReportView
            report={scan.report}
            revealFinding={revealFinding}
            initialVisit={client.getQueryData<GitHubReportVisit>(visitKey)}
            onVisitChange={rememberVisit}
            pdfAction={pdfAction(scan)}
          />
          {hasFindings ? (
            <GitHubLunaAnalysis
              scanId={scan.scanId}
              report={scan.report}
              scope={scope}
              transport={transport}
              onShowFinding={(index, check) => setRevealFinding({ index, check })}
              onDiscussFinding={(opener, question) => chatWidget.current?.open(opener, question)}
            />
          ) : null}
        </>
      ) : null}
    </>
  );
}
