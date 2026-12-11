import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it } from 'vitest';
import { GitHubSourceReportView } from '@/pages/scans/GitHubSourceReportView/GitHubSourceReportView';
import type { GitHubSourceReport } from '@/shared/api/scans/githubScanTransport';

function reportWithPackages(count: number): GitHubSourceReport {
  const manifest = 'package-lock.json';
  return {
    version: 1,
    commitUrl: `https://github.com/owner/repository/commit/${'a'.repeat(40)}`,
    archiveSha256: 'b'.repeat(64),
    checkedAt: '2026-12-10T10:00:00.000Z',
    trackedFiles: 1,
    inspectedFiles: 1,
    omittedFiles: 0,
    dependencies: {
      outcome: 'checked',
      lockfiles: [manifest],
      packages: Array.from({ length: count }, (_, index) => ({
        manifest,
        name: `pkg-${index}`,
        version: '1',
      })),
    },
    vulnerabilities: { outcome: 'unsupported', dbUpdatedAt: null, findings: [] },
    secrets: { outcome: 'checked', inspectedFiles: 1, findings: [] },
    configuration: { outcome: 'unsupported', inspectedFiles: 0, findings: [] },
  };
}

function findPager() {
  const pager = within(screen.getByRole('navigation', { name: 'Страницы: Пакеты' }));
  return {
    pager,
    next: pager.getByRole('button', { name: 'Далее' }),
    previous: pager.getByRole('button', { name: 'Назад' }),
  };
}

afterEach(cleanup);

it('preserves focus while paging and moves it to the enabled action at either boundary', async () => {
  const user = userEvent.setup();
  render(<GitHubSourceReportView report={reportWithPackages(41)} />);
  const { pager, next, previous } = findPager();

  await user.click(next);
  expect(pager.getByText('Страница 2 из 3')).toBeVisible();
  expect(next).toHaveFocus();

  await user.keyboard('{Enter}');
  expect(pager.getByText('Страница 3 из 3')).toBeVisible();
  expect(next).toBeDisabled();
  expect(previous).toHaveFocus();

  await user.keyboard('{Enter}');
  expect(pager.getByText('Страница 2 из 3')).toBeVisible();
  expect(previous).toHaveFocus();

  await user.keyboard('{Enter}');
  expect(pager.getByText('Страница 1 из 3')).toBeVisible();
  expect(previous).toBeDisabled();
  expect(next).toHaveFocus();
});

it('focuses newly enabled controls in a two-page pager and leaves focus on the filter during updates', async () => {
  const user = userEvent.setup();
  const { rerender } = render(<GitHubSourceReportView report={reportWithPackages(21)} />);
  const { next, previous } = findPager();
  expect(previous).toBeDisabled();

  await user.click(next);
  expect(previous).toBeEnabled();
  expect(previous).toHaveFocus();
  await user.click(previous);
  expect(next).toBeEnabled();
  expect(next).toHaveFocus();

  const search = screen.getByRole('searchbox', { name: 'Поиск по пакетам' });
  await user.type(search, 'pkg-20');
  expect(screen.queryByRole('navigation', { name: 'Страницы: Пакеты' })).not.toBeInTheDocument();
  expect(search).toHaveFocus();

  rerender(<GitHubSourceReportView report={reportWithPackages(20)} />);
  expect(screen.getByText('Ничего не найдено.')).toBeVisible();
  expect(search).toHaveFocus();
});
