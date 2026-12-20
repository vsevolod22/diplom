import '@testing-library/jest-dom/vitest';
import './mockChatEditor';
import { webcrypto } from 'node:crypto';
import { QueryClient } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { toast } from 'sonner';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { GitHubReportChat } from '@/pages/scans/GitHubReportChat/GitHubReportChat';
import { transitionScanSession } from '@/shared/api/auth/scanSession';
import { MODULEAPI_COST_BASIS, SOURCE_SCANNER_DISCLOSURE } from '@/shared/api/scans/llmPublicContract';
import { PUBLIC_CHAT_SENT_DATA } from '@/shared/api/scans/llmChatContract';
import type { GitHubScan, GitHubSourceReport } from '@/shared/api/scans/githubScanTransport';
import { findErrorToast, mountAiToasts } from './aiToasts';

const scanId = '00000000-0000-4000-8000-000000000031';
const subject = 'github-chat-fixture';
const reportVersion = 'a'.repeat(64);
const policyVersion = 'b'.repeat(64);
const digest = `sha256:${'c'.repeat(64)}`;
const epoch = '00000000-0000-4000-8000-000000000032';
const report: GitHubSourceReport = {
  version: 1,
  commitUrl: `https://github.com/example/project/commit/${'d'.repeat(40)}`,
  archiveSha256: 'c'.repeat(64),
  checkedAt: '2026-12-10T10:00:00.000Z',
  trackedFiles: 1,
  inspectedFiles: 1,
  omittedFiles: 0,
  dependencies: { outcome: 'checked', lockfiles: ['package-lock.json'], packages: [] },
  vulnerabilities: {
    outcome: 'checked',
    dbUpdatedAt: '2026-12-10T09:00:00.000Z',
    findings: [
      {
        manifest: 'package-lock.json',
        id: 'CVE-2025-0001',
        packageName: 'example-package',
        installedVersion: '1.0.0',
        fixedVersion: '1.0.1',
        severity: 'HIGH',
      },
    ],
  },
  secrets: {
    outcome: 'partial',
    inspectedFiles: 1,
    findings: [{ ruleId: 'private-key', path: 'src/.env', line: 2 }],
  },
  configuration: {
    outcome: 'checked',
    inspectedFiles: 1,
    findings: [{ ruleId: 'docker-no-user', path: 'Dockerfile', line: 3 }],
  },
};
const scan = {
  scanId,
  commitUrl: report.commitUrl,
  state: 'completed',
  createdAt: '2026-12-10T10:00:00.000Z',
  report,
} as GitHubScan;
const binding = { scanId, digest, platform: 'source' as const, reportVersion };
const disclosure = {
  provider: 'ModuleAPI' as const,
  model: 'gpt-6-luna' as const,
  retention: 'unknown' as const,
  operatorApprovedRouting: true as const,
  providerComplianceNotProvenByDeclaration: true as const,
  zeroDataRetentionVerified: false as const,
  tariffVerified: false as const,
  costBasis: MODULEAPI_COST_BASIS,
  estimatedPrice: { unit: 'microUSD-per-million-tokens' as const, input: 1_000_000, output: 2_000_000 },
  data: SOURCE_SCANNER_DISCLOSURE,
  monetaryLimit: 'uncapped' as const,
  requestBudgetMicros: null,
  userBudgetMicros: null,
  scanBudgetMicros: null,
  sentData: PUBLIC_CHAT_SENT_DATA,
  localRetention:
    'Durable owner+scan history until separately authorized operator lifecycle; capacity can refuse; context cache only, not output cache.',
};
const chatContext = {
  ...binding,
  epoch,
  revision: 0,
  enabled: true,
  policyVersion,
  requiresSavedConsent: true as const,
  disclosure,
  limits: { questionBytes: 2048, bodyBytes: 8192 },
  deliveryMode: 'completed-response',
  pending: false,
};
const emptyHistory = {
  ...binding,
  epoch,
  revision: 0,
  turns: [],
  decisions: [],
  pending: null,
  retention:
    'Confirmed history persists until separately authorized operator lifecycle; no automatic expiry or reset.',
};
const sourceFinding = {
  check: 'vuln',
  findingId: 'advisory-1',
  severity: 'HIGH',
  advisoryId: 'CVE-2025-0001',
  reportedFix: true,
  packageName: 'example-package',
  installedVersion: '1.0.0',
  fixedVersion: '1.0.1',
  summary: 'Improper neutralization in the dependency.',
};
const sourceTurn = {
  id: '00000000-0000-4000-8000-000000000033',
  mutationId: '00000000-0000-4000-8000-000000000034',
  state: 'completed',
  question: 'Что проверить?',
  report: binding,
  createdAt: 1,
  reply: {
    ...binding,
    kind: 'hypothesis',
    text: 'Проверьте пакет и подтвердите исправление.',
    sources: [{ ...binding, finding: sourceFinding }],
  },
};
const withTurn = { ...emptyHistory, revision: 2, turns: [sourceTurn] };
let includeTurn = false;
const readiness = {
  ...binding,
  status: 'locally-configured',
  localReady: true,
  blockers: [],
  credential: 'environment-valid',
  quota: 'available',
  history: 'available',
  accounting: 'configured',
  costBasis: MODULEAPI_COST_BASIS,
  provider: {
    name: 'ModuleAPI',
    model: 'gpt-6-luna',
    status: 'configured-unprobed',
    liveVerified: false,
    retention: 'unknown',
    operatorApprovedRouting: true,
    zeroDataRetentionVerified: false,
    tariffVerified: false,
  },
  generationVerified: false,
  requiresConsent: true,
  acceptsCredentials: false,
  setupAction: 'operator-server-environment-configuration',
};
const json = (value: object, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });

