import '@testing-library/jest-dom/vitest';
import './mockChatEditor';
import userEvent from '@testing-library/user-event';
import { QueryClient } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ScanChatPanel } from '@/features/report-chat/ui/ScanChatPanel/ScanChatPanel';
import type { ReportSourceNavigate } from '@/features/report-sources/navigation';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import {
  readReportPreferences,
  REPORT_AUTOMATION_REVISION,
  saveReportPreferences,
} from '@/shared/api/preferences/reportPreferences';
import { createChatClient } from '@/shared/api/scans/llmChatClient';
import type { ChatContext, ChatHistory } from '@/shared/api/scans/llmChatContract';
import {
  binding,
  chatApi,
  context,
  epoch,
  history,
  json,
  reply,
  source,
  sourceTransport,
  status,
  turnId,
} from './llmChatFixtures';
import { findErrorToast, getErrorToast, mountAiToasts, queryErrorToast } from './aiToasts';

const { encodeDelivery } = await import(
  /* @vite-ignore */ '../../../server/api/src/llm/' + 'history-delivery.ts'
);

beforeEach(() => {
  mountAiToasts();
  transitionScanSession('alice', new QueryClient(), true);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
function mount(
  api = chatApi(),
  fetcher: typeof fetch = api.fetcher,
  onNavigateSource?: ReportSourceNavigate,
) {
  const transport = sourceTransport();
  const client = createChatClient(scanSession(), fetcher);
  const element = (injected = client) => (
    <>
      <p>Исходный отчёт · UNKNOWN coverage · findings сохранны</p>
      <ScanChatPanel
        status={status}
        transport={transport}
        client={injected}
        onNavigateSource={onNavigateSource}
      />
    </>
  );
  const view = render(element());
  // Same mounted scope, real GET effect and real cleanup abort; not a restored UI control.
  const reconnect = () => view.rerender(element({ ...client }));

  return { api, client, transport, view, reconnect };
}

async function open() {
  await waitFor(() =>
    expect(screen.getByRole('region', { name: 'Чат по отчёту' })).toHaveAttribute('aria-busy', 'false'),
  );
  expect(
    screen.queryByRole('button', { name: /Отменить обновление истории|Отменить ожидание чата/ }),
  ).toBeNull();
  expect(!!screen.queryByRole('button', { name: 'Обновить историю' })).toBe(
    !!screen.queryByText('Запрос ещё выполняется. Обновите историю позже.'),
  );
}

function inspectData(assertions: (dialog: HTMLElement) => void) {
  fireEvent.click(screen.getByRole('button', { name: 'Данные и использование' }));
  const dialog = screen.getByRole('dialog', { name: 'Данные и использование' });
  try {
    assertions(dialog);
  } finally {
    fireEvent.click(within(dialog).getByRole('button', { name: 'Закрыть' }));
  }
}

async function receipt() {
  await open();
  expect(await screen.findByRole('heading', { name: 'Ответ · проверьте по источникам' })).toBeVisible();
  noReceipt();
}

function noReceipt() {
  inspectData((dialog) =>
    expect(dialog).not.toHaveTextContent(
      /Последний ответ|остаток входных токенов|стоимост|Платный запрос|Бесплатный профиль/,
    ),
  );
}

function sources() {
  const list = screen.getByLabelText('Источники ответа');
  expect(list.tagName).toBe('DETAILS');
  expect(list).not.toHaveAttribute('open');
  fireEvent.click(list.querySelector(':scope > summary')!);
  const item = list.querySelector<HTMLDetailsElement>('li > details')!;
  expect(item).not.toHaveAttribute('open');
  fireEvent.click(item.querySelector(':scope > summary')!);
  expect(item).toBeVisible();

  return list;
}

function send(question = 'Что проверить?') {
  fireEvent.change(screen.getByLabelText('Вопрос чату'), { target: { value: question } });
  fireEvent.click(screen.getByRole('button', { name: 'Отправить вопрос' }));
}

it('restores an unsent report draft on return only within the same login and report', async () => {
  const api = chatApi();
  function visit(scope: string) {
    return render(
      <ScanChatPanel
        draftScope={scope}
        status={status}
        transport={sourceTransport()}
        client={createChatClient(scanSession(), api.fetcher)}
      />,
    );
  }

  const first = visit('image');
  fireEvent.change(await screen.findByLabelText('Вопрос чату'), { target: { value: 'Сверить версию' } });
  first.unmount();
  const other = visit('source');
  expect(await screen.findByLabelText('Вопрос чату')).toHaveValue('');
  other.unmount();
  const back = visit('image');
  expect(await screen.findByLabelText('Вопрос чату')).toHaveValue('Сверить версию');
  back.unmount();
  act(() => transitionScanSession('alice', new QueryClient(), true));
  visit('image');
  expect(await screen.findByLabelText('Вопрос чату')).toHaveValue('');
  expect(api.requests.some((request) => request.init.method === 'POST')).toBe(false);
});

it.each(['exact', 'another question', 'another mutation', 'another revision'] as const)(
  'checks pending turns after a lost response without retrying the POST: %s',
  async (match) => {
    const api = chatApi();
    let posts = 0;
    mount(api, async (input, init) => {
      if (init?.method !== 'POST') {
        return api.fetcher(input, init);
      }

      posts++;
      const body = JSON.parse(String(init.body));
      api.head = {
        ...history,
        revision: match === 'another revision' ? 3 : 1,
        pending: { turnId, state: 'pending' },
        turns: [
          {
            id: turnId,
            mutationId: match === 'another mutation' ? crypto.randomUUID() : body.mutationId,
            question: match === 'another question' ? 'Иной вопрос' : body.question,
            report: binding,
            createdAt: 1,
            state: 'pending',
          },
        ],
      };
      throw new TypeError('Network error');
    });
    await open();
    send();

    if (match === 'exact') {
      await screen.findByText('Запрос ещё выполняется. Обновите историю позже.');
      expect(screen.getByRole('button', { name: 'Обновить историю' })).toBeEnabled();
      expect(screen.queryByRole('button', { name: 'Повторить загрузку' })).not.toBeInTheDocument();
      expect(screen.getByLabelText('Вопрос чату')).toHaveValue('');
    } else {
      await screen.findByRole('button', { name: 'Повторить загрузку' });
      expect(screen.queryByText('Запрос ещё выполняется. Обновите историю позже.')).toBeNull();
      expect(screen.getByLabelText('Вопрос чату')).toHaveValue('Что проверить?');
    }

    expect(screen.getByRole('button', { name: 'Отправить вопрос' })).toBeDisabled();
    expect(posts).toBe(1);
  },
);

it('validates HTTP addresses as questions for the editor and submit together', async () => {
  mount();
  await open();
  const field = screen.getByLabelText('Вопрос чату');
  fireEvent.change(field, { target: { value: 'Где искать? https://example.org/guide' } });
  expect(field).toHaveAttribute('aria-invalid', 'false');
  expect(field.getAttribute('aria-describedby')).not.toContain('scan-chat-input-error');
  expect(screen.getByRole('button', { name: 'Отправить вопрос' })).toBeEnabled();
});
it.each(['HTML 502', 'lost connection', 'truncated frame'])(
  'recovers a committed answer after %s through GETs without repeating the paid POST',
  async (fault) => {
    const api = chatApi();
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await api.fetcher(input, init);

      if (String(input).endsWith('/chat')) {
        if (fault === 'lost connection') {
          throw new TypeError('Network error');
        }

        if (fault === 'truncated frame') {
          return new Response((await response.text()).slice(0, -5), {
            headers: { 'content-type': 'application/x-ndjson' },
          });
        }

        return new Response('Bad Gateway', { status: 502, headers: { 'content-type': 'text/html' } });
      }

      return response;
    });
    mount(api, fetcher);
    await open();
    send();
    await screen.findByText('Ответ восстановлен из истории без повторной отправки.');
    expect(screen.getByText(/исходную находку/)).toBeVisible();
    expect(screen.getByLabelText('Вопрос чату')).toHaveValue('');
    expect(api.requests.filter((request) => request.init.method === 'POST')).toHaveLength(1);
  },
);

