import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, expect, it } from 'vitest';
import { ScanComparePage } from '@/pages/scans/ScanComparePage';
import { compareDemoIds as ids } from '@/shared/api/scans/scanComparisonFixture';
import { chooseScanSelect } from './scanSelectTestUtils';

const path = '/demo/scans/compare';
const reassessmentName = 'Переоценка одной сборки (CVE)';
const fixtureCve = 'CVE-2099-1004';

afterEach(cleanup);

async function openReassessment() {
  const user = userEvent.setup();
  const client = new QueryClient();
  const router = createMemoryRouter([{ path, element: <ScanComparePage demo /> }], {
    initialEntries: [path],
  });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await user.click(screen.getByRole('link', { name: 'Демо: переоценка сборки' }));
  const region = await screen.findByRole('region', { name: reassessmentName });
  return { user, router, region };
}

async function expectCveOnSide(
  user: ReturnType<typeof userEvent.setup>,
  region: HTMLElement,
  side: 'A' | 'B',
) {
  const label = within(region).getByText(`Только в ${side}`, { exact: true });
  await user.click(label.closest('summary')!);
  expect(within(label.closest('details')!).getByText(fixtureCve)).toBeVisible();
}

it('keeps database reassessment and reverses the CVE delta when swapping the saved pair', async () => {
  const { user, router, region } = await openReassessment();
  await expectCveOnSide(user, region, 'B');

  screen.getByRole('button', { name: 'Поменять A и B' }).focus();
  await user.keyboard('{Enter}');
  expect(region).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Сравнить' }));

  expect(Object.fromEntries(new URLSearchParams(router.state.location.search))).toEqual({
    a: ids.reassessment,
    b: ids.b,
    mode: 'db',
  });
  await expectCveOnSide(user, await screen.findByRole('region', { name: reassessmentName }), 'A');
});

it('does not carry the reassessment mode to a different pair', async () => {
  const { user, router } = await openReassessment();
  await chooseScanSelect(
    screen.getByRole('combobox', { name: 'A Исходная проверка' }),
    `aaaaaaaa · example/compare-demo:demo (A) · Завершён · ${ids.a}`,
    user,
  );
  await user.click(screen.getByRole('button', { name: 'Сравнить' }));

  expect(Object.fromEntries(new URLSearchParams(router.state.location.search))).toEqual({
    a: ids.a,
    b: ids.reassessment,
  });
  expect(await screen.findByRole('region', { name: 'Уязвимости (CVE)' })).toBeVisible();
  expect(screen.queryByRole('region', { name: reassessmentName })).not.toBeInTheDocument();
});
