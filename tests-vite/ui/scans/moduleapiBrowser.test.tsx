import '@testing-library/jest-dom/vitest';
import './mockChatEditor';
import { webcrypto } from 'node:crypto';
import { QueryClient } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ScanSummaryPanel } from '@/features/report-summary';
import { ScanChatPanel } from '@/features/report-chat/ui/ScanChatPanel/ScanChatPanel';
import { PaidProviderDisclosure } from '@/features/report-summary/disclosure';
import { PaidProviderDisclosureContent } from '@/features/report-summary/ui/PaidProviderDisclosure/PaidProviderDisclosure';
import { LlmUsagePanel } from '@/features/scans/ui/LlmUsagePanel/LlmUsagePanel';
import { ReportPreferencesPanel } from '@/features/auth/ui/ReportPreferencesPanel/ReportPreferencesPanel';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { readReportPreferences, saveReportPreferences } from '@/shared/api/preferences/reportPreferences';
import { createChatClient } from '@/shared/api/scans/llmChatClient';
import { chatContextSchema, chatReadinessSchema } from '@/shared/api/scans/llmChatContract';
import { summaryContextSchema, type SummaryContext } from '@/shared/api/scans/llmSummaryClient';
import {
  MODULEAPI_COST_BASIS,
  MODULEAPI_LUNA_MODEL,
  MODULEAPI_MODEL,
  OPENAI_COST_BASIS,
  moduleApiDisclosureSchema,
  type ModuleApiDisclosure,
} from '@/shared/api/scans/llmPublicContract';
import { usageSchema } from '@/shared/api/scans/llmUsageClient';
import { moduleApiReadinessWire } from './moduleapiReadinessFixture';
import { findErrorToast, mountAiToasts } from './aiToasts';
import {
  binding,
  context as freeChat,
  epoch,
  frameLines,
  history,
  json,
  ndjson,
  reply,
  sourceTransport,
  status,
  turnId,
} from './llmChatFixtures';
import {
  insufficientLifetimeUsage,
  lifetimeContext,
  lifetimeReply,
  lifetimeUsage,
} from './lifetimeBudgetFixtures';

const owner = 'moduleapi-ui-owner';
const disclosure = moduleApiDisclosureSchema.options[1].parse({
  provider: 'ModuleAPI',
  model: MODULEAPI_MODEL,
  retention: 'unknown',
  operatorApprovedRouting: true,
  providerComplianceNotProvenByDeclaration: true,
  zeroDataRetentionVerified: false,
  tariffVerified: false,
  costBasis: MODULEAPI_COST_BASIS,
  // Synthetic rates for UI tests only, not a provider tariff assertion.
  estimatedPrice: { unit: 'microUSD-per-million-tokens', input: 900000, output: 5000000 },
  data: 'Sanitized scanner findings, package names, installed and reported fixed versions, and coverage; no raw evidence or credentials.',
  monetaryLimit: 'uncapped',
  lifetimeUserCostMicros: 5000000,
  requestBudgetMicros: null,
  userBudgetMicros: null,
  scanBudgetMicros: null,
});
const summaryContext = summaryContextSchema.parse({
  ...binding,
  enabled: true,
  policyVersion: 'c'.repeat(64),
  summaryResultRead: true,
  disclosure,
});
const chatContext = chatContextSchema.parse({
  ...freeChat,
  disclosure: {
    ...disclosure,
    sentData: freeChat.disclosure!.sentData,
    localRetention: freeChat.disclosure!.localRetention,
  },
});
const ready = chatReadinessSchema.parse({ ...binding, ...moduleApiReadinessWire() });
const moduleReceipt = { input: 100, output: 10, costMicros: 140, source: MODULEAPI_COST_BASIS };
function grant(value = summaryContext) {
  if (value.disclosure?.provider !== 'ModuleAPI' || !value.policyVersion) {
    throw new Error('Expected ModuleAPI fixture');
  }

  expect(
    saveReportPreferences({
      language: 'original',
      autoSummary: true,
      moduleApiSummaryConsent: {
        version: 1,
        policyVersion: value.policyVersion,
        disclosure: value.disclosure,
      },
    }),
  ).toBe(true);
}

