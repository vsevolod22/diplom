import { useEffect, useMemo, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigationType, useParams } from 'react-router-dom';
import { useLiveScanSession, type LiveContext } from '@/features/scans/liveScanContext';
import '@/shared/ui/dialogs/scan-info-dialog.css';
import '@/features/scans/ui/ScanProgressPanel/scan-progress-timeline.css';
// Keep shared controls before the GitHub overrides when Vite preloads the route.
import '@/shared/ui/fields/scan-select.css';
import './scan-workbench-v2.css';
import './ScanSourceNavigation/scan-source-navigation.css';
import { ScanSourceNavigation } from './ScanSourceNavigation/ScanSourceNavigation';
import { requestBrowserSessionCheck } from '@/shared/api/auth/readBrowserSession';
import { createGitHubScanTransport, isGitHubScanId } from '@/shared/api/scans/githubScanTransport';
import { useClickGuard } from '@/shared/hooks/useClickGuard';
import { ScanShell } from '@/widgets/scan-shell';
import { GitHubScanDetail } from './github-scans/GitHubScanDetail/GitHubScanDetail';
import { GitHubScanDetailHeader } from './github-scans/GitHubScanDetailHeader/GitHubScanDetailHeader';
import { GitHubScanFormEntry } from './github-scans/GitHubScanFormEntry/GitHubScanFormEntry';
import { GitHubScanHistory } from './github-scans/GitHubScanHistory/GitHubScanHistory';
// Reuse the report header, summary and typography primitives of the image report.
import './scan-detail-a1.css';
import './github-scans.css';

export function GitHubScansPage() {
  const live = useLiveScanSession();

  return live ? <GitHubScanSession key={JSON.stringify(live.scope)} scope={live.scope} /> : null;
}

function GitHubScanSession({ scope }: { scope: LiveContext['scope'] }) {
  const { scanId } = useParams();
  const guard = useClickGuard();
  const { state } = useLocation();
  const navigationType = useNavigationType();
  const client = useQueryClient();
  const [, generation, subject] = scope;
  const transport = useMemo(
    () => createGitHubScanTransport({ generation, subject }, () => void requestBrowserSessionCheck(client)),
    [client, generation, subject],
  );
  const heading = useRef<HTMLHeadingElement>(null);
  const openedAfterLaunch = navigationType === 'PUSH' && state?.launchFocusGeneration === generation;

  useEffect(() => {
    if (!scanId || !openedAfterLaunch) {
      return;
    }

    // Let SiteLayout set its route focus before refining it to the check title.
    const frame = requestAnimationFrame(() => {
      const target = heading.current;

      if (!target || !transport.isCurrent()) {
        return;
      }

      const { activeElement, body } = target.ownerDocument;

      if (activeElement === body || activeElement === target.closest('#site-content')) {
        target.focus();
      }
    });

    return () => cancelAnimationFrame(frame);
  }, [scanId, openedAfterLaunch, transport]);

  return (
    <ScanShell demo={false} compact>
      <div
        onClickCapture={scanId ? undefined : guard}
        className={`workbench-v2 github-scans${scanId ? ' github-scans--detail report-v2' : ' github-scans--create'}`}
      >
        {scanId ? (
          isGitHubScanId(scanId) ? (
            <GitHubScanDetail
              key={scanId}
              scanId={scanId}
              scope={scope}
              transport={transport}
              headingRef={heading}
            />
          ) : (
            <GitHubScanDetailHeader title="Проверка недоступна" headingRef={heading} />
          )
        ) : (
          <>
            <header className="workbench-v2__heading">
              <h1 className="github-scans__title">Новая проверка</h1>
            </header>
            <ScanSourceNavigation source="github" />
            <GitHubScanFormEntry scope={scope} transport={transport} />
            <GitHubScanHistory scope={scope} transport={transport} />
          </>
        )}
      </div>
    </ScanShell>
  );
}
