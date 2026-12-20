import '@testing-library/jest-dom/vitest';
import './mockChatEditor';
import { QueryClient } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ScanChatPanel } from '@/features/report-chat/ui/ScanChatPanel/ScanChatPanel';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { saveReportPreferences } from '@/shared/api/preferences/reportPreferences';
import { createChatClient } from '@/shared/api/scans/llmChatClient';
import {
  chatConsentInputSchema,
  chatContextSchema,
  PUBLIC_CHAT_SENT_DATA,
  type ChatContext,
} from '@/shared/api/scans/llmChatContract';
import {
  MODULEAPI_COST_BASIS,
  MODULEAPI_LUNA_MODEL,
  moduleApiDisclosureSchema,
  type ModuleApiDisclosure,
} from '@/shared/api/scans/llmPublicContract';
import { lifetimeContext } from './lifetimeBudgetFixtures';
import { binding, context, json, sourceTransport, status, turnId } from './llmChatFixtures';
import { findErrorToast, mountAiToasts } from './aiToasts';
import { moduleApiReadinessWire } from './moduleapiReadinessFixture';
import { publicChatApi, readinessWire } from './publicLlmFixtures';

const draft = 'Что проверить дальше?';
const currentPolicy = context.policyVersion!;
const nextPolicy = 'd'.repeat(64);
const owner = 'alice';
const grant = 'a'.repeat(32);
const nextGrant = 'b'.repeat(32);
const publicContext: ChatContext = {
  ...context,
  requiresSavedConsent: true,
  disclosure: { ...context.disclosure!, sentData: PUBLIC_CHAT_SENT_DATA },
};