beforeEach(() => {
  includeTurn = false;
  transitionScanSession(subject, new QueryClient(), true);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) => {
      if (path === '/api/v1/auth/chat-consent') {
        return json({ subject, policyVersion: null, revision: null });
      }

      if (path.endsWith('/llm/readiness')) {
        return json(readiness);
      }

      if (path.endsWith('/llm/chat/context')) {
        return json({ ...chatContext, revision: includeTurn ? 2 : 0 });
      }

      if (path.endsWith('/llm/history')) {
        return json(includeTurn ? withTurn : emptyHistory);
      }

      if (path.endsWith('/llm/chat/usage')) {
        return json({ ...binding, available: false, admission: { status: 'unavailable' } });
      }

      throw new Error(`Unexpected chat request: ${path}`);
    }),
  );
});

afterEach(() => {
  cleanup();
  transitionScanSession(null, new QueryClient(), true);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('opens a GitHub full-report chat with source binding and source consent semantics', async () => {
  render(<GitHubReportChat scan={scan} report={report} />);
  fireEvent.click(screen.getByRole('button', { name: 'Открыть чат по отчёту' }));
  const dialog = await screen.findByRole('dialog', { name: 'Ассистент отчёта' });
  expect(dialog).toBeVisible();
  expect(await screen.findByRole('region', { name: 'Чат по отчёту' })).toBeVisible();
  await waitFor(() => expect(screen.getByText('Напишите первое сообщение')).toBeVisible());
  expect(screen.queryByText(/Платный запрос в ModuleAPI|Отправка кнопкой|Согласие/)).not.toBeInTheDocument();
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  const calls = vi.mocked(fetch).mock.calls.map(([path]) => String(path));
  expect(calls).toContain(`/api/v1/browser/github-scans/${scanId}/llm/chat/context`);
  expect(calls).toContain(`/api/v1/browser/github-scans/${scanId}/llm/history`);
  expect(calls.some((path) => path.endsWith('/llm/chat'))).toBe(false);
});

it('loads GitHub history lazily once and keeps the draft across minimize and reopen', async () => {
  render(<GitHubReportChat scan={scan} report={report} />);
  expect(fetch).not.toHaveBeenCalled();
  const open = screen.getByRole('button', { name: 'Открыть чат по отчёту' });
  fireEvent.click(open);
  const input = await screen.findByLabelText('Вопрос чату');
  fireEvent.change(input, { target: { value: 'Проверить версию' } });
  fireEvent.click(screen.getByRole('button', { name: 'Свернуть чат' }));
  fireEvent.click(open);
  expect(screen.getByLabelText('Вопрос чату')).toHaveValue('Проверить версию');
  await screen.findByText('Напишите первое сообщение');
  expect(vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith('/history'))).toHaveLength(1);
});

it('explains empty evidence before requesting consent or sending a paid question', async () => {
  const empty = {
    ...report,
    vulnerabilities: { ...report.vulnerabilities, findings: [] },
    secrets: { ...report.secrets, findings: [] },
    configuration: { ...report.configuration, findings: [] },
  };
  render(<GitHubReportChat scan={{ ...scan, report: empty }} report={empty} />);
  fireEvent.click(screen.getByRole('button', { name: 'Открыть чат по отчёту' }));
  expect(await screen.findByText('Нет находок для разбора')).toBeVisible();
  expect(screen.queryByRole('checkbox', { name: /Согласен на передачу/ })).toBeNull();
  expect(screen.getByRole('button', { name: 'Отправить вопрос' })).toBeDisabled();
  expect(vi.mocked(fetch).mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
});

it.each(['provider-http', 'invalid-response', 'version', 'different-turn'] as const)(
  'shows a GitHub %s failure with truthful usage and preserves the draft',
  async (stage) => {
    mountAiToasts();
    vi.stubGlobal('crypto', webcrypto);
    const fallback = fetch;
    const consentPath = '/api/v1/auth/chat-consent';
    const base = `/api/v1/browser/github-scans/${scanId}/llm`;
    const grantRevision = 'd'.repeat(32);
    const question = 'Как исправить CVE-2025-0001?';
    let saved = false;
    let failedMutation: string | undefined;
    const requests = vi.fn<typeof fetch>(async (input, init) => {
      if (input === consentPath) {
        if (init?.method === 'PUT') {
          saved = true;
        }

        return json(
          saved
            ? { subject, policyVersion, revision: grantRevision }
            : { subject, policyVersion: null, revision: null },
        );
      }

      if (input === `${base}/chat` && init?.method === 'POST') {
        failedMutation = JSON.parse(String(init.body)).mutationId;

        if (stage === 'provider-http') {
          const failure = json({ errorCode: 'LLM_PROVIDER_UNAVAILABLE' }, 502);
          failure.headers.set('X-LLM-Failure-Phase', 'headers');
          failure.headers.set('X-LLM-Failure-Reason', 'http_error');
          failure.headers.set('X-LLM-Provider-Status', '502');

          return failure;
        }

        const frame = {
          ...binding,
          v: 1,
          deliveryMode: 'validated-completed-reply',
          nativeProviderStream: false,
          epoch,
          revision: 2,
          turnId: stage === 'different-turn' ? webcrypto.randomUUID() : sourceTurn.id,
          mutationId: failedMutation,
        };

        return new Response(
          [
            {
              ...frame,
              seq: 0,
              type: 'usage',
              usage: {
                input: 20,
                output: 10,
                costMicros: 42,
                source: 'moduleapi-server-estimated-configured-rates-not-invoice',
              },
            },
            { ...frame, seq: 1, type: 'error', errorCode: 'LLM_UNAVAILABLE', receipt: 'accepted' },
          ]
            .map((value) => `${JSON.stringify(value)}\n`)
            .join(''),
          {
            headers: {
              'Content-Type': 'application/x-ndjson',
              ...(stage === 'version'
                ? {
                    'X-LLM-Failure-Phase': 'grounding',
                    'X-LLM-Failure-Reason': 'unknown_identifier',
                    'X-LLM-Grounding-Predicate': 'version_label',
                  }
                : { 'X-LLM-Failure-Phase': 'content', 'X-LLM-Failure-Reason': 'invalid_json' }),
            },
          },
        );
      }

      if (failedMutation && input === `${base}/chat/context`) {
        return json({ ...chatContext, revision: 2 });
      }

      if (failedMutation && input === `${base}/history`) {
        return json({
          ...emptyHistory,
          revision: 2,
          turns: [
            {
              id: sourceTurn.id,
              mutationId: failedMutation,
              state: 'failed',
              question,
              report: binding,
              createdAt: 1,
            },
          ],
        });
      }

      return fallback(input, init);
    });
    vi.stubGlobal('fetch', requests);
    const writes = () => requests.mock.calls.filter(([, init]) => init?.method !== 'GET');
    render(<GitHubReportChat scan={scan} report={report} />);
    fireEvent.click(screen.getByRole('button', { name: 'Открыть чат по отчёту' }));
    fireEvent.change(screen.getByLabelText('Вопрос чату'), { target: { value: question } });
    const send = () => screen.getByRole('button', { name: 'Отправить вопрос' });
    await waitFor(() => expect(send()).toBeEnabled());
    expect(writes()).toHaveLength(0);
    fireEvent.click(send());
    const dialog = await screen.findByRole('dialog', { name: 'Отправка вопроса' });
    expect(within(dialog).getByRole('link', { name: 'пользовательским соглашением' })).toHaveAttribute(
      'href',
      '/agreement#chat',
    );
    expect(writes()).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Согласен и отправить' }));
    await waitFor(() => expect(writes()).toHaveLength(2));
    expect(writes()[0]).toEqual([consentPath, expect.objectContaining({ method: 'PUT' })]);
    expect(JSON.parse(String(writes()[0][1]?.body))).toEqual({ subject, policyVersion, revision: null });
    expect(screen.getByLabelText('Вопрос чату')).toHaveValue(question);

    const expectedError =
      stage === 'provider-http' ? 'Чат временно недоступен.' : 'ИИ не смог дать проверенный ответ.';
    const region = screen.getByRole('region', { name: 'Чат по отчёту' });
    expect(within(region).queryByText(expectedError)).toBeNull();
    expect(within(region).getByText('Не удалось получить ответ.')).toBeVisible();
    expect(
      within(region).queryByText(
        /Расход|Сумма в резерве|Оценка расхода|Черновик вопроса|новый платный запрос/i,
      ),
    ).not.toBeInTheDocument();
    expect(await findErrorToast()).toHaveTextContent(expectedError);
    await waitFor(() =>
      expect(screen.getByRole('region', { name: 'Чат по отчёту' })).toHaveAttribute('aria-busy', 'false'),
    );
    expect(screen.getByLabelText('Вопрос чату')).toHaveValue(question);
    fireEvent.click(within(region).getByRole('button', { name: 'Проверить историю' }));
    await waitFor(() => expect(region).toHaveAttribute('aria-busy', 'false'));
    expect(within(region).queryByRole('status', { name: 'Ошибка отправки вопроса' })).not.toBeInTheDocument();
    expect(within(region).getByText('Не удалось получить ответ.')).toBeVisible();
    expect(writes()).toHaveLength(2);
    const [path, post] = writes()[1];
    expect(path).toBe(`${base}/chat`);
    expect(post?.method).toBe('POST');
    expect(JSON.parse(String(post?.body))).toEqual({
      epoch,
      revision: 0,
      reportVersion,
      mutationId: expect.any(String),
      question,
      consent: { accepted: true, policyVersion, grantRevision },
    });

    await act(async () => {
      toast.error('Фоновая ошибка отчёта.');
    });
    expect(await findErrorToast('Фоновая ошибка отчёта.')).toBeVisible();
    const chat = screen.getByRole('dialog', { name: 'Ассистент отчёта' });
    expect(chat).toHaveAttribute('data-source-report');
    fireEvent.click(within(chat).getByRole('button', { name: 'Свернуть чат' }));
    expect(screen.getByRole('button', { name: 'Открыть чат по отчёту' })).toHaveFocus();
    expect(writes()).toHaveLength(2);
  },
);

it('explains an old failed GitHub question without inferring its cause or cost', async () => {
  const fallback = fetch;
  const failed = {
    id: sourceTurn.id,
    mutationId: sourceTurn.mutationId,
    question: sourceTurn.question,
    report: sourceTurn.report,
    createdAt: sourceTurn.createdAt,
    state: 'failed',
  };
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async (input, init) => {
      if (String(input).endsWith('/llm/history')) {
        return json({ ...emptyHistory, revision: 2, turns: [failed] });
      }

      if (String(input).endsWith('/llm/chat/context')) {
        return json({ ...chatContext, revision: 2 });
      }

      return fallback(input, init);
    }),
  );
  render(<GitHubReportChat scan={scan} report={report} />);
  fireEvent.click(screen.getByRole('button', { name: 'Открыть чат по отчёту' }));
  expect(await screen.findByRole('heading', { name: 'Вопрос' })).toBeVisible();
  expect(screen.getByText('Не удалось получить ответ.')).toBeVisible();
  expect(screen.queryByText(/Расход|платный запрос|Оценка расхода/i)).not.toBeInTheDocument();
  expect(screen.queryByRole('status', { name: 'Ошибка отправки вопроса' })).not.toBeInTheDocument();
});