function summaryApi(
  options: {
    cached?: boolean;
    failure?: boolean | 'invalid_json';
    usage?: unknown;
    context?: SummaryContext;
    drift?: SummaryContext;
    deferred?: Promise<Response>;
  } = {},
) {
  let cached = options.cached ?? false;
  let contexts = 0;
  const fetcher = vi.fn<typeof fetch>(async (input, init) => {
    const path = String(input);

    if (path.endsWith('/context')) {
      return json(++contexts > 1 && options.drift ? options.drift : (options.context ?? summaryContext));
    }

    if (path.endsWith('/usage')) {
      return json(options.usage ?? lifetimeUsage());
    }

    if (path.endsWith('/summary') && init?.method === 'GET') {
      return cached ? json(lifetimeReply) : json({ errorCode: 'LLM_SUMMARY_MISSING' }, 404);
    }

    if (path.endsWith('/summary') && init?.method === 'POST') {
      if (options.deferred) {
        return options.deferred;
      }

      if (options.failure) {
        const response = json({ errorCode: 'LLM_PROVIDER_UNAVAILABLE' }, 502);

        if (options.failure === 'invalid_json') {
          response.headers.set('X-LLM-Failure-Phase', 'content');
          response.headers.set('X-LLM-Failure-Reason', 'invalid_json');
        }

        return response;
      }

      cached = true;

      return json(lifetimeReply);
    }

    throw new Error('Unexpected synthetic summary route');
  });
  vi.stubGlobal('fetch', fetcher);

  return { fetcher, posts: () => fetcher.mock.calls.filter(([, init]) => init?.method === 'POST') };
}

const mountSummary = () => render(<ScanSummaryPanel status={status} transport={sourceTransport()} />);
function chatApi(
  options: {
    model?: ModuleApiDisclosure['model'];
    modelAfterPost?: ModuleApiDisclosure['model'];
    receiptSource?: string;
    ready?: unknown;
    drift?: boolean;
    failure?: boolean;
  } = {},
) {
  const model = options.model ?? MODULEAPI_MODEL;
  const readiness = options.ready ?? { ...binding, ...moduleApiReadinessWire({ model }) };
  let head = structuredClone(history);
  let contexts = 0;
  const fetcher = vi.fn<typeof fetch>(async (input, init) => {
    const path = String(input);

    if (path.endsWith('/chat/context')) {
      contexts++;

      return json({
        ...chatContext,
        disclosure: {
          ...chatContext.disclosure,
          model: head.turns.length ? (options.modelAfterPost ?? model) : model,
        },
        epoch: head.epoch,
        revision: head.revision,
        ...(options.drift && contexts > 2 ? { policyVersion: 'd'.repeat(64) } : {}),
      });
    }

    if (path.endsWith('/readiness')) {
      return json(readiness);
    }

    if (path.endsWith('/chat/usage')) {
      return json(lifetimeUsage());
    }

    if (path.endsWith('/history')) {
      return json(head);
    }

    if (path.endsWith('/chat') && init?.method === 'POST') {
      if (options.failure) {
        return json({ errorCode: 'LLM_PROVIDER_UNAVAILABLE' }, 502);
      }

      const body = JSON.parse(String(init.body));
      head = {
        ...head,
        revision: head.revision + 2,
        turns: [
          {
            id: turnId,
            mutationId: body.mutationId,
            state: 'completed',
            question: body.question,
            report: binding,
            createdAt: 0,
            reply,
          },
        ],
      };

      return ndjson(
        frameLines(body.mutationId, reply.text, head.revision).map((frame) =>
          frame.type === 'usage'
            ? { ...frame, usage: { ...moduleReceipt, source: options.receiptSource ?? MODULEAPI_COST_BASIS } }
            : frame,
        ),
      );
    }

    throw new Error('Unexpected synthetic chat route');
  });
  const mount = () =>
    render(
      <ScanChatPanel
        status={status}
        transport={sourceTransport()}
        client={createChatClient(scanSession(), fetcher)}
      />,
    );

  return { fetcher, mount, posts: () => fetcher.mock.calls.filter(([, init]) => init?.method === 'POST') };
}

