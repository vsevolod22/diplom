import '@testing-library/jest-dom/vitest';
import './mockChatEditor';
import { QueryClient } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ScanChatPanel } from '@/features/report-chat/ui/ScanChatPanel/ScanChatPanel';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { ChatError, createChatClient } from '@/shared/api/scans/llmChatClient';
import {
  chatContextSchema,
  PUBLIC_CHAT_SENT_DATA,
  type ChatHistory,
} from '@/shared/api/scans/llmChatContract';
import {
  binding,
  chatApi,
  context,
  history,
  reply,
  source,
  sourceTransport,
  status,
  turnId,
} from './llmChatFixtures';
import { findErrorToast, getErrorToast, mountAiToasts, queryErrorToast } from './aiToasts';

const QUESTION = 'Как проверить сохранённую находку?';
const DRAFT = 'Сначала проверим пакет';
const OWNER = 'batch26-synthetic-owner';
const queryClient = new QueryClient();
const completed: ChatHistory = {
  ...history,
  revision: 2,
  turns: [
    {
      id: turnId,
      mutationId: '00000000-0000-4000-8000-000000000026',
      state: 'completed',
      question: QUESTION,
      report: binding,
      createdAt: 0,
      reply,
    },
  ],
};
function terminal(state: 'failed' | 'cancelled' | 'interrupted' | 'pending'): ChatHistory {
  return {
    ...history,
    revision: 2,
    pending: state === 'pending' ? { turnId, state: 'pending' } : null,
    turns: [
      {
        id: turnId,
        mutationId: '00000000-0000-4000-8000-000000000026',
        state,
        question: QUESTION,
        report: binding,
        createdAt: 0,
      },
    ],
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });

  return { promise, resolve, reject };
}

function mount(head = completed) {
  const api = chatApi();
  api.head = structuredClone(head);
  const client = createChatClient(scanSession(), api.fetcher);
  const transport = sourceTransport();
  const view = render(<ScanChatPanel status={status} transport={transport} client={client} />);
  // Client replacement restarts the GET-only connection effect in the same report scope,
  // preserving the prior snapshot/draft without inventing the removed refresh control.
  const reconnect = () =>
    view.rerender(<ScanChatPanel status={status} transport={transport} client={{ ...client }} />);

  return { api, client, transport, view, reconnect };
}

const input = () => screen.getByRole('textbox', { name: 'Вопрос чату' });
const send = () => screen.getByRole('button', { name: 'Отправить вопрос' });
const region = () => screen.getByRole('region', { name: 'Чат по отчёту' });
async function ready() {
  await waitFor(() => expect(region()).toHaveAttribute('aria-busy', 'false'));
}

function prepare() {
  fireEvent.change(input(), { target: { value: DRAFT } });
  input().focus();
}

function noPosts(api: ReturnType<typeof chatApi>) {
  expect(api.requests.filter((r) => r.init.method === 'POST')).toHaveLength(0);
}

beforeEach(() => {
  mountAiToasts();
  localStorage.clear();
  sessionStorage.clear();
  transitionScanSession(OWNER, queryClient, true);
  // Uninjected network is an error, never a fallback to an existing deployment.
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.reject(new Error('OFFLINE_UNEXPECTED_NETWORK'))),
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  queryClient.clear();
});

it.each(['failed', 'cancelled', 'interrupted'] as const)(
  'persisted %s is terminal, not a still-pending answer, and invents no persisted reason',
  async (state) => {
    const { api, view } = mount(terminal(state));
    await ready();
    const article = region().querySelector('article')!;
    expect(article).not.toHaveTextContent('Ответ пока не получен.');
    expect(article).toHaveTextContent(/обнов|повтор|провер|заверш|отмен|прерван/i);
    expect(article).not.toHaveTextContent(
      /LLM_|invalid_content|429|rate_limited|списан|возвращён|ошибк[аи] провайдера/i,
    );
    expect(article).toHaveTextContent(QUESTION);
    noPosts(api);
    view.unmount();
    const remount = mount(terminal(state));
    await ready();
    expect(region().querySelectorAll('article')).toHaveLength(1);
    noPosts(remount.api);
  },
);

