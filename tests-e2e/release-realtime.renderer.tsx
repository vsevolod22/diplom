import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { LiveScanSession } from '../src/features/scans/ui/LiveScanSession/LiveScanSession';
import { ScanCreatePage } from '../src/pages/scans/ScanCreatePage';
import { ScanDetailPage } from '../src/pages/scans/ScanDetailPage';
import { scanSession } from '../src/shared/api/auth/scanSession';

// Only composition and observation are test-owned; no session/transport implementation is replaced.
const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
const root = createRoot(document.getElementById('root')!);
const entry = new URLSearchParams(location.search).get('entry') ?? '/scans/new';
root.render(
  <QueryClientProvider client={client}>
    <MemoryRouter initialEntries={[entry]}>
      <LiveScanSession>
        <Routes>
          <Route path="/scans/new" element={<ScanCreatePage />} />
          <Route path="/scans/:scanId" element={<ScanDetailPage />} />
        </Routes>
      </LiveScanSession>
    </MemoryRouter>
  </QueryClientProvider>,
);
Object.assign(window, {
  releaseRealtime: {
    session: () => ({ ...scanSession() }),
    dispose: () => {
      root.unmount();
      client.clear();
    },
  },
});
