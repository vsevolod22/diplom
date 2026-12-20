import '@testing-library/jest-dom/vitest';
import { webcrypto } from 'node:crypto';
import { QueryClient } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ScanSummaryPanel } from '@/features/report-summary';
import { transitionScanSession } from '@/shared/api/auth/scanSession';
import { saveReportPreferences } from '@/shared/api/preferences/reportPreferences';
import { type LlmUsage } from '@/shared/api/scans/llmUsageClient';
import type { SummaryContext } from '@/shared/api/scans/llmSummaryClient';
import { binding, json, sourceTransport, status } from './llmChatFixtures';
import { findErrorToast, mountAiToasts, queryErrorToast } from './aiToasts';
import {
  insufficientLifetimeUsage,
  lifetimeContext,
  lifetimeReply,
  lifetimeUsage,
} from './lifetimeBudgetFixtures';

beforeEach(() => {
  mountAiToasts();
  vi.stubGlobal('crypto', webcrypto);
  localStorage.clear();
  sessionStorage.clear();
  transitionScanSession('lifetime-ui-owner', new QueryClient(), true);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function grant(context: SummaryContext = lifetimeContext) {
  const { disclosure, policyVersion } = context;

  if (disclosure?.provider !== 'OpenAI' || !policyVersion) {
    throw new Error('Expected paid context');
  }

  expect(
    saveReportPreferences({
      language: 'original',
      autoSummary: true,
      openAiSummaryConsent: { version: 1, disclosure, policyVersion },
    }),
  ).toBe(true);
}

function summaryApi(payload: unknown, context: SummaryContext = lifetimeContext) {
  const calls: Array<{ path: string; method: string }> = [];
  let existing = false;
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async (input, init) => {
      const path = String(input),
        method = init?.method ?? 'GET';
      calls.push({ path, method });

      if (path.endsWith('/context')) {
        return json(context);
      }

      if (path.endsWith('/usage')) {
        return json(payload);
      }

      if (path.endsWith('/summary')) {
        return method === 'POST' || existing
          ? json(lifetimeReply)
          : json({ errorCode: 'LLM_SUMMARY_MISSING' }, 404);
      }

      throw new Error(`Unexpected controlled route: ${path}`);
    }),
  );

  return {
    calls,
    posts: () => calls.filter((call) => call.method === 'POST'),
    recover: () => {
      existing = true;
    },
  };
}

function mountSummary() {
  return render(
    <>
      <p>Исходные находки и покрытие сканеров</p>
      <ScanSummaryPanel status={status} transport={sourceTransport()} />
    </>,
  );
}

it('summary admits a lifetime fits snapshot even when retained daily token counters are exhausted', async () => {
  grant();
  const api = summaryApi(lifetimeUsage());
  mountSummary();
  expect(await screen.findByText('ИИ-разбор готов')).toBeVisible();
  expect(api.posts()).toHaveLength(1);
  expect(screen.queryByRole('region', { name: 'Бюджет ИИ за всё время' })).not.toBeInTheDocument();
  expect(document.body).not.toHaveTextContent(/\$5|стоимость|Оконные счётчики/i);
  expect(queryErrorToast()).not.toBeInTheDocument();
});

it.each(['shortage', 'exhausted', 'policy_fault'] as const)(
  'summary blocks %s using server lifetime admission/reason rather than daily flags',
  async (mode) => {
    grant();
    const usage = mode === 'policy_fault' ? lifetimeUsage() : insufficientLifetimeUsage();
    usage.user.exhausted = false;
    usage.scan.exhausted = false;

    if (mode === 'exhausted') {
      usage.reason = 'exhausted';
      usage.lifetimeBudget = {
        limitMicros: 5000000,
        usedMicros: 4400000,
        heldMicros: 600000,
        remainingMicros: 0,
      };
      usage.admission = {
        status: 'insufficient',
        reserve: { input: 2048, output: 2048, costMicros: 30000 },
        signals: [
          { scope: 'user', dimension: 'costMicros', reason: 'insufficient', required: 30000, remaining: 0 },
        ],
      };
    } else if (mode === 'policy_fault') {
      usage.reason = 'policy_fault';
      usage.admission = {
        status: 'policy_fault',
        reserve: { input: 2048, output: 2048, costMicros: 30000 },
        signals: [{ scope: 'user', dimension: 'all', reason: 'policy_fault' }],
      };
    } else {
      usage.reason = 'ready';
    }

    const api = summaryApi(usage);
    mountSummary();
    expect(await findErrorToast()).toHaveTextContent('Локальная квота ИИ не допускает новый разбор');
    expect(api.posts()).toHaveLength(0);
    expect(api.calls.filter((call) => call.path.endsWith('/context'))).toHaveLength(3);
    expect(screen.queryByRole('region', { name: 'Бюджет ИИ за всё время' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Лимиты ИИ — в аккаунте' })).toHaveAttribute(
      'href',
      '/account#account-ai-limits',
    );
    expect(document.body).not.toHaveTextContent(/Оконные счётчики|Стоимость, микро/);
    expect(screen.getByText('Исходные находки и покрытие сканеров')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Проверить доступность разбора' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: /сохранённый разбор/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Создать ИИ-разбор' })).not.toBeInTheDocument();
    fireEvent.focus(window);
    fireEvent(window, new Event('online'));
    await act(async () => {});
    expect(api.posts()).toHaveLength(0);
  },
);