it('rejects GitHub history from a different report version before exposing its turns', async () => {
  mountAiToasts();
  includeTurn = true;
  const fallback = fetch;
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async (input, init) =>
      String(input).endsWith('/llm/history')
        ? json({ ...withTurn, reportVersion: 'e'.repeat(64) })
        : fallback(input, init),
    ),
  );
  render(<GitHubReportChat scan={scan} report={report} />);
  fireEvent.click(screen.getByRole('button', { name: 'Открыть чат по отчёту' }));
  expect(await findErrorToast()).toHaveTextContent('Данные отчёта изменились. Обновите чат.');
  expect(screen.queryByText(sourceTurn.question)).not.toBeInTheDocument();
  expect(screen.queryByText(sourceTurn.reply.text)).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Отправить вопрос' })).toBeDisabled();
  expect(vi.mocked(fetch).mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
});

it('renders a retained source citation with its package identity', async () => {
  includeTurn = true;
  render(<GitHubReportChat scan={scan} report={report} />);
  fireEvent.click(screen.getByRole('button', { name: 'Открыть чат по отчёту' }));
  expect(await screen.findByText('Проверьте пакет и подтвердите исправление.')).toBeVisible();
  expect(screen.getByText('CVE-2025-0001 · example-package@1.0.0 · исправление: 1.0.1')).toBeVisible();
  fireEvent.click(screen.getByText(/^Источники \(1\)/, { selector: 'summary' }));
  fireEvent.click(screen.getByText('CVE-2025-0001', { selector: 'summary span' }));
  expect(screen.getByText(/example-package@1\.0\.0; исправление: 1\.0\.1/)).toBeVisible();
  expect(screen.getByText('Improper neutralization in the dependency.')).toBeVisible();
  expect(screen.getByText('Источники (1)')).toBeVisible();
});