it('authoritative pending is distinct, blocks mutation and never auto-resends on mount/focus/reconnect', async () => {
  const { api, reconnect } = mount(terminal('pending'));
  await ready();
  prepare();
  expect(screen.getByRole('status', { name: 'Состояние подключения чата' })).toBeEmptyDOMElement();
  const pending = screen.getByText('Запрос ещё выполняется. Обновите историю позже.');
  expect(pending.closest('[role="status"]')).toBeVisible();
  expect(screen.queryByRole('article', { name: 'Текущий вопрос' })).toBeNull();
  expect(send()).toBeDisabled();
  fireEvent.focus(window);
  fireEvent(window, new Event('online'));
  expect(screen.getByRole('button', { name: 'Обновить историю' })).toBeEnabled();
  expect(screen.queryByRole('button', { name: /Отменить обновление|Остановить/ })).toBeNull();
  reconnect();
  await ready();
  expect(send()).toBeDisabled();
  noPosts(api);
});

it('failed initial history read retains an explicit GET-only retry without normal refresh or stop controls', async () => {
  const { api, client, view } = mount();
  await ready();
  vi.spyOn(client, 'history').mockRejectedValueOnce(new ChatError('LLM_HISTORY_UNAVAILABLE'));
  // A report remount models reload, not minimizing the still-mounted widget.
  view.rerender(
    <ScanChatPanel key="reopened" status={status} transport={sourceTransport()} client={client} />,
  );
  await ready();
  expect(await findErrorToast()).toHaveTextContent('История чата временно недоступна.');
  expect(screen.queryByText(QUESTION)).toBeNull();
  expect(send()).toBeDisabled();
  expect(screen.queryByRole('button', { name: 'Обновить историю' })).toBeNull();
  expect(screen.queryByRole('button', { name: /Отменить обновление|Остановить/ })).toBeNull();
  const before = api.requests.length;
  fireEvent.click(screen.getByRole('button', { name: 'Повторить загрузку' }));
  await ready();
  expect(screen.getByText(QUESTION)).toBeVisible();
  await waitFor(() => expect(queryErrorToast()).toBeNull());
  expect(screen.queryByRole('button', { name: 'Повторить загрузку' })).toBeNull();
  const recovery = api.requests.slice(before);
  expect(recovery.length).toBeGreaterThan(0);
  expect(recovery.every((request) => request.init.method === 'GET')).toBe(true);
  expect(recovery.filter((request) => request.path.endsWith('/history'))).toHaveLength(1);
  noPosts(api);
});

it('failed-question preparation is draft-only and focuses the composer without paid retry', async () => {
  const { api } = mount(terminal('failed'));
  await ready();
  fireEvent.click(screen.getByRole('button', { name: 'Подготовить повтор вопроса' }));
  expect(input()).toHaveValue(QUESTION);
  expect(input()).toHaveFocus();
  noPosts(api);
  fireEvent.focus(window);
  fireEvent(window, new Event('online'));
  await act(async () => {});
  noPosts(api);
});

