import '@testing-library/jest-dom/vitest';
import './mockChatEditor';
import { webcrypto } from 'node:crypto';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LiveScanSession } from '@/features/scans/ui/LiveScanSession/LiveScanSession';
import { ScanDetailPage } from '@/pages/scans/ScanDetailPage';
import {
  readReportPreferences,
  REPORT_AUTOMATION_REVISION,
  saveReportPreferences,
} from '@/shared/api/preferences/reportPreferences';
import { transitionScanSession } from '@/shared/api/auth/scanSession';
import { PUBLIC_CHAT_SENT_DATA } from '@/shared/api/scans/llmChatContract';
import { PUBLIC_IMAGE_PROFILE } from '@/shared/api/scans/publicImageProfile';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';
import { usageSchema } from '@/shared/api/scans/llmUsageClient';
import { context, frameLines, history, json, ndjson, turnId, usage } from './llmChatFixtures';
import { findErrorToast, mountAiToasts, queryErrorToast } from './aiToasts';
import {
  policyModule,
  publicPolicy,
  publicDisclosure,
  publicMetadata,
  readinessWire,
} from './publicLlmFixtures';
import { checkedAt, v2Evidence } from './reportViewSynthetic';

const id = '00000000-0000-4000-8000-000000000038';
const other = '00000000-0000-4000-8000-000000000039';
const digest = `sha256:${'a'.repeat(64)}`;
const tuple = { scanId: id, digest, platform: 'linux/amd64' as const, reportVersion: 'b'.repeat(64) };
const summaryUsage = usageSchema.parse({
  ...usage,
  ...tuple,
  integrationEnabled: true,
  quotaEnabled: true,
  admission: { status: 'fits', reserve: { input: 2048, output: 4096, costMicros: 0 }, signals: [] },
});
const findingId = `vuln-${'f'.repeat(64)}`;
const consentGrant = 'a'.repeat(32);
const row = {
  findingId,
  cveId: 'CVE-2026-12345',
  ecosystem: 'deb',
  severity: 'HIGH',
  severitySources: ['nvd'],
  provenanceRef: `target-${'d'.repeat(64)}`,
  packageName: 'libssl3',
  installedVersion: '3.0.1-1',
  fixedVersion: '3.0.2-1',
};
const evidence = {
  ...v2Evidence(),
  os: { outcome: 'checked' },
  node: { outcome: 'unsupported', reason: 'NODE_INVENTORY_UNKNOWN' },
};
const coverage = {
  ...evidence,
  check: 'vuln',
  coverage: 'image',
  outcome: 'checked',
  scannerVersion: '0.69.3',
  checkedAt,
  findingCount: 1,
};
const metadata = {
  ...publicMetadata,
  findingCount: 1,
  findingCounts: {
    byCheck: { secret: null, sbom: null, vuln: 1, config: null },
    bySeverity: { UNKNOWN: 0, LOW: 0, MEDIUM: 0, HIGH: 1, CRITICAL: 0 },
  },
  identifierCounts: { cve: 1, debianTemp: 0 },
  coverage: { ...publicMetadata.coverage, vuln: { ...publicMetadata.coverage.vuln, findingCount: 1 } },
};
const paragraphs = [
  'Сначала проверьте обновление libssl3: сканер сообщил версию 3.0.1-1 и исправление в 3.0.2-1.',
  'Высокая серьёзность помогает выбрать приоритет проверки, но не доказывает возможность эксплуатации.',
  'После изменения зависимости пересоберите образ и повторите сканирование, проверив совместимость.',
  'Проверка состава пакетов языка не поддерживается; это не позволяет считать весь образ безопасным.',
];
const clients: QueryClient[] = [];
class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  mountAiToasts();
  vi.stubGlobal('crypto', webcrypto);
  vi.stubGlobal('IntersectionObserver', Observer);
  localStorage.clear();
  sessionStorage.clear();
  const client = new QueryClient();
  transitionScanSession('alice', client, true);
  saveReportPreferences({ language: 'original', autoSummary: true });
  transitionScanSession(null, client, true);
  client.clear();
});
afterEach(() => {
  cleanup();
  for (const client of clients.splice(0)) {
    client.clear();
  }
  transitionScanSession(null, new QueryClient(), true);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});

function summaryReply(current = tuple, fixedVersion: string | null = row.fixedVersion) {
  return {
    ...current,
    hypotheses: paragraphs.map((text, index) => ({
      kind: 'hypothesis',
      text:
        index === 0 && fixedVersion === null
          ? 'Сканер сообщил libssl3 версии 3.0.1-1; исправленная версия неизвестна. Проверьте сведения поставщика.'
          : current.scanId === other && index === 0
            ? 'Приоритет другого отчёта: проверьте исходную находку.'
            : text,
      citations: [findingId],
    })),
    ...metadata,
    contextSelection: {
      totalFindings: 1,
      selectedFindings: 1,
      omittedFindings: 0,
      strategy: 'all-critical-and-unknown-then-severity',
      selectedFindingIds: [findingId],
    },
    scannerFacts: [
      {
        ...row,
        check: 'vuln',
        identifierKind: 'cve',
        advisoryState: 'unknown',
        fixedVersion,
        fixedVersionReported: fixedVersion !== null,
      },
    ],
  };
}

