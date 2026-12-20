import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LiveScanContext } from '@/features/scans/liveScanContext';
import {
  ReportAccordion,
  ReportAccordionContent,
  ReportAccordionItem,
  ReportAccordionTrigger,
} from '@/features/scans/ui/ReportAccordion/ReportAccordion';
import { ScanProgressPanel } from '@/features/scans/ui/ScanProgressPanel/ScanProgressPanel';
import { ScanCreatePage } from '@/pages/scans/ScanCreatePage';
import { ScanListPage } from '@/pages/scans/ScanListPage';
import { ScanReportOverview } from '@/pages/scans/detail/ScanReportOverview/ScanReportOverview';
import { ScanReportSections } from '@/features/scans/report/sections';
import { demoScans, fixtureScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import type { ScanStatus, ScanTransport } from '@/shared/api/scans/scanTransport';

vi.mock('@/widgets/scan-shell', () => ({
  ScanShell: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

const clients: QueryClient[] = [];
const scope = ['live-scans', 1, 'journey-owner'] as const;
const status = (patch: Partial<ScanStatus> = {}): ScanStatus => ({
  scanId: 'journey-scan',
  state: 'running',
  percent: null,
  checks: ['secret', 'sbom'],
  perCheck: { secret: null, sbom: null },
  ...patch,
});
const css = readFileSync('src/features/scans/scan-journey-motion.css', 'utf8');

function mount(children: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  clients.push(client);

  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>{children}</MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => {
      throw new Error('Unexpected network in scan journey tests');
    }),
  );
});
afterEach(() => {
  cleanup();
  for (const client of clients.splice(0)) {
    client.clear();
  }
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('scan journey: motion never supplies evidence', () => {
  it('interpolates only the decorative mirror of genuine server updates, retaining native semantics and DOM', () => {
    const view = render(
      <>
        <button>Keep focus</button>
        <ScanProgressPanel scan={status({ percent: 20 })} />
      </>,
    );
    const bar = screen.getByRole('progressbar', { name: 'Прогресс сканирования journey-scan' });
    const description = bar.getAttribute('aria-describedby');
    const fill = view.container.querySelector('.scan-progress-panel__fill')!;
    const focus = screen.getByRole('button');
    focus.focus();
    expect(bar).toHaveAttribute('value', '20');
    expect(fill).toHaveStyle({ transform: 'scaleX(0.2)' });
    expect(fill.parentElement).toHaveAttribute('aria-hidden', 'true');
    view.rerender(
      <>
        <button>Keep focus</button>
        <ScanProgressPanel scan={status({ percent: 65 })} />
      </>,
    );
    expect(screen.getByRole('progressbar')).toBe(bar);
    expect(bar).toHaveAttribute('aria-describedby', description);
    expect(bar).toHaveAttribute('value', '65');
    expect(fill).toHaveStyle({ transform: 'scaleX(0.65)' });
    expect(document.activeElement).toBe(focus);
    expect(bar).toHaveAttribute('aria-valuetext', expect.stringContaining('65%'));
  });

  it.each(['queued', 'running', 'cancelling'] as const)(
    '%s waiting is indeterminate and has no elapsed-work timer',
    async (state) => {
      vi.useFakeTimers();
      const view = render(<ScanProgressPanel scan={status({ state, stage: 'PRIVATE_STAGE' })} />);
      const bar = screen.getByRole('progressbar');
      expect(bar).not.toHaveAttribute('value');
      expect(view.container.querySelector('.scan-progress-panel__track')).toHaveAttribute(
        'data-indeterminate',
        'true',
      );
      expect(view.container.querySelector('.scan-progress-panel__fill')).not.toHaveAttribute('style');
      await act(async () => {
        await vi.advanceTimersByTimeAsync(600_000);
      });
      expect(vi.getTimerCount()).toBe(0);
      expect(screen.getByRole('group')).not.toHaveTextContent(/PRIVATE_STAGE|\d+%|осталось\s+\d+/i);
    },
  );

  it('drops the numeric mirror immediately when the server percentage disappears or contradicts completion', () => {
    const view = render(<ScanProgressPanel scan={status({ percent: 70 })} />);
    view.rerender(<ScanProgressPanel scan={status()} />);
    expect(screen.getByRole('progressbar')).not.toHaveAttribute('value');
    expect(view.container.querySelector<HTMLElement>('.scan-progress-panel__fill')!.style.transform).toBe('');
    view.rerender(<ScanProgressPanel scan={status({ percent: 100 })} />);
    expect(screen.getByRole('progressbar')).not.toHaveAttribute('value');
    expect(screen.getByRole('group')).toHaveTextContent('Ожидаем завершения проверки.');
  });

  it.each(['completed', 'partial', 'failed', 'cancelled'] as const)(
    '%s removes the moving wait track without making missing outcomes successful',
    (state) => {
      const view = render(<ScanProgressPanel scan={status()} />);
      view.rerender(<ScanProgressPanel scan={status({ state })} />);
      expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
      expect(view.container.querySelector('.scan-progress-panel__track')).toBeNull();
      expect(screen.getByRole('group')).toHaveTextContent('Нет результата');

      if (state !== 'completed') {
        expect(screen.getByRole('group')).not.toHaveTextContent('100%');
      }
    },
  );
});

describe('stable interactive scan surfaces', () => {
  it('bounds list entrance to six rows, keeps one link per card, and adds no detail requests on rerender', async () => {
    const scans = Array.from({ length: 40 }, (_, index) => ({
      ...status({ state: 'completed' }),
      scanId: `scan-${index}`,
      targetLabel: `library/image-${index}`,
    }));
    const transport: ScanTransport = {
      ...fixtureScanTransport,
      kind: 'live',
      listPage: undefined,
      list: vi.fn(async () => scans),
      get: vi.fn(),
    };
    const content = () => (
      <LiveScanContext.Provider value={{ scope, transport }}>
        <ScanListPage />
      </LiveScanContext.Provider>
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    clients.push(client);
    const tree = () => (
      <QueryClientProvider client={client}>
        <MemoryRouter>{content()}</MemoryRouter>
      </QueryClientProvider>
    );
    const view = render(tree());
    const links = await screen.findAllByRole('link', { name: /^Открыть отчёт:/ });
    expect(links).toHaveLength(40);
    expect(
      view.container.querySelectorAll('.scan-journey-list .workbench-v2__records > li:nth-child(-n + 6)'),
    ).toHaveLength(6);
    links[0].focus();
    view.rerender(tree());
    expect(screen.getAllByRole('link', { name: /^Открыть отчёт:/ })[0]).toBe(links[0]);
    expect(document.activeElement).toBe(links[0]);
    expect(links[0].querySelector('a, button, input, [tabindex]')).toBeNull();
    expect(transport.list).toHaveBeenCalledTimes(1);
    expect(transport.get).not.toHaveBeenCalled();
  });

  it.each([401, 403] as const)(
    'entrance never retains private list rows after a %s response',
    async (code) => {
      const list = vi
        .fn<ScanTransport['list']>()
        .mockResolvedValueOnce([{ ...status({ state: 'completed' }), targetLabel: 'private-image' }])
        .mockRejectedValue(new ScanAccessError(code));
      const transport: ScanTransport = { ...fixtureScanTransport, kind: 'live', listPage: undefined, list };
      mount(
        <LiveScanContext.Provider value={{ scope, transport }}>
          <ScanListPage />
        </LiveScanContext.Provider>,
      );
      await screen.findByRole('link', { name: /private-image/ });
      fireEvent.click(screen.getByRole('button', { name: 'Обновить список' }));
      await waitFor(() => expect(screen.queryByRole('link', { name: /private-image/ })).toBeNull());
      expect(list).toHaveBeenCalledTimes(2);
    },
  );

  it('keeps the real create form, confirmation gate and demo no-request contract', async () => {
    const user = userEvent.setup();
    mount(<ScanCreatePage demo />);
    const form = screen.getByRole('form', { name: 'Параметры скана' });
    expect(form.closest('.workbench-v2--create')).toBeInTheDocument();
    expect(form.querySelector('.scan-create-page__spinner')).toBeNull();
    const launch = within(form).getByRole('button', { name: 'Запуск недоступен' });
    expect(launch).toBeDisabled();
    expect(launch).toHaveAccessibleDescription(/В демо нельзя запустить/);
    const summary = screen.getByText('Указать адрес вручную', { selector: 'summary' });
    // jsdom does not implement native summary's Enter default action; the browser check does.
    await user.click(summary);
    expect(summary.closest('details')).toHaveAttribute('open');
    expect(screen.getByRole('textbox', { name: 'Адрес образа в Docker Hub' })).toBeVisible();
    expect(fetch).not.toHaveBeenCalled();
    expect(screen.queryByText(/Runtime-контейнер|Решения|Баланс/)).toBeNull();
  });

  it('opens and closes the real Radix region by keyboard and retains caller classes', async () => {
    const user = userEvent.setup();
    render(
      <ReportAccordion type="single" collapsible className="caller-root">
        <ReportAccordionItem value="facts" className="caller-item">
          <ReportAccordionTrigger className="caller-trigger">Факты проверки</ReportAccordionTrigger>
          <ReportAccordionContent className="caller-content">
            <p>Подтверждённый результат</p>
            <a href="#source">Источник</a>
          </ReportAccordionContent>
        </ReportAccordionItem>
      </ReportAccordion>,
    );
    const trigger = screen.getByRole('button', { name: 'Факты проверки' });
    expect(trigger.closest('.scan-journey-accordion')).toHaveClass('caller-root');
    expect(trigger).toHaveClass('scan-report-guide__trigger', 'caller-trigger');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    trigger.focus();
    await user.keyboard('{Enter}');
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('region', { name: 'Факты проверки' })).toHaveTextContent(
      'Подтверждённый результат',
    );
    expect(screen.getByRole('region')).toHaveClass('scan-report-guide__content', 'caller-content');
    await user.tab();
    expect(screen.getByRole('link', { name: 'Источник' })).toHaveFocus();
    trigger.focus();
    await user.keyboard(' ');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('link', { name: 'Источник' })).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it('native report disclosure does not remount its pager or refetch on close/reopen', async () => {
    const sbom = vi.fn(fixtureScanTransport.sbom);
    const transport = { ...fixtureScanTransport, sbom };
    const { container } = mount(
      <ScanReportSections
        status={demoScans[0]}
        demo
        transport={transport}
        scope={['journey-fixture']}
        filter="all"
        onResetFilter={vi.fn()}
      />,
    );
    await waitFor(() => expect(sbom).toHaveBeenCalledTimes(1));
    const details = container.querySelector<HTMLDetailsElement>('.report-v2__sbom')!;
    const summary = within(details).getByText('Пакеты образа (SBOM)', { selector: 'summary' });
    fireEvent.click(summary);
    const pager = details.querySelector('.scan-report-pages');
    expect(pager).not.toBeNull();
    fireEvent.click(summary);
    fireEvent.click(summary);
    expect(container.querySelector('.report-v2__sbom')).toBe(details);
    expect(details.querySelector('.scan-report-pages')).toBe(pager);
    expect(sbom).toHaveBeenCalledTimes(1);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('reveals a confirmed terminal snapshot without replacing count cells or their owning overview', () => {
    const published = demoScans[0];
    const props = { onShowFindings: vi.fn(), onShowCoverage: vi.fn() };
    const view = render(
      <ScanReportOverview
        {...props}
        status={{ ...published, state: 'running', perCheck: { secret: null, sbom: null, vuln: null } }}
      />,
    );
    const overview = view.container.querySelector('.scan-journey-overview')!;
    const cell = screen.getByText('Возможные секреты', { selector: 'dt' }).parentElement!;
    expect(overview).toHaveAttribute('data-terminal', 'false');
    expect(cell).toHaveTextContent('Ожидаем результат');
    view.rerender(<ScanReportOverview {...props} status={published} />);
    expect(view.container.querySelector('.scan-journey-overview')).toBe(overview);
    expect(screen.getByText('Возможные секреты', { selector: 'dt' }).parentElement).toBe(cell);
    expect(overview).toHaveAttribute('data-terminal', 'true');
    expect(cell).toHaveTextContent('1 находка');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('reveals exact report counts without animated count-up or manufacturing absent coverage', () => {
    const { container } = render(
      <ScanReportOverview status={demoScans[0]} onShowFindings={vi.fn()} onShowCoverage={vi.fn()} />,
    );
    expect(container.querySelector('.scan-journey-overview')).toBeInTheDocument();
    const secret = screen.getByText('Возможные секреты', { selector: 'dt' }).parentElement!;
    expect(secret).toHaveTextContent('1 находка');
    expect(screen.getByText('Уязвимости пакетов', { selector: 'dt' }).parentElement).toHaveTextContent(
      'Не удалось проверить',
    );
    expect(screen.getByRole('link', { name: 'Посмотреть возможные секреты' })).toHaveAttribute(
      'href',
      '#scan-report-secrets',
    );
  });
});

it('ships bounded real-content motion, reduced-motion and forced-color fallbacks, without broad AI/chat selectors', () => {
  // jsdom does not run CSS animations; browser-computed timings are checked separately.
  expect(css).toContain('li:nth-child(-n + 6)');
  expect(css).toContain('li:nth-child(-n + 4)');
  expect(css).toContain('height: var(--radix-accordion-content-height)');
  expect(css).toContain('::details-content');
  expect(css).toContain('content-visibility 280ms allow-discrete');
  expect(css).toContain('transform 480ms');
  expect(css).toContain("[data-indeterminate='true']");
  expect(css).toContain('@media (prefers-reduced-motion: reduce)');
  expect(css).toContain('animation: none !important');
  expect(css).toContain('transition: none !important');
  expect(css).toContain('@media (forced-colors: active)');
  expect(css).not.toMatch(/\.scan-a1-detail\s+(?:\*|:is\(a)|scan-a1__ai|scan-summary|scan-chat|remediation/);
});