it('same-owner/report client reconnect retains an explicitly stale prior view, draft and focus while all mutation actions are fenced', async () => {
  const { api, client, reconnect } = mount();
  await ready();
  prepare();
  const oldInput = input();
  expect(screen.queryByLabelText('Текст решения')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Сохранить решение' })).toBeNull();
  const gate = deferred<typeof context>();
  vi.spyOn(client, 'context').mockImplementationOnce(() => gate.promise);
  reconnect();
  expect(region()).toHaveAttribute('aria-busy', 'true');
  expect(screen.getByText(QUESTION)).toBeVisible();
  expect(region()).toHaveTextContent(/предыдущ|сохранённ|обновля/i);
  expect(input()).toBe(oldInput);
  expect(input()).toHaveValue(DRAFT);
  expect(input()).toHaveFocus();
  expect(send()).toBeDisabled();
  expect(screen.queryByRole('button', { name: 'Сохранить решение' })).toBeNull();
  expect(screen.queryByText('Отмена остановит ожидание, но запрос ещё может завершиться.')).toBeNull();
  await act(async () => gate.resolve(chatContextSchema.parse({ ...context, revision: 2 })));
  await ready();
  expect(screen.getByText(QUESTION)).toBeVisible();
  expect(input()).toHaveValue(DRAFT);
  expect(input()).toHaveFocus();
  noPosts(api);
});

it('stale prior terminal retry action cannot dispatch or replace a draft during metadata reconnect', async () => {
  const { api, client, reconnect } = mount(terminal('failed'));
  await ready();
  prepare();
  const gate = deferred<typeof context>();
  vi.spyOn(client, 'context').mockImplementationOnce(() => gate.promise);
  reconnect();
  expect(screen.queryByRole('button', { name: 'Подготовить повтор вопроса' })).toBeNull();
  expect(input()).toHaveValue(DRAFT);
  expect(send()).toBeDisabled();
  noPosts(api);
  await act(async () => gate.resolve(chatContextSchema.parse({ ...context, revision: 2 })));
  await ready();
  expect(input()).toHaveValue(DRAFT);
  noPosts(api);
});

it.each(['SESSION', 'ACCESS', 'INVALID', 'STALE', 'LLM_HISTORY_UNAVAILABLE', 'UNRECOGNIZED'] as const)(
  'metadata reconnect %s hides private prior history/sources and disables send, never fabricates a successful read',
  async (code) => {
    const { api, client, reconnect } = mount();
    await ready();
    prepare();
    const gate = deferred<typeof context>();
    vi.spyOn(client, 'context').mockImplementationOnce(() => gate.promise);
    reconnect();
    await act(async () =>
      gate.reject(code === 'UNRECOGNIZED' ? new Error('PRIVATE_BATCH26_INTERNAL') : new ChatError(code)),
    );
    await ready();
    expect(screen.queryByText(QUESTION)).toBeNull();
    expect(screen.queryByText('Источники (1)')).toBeNull();

    if (code === 'SESSION' || code === 'ACCESS') {
      expect(input()).toHaveValue('');
    }

    expect(send()).toBeDisabled();
    expect(await findErrorToast()).not.toHaveTextContent(/PRIVATE_BATCH26_INTERNAL|LLM_|INVALID/);
    noPosts(api);
  },
);

it('new owner immediately resets history, draft, disclosure and blocks a late old-owner publish', async () => {
  const { api, client, reconnect } = mount();
  await ready();
  prepare();
  const gate = deferred<typeof context>();
  vi.spyOn(client, 'context').mockImplementationOnce(() => gate.promise);
  reconnect();
  act(() => transitionScanSession('batch26-new-owner', queryClient));
  expect(screen.queryByText(QUESTION)).toBeNull();
  expect(input()).toHaveValue('');
  expect(send()).toBeDisabled();
  await act(async () => gate.resolve(chatContextSchema.parse({ ...context, revision: 2 })));
  expect(screen.queryByText(QUESTION)).toBeNull();
  expect(input()).toHaveValue('');
  noPosts(api);
});

it('different report immediately discards private prior view and draft instead of carrying stale data across report identities', async () => {
  const { api, client, transport, view } = mount();
  await ready();
  prepare();
  const other = { ...status, scanId: '00000000-0000-4000-8000-000000000099' };
  view.rerender(<ScanChatPanel status={other} transport={transport} client={client} />);
  expect(screen.queryByText(QUESTION)).toBeNull();
  expect(input()).toHaveValue('');
  await ready();
  expect(send()).toBeDisabled();
  noPosts(api);
});

it('completed answer and exact immutable source remain explicitly navigable after remount, with no automatic POST', async () => {
  const first = mount();
  await ready();
  noPosts(first.api);
  first.view.unmount();
  const { api } = mount();
  await ready();
  const sources = screen.getByLabelText('Источники ответа');
  expect(sources.tagName).toBe('DETAILS');
  expect(sources).not.toHaveAttribute('open');
  const outerToggle = within(sources).getByText(/^Источники \(1\)/, { selector: 'summary' });
  expect(outerToggle).toBeVisible();
  const row = document.getElementById(`chat-${turnId}-${source.finding.findingId}`)!;
  expect(sources.contains(row)).toBe(true);
  expect(row).not.toBeVisible();
  fireEvent.click(outerToggle);
  expect(sources).toHaveAttribute('open');
  expect(row).toBeVisible();
  const item = row.querySelector('details')!;
  expect(item).not.toHaveAttribute('open');
  expect(within(row).getByText(/Подтверждено текущим отчётом/)).not.toBeVisible();
  fireEvent.click(within(item).getByText('Секреты', { selector: 'summary span' }));
  expect(item).toHaveAttribute('open');
  expect(within(row).getByText(/Подтверждено текущим отчётом/)).toBeVisible();

  if (source.finding.check !== 'secret') {
    throw new Error('Wrong synthetic fixture');
  }

  expect(row).toHaveTextContent(source.finding.ruleId);
  expect(row).toHaveTextContent(source.finding.evidenceRef);
  expect(row).toHaveTextContent(`Строка: ${source.finding.line}`);
  noPosts(api);
});

it('capacity failure shows a short history-full message without claiming this chat alone is too long', async () => {
  const { api, client } = mount();
  await ready();
  vi.spyOn(client, 'chat').mockRejectedValueOnce(new ChatError('LLM_HISTORY_CAPACITY'));
  prepare();
  fireEvent.click(send());
  const alert = await findErrorToast();
  expect(alert).not.toHaveTextContent('В чате слишком много данных');
  expect(alert).toHaveTextContent('История заполнена. Обратитесь к оператору.');
  expect(alert).not.toHaveTextContent(/удалите|очистите|возврат выполнен|PRIVATE/);
  await ready();
  fireEvent.click(screen.getByRole('button', { name: 'Повторить загрузку' }));
  await ready();
  expect(screen.getByText(QUESTION)).toBeVisible();
  noPosts(api);
});

it('metadata deadline ends within bounds, hides old private view, never claims generation and rejects late publication', async () => {
  const { api, client, reconnect } = mount();
  await ready();
  prepare();
  const gate = deferred<typeof context>();
  vi.spyOn(client, 'context').mockImplementationOnce(() => gate.promise);
  vi.useFakeTimers();
  reconnect();
  expect(screen.getByText(QUESTION)).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Отменить обновление истории' })).toBeNull();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(45_010);
  });
  await act(async () => vi.advanceTimersByTimeAsync(10));
  vi.useRealTimers();
  await ready();
  expect(screen.queryByText(QUESTION)).toBeNull();
  expect(send()).toBeDisabled();
  expect(await findErrorToast()).toHaveTextContent('Загрузка остановлена.');
  expect(getErrorToast()).not.toHaveTextContent('Ответ ещё может сохраниться');
  await act(async () => gate.resolve(chatContextSchema.parse({ ...context, revision: 2 })));
  expect(screen.queryByText(QUESTION)).toBeNull();
  noPosts(api);
});

