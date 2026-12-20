import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ScanComparePage } from '@/pages/scans/ScanComparePage';
import { compareDemoIds } from '@/shared/api/scans/scanComparisonFixture';

const compareUrl = `/demo/scans/compare?a=${compareDemoIds.a}&b=${compareDemoIds.b}`;
const originalScroll = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView');
let scroll: ReturnType<typeof vi.fn>;

function mountCompare(path: string) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <ScanComparePage demo />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  scroll = vi.fn();
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: scroll });
});
afterEach(() => {
  if (originalScroll) {
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', originalScroll);
  } else {
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
  }

  cleanup();
  vi.restoreAllMocks();
});

it('focuses and scrolls to USER once after asynchronous direct loading without stealing focus later', async () => {
  mountCompare(`${compareUrl}#compare-user`);
  const target = await screen.findByRole('region', { name: 'Настройки образа: USER' });
  expect(target).toHaveAttribute('id', 'compare-user');
  await waitFor(() => expect(target).toHaveFocus());
  expect(scroll).toHaveBeenCalledTimes(1);
  expect(scroll.mock.contexts[0]).toBe(target);
  expect(scroll).toHaveBeenCalledWith({ block: 'start', behavior: 'instant' });

  const user = userEvent.setup();
  const packages = screen.getByRole('button', { name: 'По пакетам' });
  await user.click(packages);
  expect(packages).toHaveFocus();
  expect(target).not.toHaveFocus();
  expect(scroll).toHaveBeenCalledTimes(1);
});

it('gives the full comparison a stable target id and focuses it after asynchronous direct loading', async () => {
  const view = mountCompare(`${compareUrl}#compare-details`);
  const link = await screen.findByRole('link', { name: 'К полному сравнению' });
  expect(link).toHaveAttribute('href', '#compare-details');
  const target = document.getElementById('compare-details');
  expect(target).not.toBeNull();
  expect(target).toHaveAttribute('tabindex', '-1');
  await waitFor(() => expect(target).toHaveFocus());
  expect(scroll).toHaveBeenCalledTimes(1);
  expect(scroll.mock.contexts[0]).toBe(target);
  expect(scroll).toHaveBeenCalledWith({ block: 'start', behavior: 'instant' });

  view.unmount();
  mountCompare(compareUrl);
  const secondLink = await screen.findByRole('link', { name: 'К полному сравнению' });
  expect(secondLink).toHaveAttribute('href', '#compare-details');
});

it('ignores unrelated hashes instead of intercepting them or moving focus', async () => {
  mountCompare(`${compareUrl}#another-section`);
  await screen.findByRole('region', { name: 'Изменения образа A → B' });
  expect(scroll).not.toHaveBeenCalled();
  expect(screen.getByRole('region', { name: 'Настройки образа: USER' })).not.toHaveFocus();
  expect(document.getElementById('compare-details')).not.toHaveFocus();
});

it('keeps the USER release link pointing at the stable section id', async () => {
  mountCompare(compareUrl);
  const summary = within(await screen.findByRole('region', { name: 'Сводка проверки релиза' }));
  expect(summary.getByRole('link', { name: 'Настройки USER в A и B' })).toHaveAttribute(
    'href',
    '#compare-user',
  );
});