beforeEach(() => {
  mountAiToasts();
  transitionScanSession(owner, new QueryClient(), true);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function setup({
  saved = null,
  model,
  policyVersion = currentPolicy,
  legacy = false,
  priorHistory = false,
}: {
  saved?: string | null;
  model?: ModuleApiDisclosure['model'];
  policyVersion?: string;
  legacy?: boolean;
  priorHistory?: boolean;
} = {}) {
  const api = publicChatApi({});

  if (priorHistory) {
    api.head = {
      ...api.head,
      revision: 2,
      turns: [
        {
          id: turnId,
          mutationId: crypto.randomUUID(),
          state: 'cancelled',
          question: 'Прежний вопрос',
          report: binding,
          createdAt: 0,
        },
      ],
    };
  }

  if (model) {
    api.policy = {
      ...api.policy,
      policyVersion,
      disclosure: {
        ...moduleApiDisclosureSchema.options[1].parse({
          ...lifetimeContext.disclosure,
          provider: 'ModuleAPI',
          model,
          costBasis: MODULEAPI_COST_BASIS,
          retention: 'unknown',
          tariffVerified: false,
        }),
        sentData: context.disclosure!.sentData,
        localRetention: context.disclosure!.localRetention,
      },
    };
  }

  if (!model && policyVersion !== currentPolicy) {
    api.policy = { ...api.policy, policyVersion };
  }

  if (!legacy) {
    api.policy = {
      ...api.policy,
      requiresSavedConsent: true,
      disclosure: { ...api.policy.disclosure!, sentData: PUBLIC_CHAT_SENT_DATA },
    };
  }

  let consent: unknown = { subject: owner, policyVersion: saved, revision: saved ? grant : null };
  let denyRead = false;
  let denyPost = false;
  let denyContext = false;
  let ready = true;
  const save = vi.fn((next: { subject: string; policyVersion: string; revision: string | null }) =>
    json((consent = { ...next, revision: nextGrant })),
  );
  const read = vi.fn(() => (denyRead ? json({}, 403) : json(consent)));
  const post = vi.fn();
  const fetcher: typeof fetch = async (input, init) => {
    const path = String(input);

    if (path === '/api/v1/auth/chat-consent') {
      if (init?.method === 'GET') {
        return read();
      }

      expect(init?.method).toBe('PUT');

      return save(JSON.parse(String(init?.body)));
    }

    if (path.endsWith('/readiness')) {
      return json(
        model
          ? { ...binding, ...moduleApiReadinessWire({ model, accounting: ready }) }
          : readinessWire(ready ? 'metadata-valid' : 'missing'),
      );
    }

    if (path.endsWith('/chat/context') && denyContext) {
      return json({}, 503);
    }

    if (path.endsWith('/chat') && init?.method === 'POST') {
      const response = post(JSON.parse(String(init.body)));

      if (response instanceof Response) {
        return response;
      }

      if (denyPost) {
        return json({ errorCode: 'LLM_CONSENT_REQUIRED' }, 403);
      }
    }

    return api.fetcher(input, init);
  };
  vi.stubGlobal('fetch', fetcher);
  const client = createChatClient(scanSession(), fetcher);
  render(
    <MemoryRouter initialEntries={[`/scans/${binding.scanId}`]}>
      <ScanChatPanel status={status} transport={sourceTransport()} client={client} />
    </MemoryRouter>,
  );

  return {
    api,
    client,
    read,
    save,
    post,
    setConsent: (value: unknown) => {
      consent = value;
    },
    denyRead: () => {
      denyRead = true;
    },
    denyPost: () => {
      denyPost = true;
    },
    setContextFailure: (value: boolean) => {
      denyContext = value;
    },
    setReady: (value: boolean) => {
      ready = value;
    },
  };
}

const sendButton = () => screen.getByRole('button', { name: 'Отправить вопрос' });
const input = () => screen.getByRole('textbox', { name: 'Вопрос чату' });
const enter = () => fireEvent.keyDown(input(), { key: 'Enter' });
const fillDraft = async () =>
  fireEvent.change(await screen.findByRole('textbox', { name: 'Вопрос чату' }), {
    target: { value: draft },
  });
const modal = () => screen.findByRole('dialog', { name: 'Отправка вопроса' });
const cancel = () => screen.getByRole('button', { name: 'Отмена' });
const chatError = () => findErrorToast();
async function readySend() {
  await waitFor(() => expect(sendButton()).toBeEnabled());
}

it('accepts only the literal opt-in capability and keeps the context strict', () => {
  expect(chatContextSchema.parse(context)).not.toHaveProperty('requiresSavedConsent');
  expect(chatContextSchema.parse(publicContext).requiresSavedConsent).toBe(true);
  expect(chatContextSchema.safeParse({ ...context, requiresSavedConsent: true }).success).toBe(false);
  expect(chatContextSchema.safeParse({ ...publicContext, requiresSavedConsent: undefined }).success).toBe(
    false,
  );
  for (const value of [false, 'true', null]) {
    expect(chatContextSchema.safeParse({ ...publicContext, requiresSavedConsent: value }).success).toBe(
      false,
    );
  }
  expect(chatContextSchema.safeParse({ ...publicContext, subject: owner }).success).toBe(false);
});

it('offers fresh Luna consent in one short modal with an agreement#chat link, cancel keeps the draft, confirm saves and sends once', async () => {
  const api = setup({ saved: currentPolicy, policyVersion: nextPolicy });
  await fillDraft();
  await readySend();
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  expect(
    screen.queryByText(/Цена вопроса|Возможная цена|Согласие сохранено|Условия запроса|Отправка кнопкой/),
  ).not.toBeInTheDocument();

  fireEvent.click(sendButton());
  const dialog = await modal();
  expect(within(dialog).getByRole('link', { name: 'пользовательским соглашением' })).toHaveAttribute(
    'href',
    '/agreement#chat',
  );
  expect(within(dialog).getByRole('button', { name: 'Отмена' })).toBeVisible();
  expect(within(dialog).getByRole('button', { name: 'Согласен и отправить' })).toBeVisible();
  expect(api.save).not.toHaveBeenCalled();
  expect(api.post).not.toHaveBeenCalled();

  fireEvent.click(cancel());
  await waitFor(() =>
    expect(screen.queryByRole('dialog', { name: 'Отправка вопроса' })).not.toBeInTheDocument(),
  );
  expect(input()).toHaveValue(draft);
  expect(api.save).not.toHaveBeenCalled();
  expect(api.post).not.toHaveBeenCalled();

  fireEvent.click(sendButton());
  const again = await modal();
  fireEvent.click(within(again).getByRole('button', { name: 'Согласен и отправить' }));
  await screen.findByRole('heading', { name: 'Ответ · проверьте по источникам' });
  expect(api.save).toHaveBeenCalledExactlyOnceWith({
    subject: owner,
    policyVersion: nextPolicy,
    revision: grant,
  });
  expect(api.post).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      question: draft,
      consent: { accepted: true, policyVersion: nextPolicy, grantRevision: nextGrant },
    }),
  );
  expect(input()).toHaveValue('');
  expect(screen.queryByText(/Согласие сохранено|Цена вопроса|Управлять согласием/)).not.toBeInTheDocument();
});

