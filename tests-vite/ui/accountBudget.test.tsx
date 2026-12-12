import '@testing-library/jest-dom/vitest';
import { QueryClient } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AccountBudgetPanel } from '@/features/auth/ui/AccountBudgetPanel/AccountBudgetPanel';
import {
  accountBudgetSchema,
  approximateBudgetRub,
  budgetSegments,
  createAccountBudgetClient,
  formatBudgetUsd,
} from '@/features/auth/accountBudget';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { readReportPreferences } from '@/shared/api/preferences/reportPreferences';

const endpoint = '/api/v1/auth/ai-usage';
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
function payload(limitMicros = 10_000_000, subject = 'budget-owner') {
  return {
    subject,
    available: true,
    lifetimeBudget: {
      limitMicros,
      usedMicros: 1_000_000,
      heldMicros: 500_000,
      remainingMicros: limitMicros - 1_500_000,
    },
  };
}
const text = (node: HTMLElement) => node.textContent?.replace(/\s/g, ' ');
const totals = () => within(screen.getByLabelText('Использование ИИ')).getAllByRole('definition').map(text);

beforeEach(() => {
  localStorage.clear();
  transitionScanSession('budget-owner', new QueryClient(), true);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('starts unknown and reads only the cookie-auth account endpoint, never inferring a full balance or consent', async () => {
  let finish!: (response: Response) => void;
  const fetcher = vi.fn<typeof fetch>(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  vi.stubGlobal('fetch', fetcher);
  const before = readReportPreferences();
  render(<AccountBudgetPanel subject="budget-owner" />);
  expect(screen.getByRole('status')).toHaveTextContent('Загружаем лимиты');
  expect(screen.getByRole('region', { name: 'Лимиты ИИ' })).toHaveAttribute('aria-busy', 'true');
  expect(screen.queryByRole('definition')).not.toBeInTheDocument();
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  expect(screen.queryByText(/1\s500/)).not.toBeInTheDocument();
  const refresh = screen.getByRole('button', { name: 'Обновить лимиты' });
  expect(refresh).toHaveAttribute('aria-disabled', 'true');
  refresh.focus();
  fireEvent.click(refresh);
  expect(refresh).toHaveFocus();
  expect(fetcher).toHaveBeenCalledExactlyOnceWith(
    endpoint,
    expect.objectContaining({
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      signal: expect.any(AbortSignal),
    }),
  );
  await act(async () => finish(json(payload())));
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '85');
  expect(readReportPreferences()).toEqual(before);
  expect(localStorage.length).toBe(0);
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it.each([
  [5_000_000, '≈ 750 ₽', '$5', '≈ 525 ₽', '70'],
  [10_000_000, '≈ 1 500 ₽', '$10', '≈ 1 275 ₽', '85'],
] as const)(
  'uses the actual %i limit and remaining; exact USD stays in collapsed profile details',
  async (limit, rub, usd, remaining, percent) => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async () => json(payload(limit))),
    );
    render(<AccountBudgetPanel subject="budget-owner" />);
    const progress = await screen.findByRole('progressbar', { name: 'Остаток лимита ИИ' });
    expect(screen.getByText(rub, { selector: '.demo-auth__budget-amount' })).toBeVisible();
    expect(totals()).toEqual([remaining, '≈ 150 ₽', '≈ 75 ₽']);
    expect(progress).toHaveAttribute('aria-valuenow', percent);
    expect(progress.getAttribute('aria-valuetext')?.replace(/\s/g, ' ')).toBe(`${remaining} из ${rub}`);
    expect(screen.getByText('Оценка, не баланс')).toBeVisible();
    expect(screen.getByText(usd, { exact: true })).not.toBeVisible();
    expect(screen.getByText(/условный курс/)).not.toBeVisible();
    fireEvent.click(screen.getByText('Подробности лимита'));
    expect(screen.getByText(usd, { exact: true })).toBeVisible();
    expect(screen.getByText(/неподтверждённый расход/)).toBeVisible();
    expect(
      screen.getByText(/резерв|Резерв/, { selector: '.demo-auth__budget-details p:last-child' }),
    ).toHaveTextContent('Резерв уже вычтен из остатка');
  },
);

it('shows reserved and used amounts distinctly, including reservation-only exhaustion', async () => {
  const data = payload();
  data.lifetimeBudget = {
    limitMicros: 10_000_000,
    usedMicros: 0,
    heldMicros: 10_000_000,
    remainingMicros: 0,
  };
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async () => json(data)),
  );
  render(<AccountBudgetPanel subject="budget-owner" />);
  const bar = await screen.findByRole('progressbar');
  expect(totals()).toEqual(['≈ 0 ₽', '≈ 0 ₽', '≈ 1 500 ₽']);
  expect(bar).toHaveAttribute('aria-valuenow', '0');
  expect(bar.querySelector('.demo-auth__budget-segment--held')).toHaveStyle({ width: '100%' });
  expect(bar.querySelector('.demo-auth__budget-segment--used')).toHaveStyle({ width: '0%' });
});