it.each([false, true])(
  'reconciles a failed verification GET without clearing a newer draft: %s',
  async (edited) => {
    const api = chatApi();
    let loseVerification = false;
    const fetcher: typeof fetch = async (input, init) => {
      if (loseVerification && String(input).endsWith('/history')) {
        loseVerification = false;
        throw new TypeError('offline');
      }

      const result = await api.fetcher(input, init);

      if (init?.method === 'POST') {
        loseVerification = true;
      }

      return result;
    };
    mount(api, fetcher);
    await open();
    send();
    const retry = await screen.findByRole('button', { name: 'Повторить загрузку' });
    const input = screen.getByLabelText('Вопрос чату');

    if (edited) {
      fireEvent.change(input, { target: { value: 'Новый черновик' } });
    }

    fireEvent.click(retry);
    await screen.findByText('Ответ восстановлен из истории без повторной отправки.');
    expect(input).toHaveValue(edited ? 'Новый черновик' : '');
    expect(api.requests.filter((request) => request.init.method === 'POST')).toHaveLength(1);
  },
);

it('does not recover another mutation after uncertain delivery and never resends', async () => {
  const api = chatApi();
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const response = await api.fetcher(input, init);

    if (String(input).endsWith('/chat')) {
      api.head = {
        ...api.head,
        turns: api.head.turns.map((turn) => ({ ...turn, mutationId: crypto.randomUUID() })),
      };

      return new Response('Bad Gateway', { status: 502, headers: { 'content-type': 'text/html' } });
    }

    return response;
  });
  mount(api, fetcher);
  await open();
  send();
  await open();
  expect(screen.queryByText(/Ответ восстановлен из истории/)).not.toBeInTheDocument();
  expect(screen.queryByText(/исходную находку/)).not.toBeInTheDocument();
  expect(api.requests.filter((request) => request.init.method === 'POST')).toHaveLength(1);
});

it('shows an honest thinking indicator while the explicit chat request is pending', async () => {
  const api = chatApi();
  let releasePost!: () => void;
  let releaseHistory!: () => void;
  const post = new Promise<void>((resolve) => {
    releasePost = resolve;
  });
  const verifyHistory = new Promise<void>((resolve) => {
    releaseHistory = resolve;
  });
  let postReturned = false;
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === 'POST') {
      await post;
      const response = await api.fetcher(input, init);
      postReturned = true;

      return response;
    }

    if (postReturned && String(input).endsWith('/history')) {
      await verifyHistory;
    }

    return api.fetcher(input, init);
  });
  mount(api, fetcher);
  await open();
  send();
  const outgoing = screen.getByRole('article', { name: 'Текущий вопрос' });
  expect(within(outgoing).getByText('Что проверить?')).toBeVisible();
  await within(outgoing).findByText('ИИ готовит ответ');
  expect(screen.getByRole('status', { name: 'Состояние подключения чата' })).toBeEmptyDOMElement();
  await act(async () => releasePost());
  expect(within(outgoing).getByRole('status')).toHaveTextContent('Сверяем переписку…');
  expect(screen.queryByRole('heading', { name: 'Ответ · проверьте по источникам' })).toBeNull();
  await act(async () => releaseHistory());
  await waitFor(() =>
    expect(screen.queryByRole('article', { name: 'Текущий вопрос' })).not.toBeInTheDocument(),
  );
  expect(screen.getAllByText('Что проверить?')).toHaveLength(1);
});

it.each(['partial', 'failed', 'cancelled'] as const)(
  'B2 %s keeps the non-safe AI warning without claiming unchecked results are safe',
  async (state) => {
    const api = chatApi();
    render(
      <ScanChatPanel
        status={{ ...status, state }}
        transport={sourceTransport()}
        client={createChatClient(scanSession(), api.fetcher)}
      />,
    );
    await open();
    expect(screen.getByText('ИИ может ошибаться. Проверяйте ответы по источникам и отчёту.')).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Вопрос чату' })).toBeVisible();
    expect(api.requests.filter((request) => request.init.method === 'POST')).toHaveLength(0);
  },
);

it.each([
  ['я'.repeat(1025), 'Текст слишком длинный. Уберите 1 символ с конца.'],
  ['Ссылка file://example.test', 'Используйте ссылки HTTP или HTTPS'],
  ['<script>пример</script>', 'Уберите угловые скобки'],
  ['token=synthetic', 'Уберите конструкции с паролями'],
  ['A'.repeat(40), 'Уберите длинные непрерывные последовательности'],
  ['CANARY', 'Уберите служебный маркер'],
  ['Вопрос\u202e', 'Уберите управляющие или повреждённые символы'],
])('B2 invalid question explains rejection, keeps draft and sends no POST: %s', async (draft, message) => {
  const { api } = mount();
  await open();
  const input = screen.getByLabelText('Вопрос чату');
  fireEvent.change(input, { target: { value: draft } });
  expect(input).toHaveValue(draft);
  expect(input).toHaveAttribute('aria-invalid', 'true');
  const descriptionIds = input.getAttribute('aria-describedby')!.split(' ');
  expect(descriptionIds.every((id) => document.getElementById(id))).toBe(true);
  expect(document.getElementById('scan-chat-input-error')).toHaveTextContent(message);
  expect(screen.getByRole('button', { name: 'Отправить вопрос' })).toBeDisabled();
  expect(screen.queryByLabelText('Текст решения')).toBeNull();
  expect(api.requests.filter((request) => request.init.method === 'POST')).toHaveLength(0);
  fireEvent.change(screen.getByLabelText('Вопрос чату'), { target: { value: 'я'.repeat(1024) } });
  expect(screen.getByLabelText('Вопрос чату')).toHaveAttribute('aria-invalid', 'false');
  expect(document.getElementById('scan-chat-input-count')).toBeNull();
});