function languageFailureReply() {
  return new Response(JSON.stringify({ errorCode: 'LLM_INVALID_RESPONSE' }), {
    status: 502,
    headers: {
      'Content-Type': 'application/json',
      'X-LLM-Failure-Phase': 'language',
      'X-LLM-Failure-Reason': 'not_russian',
      'X-LLM-Language-Reason': 'residual_latin',
      'X-LLM-Language-Index': '0',
      'X-LLM-Language-Token-Class': 'unknown',
    },
  });
}

function mockApi() {
  const requests: Array<{ path: string; method: string; body: unknown }> = [];
  const summaries = new Map<string, unknown>();
  const heads = new Map<string, { revision: number; turns: unknown[] }>();
  let chatConsent: { subject: string; policyVersion: string | null; revision: string | null } = {
    subject: 'alice',
    policyVersion: null,
    revision: null,
  };
  const api = {
    state: 'completed' as ScanStatus['state'],
    failSummary: false,
    languageFailure: false,
    chatAvailable: true,
    historyGate: null as Promise<void> | null,
    fixedVersion: row.fixedVersion as string | null,
    transformSummary: (reply: ReturnType<typeof summaryReply>): unknown => reply,
    requests,
    summaryGets: () => requests.filter((r) => r.path.endsWith('/llm/summary') && r.method === 'GET'),
    summaryPosts: () => requests.filter((r) => r.path.endsWith('/llm/summary') && r.method === 'POST'),
    chatPosts: () => requests.filter((r) => r.path.endsWith('/llm/chat') && r.method === 'POST'),
    consentPosts: () => requests.filter((r) => r.path === '/api/v1/auth/chat-consent' && r.method === 'PUT'),
    chatOrConsentWrites: () =>
      requests.filter(
        (r) => r.method !== 'GET' && (r.path === '/api/v1/auth/chat-consent' || r.path.endsWith('/llm/chat')),
      ),
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input);
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      requests.push({ path, method, body });

      if (path === '/api/v1/auth/me') {
        return json({ id: 'alice', email: 'alice@example.com' });
      }

      if (path === '/api/v1/auth/chat-consent') {
        if (method === 'PUT') {
          const input = body as { subject: string; policyVersion: string };
          chatConsent = {
            subject: input.subject,
            policyVersion: input.policyVersion,
            revision: consentGrant,
          };
        }

        return json(chatConsent);
      }

      const current = path.includes(other) ? { ...tuple, scanId: other } : tuple;
      const head = heads.get(current.scanId) ?? { revision: 0, turns: [] };

      if (path.endsWith('/llm/context')) {
        // Use the actual public disclosure, without chat-only additions.
        return json({
          ...current,
          enabled: true,
          policyVersion: context.policyVersion,
          disclosure: policyModule.disclosure(publicPolicy),
          ...metadata,
        });
      }

      if (path.endsWith('/llm/summary')) {
        if (method === 'GET') {
          return summaries.has(current.scanId)
            ? json(summaries.get(current.scanId))
            : json({ errorCode: 'LLM_SUMMARY_MISSING' }, 404);
        }

        if (api.languageFailure) {
          return languageFailureReply();
        }

        if (api.failSummary) {
          return json({ errorCode: 'LLM_PROVIDER_UNAVAILABLE', diagnostic: 'PRIVATE_CANARY' }, 503);
        }

        const reply = api.transformSummary(summaryReply(current, api.fixedVersion));
        summaries.set(current.scanId, reply);

        return json(reply);
      }

      if (path.endsWith('/llm/chat/context')) {
        return api.chatAvailable
          ? json({
              ...context,
              ...current,
              revision: head.revision,
              requiresSavedConsent: true,
              disclosure: { ...publicDisclosure, sentData: PUBLIC_CHAT_SENT_DATA },
              ...metadata,
            })
          : json({ errorCode: 'LLM_UNAVAILABLE' }, 503);
      }

      if (path.endsWith('/llm/history')) {
        if (api.historyGate) {
          await api.historyGate;
        }

        return json({ ...history, ...current, revision: head.revision, turns: head.turns });
      }

      if (path.endsWith('/llm/readiness')) {
        return json({ ...readinessWire(), ...current });
      }

      if (path.endsWith('/llm/usage')) {
        return json({ ...summaryUsage, ...current });
      }

      if (path.endsWith('/llm/chat/usage')) {
        return json({ ...usage, ...current, integrationEnabled: true, quotaEnabled: true });
      }

      if (path.endsWith('/llm/chat') && method === 'POST') {
        if (api.languageFailure) {
          return languageFailureReply();
        }

        const reply = {
          ...current,
          kind: 'hypothesis',
          text: 'Проверьте обновление пакета, затем пересоберите образ.',
          sources: [{ ...current, finding: summaryReply(current, api.fixedVersion).scannerFacts[0] }],
        };
        const revision = head.revision + 2;
        heads.set(current.scanId, {
          revision,
          turns: [
            {
              id: turnId,
              mutationId: body.mutationId,
              state: 'completed',
              question: body.question,
              report: current,
              createdAt: 0,
              reply,
            },
          ],
        });

        return ndjson(
          frameLines(body.mutationId, reply.text, revision).map((frame) => ({
            ...frame,
            ...current,
            ...(frame.type === 'citation' ? { source: reply.sources[0] } : {}),
          })),
        );
      }

      const url = new URL(path, window.location.origin);

      if (url.pathname.endsWith('/vuln')) {
        const limit = Number(url.searchParams.get('limit'));

        return json({
          ...evidence,
          profile: PUBLIC_IMAGE_PROFILE,
          identifierCounts: metadata.identifierCounts,
          outcome: 'checked',
          coverage: 'image',
          image: `registry-1.docker.io/library/debian@${digest}`,
          platform: tuple.platform,
          findingCount: 1,
          scannerVersion: '0.69.3',
          checkedAt,
          findings: [{ ...row, fixedVersion: api.fixedVersion }],
          nextCursor: null,
          ...(url.searchParams.get('view') === 'report-v1'
            ? {
                page: {
                  version: 1,
                  limit,
                  offset: 0,
                  returnedCount: 1,
                  totalCount: 1,
                  matchedCount: 1,
                  sort: 'severity:desc',
                  filters: { severity: null },
                },
              }
            : {}),
        });
      }

      if (url.pathname === `/api/v1/browser/scans/${current.scanId}`) {
        return json({
          ...current,
          profile: PUBLIC_IMAGE_PROFILE,
          ...(api.state === 'queued' ? {} : { identifierCounts: metadata.identifierCounts }),
          imageReference: `registry-1.docker.io/library/debian@${digest}`,
          state: api.state,
          checks: ['vuln'],
          perCheck: { vuln: api.state === 'queued' ? null : coverage },
          result: api.state === 'queued' ? null : coverage,
        });
      }

      throw new Error(`Unexpected page-test request: ${method} ${path}`);
    }),
  );

  return api;
}

