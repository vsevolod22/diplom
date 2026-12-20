import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LiveScanContext } from '@/features/scans/liveScanContext';
import { ScanDetailPage } from '@/pages/scans/ScanDetailPage';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { saveReportPreferences } from '@/shared/api/preferences/reportPreferences';
import { unavailableScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import type { ScanTransport } from '@/shared/api/scans/scanTransport';
import { chatApi, scanId, sourceTransport, status } from '../llmChatFixtures';

// The actual Detail, Widget, ChatPanel/controller/view and HTTP chat client remain mounted.
// This adapter covers controlled Markdown/ref focus, not native BlockNote geometry.
vi.mock('@/features/report-chat/ui/ChatMarkdownComposer/ChatMarkdownComposer', () => ({
  ChatMarkdownComposer: (props: {
    value: string;
    onChange(value: string): void;
    textareaRef: import('react').RefObject<HTMLElement | null>;
    disabled?: boolean;
    invalid?: boolean;
    describedBy?: string;
  }) => (
    <textarea
      role="textbox"
      aria-label="Вопрос чату"
      value={props.value}
      ref={(node) => {
        props.textareaRef.current = node;
      }}
      contentEditable={!props.disabled}
      aria-disabled={!!props.disabled}
      disabled={props.disabled}
      aria-invalid={props.invalid}
      aria-describedby={props.describedBy}
      onChange={(event) => props.onChange(event.target.value)}
    />
  ),
}));
// Keep unrelated summary automation and result-category pagination out of this navigation regression.
vi.mock('@/features/report-summary', () => ({ ScanSummaryPanel: () => null }));
vi.mock('@/features/scans/report/sections', () => ({ ScanReportSections: () => null }));

const owner = 'question-link-owner';
const clients: QueryClient[] = [];
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });

  return { promise, resolve };
}