it('cross-tab preference replacement aborts an explicit POST preflight synchronously, not only during React cleanup', async () => {
  saveReportPreferences({ language: 'ru', autoSummary: true });
  const { client, api } = mount();
  await open();
  const accepted = readReportPreferences();
  const reads = api.requests.length;
  let abortedImmediately: boolean | undefined;
  let observedRevision: typeof accepted.revision | undefined;
  const context = api.policy;
  vi.spyOn(client, 'context').mockImplementationOnce(async (_id, signal) => {
    localStorage.setItem(
      'report-preferences:v1:alice',
      JSON.stringify({
        version: 1,
        automationRevision: REPORT_AUTOMATION_REVISION,
        language: 'original',
        autoSummary: false,
      }),
    );
    window.dispatchEvent(
      new StorageEvent('storage', { key: 'report-preferences:v1:alice', storageArea: localStorage }),
    );
    abortedImmediately = signal.aborted;
    observedRevision = readReportPreferences().revision;

    return context;
  });
  send();
  await waitFor(() => expect(abortedImmediately).toBeDefined());
  expect(abortedImmediately).toBe(true);
  expect(observedRevision).toBe(accepted.revision);
  await waitFor(() => expect(screen.getByRole('button', { name: 'Отправить вопрос' })).toBeEnabled());
  expect(api.requests.slice(reads).map((request) => request.init.method)).toEqual([
    'GET',
    'GET',
    'GET',
    'GET',
  ]);
  expect(screen.getByLabelText('Вопрос чату')).toHaveValue('Что проверить?');
});

it('after a dispatched question, a preference change rereads the committed turn without putting it back in the composer', async () => {
  const { client, api } = mount();
  await open();
  const sendQuestion = client.chat;
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const sendOnce = vi.spyOn(client, 'chat').mockImplementation(async (...args) => {
    const result = await sendQuestion(...args);
    await held;

    return result;
  });
  send();
  await waitFor(() => expect(api.head.turns).toHaveLength(1));
  const signal = sendOnce.mock.calls[0][3];
  const before = api.requests.length;
  act(() => saveReportPreferences({ language: 'ru', autoSummary: false }));
  expect(signal.aborted).toBe(true);
  expect(await screen.findByRole('heading', { name: 'Ответ · проверьте по источникам' })).toBeVisible();
  expect(screen.getByLabelText('Вопрос чату')).toHaveValue('');
  expect(screen.queryByText('Вопрос уже мог быть отправлен.')).not.toBeInTheDocument();
  expect(api.requests.slice(before).every((request) => request.init.method === 'GET')).toBe(true);
  await act(async () => release());
  expect(sendOnce).toHaveBeenCalledTimes(1);
  expect(api.requests.filter((request) => request.init.method === 'POST')).toHaveLength(1);
});