function mount(demo = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  const view = render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[demo ? '/demo/scans/empty-demo' : `/scans/${id}`]}>
        <Link to={`/scans/${other}`}>Другой скан</Link>
        <Routes>
          <Route
            path="/scans/:scanId"
            element={
              <LiveScanSession>
                <ScanDetailPage />
              </LiveScanSession>
            }
          />
          <Route path="/demo/scans/:scanId" element={<ScanDetailPage demo />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

  return { ...view, client };
}

const explanationLabel = 'Прочитать объяснение и проверить его источники';

async function selectReportTab(name: string) {
  const tab = await screen.findByRole('tab', { name });
  await userEvent.click(tab);
  expect(tab).toHaveAttribute('aria-selected', 'true');
  const panel = screen.getByRole('tabpanel', { name });
  expect(panel).toBeVisible();

  return panel;
}

async function readExplanation(panel: HTMLElement, text = paragraphs[0]) {
  const disclosure = await within(panel).findByText(explanationLabel, { selector: 'summary' });
  expect(disclosure).toBeVisible();
  expect(disclosure.closest('details')).not.toHaveAttribute('open');
  fireEvent.click(disclosure);
  expect(await within(panel).findByText(text)).toBeVisible();
}

function expectChatSurface(region: HTMLElement) {
  const chat = within(region);
  expect(chat.queryByText('Отправка в OpenRouter · $0', { selector: 'summary' })).not.toBeInTheDocument();
  expect(chat.queryByText(/Отправка кнопкой или Enter/)).not.toBeInTheDocument();
  expect(chat.queryByText('Не вводите секреты')).not.toBeInTheDocument();
  expect(chat.queryByRole('checkbox')).not.toBeInTheDocument();
  expect(chat.queryByRole('dialog', { name: 'Отправка вопроса' })).not.toBeInTheDocument();
  expect(chat.getByRole('button', { name: 'Отправить вопрос' })).toBeDisabled();
}

async function openChat({ hasDisclosure = true } = {}) {
  const opener = await screen.findByRole('link', { name: 'Задать вопрос' });
  expect(opener).toBeVisible();
  fireEvent.click(opener);
  const dialog = await screen.findByRole('dialog', { name: 'Ассистент отчёта' });
  expect(dialog).toBeVisible();
  const region = within(dialog).getByRole('region', { name: 'Чат по отчёту' });
  await waitFor(() => expect(region).toHaveAttribute('aria-busy', 'false'));
  const chat = within(region);
  expect(await chat.findByRole('textbox', { name: 'Вопрос чату' })).toBeVisible();

  if (hasDisclosure) {
    expectChatSurface(region);
  } else {
    const inline = await findErrorToast();
    expect(inline).toHaveTextContent('Не удалось загрузить чат.');
    expect(inline).toHaveAttribute('data-title');
    expect(chat.getByRole('button', { name: 'Повторить загрузку' })).toBeVisible();
    expect(chat.getByRole('button', { name: 'Отправить вопрос' })).toBeDisabled();
    expect(
      chat.queryByText(/Отправка в OpenRouter|Отправка кнопкой или Enter|Не вводите секреты/),
    ).not.toBeInTheDocument();
  }

  expect(chat.getByRole('button', { name: 'Данные и использование' })).toBeVisible();

  return region;
}