it('resumes a matching stored version and sends only on explicit Enter after fresh checks', async () => {
  vi.stubEnv('DEV', false);
  vi.stubGlobal('location', new URL('http://127.0.0.1:8081'));
  const api = setup({ saved: currentPolicy });
  await fillDraft();
  await readySend();
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  expect(api.save).not.toHaveBeenCalled();
  expect(api.post).not.toHaveBeenCalled();
  enter();
  await screen.findByRole('heading', { name: 'Ответ · проверьте по источникам' });
  fireEvent.click(await screen.findByRole('button', { name: 'Уточнить, как проверить исправление' }));
  expect(input()).toHaveFocus();
  expect(input()).toHaveValue(
    'Уточни по предыдущему ответу: как проверить первое исправление и какой результат ожидать? Не повторяй список пакетов, версии и коды уязвимостей.',
  );
  await waitFor(() => expect(sendButton()).toBeEnabled());
  expect(api.read).toHaveBeenCalledTimes(2);
  expect(api.post).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      question: draft,
      consent: { accepted: true, policyVersion: currentPolicy, grantRevision: grant },
    }),
  );
});

it('keeps a failed Docker answer without resending or showing cost lines', async () => {
  const { api, post } = setup({ saved: currentPolicy, model: MODULEAPI_LUNA_MODEL });
  post.mockImplementationOnce(({ mutationId }: { mutationId: string }) => {
    api.head = {
      ...api.head,
      revision: 2,
      turns: [{ id: turnId, mutationId, state: 'failed', question: draft, report: binding, createdAt: 1 }],
    };
    const frame = {
      ...binding,
      v: 1,
      deliveryMode: 'validated-completed-reply',
      nativeProviderStream: false,
      epoch: api.head.epoch,
      revision: 2,
      turnId,
      mutationId,
    };

    return new Response(
      [
        {
          ...frame,
          seq: 0,
          type: 'usage',
          usage: { input: 20, output: 10, costMicros: 42, source: MODULEAPI_COST_BASIS },
        },
        { ...frame, seq: 1, type: 'error', errorCode: 'LLM_UNAVAILABLE', receipt: 'accepted' },
      ]
        .map((value) => `${JSON.stringify(value)}\n`)
        .join(''),
      {
        headers: {
          'Content-Type': 'application/x-ndjson',
          'X-LLM-Failure-Phase': 'grounding',
          'X-LLM-Grounding-Predicate': 'version_label',
          'X-LLM-Attempt-Usage': 'estimated',
        },
      },
    );
  });
  await fillDraft();
  await readySend();
  enter();
  const failure = await chatError();
  expect(failure).toHaveTextContent('ИИ не смог дать проверенный ответ.');
  expect(failure).toHaveAttribute('data-title');
  expect(screen.queryByText(/Оценка расхода|Расход|Пополните|новый платный запрос/)).not.toBeInTheDocument();
  expect(input()).toHaveValue(draft);
  expect(post).toHaveBeenCalledTimes(1);
});