it('opens history and composer automatically, exposes disclosure and never dispatches a question on mount or focus', async () => {
  const { api } = mount();
  fireEvent.focus(window);
  expect(screen.getByLabelText('Вопрос чату')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Открыть чат' })).toBeNull();
  await open();
  expect(api.requests.every((r) => r.init.method === 'GET')).toBe(true);
  expect(screen.getByRole('region', { name: 'Чат по отчёту' })).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Напишите первое сообщение' })).toBeVisible();
  expect(document.querySelector('.scan-chat-decisions')).toBeNull();
  expect(screen.queryByText(/apodex\/apodex-1.1-mini:free/)).toBeNull();
  expect(screen.queryByLabelText('Текст решения')).toBeNull();
  expect(screen.queryByText(/остаток входных токенов 9850/)).toBeNull();
  expect(screen.queryByText(new RegExp(binding.scanId))).toBeNull();
  expect(document.getElementById('scan-chat-input-count')).toBeNull();
  expect(document.getElementById('scan-chat-send-help')).toBeNull();
  expect(screen.getByRole('textbox', { name: 'Вопрос чату' })).toHaveAccessibleDescription(/Shift\+Enter/);
  expect(screen.getByRole('region', { name: 'Чат по отчёту' })).not.toHaveTextContent(
    /Отправка кнопкой|согласие на передачу|Тариф провайдера|Условия запроса|Отправка в OpenRouter/,
  );
  inspectData((dialog) => {
    expect(within(dialog).getByText(/apodex\/apodex-1.1-mini:free/)).toBeVisible();
    expect(dialog).not.toHaveTextContent('novita/bf16');
    expect(dialog).toHaveTextContent(binding.scanId);
    expect(dialog).not.toHaveTextContent(/остаток входных токенов|стоимост|Бесплатный профиль/);
    expect(dialog).toHaveTextContent(context.policyVersion!);
    expect(dialog).toHaveTextContent('без автоматического срока удаления');
    expect(dialog).not.toHaveTextContent('Отсутствие хранения и обучения заявлено');
    expect(dialog).not.toHaveTextContent(/Согласие|Лимиты ИИ|Условия/);
  });
  expect(screen.queryByRole('checkbox')).toBeNull();
  expect((screen.getByRole('button', { name: 'Отправить вопрос' }) as HTMLButtonElement).disabled).toBe(true);
});
it('supports a labelled keyboard composer; pending draft survives a dependency reconnect that aborts its single send', async () => {
  const user = userEvent.setup();
  const { client, api, reconnect } = mount();
  await open();
  const chat = vi.spyOn(client, 'chat').mockImplementation(() => new Promise(() => {}));
  const input = screen.getByRole('textbox', { name: 'Вопрос чату' });
  await user.click(input);
  await user.type(input, 'Что проверить?{Shift>}{Enter}{/Shift}');
  expect(chat).not.toHaveBeenCalled();
  expect(api.requests.every((request) => request.init.method === 'GET')).toBe(true);
  const pendingDraft = (input as HTMLTextAreaElement).value;
  await user.tab();
  expect(screen.getByRole('button', { name: 'Отправить вопрос' })).toHaveFocus();
  await user.keyboard('{Enter}');
  await waitFor(() => expect(chat).toHaveBeenCalledTimes(1));
  expect(screen.getByRole('button', { name: 'Отправить вопрос' })).toBeDisabled();
  expect(input).toBeDisabled();
  expect(input).toHaveValue('');
  expect(screen.getByRole('status', { name: 'Состояние подключения чата' })).toBeEmptyDOMElement();
  expect(screen.getByRole('article', { name: 'Текущий вопрос' })).toHaveTextContent('ИИ готовит ответ');
  reconnect();
  expect(chat.mock.calls[0][3].aborted).toBe(true);
  expect(screen.getByLabelText('Вопрос чату')).toBe(input);
  expect(input).toHaveValue(pendingDraft);
  await open();
  expect(screen.getByLabelText('Вопрос чату')).toBe(input);
  expect(input).toHaveValue(pendingDraft);
  expect(chat).toHaveBeenCalledTimes(1);
  expect(api.requests.every((request) => request.init.method === 'GET')).toBe(true);
});

it('uses the current question without a consent checkbox, submits once, verifies late-page citations and rereads durable completion', async () => {
  const { api, transport } = mount();
  await open();
  fireEvent.change(screen.getByLabelText('Вопрос чату'), { target: { value: 'Вопрос' } });
  fireEvent.change(screen.getByLabelText('Вопрос чату'), { target: { value: 'Новый вопрос' } });
  expect(screen.queryByRole('checkbox', { name: /Разрешаю один запрос/ })).toBeNull();
  send();
  fireEvent.click(screen.getByRole('button', { name: 'Отправить вопрос' }));
  await receipt();
  expect(api.requests.filter((r) => r.init.method === 'POST')).toHaveLength(1);
  const list = sources();
  expect(within(list).getByText(/^Источники \(1\)/, { selector: 'summary' })).toBeVisible();
  expect(screen.getByText('Подтверждено текущим отчётом, не текстом ИИ.')).toBeVisible();
  const row = document.getElementById(`chat-${turnId}-${source.finding.findingId}`)!;
  expect(list.querySelectorAll(':scope > ul > li')).toHaveLength(1);
  expect(list.contains(row)).toBe(true);
  expect(row).toBeVisible();

  if (source.finding.check !== 'secret') {
    throw new Error('Expected secret source fixture');
  }

  expect([...row.querySelectorAll('code')].map((code) => code.textContent)).toEqual([
    source.finding.ruleId,
    source.finding.evidenceRef,
  ]);
  expect(row).toHaveTextContent(`Строка: ${source.finding.line}`);
  expect(screen.getByText('Подтверждено текущим отчётом, не текстом ИИ.')).toBeVisible();
  expect(screen.queryByText(/Последний ответ: входных токенов 100/)).toBeNull();
  expect(row).toHaveTextContent('Подтверждено текущим отчётом, не текстом ИИ.');
  expect(transport.results).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole('checkbox', { name: /Разрешаю один запрос/ })).toBeNull();
  expect(api.head.turns).toHaveLength(1);
  expect(api.head.revision).toBe(2);
});
it('does not resend after an error or refreshed context; a new send builds fresh consent and mutation ID', async () => {
  const api = chatApi();
  let fail = true;
  const fetcher = vi.fn<typeof fetch>(async (input, init) => {
    if (init?.method === 'POST' && fail) {
      fail = false;

      return json({ errorCode: 'LLM_PROVIDER_UNAVAILABLE' }, 503);
    }

    return api.fetcher(input, init);
  });
  mount(api, fetcher);
  await open();
  send('Что подтверждено отчётом?');
  const alert = await findErrorToast();
  expect(alert.textContent).toContain('Чат временно недоступен.');
  expect(screen.queryByRole('heading', { name: 'Ответ · проверьте по источникам' })).toBeNull();
  const postBodies = () =>
    fetcher.mock.calls
      .filter(([, init]) => init?.method === 'POST')
      .map(([, init]) => JSON.parse(String(init?.body)));
  expect(postBodies()).toHaveLength(1);
  api.policy = { ...api.policy, policyVersion: 'd'.repeat(64) };
  fireEvent.focus(window);
  fireEvent(window, new Event('online'));
  await act(async () => {});
  expect(postBodies()).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Повторить загрузку' }));
  await open();
  await waitFor(() => expect(queryErrorToast()).toBeNull());
  expect(screen.getByLabelText('Вопрос чату')).toHaveValue('Что подтверждено отчётом?');
  expect(postBodies()).toHaveLength(1);
  const sendButton = screen.getByRole('button', { name: 'Отправить вопрос' });
  expect(sendButton).toHaveAccessibleDescription(/Shift\+Enter/);
  for (const id of sendButton.getAttribute('aria-describedby')!.split(/\s+/)) {
    expect(document.getElementById(id)).toBeInTheDocument();
  }
  fireEvent.click(sendButton);
  fireEvent.click(sendButton);
  await screen.findByRole('heading', { name: 'Ответ · проверьте по источникам' });
  expect(postBodies()).toHaveLength(2);
  expect(postBodies()[1].consent).toEqual({ accepted: true, policyVersion: api.policy.policyVersion });
  expect(postBodies()[1].mutationId).not.toBe(postBodies()[0].mutationId);
  expect(screen.getAllByRole('heading', { name: 'Вопрос' })).toHaveLength(1);
  expect(screen.getByRole('region', { name: 'Чат по отчёту' })).toBeVisible();
});

it('keeps historical English answers verbatim under Russian UI labels without pretending to translate or generating again', async () => {
  const api = chatApi();
  const text = 'Previously saved English explanation.';
  api.head = {
    ...history,
    turns: [
      {
        id: turnId,
        mutationId: turnId,
        question: 'Сохранённый вопрос',
        state: 'completed',
        report: binding,
        createdAt: 0,
        reply: { ...reply, text },
      },
    ],
  };
  mount(api);
  await open();
  expect(screen.getByText(text).textContent).toBe(text);
  expect(screen.getByRole('heading', { name: 'Ответ · проверьте по источникам' })).toBeTruthy();
  expect(screen.getByText(/^Источники \(1\)/, { selector: 'summary' })).toBeVisible();
  expect(screen.queryByText(/Гипотеза ·/)).toBeNull();
  expect(api.requests.every((request) => request.init.method === 'GET')).toBe(true);
});

