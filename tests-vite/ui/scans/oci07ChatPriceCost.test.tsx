import '@testing-library/jest-dom/vitest';
import './mockChatEditor';
import { webcrypto } from 'node:crypto';
import { QueryClient } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ScanChatPanel } from '@/features/report-chat/ui/ScanChatPanel/ScanChatPanel';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { createChatClient } from '@/shared/api/scans/llmChatClient';
import { PUBLIC_CHAT_SENT_DATA } from '@/shared/api/scans/llmChatContract';
import {
  MODULEAPI_COST_BASIS,
  MODULEAPI_MODEL,
  moduleApiDisclosureSchema,
} from '@/shared/api/scans/llmPublicContract';
import { binding, context, history, json, reply, sourceTransport, status, turnId } from './llmChatFixtures';
import { lifetimeContext, lifetimeUsage } from './lifetimeBudgetFixtures';
import { moduleApiReadinessWire } from './moduleapiReadinessFixture';

const owner = 'price-owner';
const grant = 'a'.repeat(32);
const policyVersion = context.policyVersion!;

beforeEach(() => {
  vi.stubGlobal('crypto', webcrypto);
  transitionScanSession(owner, new QueryClient(), true);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function paidContext(requestCostCeilingMicros?: number | null) {
  return {
    ...context,
    requiresSavedConsent: true as const,
    disclosure: {
      ...moduleApiDisclosureSchema.options[1].parse({
        ...lifetimeContext.disclosure,
        provider: 'ModuleAPI',
        model: MODULEAPI_MODEL,
        costBasis: MODULEAPI_COST_BASIS,
        retention: 'unknown',
        tariffVerified: false,
      }),
      sentData: PUBLIC_CHAT_SENT_DATA,
      localRetention: context.disclosure!.localRetention,
    },
    ...(requestCostCeilingMicros === undefined ? {} : { requestCostCeilingMicros }),
  };
}

const persistedHead = {
  ...history,
  revision: 2,
  turns: [
    {
      id: '00000000-0000-4000-8000-000000000098',
      mutationId: '00000000-0000-4000-8000-000000000097',
      state: 'completed' as const,
      question: 'Очень старый вопрос',
      report: binding,
      createdAt: 0,
      reply,
    },
    {
      id: turnId,
      mutationId: '00000000-0000-4000-8000-000000000099',
      state: 'completed' as const,
      question: 'Старый вопрос',
      report: binding,
      createdAt: 1,
      reply,
      usage: { input: 20, output: 10, costMicros: 420000, source: MODULEAPI_COST_BASIS },
    },
  ],
};

it.each([12345, null])(
  'OCI07-R06/R07 removes price, remaining limit, consent management and per-reply usage from chat (ceiling=%s)',
  async (requestCostCeilingMicros) => {
    const seen: string[] = [];
    const savedHead = {
      ...persistedHead,
      reply: {
        ...reply,
        sources: [reply.sources[0]],
      },
    };
    expect(savedHead).toBeTruthy();
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      const path = String(input);
      seen.push(`${init?.method ?? 'GET'} ${path}`);

      if (path === '/api/v1/auth/chat-consent') {
        return json({ subject: owner, policyVersion, revision: grant });
      }

      if (path.endsWith('/readiness')) {
        return json({ ...binding, ...moduleApiReadinessWire({ model: MODULEAPI_MODEL, accounting: true }) });
      }

      if (path.endsWith('/chat/context')) {
        return json({ ...paidContext(requestCostCeilingMicros), revision: persistedHead.revision });
      }

      if (path.endsWith('/history')) {
        return json(persistedHead);
      }

      if (path.endsWith('/chat/usage')) {
        return json({ ...lifetimeUsage(), admission: { status: 'unavailable' } });
      }

      throw new Error(`Unexpected request ${path}`);
    });
    vi.stubGlobal('fetch', fetcher);
    render(
      <MemoryRouter>
        <ScanChatPanel
          status={status}
          transport={sourceTransport()}
          client={createChatClient(scanSession(), fetcher)}
        />
      </MemoryRouter>,
    );
    await waitFor(() =>
      expect(screen.getByRole('region', { name: 'Чат по отчёту' })).toHaveAttribute('aria-busy', 'false'),
    );
    const region = screen.getByRole('region', { name: 'Чат по отчёту' });
    await waitFor(() => expect(within(region).getByText('Старый вопрос')).toBeVisible());
    expect(region).not.toHaveTextContent(
      /Учтённый расход|Сумма расхода|Оценка расхода|Цена вопроса|Верхняя граница|Доступно по общему лимиту|Лимиты ИИ|Согласие сохранено|Управлять согласием|Черновик/,
    );
    expect(screen.queryByRole('button', { name: /Условия запроса/ })).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();

    const beforeTyping = [...seen];
    fireEvent.change(screen.getByRole('textbox', { name: 'Вопрос чату' }), {
      target: { value: 'Что проверить?' },
    });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Отправить вопрос' })).toBeEnabled());
    expect(region).not.toHaveTextContent(
      /Учтённый расход|Сумма расхода|Оценка расхода|Цена вопроса|Верхняя граница|Доступно по общему лимиту|Согласие сохранено|Управлять согласием/,
    );
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(seen).toEqual(beforeTyping);
    expect(fetcher.mock.calls.every(([, init]) => (init?.method ?? 'GET') === 'GET')).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Данные и использование' }));
    const dialog = screen.getByRole('dialog', { name: 'Данные и использование' });
    expect(dialog).not.toHaveTextContent(/стоимост|расход|лимит|Согласие|Управлять|Условия|тариф/i);
    expect(dialog).toHaveTextContent(binding.reportVersion);

    // Reload/remount of the persisted conversation keeps answers without any usage lines.
    cleanup();
    render(
      <MemoryRouter>
        <ScanChatPanel
          status={status}
          transport={sourceTransport()}
          client={createChatClient(scanSession(), fetcher)}
        />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByText('Старый вопрос')).toBeVisible());
    const reloaded = screen.getByRole('region', { name: 'Чат по отчёту' });
    expect(reloaded).not.toHaveTextContent(/Учтённый расход|Сумма расхода|≈ 63 ₽|≈ 45 ₽|≈ 0,01 ₽/);
  },
);