it('unmount aborts metadata reading and a late ignored-abort result cannot publish into the reopened report', async () => {
  const { api, client, view, reconnect } = mount();
  await ready();
  prepare();
  const gate = deferred<typeof context>();
  let readSignal: AbortSignal | undefined;
  vi.spyOn(client, 'context').mockImplementationOnce((_scanId, signal) => {
    readSignal = signal;

    return gate.promise;
  });
  reconnect();
  expect(screen.getByText(QUESTION)).toBeVisible();
  expect(send()).toBeDisabled();
  view.unmount();
  expect(readSignal?.aborted).toBe(true);
  expect(screen.queryByText(QUESTION)).toBeNull();
  const reopened = mount(history);
  await ready();
  expect(input()).toHaveValue('');
  expect(send()).toBeDisabled();
  await act(async () => gate.resolve(chatContextSchema.parse({ ...context, revision: 2 })));
  expect(screen.queryByText(QUESTION)).toBeNull();
  expect(screen.queryByLabelText('Источники ответа')).toBeNull();
  expect(input()).toHaveValue('');
  noPosts(api);
  noPosts(reopened.api);
});

it('changed policy clears the stale prior view before an unconfirmed history read finishes', async () => {
  const { api, client, reconnect } = mount();
  await ready();
  prepare();
  api.policy = { ...api.policy, policyVersion: 'd'.repeat(64) };
  const gate = deferred<ChatHistory>();
  vi.spyOn(client, 'history').mockImplementationOnce(() => gate.promise);
  reconnect();
  await waitFor(() => expect(screen.queryByText(QUESTION)).toBeNull());
  expect(send()).toBeDisabled();
  noPosts(api);
  await act(async () => gate.reject(new ChatError('STALE')));
  await ready();
  noPosts(api);
});

