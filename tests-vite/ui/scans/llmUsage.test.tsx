import '@testing-library/jest-dom/vitest';
import { QueryClient } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LlmUsagePanel, LifetimeBudgetDetails } from '@/features/scans/ui/LlmUsagePanel/LlmUsagePanel';
import { ScanSummaryPanel } from '@/features/report-summary';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { createUsageClient, usageSchema, type UsageBinding } from '@/shared/api/scans/llmUsageClient';
import { contextFence, type SummaryContext, type SummaryClient } from '@/shared/api/scans/llmSummaryClient';
import type { ScanTransport, ScanStatus } from '@/shared/api/scans/scanTransport';

const binding: UsageBinding = {
  scanId: '00000000-0000-4000-8000-000000000015',
  digest: `sha256:${'a'.repeat(64)}`,
  platform: 'linux/amd64',
  reportVersion: 'b'.repeat(64),
};
const vector = (input: number, output: number) => ({ input, output, costMicros: 0 });
const scope = {
  limits: vector(1000, 200),
  used: vector(600, 80),
  held: vector(200, 0),
  carried: vector(0, 0),
  remaining: vector(200, 120),
  warning: true,
  exhausted: false,
};
const usage = {
  ...binding,
  integrationEnabled: true,
  quotaEnabled: true,
  available: true as const,
  reason: 'warning' as const,
  window: { start: Date.UTC(2026, 9, 8), end: Date.UTC(2026, 9, 9) },
  signals: [],
  admission: { status: 'unavailable' as const },
  user: scope,
  scan: scope,
};
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
beforeEach(() => transitionScanSession('owner', new QueryClient(), true));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it.each([2048, 2049, 4096])(
  'admits output reserve %i and rejects 4097 without changing quota arithmetic',
  async (output) => {
    const ample = {
      limits: vector(65536, 16384),
      used: vector(0, 0),
      held: vector(0, 0),
      carried: vector(0, 0),
      remaining: vector(65536, 16384),
      warning: false,
      exhausted: false,
    };
    const payload = {
      ...usage,
      reason: 'ready',
      user: ample,
      scan: ample,
      admission: { status: 'fits', reserve: vector(2048, output), signals: [] },
    };
    const fetcher = vi.fn(async () => json(payload));
    await expect(
      createUsageClient(scanSession(), fetcher).get(binding, new AbortController().signal),
    ).resolves.toMatchObject({ admission: { status: 'fits', reserve: { output } } });
    expect(
      usageSchema.safeParse({ ...payload, admission: { ...payload.admission, reserve: vector(2048, 4097) } })
        .success,
    ).toBe(false);
  },
);

it('keeps the admission client owner-bound/no-store while removing all passive and interactive report counters', async () => {
  const fetcher = vi.fn(async () => json(usage));
  const client = createUsageClient(scanSession(), fetcher);
  const view = render(<LlmUsagePanel binding={binding} refreshVersion={0} client={client} />);
  expect(screen.getByRole('link', { name: 'Лимиты ИИ — в аккаунте' })).toHaveAttribute(
    'href',
    '/account#account-ai-limits',
  );
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
  fireEvent.focus(window);
  view.rerender(<LlmUsagePanel binding={null} refreshVersion={1} client={client} />);
  expect(fetcher).not.toHaveBeenCalled();
  await expect(client.get(binding, new AbortController().signal)).resolves.toEqual(usage);
  expect(fetcher).toHaveBeenCalledWith(
    expect.stringContaining('/llm/usage'),
    expect.objectContaining({
      method: 'GET',
      cache: 'no-store',
      credentials: 'same-origin',
      redirect: 'error',
    }),
  );
});

it('the legacy budget export is only an account link, not a way to render account balances in chat', () => {
  const view = render(
    <LifetimeBudgetDetails
      budget={{
        limitMicros: 10_000_000,
        usedMicros: 1_000_000,
        heldMicros: 500_000,
        remainingMicros: 8_500_000,
      }}
    />,
  );
  expect(screen.getByRole('link')).toHaveAttribute('href', '/account#account-ai-limits');
  expect(view.container).not.toHaveTextContent(/\$|остаток|токен|стоим|бюджет/i);
});