it('reopens same-owner durable history after reauthentication, while never borrowing previous local consent', async () => {
  const { api } = mount();
  await open();
  send();
  await receipt();
  act(() => transitionScanSession('alice', new QueryClient(), true));
  expect(screen.queryByText('Что проверить?')).toBeNull();
  cleanup();
  mount(api);
  await open();
  await screen.findByText('Что проверить?');
  expect(api.requests.filter((r) => r.init.method === 'POST')).toHaveLength(1);
  expect(screen.queryByRole('checkbox', { name: /Разрешаю один запрос/ })).toBeNull();
});
it('keeps the legacy decision client/CAS contract with zero chat calls while its product UI is removed', async () => {
  const api = chatApi();
  api.policy = { ...context, enabled: false, disclosure: null, policyVersion: null };
  const { client } = mount(api);
  await open();
  expect(screen.queryByLabelText('Текст решения')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Сохранить решение' })).toBeNull();
  const signal = new AbortController().signal;
  const accepted = await client.context(status.scanId, signal);
  await client.decision(
    accepted,
    'Сначала проверить конфигурацию',
    ['secret-0-1'],
    crypto.randomUUID(),
    signal,
  );
  const posts = api.requests.filter((r) => r.init.method === 'POST');
  expect(posts).toHaveLength(1);
  expect(posts[0].path.endsWith('/history/decision')).toBe(true);
  expect(JSON.parse(String(posts[0].init.body))).toMatchObject({
    revision: 0,
    text: 'Сначала проверить конфигурацию',
    findingIds: ['secret-0-1'],
  });
  expect(api.head.decisions).toHaveLength(1);
});
for (const change of ['revision', 'epoch', 'report', 'policy', 'disabled'] as const) {
  it(`rechecks ${change} before dispatch, produces zero POST and resets consent`, async () => {
    const api = chatApi();
    mount(api);
    await open();

    if (change === 'revision') {
      api.head = { ...api.head, revision: 1 };
    } else if (change === 'epoch') {
      api.head = { ...api.head, epoch: turnId };
    } else if (change === 'report') {
      api.policy = { ...api.policy, reportVersion: 'd'.repeat(64) };
    } else if (change === 'policy') {
      api.policy = { ...api.policy, policyVersion: 'd'.repeat(64) };
    } else {
      api.policy = { ...context, enabled: false, policyVersion: null, disclosure: null };
    }

    send();
    await findErrorToast();
    expect(api.requests.filter((r) => r.init.method === 'POST')).toHaveLength(0);
    expect(screen.getByText(/Исходный отчёт/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Отправить вопрос' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });
}
for (const code of [
  'LLM_HISTORY_CONFLICT',
  'LLM_HISTORY_CAPACITY',
  'LLM_CONTEXT_LIMIT',
  'LLM_QUOTA_EXCEEDED',
  'LLM_HISTORY_UNAVAILABLE',
  'LLM_CONFIGURATION_UNAVAILABLE',
  'LLM_PROVIDER_UNAVAILABLE',
  'LLM_UNAVAILABLE',
  'LLM_NO_EVIDENCE',
  'LLM_REPORT_UNAVAILABLE',
]) {
  it(`${code} does not retry, echo diagnostics, remove findings or optimistically confirm anything`, async () => {
    const api = chatApi();
    const fetcher: typeof fetch = vi.fn(async (input, init) =>
      init?.method === 'POST'
        ? json({ errorCode: code, message: 'PRIVATE_CANARY' }, 409)
        : api.fetcher(input, init),
    );
    mount(api, fetcher);
    await open();
    send();
    const alert = await findErrorToast();
    expect(alert.textContent).not.toContain('PRIVATE_CANARY');
    expect(screen.getByText('Исходный отчёт · UNKNOWN coverage · findings сохранны')).toBeTruthy();
    expect(api.head.turns).toHaveLength(0);
    expect(
      (fetcher as ReturnType<typeof vi.fn>).mock.calls.filter(
        (c) => (c[1] as RequestInit)?.method === 'POST',
      ),
    ).toHaveLength(1);
  });
}
it.each([429, 503, 401])(
  'shows classified provider HTTP %s from backend frames and recovers failed history through GET without repeating the question',
  async (providerStatus) => {
    const api = chatApi();
    const auth = providerStatus === 401;
    const errorCode = auth ? 'LLM_PROVIDER_AUTH_FAILED' : 'LLM_PROVIDER_RATE_LIMITED';
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      if (init?.method !== 'POST') {
        return api.fetcher(input, init);
      }

      const body = JSON.parse(String(init.body));
      api.head = {
        ...history,
        revision: 2,
        turns: [
          {
            id: turnId,
            mutationId: body.mutationId,
            question: body.question,
            report: binding,
            createdAt: 0,
            state: 'failed',
          },
        ],
      };

      return new Response(
        encodeDelivery({
          ...binding,
          epoch,
          revision: 2,
          mutationId: body.mutationId,
          turnId,
          outcome: 'failed',
          receipt: 'unavailable',
          failure: {
            errorCode,
            providerFailure: {
              kind: auth ? 'auth_failed' : 'rate_limited',
              status: providerStatus,
              ...(auth ? {} : { retryAfterSeconds: 0 }),
            },
          },
        }).lines.join(''),
        { headers: { 'Content-Type': 'application/x-ndjson' } },
      );
    });
    const { reconnect } = mount(api, fetcher);
    await open();
    send();
    const alert = await findErrorToast();
    expect(alert.textContent).toContain(auth ? 'Чат временно недоступен' : 'Сервис занят. Попробуйте позже.');
    expect(alert.textContent).not.toMatch(/HTTP|LLM_|квот|receipt|0 с/);
    expect(screen.queryByText('Ответ · проверьте по источникам')).toBeNull();
    expect(screen.getByText('Не удалось получить ответ.')).toBeVisible();
    expect((screen.getByRole('button', { name: 'Отправить вопрос' }) as HTMLButtonElement).disabled).toBe(
      false,
    );
    vi.useFakeTimers();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(86400001);
    });
    expect(fetcher.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1);
    vi.useRealTimers();
    reconnect();
    await open();
    await screen.findByText('Не удалось получить ответ.');
    expect(screen.queryByRole('checkbox', { name: /Разрешаю один запрос/ })).toBeNull();
    expect((screen.getByRole('button', { name: 'Отправить вопрос' }) as HTMLButtonElement).disabled).toBe(
      false,
    );
    expect(fetcher.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1);
    expect(screen.getByText('Исходный отчёт · UNKNOWN coverage · findings сохранны')).toBeTruthy();
  },
);

it('discard invalid current-report citation; historical sources are marked unresolved rather than current facts', async () => {
  const api = chatApi();
  api.head = {
    ...history,
    turns: [
      {
        id: turnId,
        mutationId: turnId,
        question: 'Исторический вопрос',
        state: 'completed',
        report: { ...binding, reportVersion: 'd'.repeat(64) },
        createdAt: 0,
        reply: {
          ...reply,
          reportVersion: 'd'.repeat(64),
          sources: [{ ...source, reportVersion: 'd'.repeat(64) }],
        },
      },
    ],
  };
  const onNavigateSource = vi.fn(() => true);
  const { view, transport, client } = mount(api, api.fetcher, onNavigateSource);
  await open();
  const list = sources();
  const historical = document.getElementById(`chat-${turnId}-${source.finding.findingId}`)!;
  expect(list).toHaveAttribute('open');
  expect(list.contains(historical)).toBe(true);
  expect(historical).toBeVisible();
  expect(within(historical).getByText(/Исторический источник/)).toBeVisible();
  expect(historical).not.toHaveTextContent('Подтверждено текущим отчётом, не текстом ИИ.');
  expect(within(historical).queryByRole('link')).toBeNull();
  const unavailable = within(historical).getByText(
    'Открыть раздел «Возможные секреты» · переход сейчас недоступен',
  );
  fireEvent.click(unavailable);
  expect(onNavigateSource).not.toHaveBeenCalled();
  expect(api.requests.filter((request) => request.init.method === 'POST')).toHaveLength(0);
  view.unmount();
  api.head = {
    ...history,
    turns: [
      {
        ...api.head.turns[0],
        report: binding,
        state: 'completed',
        reply: {
          ...reply,
          sources: [{ ...source, finding: { ...source.finding, findingId: 'secret-0-9' } }],
        },
      },
    ],
  };
  render(
    <ScanChatPanel
      status={status}
      transport={transport}
      client={client}
      onNavigateSource={onNavigateSource}
    />,
  );
  await findErrorToast();
  expect(screen.queryByText('Исторический вопрос')).toBeNull();
  expect(onNavigateSource).not.toHaveBeenCalled();
});
it('dependency reconnect aborts the pending request and suppresses its late response while authoritative history still reports pending', async () => {
  const api = chatApi();
  let resolve!: (value: Response) => void;
  let requestSignal: AbortSignal | null | undefined;
  const fetcher = vi.fn<typeof fetch>((input, init) => {
    if (init?.method !== 'POST') {
      return api.fetcher(input, init);
    }

    requestSignal = init.signal;
    const body = JSON.parse(String(init.body));
    // A dispatched server operation can remain pending after this client stops waiting.
    api.head = {
      ...history,
      revision: 1,
      pending: { turnId, state: 'pending' },
      turns: [
        {
          id: turnId,
          mutationId: body.mutationId,
          state: 'pending',
          question: body.question,
          report: binding,
          createdAt: 0,
        },
      ],
    };

    return new Promise<Response>((done) => {
      resolve = done;
    });
  });
  const { reconnect } = mount(api, fetcher);
  await open();
  const input = screen.getByLabelText('Вопрос чату');
  send();
  await waitFor(() => expect(resolve).toBeTypeOf('function'));
  expect(requestSignal?.aborted).toBe(false);
  reconnect();
  expect(requestSignal?.aborted).toBe(true);
  expect(screen.getByLabelText('Вопрос чату')).toBe(input);
  expect(input).toHaveValue('Что проверить?');
  await open();
  expect(screen.getByRole('status', { name: 'Состояние подключения чата' })).toBeEmptyDOMElement();
  expect(screen.getByText('Запрос ещё выполняется. Обновите историю позже.')).toBeVisible();
  expect(screen.queryByRole('article', { name: 'Текущий вопрос' })).toBeNull();
  await act(async () =>
    resolve(
      json({
        ...binding,
        epoch: context.epoch,
        revision: 2,
        turnId,
        deliveryMode: 'completed-response',
        reply,
        usage: {
          input: 1,
          output: 1,
          costMicros: 0,
          source: 'server-validated-provider-reported-not-invoice',
        },
      }),
    ),
  );
  noReceipt();
  expect(screen.queryByRole('heading', { name: 'Ответ · проверьте по источникам' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Отправить вопрос' })).toBeDisabled();
  expect(input).toHaveValue('Что проверить?');
  expect(fetcher.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1);
  expect(api.head.pending).toEqual({ turnId, state: 'pending' });
  expect(screen.getByText(/Исходный отчёт/)).toBeTruthy();
});
it('whole chat operation is bounded at 120 seconds even when an injected client ignores abort', async () => {
  const { client } = mount();
  await open();
  const chat = vi.spyOn(client, 'chat').mockImplementation(() => new Promise(() => {}));
  vi.useFakeTimers();
  send();
  await act(async () => vi.advanceTimersByTimeAsync(45_001));
  expect(queryErrorToast()).toBeNull();
  expect((screen.getByRole('button', { name: 'Отправить вопрос' }) as HTMLButtonElement).disabled).toBe(true);
  await act(async () => vi.advanceTimersByTimeAsync(74_998));
  expect(queryErrorToast()).toBeNull();
  expect(chat.mock.calls[0][3].aborted).toBe(false);
  await act(async () => vi.advanceTimersByTimeAsync(1));
  expect(chat.mock.calls[0][3].aborted).toBe(true);
  expect(chat).toHaveBeenCalledTimes(1);
  await act(async () => vi.advanceTimersByTimeAsync(10));
  expect(getErrorToast().textContent).toContain('Не удалось получить ответ. Обновите историю.');
  expect((screen.getByRole('button', { name: 'Отправить вопрос' }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByText(/Исходный отчёт/)).toBeTruthy();
});
it('preflight and postflight reads share the same 120-second generation budget', async () => {
  const { client } = mount();
  await open();
  const read = client.context;
  const generate = client.chat;
  let reads = 0;
  let finish!: (value: ChatContext) => void;
  vi.spyOn(client, 'context').mockImplementation(async (id, signal) => {
    if (++reads > 1) {
      return new Promise((resolve) => {
        finish = resolve;
      });
    }

    await new Promise((resolve) => setTimeout(resolve, 10_000));

    return read(id, signal);
  });
  const chat = vi.spyOn(client, 'chat').mockImplementation(async (...args) => {
    await new Promise((resolve) => setTimeout(resolve, 100_000));

    return generate(...args);
  });
  vi.useFakeTimers();
  send();
  await act(async () => vi.advanceTimersByTimeAsync(110_001));
  expect(chat).toHaveBeenCalledTimes(1);
  expect(reads).toBe(2);
  expect(queryErrorToast()).toBeNull();
  await act(async () => vi.advanceTimersByTimeAsync(9_998));
  expect(chat.mock.calls[0][3].aborted).toBe(false);
  await act(async () => vi.advanceTimersByTimeAsync(1));
  expect(chat.mock.calls[0][3].aborted).toBe(true);
  await act(async () => vi.advanceTimersByTimeAsync(10));
  expect(getErrorToast().textContent).toContain('Не удалось получить ответ. Обновите историю.');
  await act(async () => finish({ ...context, revision: 2 }));
  expect(screen.queryByText('**Проверьте** исходную находку')).toBeNull();
  expect(chat).toHaveBeenCalledTimes(1);
});

it('passive dependency reconnect still stops at 45 seconds without losing its pending draft', async () => {
  const { client, api, reconnect } = mount();
  await open();
  const read = vi.spyOn(client, 'context').mockImplementation(() => new Promise(() => {}));
  const input = screen.getByLabelText('Вопрос чату');
  fireEvent.change(input, { target: { value: 'Не отправлять черновик' } });
  vi.useFakeTimers();
  reconnect();
  expect(screen.getByLabelText('Вопрос чату')).toBe(input);
  expect(input).toHaveValue('Не отправлять черновик');
  await act(async () => vi.advanceTimersByTimeAsync(44_999));
  expect(read.mock.calls[0][1].aborted).toBe(false);
  await act(async () => vi.advanceTimersByTimeAsync(1));
  expect(read.mock.calls[0][1].aborted).toBe(true);
  await act(async () => vi.advanceTimersByTimeAsync(10));
  expect(getErrorToast()).toHaveTextContent('Загрузка остановлена.');
  expect(input).toHaveValue('Не отправлять черновик');
  expect(screen.getByRole('button', { name: 'Отправить вопрос' })).toBeDisabled();
  expect(api.requests.filter((request) => request.init.method === 'POST')).toHaveLength(0);
});

it('scan A→B→A, owner switch and same-owner reauth never carry draft, consent or late answer', async () => {
  const api = chatApi();
  let resolve!: (value: Response) => void;
  const fetcher: typeof fetch = vi.fn((input, init) =>
    init?.method === 'POST'
      ? new Promise<Response>((r) => {
          resolve = r;
        })
      : api.fetcher(input, init),
  );
  const { view, client, transport } = mount(api, fetcher);
  await open();
  send('Старый вопрос');
  await waitFor(() => expect(resolve).toBeTypeOf('function'));
  view.rerender(
    <ScanChatPanel status={{ ...status, scanId: turnId }} transport={transport} client={client} />,
  );
  expect((screen.getByRole('button', { name: 'Отправить вопрос' }) as HTMLButtonElement).disabled).toBe(true);
  view.rerender(<ScanChatPanel status={status} transport={transport} client={client} />);
  resolve(json(reply));
  await act(async () => {});
  expect(screen.queryByText('Старый вопрос')).toBeNull();
  await open();
  expect((screen.getByLabelText('Вопрос чату') as HTMLTextAreaElement).value).toBe('');
  act(() => transitionScanSession('bob', new QueryClient(), true));
  expect((screen.getByRole('button', { name: 'Отправить вопрос' }) as HTMLButtonElement).disabled).toBe(true);
});
it('a dependency-aborted noncooperative snapshot cannot overwrite a newer reconnect generation', async () => {
  const api = chatApi();
  const client = createChatClient(scanSession(), api.fetcher);
  let resolve!: (value: ChatContext) => void;
  let oldSignal!: AbortSignal;
  const next = { ...context, epoch: turnId };
  client.context = vi
    .fn()
    .mockImplementationOnce((_id: string, signal: AbortSignal) => {
      oldSignal = signal;

      return new Promise<ChatContext>((r) => {
        resolve = r;
      });
    })
    .mockResolvedValueOnce(next)
    .mockResolvedValueOnce(next)
    .mockResolvedValueOnce(context);
  client.history = vi.fn(async (value) => {
    const captured = value as ChatContext;
    const old: ChatHistory = {
      ...history,
      turns: [
        {
          id: turnId,
          mutationId: turnId,
          question: 'Старый снимок',
          state: 'failed',
          report: binding,
          createdAt: 0,
        },
      ],
    };

    return captured.epoch === next.epoch ? { ...history, epoch: next.epoch } : old;
  });
  const transport = sourceTransport();
  const view = render(<ScanChatPanel status={status} transport={transport} client={client} />);
  expect(oldSignal.aborted).toBe(false);
  view.rerender(<ScanChatPanel status={status} transport={transport} client={{ ...client }} />);
  expect(oldSignal.aborted).toBe(true);
  await open();
  resolve(context);
  await act(async () => {});
  expect(screen.queryByText('Старый снимок')).toBeNull();
  expect(client.history).toHaveBeenCalledTimes(2);
  inspectData((dialog) => expect(dialog).toHaveTextContent(`поколение ${next.epoch}`));
});
it('persisted pending state prevents overlapping chat/decision and is not polled or resent', async () => {
  const api = chatApi();
  api.head = {
    ...history,
    revision: 1,
    pending: { turnId, state: 'pending' },
    turns: [
      {
        id: turnId,
        mutationId: turnId,
        state: 'pending',
        question: 'Чужая вкладка',
        report: binding,
        createdAt: 0,
      },
    ],
  };
  mount(api);
  await open();
  expect(screen.getByText('Чужая вкладка')).toBeTruthy();
  expect((screen.getByRole('button', { name: 'Отправить вопрос' }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.queryByRole('button', { name: 'Сохранить решение' })).toBeNull();
  expect(api.requests.every((r) => r.init.method === 'GET')).toBe(true);
  const count = api.requests.length;
  await act(async () => {});
  expect(api.requests).toHaveLength(count);
  api.head = {
    ...api.head,
    revision: 2,
    pending: null,
    turns: api.head.turns.map((turn) => ({ ...turn, state: 'cancelled' as const })),
  };
  fireEvent.click(screen.getByRole('button', { name: 'Обновить историю' }));
  await screen.findByText('Запрос отменён.');
  expect(api.requests.slice(count).every((r) => r.init.method === 'GET')).toBe(true);
});
it('policy change after completion withholds publication but recovers committed history through error-only GET retry', async () => {
  const api = chatApi();
  const fetcher: typeof fetch = vi.fn(async (input, init) => {
    const result = await api.fetcher(input, init);

    if (init?.method === 'POST') {
      api.policy = { ...api.policy, policyVersion: 'd'.repeat(64) };
    }

    return result;
  });
  mount(api, fetcher);
  await open();
  send();
  await findErrorToast();
  expect(api.head.turns).toHaveLength(1);
  expect(screen.queryByRole('heading', { name: 'Ответ · проверьте по источникам' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Повторить загрузку' }));
  await screen.findByRole('heading', { name: 'Ответ · проверьте по источникам' });
  expect(screen.queryByRole('checkbox', { name: /Разрешаю один запрос/ })).toBeNull();
});

it('framed panel keeps partial nested fence inert/unpublished until done, EOF and full durable reply equality', async () => {
  const api = chatApi(),
    text = '- ```js\n  unfinished hypothesis';
  let writer!: ReadableStreamDefaultController<Uint8Array>,
    done = '';
  const fetcher: typeof fetch = vi.fn(async (input, init) => {
    const response = await api.fetcher(input, init);

    if (init?.method !== 'POST') {
      return response;
    }

    const frames = (await response.text())
      .trimEnd()
      .split('\n')
      .map((line) => JSON.parse(line));
    frames[2].text = text;
    frames[3].textBytes = new TextEncoder().encode(text).length;
    done = JSON.stringify(frames[3]) + '\n';
    api.head = {
      ...api.head,
      turns: api.head.turns.map((t) => (t.state === 'completed' ? { ...t, reply: { ...t.reply, text } } : t)),
    };

    return new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          writer = controller;
          controller.enqueue(
            new TextEncoder().encode(
              frames
                .slice(0, -1)
                .map((f) => JSON.stringify(f) + '\n')
                .join(''),
            ),
          );
        },
      }),
      { headers: { 'Content-Type': 'application/x-ndjson' } },
    );
  });
  const { view } = mount(api, fetcher);
  await open();
  send();
  await waitFor(() => expect(writer).toBeTruthy());
  await act(async () => {});
  expect(screen.queryByRole('heading', { name: 'Ответ · проверьте по источникам' })).toBeNull();
  noReceipt();
  expect(view.container.querySelector('pre')).toBeNull();
  await act(async () => {
    writer.enqueue(new TextEncoder().encode(done));
  });
  expect(screen.queryByRole('heading', { name: 'Ответ · проверьте по источникам' })).toBeNull();
  await act(async () => writer.close());
  await receipt();
  expect(view.container.querySelector('pre')?.textContent).toBe(text);
  for (const markdown of view.container.querySelectorAll('.scan-chat-conversation .scan-markdown')) {
    expect(markdown.querySelector('script,img,iframe')).toBeNull();
    for (const svg of markdown.querySelectorAll('svg')) {
      expect(svg.closest('button.scan-markdown__copy')).not.toBeNull();
    }
  }
  expect(api.requests.filter((r) => r.init.method === 'POST')).toHaveLength(1);
  expect(screen.getByText(/Исходный отчёт/)).toBeTruthy();
});
it.each(['reply', 'source', 'question', 'revision'])(
  'framed panel refuses mismatching durable %s after valid done without optimistic confirmation',
  async (field) => {
    const api = chatApi();
    const fetcher: typeof fetch = vi.fn(async (input, init) => {
      const response = await api.fetcher(input, init);

      if (init?.method === 'POST') {
        api.head = {
          ...api.head,
          revision: field === 'revision' ? api.head.revision + 1 : api.head.revision,
          turns: api.head.turns.map((t) =>
            t.state !== 'completed'
              ? t
              : {
                  ...t,
                  question: field === 'question' ? 'Different retained question' : t.question,
                  reply: {
                    ...t.reply,
                    text: field === 'reply' ? 'Different retained explanation' : t.reply.text,
                    sources:
                      field === 'source'
                        ? [{ ...source, finding: { ...source.finding, line: 2 } }]
                        : t.reply.sources,
                  },
                },
          ),
        };
      }

      return response;
    });
    mount(api, fetcher);
    await open();
    send();
    await findErrorToast();
    expect(screen.queryByRole('heading', { name: 'Ответ · проверьте по источникам' })).toBeNull();
    noReceipt();
    expect(api.requests.filter((r) => r.init.method === 'POST')).toHaveLength(1);
    expect(screen.getByText(/Исходный отчёт/)).toBeTruthy();
  },
);
it.each(['reconnect', 'scan', 'session', 'error'])(
  'framed panel %s after partial usage/delta fences old delivery; only independent durable GET can recover it',
  async (mode) => {
    const api = chatApi();
    let writer!: ReadableStreamDefaultController<Uint8Array>;
    let errorFrame = '';
    let postSignal: AbortSignal | null | undefined;
    let readGate: Promise<void> | undefined;
    let resumeRead!: () => void;
    const fetcher: typeof fetch = vi.fn(async (input, init) => {
      if (String(input).endsWith('/chat/context') && readGate) {
        await readGate;
      }

      if (init?.method === 'POST') {
        postSignal = init.signal;
      }

      const response = await api.fetcher(input, init);

      if (init?.method !== 'POST') {
        return response;
      }

      const frames = (await response.text())
        .trimEnd()
        .split('\n')
        .map((line) => JSON.parse(line));
      const common = { ...frames[0] };
      delete common.usage;
      errorFrame =
        JSON.stringify({
          ...common,
          type: 'error',
          seq: 3,
          errorCode: 'LLM_UNAVAILABLE',
          receipt: 'accepted',
        }) + '\n';

      return new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            writer = controller;
            controller.enqueue(
              new TextEncoder().encode(
                frames
                  .slice(0, -1)
                  .map((f) => JSON.stringify(f) + '\n')
                  .join(''),
              ),
            );
          },
        }),
        { headers: { 'Content-Type': 'application/x-ndjson' } },
      );
    });
    const { view, transport, client, reconnect } = mount(api, fetcher);
    await open();
    send();
    await waitFor(() => expect(writer).toBeTruthy());

    if (mode === 'reconnect') {
      const draft = screen.getByLabelText('Вопрос чату');
      expect(draft).toHaveValue('');
      expect(screen.getByRole('article', { name: 'Текущий вопрос' })).toHaveTextContent('Что проверить?');
      readGate = new Promise<void>((resolve) => {
        resumeRead = resolve;
      });
      reconnect();
      expect(postSignal?.aborted).toBe(true);
      expect(screen.getByRole('region', { name: 'Чат по отчёту' })).toHaveAttribute('aria-busy', 'true');
      expect(screen.queryByRole('heading', { name: 'Ответ · проверьте по источникам' })).toBeNull();
      expect(screen.getByLabelText('Вопрос чату')).toBe(draft);
      expect(draft).toHaveValue('Что проверить?');
      expect(screen.queryByRole('article', { name: 'Текущий вопрос' })).toBeNull();
      await act(async () => resumeRead());
    } else if (mode === 'scan') {
      view.rerender(
        <ScanChatPanel status={{ ...status, scanId: turnId }} transport={transport} client={client} />,
      );
      view.rerender(<ScanChatPanel status={status} transport={transport} client={client} />);
    } else if (mode === 'session') {
      act(() => transitionScanSession('alice', new QueryClient(), true));
    } else {
      await act(async () => {
        writer.enqueue(new TextEncoder().encode(errorFrame));
        writer.close();
      });
    }

    await act(async () => {});

    if (mode === 'scan' || mode === 'reconnect') {
      // Returning to the report automatically recovers independently validated durable history.
      await screen.findByRole('heading', { name: 'Ответ · проверьте по источникам' });
    } else {
      expect(screen.queryByRole('heading', { name: 'Ответ · проверьте по источникам' })).toBeNull();
    }

    noReceipt();
    expect(api.head.turns).toHaveLength(1);
    expect(api.head.turns[0].state).toBe('completed');
    expect(api.requests.filter((r) => r.init.method === 'POST')).toHaveLength(1);
  },
);
