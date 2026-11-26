import '@testing-library/jest-dom/vitest';
import { webcrypto } from 'node:crypto';
import { QueryClient } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ScanSummaryPanel } from '@/features/scans/ScanSummaryPanel';
import { transitionScanSession } from '@/shared/api/auth/scanSession';
import { saveReportPreferences } from '@/shared/api/preferences/reportPreferences';
import { SummaryError, summaryErrorMessage } from '@/shared/api/scans/llmSummaryClient';
import { json, sourceTransport, status } from './llmChatFixtures';
import { lifetimeContext, lifetimeUsage } from './lifetimeBudgetFixtures';

beforeEach(() => {
  vi.stubGlobal('crypto', webcrypto);
  localStorage.clear();
  sessionStorage.clear();
  transitionScanSession('summary-storage-owner', new QueryClient(), true);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function mockApi() {
  const calls: Array<{ path: string; method: string }> = [];
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async (input, init) => {
      const path = String(input);
      const method = init?.method ?? 'GET';
      calls.push({ path, method });
      if (path.endsWith('/context') && method === 'GET') return json(lifetimeContext);
      if (path.endsWith('/usage') && method === 'GET') return json(lifetimeUsage());
      if (path.endsWith('/summary')) {
        if (method === 'POST') return json({ errorCode: 'LLM_HISTORY_CAPACITY' }, 503);
        if (method === 'GET') return json({ errorCode: 'LLM_SUMMARY_MISSING' }, 404);
      }
      throw new Error(`Unexpected controlled route: ${method} ${path}`);
    }),
  );
  return {
    calls,
    posts: () => calls.filter((call) => call.method === 'POST'),
    summaryReads: () => calls.filter((call) => call.path.endsWith('/summary') && call.method === 'GET'),
  };
}

function mount() {
  return render(
    <>
      <p>Исходные находки и покрытие сканеров</p>
      <ScanSummaryPanel status={status} transport={sourceTransport()} />
    </>,
  );
}

it('explains history storage capacity independently of monetary quota or provider diagnostics', () => {
  const message = summaryErrorMessage(
    new SummaryError('LLM_HISTORY_CAPACITY', 503, {
      httpStatus: 503,
      phase: 'headers',
      reason: 'http_error',
      providerStatus: 429,
    }),
  );
  expect(message).toContain('Хранилище ИИ-отчётов и истории заполнено');
  expect(message).toContain('По этой ошибке нельзя определить, выполнялась ли генерация');
  expect(message).not.toContain('Генерация не выполнена');
  expect(message).toContain('Ранее сохранённые данные не удалены');
  expect(message).not.toMatch(/денежн|бюджет|оплат/i);
  expect(message).toContain('Требуется помощь оператора');
  expect(message).not.toMatch(/списан|бесплат|не оплач|HTTP 429|Провайдер ИИ ограничил|no-training/i);
  expect(message).not.toBe(summaryErrorMessage(new SummaryError('LLM_QUOTA_EXCEEDED')));
});

it('shows capacity despite fitting paid admission and never automatically repeats the POST after a GET miss', async () => {
  const { disclosure, policyVersion } = lifetimeContext;
  if (disclosure?.provider !== 'OpenAI' || !policyVersion) throw new Error('Expected paid context');
  expect(
    saveReportPreferences({
      language: 'original',
      autoSummary: true,
      openAiSummaryConsent: { version: 1, disclosure, policyVersion },
    }),
  ).toBe(true);
  const api = mockApi();
  const view = mount();
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent(/^Хранилище ИИ-разборов заполнено\. Находки сканеров доступны\.$/);
  const details = screen.getByText('Технические сведения запроса summary').closest('details')!;
  expect(details).not.toHaveAttribute('open');
  expect(details).toHaveTextContent('По этой ошибке нельзя определить, выполнялась ли генерация');
  expect(details).toHaveTextContent('Предыдущий запрос уже мог быть обработан.');
  expect(alert).not.toHaveTextContent('Генерация не выполнена');
  expect(alert).not.toHaveTextContent(/квота|бюджет.*исчерпан|Провайдер ИИ ограничил|Не удалось получить разбор/i);
  expect(screen.getByText('Исходные находки и покрытие сканеров')).toBeVisible();
  expect(api.posts()).toHaveLength(1);
  expect(api.summaryReads()).toHaveLength(1);

  fireEvent.focus(window);
  fireEvent(window, new Event('online'));
  view.unmount();
  mount();
  await screen.findByRole('alert');
  await waitFor(() => expect(api.summaryReads()).toHaveLength(2));
  fireEvent.click(screen.getByRole('button', { name: 'Проверить сохранённый разбор' }));
  await screen.findByText(/Сохранённого ИИ-разбора пока нет/);
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(api.summaryReads()).toHaveLength(3);
  expect(api.posts()).toHaveLength(1);
  expect(screen.getByText('Исходные находки и покрытие сканеров')).toBeVisible();
});

it('treats summary GET 404 as absence, not provider failure, and rechecks without paid generation', async () => {
  expect(saveReportPreferences({ language: 'original', autoSummary: false })).toBe(true);
  const api = mockApi();
  mount();
  await screen.findByText(/Сохранённого ИИ-разбора пока нет/);
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(screen.queryByText(/Провайдер ИИ ограничил|Не удалось получить разбор ИИ/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Проверить сохранённый разбор' }));
  await waitFor(() => expect(api.summaryReads()).toHaveLength(2));
  await screen.findByText(/Сохранённого ИИ-разбора пока нет/);
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(api.posts()).toHaveLength(0);
  expect(api.calls.every((call) => call.method === 'GET')).toBe(true);
  expect(api.calls.some((call) => call.path.endsWith('/usage'))).toBe(false);
  expect(sessionStorage.getItem('report-automation-v1:attempts')).toBeNull();
  expect(screen.getByText('Исходные находки и покрытие сканеров')).toBeVisible();
});