async function openConsentModal(region: HTMLElement, question: string) {
  const chat = within(region);
  const editor = chat.getByRole('textbox', { name: 'Вопрос чату' });
  fireEvent.change(editor, { target: { value: question } });
  const send = chat.getByRole('button', { name: 'Отправить вопрос' });
  await waitFor(() => expect(send).toBeEnabled());
  fireEvent.click(send);
  const dialog = await screen.findByRole('dialog', { name: 'Отправка вопроса' });
  expect(dialog).toBeVisible();
  expect(within(dialog).getByRole('link', { name: 'пользовательским соглашением' })).toHaveAttribute(
    'href',
    '/agreement#chat',
  );
  expect(within(dialog).getByRole('button', { name: 'Отмена' })).toBeVisible();
  const confirm = within(dialog).getByRole('button', { name: 'Согласен и отправить' });
  expect(confirm).toBeVisible();

  return { editor, send, dialog, confirm };
}

async function loaded() {
  await readExplanation(await selectReportTab('Объяснение ИИ'));
  await openChat();
}

it.each([
  { language: 'original', failure: false },
  { language: 'ru', failure: false },
  { language: 'original', failure: true },
  { language: 'ru', failure: true },
] as const)(
  'summary/chat under $language with language failure=$failure never request advisory translation',
  async ({ language, failure }) => {
    const preferencesClient = new QueryClient();
    transitionScanSession('alice', preferencesClient, true);
    saveReportPreferences({ language, autoSummary: true });
    transitionScanSession(null, preferencesClient, true);
    preferencesClient.clear();
    const api = mockApi();
    api.languageFailure = failure;
    const view = mount();
    const aiPanel = await selectReportTab('Объяснение ИИ');

    if (failure) {
      expect(await findErrorToast('Ответ ИИ не прошёл проверку.')).toBeVisible();
    } else {
      await readExplanation(aiPanel);
    }

    const region = await openChat();
    const chat = within(region);
    const modal = await openConsentModal(region, 'Что проверить?');
    expect(api.chatOrConsentWrites()).toEqual([]);
    fireEvent.click(within(modal.dialog).getByRole('button', { name: 'Отмена' }));
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Отправка вопроса' })).not.toBeInTheDocument(),
    );
    expect(modal.editor).toHaveValue('Что проверить?');
    expect(api.chatOrConsentWrites()).toEqual([]);
    fireEvent.click(modal.send);
    const again = await screen.findByRole('dialog', { name: 'Отправка вопроса' });
    fireEvent.click(within(again).getByRole('button', { name: 'Согласен и отправить' }));

    if (failure) {
      const notice = await findErrorToast(/^ИИ не смог дать проверенный ответ\.$/);
      expect(notice).toBeVisible();
      expect(notice).not.toHaveTextContent(/Повторная отправка|платн/i);
      expect(chat.queryByText(notice.textContent!)).toBeNull();
      expect(chat.getByRole('textbox', { name: 'Вопрос чату' })).toHaveValue('Что проверить?');
    } else {
      await chat.findByText('Проверьте обновление пакета, затем пересоберите образ.');
    }

    fireEvent.focus(window);
    fireEvent(window, new Event('online'));
    await act(async () => {
      await view.client.invalidateQueries({ predicate: (query) => query.queryKey[0] === 'live-scans' });
    });
    expect(api.summaryPosts()).toHaveLength(1);
    expect(api.chatPosts()).toHaveLength(1);
    expect(api.consentPosts()).toHaveLength(1);
    expect(api.consentPosts()[0].body).toEqual({
      subject: 'alice',
      policyVersion: context.policyVersion,
      revision: null,
    });
    expect(api.requests.filter((request) => request.path.includes('/llm/translation'))).toEqual([]);
    expect(screen.queryByRole('region', { name: /^Перевод / })).not.toBeInTheDocument();
  },
);

it('autoloads once on confirmed completion without having to open the AI tab', async () => {
  const api = mockApi();
  api.state = 'queued';
  const view = mount();
  await screen.findByRole('heading', { name: 'Отчёт по образу', level: 1 });
  await screen.findByRole('navigation', { name: 'Разделы отчёта' });
  expect(screen.queryByRole('tablist', { name: 'Разделы отчёта' })).not.toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Объяснение ИИ' })).toBeNull();
  expect(screen.queryByRole('region', { name: 'Чат по отчёту' })).toBeNull();
  expect(api.requests.some((r) => r.path.includes('/llm/'))).toBe(false);
  api.state = 'completed';
  await act(async () => {
    await view.client.invalidateQueries({ predicate: (query) => query.queryKey[0] === 'live-scans' });
  });
  const findings = await screen.findByRole('tabpanel', { name: 'Находки и исправления' });
  expect(
    await within(findings).findByText(row.cveId, { selector: '.scan-vuln-row__identifier' }),
  ).toBeVisible();
  expect(screen.queryByRole('tabpanel', { name: 'Объяснение ИИ' })).not.toBeInTheDocument();
  await waitFor(() => expect(api.summaryPosts()).toHaveLength(1));
  expect(api.summaryGets()).toHaveLength(1);
  expect(findings).toBeVisible();
  const aiPanel = await selectReportTab('Объяснение ИИ');
  await readExplanation(aiPanel);
  expect(api.summaryPosts()[0].body).toEqual({
    reportVersion: tuple.reportVersion,
    consent: { accepted: true, policyVersion: context.policyVersion },
  });
  const chat = await openChat();
  expect(screen.getAllByRole('region', { name: 'Чат по отчёту' })).toEqual([chat]);
  expect(aiPanel).not.toContainElement(chat);
  fireEvent.focus(window);
  fireEvent(window, new Event('online'));
  await act(async () => {
    await view.client.invalidateQueries({ predicate: (query) => query.queryKey[0] === 'live-scans' });
  });
  expect(api.summaryGets()).toHaveLength(1);
  expect(api.summaryPosts()).toHaveLength(1);
  expect(api.chatPosts()).toHaveLength(0);
});

