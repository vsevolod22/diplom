import '@testing-library/jest-dom/vitest';
import './mockChatEditor';
import { QueryClient } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ScanChatWidget } from '@/features/scans/ScanChatWidget';
import { transitionScanSession, scanSession } from '@/shared/api/auth/scanSession';
import { REPORT_AUTOMATION_REVISION, startReportPreferencesSync } from '@/shared/api/preferences/reportPreferences';
import { createChatClient } from '@/shared/api/scans/llmChatClient';
import { chatApi, sourceTransport, status } from './llmChatFixtures';
beforeEach(() => transitionScanSession('preload-owner', new QueryClient(), true));
afterEach(cleanup);
it('preloads history before opening, shows skeleton then empty state and never generates on mount', async () => {
  const api = chatApi();
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const fetcher: typeof fetch = async (...args) => { await gate; return api.fetcher(...args); };
  const { container } = render(<ScanChatWidget status={status} transport={sourceTransport()} client={createChatClient(scanSession(), fetcher)} />);
  expect(document.querySelector('.scan-chat-skeleton')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Открыть чат по отчёту' }));
  expect(screen.queryByRole('button', { name: /Отменить|Обновить историю/ })).toBeNull();
  await act(async () => release());
  await screen.findByRole('heading', { name: 'Напишите первое сообщение' });
  expect(document.querySelector('.scan-chat-skeleton')).toBeNull();
  const send = screen.getByRole('button', { name: 'Отправить вопрос' });
  expect(send).toBeDisabled();
  expect(send.closest('.scan-chat-compose-field')).not.toBeNull();
  expect(send).toHaveTextContent('');
  expect(api.requests.every(request => request.init.method === 'GET')).toBe(true);
  expect(container).toBeTruthy();
});
it('finishes the background read while the dialog stays closed', async () => {
  const api = chatApi();
  render(<ScanChatWidget status={status} transport={sourceTransport()} client={createChatClient(scanSession(), api.fetcher)} />);
  await waitFor(() => expect(api.requests.filter(request => request.path.endsWith('/chat/context'))).toHaveLength(2));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(api.requests.every(request => request.init.method === 'GET')).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Открыть чат по отчёту' }));
  await screen.findByRole('heading', { name: 'Напишите первое сообщение' });
});

it('keeps the same focused unsent draft when background preferences resolve, without starting another chat read', async () => {
  const api = chatApi();
  const transport = sourceTransport();
  let resolvePreferences!: (response: Response) => void;
  const response = new Promise<Response>(resolve => { resolvePreferences = resolve; });
  const fetchPreferences = vi.fn(() => response);
  vi.stubGlobal('fetch', fetchPreferences);
  const stop = startReportPreferencesSync();
  try {
    render(<ScanChatWidget status={status} transport={transport} client={createChatClient(scanSession(), api.fetcher)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Открыть чат по отчёту' }));
    await screen.findByRole('heading', { name: 'Напишите первое сообщение' });
    const editor = screen.getByRole('textbox', { name: 'Вопрос чату' });
    const send = screen.getByRole('button', { name: 'Отправить вопрос' });
    const draft = '**Проверить** образ';
    editor.focus();
    fireEvent.change(editor, { target: { value: draft } });
    await waitFor(() => expect(send).toBeEnabled());
    const reads = api.requests.length;
    const sourceReads = vi.mocked(transport.results).mock.calls.length;

    await act(async () => resolvePreferences(new Response(JSON.stringify({
      subject: 'preload-owner', language: 'ru', autoSummary: true, revision: REPORT_AUTOMATION_REVISION,
    }))));
    expect(screen.getByRole('textbox', { name: 'Вопрос чату' })).toBe(editor);
    expect(editor).toHaveFocus();
    expect(editor).toHaveValue(draft);
    expect(send).toBeDisabled();
    fireEvent.submit(screen.getByRole('form', { name: 'Отправка вопроса по отчёту' }));
    expect(api.requests).toHaveLength(reads);
    expect(transport.results).toHaveBeenCalledTimes(sourceReads);
    expect(fetchPreferences).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Повторить загрузку' }));
    await waitFor(() => expect(send).toBeEnabled());
    expect(editor).toHaveValue(draft);
    expect(api.requests.length).toBeGreaterThan(reads);
    expect(api.requests.every(request => request.init.method === 'GET')).toBe(true);
  } finally {
    cleanup();
    stop();
    vi.unstubAllGlobals();
  }
});
