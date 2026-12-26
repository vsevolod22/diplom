import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it } from 'vitest';
import { ArchiveResults } from '@/pages/scans/archive/ArchiveResults/ArchiveResults';
import { safeAuthReturnTo } from '@/shared/api/auth/authReturnTo';
import type { ArchiveReport } from '@/shared/api/scans/archiveTransport';
import { checkIds } from '../../../server/api/src/archive/contract';
import { archiveJobSchema } from '../../../server/api/src/archive/public-contract';

afterEach(cleanup);

const identity = {
  scanId: '6885c430-709b-4383-802a-ad7874fbcba1',
  imageReference: 'local/test:1',
  createdAt: '2026-12-01T10:00:00.000Z',
};
const report: ArchiveReport = {
  ...identity,
  imageId: `sha256:${'a'.repeat(64)}`,
  platform: 'linux/arm64',
  archiveBytes: 4096,
  layers: [{ size: 1024, files: 1, wastedBytes: 0 }],
  packages: [{ name: 'busybox', version: '1.37.0', type: 'apk' }],
  checks: checkIds.map((id) => {
    if (id === 'trivy') {
      return {
        id,
        state: 'partial',
        summary: 'Поддержка ОС завершена.',
        findings: [{ severity: 'high', title: 'Уязвимость пакета', detail: 'busybox · 1.37.0' }],
      };
    }

    return { id, state: 'unavailable', summary: 'Нет данных.', findings: [] };
  }),
};

it('keeps findings from partial checks, discloses details and searches the inventory', async () => {
  const user = userEvent.setup();
  render(<ArchiveResults report={report} />);
  expect(screen.getByText('Cosign')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'С замечаниями · 1' }));
  expect(screen.queryByText('Cosign')).not.toBeInTheDocument();
  await user.click(screen.getByText('Trivy'));
  expect(await screen.findByText('Поддержка ОС завершена.')).toBeVisible();
  expect(screen.getByText('busybox · 1.37.0')).toBeVisible();
  await user.click(screen.getByText('Пакеты · 1'));
  const search = screen.getByLabelText('Поиск по пакетам');
  await user.type(search, 'missing');
  expect(screen.getByText('Совпадений нет.')).toBeVisible();
  await user.clear(search);
  await user.type(search, '1.37');
  expect(screen.getByText('busybox')).toBeVisible();
});

it('pages saved vulnerabilities and resets the page on severity changes and search', async () => {
  const user = userEvent.setup();
  const checks = report.checks.map((check) =>
    check.id !== 'grype'
      ? check
      : {
          ...check,
          state: 'findings' as const,
          total: 40,
          findings: Array.from({ length: 12 }, (_, i) => ({
            title: `CVE-2026-${1000 + i}`,
            detail: `pkg-${i} · 1.0`,
            severity: i < 6 ? ('high' as const) : ('medium' as const),
          })),
        },
  );
  render(<ArchiveResults report={{ ...report, checks }} />);
  await user.click(screen.getByText('Grype'));
  expect(await screen.findByText(/сохранено 12 из 40/)).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Следующая страница' }));
  expect(screen.getByText('6–10 из 12')).toBeVisible();
  await user.click(screen.getByRole('tab', { name: 'Средняя · 6' }));
  expect(screen.getByText('1–5 из 6')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Следующая страница' }));
  expect(screen.getByText('CVE-2026-1011')).toBeVisible();
  const input = screen.getByRole('searchbox', { name: /Grype/ });
  await user.type(input, 'PKG-7');
  expect(screen.getByText('CVE-2026-1007')).toBeVisible();
  await user.clear(input);
  await user.type(input, 'cve-2026-1000');
  expect(screen.getByText('Совпадений нет.')).toBeVisible();
  await user.click(screen.getByRole('tab', { name: 'Все · 12' }));
  expect(screen.getByText('pkg-0 · 1.0')).toBeVisible();
});

it('keeps Trivy pagination and search independent of Grype', async () => {
  const user = userEvent.setup();
  const checks = report.checks.map((check) =>
    check.id === 'trivy' || check.id === 'grype'
      ? {
          ...check,
          state: 'findings' as const,
          findings: Array.from({ length: 6 }, (_, index) => ({
            title: `${check.id}-${index}`,
            severity: 'high' as const,
          })),
        }
      : check,
  );
  render(<ArchiveResults report={{ ...report, checks }} />);
  await user.click(screen.getByText('Trivy'));
  await user.click(await screen.findByRole('button', { name: 'Следующая страница' }));
  expect(screen.getByText('trivy-5')).toBeVisible();

  await user.click(screen.getByText('Grype'));
  expect(await screen.findByText('grype-0')).toBeVisible();
  await user.type(screen.getByRole('searchbox', { name: /Grype/ }), 'grype-3');
  expect(screen.getByText('grype-3')).toBeVisible();
  expect(screen.queryByText('grype-0')).not.toBeInTheDocument();
  expect(screen.getByRole('searchbox', { name: /Trivy/ })).toHaveValue('');
  expect(screen.getByText('trivy-5')).toBeVisible();
});

it('rejects mismatched reports, repeated checks and extra fields in the API response', () => {
  const job = { ...identity, state: 'partial', report, errorCode: null };
  expect(archiveJobSchema.safeParse(job).success).toBe(true);
  for (const change of [
    { imageReference: 'another:1' },
    { checks: [...report.checks.slice(1), report.checks[1]] },
    { secret: 'private' },
  ]) {
    expect(archiveJobSchema.safeParse({ ...job, report: { ...report, ...change } }).success).toBe(false);
  }
});

it('only permits canonical archive paths as authentication destinations', () => {
  const path = `/scans/archive/${identity.scanId}`;
  expect(safeAuthReturnTo('/scans/archive')).toBe('/scans/archive');
  expect(safeAuthReturnTo(path)).toBe(path);
  for (const suffix of ['/', '\n', '?next=/', '/cancel']) {
    expect(safeAuthReturnTo(path + suffix)).toBe('/account');
  }
});
