import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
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
  const promise = new Promise<Response>((done) => {
    resolve = done;
  });

  return { promise, resolve };
}

function mountAccount(fetchMock: typeof fetch) {
  vi.stubGlobal('fetch', fetchMock);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  clients.push(client);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/account']}>
        <Routes>
          <Route path="/account" element={<DemoAuthPage mode="account" />} />
          <Route path="/login" element={<LoginDestination />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

  return client;
}

function LoginDestination() {
  const { state } = useLocation();

  return <output aria-label="После входа">{state?.returnTo}</output>;
}

function expectPrivateLoading() {
  const region = screen.getByRole('region', { name: 'Проверка входа' });
  expect(region).toBeVisible();
  const status = within(region).getByRole('status');
  expect(status).toHaveTextContent('Проверяем вход…');
  expect(status).toHaveAttribute('aria-atomic', 'true');
  expect(screen.queryByText(owner.email)).not.toBeInTheDocument();
  expect(screen.queryByRole('form', { name: 'Смена пароля' })).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Текущий пароль', { exact: true })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Выйти из аккаунта' })).not.toBeInTheDocument();
  expect(document.getElementById('account-ai-limits')).toBeNull();
  expect(document.getElementById('account-chat-consent')).toBeNull();
  expect(screen.queryByLabelText('Использование ИИ')).not.toBeInTheDocument();
  expect(screen.queryByRole('progressbar', { name: 'Остаток лимита ИИ' })).not.toBeInTheDocument();
  expect(screen.queryByText(/≈ 1\s275 ₽/)).not.toBeInTheDocument();
  expect(
    region.querySelector('[class*="placeholder"], [class*="skeleton"], [data-slot="skeleton"]'),
  ).toBeNull();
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
  return fetchMock.mock.calls.filter(
    ([input, init]) => String(input) === path && (init?.method ?? 'GET') === method,
  );
}