it.each([
  'wrong owner',
  'extra fields',
  'missing revision',
  'invalid revision',
  'null grant',
  'denied',
] as const)('fails closed when a stored read is %s', async (failure) => {
  const api = setup({ saved: currentPolicy });

  if (failure === 'denied') {
    api.denyRead();
  } else {
    api.setConsent({
      subject: failure === 'wrong owner' ? 'bob' : owner,
      policyVersion: currentPolicy,
      ...(failure === 'missing revision'
        ? {}
        : {
            revision:
              failure === 'invalid revision' ? 'z'.repeat(32) : failure === 'null grant' ? null : grant,
          }),
      ...(failure === 'extra fields' ? { additional: true } : {}),
    });
  }

  await fillDraft();
  await readySend();
  enter();
  const dialog = await modal();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Согласен и отправить' }));
  const error = await chatError();
  expect(error).toHaveTextContent('Не удалось проверить согласие. Вопрос не отправлен.');
  expect(error).toHaveAttribute('data-title');
  expect(input()).toHaveValue(draft);
  expect(api.post).not.toHaveBeenCalled();
  expect(api.save).not.toHaveBeenCalled();
});

it.each(['headers', 'body', '500'])(
  'reads back a committed grant after losing PUT %s without another write or automatic POST',
  async (stage) => {
    const api = setup();
    api.save.mockImplementationOnce((next) => {
      api.setConsent({ ...next, revision: nextGrant });

      if (stage === 'headers') {
        throw new TypeError('connection closed');
      }

      if (stage === '500') {
        return json({ errorCode: 'INTERNAL' }, 500);
      }

      return new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode('{"subject":'));
          },
          pull(controller) {
            controller.error(new TypeError('connection closed'));
          },
        }),
      );
    });
    await fillDraft();
    await readySend();
    fireEvent.click(sendButton());
    const dialog = await modal();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Согласен и отправить' }));
    const error = await chatError();
    expect(error).toHaveTextContent('Не удалось подтвердить согласие. Вопрос не отправлен.');
    expect(error).toHaveAttribute('data-title');
    expect(screen.queryByText(/Согласие сохранено|Цена вопроса/)).not.toBeInTheDocument();
    expect(input()).toHaveValue(draft);
    expect(api.save).toHaveBeenCalledTimes(1);
    expect(api.read).toHaveBeenCalledTimes(2);
    expect(api.post).not.toHaveBeenCalled();
    await readySend();
    expect(api.post).not.toHaveBeenCalled();
  },
);

it.each(['policy', 'subject', 'syntax'])(
  'rejects invalid PUT response (%s) without recovery or resend',
  async (failure) => {
    const api = setup();
    api.save.mockReturnValueOnce(
      failure === 'syntax'
        ? new Response('{"subject":')
        : json({
            subject: failure === 'subject' ? 'bob' : owner,
            policyVersion: failure === 'policy' ? nextPolicy : currentPolicy,
            revision: nextGrant,
          }),
    );
    await fillDraft();
    await readySend();
    fireEvent.click(sendButton());
    const dialog = await modal();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Согласен и отправить' }));
    const error = await chatError();
    expect(error).toHaveTextContent('Не удалось сохранить согласие. Вопрос не отправлен.');
    expect(error).toHaveAttribute('data-title');
    expect(api.read).toHaveBeenCalledTimes(1);
    expect(api.save).toHaveBeenCalledTimes(1);
    expect(input()).toHaveValue(draft);
    expect(api.post).not.toHaveBeenCalled();
  },
);

