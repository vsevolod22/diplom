import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ScanRoutes } from '@/app/routes/ScanRoutes';
import { RouteLoading, RouteLoadingProvider } from '@/shared/ui/loading/RouteLoading';
import { ScanCreateLoading } from '@/shared/ui/loading/ScanCreateLoading';
import { WorkspaceShellLoading } from '@/shared/ui/loading/WorkspaceLoading';

const neverResolves = new Promise<never>(() => {});

vi.mock('@/features/scans/ui/LiveScanSession/LiveScanSession', () => ({
  LiveScanSession: ({ children }: { children: ReactNode }) => children,
}));

vi.mock('@/pages/scans/ScanCreatePage', () => ({
  ScanCreatePage: function PendingScanCreatePage() {
    throw neverResolves;
  },
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function renderRoute(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <ScanRoutes />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('ScanCreateLoading', () => {
  it('shows the real page title and exactly one loading status', () => {
    render(<ScanCreateLoading />);
    const heading = screen.getByRole('heading', { level: 1, name: 'Новая проверка' });
    expect(heading).toBeVisible();
    expect(heading).not.toHaveClass('create-loading__title');

    const statuses = screen.getAllByRole('status');
    expect(statuses).toHaveLength(1);
    expect(statuses[0]).toHaveTextContent('Загружаем форму новой проверки…');
    expect(statuses[0]).toHaveAttribute('aria-live', 'polite');
    expect(statuses[0]).toHaveAttribute('aria-atomic', 'true');
  });

  it('keeps the three form sections, their order and no interactive or invented content', () => {
    const { container } = render(<ScanCreateLoading />);
    const section = container.querySelector('.create-loading');
    expect(section).toHaveAttribute('aria-busy', 'true');

    const headings = Array.from(section?.querySelectorAll('h2') ?? []).map((heading) => heading.textContent);
    expect(headings).toEqual(['1 Образ', '2 Проверки', '3 Подтверждение']);
    expect(section?.querySelector('.create-loading__form')).toHaveAttribute('aria-hidden', 'true');
    expect(section?.querySelectorAll('a, button, input, select, textarea, [tabindex]')).toHaveLength(0);
    expect(section?.querySelector('progress, meter, [aria-valuenow], [aria-valuetext]')).toBeNull();
    expect(container.textContent).not.toMatch(
      /\d+(?:[.,]\d+)?\s*%|\d+\s*(?:сек|мин|sec|min)|\b\d{1,2}:\d{2}\b/i,
    );
  });

  it('does not imitate the site header inside the loading skeleton', () => {
    const { container } = render(<ScanCreateLoading />);
    expect(container.querySelector('.scan-shell__header, .workspace-shell__header')).toBeNull();
    expect(container.querySelector('header')).not.toBeNull();
    expect(within(screen.getByRole('heading', { level: 1 })).queryByText('OCI')).toBeNull();
  });

  it('reserves the live discovery hint but not the demo-only gap', () => {
    const { container, unmount } = render(<ScanCreateLoading />);
    expect(container.querySelector('.create-loading__help')).not.toBeNull();
    unmount();

    const demo = render(<ScanCreateLoading demo />);
    expect(demo.container.querySelector('.create-loading__help')).toBeNull();
  });
});

describe('workspace loading skeletons', () => {
  it('reserve cabinet content without drawing a second site header', () => {
    const { container } = render(<WorkspaceShellLoading demo={false} history />);
    expect(container.querySelector('.workspace-shell__header')).toBeNull();
    expect(container.querySelector('.workspace-shell__brand')).toBeNull();
    expect(container.querySelectorAll('.workspace-loading__row')).toHaveLength(3);
    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveTextContent('Загружаем проверки…');
  });

  it('lets a cabinet route replace the generic session loading screen', () => {
    const { unmount } = render(
      <RouteLoadingProvider fallback={<p>Геометрия новой проверки</p>}>
        <RouteLoading />
      </RouteLoadingProvider>,
    );
    expect(screen.getByText('Геометрия новой проверки')).toBeVisible();
    expect(screen.queryByText('Загружаем страницу…')).not.toBeInTheDocument();
    unmount();

    render(<RouteLoading />);
    expect(screen.getByRole('status')).toHaveTextContent('Загружаем страницу…');
  });
});

describe('workspace route fallback', () => {
  it.each(['/demo/scans/new', '/scans/new'])(
    'keeps real cabinet navigation at %s while the page chunk is pending',
    async (path) => {
      renderRoute(path);
      const heading = await screen.findByRole('heading', { level: 1, name: 'Новая проверка' });
      expect(heading).toBeVisible();

      const nav = screen.getByRole('navigation', { name: 'Разделы сканирования' });
      expect(within(nav).getByRole('link', { name: 'Новая проверка' })).toHaveAttribute(
        'aria-current',
        'page',
      );
      const isDemo = path.startsWith('/demo');
      expect(
        within(nav).getByRole('link', { name: isDemo ? 'Примеры проверок' : 'Мои проверки' }),
      ).toHaveAttribute('href', isDemo ? '/demo/scans' : '/scans');
      const header = document.querySelector('.scan-shell__header');
      expect(header).not.toBeNull();
      expect(within(header as HTMLElement).getByRole('link', { name: 'Аккаунт' })).toBeVisible();
      expect(
        within(header as HTMLElement).getByRole('link', { name: 'OCI / VISION — на главную' }),
      ).toBeVisible();
      expect(document.querySelectorAll('.scan-shell__header')).toHaveLength(1);
      expect(screen.getAllByRole('status')).toHaveLength(1);
    },
  );
});