async function openChat(api: ReturnType<typeof chatApi>) {
  const view = api.mount();
  await waitFor(() =>
    expect(screen.getByRole('region', { name: 'Чат по отчёту' })).toHaveAttribute('aria-busy', 'false'),
  );
  expect(screen.queryByRole('button', { name: 'Обновить историю' })).toBeNull();
  expect(screen.queryByRole('button', { name: /Отменить обновление|Остановить/ })).toBeNull();

  return view;
}

const enterQuestion = () =>
  fireEvent.change(screen.getByLabelText('Вопрос чату'), { target: { value: 'Что проверить?' } });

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

it('truthful ModuleAPI disclosure never labels recipient OpenAI or promises no training, storage, model or tariff verification', () => {
  render(<PaidProviderDisclosureContent disclosure={disclosure} chat />);
  const conditions = screen.getByLabelText('Условия ModuleAPI');
  expect(conditions).toHaveTextContent('ModuleAPI · gpt-5.4-mini');
  expect(conditions).toHaveTextContent('Передаются очищенные находки');
  expect(conditions).toHaveTextContent('Условия хранения и обучения неизвестны');
  expect(conditions).not.toHaveTextContent('OpenAI');
  expect(conditions).not.toHaveTextContent(/Тариф|\$5|неопределённый расход|стоим|бюджет/i);
  expect(screen.queryByLabelText('Условия OpenAI')).toBeNull();
  expect(conditions).not.toHaveTextContent('Запрет обучения (no-training) не гарантирует');
});

it.each([
  { provider: 'ModuleAPI', chat: false, notice: true },
  { provider: 'ModuleAPI', chat: true, notice: false },
  { provider: 'OpenAI', chat: false, notice: false },
  { provider: 'OpenAI', chat: true, notice: false },
])('corrective request consent is ModuleAPI summary-specific: %j', ({ provider, chat, notice }) => {
  const value = provider === 'ModuleAPI' ? disclosure : lifetimeContext.disclosure;

  if (!value || value.provider === 'OpenRouter') {
    throw new Error('Expected paid disclosure');
  }

  const view = render(
    chat ? (
      <PaidProviderDisclosureContent disclosure={value} chat />
    ) : (
      <PaidProviderDisclosure disclosure={value} />
    ),
  );
  const correction = screen.queryByText(/До двух запросов на разбор/);

  if (notice) {
    expect(correction).toBeVisible();
    expect(correction?.closest('details')).toBeNull();
    expect(correction).toHaveTextContent('второй возможен только при неверном JSON в ответе');
    expect(correction).toHaveTextContent('Каждый запрос учитывается отдельно');
    expect(correction).toHaveTextContent('Браузер не повторяет отправку автоматически');
    expect(view.container).toHaveTextContent(
      'Согласие действует только для указанных провайдера и версии условий',
    );
  } else {
    expect(correction).not.toBeInTheDocument();
    expect(view.container).not.toHaveTextContent(/второй возможен/);
  }

  expect(view.container).not.toHaveTextContent(/стоим|бюджет|микро-USD|\$/i);
});

