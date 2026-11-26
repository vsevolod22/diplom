import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { DemoAuthPage } from '@/pages/auth/DemoAuthPage';
import { revalidateBrowserSession } from '@/shared/api/auth/revalidateBrowserSession';
import { transitionScanSession } from '@/shared/api/auth/scanSession';

const owner = { id: 'loading-only-owner', email: 'loading-only@example.invalid' };
const clients: QueryClient[] = [];

function response(status: number, body?: object) {
  return new Response(body ? JSON.stringify(body) : null, {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function deferredResponse() {
  let resolve!: (value: Response) => void;
  const promise = new Promise<Response>(done => { resolve = done; });
  return { promise, resolve };
}

function mountAccount(fetchMock: typeof fetch) {
  vi.stubGlobal('fetch', fetchMock);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  clients.push(client);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/account']}>
        <DemoAuthPage mode="account" />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return client;
}

function expectPrivateLoading(message = 'Проверяем сессию…') {
  const region = screen.getByRole('region', { name: 'Проверка входа' });
  expect(region).toBeVisible();
  const status = within(region).getByRole('status');
  expect(status).toHaveTextContent(message);
  expect(status).toHaveAttribute('aria-atomic', 'true');
  expect(within(region).getByText('Данные аккаунта скрыты до успешной проверки.')).toBeVisible();
  expect(screen.queryByText(owner.email)).not.toBeInTheDocument();
  expect(screen.queryByRole('form', { name: 'Смена пароля' })).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Текущий пароль', { exact: true })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Выйти из аккаунта' })).not.toBeInTheDocument();
  expect(document.getElementById('account-ai-limits')).toBeNull();
  expect(document.getElementById('account-chat-consent')).toBeNull();
  expect(screen.queryByLabelText('Использование ИИ')).not.toBeInTheDocument();
  expect(screen.queryByRole('progressbar', { name: 'Остаток лимита ИИ' })).not.toBeInTheDocument();
  expect(screen.queryByText(/≈ 1\s275 ₽/)).not.toBeInTheDocument();
  expect(region.querySelector('[class*="placeholder"], [class*="skeleton"], [data-slot="skeleton"]')).toBeNull();
}

function accountRequests(request: ReturnType<typeof deferredResponse>, initiallyAuthenticated = false) {
  let meReads = 0;
  return vi.fn<typeof fetch>(async (input, init) => {
    const path = String(input);
    if ((init?.method ?? 'GET') === 'GET') {
      if (path === '/api/v1/auth/me') {
        meReads++;
        return initiallyAuthenticated && meReads === 1 ? response(200, owner) : request.promise;
      }
      if (path === '/api/v1/auth/chat-consent') {
        return response(200, { subject: owner.id, policyVersion: 'a'.repeat(64), revision: '1'.repeat(32) });
      }
      if (path === '/api/v1/auth/ai-usage') {
        return response(200, {
          subject: owner.id,
          available: true,
          lifetimeBudget: {
            limitMicros: 10_000_000,
            usedMicros: 1_000_000,
            heldMicros: 500_000,
            remainingMicros: 8_500_000,
          },
        });
      }
    }
    throw new Error(`Unexpected request in account loading test: ${path}`);
  });
}

function callsTo(fetchMock: ReturnType<typeof accountRequests>, path: string, method = 'GET') {
  return fetchMock.mock.calls.filter(([input, init]) =>
    String(input) === path && (init?.method ?? 'GET') === method);
}

afterEach(() => {
  cleanup();
  for (const client of clients.splice(0)) {
    transitionScanSession(null, client, true);
    client.clear();
  }
  vi.unstubAllGlobals();
});