function mount(options: { contextGate?: Promise<void>; chatGate?: Promise<void> } = {}) {
  const api = chatApi();
  const trace: string[] = [];
  const fetchCalls: Array<{ path: string; method: string; signal: AbortSignal | null | undefined }> = [];
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async (input, init) => {
      const path = String(input),
        method = init?.method ?? 'GET';
      fetchCalls.push({ path, method, signal: init?.signal });
      trace.push(`${method} ${path}`);

      if (
        !path.startsWith(`/api/v1/browser/scans/${scanId}/llm/`) ||
        (method !== 'GET' && !(method === 'POST' && path.endsWith('/chat')))
      ) {
        throw new Error('Forbidden request outside the controlled chat navigation fixture');
      }

      if (options.contextGate && path.endsWith('/chat/context')) {
        await options.contextGate;
      }

      if (options.chatGate && method === 'POST') {
        await options.chatGate;
      }

      return api.fetcher(input, init);
    }),
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  transitionScanSession(owner, client, true);
  saveReportPreferences({ language: 'original', autoSummary: false });
  const session = scanSession();
  const scope = ['live-scans', session.generation, owner] as const;
  const queryKey = [...scope, 'scan', scanId];
  client.setQueryData(queryKey, status);
  const source = sourceTransport();
  const get = vi.fn<ScanTransport['get']>(async () => {
    trace.push(`STATUS ${scanId}`);

    return status;
  });
  const results: ScanTransport['results'] = async (...args) => {
    trace.push(`SOURCES ${args[0]} ${args[1] ?? '<first>'}`);

    return source.results(...args);
  };
  const transport: ScanTransport = {
    ...unavailableScanTransport,
    ...source,
    get,
    results,
    kind: 'live',
    capabilities: { list: true, create: false, cancel: false, events: false },
  };
  const view = render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/scans/${scanId}`]}>
        <LiveScanContext.Provider value={{ scope, transport }}>
          <Routes>
            <Route path="/scans/:scanId" element={<ScanDetailPage />} />
          </Routes>
        </LiveScanContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  );

  return { ...view, api, trace, fetchCalls, client, get, queryKey };
}

async function closedAndReady(view: ReturnType<typeof mount>) {
  const editor = await screen.findByLabelText('Вопрос чату');
  await waitFor(() =>
    expect(document.getElementById('scan-report-chat')).toHaveAttribute('aria-busy', 'false'),
  );
  await waitFor(() => expect(view.client.getQueryState(view.queryKey)?.fetchStatus).toBe('idle'));
  expect(editor).not.toBeVisible();
  expect(screen.queryByRole('dialog', { name: 'Ассистент отчёта' })).not.toBeInTheDocument();
  expect(view.fetchCalls.map((call) => `${call.method} ${call.path}`)).toEqual([
    `GET /api/v1/browser/scans/${scanId}/llm/chat/context`,
    `GET /api/v1/browser/scans/${scanId}/llm/history`,
    `GET /api/v1/browser/scans/${scanId}/llm/chat/usage`,
    `GET /api/v1/browser/scans/${scanId}/llm/chat/context`,
  ]);
  expect(view.trace.filter((call) => call.startsWith('SOURCES '))).toEqual([
    `SOURCES ${scanId} <first>`,
    `SOURCES ${scanId} 1`,
  ]);
  expect(view.get).toHaveBeenCalledTimes(1);

  return editor;
}

async function activateLink(mode: 'pointer' | 'keyboard') {
  const user = userEvent.setup();
  const link = screen.getByRole('link', { name: 'Задать вопрос' });
  expect(link).toHaveAttribute('href', '#scan-report-chat');

  if (mode === 'pointer') {
    await user.click(link);
  } else {
    link.focus();
    await user.keyboard('{Enter}');
  }

  return link;
}

async function opened(view: ReturnType<typeof mount>, editor: HTMLElement) {
  const dialog = await screen.findByRole('dialog', { name: 'Ассистент отчёта' });
  expect(dialog).toBeVisible();
  expect(view.container).not.toContainElement(dialog);
  expect(screen.getByRole('textbox', { name: 'Вопрос чату' })).toBe(editor);
  await waitFor(() => expect(editor).toHaveFocus());
  expect(
    screen.queryByRole('button', { name: /Обновить историю|Отменить обновление|Остановить/ }),
  ).toBeNull();

  return dialog;
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  for (const client of clients.splice(0)) {
    transitionScanSession(null, client, true);
    client.clear();
  }
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each(['pointer', 'keyboard'] as const)(
  'actual question link opens the existing portal via %s, preserves focus/draft/mount and adds zero requests',
  async (mode) => {
    const view = mount();
    const editor = await closedAndReady(view);
    const preload = [...view.trace];
    const shortcut = await activateLink(mode);
    const dialog = await opened(view, editor);
    fireEvent.change(editor, { target: { value: '**Не отправлять** этот черновик' } });
    expect(view.trace).toEqual(preload);
    fireEvent.click(screen.getByRole('button', { name: 'Свернуть чат' }));
    expect(dialog).not.toBeVisible();
    expect(editor).toBeInTheDocument();
    expect(editor).toHaveValue('**Не отправлять** этот черновик');
    expect(shortcut).toHaveFocus();
    await activateLink(mode);
    expect(await opened(view, editor)).toBe(dialog);
    expect(editor).toHaveValue('**Не отправлять** этот черновик');
    expect(view.trace).toEqual(preload);
    const user = userEvent.setup();
    await user.keyboard('{Escape}');
    expect(dialog).not.toBeVisible();
    expect(shortcut).toHaveFocus();
    const launcher = screen.getByRole('button', { name: 'Открыть чат по отчёту' });
    await user.click(launcher);
    await opened(view, editor);
    await user.keyboard('{Escape}');
    expect(launcher).toHaveFocus();
    expect(view.trace).toEqual(preload);
    expect(view.fetchCalls.every((call) => call.method === 'GET')).toBe(true);
  },
);

it('opens the score calculation locally and keeps the unsent draft without a provider request', async () => {
  const view = mount();
  const editor = await closedAndReady(view);
  const preload = [...view.trace];
  await activateLink('keyboard');
  const dialog = await opened(view, editor);
  const question = 'Почему индекс безопасности такой низкий?';
  fireEvent.change(editor, { target: { value: question } });
  fireEvent.click(screen.getByRole('button', { name: 'Показать расчёт без отправки вопроса' }));
  const summary = screen.getByText('Как рассчитан индекс');
  expect(summary.closest('details')).toHaveAttribute('open');
  expect(summary).toHaveFocus();
  expect(dialog).not.toBeVisible();
  const launcher = screen.getByRole('button', { name: 'Открыть чат по отчёту' });
  expect(launcher).toBeVisible();
  expect(launcher).not.toHaveTextContent('Черновик');
  expect(launcher).toHaveAccessibleDescription('');
  await activateLink('pointer');
  await opened(view, editor);
  expect(editor).toHaveValue(question);
  expect(view.trace).toEqual(preload);
});

it('opens during the existing deferred GET preload, focuses the composer, and never steals manually moved focus when reads settle', async () => {
  const gate = deferred();
  const view = mount({ contextGate: gate.promise });
  const editor = await screen.findByLabelText('Вопрос чату');
  await waitFor(() => expect(view.client.getQueryState(view.queryKey)?.fetchStatus).toBe('idle'));
  await waitFor(() => expect(view.fetchCalls).toHaveLength(1));
  expect(editor).not.toBeVisible();
  expect(document.getElementById('scan-report-chat')).toHaveAttribute('aria-busy', 'true');
  await activateLink('keyboard');
  await opened(view, editor);
  expect(view.fetchCalls).toHaveLength(1);
  expect(screen.getByRole('button', { name: 'Отправить вопрос' })).toBeDisabled();
  const reportControl = screen.getByLabelText('Показать находки');
  reportControl.focus();
  await act(async () => gate.resolve());
  await waitFor(() =>
    expect(document.getElementById('scan-report-chat')).toHaveAttribute('aria-busy', 'false'),
  );
  expect(reportControl).toHaveFocus();
  expect(view.fetchCalls.map((call) => `${call.method} ${call.path}`)).toEqual([
    `GET /api/v1/browser/scans/${scanId}/llm/chat/context`,
    `GET /api/v1/browser/scans/${scanId}/llm/history`,
    `GET /api/v1/browser/scans/${scanId}/llm/chat/usage`,
    `GET /api/v1/browser/scans/${scanId}/llm/chat/context`,
  ]);
});

it('reopening through the actual link keeps one explicit in-flight Send alive without duplicate POST or generation', async () => {
  const gate = deferred();
  const view = mount({ chatGate: gate.promise });
  const editor = await closedAndReady(view);
  await activateLink('pointer');
  await opened(view, editor);
  fireEvent.change(editor, { target: { value: 'Что проверить?' } });
  fireEvent.click(screen.getByRole('button', { name: 'Отправить вопрос' }));
  await waitFor(() => expect(view.fetchCalls.filter((call) => call.method === 'POST')).toHaveLength(1));
  const sent = view.fetchCalls.find((call) => call.method === 'POST')!;
  expect(sent.path).toBe(`/api/v1/browser/scans/${scanId}/llm/chat`);
  const inFlight = [...view.trace];
  fireEvent.click(screen.getByRole('button', { name: 'Свернуть чат' }));
  await activateLink('keyboard');
  const dialog = screen.getByRole('dialog', { name: 'Ассистент отчёта' });
  expect(dialog).toBeVisible();
  expect(editor).toBeDisabled();
  expect(dialog).toHaveFocus();
  expect(sent.signal?.aborted).toBe(false);
  expect(view.trace).toEqual(inFlight);
  await act(async () => gate.resolve());
  await screen.findByText(/исходную находку/);
  await waitFor(() => expect(editor).toHaveValue(''));
  const settled = [...view.trace];
  fireEvent.click(screen.getByRole('button', { name: 'Свернуть чат' }));
  await activateLink('pointer');
  await opened(view, editor);
  expect(view.trace).toEqual(settled);
  expect(view.fetchCalls.filter((call) => call.method === 'POST')).toHaveLength(1);
  expect(view.api.requests.filter((call) => call.init.method === 'POST')).toHaveLength(1);
  expect(view.fetchCalls.some((call) => /summary|translation|history\/decision/.test(call.path))).toBe(false);
});

it('refuses navigation while the status query is being revalidated, then opens only after its successful fresh snapshot', async () => {
  const view = mount();
  const editor = await closedAndReady(view);
  const gate = deferred();
  view.get.mockImplementationOnce(async () => {
    await gate.promise;

    return status;
  });
  let revalidation!: Promise<void>;
  act(() => {
    revalidation = view.client.refetchQueries({ queryKey: view.queryKey, exact: true });
  });
  await waitFor(() => expect(view.client.getQueryState(view.queryKey)?.fetchStatus).toBe('fetching'));
  const reads = [...view.trace];
  await activateLink('pointer');
  expect(screen.queryByRole('dialog', { name: 'Ассистент отчёта' })).not.toBeInTheDocument();
  expect(view.trace).toEqual(reads);
  await act(async () => {
    gate.resolve();
    await revalidation;
  });
  await activateLink('pointer');
  await opened(view, editor);
  expect(view.trace).toEqual(reads);
});

it.each(['same-owner generation', 'other owner'] as const)(
  'a stale page navigation control cannot open the widget after %s changes',
  async (change) => {
    const view = mount();
    await closedAndReady(view);
    const transitionClient = new QueryClient();
    clients.push(transitionClient);
    // Keep the old presentation deliberately mounted; the production LiveScanSession would retire it.
    act(() =>
      transitionScanSession(change === 'other owner' ? 'different-owner' : owner, transitionClient, true),
    );
    const reads = [...view.trace];
    const link = screen.getByRole('link', { name: 'Задать вопрос' });
    fireEvent.click(link);
    expect(screen.queryByRole('dialog', { name: 'Ассистент отчёта' })).not.toBeInTheDocument();
    expect(view.trace).toEqual(reads);
    expect(view.fetchCalls.every((call) => call.method === 'GET')).toBe(true);
  },
);