it('keeps amounts, scale, details and focus during a manual refresh, ignores duplicate clicks, then replaces them, and hides them only on error', async () => {
  let fail!: (error: Error) => void;
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(json(payload()))
    .mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          fail = reject;
        }),
    )
    .mockResolvedValueOnce(json(payload(5_000_000)));
  vi.stubGlobal('fetch', fetcher);
  render(<AccountBudgetPanel subject="budget-owner" />);
  const bar = await screen.findByRole('progressbar', { name: 'Остаток лимита ИИ' });
  expect(totals()).toEqual(['≈ 1 275 ₽', '≈ 150 ₽', '≈ 75 ₽']);
  expect(bar).toHaveAttribute('aria-valuenow', '85');
  fireEvent.click(screen.getByText('Подробности лимита'));
  expect(screen.getByText('$10', { exact: true })).toBeVisible();

  const refresh = screen.getByRole('button', { name: 'Обновить лимиты' });
  refresh.focus();
  fireEvent.click(refresh);
  expect(refresh).toHaveFocus();
  expect(refresh).toHaveAttribute('aria-disabled', 'true');
  expect(refresh).toHaveAttribute('aria-busy', 'true');
  // The old figures, the scale and the opened details stay exactly where they were.
  expect(screen.getByText('≈ 1 500 ₽', { selector: '.demo-auth__budget-amount' })).toBeVisible();
  expect(totals()).toEqual(['≈ 1 275 ₽', '≈ 150 ₽', '≈ 75 ₽']);
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '85');
  expect(screen.getByText('$10', { exact: true })).toBeVisible();
  expect(screen.queryByText('Лимиты временно недоступны.')).not.toBeInTheDocument();
  // The only progress indicator is the spinner inside the button; no block skeleton returns.
  expect(document.querySelector('.demo-auth__budget-skeleton')).toBeNull();
  expect(refresh.querySelector('.demo-auth__budget-refresh-spinner')).not.toBeNull();
  // Duplicate clicks must not start another read.
  fireEvent.click(refresh);
  fireEvent.click(refresh);
  expect(fetcher).toHaveBeenCalledTimes(2);

  await act(async () => fail(new Error('PRIVATE-provider-detail')));
  expect(screen.getByRole('status')).toHaveTextContent('Лимиты временно недоступны.');
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  expect(screen.queryByRole('definition')).not.toBeInTheDocument();
  expect(document.body).not.toHaveTextContent(/PRIVATE|1\s500|1\s275|\$10/);
  expect(refresh).toHaveFocus();

  fireEvent.click(refresh);
  await screen.findByRole('progressbar');
  expect(screen.getByText('≈ 750 ₽', { selector: '.demo-auth__budget-amount' })).toBeVisible();
  expect(totals()).toEqual(['≈ 525 ₽', '≈ 150 ₽', '≈ 75 ₽']);
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '70');
  expect(fetcher).toHaveBeenCalledTimes(3);
  expect(fetcher.mock.calls.every(([path, init]) => path === endpoint && init?.method === 'GET')).toBe(true);
});