afterEach(() => {
  cleanup();
  for (const client of clients.splice(0)) {
    transitionScanSession(null, client, true);
    client.clear();
  }
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it.each(['selection', 'budget', 'dialog', 'moved', 'switched'] as const)(
  'restores same-session account context after hiding all controls during /me: %s',
  async (kind) => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    const request = deferredResponse();
    const fetchMock = accountRequests(request, true);
    const client = mountAccount(fetchMock);
    await screen.findByText(owner.email);
    const budget = await screen.findByText('Подробности лимита');
    const repeat = () => screen.getByLabelText('Повторите новый пароль');

    if (kind === 'budget') {
      fireEvent.click(budget);
      budget.focus();
    } else {
      fireEvent.click(document.getElementById('account-password-section')!);
      const password = 'synthetic-new-input';
      for (const field of [
        screen.getByLabelText('Текущий пароль'),
        screen.getByLabelText('Новый пароль'),
        repeat(),
      ]) {
        fireEvent.change(field, { target: { value: password } });
      }

      if (kind === 'dialog') {
        fireEvent.click(screen.getByRole('button', { name: 'Сменить пароль' }));
        screen.getByRole('button', { name: 'Сменить пароль и выйти' }).focus();
      } else {
        repeat().focus();
        (repeat() as HTMLInputElement).setSelectionRange(3, 6, 'backward');
      }
    }

    await act(async () => {
      void client.refetchQueries({ queryKey: ['demo-auth', 'me'], exact: true });
    });
    await screen.findByRole('region', { name: 'Проверка входа' });
    expectPrivateLoading();
    expect(screen.queryByRole('dialog')).toBeNull();
    const headerLink = screen.getByRole('link', { name: 'Мои проверки' });

    if (kind === 'moved') {
      headerLink.focus();
    }

    const next = kind === 'switched' ? { id: 'other-owner', email: 'other@example.invalid' } : owner;
    await act(async () => {
      request.resolve(response(200, next));
    });
    await screen.findByText(next.email);

    if (kind === 'switched') {
      expect(document.getElementById('account-password-section')?.closest('details')).not.toHaveAttribute(
        'open',
      );
      expect(repeat()).not.toHaveFocus();
      expect(repeat()).toHaveValue('');
    } else if (kind === 'budget') {
      const restored = await screen.findByText('Подробности лимита');
      expect(restored).toHaveFocus();
      expect(restored.closest('details')).toHaveAttribute('open');
    } else if (kind === 'dialog') {
      expect(await screen.findByRole('button', { name: 'Сменить пароль и выйти' })).toHaveFocus();
    } else if (kind === 'moved') {
      expect(headerLink).toHaveFocus();
    } else {
      expect(repeat()).toHaveFocus();
      expect(repeat()).toMatchObject({ selectionStart: 3, selectionEnd: 6, selectionDirection: 'backward' });
    }

    expect(fetchMock.mock.calls.every(([, init]) => (init?.method ?? 'GET') === 'GET')).toBe(true);
  },
);

it('account loading keeps private data hidden and replaces a confirmed guest route with login', async () => {
  const request = deferredResponse();
  const fetchMock = accountRequests(request);
  mountAccount(fetchMock);
  expectPrivateLoading();
  expect(callsTo(fetchMock, '/api/v1/auth/me')).toHaveLength(1);
  expect(callsTo(fetchMock, '/api/v1/auth/ai-usage')).toHaveLength(0);
  expect(callsTo(fetchMock, '/api/v1/auth/chat-consent')).toHaveLength(0);

  await act(async () => {
    request.resolve(response(401));
  });

  expect(await screen.findByLabelText('После входа')).toHaveTextContent(/^\/account$/);
  expect(screen.queryByRole('region', { name: 'Проверка входа' })).not.toBeInTheDocument();
  expect(callsTo(fetchMock, '/api/v1/auth/me')).toHaveLength(1);
  expect(callsTo(fetchMock, '/api/v1/auth/ai-usage')).toHaveLength(0);
  expect(
    fetchMock.mock.calls.every(
      ([path, init]) => String(path) === '/api/v1/auth/me' && (init?.method ?? 'GET') === 'GET',
    ),
  ).toBe(true);
});

it('account revalidation hides an existing owner behind placeholder-free privacy status until me resolves', async () => {
  const request = deferredResponse();
  const fetchMock = accountRequests(request, true);
  const client = mountAccount(fetchMock);
  expect(await screen.findByText(owner.email)).toBeVisible();
  expect(await screen.findByRole('progressbar', { name: 'Остаток лимита ИИ' })).toHaveAttribute(
    'aria-valuenow',
    '85',
  );
  expect(screen.getByText(/≈ 1\s275 ₽/)).toBeVisible();
  const consent = await screen.findByRole('region', { name: 'Согласие на ИИ-чат' });
  expect(consent).toHaveAttribute('id', 'account-chat-consent');
  expect(within(consent).getByRole('button', { name: 'Отозвать согласие на ИИ-чат' })).toBeVisible();
  const consentStatus = within(consent).getByRole('status');
  expect(consentStatus).toHaveClass('sr-only');
  expect(consentStatus).toHaveTextContent(/^Согласие сохранено\.$/);
  expect(callsTo(fetchMock, '/api/v1/auth/chat-consent')).toHaveLength(1);
  expect(callsTo(fetchMock, '/api/v1/auth/me')).toHaveLength(1);
  expect(callsTo(fetchMock, '/api/v1/auth/ai-usage')).toHaveLength(1);

  let result!: ReturnType<typeof revalidateBrowserSession>;
  act(() => {
    result = revalidateBrowserSession(client);
  });
  const settled = result.then(
    (value) => ({ value }),
    (error) => ({ error }),
  );
  try {
    expectPrivateLoading();
    await waitFor(() => expect(callsTo(fetchMock, '/api/v1/auth/me')).toHaveLength(2));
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
  expect(await screen.findByRole('progressbar', { name: 'Остаток лимита ИИ' })).toHaveAttribute(
    'aria-valuenow',
    '85',
  );
  expect(callsTo(fetchMock, '/api/v1/auth/me')).toHaveLength(2);
  expect(callsTo(fetchMock, '/api/v1/auth/ai-usage')).toHaveLength(2);
  expect(callsTo(fetchMock, '/api/v1/auth/chat-consent')).toHaveLength(2);
  expect(await screen.findByRole('region', { name: 'Согласие на ИИ-чат' })).toBeVisible();
  expect(
    fetchMock.mock.calls.every(
      ([path, init]) =>
        ['/api/v1/auth/me', '/api/v1/auth/ai-usage', '/api/v1/auth/chat-consent'].includes(String(path)) &&
        (init?.method ?? 'GET') === 'GET',
    ),
  ).toBe(true);
  for (const [, init] of callsTo(fetchMock, '/api/v1/auth/ai-usage')) {
    expect(init).toMatchObject({
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
    });
  }
});