it('preserves all user/scan input/output shortage signals and does not mistake unknown for readiness', async () => {
  const limited = {
    ...scope,
    limits: vector(10000, 8192),
    used: vector(9000, 6300),
    held: vector(0, 0),
    remaining: vector(1000, 1892),
  };
  const signals = (['user', 'scan'] as const).flatMap((scope) =>
    (['input', 'output'] as const).map((dimension) => ({
      scope,
      dimension,
      reason: 'insufficient',
      required: 2048,
      remaining: limited.remaining[dimension],
    })),
  );
  const denied = {
    ...usage,
    user: limited,
    scan: limited,
    admission: { status: 'insufficient', reserve: vector(2048, 2048), signals },
  };
  await expect(
    createUsageClient(scanSession(), async () => json(denied)).get(binding, new AbortController().signal),
  ).resolves.toMatchObject({ admission: { status: 'insufficient', signals } });
  const parsed = usageSchema.parse(usage);
  expect(parsed.available && parsed.admission.status).toBe('unavailable');
});

it('aborts on owner/session transitions and rejects late responses even from a noncooperative transport', async () => {
  let finish!: (response: Response) => void;
  let signal: AbortSignal | undefined;
  const fetcher = vi.fn<typeof fetch>((_path, init) => {
    signal = init?.signal as AbortSignal;

    return new Promise((resolve) => {
      finish = resolve;
    });
  });
  const operation = createUsageClient(scanSession(), fetcher).get(binding, new AbortController().signal);
  const rejected = expect(operation).rejects.toThrow('Учёт ИИ недоступен');
  act(() => transitionScanSession('owner', new QueryClient(), true));
  expect(signal?.aborted).toBe(true);
  finish(json(usage));
  await rejected;
});

it('unavailable stays unknown; spoofed reason, tuple, arithmetic and oversized bodies fail safely', async () => {
  const unavailable = {
    ...binding,
    available: false,
    quotaEnabled: false,
    integrationEnabled: false,
    reason: 'disabled',
  };
  await expect(
    createUsageClient(scanSession(), async () => json(unavailable)).get(
      binding,
      new AbortController().signal,
    ),
  ).resolves.toEqual(unavailable);
  for (const value of [
    { ...usage, reason: '<script>CANARY</script>' },
    { ...usage, scanId: '00000000-0000-4000-8000-000000000016' },
    { ...usage, scan: { ...scope, remaining: vector(1000, 200) } },
    { ...usage, scan: { ...scope, used: vector(-1, 80) } },
    { ...usage, admission: { status: 'fits', reserve: vector(2048, 2048), signals: [] } },
    { ...usage, admission: { status: 'unavailable', raw: 'CANARY-private' } },
    {
      ...usage,
      admission: {
        status: 'insufficient',
        reserve: vector(2048, 2048),
        signals: [
          { scope: 'scan', dimension: 'output', reason: 'insufficient', required: 2048, remaining: 1892 },
        ],
      },
    },
    { padding: 'x'.repeat(17000) },
  ]) {
    await expect(
      createUsageClient(scanSession(), async () => json(value)).get(binding, new AbortController().signal),
    ).rejects.toThrow();
  }
  await expect(
    createUsageClient(scanSession(), async () => json(usage, 404)).get(binding, new AbortController().signal),
  ).rejects.toThrow();
});

it('deadline bounds a noncooperative transport and prevents stale counts', async () => {
  vi.useFakeTimers();
  const client = createUsageClient(scanSession(), async () => new Promise<Response>(() => {}));
  const rejected = expect(client.get(binding, new AbortController().signal)).rejects.toThrow(
    'Учёт ИИ недоступен',
  );
  await vi.advanceTimersByTimeAsync(15001);
  await rejected;
});

it('viewing account links and focusing a summary never grants generation intent', async () => {
  const context: SummaryContext = {
    ...binding,
    platform: 'linux/amd64',
    enabled: false,
    disclosure: null,
    policyVersion: null,
  };
  const fence = contextFence(context);
  const summaryClient = {
    context: vi.fn(async () => context),
    current: () => true,
    summary: vi.fn(),
  } as unknown as SummaryClient;
  const fetcher = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', fetcher);
  render(
    <>
      <p>Исходные findings и coverage</p>
      <ScanSummaryPanel
        status={{ ...binding, state: 'completed', checks: ['secret'], perCheck: {} } as ScanStatus}
        transport={{} as ScanTransport}
        client={summaryClient}
      />
      <LlmUsagePanel binding={binding} refreshVersion={0} />
    </>,
  );
  await waitFor(() => expect(summaryClient.context).toHaveBeenCalledTimes(1));
  fireEvent.focus(window);
  fireEvent(window, new Event('online'));
  await act(async () => {});
  expect(contextFence(context)).toBe(fence);
  expect(summaryClient.summary).not.toHaveBeenCalled();
  expect(fetcher).not.toHaveBeenCalled();
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  expect(screen.getByText('Исходные findings и coverage')).toBeVisible();
});