it('invalidates another-tab revocation and also blocks a silent revocation during send preflight', async () => {
  const api = setup({ saved: currentPolicy });
  await fillDraft();
  await readySend();
  api.setConsent({ subject: owner, policyVersion: null, revision: nextGrant });
  enter();
  const first = await modal();
  expect(api.post).not.toHaveBeenCalled();
  fireEvent.click(within(first).getByRole('button', { name: 'Отмена' }));
  api.setConsent({ subject: owner, policyVersion: currentPolicy, revision: grant });
  const notify = () =>
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: 'chat-consent:invalidate',
        oldValue: '1',
        newValue: null,
        storageArea: localStorage,
      }),
    );
  act(() => {
    notify();
  });
  await readySend();
  api.setConsent({ subject: owner, policyVersion: null, revision: nextGrant });
  act(() => {
    notify();
    enter();
  });
  const second = await modal();
  expect(api.post).not.toHaveBeenCalled();
  fireEvent.click(within(second).getByRole('button', { name: 'Отмена' }));
  expect(input()).toHaveValue(draft);
});

it('rechecks readiness and retains a draft on failed reconnect; a new policy requires the modal again', async () => {
  const api = setup({ saved: currentPolicy });
  await fillDraft();
  await readySend();
  api.setReady(false);
  enter();
  const error = await chatError();
  expect(error).toHaveTextContent('Чат временно недоступен.');
  expect(api.post).not.toHaveBeenCalled();
  api.setContextFailure(true);
  const recheck = await screen.findByRole('button', { name: 'Проверить историю' });
  fireEvent.click(recheck);
  await screen.findByRole('button', { name: 'Повторить загрузку' });
  expect(input()).toHaveValue(draft);
  api.setContextFailure(false);
  api.setReady(true);
  api.api.policy = { ...api.api.policy, policyVersion: nextPolicy };
  fireEvent.click(screen.getByRole('button', { name: 'Повторить загрузку' }));
  await readySend();
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  expect(input()).toHaveValue(draft);
  fireEvent.click(sendButton());
  const dialog = await modal();
  api.api.policy = { ...api.api.policy, policyVersion: currentPolicy };
  fireEvent.click(within(dialog).getByRole('button', { name: 'Согласен и отправить' }));
  expect(await chatError()).toHaveTextContent('Данные отчёта изменились. Обновите чат.');
  expect(api.save).not.toHaveBeenCalled();
  expect(api.post).not.toHaveBeenCalled();
  expect(input()).toHaveValue(draft);
});

it('does not retry or clear the draft when the server denies a preflighted POST', async () => {
  const api = setup({ saved: currentPolicy });
  await fillDraft();
  await readySend();
  api.denyPost();
  enter();
  expect(await chatError()).toHaveTextContent('Нужно подтвердить согласие заново.');
  expect(api.post).toHaveBeenCalledTimes(1);
  expect(sendButton()).toBeDisabled();
  expect(input()).toHaveValue(draft);
});

it('retains the exact per-send wire on the protected standalone origin in a production build', async () => {
  vi.stubEnv('DEV', false);
  vi.stubGlobal('location', new URL('http://127.0.0.1:8080'));
  const api = setup({ legacy: true });
  await fillDraft();
  await readySend();
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  expect(screen.queryByText(/Отправка кнопкой или Enter — согласие/)).not.toBeInTheDocument();
  expect(api.read).not.toHaveBeenCalled();
  expect(api.save).not.toHaveBeenCalled();
  enter();
  await screen.findByRole('heading', { name: 'Ответ · проверьте по источникам' });
  expect(screen.queryByRole('dialog', { name: 'Отправка вопроса' })).not.toBeInTheDocument();
  expect(api.post.mock.calls[0][0].consent).toEqual({ accepted: true, policyVersion: currentPolicy });
});

it.each([
  'http://127.0.0.1:8081',
  'http://localhost:8080',
  'http://127.0.0.1:4173',
  'https://public.example',
])('keeps history but rejects the old wire in a production build on %s', async (origin) => {
  vi.stubEnv('DEV', false);
  vi.stubGlobal('location', new URL(origin));
  const api = setup({ legacy: true, priorHistory: true });
  await fillDraft();
  expect(await screen.findByText('Прежний вопрос')).toBeVisible();
  expect(screen.getByText(/Чат доступен только для чтения/)).toBeVisible();
  expect(screen.queryByText(/Отправка кнопкой или Enter — согласие/)).not.toBeInTheDocument();
  expect(sendButton()).toBeDisabled();
  enter();
  fireEvent.submit(screen.getByRole('form'));
  await expect(
    api.client.chat(context, draft, crypto.randomUUID(), new AbortController().signal),
  ).rejects.toMatchObject({ code: 'CHAT_SAVED_CONSENT_UNAVAILABLE' });
  expect(api.read).not.toHaveBeenCalled();
  expect(api.post).not.toHaveBeenCalled();
  expect(input()).toHaveValue(draft);
});