it.each(['none', 'free', 'OpenAI'] as const)(
  'mount/focus/reload with %s consent never posts ModuleAPI',
  async (kind) => {
    if (kind === 'free') {
      expect(saveReportPreferences({ language: 'original', autoSummary: true })).toBe(true);
    }

    if (kind === 'OpenAI') {
      if (lifetimeContext.disclosure?.provider !== 'OpenAI' || !lifetimeContext.policyVersion) {
        throw new Error('Expected historical OpenAI fixture');
      }

      expect(
        saveReportPreferences({
          language: 'original',
          autoSummary: true,
          openAiSummaryConsent: {
            version: 1,
            policyVersion: lifetimeContext.policyVersion,
            disclosure: lifetimeContext.disclosure,
          },
        }),
      ).toBe(true);
    }

    const api = summaryApi();
    const first = mountSummary();
    await screen.findByRole('button', { name: 'Включить авторазбор ModuleAPI' });
    fireEvent.focus(window);
    fireEvent(window, new Event('online'));
    first.unmount();
    mountSummary();
    await screen.findByRole('button', { name: 'Включить авторазбор ModuleAPI' });
    expect(api.posts()).toHaveLength(0);
    expect(readReportPreferences().moduleApiSummaryConsent).toBeUndefined();
  },
);

