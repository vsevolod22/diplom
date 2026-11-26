import '@testing-library/jest-dom/vitest';
import './mockChatEditor';
import { QueryClient } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ScanChatWidget } from '@/features/scans/ScanChatWidget';
import { createChatClient } from '@/shared/api/scans/llmChatClient';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { MODULEAPI_COST_BASIS, MODULEAPI_MODEL, moduleApiDisclosureSchema } from '@/shared/api/scans/llmPublicContract';
import { binding, chatApi, json, sourceTransport, status, usage } from './llmChatFixtures';
import { lifetimeContext, lifetimeUsage } from './lifetimeBudgetFixtures';

beforeEach(() => { localStorage.clear(); transitionScanSession('usability-owner', new QueryClient(), true); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

async function mount(paid = false, exhausted = false) {
  const api = chatApi();
  if (paid) {
    api.policy.disclosure = {
      ...moduleApiDisclosureSchema.options[1].parse({
        ...lifetimeContext.disclosure, provider: 'ModuleAPI', model: MODULEAPI_MODEL,
        costBasis: MODULEAPI_COST_BASIS, retention: 'unknown', tariffVerified: false,
      }),
      sentData: api.policy.disclosure!.sentData,
      localRetention: api.policy.disclosure!.localRetention,
    };
  }
  const fetcher = vi.fn<typeof fetch>(async (input, init) => {
    const path = String(input);
    if (path.endsWith('/readiness')) return json({ errorCode: 'LLM_DISABLED' }, 503);
    if (path.endsWith('/chat/usage')) return json(paid ? { ...lifetimeUsage(), admission: { status: 'unavailable' } } : {
      ...usage, integrationEnabled: true, quotaEnabled: true,
      ...(exhausted ? { reason: 'exhausted', user: { ...usage.user, exhausted: true, warning: true,
        limits: { input: 150, output: 60, costMicros: 0 }, remaining: { input: 0, output: 0, costMicros: 0 } } } : {}),
    });
    return api.fetcher(input, init);
  });
  render(<ScanChatWidget status={status} transport={sourceTransport()} client={createChatClient(scanSession(), fetcher)} />);
  fireEvent.click(screen.getByRole('button', { name: 'Открыть чат по отчёту' }));
  await screen.findByRole('heading', { name: paid ? 'Сообщений пока нет' : 'Напишите первое сообщение' });
  return { api, fetcher };
}

it('keeps provider terms inline and restores focus after Escape without minimizing chat or losing draft', async () => {
  const { fetcher } = await mount(false, true);
  const user = userEvent.setup();
  expect(screen.queryByLabelText('Состояние квот чата')).toBeNull();
  const notice = document.getElementById('scan-chat-send-help');
  expect(notice).toHaveTextContent('провайдеру OpenRouter');
  expect(notice).toHaveTextContent('Тариф провайдера — $0.');
  expect(notice).toHaveTextContent('Не вводите секреты');
  const send = screen.getByRole('button', { name: 'Отправить вопрос' });
  expect(notice?.closest('form')).toBe(send.closest('form'));
  expect(send).toHaveAccessibleDescription(/кнопкой или Enter.*OpenRouter.*\$0.*хранения и обучения/);
  expect(document.body.textContent).not.toMatch(/Бесплатный профиль|Платный запрос|стоимост|бюджет/);
  const editor = screen.getByRole('textbox', { name: 'Вопрос чату' });
  fireEvent.change(editor, { target: { value: 'Что исправить сначала?' } });
  const calls = fetcher.mock.calls.length;
  const trigger = screen.getByRole('button', { name: 'Данные и использование' });
  await user.click(trigger);
  const dialog = screen.getByRole('dialog', { name: 'Данные и использование' });
  expect(dialog).toHaveTextContent(binding.reportVersion);
  expect(dialog).not.toHaveTextContent(/novita\/bf16|Тариф провайдера|Не вводите секреты/);
  expect(within(dialog).queryByRole('textbox')).toBeNull();
  await user.keyboard('{Escape}');
  expect(trigger).toHaveFocus();
  expect(screen.getByRole('dialog', { name: 'Ассистент отчёта' })).toBeVisible();
  expect(editor).toHaveValue('Что исправить сначала?');
  expect(document.getElementById('scan-chat-input-help')).toBeVisible();
  expect(fetcher).toHaveBeenCalledTimes(calls);
  expect(fetcher.mock.calls.every(([, init]) => init?.method === 'GET')).toBe(true);
  expect(document.querySelector('.scan-chat-decisions')).toBeNull();
});

it('shows the paid provider and unverified tariff without lifetime counters and closes the data dialog on owner loss', async () => {
  const { fetcher } = await mount(true);
  const notice = document.getElementById('scan-chat-send-help');
  expect(notice).toBeVisible();
  expect(notice).toHaveTextContent('провайдеру ModuleAPI');
  expect(notice).toHaveTextContent('выбранные находки и полное покрытие проверок');
  expect(notice).toHaveTextContent('Условия хранения и обучения неизвестны.');
  expect(notice).toHaveTextContent('Запрос платный; тариф провайдера не подтверждён.');
  expect(screen.getByLabelText('Состояние подключения чата')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Отправить вопрос' })).toBeDisabled();
  expect(screen.queryByLabelText('Состояние квот чата')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Данные и использование' }));
  expect(screen.getByRole('dialog', { name: 'Данные и использование' })).not.toHaveTextContent(/Оконные счётчики|стоимост|бюджет|токен|\$/);
  expect(within(screen.getByRole('dialog', { name: 'Данные и использование' })).getByRole('link', { name: 'Лимиты ИИ — в аккаунте' })).toHaveAttribute('href', '/account#account-ai-limits');
  act(() => transitionScanSession(null, new QueryClient(), true));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Данные и использование' })).not.toBeInTheDocument());
  expect(fetcher.mock.calls.every(([, init]) => init?.method === 'GET')).toBe(true);
});
