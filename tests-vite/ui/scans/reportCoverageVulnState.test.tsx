import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { ReportCoverage } from '@/features/scans/report/ui/ReportCoverage/ReportCoverage';
import { scanCheckLabels, scanCheckSnapshot } from '@/features/scans/scanProgressPresentation';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';
import { completeSecurityScan } from './securityScoreFixture';

afterEach(cleanup);

function renderCoverage({ active, pendingPublication }: { active: boolean; pendingPublication: boolean }) {
  const base = completeSecurityScan();
  const vuln = {
    check: 'vuln' as const,
    coverage: 'image' as const,
    outcome: 'checked' as const,
    findingCount: 0,
  };
  const status = {
    ...base,
    checks: ['vuln'],
    perCheck: { vuln },
  } as unknown as ScanStatus;
  const vulnEntry = scanCheckSnapshot(status).entries.find((entry) => entry.check === 'vuln');
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <ReportCoverage
        status={status}
        coverage={[{ check: scanCheckLabels.vuln, status: 'checked', pendingPublication }]}
        pendingChecks={[]}
        vulnEntry={vulnEntry}
        active={active}
        open
        visible
        scope={[]}
        demo
        isSnapshotVerified={() => false}
        onOpenChange={() => {}}
      />
    </QueryClientProvider>,
  );
  client.clear();
}

it('does not claim incomplete coverage while detailed coverage is still pending publication', () => {
  renderCoverage({ active: true, pendingPublication: true });
  const list = screen.getByRole('list', { name: 'Исходы проверок' });
  const tile = within(list).getByRole('listitem');
  expect(tile).toHaveAttribute('data-vuln-coverage', 'pending');
  expect(tile.querySelector('.scan-a1__coverage-status')).toHaveTextContent(/^Выполнено$/);
  expect(tile).not.toHaveTextContent('охват неполный');
  expect(tile).not.toHaveTextContent('не подтверждено');
  expect(tile).not.toHaveTextContent('после публикации отчёта');
});

it('does not claim incomplete coverage for an active scan without detailed coverage data', () => {
  renderCoverage({ active: true, pendingPublication: false });
  const tile = within(screen.getByRole('list', { name: 'Исходы проверок' })).getByRole('listitem');
  expect(tile).toHaveAttribute('data-vuln-coverage', 'pending');
  expect(tile.querySelector('.scan-a1__coverage-status')).toHaveTextContent(/^Выполнено$/);
  expect(tile).not.toHaveTextContent('охват неполный');
  expect(tile).not.toHaveTextContent('не подтверждено');
});