it('shows OpenAI consent without billing counters and prepares a retry without sending', async () => {
  const api = chatApi();
  api.head = terminal('failed');
  const data =
    'Sanitized scanner findings, package names, installed and reported fixed versions, and coverage; no raw evidence or credentials.' as const;
  api.policy = {
    ...context,
    requiresSavedConsent: true,
    disclosure: {
      provider: 'OpenAI',
      model: 'gpt-5.4-mini-2026-03-17',
      retention: 'no-training',
      operatorApprovedRouting: true,
      providerComplianceNotProvenByDeclaration: true,
      zeroDataRetentionVerified: false,
      costBasis: 'server-estimated-configured-rates-not-invoice',
      estimatedPrice: { unit: 'microUSD-per-million-tokens', input: 750000, output: 4500000 },
      data,
      monetaryLimit: 'uncapped',
      requestBudgetMicros: null,
      userBudgetMicros: null,
      scanBudgetMicros: null,
      sentData: PUBLIC_CHAT_SENT_DATA,
      localRetention:
        'Durable owner+scan history until separately authorized operator lifecycle; capacity can refuse; context cache only, not output cache.',
    },
  };
  const client = createChatClient(scanSession(), api.fetcher);
  vi.spyOn(client, 'readiness').mockResolvedValue({
    ...binding,
    status: 'locally-configured',
    localReady: true,
    blockers: [],
    credential: 'environment-valid',
    accounting: 'configured',
    quota: 'available',
    history: 'available',
    provider: {
      name: 'OpenAI',
      model: 'gpt-5.4-mini-2026-03-17',
      status: 'configured-unprobed',
      liveVerified: false,
    },
    generationVerified: false,
    requiresConsent: true,
    acceptsCredentials: false,
    setupAction: 'operator-server-environment-configuration',
  });
  vi.spyOn(client, 'usage').mockResolvedValue({
    ...binding,
    available: false,
    reason: 'unavailable',
    integrationEnabled: true,
    quotaEnabled: false,
  });
  render(
    <MemoryRouter>
      <ScanChatPanel status={status} transport={sourceTransport()} client={client} />
    </MemoryRouter>,
  );
  await ready();
  expect(screen.queryByLabelText('Условия OpenAI')).toBeNull();
  expect(region()).not.toHaveTextContent(/микро-USD|Оконные счётчики|Тариф|стоимост|бюджет|платн|₽|\$/i);
  expect(screen.queryByRole('button', { name: 'Условия запроса' })).toBeNull();
  expect(screen.queryByRole('checkbox', { name: /Разрешаю/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Данные и использование' }));
  const dialog = screen.getByRole('dialog', { name: 'Данные и использование' });
  expect(dialog).toHaveTextContent('OpenAI');
  expect(dialog).toHaveTextContent(api.policy.policyVersion!);
  expect(dialog).not.toHaveTextContent(/стоимост|бюджет|токен|платно/);
  noPosts(api);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Закрыть' }));
  fireEvent.click(screen.getByRole('button', { name: 'Подготовить повтор вопроса' }));
  expect(input()).toHaveValue(QUESTION);
  expect(input()).toHaveFocus();
  expect(send()).toBeEnabled();
  fireEvent.click(send());
  const consent = await screen.findByRole('dialog', { name: 'Отправка вопроса' });
  expect(consent).toHaveTextContent('Отправляя вопрос, вы соглашаетесь с пользовательским соглашением');
  expect(within(consent).getByRole('link', { name: 'пользовательским соглашением' })).toHaveAttribute(
    'href',
    '/agreement#chat',
  );
  expect(within(consent).getByRole('button', { name: 'Согласен и отправить' })).toBeVisible();
  fireEvent.click(within(consent).getByRole('button', { name: 'Отмена' }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Отправка вопроса' })).toBeNull());
  expect(input()).toHaveValue(QUESTION);
  noPosts(api);
});