it('explicit fresh grant enables one automatic POST and durable GET reload never regenerates', async () => {
  const api = summaryApi();
  const first = mountSummary();
  const enable = await screen.findByRole('button', { name: 'Включить авторазбор ModuleAPI' });
  await screen.findByText(/Сохранённого ИИ-разбора пока нет/);
  const summaryReads = () =>
    api.fetcher.mock.calls.filter(
      ([path, init]) => String(path).endsWith('/summary') && init?.method === 'GET',
    );
  expect(summaryReads()).toHaveLength(1);
  expect(screen.queryByRole('button', { name: 'Проверить сохранённый разбор' })).not.toBeInTheDocument();
  const termsButton = screen.getByRole('button', { name: 'Условия запроса' });
  const dialogName = 'Условия платного запроса · ModuleAPI';
  expect(screen.queryByRole('dialog', { name: dialogName })).not.toBeInTheDocument();
  expect(termsButton.compareDocumentPosition(enable) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(enable).toHaveAccessibleDescription(/Платный запрос в ModuleAPI/);
  fireEvent.click(termsButton);
  const conditions = screen.getByRole('dialog', { name: dialogName });
  expect(within(conditions).getByText(/Каждый запрос учитывается отдельно/)).toBeVisible();
  expect(conditions).toHaveTextContent(/Расходы — оценка, не счёт/);
  expect(api.posts()).toHaveLength(0);
  fireEvent.click(within(conditions).getByRole('button', { name: 'Закрыть' }));
  expect(enable).toBeEnabled();
  fireEvent.click(enable);
  await screen.findByText('Проверьте исходную находку');
  expect(api.posts()).toHaveLength(1);
  expect(JSON.parse(String(api.posts()[0][1]?.body))).toEqual({
    intent: 'automatic',
    reportVersion: binding.reportVersion,
    consent: { accepted: true, policyVersion: summaryContext.policyVersion },
  });
  expect(readReportPreferences().moduleApiSummaryConsent).toEqual({
    version: 1,
    policyVersion: summaryContext.policyVersion,
    disclosure,
  });
  expect(readReportPreferences().openAiSummaryConsent).toBeUndefined();
  first.unmount();
  transitionScanSession(owner, new QueryClient(), true);
  mountSummary();
  await screen.findByText('Проверьте исходную находку');
  expect(api.posts()).toHaveLength(1);
  expect(summaryReads()).toHaveLength(3);
  expect(api.fetcher.mock.calls.some(([path]) => String(path).includes('translation'))).toBe(false);
});

it.each(['pointer', 'keyboard', 'unfocused activation', 'saved consent'] as const)(
  'only hands focus to pending summary controls after focused opt-in: %s',
  async (start) => {
    const user = userEvent.setup();
    let resolve!: (value: Response) => void;
    const api = summaryApi({
      deferred: new Promise<Response>((done) => {
        resolve = done;
      }),
    });

    if (start === 'saved consent') {
      grant();
    }

    render(
      <>
        <ScanSummaryPanel status={status} transport={sourceTransport()} />
        <button type="button">Следующий раздел</button>
      </>,
    );

    if (start !== 'saved consent') {
      await screen.findByText(/Сохранённого ИИ-разбора пока нет/);
      const enable = screen.getByRole('button', { name: 'Включить авторазбор ModuleAPI' });
      expect(api.posts()).toHaveLength(0);

      if (start === 'pointer') {
        await user.click(enable);
      } else if (start === 'keyboard') {
        enable.focus();
        await user.keyboard('{Enter}');
      } else {
        fireEvent.click(enable);
      }
    }

    await waitFor(() => expect(api.posts()).toHaveLength(1));
    const cancel = screen.getByRole('button', { name: 'Отменить ожидание' });
    const next = screen.getByRole('button', { name: 'Следующий раздел' });

    if (start === 'pointer' || start === 'keyboard') {
      expect(cancel).toHaveFocus();
      await user.tab();
    } else {
      expect(document.body).toHaveFocus();
      next.focus();
    }

    expect(next).toHaveFocus();
    resolve(json(lifetimeReply));
    await screen.findByText('Прочитать объяснение и проверить его источники');
    expect(next).toHaveFocus();
    expect(api.posts()).toHaveLength(1);
  },
);

it('saved report recovery is GET-only even with no ModuleAPI consent', async () => {
  const api = summaryApi({ cached: true });
  mountSummary();
  await screen.findByText('Проверьте исходную находку');
  expect(api.posts()).toHaveLength(0);
  expect(readReportPreferences().moduleApiSummaryConsent).toBeUndefined();
});

it('failed authorized summary does not automatically retry on focus, reconnect or remount', async () => {
  grant();
  const api = summaryApi({ failure: true });
  const first = mountSummary();
  await findErrorToast();
  expect(api.posts()).toHaveLength(1);
  fireEvent.focus(window);
  fireEvent(window, new Event('online'));
  first.unmount();
  mountSummary();
  await findErrorToast();
  expect(api.posts()).toHaveLength(1);
});

it('real ModuleAPI 502 content/invalid_json has JSON-specific diagnostics without another browser POST', async () => {
  grant();
  const api = summaryApi({ failure: 'invalid_json' });
  const first = mountSummary();
  expect(await findErrorToast()).toHaveTextContent('Ответ модели не удалось разобрать как JSON');
  const toggle = screen.getByText('Технические сведения запроса summary');
  fireEvent.click(toggle);
  expect(toggle.closest('details')).toHaveTextContent('Код сервера: LLM_PROVIDER_UNAVAILABLE');
  expect(toggle.closest('details')).toHaveTextContent('Этап и причина: content / invalid_json');
  fireEvent.focus(window);
  fireEvent(window, new Event('online'));
  first.unmount();
  mountSummary();
  expect(await findErrorToast()).toHaveTextContent('Ответ модели не удалось разобрать как JSON');
  expect(api.posts()).toHaveLength(1);
});

it.each(['policy version', 'model'] as const)(
  'a ModuleAPI %s change requires a fresh, exact grant',
  async (change) => {
    grant();
    const next: SummaryContext = {
      ...summaryContext,
      policyVersion: 'd'.repeat(64),
      disclosure: change === 'model' ? { ...disclosure, model: MODULEAPI_LUNA_MODEL } : disclosure,
    };
    const api = summaryApi({ context: next });
    mountSummary();
    const enable = await screen.findByRole('button', { name: 'Включить авторазбор ModuleAPI' });
    await waitFor(() => expect(enable).toBeEnabled());
    expect(await findErrorToast()).toHaveTextContent('требуется новое согласие');
    fireEvent.click(screen.getByRole('button', { name: 'Условия запроса' }));
    const conditions = screen.getByRole('dialog', { name: 'Условия платного запроса · ModuleAPI' });
    expect(conditions).toHaveTextContent('Каждый запрос учитывается отдельно');
    expect(conditions).toHaveTextContent(`ModuleAPI · ${next.disclosure?.model}`);
    fireEvent.click(within(conditions).getByRole('button', { name: 'Закрыть' }));
    expect(api.posts()).toHaveLength(0);
    expect(readReportPreferences().moduleApiSummaryConsent?.disclosure.model).toBe(MODULEAPI_MODEL);
    fireEvent.click(enable);
    await screen.findByText('Проверьте исходную находку');
    expect(api.posts()).toHaveLength(1);
    expect(JSON.parse(String(api.posts()[0][1]?.body)).consent.policyVersion).toBe(next.policyVersion);
    expect(readReportPreferences().moduleApiSummaryConsent).toMatchObject({
      policyVersion: next.policyVersion,
      disclosure: next.disclosure,
    });
  },
);

it.each(['policy', 'report', 'rates', 'lifetime'] as const)(
  'changed %s after grant fences summary before POST',
  async (change) => {
    grant();
    const next: SummaryContext =
      change === 'policy'
        ? { ...summaryContext, policyVersion: 'd'.repeat(64) }
        : change === 'report'
          ? { ...summaryContext, reportVersion: 'd'.repeat(64) }
          : {
              ...summaryContext,
              disclosure:
                change === 'lifetime'
                  ? { ...disclosure, lifetimeUserCostMicros: 6000000 }
                  : { ...disclosure, estimatedPrice: { ...disclosure.estimatedPrice, input: 1 } },
            };
    const api = summaryApi({ drift: next });
    mountSummary();
    await findErrorToast();
    expect(api.posts()).toHaveLength(0);
  },
);

it('UNKNOWN holds still block a new summary without displaying usage counters in the report', async () => {
  grant();
  const api = summaryApi({ usage: insufficientLifetimeUsage() });
  mountSummary();
  await findErrorToast();
  expect(screen.queryByRole('region', { name: 'Бюджет ИИ за всё время' })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Лимиты ИИ — в аккаунте' })).toHaveAttribute(
    'href',
    '/account#account-ai-limits',
  );
  expect(document.body).not.toHaveTextContent(/\$5|\$0\.59|\$0\.01|Стоимость, микро/);
  expect(api.posts()).toHaveLength(0);
});

it('owner/session change during ignored-abort summary suppresses stale publication without resending', async () => {
  grant();
  let resolve!: (value: Response) => void;
  const api = summaryApi({
    deferred: new Promise<Response>((done) => {
      resolve = done;
    }),
  });
  mountSummary();
  await waitFor(() => expect(api.posts()).toHaveLength(1));
  act(() => transitionScanSession('other-moduleapi-ui-owner', new QueryClient(), true));
  await act(async () => resolve(json(lifetimeReply)));
  await screen.findByRole('button', { name: 'Включить авторазбор ModuleAPI' });
  expect(screen.queryByText('Проверьте исходную находку')).toBeNull();
  expect(api.posts()).toHaveLength(1);
});

it.each([false, true])(
  'account summary settings link to the agreement without inline conditions, existing grant=%s',
  (hasGrant) => {
    if (hasGrant) {
      grant();
    }

    render(<ReportPreferencesPanel subject={owner} />);
    expect(screen.getByRole('link', { name: 'Условия ИИ-разбора' })).toHaveAttribute(
      'href',
      '/agreement#summary',
    );
    expect(screen.getByRole('link', { name: 'Условия проверок' })).toHaveAttribute(
      'href',
      '/agreement#scans',
    );
    expect(screen.getByRole('link', { name: 'Условия перевода' })).toHaveAttribute(
      'href',
      '/agreement#translation',
    );
    const panel = screen.getByRole('region', { name: 'Настройки отчётов' });
    expect(panel).not.toHaveTextContent(/После ошибки или отмены браузер не повторяет POST автоматически/);
    expect(panel).not.toHaveTextContent(/не более 1 автоматической попытки исправления формата/);
    expect(panel).not.toHaveTextContent(/до 2 запросов к ModuleAPI/);
    expect(panel).not.toHaveTextContent(/Новая версия политики требует нового согласия/);
    expect(panel).not.toHaveTextContent(/стоим|микро-USD|\$/i);
  },
);

it('preferences preserve only the existing ModuleAPI grant, revoke it on off and cannot recreate it from a generic on', () => {
  grant();
  render(<ReportPreferencesPanel subject={owner} />);
  expect(screen.queryByLabelText('Условия ModuleAPI')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить настройки отчётов' }));
  expect(readReportPreferences().moduleApiSummaryConsent).toBeDefined();
  fireEvent.change(screen.getByLabelText('Автоматический ИИ-разбор'), { target: { value: 'off' } });
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить настройки отчётов' }));
  expect(readReportPreferences().moduleApiSummaryConsent).toBeUndefined();
  fireEvent.change(screen.getByLabelText('Автоматический ИИ-разбор'), { target: { value: 'on' } });
  fireEvent.click(screen.getByRole('checkbox', { name: /для автоматического ИИ-разбора$/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить настройки отчётов' }));
  expect(readReportPreferences().autoSummary).toBe(true);
  expect(readReportPreferences().moduleApiSummaryConsent).toBeUndefined();
});

it('report usage links to account limits without loading or publishing scan-bound balances', () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json(lifetimeUsage()));
  vi.stubGlobal('fetch', fetcher);
  render(<LlmUsagePanel binding={binding} refreshVersion={0} />);
  expect(screen.getByRole('link', { name: 'Лимиты ИИ — в аккаунте' })).toHaveAttribute(
    'href',
    '/account#account-ai-limits',
  );
  expect(screen.queryByRole('button')).toBeNull();
  expect(screen.queryByRole('region', { name: 'Бюджет ИИ за всё время' })).toBeNull();
  expect(fetcher).not.toHaveBeenCalled();
  expect(usageSchema.safeParse(lifetimeUsage()).success).toBe(true);
});

it.each([MODULEAPI_MODEL, MODULEAPI_LUNA_MODEL] as const)(
  'chat with %s uses the ModuleAPI receipt and reloads durable history without another POST',
  async (model) => {
    const api = chatApi({ model });
    const first = await openChat(api);
    expect(screen.queryByLabelText('Условия ModuleAPI')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Данные и использование' }));
    const dialog = screen.getByRole('dialog', { name: 'Данные и использование' });
    expect(within(dialog).getByText(`ModuleAPI · ${model}.`)).toBeVisible();
    expect(dialog).not.toHaveTextContent(/платно|бесплат|стоимость|\$/i);
    expect(screen.queryByLabelText('Условия OpenAI')).toBeNull();
    expect(api.posts()).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Закрыть' }));
    enterQuestion();
    expect(api.posts()).toHaveLength(0);
    expect(document.getElementById('scan-chat-send-help')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Условия запроса' })).toBeNull();
    const region = screen.getByRole('region', { name: 'Чат по отчёту' });
    expect(region).not.toHaveTextContent(
      /Цена вопроса|Верхняя граница|Доступно по общему лимиту|Согласие сохранено|Управлять согласием|Условия запроса|Запрос платный|тариф/i,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Отправить вопрос' }));
    await screen.findByRole('heading', { name: 'Ответ · проверьте по источникам' });
    expect(api.posts()).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Данные и использование' }));
    const usageDialog = screen.getByRole('dialog', { name: 'Данные и использование' });
    expect(usageDialog).not.toHaveTextContent(/ставк|счёт провайдера|стоим|\$/i);

    if (!chatContext.policyVersion) {
      throw new Error('Expected ModuleAPI chat policy');
    }

    expect(usageDialog).toHaveTextContent(chatContext.policyVersion);
    expect(usageDialog).not.toHaveTextContent('очищенный вопрос');
    fireEvent.click(within(usageDialog).getByRole('button', { name: 'Закрыть' }));
    expect(JSON.parse(String(api.posts()[0][1]?.body))).toMatchObject({
      epoch,
      revision: 0,
      reportVersion: binding.reportVersion,
      question: 'Что проверить?',
      consent: { accepted: true, policyVersion: chatContext.policyVersion },
    });
    const historyReads = api.fetcher.mock.calls.filter(([path]) => String(path).endsWith('/history')).length;
    first.unmount();
    await openChat(api);
    expect(screen.getByRole('heading', { name: 'Ответ · проверьте по источникам' })).toBeVisible();
    expect(api.fetcher.mock.calls.filter(([path]) => String(path).endsWith('/history'))).toHaveLength(
      historyReads + 1,
    );
    expect(api.posts()).toHaveLength(1);
    expect(readReportPreferences().moduleApiSummaryConsent).toBeUndefined();
  },
);

it.each([OPENAI_COST_BASIS, 'server-validated-provider-reported-not-invoice'])(
  'chat rejects substituted receipt %s without retry',
  async (receiptSource) => {
    const api = chatApi({ receiptSource });
    await openChat(api);
    enterQuestion();
    fireEvent.click(screen.getByRole('button', { name: 'Отправить вопрос' }));
    await findErrorToast();
    expect(api.posts()).toHaveLength(1);
    expect(screen.queryByRole('heading', { name: 'Ответ · проверьте по источникам' })).toBeNull();
    fireEvent.focus(window);
    await act(async () => {});
    expect(api.posts()).toHaveLength(1);
  },
);

it('ready OpenAI identity cannot authorize ModuleAPI chat and no automatic readiness fallback occurs', async () => {
  const wrong = {
    ...ready,
    provider: {
      name: 'OpenAI',
      model: 'gpt-5.4-mini-2026-03-17',
      status: 'configured-unprobed',
      liveVerified: false,
    },
  };
  const api = chatApi({ ready: wrong });
  await openChat(api);
  enterQuestion();
  const send = screen.getByRole('button', { name: 'Отправить вопрос' });
  expect(send).toBeEnabled();
  fireEvent.click(send);
  const error = await findErrorToast();
  expect(error).toHaveTextContent('Чат временно недоступен.');
  expect(error).toHaveAttribute('data-title');
  expect(screen.queryByRole('dialog', { name: 'Отправка вопроса' })).not.toBeInTheDocument();
  expect(api.posts()).toHaveLength(0);
});

it('ready mini cannot authorize a Luna chat context', async () => {
  const api = chatApi({ model: MODULEAPI_LUNA_MODEL, ready });
  await openChat(api);
  enterQuestion();
  expect(screen.getByRole('button', { name: 'Отправить вопрос' })).toBeDisabled();
  expect(api.posts()).toHaveLength(0);
});

it('a model switch between chat POST and history verification blocks publication of the stale result', async () => {
  const api = chatApi({ model: MODULEAPI_LUNA_MODEL, modelAfterPost: MODULEAPI_MODEL });
  await openChat(api);
  enterQuestion();
  fireEvent.click(screen.getByRole('button', { name: 'Отправить вопрос' }));
  await findErrorToast();
  expect(screen.queryByRole('heading', { name: 'Ответ · проверьте по источникам' })).toBeNull();
  expect(api.posts()).toHaveLength(1);
});

it('policy changed after displayed chat consent is fenced before POST', async () => {
  const api = chatApi({ drift: true });
  await openChat(api);
  enterQuestion();
  fireEvent.click(screen.getByRole('button', { name: 'Отправить вопрос' }));
  await findErrorToast();
  expect(api.posts()).toHaveLength(0);
});

it('failed explicit ModuleAPI chat does not retry on reload/focus/history GET', async () => {
  const api = chatApi({ failure: true });
  const first = await openChat(api);
  enterQuestion();
  fireEvent.click(screen.getByRole('button', { name: 'Отправить вопрос' }));
  await findErrorToast();
  fireEvent.focus(window);
  fireEvent(window, new Event('online'));
  first.unmount();
  await openChat(api);
  expect(api.posts()).toHaveLength(1);
  expect(screen.queryByRole('heading', { name: 'Ответ · проверьте по источникам' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Данные и использование' }));
  const dialog = screen.getByRole('dialog', { name: 'Данные и использование' });
  expect(within(dialog).getByText('ModuleAPI · gpt-5.4-mini.')).toBeVisible();
  expect(dialog).not.toHaveTextContent(/платно|стоим|\$/i);
});
