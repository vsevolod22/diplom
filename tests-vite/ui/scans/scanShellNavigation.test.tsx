import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ScanShell } from '@/widgets/scan-shell';

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function CurrentRoute() {
  const { pathname } = useLocation();

  return <p data-testid="current-path">{pathname}</p>;
}

function mountShell(demo: boolean, path: string, compact = false) {
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <ScanShell demo={demo} compact={compact}>
          <CurrentRoute />
        </ScanShell>
      </MemoryRouter>
    </QueryClientProvider>,
  );

  return screen.getByRole('navigation', { name: 'Разделы сканирования' });
}

describe('ScanShell navigation destinations', () => {
  it.each([
    { path: '/demo/scans', current: 'Примеры проверок' },
    { path: '/demo/scans/new', current: 'Новая проверка' },
    { path: '/demo/scans/new/', current: 'Новая проверка' },
  ])('keeps demo destinations unique and exactly one current link at $path', ({ path, current }) => {
    const nav = mountShell(true, path);
    const links = within(nav).getAllByRole('link');
    const destinations = links.map((link) => link.getAttribute('href'));
    expect(new Set(destinations).size).toBe(links.length);
    expect(destinations).toEqual(['/demo/scans', '/demo/scans/new']);
    expect(within(nav).getByRole('link', { name: 'Примеры проверок' })).toHaveAttribute(
      'href',
      '/demo/scans',
    );
    expect(within(nav).queryByRole('link', { name: 'Демо' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Выйти из демо' })).toHaveAttribute('href', '/scans');
    expect(nav.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    expect(within(nav).getByRole('link', { name: current })).toHaveAttribute('aria-current', 'page');
  });

  it('renders demo navigation without duplicate-key console errors', () => {
    mountShell(true, '/demo/scans');
    expect(console.error).not.toHaveBeenCalled();
  });

  it.each([
    { path: '/scans', current: 'Мои проверки', ariaCurrent: 'page' },
    { path: '/scans/scan-existing', current: 'Мои проверки', ariaCurrent: 'location' },
    { path: '/scans/new', current: 'Новая проверка', ariaCurrent: 'page' },
  ])(
    'keeps live scan destinations separate from account links at $path',
    ({ path, current, ariaCurrent }) => {
      const nav = mountShell(false, path);
      expect(
        within(nav)
          .getAllByRole('link')
          .map((link) => link.getAttribute('href')),
      ).toEqual(['/scans', '/scans/new']);
      expect(within(nav).getByRole('link', { name: 'Мои проверки' })).toHaveAttribute('href', '/scans');
      expect(within(nav).getByRole('link', { name: 'Новая проверка' })).toHaveAttribute('href', '/scans/new');
      const demoLink = screen.getByRole('link', { name: 'Демо' });
      expect(demoLink).toHaveAttribute('href', '/demo/scans');
      expect(demoLink).toBeVisible();
      expect(nav).not.toContainElement(demoLink);
      const accountLinks = screen.getByRole('link', { name: 'Аккаунт' }).parentElement;
      expect(accountLinks).toHaveClass('scan-shell__account-links');
      expect(accountLinks).toContainElement(demoLink);
      expect(nav.querySelectorAll('[aria-current]')).toHaveLength(1);
      expect(nav.querySelectorAll('[aria-current="page"]')).toHaveLength(ariaCurrent === 'page' ? 1 : 0);
      expect(within(nav).getByRole('link', { name: current })).toHaveAttribute('aria-current', ariaCurrent);
      expect(console.error).not.toHaveBeenCalled();
    },
  );

  it.each([
    { demo: true, path: '/demo/scans', current: 'Примеры проверок' },
    { demo: true, path: '/demo/scans/new', current: 'Новая проверка' },
    { demo: false, path: '/scans', current: 'Мои проверки' },
    { demo: false, path: '/scans/new', current: 'Новая проверка' },
  ])('preserves compact navigation at $path', ({ demo, path, current }) => {
    const nav = mountShell(demo, path, true);
    const prefix = demo ? '/demo' : '';
    expect(screen.getByRole('main')).toHaveClass('scan-shell', 'scan-shell--compact');
    expect(nav).toHaveClass('scan-shell__navigation');
    expect(nav.closest('header')).toHaveClass('scan-shell__header');
    expect(screen.getByRole('main').querySelectorAll('header')).toHaveLength(1);
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual([`${prefix}/scans`, `${prefix}/scans/new`]);
    expect(
      within(nav).getByRole('link', { name: demo ? 'Примеры проверок' : 'Мои проверки' }),
    ).toHaveAttribute('href', `${prefix}/scans`);
    expect(within(nav).getByRole('link', { name: 'Новая проверка' })).toHaveAttribute(
      'href',
      `${prefix}/scans/new`,
    );
    expect(nav.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    expect(within(nav).getByRole('link', { name: current })).toHaveAttribute('aria-current', 'page');
    expect(console.error).not.toHaveBeenCalled();
  });

  describe.each([
    { viewport: 'desktop', width: 1280 },
    { viewport: 'mobile', width: 375 },
  ])('$viewport semantic navigation', ({ width }) => {
    it.each([
      { demo: false, compact: false },
      { demo: false, compact: true },
      { demo: true, compact: false },
      { demo: true, compact: true },
    ])(
      'keeps header controls reachable and keyboard routes real: demo=$demo compact=$compact',
      async ({ demo, compact }) => {
        // jsdom exercises semantic availability at both widths, not CSS layout geometry.
        vi.stubGlobal('innerWidth', width);
        const user = userEvent.setup();
        const prefix = demo ? '/demo' : '';
        const nav = mountShell(demo, `${prefix}/scans`, compact);
        const main = screen.getByRole('main');
        expect(main).toHaveClass('scan-shell', 'scan-a1', 'min-w-0');
        expect(main.classList.contains('scan-shell--compact')).toBe(compact);
        expect(screen.getAllByRole('navigation')).toHaveLength(1);
        expect(nav).toBeVisible();
        expect(within(nav).getAllByRole('link')).toHaveLength(2);
        expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
        expect(screen.queryByRole('link', { name: 'На главную' })).not.toBeInTheDocument();
        expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(
          demo
            ? ['/', '/demo/scans', '/demo/scans/new', '/scans', '/account']
            : ['/', '/scans', '/scans/new', '/demo/scans', '/account'],
        );
        const brand = screen.getByRole('link', { name: 'OCI / VISION — на главную' });
        expect(brand).toHaveAttribute('href', '/');
        expect(brand).toBeVisible();
        const listLink = within(nav).getByRole('link', { name: demo ? 'Примеры проверок' : 'Мои проверки' });
        const newLink = within(nav).getByRole('link', { name: 'Новая проверка' });
        const accountLink = screen.getByRole('link', { name: 'Аккаунт' });
        expect(accountLink).toHaveAttribute('href', '/account');
        expect(accountLink).toBeVisible();

        if (demo) {
          const badge = screen.getByRole('note');
          expect(badge).toHaveTextContent(/^Демо$/);
          expect(badge).toBeVisible();
          expect(brand.closest('header')).toContainElement(badge);
          expect(screen.queryByRole('link', { name: 'Демо' })).not.toBeInTheDocument();
          expect(screen.queryByRole('button', { name: 'Выйти' })).not.toBeInTheDocument();
        } else {
          expect(screen.queryByRole('note')).not.toBeInTheDocument();
          expect(screen.getByRole('button', { name: 'Выйти' })).toBeVisible();
          expect(screen.getByRole('button', { name: 'Выйти' })).toBeEnabled();
        }

        await user.tab();
        expect(brand).toHaveFocus();
        await user.tab();
        expect(listLink).toHaveFocus();
        expect(listLink).toHaveAttribute('aria-current', 'page');
        await user.tab();
        expect(newLink).toHaveFocus();
        await user.keyboard('{Enter}');
        expect(screen.getByTestId('current-path').textContent).toBe(`${prefix}/scans/new`);
        expect(newLink).toHaveAttribute('aria-current', 'page');
        expect(listLink).not.toHaveAttribute('aria-current');
        expect(nav.querySelectorAll('[aria-current]')).toHaveLength(1);

        await user.tab({ shift: true });
        expect(listLink).toHaveFocus();
        await user.keyboard('{Enter}');
        expect(screen.getByTestId('current-path').textContent).toBe(`${prefix}/scans`);
        expect(listLink).toHaveAttribute('aria-current', 'page');
        expect(newLink).not.toHaveAttribute('aria-current');
        expect(nav.querySelectorAll('[aria-current]')).toHaveLength(1);
        await user.tab();
        expect(newLink).toHaveFocus();
        await user.tab();

        if (!demo) {
          expect(screen.getByRole('button', { name: 'Уведомления' })).toHaveFocus();
          await user.tab();
        }

        expect(screen.getByRole('button', { name: 'Включить светлую тему' })).toHaveFocus();
        await user.tab();
        expect(screen.getByRole('link', { name: demo ? 'Выйти из демо' : 'Демо' })).toHaveFocus();
        await user.tab();
        expect(accountLink).toHaveFocus();

        if (!demo) {
          await user.tab();
          expect(screen.getByRole('button', { name: 'Выйти' })).toHaveFocus();
        }

        expect(console.error).not.toHaveBeenCalled();
      },
    );
  });
});