it('uses three linked tabs and a separate chat action without repeating reads or generation', async () => {
  const user = userEvent.setup();
  const api = mockApi();
  mount();
  const tablist = within(await screen.findByRole('tablist', { name: 'Разделы отчёта' }));
  const findings = tablist.getByRole('tab', { name: 'Находки и исправления' });
  const coverage = tablist.getByRole('tab', { name: 'Что проверено' });
  const ai = tablist.getByRole('tab', { name: 'Объяснение ИИ' });
  expect(tablist.getAllByRole('tab')).toEqual([findings, coverage, ai]);
  const chatLink = screen.getByRole('link', { name: 'Задать вопрос' });
  expect(chatLink).toHaveAttribute('href', '#scan-report-chat');
  expect(tablist.queryByRole('link', { name: 'Задать вопрос' })).not.toBeInTheDocument();

  const findingsPanel = screen.getByRole('tabpanel', { name: 'Находки и исправления' });
  expect(findings).toHaveAttribute('aria-selected', 'true');
  expect(findings).toHaveAttribute('aria-controls', findingsPanel.id);
  expect(findingsPanel).toHaveAttribute('aria-labelledby', findings.id);
  expect(findingsPanel).toBeVisible();
  expect(screen.getAllByRole('tabpanel')).toEqual([findingsPanel]);
  await user.click(findings);
  await user.keyboard('{ArrowRight}');
  await waitFor(() => expect(coverage).toHaveFocus());
  expect(findings).toHaveAttribute('aria-selected', 'true');
  expect(coverage).toHaveAttribute('aria-selected', 'false');
  await user.keyboard('{Enter}');
  expect(coverage).toHaveAttribute('aria-selected', 'true');
  expect(coverage).toHaveFocus();
  expect(findingsPanel).not.toBeVisible();
  const coveragePanel = screen.getByRole('tabpanel', { name: 'Что проверено' });
  expect(screen.getAllByRole('tabpanel')).toEqual([coveragePanel]);
  expect(within(coveragePanel).getByRole('list', { name: 'Исходы проверок' })).toBeVisible();

  await user.click(ai);
  const aiPanel = screen.getByRole('tabpanel', { name: 'Объяснение ИИ' });
  expect(screen.getAllByRole('tabpanel')).toEqual([aiPanel]);
  expect(coveragePanel).not.toBeVisible();
  const disclosure = await within(aiPanel).findByText(explanationLabel, { selector: 'summary' });
  expect(disclosure).toBeVisible();
  expect(disclosure.closest('details')).not.toHaveAttribute('open');
  const prose = [...aiPanel.querySelectorAll('.scan-summary-explanation > div > p')];
  expect(prose.map((p) => p.textContent)).toEqual(paragraphs);
  for (const paragraph of prose) {
    expect(paragraph).not.toBeVisible();
  }
  await user.click(disclosure);
  for (const paragraph of prose) {
    expect(paragraph).toBeVisible();
  }
  expect(within(aiPanel).getByLabelText('Источники абзаца 1')).toBeVisible();
  expect(aiPanel.textContent).not.toMatch(
    /OpenRouter|dots-studio|atlas-cloud|no-training|ZDR|бюджет|квот|маршрутизац|гипотез|Пункт 1/i,
  );
  expect(aiPanel.textContent).not.toContain(tuple.reportVersion);
  expect(aiPanel.textContent).not.toContain(context.policyVersion);
  expect(within(aiPanel).queryByRole('button', { name: /Получить|Обновить условия/ })).toBeNull();
  expect(screen.queryByRole('dialog', { name: 'Данные проверки' })).toBeNull();
  const identity = screen.getByRole('button', { name: 'Данные проверки' });
  await user.click(identity);
  const identityDialog = screen.getByRole('dialog', { name: 'Данные проверки' });
  expect(identityDialog).toHaveTextContent(id);
  expect(identityDialog).toHaveTextContent(digest);
  await user.click(within(identityDialog).getByRole('button', { name: 'Закрыть' }));
  await waitFor(() => expect(identity).toHaveFocus());
  const chat = await openChat();
  expect(ai).toHaveAttribute('aria-selected', 'true');
  const data = within(chat).getByRole('button', { name: 'Данные и использование' });
  await user.click(data);
  const dataDialog = screen.getByRole('dialog', { name: 'Данные и использование' });
  expect(dataDialog).toHaveTextContent(publicDisclosure.provider);
  expect(dataDialog).toHaveTextContent(publicDisclosure.model);
  expect(dataDialog).toHaveTextContent(tuple.reportVersion);
  await user.click(within(dataDialog).getByRole('button', { name: 'Закрыть' }));
  await waitFor(() => expect(data).toHaveFocus());
  const settledRequests = api.requests.slice();
  const chatDialog = screen.getByRole('dialog', { name: 'Ассистент отчёта' });
  await user.click(within(chatDialog).getByRole('button', { name: 'Свернуть чат' }));
  expect(chatDialog).not.toBeVisible();
  expect(chatLink).toHaveFocus();
  await user.click(coverage);
  await user.click(ai);
  expect(
    within(screen.getByRole('tabpanel', { name: 'Объяснение ИИ' })).getByText(paragraphs[0]),
  ).toBeVisible();
  expect(await openChat()).toBe(chat);
  expect(api.requests).toEqual(settledRequests);
  expect(api.summaryGets()).toHaveLength(1);
  expect(api.summaryPosts()).toHaveLength(1);
  expect(api.chatPosts()).toHaveLength(0);
});

