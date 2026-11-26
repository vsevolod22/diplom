import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { LiveScanContext, type LiveContext } from '@/features/scans/liveScanContext';
import { ScanComparePage } from '@/pages/scans/ScanComparePage';
import { fixtureScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { ScanNotFoundError } from '@/shared/api/scans/httpScanTransport';
import { compareDemoIds, compareDemoStatus } from '@/shared/api/scans/scanComparisonFixture';

const a = '00000000-0000-4000-8000-0000000000a1';
const b = '00000000-0000-4000-8000-0000000000b1';
const demo = (id: string) => (id === a ? compareDemoIds.a : compareDemoIds.b);
afterEach(cleanup);

it('hides prior passports immediately on owner switch and reads the pair with the new owner', async () => {
  const transport: LiveContext['transport'] = {
    ...fixtureScanTransport,
    kind: 'live',
    async listPage() {
      return { scans: [], nextCursor: null };
    },
    async get(id) {
      return { ...compareDemoStatus(demo(id)), scanId: id };
    },
    vuln(id, ...args) {
      return fixtureScanTransport.vuln(demo(id), ...args);
    },
    sbom(id, ...args) {
      return fixtureScanTransport.sbom(demo(id), ...args);
    },
  };
  const foreign = vi.fn(async () => {
    throw new ScanNotFoundError();
  });
  const client = new QueryClient();
  const tree = (value: LiveContext) => (
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/scans/compare?a=${a}&b=${b}`]}>
        <LiveScanContext.Provider value={value}>
          <ScanComparePage />
        </LiveScanContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>
  );
  const result = render(tree({ scope: ['live-scans', 1, 'owner-a'], transport }));
  await screen.findByRole('heading', { name: 'Сборки A → B' });
  result.rerender(tree({ scope: ['live-scans', 2, 'owner-b'], transport: { ...transport, get: foreign } }));
  expect(screen.queryByRole('region', { name: 'Паспорт A' })).toBeNull();
  await screen.findByText('Пара недоступна. Выберите две проверки из своей истории.');
  expect(foreign).toHaveBeenCalledTimes(2);
});