it('rechecks the grant after a preferences change without borrowing a replaced policy or sending the draft', async () => {
  const api = setup({ saved: currentPolicy });
  await fillDraft();
  await readySend();
  const before = api.read.mock.calls.length;
  api.api.policy = { ...api.api.policy, policyVersion: nextPolicy };
  act(() => saveReportPreferences({ language: 'ru', autoSummary: false }));
  await waitFor(() => expect(api.read).toHaveBeenCalledTimes(before + 1));
  await readySend();
  expect(input()).toHaveValue(draft);
  expect(api.save).not.toHaveBeenCalled();
  enter();
  await modal();
  expect(api.post).not.toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: 'Повторить загрузку' })).not.toBeInTheDocument();
});

it('requires a new explicit send if a reread sees a different grant for the same policy', async () => {
  const api = setup({ saved: currentPolicy });
  await fillDraft();
  await readySend();
  api.setConsent({ subject: owner, policyVersion: currentPolicy, revision: nextGrant });
  enter();
  expect(await chatError()).toHaveTextContent('Согласие изменилось. Вопрос не отправлен.');
  expect(api.post).not.toHaveBeenCalled();
  expect(input()).toHaveValue(draft);
  enter();
  await screen.findByRole('heading', { name: 'Ответ · проверьте по источникам' });
  expect(api.post).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      consent: { accepted: true, policyVersion: currentPolicy, grantRevision: nextGrant },
    }),
  );
});

it('uses the read CAS revision on acceptance; a 409 checks again without repeating the write or sending the draft', async () => {
  const api = setup({ saved: nextPolicy });
  api.save.mockImplementationOnce(() => {
    api.setConsent({ subject: owner, policyVersion: currentPolicy, revision: nextGrant });

    return json({ errorCode: 'CHAT_CONSENT_CHANGED' }, 409);
  });
  await fillDraft();
  await readySend();
  fireEvent.click(sendButton());
  const dialog = await modal();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Согласен и отправить' }));
  expect(await chatError()).toHaveTextContent('Согласие изменилось. Вопрос не отправлен.');
  await waitFor(() => expect(api.read).toHaveBeenCalledTimes(2));
  expect(api.save).toHaveBeenCalledExactlyOnceWith({
    subject: owner,
    policyVersion: currentPolicy,
    revision: grant,
  });
  expect(api.post).not.toHaveBeenCalled();
  expect(input()).toHaveValue(draft);
});

it('enforces the exact optional grant field and requires it at the public transport boundary', async () => {
  const api = setup({ saved: currentPolicy });
  const signal = new AbortController().signal;
  const legacy = { accepted: true, policyVersion: currentPolicy };
  expect(chatConsentInputSchema.parse(legacy)).toEqual(legacy);
  expect(chatConsentInputSchema.parse({ ...legacy, grantRevision: grant }).grantRevision).toBe(grant);
  expect(chatConsentInputSchema.safeParse({ ...legacy, revision: grant }).success).toBe(false);
  for (const revision of [undefined, '', `${grant}\n`, 'A'.repeat(32), 'z'.repeat(32)]) {
    await expect(
      api.client.chat(publicContext, draft, crypto.randomUUID(), signal, revision),
    ).rejects.toMatchObject({ code: 'INVALID' });
  }
  await expect(api.client.chat(context, draft, crypto.randomUUID(), signal, grant)).rejects.toMatchObject({
    code: 'INVALID',
  });
  expect(api.post).not.toHaveBeenCalled();
  await fillDraft();
  await readySend();
});