it('recovers the current report after a fresh owner session without another generation POST', async () => {
  const api = mockApi();
  const view = mount();
  await loaded();
  view.unmount();
  view.client.clear();
  transitionScanSession(null, view.client, true);
  mount();
  await loaded();
  expect(api.summaryPosts()).toHaveLength(1);
  expect(api.summaryGets()).toHaveLength(2);
});

it('keeps findings and an operational separate chat when AI summary fails; only a manual retry generates again', async () => {
  const api = mockApi();
  api.failSummary = true;
  mount();
  const aiPanel = await selectReportTab('Объяснение ИИ');
  expect(await findErrorToast('Не удалось получить разбор ИИ.')).toBeVisible();
  const findings = await selectReportTab('Находки и исправления');
  expect(
    await within(findings).findByText(row.cveId, { selector: '.scan-vuln-row__identifier' }),
  ).toBeVisible();
  const coverage = await selectReportTab('Что проверено');
  const disclosure = within(coverage).getByText('Исходы и ограничения проверок', { selector: 'summary' });
  expect(disclosure.closest('details')).toHaveAttribute('open');
  expect(within(disclosure.closest('details')!).getByText('Уязвимости')).toBeVisible();
  const region = await openChat();
  const chat = within(region);
  const modal = await openConsentModal(region, 'Что исправить первым?');
  fireEvent.click(modal.confirm);
  expect(await chat.findByText('Проверьте обновление пакета, затем пересоберите образ.')).toBeVisible();
  await selectReportTab('Объяснение ИИ');
  expect(api.chatPosts()).toHaveLength(1);
  expect(api.consentPosts()).toHaveLength(1);
  expect(api.summaryPosts()).toHaveLength(1);
  expect(within(aiPanel).queryByText(paragraphs[0])).not.toBeInTheDocument();
  expect(document.body.textContent).not.toContain('PRIVATE_CANARY');
  api.failSummary = false;
  expect(within(aiPanel).queryByRole('button', { name: 'Повторить разбор' })).not.toBeInTheDocument();
  fireEvent.click(within(aiPanel).getByRole('button', { name: 'Создать ИИ-разбор' }));
  await readExplanation(aiPanel);
  expect(api.summaryPosts()).toHaveLength(2);
  expect(api.chatPosts()).toHaveLength(1);
});

it('keeps the summary and findings readable in their tabs if independent chat cannot connect', async () => {
  const api = mockApi();
  api.chatAvailable = false;
  mount();
  await readExplanation(await selectReportTab('Объяснение ИИ'));
  await openChat({ hasDisclosure: false });
  const findings = await selectReportTab('Находки и исправления');
  expect(
    await within(findings).findByText(row.cveId, { selector: '.scan-vuln-row__identifier' }),
  ).toBeVisible();
  const aiPanel = await selectReportTab('Объяснение ИИ');
  expect(within(aiPanel).getByText(paragraphs[0])).toBeVisible();
  expect(screen.queryByRole('dialog', { name: 'Ассистент отчёта' })).toBeNull();
  await openChat({ hasDisclosure: false });
  await waitFor(() =>
    expect(screen.getByRole('status', { name: 'Состояние подключения чата' })).not.toHaveTextContent(
      'Подключаем',
    ),
  );
  expect(api.summaryPosts()).toHaveLength(1);
  expect(api.chatPosts()).toHaveLength(0);
});

