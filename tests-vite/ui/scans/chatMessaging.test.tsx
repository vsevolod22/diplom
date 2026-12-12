import '@testing-library/jest-dom/vitest';
import type { RefObject } from 'react';
import { QueryClient } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ScanChatPanel } from '@/features/report-chat/ui/ScanChatPanel/ScanChatPanel';
import { createChatClient } from '@/shared/api/scans/llmChatClient';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { MODULEAPI_COST_BASIS, MODULEAPI_MODEL, moduleApiDisclosureSchema } from '@/shared/api/scans/llmPublicContract';
import { binding, chatApi, json, source, sourceTransport, status } from './llmChatFixtures';
import { findErrorToast, mountAiToasts } from './aiToasts';
import { lifetimeContext, lifetimeUsage } from './lifetimeBudgetFixtures';

const adapter = vi.hoisted(() => ({ submits: [] as Array<(() => void) | undefined> }));
// Controller/view wiring only. Deliberately do not duplicate composer validation or
// disabled/repeat guards: even a stale callback must meet the real mutate fences.
// Actual rich-text keys are covered separately by composer unit/Chromium regressions.
vi.mock('@/features/report-chat/ui/ChatMarkdownComposer/ChatMarkdownComposer', () => ({
  ChatMarkdownComposer: (props: { value: string; onChange(value: string): void; onSubmit?(): void;
    textareaRef: RefObject<HTMLElement | null>; disabled?: boolean; invalid?: boolean; describedBy?: string }) => {
    adapter.submits.push(props.onSubmit);
    return <textarea aria-label="Вопрос чату" value={props.value} disabled={props.disabled}
      aria-invalid={props.invalid} aria-describedby={props.describedBy}
      ref={node => { props.textareaRef.current = node; }}
      onChange={event => props.onChange(event.target.value)}
      onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); props.onSubmit?.(); } }} />;
  },
}));
const billingCounters = /стоимост|бюджет|микро-USD|токен|Последний ответ|на аккаунт за всё время/i;
beforeEach(() => {
  mountAiToasts();
  localStorage.clear();
  adapter.submits.length = 0;
  transitionScanSession('message-owner', new QueryClient(), true);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
async function ready() {
  await waitFor(() => expect(screen.getByRole('region', { name: 'Чат по отчёту' })).toHaveAttribute('aria-busy', 'false'));
  return screen.findByRole('textbox', { name: 'Вопрос чату' });
}
function mount(api = chatApi(), fetcher: typeof fetch = api.fetcher) {
  const client = createChatClient(scanSession(), fetcher), transport = sourceTransport();
  const view = render(
    <MemoryRouter>
      <ScanChatPanel status={status} transport={transport} client={client} />
    </MemoryRouter>,
  );
  return { api, client, view };
}
function legacyDecision(api: ReturnType<typeof chatApi>) {
  api.head = { ...api.head, revision: 1, decisions: [{ id: '00000000-0000-4000-8000-000000000050',
    mutationId: '00000000-0000-4000-8000-000000000051', kind: 'user-decision',
    text: 'Previously persisted private decision', report: binding, sources: [source] }] };
  return structuredClone(api.head.decisions);
}

it('prepares an editable starter without sending a request or replacing an existing draft', async () => {
  const api = chatApi();
  const fetcher = vi.fn(api.fetcher);
  mount(api, fetcher);
  const input = await ready();
  const starter = await screen.findByRole('button', { name: 'С чего начать?' });
  fetcher.mockClear();
  fireEvent.click(starter);
  expect(input).toHaveFocus();
  expect((input as HTMLTextAreaElement).value).toContain('приоритет');
  expect(screen.queryByRole('button', { name: 'С чего начать?' })).toBeNull();
  expect(fetcher).not.toHaveBeenCalled();
});

it.each([false, true])('keeps provider terms without decision editing or billing counters: paid policy=%s', async paid => {
  const api = chatApi(), saved = legacyDecision(api);
  if (paid) api.policy.disclosure = { ...moduleApiDisclosureSchema.options[1].parse({ ...lifetimeContext.disclosure,
    provider: 'ModuleAPI', model: MODULEAPI_MODEL, costBasis: MODULEAPI_COST_BASIS, retention: 'unknown', tariffVerified: false }),
    sentData: api.policy.disclosure!.sentData, localRetention: api.policy.disclosure!.localRetention };
  const fetcher: typeof fetch = async (input, init) => {
    if (String(input).endsWith('/readiness')) return json({ errorCode: 'LLM_DISABLED' }, 503);
    if (paid && String(input).endsWith('/chat/usage')) return json({ ...lifetimeUsage(), admission: { status: 'unavailable' } });
    return api.fetcher(input, init);
  };
  mount(api, fetcher); await ready();
  expect(screen.getByRole('heading', { name: paid ? 'Сообщений пока нет' : 'Напишите первое сообщение' })).toBeVisible();
  expect(document.querySelector('.scan-chat-decisions')).toBeNull();
  expect(screen.queryByLabelText('Текст решения')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Сохранить решение' })).toBeNull();
  expect(screen.queryByText(saved[0].text)).toBeNull();
  expect(document.body.textContent).not.toMatch(billingCounters);
  expect(document.getElementById('scan-chat-input-help')).toHaveTextContent('Shift+Enter — новая строка');
  const notice = document.getElementById('scan-chat-send-help');
  if (paid) {
    expect(notice).toHaveTextContent('Отправка кнопкой или Enter — согласие на платный запрос в ModuleAPI.');
    fireEvent.click(screen.getByRole('button', { name: 'Условия запроса' }));
    const terms = screen.getByRole('dialog', { name: 'Условия чата · ModuleAPI' });
    expect(terms).toHaveTextContent('провайдеру ModuleAPI');
    expect(terms).toHaveTextContent('история сообщений пользователя и принятые решения');
    expect(terms).toHaveTextContent('Запрос платный; тариф провайдера не подтверждён.');
    expect(terms).toHaveTextContent('Условия хранения и обучения неизвестны.');
    fireEvent.click(within(terms).getByRole('button', { name: 'Закрыть' }));
  } else {
    expect(notice).toHaveTextContent('кнопкой или Enter');
    expect(notice).toHaveTextContent('провайдеру OpenRouter');
    expect(notice).toHaveTextContent('Тариф провайдера — $0.');
    expect(notice).toHaveTextContent('история сообщений пользователя и принятые решения');
  }
  fireEvent.click(screen.getByRole('button', { name: 'Данные и использование' }));
  const dialog = screen.getByRole('dialog', { name: 'Данные и использование' });
  expect(dialog).not.toHaveTextContent(billingCounters);
  expect(dialog).toHaveTextContent(binding.reportVersion);
  expect(dialog).toHaveTextContent(api.policy.policyVersion!);
  expect(dialog).toHaveTextContent(api.policy.disclosure!.provider);
  expect(dialog).toHaveTextContent('История хранится на сервере');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Закрыть' }));
  expect(api.head.decisions).toEqual(saved);
  expect(api.requests.every(request => request.init.method === 'GET')).toBe(true);
});

it('Enter invokes the guarded chat mutation once; repeat/form-submit cannot duplicate or erase persisted decisions', async () => {
  const api = chatApi(), saved = legacyDecision(api);
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const fetcher = vi.fn<typeof fetch>(async (input, init) => { if (init?.method === 'POST') await gate; return api.fetcher(input, init); });
  mount(api, fetcher);
  const input = await ready();
  const markdown = '**Проверить** образ\n\n- Сверить исправление';
  fireEvent.change(input, { target: { value: markdown } });
  fireEvent.keyDown(input, { key: 'Enter' });
  fireEvent.keyDown(input, { key: 'Enter', repeat: true });
  fireEvent.submit(screen.getByRole('form', { name: 'Отправка вопроса по отчёту' }));
  await waitFor(() => expect(fetcher.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1));
  expect(input).toBeDisabled();
  expect(input).toHaveValue('');
  const outgoing = screen.getByRole('article', { name: 'Текущий вопрос' });
  expect(outgoing).toHaveTextContent(/Проверить(?:\*\*)? образ/);
  expect(outgoing).toHaveTextContent('Сверить исправление');
  await act(async () => release()); await ready();
  expect(outgoing).not.toBeInTheDocument();
  expect(api.head.turns).toHaveLength(1);
  expect(api.head.turns[0].question).toBe(markdown);
  expect(api.head.decisions).toEqual(saved);
  const posts = api.requests.filter(request => request.init.method === 'POST');
  expect(posts).toHaveLength(1);
  expect(posts[0].path).toMatch(/\/llm\/chat$/);
  expect(JSON.parse(String(posts[0].init.body))).toMatchObject({ question: markdown, revision: 1,
    consent: { accepted: true, policyVersion: api.policy.policyVersion }, reportVersion: binding.reportVersion });
  expect(input).toHaveValue('');
  fireEvent.click(screen.getByRole('button', { name: 'Данные и использование' }));
  expect(screen.getByRole('dialog', { name: 'Данные и использование' })).not.toHaveTextContent(billingCounters);
});

it.each(['empty', 'invalid', 'disabled', 'stale-client'] as const)('keyboard callback cannot bypass %s admission', async reason => {
  const api = chatApi();
  if (reason === 'disabled') api.policy = { ...api.policy, enabled: false, policyVersion: null, disclosure: null };
  const { client } = mount(api); const input = await ready();
  fireEvent.change(input, { target: { value: reason === 'empty' ? '' : reason === 'invalid' ? 'token=synthetic' : 'Проверить исходную находку' } });
  if (reason === 'stale-client') vi.spyOn(client, 'current').mockReturnValue(false);
  const submit = adapter.submits.at(-1);
  expect(submit).toBeTypeOf('function');
  act(() => submit!());
  expect(api.requests.filter(request => request.init.method === 'POST')).toHaveLength(0);
});

it('a changed policy between Enter and fresh preflight never borrows the old consent', async () => {
  const api = chatApi(); mount(api); const input = await ready();
  fireEvent.change(input, { target: { value: 'Проверить исходную находку' } });
  api.policy = { ...api.policy, policyVersion: 'd'.repeat(64) };
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(await findErrorToast()).toHaveTextContent('условия чата изменились');
  expect(api.requests.filter(request => request.init.method === 'POST')).toHaveLength(0);
});

it('an old submit callback cannot cross the session generation after owner replacement', async () => {
  const { api } = mount(); const input = await ready();
  fireEvent.change(input, { target: { value: 'Private old-owner draft' } });
  const oldSubmit = adapter.submits.at(-1)!;
  act(() => transitionScanSession('other-owner', new QueryClient(), true));
  act(() => oldSubmit());
  expect(api.requests.filter(request => request.init.method === 'POST')).toHaveLength(0);
  expect(screen.getByRole('textbox', { name: 'Вопрос чату' })).toHaveValue('');
});
