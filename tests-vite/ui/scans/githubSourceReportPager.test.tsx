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

it('focuses the new package rows at every page and does not reactivate the pager on Enter', async () => {
  const user = userEvent.setup();
  render(<GitHubSourceReportView report={reportWithPackages(41)} />);
  await user.click(screen.getByRole('tab', { name: 'Зависимости' }));
  const { pager, next, previous } = findPager();
  const list = screen.getByRole('list', { name: 'Пакеты' });

  await user.click(next);
  expect(pager.getByText('Страница 2 из 3')).toBeVisible();
  expect(list).toHaveFocus();

  await user.keyboard('{Enter}');
  expect(pager.getByText('Страница 2 из 3')).toBeVisible();
  next.focus();
  await user.keyboard('{Enter}');
  expect(pager.getByText('Страница 3 из 3')).toBeVisible();
  expect(next).toBeDisabled();
  expect(list).toHaveFocus();

  previous.focus();
  await user.keyboard('{Enter}');
  expect(pager.getByText('Страница 2 из 3')).toBeVisible();
  expect(list).toHaveFocus();

  previous.focus();
  await user.keyboard('{Enter}');
  expect(pager.getByText('Страница 1 из 3')).toBeVisible();
  expect(previous).toBeDisabled();
  expect(list).toHaveFocus();
});

it('focuses package rows when paging and leaves focus on the filter during updates', async () => {
  const user = userEvent.setup();
  const { rerender } = render(<GitHubSourceReportView report={reportWithPackages(21)} />);
  await user.click(screen.getByRole('tab', { name: 'Зависимости' }));
  const { next, previous } = findPager();
  expect(previous).toBeDisabled();

  await user.click(next);
  expect(previous).toBeEnabled();
  expect(screen.getByRole('list', { name: 'Пакеты' })).toHaveFocus();
  await user.click(previous);
  expect(next).toBeEnabled();
  expect(screen.getByRole('list', { name: 'Пакеты' })).toHaveFocus();

  const search = screen.getByRole('searchbox', { name: 'Поиск по пакетам' });
  await user.type(search, 'pkg-20');
  expect(screen.queryByRole('navigation', { name: 'Страницы: Пакеты' })).not.toBeInTheDocument();
  expect(search).toHaveFocus();

  rerender(<GitHubSourceReportView report={reportWithPackages(20)} />);
  expect(screen.getByText('По фильтрам ничего не найдено')).toBeVisible();
  expect(search).toHaveFocus();
  await user.click(screen.getByRole('button', { name: 'Сбросить фильтры' }));
  expect(search).toHaveFocus();
  expect(search).toHaveValue('');
  expect(within(screen.getByRole('list', { name: 'Пакеты' })).getAllByRole('listitem')).toHaveLength(20);
});

it('distinguishes unknown dependencies from zero and lists a lock-file count only in its disclosure', async () => {
  const user = userEvent.setup();
  const report = reportWithPackages(0);
  const { rerender } = render(<GitHubSourceReportView report={report} />);
  await user.click(screen.getByRole('tab', { name: 'Зависимости' }));
  const panel = within(screen.getByRole('tabpanel'));
  expect(panel.getByText('Пакеты').nextElementSibling).toHaveTextContent('Найдено: 0');
  expect(panel.getByText('Lock-файлы: 1')).toBeVisible();
  expect(panel.queryByText('Lock-файлы')).toBeNull();
  for (const outcome of ['partial', 'failed'] as const) {
    rerender(
      <GitHubSourceReportView report={{ ...report, dependencies: { ...report.dependencies, outcome } }} />,
    );
    expect(panel.getByText('Пакеты').nextElementSibling).toHaveTextContent(
      outcome === 'partial' ? 'Частично · итог неизвестен' : 'Проверка не выполнена',
    );
    expect(panel.queryByText('0')).toBeNull();
  }
});
