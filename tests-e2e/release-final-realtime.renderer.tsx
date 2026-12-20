import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { LiveScanSession } from '../src/features/scans/ui/LiveScanSession/LiveScanSession';
import { ScanCreatePage } from '../src/pages/scans/ScanCreatePage';
import { ScanDetailPage } from '../src/pages/scans/ScanDetailPage';
import { scanSession } from '../src/shared/api/auth/scanSession';

// Test-owned composition only: the session, form, detail and HTTP/SSE transport are production code.
const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
function LocationProbe() {
  const location = useLocation();

  return <output aria-label="Realtime test route">{location.pathname}</output>;
}

const entry = new URLSearchParams(window.location.search).get('entry') ?? '/scans/new';
const root = createRoot(document.getElementById('root')!);
root.render(
  <QueryClientProvider client={client}>
    <MemoryRouter initialEntries={[entry]}>
      <LocationProbe />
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
  releaseFinalRealtime: {
    session: () => ({ ...scanSession() }),
    dispose: () => {
      root.unmount();
      client.clear();
    },
  },
});