it('account initial loading preserves privacy labels without hidden skeleton placeholders', async () => {
  const request = deferredResponse();
  const fetchMock = accountRequests(request);
  mountAccount(fetchMock);
  expectPrivateLoading();
  expect(callsTo(fetchMock, '/api/v1/auth/me')).toHaveLength(1);
  expect(callsTo(fetchMock, '/api/v1/auth/ai-usage')).toHaveLength(0);
  expect(callsTo(fetchMock, '/api/v1/auth/chat-consent')).toHaveLength(0);

  await act(async () => { request.resolve(response(401)); });

  expect(await screen.findByRole('link', { name: 'Войти' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'Создать аккаунт' })).toBeVisible();
  expect(screen.queryByRole('region', { name: 'Проверка входа' })).not.toBeInTheDocument();
  expect(callsTo(fetchMock, '/api/v1/auth/me')).toHaveLength(1);
  expect(callsTo(fetchMock, '/api/v1/auth/ai-usage')).toHaveLength(0);
  expect(fetchMock.mock.calls.every(([path, init]) =>
    String(path) === '/api/v1/auth/me' && (init?.method ?? 'GET') === 'GET')).toBe(true);
});

it('account revalidation hides an existing owner behind placeholder-free privacy status until me resolves', async () => {
  const request = deferredResponse();
  const fetchMock = accountRequests(request, true);
  const client = mountAccount(fetchMock);
  expect(await screen.findByText(owner.email)).toBeVisible();
  expect(await screen.findByRole('progressbar', { name: 'Остаток лимита ИИ' })).toHaveAttribute('aria-valuenow', '85');
  expect(screen.getByText(/≈ 1\s275 ₽/)).toBeVisible();
  const consent = await screen.findByRole('region', { name: 'Согласие на ИИ-чат' });
  expect(consent).toHaveAttribute('id', 'account-chat-consent');
  expect(within(consent).getByRole('button', { name: 'Отозвать согласие' })).toBeVisible();
  const consentStatus = within(consent).getByRole('status');
  expect(consentStatus).toHaveClass('sr-only');
  expect(consentStatus).toHaveTextContent(/^Согласие сохранено\.$/);
  expect(callsTo(fetchMock, '/api/v1/auth/chat-consent')).toHaveLength(1);
  expect(callsTo(fetchMock, '/api/v1/auth/me')).toHaveLength(1);
  expect(callsTo(fetchMock, '/api/v1/auth/ai-usage')).toHaveLength(1);

  let result!: ReturnType<typeof revalidateBrowserSession>;
  act(() => { result = revalidateBrowserSession(client); });
  const settled = result.then(value => ({ value }), error => ({ error }));
  try {
    expectPrivateLoading('Подтверждаем сессию…');
    await waitFor(() => {
      const region = screen.getByRole('region', { name: 'Проверка входа' });
      expect(within(region).getByRole('status')).toHaveTextContent('Проверяем сессию…');
    });
    expectPrivateLoading();
    expect(callsTo(fetchMock, '/api/v1/auth/me')).toHaveLength(2);
    expect(callsTo(fetchMock, '/api/v1/auth/ai-usage')).toHaveLength(1);
    expect(callsTo(fetchMock, '/api/v1/auth/chat-consent')).toHaveLength(1);
  } finally {
    await act(async () => {
      request.resolve(response(200, owner));
      expect(await settled).toEqual({ value: owner });
    });
  }

  expect(await screen.findByText(owner.email)).toBeVisible();
  expect(screen.queryByRole('region', { name: 'Проверка входа' })).not.toBeInTheDocument();
  expect(await screen.findByRole('progressbar', { name: 'Остаток лимита ИИ' })).toHaveAttribute('aria-valuenow', '85');
  expect(callsTo(fetchMock, '/api/v1/auth/me')).toHaveLength(2);
  expect(callsTo(fetchMock, '/api/v1/auth/ai-usage')).toHaveLength(2);
  expect(callsTo(fetchMock, '/api/v1/auth/chat-consent')).toHaveLength(2);
  expect(await screen.findByRole('region', { name: 'Согласие на ИИ-чат' })).toBeVisible();
  expect(fetchMock.mock.calls.every(([path, init]) =>
    ['/api/v1/auth/me', '/api/v1/auth/ai-usage', '/api/v1/auth/chat-consent'].includes(String(path)) &&
    (init?.method ?? 'GET') === 'GET')).toBe(true);
  for (const [, init] of callsTo(fetchMock, '/api/v1/auth/ai-usage')) {
    expect(init).toMatchObject({ method: 'GET', credentials: 'same-origin', cache: 'no-store', redirect: 'error' });
  }
});
