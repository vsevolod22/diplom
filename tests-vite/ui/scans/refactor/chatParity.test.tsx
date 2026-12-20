import '@testing-library/jest-dom/vitest';
import '../mockChatEditor';

import { StrictMode } from 'react';
import { QueryClient } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ScanChatPanel } from '@/features/report-chat/ui/ScanChatPanel/ScanChatPanel';
import { ScanChatWidget } from '@/features/report-chat';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { saveReportPreferences } from '@/shared/api/preferences/reportPreferences';
import { createChatClient, type ChatClient } from '@/shared/api/scans/llmChatClient';
import { usageSchema } from '@/shared/api/scans/llmUsageClient';
import {
  MODULEAPI_COST_BASIS,
  MODULEAPI_MODEL,
  moduleApiDisclosureSchema,
} from '@/shared/api/scans/llmPublicContract';
import {
  binding,
  chatApi,
  context,
  history,
  json,
  reply,
  source,
  sourceTransport,
  status,
  turnId,
  usage,
} from '../llmChatFixtures';
import { findErrorToast, mountAiToasts, queryErrorToast } from '../aiToasts';
import { lifetimeContext, lifetimeUsage } from '../lifetimeBudgetFixtures';

beforeEach(() => {
  mountAiToasts();
  localStorage.clear();
  sessionStorage.clear();
  transitionScanSession('parity-owner', new QueryClient(), true);
  saveReportPreferences({ language: 'ru', autoSummary: false });
  let id = 20;
  vi.spyOn(crypto, 'randomUUID').mockImplementation(
    () => `00000000-0000-4000-8000-${String(id++).padStart(12, '0')}`,
  );
  vi.stubGlobal(
    'fetch',
    vi.fn(() => {
      throw new Error('No network in chat characterization');
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });

  return { promise, resolve };
}

async function settled() {
  await waitFor(() =>
    expect(document.getElementById('scan-report-chat')).toHaveAttribute('aria-busy', 'false'),
  );
  await waitFor(() => expect(document.querySelector('[aria-label="Вопрос чату"]')).not.toBeNull());
}

function setup(
  options: { widget?: boolean; intercept?: typeof fetch; historical?: boolean; failed?: boolean } = {},
) {
  const api = chatApi();

  if (options.historical || options.failed) {
    const report = options.historical ? { ...binding, reportVersion: 'd'.repeat(64) } : binding;
    api.head = {
      ...history,
      turns: [
        {
          id: turnId,
          mutationId: turnId,
          question: 'Что проверить?',
          report,
          createdAt: 0,
          ...(options.failed
            ? { state: 'failed' as const }
            : {
                state: 'completed' as const,
                reply: {
                  ...reply,
                  ...report,
                  sources: reply.sources.map((source) => ({ ...source, ...report })),
                },
              }),
        },
      ],
    };
  }

  const trace: string[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    trace.push(`${init?.method ?? 'GET'} ${String(input)}`);

    return options.intercept ? options.intercept(input, init) : api.fetcher(input, init);
  };
  const transport = sourceTransport();
  const results = transport.results;
  transport.results = async (...args) => {
    trace.push(`SOURCES ${args[0]} ${args[1] ?? '<first>'}`);

    return results(...args);
  };
  const client = createChatClient(scanSession(), fetcher);
  const navigate = vi.fn(() => true);
  const Component = options.widget ? ScanChatWidget : ScanChatPanel;
  const view = render(
    <MemoryRouter>
      <Component status={status} transport={transport} client={client} onNavigateSource={navigate} />
    </MemoryRouter>,
  );

  return { api, trace, transport, client, navigate, view };
}

it('preloads behind a hidden widget, then retains the draft and focus across minimize/reopen without requests', async () => {
  const gate = deferred<void>();
  const api = chatApi();
  const fixture = setup({
    widget: true,
    intercept: async (...args) => {
      await gate.promise;

      return api.fetcher(...args);
    },
  });
  const launcher = screen.getByRole('button', { name: 'Открыть чат по отчёту' });
  const widget = document.getElementById(launcher.getAttribute('aria-controls')!)!;
  const panel = within(widget).getByLabelText('Чат по отчёту');
  expect(launcher).toHaveAttribute('aria-expanded', 'false');
  expect(widget).toHaveAttribute('hidden');
  expect(widget).toHaveAttribute('inert');
  expect(widget).toHaveAttribute('aria-hidden', 'true');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(panel).toHaveAttribute('aria-busy', 'true');
  expect(panel.querySelector('.scan-chat-skeleton')).toHaveAttribute('aria-hidden', 'true');
  expect(await within(panel).findByRole('button', { hidden: true, name: 'Отправить вопрос' })).toBeDisabled();
  expect(fixture.trace).toHaveLength(1);

  await act(async () => gate.resolve());
  await settled();
  expect(panel.querySelector('.scan-chat-skeleton')).not.toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  const reads = [...fixture.trace];
  fireEvent.click(launcher);
  const dialog = screen.getByRole('dialog', { name: 'Ассистент отчёта' });
  expect(dialog).toBe(widget);
  expect(dialog).toHaveAttribute('aria-modal', 'false');
  expect(dialog).not.toHaveAttribute('inert');
  expect(within(dialog).getByRole('heading', { name: 'Напишите первое сообщение' })).toBeVisible();
  const editor = within(dialog).getByRole('textbox', { name: 'Вопрос чату' });
  // The textarea mock is not the contenteditable target; the widget owns fallback focus.
  expect(dialog).toHaveFocus();
  fireEvent.change(editor, { target: { value: '**Не отправлять**' } });
  expect(within(dialog).getByRole('button', { name: 'Отправить вопрос' })).toBeEnabled();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Свернуть чат' }));
  expect(editor).not.toBeVisible();
  expect(widget).toHaveAttribute('inert');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(launcher).toHaveFocus();
  fireEvent.click(launcher);
  expect(screen.getByRole('textbox', { name: 'Вопрос чату' })).toBe(editor);
  expect(editor).toHaveValue('**Не отправлять**');
  expect(dialog).toHaveFocus();
  expect(fixture.trace).toEqual(reads);
  expect(screen.queryByRole('button', { name: /Обновить историю|Отменить/ })).not.toBeInTheDocument();
  expect(reads).toMatchInlineSnapshot(`
    [
      "GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/chat/context",
      "GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/history",
      "GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/chat/usage",
      "SOURCES 00000000-0000-4000-8000-000000000016 <first>",
      "SOURCES 00000000-0000-4000-8000-000000000016 1",
      "GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/chat/context",
    ]
  `);
});

it('characterizes UTF-8, one explicit send, source navigation and privacy-only data disclosure without extra reads', async () => {
  const fixture = setup();
  await settled();
  const editor = screen.getByRole('textbox', { name: 'Вопрос чату' });
  const send = screen.getByRole('button', { name: 'Отправить вопрос' });
  const feedback = document.getElementById('scan-chat-input-error');
  expect(document.getElementById('scan-chat-input-count')).toBeNull();
  fireEvent.change(editor, { target: { value: 'я '.repeat(683) } });
  expect(editor).toHaveAttribute('aria-invalid', 'true');
  expect(send).toBeDisabled();
  expect(screen.queryByText(/В вопросе:/)).toBeNull();
  expect(feedback).toHaveAttribute('aria-live', 'polite');
  expect(feedback).toHaveTextContent('Уберите 1 символ с конца.');
  expect(editor).toHaveAccessibleDescription(/Текст слишком длинный/);
  expect(send).toHaveAccessibleDescription(/Текст слишком длинный/);

  const markdown = '**Проверить** образ\n\n- Пересобрать';
  fireEvent.change(editor, { target: { value: markdown } });
  expect(editor).toHaveAttribute('aria-invalid', 'false');
  expect(feedback).toBeEmptyDOMElement();
  expect(screen.queryByText(/В вопросе:/)).toBeNull();
  expect(send).toBeEnabled();
  expect(editor).toHaveAccessibleDescription(/Shift\+Enter — новая строка/);
  expect(editor).not.toHaveAccessibleDescription(/OpenRouter|согласие|\$0/);
  expect(fixture.api.requests.every((request) => request.init.method === 'GET')).toBe(true);
  fireEvent.click(send);
  await settled();
  expect(await screen.findByText(/исходную находку/)).toBeVisible();
  expect(editor).toHaveValue('');
  const reads = [...fixture.trace];
  const sources = screen.getByLabelText('Источники ответа');
  const sourceRow = document.getElementById(`chat-${turnId}-${source.finding.findingId}`)!;
  expect(sources).not.toHaveAttribute('open');
  expect(sourceRow).not.toBeVisible();
  fireEvent.click(within(sources).getByText('Источники (1)', { selector: 'summary' }));
  expect(sources).toHaveAttribute('open');
  const sourceDetails = sourceRow.querySelector('details')!;
  expect(sourceDetails).not.toHaveAttribute('open');
  const provenance = within(sourceDetails).getByText('Подтверждено текущим отчётом, не текстом ИИ.');
  expect(provenance).not.toBeVisible();
  fireEvent.click(sourceDetails.querySelector('summary')!);
  expect(provenance).toBeVisible();
  const link = within(sourceDetails).getByRole('link', { name: 'Открыть раздел «Возможные секреты»' });
  expect(link).toBeVisible();
  fireEvent.click(link);
  expect(fixture.navigate).toHaveBeenCalledExactlyOnceWith('secret');

  const user = userEvent.setup();
  const trigger = screen.getByRole('button', { name: 'Данные и использование' });
  trigger.focus();
  await user.keyboard('{Enter}');
  const dialog = screen.getByRole('dialog', { name: 'Данные и использование' });
  expect(dialog).toHaveAccessibleDescription('Покрытие отчёта и история чата.');
  expect(dialog).toHaveTextContent(context.policyVersion!);
  expect(dialog).toHaveTextContent(binding.reportVersion);
  expect(dialog).toHaveTextContent(/История хранится на сервере.*без автоматического срока удаления/);
  expect(dialog).toHaveTextContent(context.disclosure!.provider);
  expect(dialog).not.toHaveTextContent(/Последний ответ|100\/10|стоимост|токен|бюджет|счётчики/i);
  expect(within(dialog).queryByRole('link', { name: /Лимиты ИИ/ })).toBeNull();
  await user.keyboard('{Escape}');
  expect(dialog).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
  await user.click(trigger);
  expect(screen.getByRole('dialog', { name: 'Данные и использование' })).toBeVisible();
  await user.keyboard('{Escape}');
  expect(trigger).toHaveFocus();
  expect(screen.queryByLabelText('Текст решения')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Сохранить решение' })).not.toBeInTheDocument();
  expect(fixture.api.head.decisions).toEqual([]);
  expect(fixture.trace).toEqual(reads);
  expect(
    fixture.api.requests
      .filter((request) => request.init.method === 'POST')
      .map((request) => ({
        path: request.path,
        body: JSON.parse(String(request.init.body)),
      })),
  ).toMatchInlineSnapshot(`
    [
      {
        "body": {
          "consent": {
            "accepted": true,
            "policyVersion": "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
          },
          "epoch": "00000000-0000-4000-8000-000000000001",
          "mutationId": "00000000-0000-4000-8000-000000000020",
          "question": "**Проверить** образ

    - Пересобрать",
          "reportVersion": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
          "revision": 0,
        },
        "path": "/api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/chat",
      },
    ]
  `);

  expect(fixture.trace).toMatchInlineSnapshot(`
    [
      "GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/chat/context",
      "GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/history",
      "GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/chat/usage",
      "SOURCES 00000000-0000-4000-8000-000000000016 <first>",
      "SOURCES 00000000-0000-4000-8000-000000000016 1",
      "GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/chat/context",
      "GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/chat/context",
      "POST /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/chat",
      "GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/chat/context",
      "GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/history",
      "GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/chat/usage",
      "GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/chat/context",
    ]
  `);
});

it('characterizes failed initial read and explicit GET-only retry without discarding the draft', async () => {
  const api = chatApi();
  let fail = true;
  const fixture = setup({
    intercept: async (...args) =>
      fail ? json({ errorCode: 'LLM_HISTORY_UNAVAILABLE' }, 503) : api.fetcher(...args),
  });
  await settled();
  const editor = screen.getByRole('textbox', { name: 'Вопрос чату' });
  const send = screen.getByRole('button', { name: 'Отправить вопрос' });
  fireEvent.change(editor, { target: { value: 'Сохранить черновик' } });
  expect(await findErrorToast()).toHaveTextContent('История чата временно недоступна.');
  expect(send).toBeDisabled();
  expect(editor).toHaveAccessibleDescription(/Shift\+Enter — новая строка/);
  const retry = screen.getByRole('button', { name: 'Повторить загрузку' });
  fail = false;
  fireEvent.click(retry);
  await settled();
  expect(retry).not.toBeInTheDocument();
  await waitFor(() => expect(queryErrorToast()).not.toBeInTheDocument());
  expect(screen.getByRole('heading', { name: 'Напишите первое сообщение' })).toBeVisible();
  expect(editor).toHaveValue('Сохранить черновик');
  expect(send).toBeEnabled();
  expect(fixture.trace).toMatchInlineSnapshot(`
    [
      "GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/chat/context",
      "GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/chat/context",
      "GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/history",
      "GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/chat/usage",
      "SOURCES 00000000-0000-4000-8000-000000000016 <first>",
      "SOURCES 00000000-0000-4000-8000-000000000016 1",
      "GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/chat/context",
    ]
  `);
});

it('keeps retry draft-only and focus stable, preserves scroll opt-out and follows an explicit new send', async () => {
  const gate = deferred<void>();
  const api = chatApi();
  // The shared fake API uses turnId for the new completed turn. The failed turn must be distinct.
  const failedTurnId = '00000000-0000-4000-8000-000000000003';
  api.head = {
    ...history,
    turns: [
      {
        id: failedTurnId,
        mutationId: failedTurnId,
        state: 'failed',
        question: 'Что проверить?',
        report: binding,
        createdAt: 0,
      },
    ],
  };
  const fixture = setup({
    intercept: async (input, init) => {
      if (init?.method === 'POST') {
        await gate.promise;
      }

      return api.fetcher(input, init);
    },
  });
  await settled();
  const content = document.querySelector<HTMLDivElement>('.scan-chat-content')!;
  Object.defineProperties(content, { scrollHeight: { value: 1000 }, clientHeight: { value: 100 } });
  content.scrollTop = 100;
  fireEvent.scroll(content);
  const editor = screen.getByLabelText('Вопрос чату');
  fireEvent.change(editor, { target: { value: 'Локальный черновик' } });
  expect(content.scrollTop).toBe(100);
  const reads = [...fixture.trace];
  expect(screen.queryByRole('button', { name: 'Подготовить повтор вопроса' })).toBeNull();
  expect(editor).toHaveValue('Локальный черновик');
  fireEvent.change(editor, { target: { value: '' } });
  const retry = screen.getByRole('button', { name: 'Подготовить повтор вопроса' });
  const send = screen.getByRole('button', { name: 'Отправить вопрос' });
  expect(retry).toBeEnabled();
  fireEvent.click(retry);
  expect(editor).toHaveValue('Что проверить?');
  expect(editor).toHaveFocus();
  expect(fixture.trace).toEqual(reads);
  fireEvent.click(send);
  const thinking = (await screen.findByText('ИИ готовит ответ')).closest('[role="status"]');
  expect(thinking).toHaveAttribute('aria-live', 'polite');
  expect(screen.getByRole('region', { name: 'Чат по отчёту' })).toHaveAttribute('aria-busy', 'true');
  expect(content.scrollTop).toBe(1000);
  expect(editor).toBeDisabled();
  expect(send).toBeDisabled();
  expect(retry).not.toBeInTheDocument();
  content.scrollTop = 150;
  fireEvent.scroll(content);
  await act(async () => gate.resolve());
  await settled();
  expect(thinking).not.toBeInTheDocument();
  expect(await screen.findByText(/исходную находку/)).toBeVisible();
  expect(queryErrorToast()).not.toBeInTheDocument();
  expect(editor).toBeEnabled();
  expect(editor).toHaveValue('');
  expect(content.scrollTop).toBe(150);
  expect(fixture.trace.filter((line) => line.startsWith('POST'))).toHaveLength(1);
  expect(fixture.trace).toMatchInlineSnapshot(`
    [
      "GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/chat/context",
      "GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/history",
      "GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/chat/usage",
      "SOURCES 00000000-0000-4000-8000-000000000016 <first>",
      "SOURCES 00000000-0000-4000-8000-000000000016 1",
      "GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/chat/context",
      "GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/chat/context",
      "POST /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/chat",
      "GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/chat/context",
      "GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/history",
      "GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/chat/usage",
      "GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/chat/context",
    ]
  `);
});

it('fences late history from an injected client ignoring abort on owner change and starts only new-owner GETs', async () => {
  const late = deferred<typeof history>();
  const trace: string[] = [];
  const api = chatApi();
  const oldClient: ChatClient = {
    ...createChatClient(scanSession(), api.fetcher),
    current: () => true,
    context: async () => {
      trace.push('old:context');

      return context;
    },
    history: async () => {
      trace.push('old:history');

      return late.promise;
    },
    usage: async () => {
      trace.push('old:usage');

      return usageSchema.parse(usage);
    },
  };
  const transport = sourceTransport();
  const results = transport.results;
  transport.results = async (...args) => {
    trace.push(`sources:${args[1] ?? '<first>'}`);

    return results(...args);
  };
  const view = render(<ScanChatPanel status={status} transport={transport} client={oldClient} />);
  await waitFor(() => expect(trace).toContain('sources:1'));
  const oldEditor = screen.getByLabelText('Вопрос чату');
  fireEvent.change(oldEditor, { target: { value: 'Старый черновик' } });
  act(() => {
    transitionScanSession('next-owner', new QueryClient(), true);
    const nextClient = createChatClient(scanSession(), async (...args) => {
      trace.push(`new:${args[1]?.method} ${String(args[0])}`);

      return api.fetcher(...args);
    });
    view.rerender(<ScanChatPanel status={status} transport={transport} client={nextClient} />);
  });
  await settled();
  expect(oldEditor).not.toBeInTheDocument();
  expect(screen.getByLabelText('Вопрос чату')).toHaveValue('');
  await act(async () =>
    late.resolve({
      ...history,
      turns: [
        {
          id: turnId,
          mutationId: turnId,
          state: 'completed',
          question: 'Чужой вопрос',
          report: binding,
          createdAt: 0,
          reply: { ...reply, text: 'Поздний чужой ответ' },
        },
      ],
    }),
  );
  expect(screen.queryByText('Чужой вопрос')).toBeNull();
  expect(screen.queryByText('Поздний чужой ответ')).toBeNull();
  expect(screen.getByRole('textbox', { name: 'Вопрос чату' })).toHaveValue('');
  expect(screen.getByRole('heading', { name: 'Напишите первое сообщение' })).toBeVisible();
  expect(screen.queryByRole('article')).not.toBeInTheDocument();
  expect(trace).toMatchInlineSnapshot(`
    [
      "old:context",
      "old:history",
      "old:usage",
      "sources:<first>",
      "sources:1",
      "new:GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/chat/context",
      "new:GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/history",
      "new:GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/chat/usage",
      "sources:<first>",
      "sources:1",
      "new:GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/chat/context",
      "old:context",
    ]
  `);
});

it('keeps historical source disclosures readable without navigation and checks live authority at click time', async () => {
  const fixture = setup({ historical: true });
  await settled();
  // History/editor readiness does not wait for the independent Markdown Suspense boundary.
  await waitFor(() => {
    expect(screen.getByText('Что проверить?', { selector: '.scan-markdown p' })).toBeInTheDocument();
    expect(screen.getByText('Проверьте', { selector: '[data-streamdown="strong"]' })).toBeInTheDocument();
  });
  const sources = screen.getByLabelText('Источники ответа');
  fireEvent.click(within(sources).getByText('Источники (1)', { selector: 'summary' }));
  const historical = within(sources).getByText('Исторический');
  expect(historical).toBeVisible();
  const provenance = within(sources).getByText(/Исторический источник, не находка текущего отчёта/);
  expect(provenance).not.toBeVisible();
  fireEvent.click(historical.closest('summary')!);
  expect(provenance).toBeVisible();
  expect(within(sources).queryByRole('link', { name: /Открыть раздел/ })).not.toBeInTheDocument();
  expect(fixture.navigate).not.toHaveBeenCalled();
  fixture.view.unmount();
  const current = setup({ failed: true });
  await settled();
  const editor = screen.getByRole('textbox', { name: 'Вопрос чату' });
  fireEvent.click(screen.getByRole('button', { name: 'Подготовить повтор вопроса' }));
  expect(editor).toHaveValue('Что проверить?');
  const beforePreferences = [...current.trace];
  act(() => saveReportPreferences({ language: 'original', autoSummary: false }));
  expect(screen.getByRole('textbox', { name: 'Вопрос чату' })).toBe(editor);
  expect(editor).toHaveValue('Что проверить?');
  expect(screen.getByRole('button', { name: 'Отправить вопрос' })).toBeDisabled();
  expect(screen.queryByRole('button', { name: 'Повторить загрузку' })).not.toBeInTheDocument();
  await settled();
  expect(current.trace.slice(beforePreferences.length)).toContainEqual(
    expect.stringMatching(/GET .*\/llm\/history$/),
  );
  expect(screen.queryByRole('button', { name: 'Подготовить повтор вопроса' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Отправить вопрос' })).toBeEnabled();
  expect(current.trace.every((line) => !line.startsWith('POST'))).toBe(true);
  current.view.unmount();
  const last = setup();
  last.api.head = {
    ...history,
    turns: [
      {
        id: turnId,
        mutationId: turnId,
        state: 'completed',
        question: 'Что проверить?',
        report: binding,
        createdAt: 0,
        reply,
      },
    ],
  };
  await settled();
  const currentSources = screen.getByLabelText('Источники ответа');
  fireEvent.click(within(currentSources).getByText('Источники (1)', { selector: 'summary' }));
  fireEvent.click(within(currentSources).getByText('Секреты', { selector: 'summary span' }));
  const link = within(currentSources).getByRole('link', { name: /Открыть раздел/ });
  expect(link).toBeVisible();
  vi.spyOn(last.client, 'current').mockReturnValue(false);
  fireEvent.click(link);
  expect(last.navigate).not.toHaveBeenCalled();
});

it('characterizes unknown readiness and paid consent without lifetime counters or a provider call', async () => {
  const api = chatApi();
  api.policy.disclosure = {
    ...moduleApiDisclosureSchema.options[1].parse({
      ...lifetimeContext.disclosure,
      provider: 'ModuleAPI',
      model: MODULEAPI_MODEL,
      costBasis: MODULEAPI_COST_BASIS,
      retention: 'unknown',
      tariffVerified: false,
    }),
    sentData: api.policy.disclosure!.sentData,
    localRetention: api.policy.disclosure!.localRetention,
  };
  const fixture = setup({
    intercept: async (input, init) => {
      if (String(input).endsWith('/readiness')) {
        return json({ errorCode: 'LLM_DISABLED' }, 503);
      }

      if (String(input).endsWith('/chat/usage')) {
        return json({ ...lifetimeUsage(), admission: { status: 'unavailable' } });
      }

      return api.fetcher(input, init);
    },
  });
  await settled();
  const editor = screen.getByRole('textbox', { name: 'Вопрос чату' });
  const send = screen.getByRole('button', { name: 'Отправить вопрос' });
  fireEvent.change(editor, { target: { value: 'Что проверить?' } });
  expect(editor).toHaveAttribute('aria-invalid', 'false');
  expect(send).toBeEnabled();
  expect(editor).not.toHaveAccessibleDescription(/платный запрос|ModuleAPI/);
  expect(screen.queryByRole('button', { name: 'Условия запроса' })).toBeNull();
  fireEvent.click(send);
  expect(await findErrorToast()).toHaveTextContent('Чат временно недоступен.');
  expect(fixture.trace.every((entry) => !entry.startsWith('POST'))).toBe(true);
  expect(editor).toHaveValue('Что проверить?');
  fireEvent.click(screen.getByRole('button', { name: 'Данные и использование' }));
  const dialog = screen.getByRole('dialog', { name: 'Данные и использование' });
  expect(dialog).toHaveTextContent('ModuleAPI');
  expect(within(dialog).getByRole('region', { name: 'Настройки подключения' })).toHaveTextContent(
    /Настройки подключения не подтверждены.*новая отправка запрещена/,
  );
  expect(dialog).not.toHaveTextContent(/Последний ответ|счётчики|токен|стоимост|бюджет/i);
  expect(fixture.trace).toMatchInlineSnapshot(`
    [
      "GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/chat/context",
      "GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/history",
      "GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/chat/usage",
      "SOURCES 00000000-0000-4000-8000-000000000016 <first>",
      "SOURCES 00000000-0000-4000-8000-000000000016 1",
      "GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/chat/context",
      "GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/readiness",
    ]
  `);
});

it('preserves StrictMode GET-only mount/cleanup traces', async () => {
  const api = chatApi();
  const trace: string[] = [];
  const client = createChatClient(scanSession(), async (...args) => {
    trace.push(`${args[1]?.method} ${String(args[0])}`);

    return api.fetcher(...args);
  });
  render(
    <StrictMode>
      <ScanChatPanel status={status} transport={sourceTransport()} client={client} />
    </StrictMode>,
  );
  await settled();
  expect(trace).toMatchInlineSnapshot(`
    [
      "GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/chat/context",
      "GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/chat/context",
      "GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/history",
      "GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/chat/usage",
      "GET /api/v1/browser/scans/00000000-0000-4000-8000-000000000016/llm/chat/context",
    ]
  `);
  expect(screen.getAllByRole('textbox', { name: 'Вопрос чату' })).toHaveLength(1);
  expect(screen.getByRole('button', { name: 'Отправить вопрос' })).toBeDisabled();
  expect(screen.getByRole('heading', { name: 'Напишите первое сообщение' })).toBeVisible();
});
