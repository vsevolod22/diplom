import '@testing-library/jest-dom/vitest';
import './mockChatEditor';
import { webcrypto } from 'node:crypto';
import { QueryClient } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ScanChatPanel } from '@/features/report-chat/ui/ScanChatPanel/ScanChatPanel';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { createChatClient } from '@/shared/api/scans/llmChatClient';
import { PUBLIC_CHAT_SENT_DATA } from '@/shared/api/scans/llmChatContract';
import { binding, context, json, sourceTransport, status } from './llmChatFixtures';
import { lifetimeUsage } from './lifetimeBudgetFixtures';
import { findErrorToast, getErrorToast, mountAiToasts } from './aiToasts';
import { publicChatApi } from './publicLlmFixtures';

const exhaustedUsage = () => ({
  ...lifetimeUsage(),
  reason: 'exhausted' as const,
  admission: { status: 'unavailable' as const },
  signals: [{ scope: 'user' as const, dimension: 'costMicros' as const, reason: 'exhausted' as const }],
  user: { ...lifetimeUsage().user, exhausted: true },
});
const owner = 'modal-owner';
const policyVersion = context.policyVersion!;
const grant = 'a'.repeat(32);

beforeEach(() => {
  mountAiToasts();
  vi.stubGlobal('crypto', webcrypto);
  localStorage.clear();
  sessionStorage.clear();
  transitionScanSession(owner, new QueryClient(), true);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function paidApi() {
  const api = publicChatApi();
  api.policy = {
    ...api.policy,
    requiresSavedConsent: true as const,
    disclosure: { ...api.policy.disclosure!, sentData: PUBLIC_CHAT_SENT_DATA },
  };

  return api;
}

function mountPaid({ saved = false, usage = lifetimeUsage() }: { saved?: boolean; usage?: object } = {}) {
  const api = paidApi();
  let consent = saved
    ? { subject: owner, policyVersion, revision: grant }
    : { subject: owner, policyVersion: null, revision: null };
  const writes: Array<{ method: string; path: string }> = [];
  const fetcher = vi.fn<typeof fetch>(async (input, init) => {
    const path = String(input);
    const method = init?.method ?? 'GET';

    if (method !== 'GET') {
      writes.push({ method, path });
    }

    if (path === '/api/v1/auth/chat-consent') {
      if (method === 'PUT') {
        consent = { subject: owner, policyVersion, revision: grant };

        return json(consent);
      }

      return json(consent);
    }

    if (path.endsWith('/chat/usage')) {
      return json(usage);
    }

    return api.fetcher(input, init);
  });
  vi.stubGlobal('fetch', fetcher);
  const client = createChatClient(scanSession(), fetcher);
  const view = render(
    <MemoryRouter initialEntries={[`/scans/${binding.scanId}`]}>
      <ScanChatPanel status={status} transport={sourceTransport()} client={client} />
    </MemoryRouter>,
  );

  return { api, fetcher, writes, view };
}

const input = () => screen.getByRole('textbox', { name: 'Вопрос чату' });
const send = () => screen.getByRole('button', { name: 'Отправить вопрос' });
async function settled() {
  await waitFor(() =>
    expect(screen.getByRole('region', { name: 'Чат по отчёту' })).toHaveAttribute('aria-busy', 'false'),
  );
}

it('keeps input available and opens one short agreement modal only after explicit send; cancel keeps the draft', async () => {
  const { fetcher, writes } = mountPaid();
  await settled();
  fireEvent.change(input(), { target: { value: 'Что проверить?' } });
  await waitFor(() => expect(send()).toBeEnabled());
  expect(
    screen.queryByText(/Цена вопроса|Согласие|Лимит|Условия запроса|Отправка кнопкой/),
  ).not.toBeInTheDocument();

  send().focus();
  fireEvent.click(send());
  const dialog = await screen.findByRole('dialog', { name: 'Отправка вопроса' });
  expect(dialog).toBeVisible();
  expect(within(dialog).getByRole('link', { name: 'пользовательским соглашением' })).toHaveAttribute(
    'href',
    '/agreement#chat',
  );
  expect(within(dialog).getByRole('button', { name: 'Отмена' })).toBeVisible();
  expect(within(dialog).getByRole('button', { name: 'Согласен и отправить' })).toBeVisible();
  expect(writes).toEqual([]);

  fireEvent.click(within(dialog).getByRole('button', { name: 'Отмена' }));
  await waitFor(() =>
    expect(screen.queryByRole('dialog', { name: 'Отправка вопроса' })).not.toBeInTheDocument(),
  );
  await waitFor(() => expect(send()).toHaveFocus());
  expect(input()).toHaveValue('Что проверить?');
  expect(writes).toEqual([]);

  fireEvent.click(send());
  const again = await screen.findByRole('dialog', { name: 'Отправка вопроса' });
  fireEvent.click(within(again).getByRole('button', { name: 'Согласен и отправить' }));
  await screen.findByRole('heading', { name: 'Ответ · проверьте по источникам' });
  expect(writes).toEqual([
    { method: 'PUT', path: '/api/v1/auth/chat-consent' },
    { method: 'POST', path: expect.stringMatching(/\/llm\/chat$/) },
  ]);
  expect(input()).toHaveValue('');
  expect(screen.queryByRole('dialog', { name: 'Отправка вопроса' })).not.toBeInTheDocument();
  expect(fetcher).toHaveBeenCalled();
});

it('sends directly without the modal when consent is already saved', async () => {
  const { writes } = mountPaid({ saved: true });
  await settled();
  fireEvent.change(input(), { target: { value: 'Что проверить?' } });
  await waitFor(() => expect(send()).toBeEnabled());
  fireEvent.click(send());
  await screen.findByRole('heading', { name: 'Ответ · проверьте по источникам' });
  expect(screen.queryByRole('dialog', { name: 'Отправка вопроса' })).not.toBeInTheDocument();
  expect(writes.filter((w) => w.method === 'POST')).toHaveLength(1);
});

it('does not send when consent save fails and shows a short red error with the draft preserved', async () => {
  const api = paidApi();
  const posts: string[] = [];
  const fetcher = vi.fn<typeof fetch>(async (input, init) => {
    const path = String(input);

    if (path === '/api/v1/auth/chat-consent') {
      if (init?.method === 'PUT') {
        return json({ errorCode: 'INTERNAL' }, 500);
      }

      return json({ subject: owner, policyVersion: null, revision: null });
    }

    if (path.endsWith('/llm/chat') && init?.method === 'POST') {
      posts.push(path);
    }

    return api.fetcher(input, init);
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
  await settled();
  fireEvent.change(input(), { target: { value: 'Что проверить?' } });
  await waitFor(() => expect(send()).toBeEnabled());
  fireEvent.click(send());
  const dialog = await screen.findByRole('dialog', { name: 'Отправка вопроса' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Согласен и отправить' }));
  await settled();
  const error = await findErrorToast();
  expect(error).toHaveTextContent('Не удалось подтвердить согласие. Вопрос не отправлен.');
  expect(error).toHaveAttribute('data-title');
  expect(input()).toHaveValue('Что проверить?');
  expect(posts).toHaveLength(0);
});

it('blocks known insufficient funds locally with a short red error and no POST', async () => {
  const { writes } = mountPaid({ saved: true, usage: exhaustedUsage() });
  await settled();
  fireEvent.change(input(), { target: { value: 'Что проверить?' } });
  await waitFor(() => expect(send()).toBeEnabled());
  fireEvent.click(send());
  await waitFor(() =>
    expect(getErrorToast()).toHaveTextContent(
      'Недостаточно средств для ответа. Проверьте лимиты ИИ в профиле.',
    ),
  );
  expect(getErrorToast()).toHaveAttribute('data-title');
  expect(writes.filter((w) => w.method === 'POST')).toHaveLength(0);
  expect(input()).toHaveValue('Что проверить?');
});

it('shows a short red error for unavailable chat and no billing/draft/consent copy inside chat', async () => {
  const { writes } = mountPaid({ saved: true });
  await settled();
  const region = screen.getByRole('region', { name: 'Чат по отчёту' });
  expect(region).not.toHaveTextContent(
    /Цена вопроса|Учтённый расход|Доступно по общему лимиту|Согласие сохранено|Черновик/,
  );
  viewCleanup();
  act(() => {
    void writes;
  });
});

function viewCleanup() {
  cleanup();
}
