import '@testing-library/jest-dom/vitest';
import './mockChatEditor';
import { QueryClient } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ScanChatPanel } from '@/features/report-chat/ui/ScanChatPanel/ScanChatPanel';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { saveReportPreferences } from '@/shared/api/preferences/reportPreferences';
import { createChatClient } from '@/shared/api/scans/llmChatClient';
import { binding, chatApi, history, json, reply, sourceTransport, status, turnId } from './llmChatFixtures';
import { findErrorToast, mountAiToasts } from './aiToasts';

beforeEach(() => {
  mountAiToasts();
  localStorage.clear();
  sessionStorage.clear();
  transitionScanSession('chat-navigation-owner', new QueryClient(), true);
  saveReportPreferences({ language: 'ru', autoSummary: false });
  vi.stubGlobal(
    'fetch',
    vi.fn(() => {
      throw Error('Unexpected network outside controlled chat client');
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
function mount(historical = false) {
  const api = chatApi();
  const report = historical ? { ...binding, reportVersion: 'd'.repeat(64) } : binding;
  api.head = {
    ...history,
    turns: [
      {
        id: turnId,
        mutationId: turnId,
        question: 'Как проверить находку?',
        report,
        state: 'completed',
        createdAt: 0,
        reply: { ...reply, ...report, sources: reply.sources.map((source) => ({ ...source, ...report })) },
      },
    ],
  };
  let blocked: Promise<Response> | undefined;
  const calls: Array<{ path: string; method: string }> = [];
  const fetcher: typeof fetch = async (input, init) => {
    const path = String(input),
      method = init?.method ?? 'GET';
    calls.push({ path, method });

    if (method !== 'GET') {
      throw Error('No automatic mutations in navigation test');
    }

    if (blocked && path.endsWith('/chat/context')) {
      return (await blocked).clone();
    }

    return api.fetcher(input, init);
  };
  const navigate = vi.fn(() => true);
  const client = createChatClient(scanSession(), fetcher);
  const transport = sourceTransport();
  const view = render(
    <ScanChatPanel status={status} transport={transport} client={client} onNavigateSource={navigate} />,
  );

  return {
    ...view,
    api,
    navigate,
    calls,
    // Same mounted scope: dependency-level GET reconnect, not a restored UI button.
    reconnect: () =>
      view.rerender(
        <ScanChatPanel
          status={status}
          transport={transport}
          client={{ ...client }}
          onNavigateSource={navigate}
        />,
      ),
    block: (promise: Promise<Response>) => {
      blocked = promise;
    },
  };
}

function noDispatch(calls: ReturnType<typeof mount>['calls']) {
  expect(calls.every((call) => call.method === 'GET')).toBe(true);
  expect(calls.some((call) => call.path.includes('/translation'))).toBe(false);
  expect(fetch).not.toHaveBeenCalled();
}

async function citation() {
  await waitFor(() =>
    expect(screen.getByRole('region', { name: 'Чат по отчёту' })).toHaveAttribute('aria-busy', 'false'),
  );
  const sources = screen.getByLabelText('Источники ответа');
  expect(sources.tagName).toBe('DETAILS');
  expect(sources).not.toHaveAttribute('open');
  fireEvent.click(sources.querySelector(':scope > summary')!);
  const item = sources.querySelector<HTMLDetailsElement>('li > details')!;
  expect(item).not.toHaveAttribute('open');
  fireEvent.click(item.querySelector(':scope > summary')!);
  expect(item).toBeVisible();

  return item;
}

it('saved current chat citations expose canonical section navigation through native outer and per-item disclosures without automatic send/translation', async () => {
  const view = mount();
  const item = await citation();
  const link = within(item).getByRole('link', { name: 'Открыть раздел «Возможные секреты»' });
  expect(link).toHaveAttribute('href', '#scan-report-secrets');
  expect(link.closest('details')).toBe(item);
  fireEvent.click(link);
  expect(view.navigate).toHaveBeenCalledExactlyOnceWith('secret');
  expect(screen.getByText(/Переход к разделу, не к точной находке/)).toBeVisible();
  noDispatch(view.calls);
});
it('historical source remains readable but never authorizes navigation into current report', async () => {
  const view = mount(true);
  const item = await citation();
  expect(
    within(item).getByText(
      'Исторический источник, не находка текущего отчёта. Переход к текущему образу недоступен.',
    ),
  ).toBeVisible();
  expect(item.closest('li')).toHaveAttribute('id', `chat-${turnId}-${reply.sources[0].finding.findingId}`);
  expect(screen.queryByRole('link', { name: 'Открыть раздел «Возможные секреты»' })).not.toBeInTheDocument();
  expect(screen.getByText(/Открыть раздел «Возможные секреты».*переход сейчас недоступен/)).toBeVisible();
  expect(view.navigate).not.toHaveBeenCalled();
  noDispatch(view.calls);
});
it('same-scope client reconnect disables source navigation and preserves the same focused draft until successful read without auto POST', async () => {
  const view = mount();
  const item = await citation();
  const oldLink = within(item).getByRole('link', { name: 'Открыть раздел «Возможные секреты»' });
  const question = screen.getByRole('textbox', { name: 'Вопрос чату' });
  fireEvent.change(question, { target: { value: 'Не отправлять этот черновик' } });
  question.focus();
  let resolve!: (response: Response) => void;
  view.block(
    new Promise<Response>((done) => {
      resolve = done;
    }),
  );
  view.reconnect();
  expect(screen.getByRole('region', { name: 'Чат по отчёту' })).toHaveAttribute('aria-busy', 'true');
  expect(screen.queryByRole('button', { name: /Обновить историю|Отменить обновление истории/ })).toBeNull();
  expect(screen.getByLabelText('Вопрос чату')).toBe(question);
  expect(question).toHaveFocus();
  fireEvent.click(oldLink);
  expect(screen.queryByRole('link', { name: 'Открыть раздел «Возможные секреты»' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Отправить вопрос' })).toBeDisabled();
  expect(question).toHaveValue('Не отправлять этот черновик');
  expect(view.navigate).not.toHaveBeenCalled();
  await act(async () => resolve(json(view.api.policy)));
  await waitFor(() =>
    expect(screen.getByRole('region', { name: 'Чат по отчёту' })).toHaveAttribute('aria-busy', 'false'),
  );
  expect(within(item).getByRole('link', { name: 'Открыть раздел «Возможные секреты»' })).toBeVisible();
  expect(screen.getByLabelText('Вопрос чату')).toBe(question);
  expect(question).toHaveFocus();
  expect(question).toHaveValue('Не отправлять этот черновик');
  noDispatch(view.calls);
});
it('failed client reconnect clears source navigation instead of treating a prior source as fresh', async () => {
  const view = mount();
  const item = await citation();
  const oldLink = within(item).getByRole('link', { name: 'Открыть раздел «Возможные секреты»' });
  view.block(Promise.resolve(json({ errorCode: 'LLM_UNAVAILABLE' }, 503)));
  view.reconnect();
  await findErrorToast();
  fireEvent.click(oldLink);
  await waitFor(() =>
    expect(
      screen.queryByRole('link', { name: 'Открыть раздел «Возможные секреты»' }),
    ).not.toBeInTheDocument(),
  );
  await waitFor(() =>
    expect(screen.queryByText('Подтверждено текущим отчётом, не текстом ИИ.')).not.toBeInTheDocument(),
  );
  expect(view.navigate).not.toHaveBeenCalled();
  noDispatch(view.calls);
});
