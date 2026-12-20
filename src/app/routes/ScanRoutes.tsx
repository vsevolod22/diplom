import { lazy, Suspense } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { readScanHistoryTab, type ScanHistoryTab } from '@/features/scans/navigation';
import { AgreementRoute } from '@/app/agreement/AgreementRoute';
import { LiveScanSession } from '@/features/scans/ui/LiveScanSession/LiveScanSession';
import { PasswordResetPage } from '@/pages/auth/PasswordResetPage';
import { Button } from '@/shared/ui/actions/Button';
import { SiteLayout } from '../../widgets/layout/SiteLayout';
import { RouteErrorBoundary } from './RouteErrorBoundary';
import { NotFoundPage } from './NotFoundPage';
import { RouteLoading, RouteLoadingProvider } from '../../shared/ui/loading/RouteLoading';
import { ScanCreateLoading } from '../../shared/ui/loading/ScanCreateLoading';
import { WorkspacePanelLoading, WorkspaceShellLoading } from '../../shared/ui/loading/WorkspaceLoading';
import { ScanShell } from '../../widgets/scan-shell';
const HomePage = lazy(() => import('@/pages/home/HomePage').then((module) => ({ default: module.HomePage })));
const DemoAuthPage = lazy(() =>
  import('@/pages/auth/DemoAuthPage').then((module) => ({ default: module.DemoAuthPage })),
);

const ScanListPage = lazy(() =>
  import('@/pages/scans/ScanListPage').then((module) => ({ default: module.ScanListPage })),
);
const ScanHistoryWorkspace = lazy(() =>
  import('@/pages/scans/ScanHistoryWorkspace/ScanHistoryWorkspace').then((module) => ({
    default: module.ScanHistoryWorkspace,
  })),
);
const ScanCreatePage = lazy(() =>
  import('@/pages/scans/ScanCreatePage').then((module) => ({ default: module.ScanCreatePage })),
);
const ArchivePage = lazy(() => import('@/pages/scans/archive/ArchivePage/ArchivePage'));
const GitHubScansPage = lazy(() =>
  import('@/pages/scans/GitHubScansPage').then((module) => ({ default: module.GitHubScansPage })),
);
const GitHubComparePage = lazy(() =>
  import('@/pages/scans/GitHubComparePage').then((module) => ({ default: module.GitHubComparePage })),
);
const ScanComparePage = lazy(() =>
  import('@/pages/scans/ScanComparePage').then((module) => ({ default: module.ScanComparePage })),
);
const ScanTimelinePage = lazy(() =>
  import('@/pages/scans/ScanTimelinePage').then((module) => ({ default: module.ScanTimelinePage })),
);
const ScanDetailPage = lazy(() =>
  import('@/pages/scans/ScanDetailPage').then((module) => ({ default: module.ScanDetailPage })),
);

function RouteFallback() {
  const { pathname } = useLocation();
  const path = pathname.replace(/\/+$/, '').toLowerCase();
  const demo = path.startsWith('/demo/');
  const root = demo ? '/demo/scans' : '/scans';

  if (path !== root && !path.startsWith(`${root}/`)) {
    return <RouteLoading />;
  }

  const creating = path === `${root}/new`;

  return (
    <ScanShell demo={demo} compact>
      {creating ? (
        <ScanCreateLoading demo={demo} />
      ) : (
        <WorkspaceShellLoading demo={demo} history={path === root} />
      )}
    </ScanShell>
  );
}

function LiveScanCreateLoading() {
  return (
    <ScanShell demo={false} compact>
      <ScanCreateLoading />
    </ScanShell>
  );
}

function WorkspaceOutlet({ tab }: { tab: ScanHistoryTab }) {
  return (
    <ScanHistoryWorkspace activeTab={tab}>
      <RouteErrorBoundary
        key={tab}
        fallback={
          <div className="scan-history-workspace__placeholder">
            <p>Раздел не загрузился.</p>
            <Button type="button" variant="secondary" onClick={() => window.location.reload()}>
              Обновить страницу
            </Button>
          </div>
        }
      >
        <Suspense fallback={<WorkspacePanelLoading />}>
          <Outlet />
        </Suspense>
      </RouteErrorBoundary>
    </ScanHistoryWorkspace>
  );
}

export function ScanRoutes() {
  const { pathname, search } = useLocation();
  const githubEnabled = import.meta.env.VITE_GITHUB_SCAN_ENABLED === 'true';
  const tab = githubEnabled ? readScanHistoryTab(pathname, search) : null;
  const routeKey = tab ? 'scan-history-workspace' : pathname;

  return (
    <SiteLayout focusKey={routeKey}>
      <RouteErrorBoundary key={routeKey}>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/agreement" element={<AgreementRoute />} />
            <Route path="/register" element={<DemoAuthPage mode="register" />} />
            <Route path="/login" element={<DemoAuthPage mode="login" />} />
            <Route path="/account" element={<DemoAuthPage mode="account" />} />
            <Route path="/forgot-password" element={<PasswordResetPage key="request" mode="request" />} />
            <Route path="/reset-password" element={<PasswordResetPage key="confirm" mode="confirm" />} />
            <Route
              element={
                <LiveScanSession>
                  {githubEnabled ? <WorkspaceOutlet tab={tab ?? 'history'} /> : <Outlet />}
                </LiveScanSession>
              }
            >
              <Route path="/scans" element={<ScanListPage embedded={githubEnabled} />} />
              <Route path="/scans/compare" element={<ScanComparePage embedded={githubEnabled} />} />
              <Route path="/scans/timeline" element={<ScanTimelinePage embedded={githubEnabled} />} />
              {githubEnabled ? (
                <Route path="/scans/github/compare" element={<GitHubComparePage embedded />} />
              ) : null}
            </Route>
            <Route
              path="/scans/new"
              element={
                <RouteLoadingProvider fallback={<LiveScanCreateLoading />}>
                  <LiveScanSession>
                    <ScanCreatePage />
                  </LiveScanSession>
                </RouteLoadingProvider>
              }
            />
            {!githubEnabled ? <Route path="/scans/github/compare" element={<NotFoundPage />} /> : null}
            <Route
              path="/scans/archive/:scanId?"
              element={
                <LiveScanSession>
                  <ArchivePage />
                </LiveScanSession>
              }
            />
            <Route
              path="/scans/github/:scanId?"
              element={
                githubEnabled ? (
                  <LiveScanSession>
                    <GitHubScansPage />
                  </LiveScanSession>
                ) : (
                  <NotFoundPage />
                )
              }
            />
            <Route
              path="/scans/:scanId"
              element={
                <LiveScanSession>
                  <ScanDetailPage />
                </LiveScanSession>
              }
            />
            <Route path="/demo" element={<Navigate to="/demo/scans" replace />} />
            <Route path="/demo/scans" element={<ScanListPage demo />} />
            <Route path="/demo/scans/new" element={<ScanCreatePage demo />} />
            <Route path="/demo/scans/compare" element={<ScanComparePage demo />} />
            <Route path="/demo/scans/timeline" element={<ScanTimelinePage demo />} />
            <Route path="/demo/scans/:scanId" element={<ScanDetailPage demo />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </RouteErrorBoundary>
    </SiteLayout>
  );
}