it.each(['ready', 'exhausted', 'policy_fault'] as const)(
  'summary treats unavailable admission with reason %s as unknown, not verified exhaustion',
  async (reason) => {
    grant();
    const usage = lifetimeUsage();
    usage.reason = reason;
    usage.admission = { status: 'unavailable' };
    const api = summaryApi(usage);
    mountSummary();
    const alert = await findErrorToast();
    expect(alert).toHaveTextContent('Остаток неизвестен');
    expect(alert).not.toHaveTextContent('Локальная квота ИИ не допускает новый разбор');
    expect(screen.queryByRole('region', { name: 'Бюджет ИИ за всё время' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /сохранённый разбор/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Проверить доступность разбора' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Создать ИИ-разбор' })).not.toBeInTheDocument();
    expect(screen.getByText('Исходные находки и покрытие сканеров')).toBeVisible();
    expect(api.posts()).toHaveLength(0);
    fireEvent.focus(window);
    fireEvent(window, new Event('online'));
    await act(async () => {});
    expect(api.posts()).toHaveLength(0);
  },
);

it.each(['malformed', 'unavailable', 'forged-fit', 'fake-zero'] as const)(
  'summary fails closed for %s lifetime usage without inventing a zero balance',
  async (mode) => {
    grant();
    const payload =
      mode === 'malformed'
        ? { ...lifetimeUsage(), lifetimeBudget: {} }
        : mode === 'forged-fit'
          ? { ...insufficientLifetimeUsage(), admission: lifetimeUsage().admission }
          : mode === 'fake-zero'
            ? {
                ...lifetimeUsage(),
                lifetimeBudget: {
                  limitMicros: 5000000,
                  usedMicros: 0,
                  heldMicros: 0,
                  remainingMicros: 5000000,
                },
              }
            : {
                ...binding,
                available: false,
                integrationEnabled: true,
                quotaEnabled: true,
                reason: 'unavailable',
              };
    const api = summaryApi(payload);
    mountSummary();
    expect(await findErrorToast()).toHaveTextContent('Остаток неизвестен');
    expect(api.posts()).toHaveLength(0);
    expect(screen.queryByRole('region', { name: 'Бюджет ИИ за всё время' })).not.toBeInTheDocument();
    expect(screen.queryByText('$0')).not.toBeInTheDocument();
  },
);

it('a quota-blocked summary can still recover the saved result without POST or another budget claim', async () => {
  grant();
  const api = summaryApi(insufficientLifetimeUsage());
  mountSummary();
  await findErrorToast();
  api.recover();
  fireEvent.click(screen.getByRole('button', { name: 'Проверить доступность разбора' }));
  expect(await screen.findByText('ИИ-разбор готов')).toBeVisible();
  expect(api.posts()).toHaveLength(0);
  expect(api.calls.filter((call) => call.path.endsWith('/usage'))).toHaveLength(1);
  await waitFor(() => expect(queryErrorToast()).not.toBeInTheDocument());
});

it.each(['mismatch', 'missing-usage', 'unexpected-usage'] as const)(
  'summary refuses a lifetime disclosure/usage %s before POST',
  async (mode) => {
    const context = structuredClone(lifetimeContext);

    if (context.disclosure?.provider !== 'OpenAI' || context.disclosure.monetaryLimit !== 'uncapped') {
      throw new Error('Expected uncapped paid context');
    }

    const usage = lifetimeUsage();

    if (mode === 'mismatch') {
      usage.lifetimeBudget = {
        limitMicros: 6000000,
        usedMicros: 1000000,
        heldMicros: 500000,
        remainingMicros: 4500000,
      };
    }

    if (mode === 'missing-usage') {
      delete usage.lifetimeBudget;
      usage.admission = { status: 'unavailable' };
    }

    if (mode === 'unexpected-usage') {
      delete context.disclosure.lifetimeUserCostMicros;
    }

    grant(context);
    const api = summaryApi(usage, context);
    mountSummary();
    expect(await findErrorToast()).toHaveTextContent('Остаток неизвестен');
    expect(api.posts()).toHaveLength(0);
    expect(screen.queryByRole('region', { name: 'Бюджет ИИ за всё время' })).not.toBeInTheDocument();
  },
);

it('keeps daily token blocking for legacy uncapped snapshots without lifetime metadata', async () => {
  const legacyContext = structuredClone(lifetimeContext);

  if (
    legacyContext.disclosure?.provider !== 'OpenAI' ||
    legacyContext.disclosure.monetaryLimit !== 'uncapped'
  ) {
    throw new Error('Expected uncapped paid context');
  }

  delete legacyContext.disclosure.lifetimeUserCostMicros;
  grant(legacyContext);
  const usage: LlmUsage = lifetimeUsage();

  if (!usage.available) {
    throw new Error('Expected available usage');
  }

  delete usage.lifetimeBudget;
  usage.admission = {
    status: 'insufficient',
    reserve: { input: 2048, output: 2048, costMicros: 30000 },
    signals: (['user', 'scan'] as const).flatMap((scope) =>
      (['input', 'output'] as const).map((dimension) => ({
        scope,
        dimension,
        reason: 'insufficient' as const,
        required: 2048,
        remaining: 0,
      })),
    ),
  };
  const api = summaryApi(usage, legacyContext);
  mountSummary();
  await findErrorToast();
  await waitFor(() => expect(api.posts()).toHaveLength(0));
  expect(screen.queryByRole('region', { name: 'Бюджет ИИ за всё время' })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Лимиты ИИ — в аккаунте' })).toBeVisible();
});
