import { findErrorToast, mountAiToasts } from './scans/aiToasts';
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { RouteLoading } from '@/shared/ui/loading/RouteLoading';
import { DemoAuthPage } from '@/pages/auth/DemoAuthPage';
import { ScanReportOverview } from '@/pages/scans/detail/ScanReportOverview/ScanReportOverview';
import { VulnAdvisoryCard } from '@/features/scans/report/advisory';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import type { ScanStatus, VulnFinding } from '@/shared/api/scans/scanTransport';

const fetchMock = vi.fn<typeof fetch>();
const clients: QueryClient[] = [];
const identity = { id: 'synthetic-ux-owner', email: 'synthetic-ux@example.invalid' };
const response = (status: number, body?: object) =>
  new Response(body ? JSON.stringify(body) : null, {
    status,
    headers: { 'content-type': 'application/json' },
  });

function mockAccountApi(handleAuth: typeof fetch) {
  fetchMock.mockImplementation(async (input, init) => {
    if (String(input) === '/api/v1/auth/chat-consent' && init?.method === 'GET') {
      return response(404);
    }

    if (String(input) === '/api/v1/auth/ai-usage' && init?.method === 'GET') {
      const subject = scanSession().subject;

      if (!subject) {
        throw new Error('Account usage requested without a confirmed owner');
      }

      const usedMicros = subject === identity.id ? 1_000_000 : 2_000_000;

      return response(200, {
        subject,
        available: true,
        lifetimeBudget: {
          limitMicros: 10_000_000,
          usedMicros,
          heldMicros: 500_000,
          remainingMicros: 10_000_000 - usedMicros - 500_000,
        },
      });
    }

    return handleAuth(input, init);
  });
}

function callsTo(path: string, method = 'GET') {
  return fetchMock.mock.calls.filter(
    ([input, init]) => String(input) === path && (init?.method ?? 'GET') === method,
  );
}

function expectNoAccountData() {
  expect(screen.queryByText(identity.email)).toBeNull();
  expect(document.getElementById('account-ai-limits')).toBeNull();
  expect(screen.queryByLabelText('Использование ИИ')).toBeNull();
  expect(screen.queryByRole('progressbar', { name: 'Остаток лимита ИИ' })).toBeNull();
  expect(screen.queryByText(/≈ 1\s275 ₽/)).toBeNull();
}

