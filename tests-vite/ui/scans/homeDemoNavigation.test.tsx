import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { HomePage } from '@/pages/home/HomePage';
import { ScanCreatePage } from '@/pages/scans/ScanCreatePage';
import { ScanDetailPage } from '@/pages/scans/ScanDetailPage';
import { ScanListPage } from '@/pages/scans/ScanListPage';

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function Navigation() {
  const navigate = useNavigate();

  return (
    <>
      <button onClick={() => void navigate(-1)}>Назад</button>
      <button onClick={() => void navigate(1)}>Вперёд</button>
    </>
  );
}

function visit(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Navigation />
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/scans/new" element={<ScanCreatePage />} />
          <Route path="/demo/scans" element={<ScanListPage demo />} />
          <Route path="/demo/scans/:scanId" element={<ScanDetailPage demo />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

  return userEvent.setup();
}

it.each(['Проверить образ', 'Пример отчёта'])('starts %s at the top only for a new visit', async (name) => {
  const scrollTo = vi.fn();
  vi.stubGlobal('scrollTo', scrollTo);
  vi.stubEnv('VITE_GITHUB_SCAN_ENABLED', 'true');
  const user = visit('/');
  const rights = () => screen.getByRole('button', { name: /Права контейнера/ });
  const open = () =>
    user.click(within(screen.getByRole('region', { name: /НАЧНИТЕ.*ПРОВЕРКУ/ })).getByRole('link', { name }));
  await user.click(rights());
  expect(rights()).toHaveAttribute('aria-expanded', 'false');
  await open();
  expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'instant' });
  scrollTo.mockClear();
  await user.click(screen.getByText('Назад'));
  expect(rights()).toHaveAttribute('aria-expanded', 'false');
  await user.click(screen.getByText('Вперёд'));
  expect(scrollTo).not.toHaveBeenCalled();
  await user.click(screen.getByText('Назад'));
  await open();
  expect(scrollTo).toHaveBeenCalledTimes(1);
});

it('returns from the report to the lower link even if home was opened at a fragment', async () => {
  const scrollTo = vi.fn();
  vi.stubGlobal('scrollTo', scrollTo);
  vi.stubGlobal('scrollY', 4200);
  const user = visit('/#approach');
  const outro = within(screen.getByRole('region', { name: /НАЧНИТЕ.*ПРОВЕРКУ/ }));
  await user.click(outro.getByRole('link', { name: 'Пример отчёта' }));
  scrollTo.mockClear();
  await user.click(screen.getByText('Назад'));
  await waitFor(() => expect(scrollTo).toHaveBeenCalledWith({ top: 4200, behavior: 'instant' }));
});

it('shows a single demo count in the heading before and after refreshing', async () => {
  const user = visit('/demo/scans');
  const count = () => screen.findByRole('status', { name: 'Список проверок загружен' });
  expect(await count()).toHaveTextContent(/^Всего 4$/);
  expect((await count()).closest('header')).toContainElement(
    screen.getByRole('heading', { name: 'Примеры проверок' }),
  );
  await user.click(screen.getByRole('button', { name: 'Обновить список' }));
  expect(await count()).toBe(screen.getByText('Всего 4'));
  expect(screen.queryByText(/Следующих страниц нет/)).not.toBeInTheDocument();
});

it('names the separate package sample and offers a query that finds an exact version', async () => {
  const user = visit('/demo/scans');
  const sample = await screen.findByRole('radio', { name: 'Учебный набор' });
  expect(sample).toHaveAccessibleDescription('Две сборки example/compare-demo');
  await user.click(sample);
  const form = within(screen.getByRole('form', { name: 'Проверить пакет в образах' }));
  expect(form.getByText('example-web')).toBeVisible();
  await user.selectOptions(form.getByRole('combobox'), 'npm');
  await user.type(form.getByRole('textbox', { name: 'Имя пакета' }), 'example-web');
  await user.type(form.getByRole('textbox', { name: 'Точная версия' }), '1.0.0');
  await user.click(form.getByRole('button', { name: 'Проверить пакет' }));
  expect(await screen.findByRole('link', { name: 'Открыть версию 1.0.0 в SBOM' })).toHaveAttribute(
    'href',
    expect.stringContaining('/demo/scans/compare-demo-a#'),
  );
});

it.each(['full-demo', 'partial-demo'])('keeps one notice at the top of %s', async (id) => {
  visit(`/demo/scans/${id}`);
  await screen.findByRole('heading', { name: 'Итоги проверки' });
  const notice = screen.getByText(/смоделированы/);
  expect(notice.closest('header')).toContainElement(screen.getByRole('heading', { level: 1 }));
  expect(screen.queryByText(/^Учебный пример\./)).not.toBeInTheDocument();
});