it.each([401, 404, 503, 'unavailable'] as const)(
  'missing/unavailable account usage (%s) stays unknown with a manual retry',
  async (status) => {
    const fetcher = vi.fn<typeof fetch>(async () =>
      status === 'unavailable'
        ? json({ subject: 'budget-owner', available: false, reason: 'unavailable' })
        : json({ errorCode: 'PRIVATE-error' }, status),
    );
    vi.stubGlobal('fetch', fetcher);
    render(<AccountBudgetPanel subject="budget-owner" />);
    expect(await screen.findByText('Лимиты временно недоступны.')).toHaveAttribute('role', 'status');
    expect(screen.getByRole('button', { name: 'Обновить лимиты' })).toHaveAttribute('aria-disabled', 'false');
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.queryByRole('definition')).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/PRIVATE|1\s500|\$/);
    expect(fetcher).toHaveBeenCalledTimes(1);
  },
);

it.each(['different-owner', 'same-owner-new-login'] as const)(
  'aborts immediately and rejects ignored-abort late data after %s',
  async (mode) => {
    let finish!: (response: Response) => void;
    let oldSignal!: AbortSignal;
    const subject = mode === 'different-owner' ? 'next-owner' : 'budget-owner';
    const fetcher = vi
      .fn<typeof fetch>()
      .mockImplementationOnce((_path, init) => {
        oldSignal = init?.signal as AbortSignal;
        return new Promise((resolve) => {
          finish = resolve;
        });
      })
      .mockResolvedValueOnce(json(payload(5_000_000, subject)));
    vi.stubGlobal('fetch', fetcher);
    const view = render(<AccountBudgetPanel subject="budget-owner" />);
    act(() => transitionScanSession(subject, new QueryClient(), true));
    expect(oldSignal.aborted).toBe(true);
    view.rerender(<AccountBudgetPanel subject={subject} />);
    await screen.findByRole('progressbar');
    expect(totals()[0]).toBe('≈ 525 ₽');
    await act(async () => finish(json(payload())));
    expect(totals()[0]).toBe('≈ 525 ₽');
    expect(document.body).not.toHaveTextContent(/1\s275|1\s500/);
  },
);

it('hides known data on owner loss, and never reads for an unconfirmed subject', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => json(payload()));
  vi.stubGlobal('fetch', fetcher);
  render(<AccountBudgetPanel subject="budget-owner" />);
  await screen.findByRole('progressbar');
  act(() => transitionScanSession(null, new QueryClient(), true));
  expect(screen.queryByRole('region', { name: 'Лимиты ИИ' })).not.toBeInTheDocument();
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it('clears a known balance immediately on account change while the next account read is pending', async () => {
  let finish!: (response: Response) => void;
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(json(payload()))
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
  vi.stubGlobal('fetch', fetcher);
  const view = render(<AccountBudgetPanel subject="budget-owner" />);
  await screen.findByRole('progressbar');
  expect(totals()[0]).toBe('≈ 1 275 ₽');
  view.rerender(<AccountBudgetPanel subject="budget-owner" />);
  expect(fetcher).toHaveBeenCalledTimes(1);
  act(() => transitionScanSession('next-owner', new QueryClient(), true));
  expect(screen.queryByRole('region', { name: 'Лимиты ИИ' })).not.toBeInTheDocument();
  view.rerender(<AccountBudgetPanel subject="next-owner" />);
  expect(screen.getByRole('status')).toHaveTextContent('Загружаем лимиты');
  expect(screen.queryByRole('definition')).not.toBeInTheDocument();
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  await act(async () => finish(json(payload(5_000_000, 'next-owner'))));
  expect(totals()[0]).toBe('≈ 525 ₽');
});

it('never reads account usage before the parent subject is confirmed by the shared session', () => {
  transitionScanSession(null, new QueryClient(), true);
  const fetcher = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', fetcher);
  render(<AccountBudgetPanel subject="budget-owner" />);
  expect(screen.queryByRole('region', { name: 'Лимиты ИИ' })).not.toBeInTheDocument();
  expect(fetcher).not.toHaveBeenCalled();
});