it.each([row.fixedVersion, null])(
  'accepts the atomic scanner package/version trio with reported fix %s and verifies its source',
  async (fixedVersion) => {
    const api = mockApi();
    api.fixedVersion = fixedVersion;
    mount();
    const text = summaryReply(tuple, fixedVersion).hypotheses[0].text;
    const aiPanel = await selectReportTab('Объяснение ИИ');
    await readExplanation(aiPanel, text);
    const sources = within(aiPanel).getByLabelText('Источники абзаца 1');
    expect(sources.querySelector('[data-finding-id]')).toHaveAttribute('data-finding-id', findingId);
    const link = within(sources).getByRole('link', { name: 'Открыть раздел «Уязвимости пакетов»' });
    expect(link).toHaveAttribute('href', '#scan-report-vulnerabilities');
    fireEvent.click(link);
    const findings = await screen.findByRole('tabpanel', { name: 'Находки и исправления' });
    const heading = document.getElementById('scan-report-vulnerabilities-heading');
    await waitFor(() => expect(heading).toHaveFocus());
    expect(findings).toContainElement(heading);
    expect(heading).toBeVisible();
    expect(
      await within(findings).findByText(row.cveId, { selector: '.scan-vuln-row__identifier' }),
    ).toBeVisible();
    expect(api.requests.some((r) => r.path.endsWith('/vuln?limit=50'))).toBe(true);
    expect(api.summaryPosts()).toHaveLength(1);
  },
);

it.each(['partial-trio', 'credential-name', 'invalid-version', 'foreign-source', 'foreign-report'] as const)(
  'withholds model output for %s without hiding scanner findings or chat',
  async (invalid) => {
    const api = mockApi();
    api.transformSummary = (reply) => ({
      ...reply,
      ...(invalid === 'foreign-report' ? { reportVersion: 'e'.repeat(64) } : {}),
      scannerFacts: [
        {
          ...reply.scannerFacts[0],
          ...{
            'partial-trio': { fixedVersion: undefined },
            'credential-name': { packageName: 'api-key=PRIVATE_CANARY' },
            'invalid-version': { installedVersion: 'https://PRIVATE_CANARY.invalid' },
            'foreign-source': { findingId: `vuln-${'e'.repeat(64)}` },
            'foreign-report': {},
          }[invalid],
        },
      ],
    });
    mount();
    const aiPanel = await selectReportTab('Объяснение ИИ');
    expect(
      await findErrorToast(
        invalid === 'foreign-report'
          ? 'Отчёт или условия разбора изменились.'
          : 'Не удалось получить разбор ИИ.',
      ),
    ).toBeVisible();
    expect(within(aiPanel).queryByText(paragraphs[0])).not.toBeInTheDocument();
    const findings = await selectReportTab('Находки и исправления');
    expect(
      await within(findings).findByText(row.cveId, { selector: '.scan-vuln-row__identifier' }),
    ).toBeVisible();
    await openChat();
    expect(document.body.textContent).not.toContain('PRIVATE_CANARY');
    expect(api.summaryPosts()).toHaveLength(1);
    expect(api.chatPosts()).toHaveLength(0);
  },
);