function mountAccount(mode: 'account' | 'login' = 'account') {
  vi.stubGlobal('fetch', fetchMock);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  clients.push(client);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/${mode}`]}>
        <Routes>
          <Route path="/account" element={<DemoAuthPage mode="account" />} />
          <Route path="/login" element={<DemoAuthPage mode="login" />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

  return client;
}

afterEach(() => {
  cleanup();
  for (const client of clients.splice(0)) {
    client.clear();
  }
  transitionScanSession(null, new QueryClient(), true);
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  localStorage.clear();
  vi.restoreAllMocks();
});

it('route loading politely announces readiness without fictional percentage or estimate', () => {
  render(<RouteLoading />);
  expect(screen.getByRole('main', { name: 'Загрузка страницы' })).toBeVisible();
  expect(screen.getByRole('status')).toHaveAttribute('aria-live', 'polite');
  expect(screen.getByRole('status')).toHaveTextContent('Загружаем страницу');
  expect(screen.queryByRole('progressbar')).toBeNull();
  expect(document.body.textContent).not.toMatch(/\d+%|\d+ секунд/);
});
it('pending identity hides private controls, then confirmed anonymous goes to login', async () => {
  let finish!: (value: Response) => void;
  mockAccountApi(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const client = mountAccount();
  client.setQueryDefaults(['unrelated-public'], { gcTime: Infinity });
  client.setQueryData(['unrelated-public'], 'preserved');
  expect(await screen.findByRole('status')).toHaveTextContent('Проверяем вход');
  expect(screen.queryByLabelText('Текущий пароль')).toBeNull();
  expectNoAccountData();
  expect(callsTo('/api/v1/auth/me')).toHaveLength(1);
  expect(callsTo('/api/v1/auth/ai-usage')).toHaveLength(0);
  await act(async () => finish(response(401)));
  expect(await screen.findByRole('button', { name: 'Войти' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'Зарегистрироваться' })).toBeVisible();
  expect(client.getQueryData(['unrelated-public'])).toBe('preserved');
  expect(callsTo('/api/v1/auth/me')).toHaveLength(1);
  expect(callsTo('/api/v1/auth/ai-usage')).toHaveLength(0);
  expect(
    fetchMock.mock.calls.every(
      ([path, init]) => String(path) === '/api/v1/auth/me' && (init?.method ?? 'GET') === 'GET',
    ),
  ).toBe(true);
});
it('verified account uses collapsed disclosures and one-attempt confirmation reset on draft edits', async () => {
  mockAccountApi(async () => response(200, identity));
  mountAccount();
  expect(await screen.findByText(identity.email)).toBeVisible();
  expect(await screen.findByRole('progressbar', { name: 'Остаток лимита ИИ' })).toHaveAttribute(
    'aria-valuenow',
    '85',
  );
  const summary = screen.getByText('Сменить пароль', { selector: 'summary span' });
  expect(summary.closest('details')).not.toHaveAttribute('open');
  const preferences = screen.getAllByText('Настройки отчётов').find((node) => node.closest('summary'))!;
  expect(preferences.closest('details')).not.toHaveAttribute('open');
  fireEvent.click(summary);
  const form = screen.getByRole('form', { name: 'Смена пароля' });
  expect(form).not.toHaveTextContent(/все сеансы/i);
  fireEvent.change(within(form).getByLabelText('Текущий пароль'), {
    target: { value: 'synthetic-old-password' },
  });
  fireEvent.change(within(form).getByLabelText('Новый пароль'), {
    target: { value: 'synthetic-new-password' },
  });
  fireEvent.change(within(form).getByLabelText('Повторите новый пароль'), {
    target: { value: 'synthetic-new-password' },
  });
  fireEvent.submit(form);
  expect(callsTo('/api/v1/auth/me')).toHaveLength(1);
  expect(callsTo('/api/v1/auth/ai-usage')).toHaveLength(1);
  expect(callsTo('/api/v1/auth/change-password', 'POST')).toHaveLength(0);
  expect(screen.getByRole('dialog')).toHaveAccessibleDescription(/все сеансы аккаунта завершатся/i);
  fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
  fireEvent.change(within(form).getByLabelText('Новый пароль'), {
    target: { value: 'changed-synthetic-password' },
  });
  fireEvent.submit(form);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(callsTo('/api/v1/auth/me')).toHaveLength(1);
  expect(callsTo('/api/v1/auth/ai-usage')).toHaveLength(1);
  expect(callsTo('/api/v1/auth/change-password', 'POST')).toHaveLength(0);
  expect(
    fetchMock.mock.calls.every(
      ([path, init]) =>
        ['/api/v1/auth/me', '/api/v1/auth/ai-usage', '/api/v1/auth/chat-consent'].includes(String(path)) &&
        (init?.method ?? 'GET') === 'GET',
    ),
  ).toBe(true);
  expect(callsTo('/api/v1/auth/ai-usage')[0][1]).toMatchObject({
    method: 'GET',
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
  });
});
it('login pending locks duplicate submit; invalid credentials retain draft and never retry POST', async () => {
  let finish!: (value: Response) => void;
  mockAccountApi(async (_input, init) =>
    init?.method === 'POST'
      ? new Promise((resolve) => {
          finish = resolve;
        })
      : response(401),
  );
  mountAccount('login');
  const email = screen.getByLabelText('Email'),
    password = screen.getByLabelText('Пароль');
  fireEvent.change(email, { target: { value: identity.email } });
  fireEvent.change(password, { target: { value: 'synthetic-login-password' } });
  const form = email.closest('form')!;
  fireEvent.submit(form);
  fireEvent.submit(form);
  await waitFor(() => expect(finish).toBeTypeOf('function'));
  expect(email).toBeDisabled();
  expect(password).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Войти' })).toBeDisabled();
  mountAiToasts();
  await act(async () => finish(response(401, { errorCode: 'INVALID_CREDENTIALS' })));
  expect(await findErrorToast('Неверный email или пароль.')).toBeVisible();
  expect(email).toHaveValue(identity.email);
  expect(password).toHaveValue('synthetic-login-password');
  expect(callsTo('/api/v1/auth/login', 'POST')).toHaveLength(1);
  expect(callsTo('/api/v1/auth/ai-usage')).toHaveLength(0);
  expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1);
});
it('partial overview preserves checked zero, unknown failures, visible next steps and exact singular', () => {
  const status: ScanStatus = {
    scanId: 'synthetic',
    state: 'partial',
    checks: ['secret', 'vuln', 'config'],
    perCheck: {
      secret: { check: 'secret', coverage: 'image', outcome: 'checked', findingCount: 1 },
      vuln: { check: 'vuln', coverage: 'image', outcome: 'failed', errorCode: 'SCAN_FAILED' },
      config: { check: 'config', coverage: 'image', outcome: 'checked', findingCount: 0 },
    },
  };
  const findings = vi.fn(),
    coverage = vi.fn();
  render(<ScanReportOverview status={status} onShowFindings={findings} onShowCoverage={coverage} />);
  const row = (name: string) => screen.getByText(name, { exact: true }).closest('div')!;
  expect(row('Уязвимости пакетов')).toHaveAttribute('data-result', 'unknown');
  expect(row('Уязвимости пакетов')).toHaveTextContent('Не удалось проверить');
  expect(row('Настройки образа')).toHaveAttribute('data-result', 'zero');
  expect(row('Настройки образа')).toHaveTextContent('0 замечаний');
  expect.soft(row('Возможные секреты')).toHaveTextContent('1 находка');
  expect.soft(document.body.textContent).not.toContain('1 находок');
  expect(screen.getByRole('heading', { name: 'Итоги проверки' })).toBeVisible();
  const actions = screen.getByRole('region', { name: 'Что требует внимания' });
  const findingsLink = within(actions).getByRole('link', { name: 'Посмотреть возможные секреты' });
  expect(findingsLink).toHaveAttribute('href', '#scan-report-secrets');
  fireEvent.click(findingsLink);
  expect(findings).toHaveBeenCalledWith('secret');
  const coverageLink = screen.getByRole('link', { name: 'Что осталось непроверенным' });
  expect(coverageLink).toHaveAttribute('href', '#scan-a1-coverage');
  fireEvent.click(coverageLink);
  expect(coverage).toHaveBeenCalledTimes(1);
});
// Owner-scoped disclosure/draft regression, selected independently from report tests.
it('background identity GET hides private data then restores same-owner context/draft but clears changed owner without POST', async () => {
  let finish!: (value: Response) => void;
  const me = vi.fn<typeof fetch>().mockResolvedValueOnce(response(200, identity));
  mockAccountApi(me);
  const client = mountAccount();
  await screen.findByText(identity.email);
  expect(await screen.findByRole('progressbar', { name: 'Остаток лимита ИИ' })).toHaveAttribute(
    'aria-valuenow',
    '85',
  );
  const summary = () => screen.getByText('Сменить пароль', { selector: 'summary span' }).closest('summary')!;
  fireEvent.click(summary());
  fireEvent.change(screen.getByLabelText('Текущий пароль', { exact: true }), {
    target: { value: 'synthetic-preserved-current' },
  });
  fireEvent.change(screen.getByLabelText('Новый пароль', { exact: true }), {
    target: { value: 'synthetic-preserved-new' },
  });
  fireEvent.change(screen.getByLabelText('Повторите новый пароль', { exact: true }), {
    target: { value: 'synthetic-preserved-new' },
  });
  const preferences = screen
    .getAllByText('Настройки отчётов')
    .find((node) => node.closest('summary'))!
    .closest('details')!;
  fireEvent.click(preferences.querySelector('summary')!);
  for (const [index, next] of [
    identity,
    { id: 'synthetic-next-owner', email: 'next-owner@example.invalid' },
  ].entries()) {
    me.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    await act(async () => {
      void client.refetchQueries({ queryKey: ['demo-auth', 'me'], exact: true });
    });
    await waitFor(() => expect(client.getQueryState(['demo-auth', 'me'])?.fetchStatus).toBe('fetching'));
    expectNoAccountData();
    expect(callsTo('/api/v1/auth/me')).toHaveLength(index + 2);
    expect(callsTo('/api/v1/auth/ai-usage')).toHaveLength(index + 1);
    expect(screen.queryByRole('form', { name: 'Смена пароля' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Выйти из аккаунта' })).toBeNull();
    await act(async () => finish(response(200, next)));
    await screen.findByText(next.email);
    expect(await screen.findByRole('progressbar', { name: 'Остаток лимита ИИ' })).toHaveAttribute(
      'aria-valuenow',
      next.id === identity.id ? '85' : '75',
    );
    expect(callsTo('/api/v1/auth/ai-usage')).toHaveLength(index + 2);

    if (next.id === identity.id) {
      expect(summary().closest('details')).toHaveAttribute('open');
      expect(screen.getByLabelText('Текущий пароль', { exact: true })).toHaveValue(
        'synthetic-preserved-current',
      );
      expect(screen.getByLabelText('Новый пароль', { exact: true })).toHaveValue('synthetic-preserved-new');
      expect(screen.getByLabelText('Повторите новый пароль', { exact: true })).toHaveValue(
        'synthetic-preserved-new',
      );
      const restored = screen
        .getAllByText('Настройки отчётов')
        .find((node) => node.closest('summary'))!
        .closest('details')!;
      expect.soft(restored, 'Same-owner report-preferences disclosure context').toHaveAttribute('open');
    } else {
      expect(summary().closest('details')).not.toHaveAttribute('open');
      fireEvent.click(summary());
      expect(screen.getByLabelText('Текущий пароль', { exact: true })).toHaveValue('');
      expect(screen.getByLabelText('Новый пароль', { exact: true })).toHaveValue('');
      expect(screen.getByLabelText('Повторите новый пароль', { exact: true })).toHaveValue('');
    }
  }
  expect(callsTo('/api/v1/auth/me')).toHaveLength(3);
  expect(callsTo('/api/v1/auth/ai-usage')).toHaveLength(3);
  expect(
    fetchMock.mock.calls.every(
      ([path, init]) =>
        ['/api/v1/auth/me', '/api/v1/auth/ai-usage', '/api/v1/auth/chat-consent'].includes(String(path)) &&
        (init?.method ?? 'GET') === 'GET',
    ),
  ).toBe(true);
  expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(0);
});
it('DLA is a Debian bulletin not a CVE/NVD link; overview counts findings rather than unique CVEs', () => {
  const finding: VulnFinding = {
    findingId: 'synthetic-dla',
    cveId: 'DLA-3500-1',
    ecosystem: 'deb',
    packageName: 'synthetic-package',
    installedVersion: '1.0',
    fixedVersion: '1.1',
    severity: 'HIGH',
  };
  const status: ScanStatus = {
    scanId: 'synthetic-dla-report',
    state: 'completed',
    checks: ['vuln'],
    perCheck: {
      vuln: { check: 'vuln', coverage: 'image', outcome: 'checked', findingCount: 2 },
    },
  };
  const view = render(
    <>
      <ScanReportOverview status={status} onShowFindings={vi.fn()} onShowCoverage={vi.fn()} />
      <ul>
        <VulnAdvisoryCard finding={finding} />
        <VulnAdvisoryCard finding={{ ...finding, findingId: 'synthetic-cve', cveId: 'CVE-2026-1234' }} />
      </ul>
    </>,
  );
  const rows = view.container.querySelectorAll('.scan-vuln-row');
  expect(within(rows[0] as HTMLElement).getByRole('button', { name: 'Подробности находки' })).toBeVisible();
  expect(within(rows[1] as HTMLElement).getByRole('button', { name: 'Подробности находки' })).toBeVisible();
  expect(rows[0]).toHaveTextContent('Бюллетень Debian DLA (не CVE)');
  expect(rows[0].querySelector('a[href*="nvd.nist.gov"], a[href*="cve.org"]')).toBeNull();
  expect(within(rows[1] as HTMLElement).getByRole('link', { name: 'NVD · открыть запись' })).toHaveAttribute(
    'href',
    'https://nvd.nist.gov/vuln/detail/CVE-2026-1234',
  );
  const count = screen.getByText('Уязвимости пакетов', { exact: true }).closest('div')!;
  expect(count).toHaveTextContent('2 находки');
  expect(count).not.toHaveTextContent(/2 CVE|2 уникальн/);
});
it('legacy missing coverage is unknown rather than fabricated zero or a safety guarantee', () => {
  render(
    <ScanReportOverview
      status={{ scanId: 'legacy', state: 'completed' }}
      onShowFindings={vi.fn()}
      onShowCoverage={vi.fn()}
    />,
  );
  expect(document.querySelectorAll('[data-result="unknown"]')).toHaveLength(4);
  expect(document.querySelectorAll('[data-result="zero"]')).toHaveLength(0);
  expect(screen.getByRole('heading', { name: 'Итоги проверки' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'Что осталось непроверенным' })).toHaveAttribute(
    'href',
    '#scan-a1-coverage',
  );
});