it('unmount aborts a pending read and cannot publish a late response', async () => {
  let signal!: AbortSignal;
  let finish!: (response: Response) => void;
  const fetcher = vi.fn<typeof fetch>((_path, init) => {
    signal = init?.signal as AbortSignal;
    return new Promise((resolve) => {
      finish = resolve;
    });
  });
  vi.stubGlobal('fetch', fetcher);
  const view = render(<AccountBudgetPanel subject="budget-owner" />);
  view.unmount();
  expect(signal.aborted).toBe(true);
  await act(async () => finish(json(payload())));
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
});

it.each([
  { ...payload(), subject: 'foreign-owner' },
  { ...payload(), lifetimeBudget: { ...payload().lifetimeBudget, remainingMicros: 9_000_000 } },
  { ...payload(), lifetimeBudget: null },
  { available: true, scanId: 'old-scan', user: { remaining: { costMicros: 10_000_000 } } },
])('refuses foreign/malformed/scan-bound account data: %j', async (data) => {
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async () => json(data)),
  );
  render(<AccountBudgetPanel subject="budget-owner" />);
  expect(await screen.findByText('Лимиты временно недоступны.')).toHaveAttribute('role', 'status');
  expect(screen.queryByRole('definition')).not.toBeInTheDocument();
});

it.each(['oversized', 'declared-size', 'content-type', 'redirected'] as const)(
  'bounds and validates account response transport: %s',
  async (mode) => {
    const response = mode === 'oversized' ? json({ padding: 'x'.repeat(8193) }) : json(payload());
    if (mode === 'declared-size') response.headers.set('content-length', '8193');
    if (mode === 'content-type') response.headers.set('content-type', 'text/html');
    if (mode === 'redirected') Object.defineProperty(response, 'redirected', { value: true });
    await expect(
      createAccountBudgetClient(scanSession(), async () => response).get(new AbortController().signal),
    ).rejects.toThrow('Лимиты ИИ временно недоступны');
  },
);

it('times out a noncooperative request without inventing a balance or retrying', async () => {
  vi.useFakeTimers();
  const fetcher = vi.fn<typeof fetch>(() => new Promise(() => {}));
  const client = createAccountBudgetClient(scanSession(), fetcher);
  const rejected = expect(client.get(new AbortController().signal)).rejects.toThrow();
  await vi.advanceTimersByTimeAsync(15_001);
  await rejected;
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it('rejects a session change during streamed body reading and cancels the body', async () => {
  let cancel = false;
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('{'));
    },
    cancel() {
      cancel = true;
    },
  });
  const client = createAccountBudgetClient(
    scanSession(),
    async () => new Response(stream, { headers: { 'content-type': 'application/json' } }),
  );
  const rejected = expect(client.get(new AbortController().signal)).rejects.toThrow();
  await act(async () => {});
  transitionScanSession('next-owner', new QueryClient(), true);
  await rejected;
  expect(cancel).toBe(true);
});

it('formats exact micros, avoids rounding tiny positive amounts to zero, and clamps overage segments', () => {
  expect(formatBudgetUsd(1)).toBe('$0.000001');
  expect(formatBudgetUsd(Number.MAX_SAFE_INTEGER)).toBe('$9007199254.740991');
  expect(approximateBudgetRub(1)).toBe('≈ < 0,01 ₽');
  const budget = {
    limitMicros: 10_000_000,
    usedMicros: Number.MAX_SAFE_INTEGER,
    heldMicros: Number.MAX_SAFE_INTEGER,
    remainingMicros: 0,
  };
  expect(
    accountBudgetSchema.safeParse({ subject: 'budget-owner', available: true, lifetimeBudget: budget })
      .success,
  ).toBe(true);
  expect(budgetSegments(budget)).toEqual({ used: 100, held: 0, remaining: 0 });
});