it('does not migrate old consent or generate until one explicit enable click saves v4', async () => {
  const raw = JSON.stringify({
    version: 1,
    automationRevision: 'report-automation-v3-dots-no-training',
    language: 'original',
    autoSummary: true,
  });
  localStorage.setItem('report-preferences:v1:alice', raw);
  const api = mockApi();
  mount();
  const aiPanel = await selectReportTab('Объяснение ИИ');
  const enable = await within(aiPanel).findByRole('button', { name: 'Включить авторазбор' });
  await waitFor(() => expect(enable).toBeEnabled());
  const chat = within(await openChat());
  const editor = chat.getByRole('textbox', { name: 'Вопрос чату' });
  const send = chat.getByRole('button', { name: 'Отправить вопрос' });
  const draft = 'Что проверить первым?';
  fireEvent.change(editor, { target: { value: draft } });
  expect(send).toBeEnabled();
  expect(within(aiPanel).getByText('Сохранённого ИИ-разбора пока нет.')).toBeVisible();
  expect(
    within(aiPanel).queryByRole('button', { name: 'Проверить сохранённый разбор' }),
  ).not.toBeInTheDocument();
  expect(within(aiPanel).getByRole('button', { name: 'Включить авторазбор' })).toBe(enable);
  fireEvent.click(within(aiPanel).getByText('Условия OpenRouter · $0', { selector: 'summary' }));
  expect(enable).toHaveAccessibleDescription(/очищенные находки.*имена пакетов.*хранение возможно/);
  expect(localStorage.getItem('report-preferences:v1:alice')).toBe(raw);
  expect(readReportPreferences().authorized).toBe(false);
  expect(api.requests.filter((request) => request.method === 'POST')).toHaveLength(0);
  expect(api.summaryPosts()).toHaveLength(0);
  expect(api.requests.some((r) => r.path.endsWith('/llm/usage'))).toBe(false);
  let releaseHistory!: () => void;
  api.historyGate = new Promise<void>((resolve) => {
    releaseHistory = resolve;
  });
  const beforeOptIn = api.requests.length;
  const recoveryRequests = () =>
    api.requests
      .slice(beforeOptIn)
      .filter(({ path }) => /\/llm\/(chat(?:\/|$)|history$|readiness$)/.test(path));
  const historyReads = () => recoveryRequests().filter(({ path }) => path.endsWith('/llm/history'));
  fireEvent.click(enable);
  await readExplanation(aiPanel);

  expect(screen.queryByRole('dialog', { name: 'Ассистент отчёта' })).toBeNull();
  expect(historyReads()).toHaveLength(0);
  fireEvent.click(screen.getByRole('link', { name: 'Задать вопрос' }));
  await waitFor(() =>
    expect(historyReads()).toEqual([
      { path: `/api/v1/browser/scans/${id}/llm/history`, method: 'GET', body: undefined },
    ]),
  );
  expect(
    chat.queryByText(/Отправка кнопкой или Enter|Отправка в OpenRouter · \$0|Не вводите секреты/),
  ).not.toBeInTheDocument();
  expect(chat.queryByRole('checkbox')).not.toBeInTheDocument();
  expect(chat.getByRole('textbox', { name: 'Вопрос чату' })).toBe(editor);
  expect(editor).toHaveValue(draft);
  expect(send).toBeDisabled();
  fireEvent.submit(chat.getByRole('form', { name: 'Отправка вопроса по отчёту' }));
  expect(recoveryRequests().every(({ method }) => method === 'GET')).toBe(true);

  await act(async () => releaseHistory());
  await waitFor(() => expect(send).toBeEnabled());
  expect(send).not.toHaveAccessibleDescription(/Отправка в OpenRouter/);
  await waitFor(() => expect(queryErrorToast()).not.toBeInTheDocument());
  expect(chat.queryByRole('button', { name: 'Повторить загрузку' })).not.toBeInTheDocument();
  expect(editor).toHaveValue(draft);
  expect(historyReads()).toHaveLength(1);
  expect(recoveryRequests().every(({ method }) => method === 'GET')).toBe(true);

  expect(readReportPreferences()).toMatchObject({
    language: 'original',
    autoSummary: true,
    revision: REPORT_AUTOMATION_REVISION,
  });
  expect(JSON.parse(localStorage.getItem('report-preferences:v1:alice')!)).toEqual({
    version: 1,
    automationRevision: 'report-automation-v4-remediation',
    language: 'original',
    autoSummary: true,
  });
  const settledRequests = api.requests.slice();
  await selectReportTab('Находки и исправления');
  const reopenedAi = await selectReportTab('Объяснение ИИ');
  expect(within(reopenedAi).getByText(paragraphs[0])).toBeVisible();
  expect(within(reopenedAi).queryByRole('button', { name: 'Включить авторазбор' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('link', { name: 'Задать вопрос' }));
  expect(chat.getByRole('textbox', { name: 'Вопрос чату' })).toBe(editor);
  expect(editor).toHaveValue(draft);
  expect(send).toBeEnabled();
  expect(api.requests).toEqual(settledRequests);
  expect(api.summaryPosts()).toHaveLength(1);
  expect(api.chatPosts()).toHaveLength(0);
  fireEvent.click(send);
  const consentDialog = await screen.findByRole('dialog', { name: 'Отправка вопроса' });
  expect(api.chatOrConsentWrites()).toEqual([]);
  fireEvent.click(within(consentDialog).getByRole('button', { name: 'Согласен и отправить' }));
  expect(await chat.findByText('Проверьте обновление пакета, затем пересоберите образ.')).toBeVisible();
  expect(api.consentPosts()).toHaveLength(1);
  expect(api.chatPosts()).toEqual([
    {
      path: `/api/v1/browser/scans/${id}/llm/chat`,
      method: 'POST',
      body: {
        epoch: context.epoch,
        revision: context.revision,
        mutationId: expect.any(String),
        reportVersion: tuple.reportVersion,
        question: draft,
        consent: { accepted: true, policyVersion: context.policyVersion, grantRevision: consentGrant },
      },
    },
  ]);
});

it('generates once for each new report scope, without sending a chat question automatically', async () => {
  const api = mockApi();
  mount();
  await loaded();
  fireEvent.click(screen.getByRole('link', { name: 'Другой скан' }));
  const aiPanel = await selectReportTab('Объяснение ИИ');
  await readExplanation(aiPanel, 'Приоритет другого отчёта: проверьте исходную находку.');
  await openChat();
  expect(api.summaryPosts().map((r) => r.path)).toEqual([
    `/api/v1/browser/scans/${id}/llm/summary`,
    `/api/v1/browser/scans/${other}/llm/summary`,
  ]);
  expect(within(aiPanel).queryByText(paragraphs[0])).not.toBeInTheDocument();
  expect(api.chatPosts()).toHaveLength(0);
});

it('completed demo has two tabs and no assistant or LLM requests even with saved opt-in', async () => {
  const api = mockApi();
  mount(true);
  const tabs = within(await screen.findByRole('tablist', { name: 'Разделы отчёта' }));
  expect(tabs.getAllByRole('tab')).toEqual([
    tabs.getByRole('tab', { name: 'Находки и исправления', selected: true }),
    tabs.getByRole('tab', { name: 'Что проверено', selected: false }),
  ]);
  const findings = screen.getByRole('tabpanel', { name: 'Находки и исправления' });
  expect(findings).toBeVisible();
  const coverage = await selectReportTab('Что проверено');
  expect(within(coverage).getByText('Исходы и ограничения проверок', { selector: 'summary' })).toBeVisible();
  expect(findings).not.toBeVisible();
  expect(document.getElementById('scan-a1-ai')).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Задать вопрос' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Открыть чат по отчёту' })).not.toBeInTheDocument();
  expect(api.requests).toHaveLength(0);
});
