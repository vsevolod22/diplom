import '@testing-library/jest-dom/vitest';
import './mockChatEditor';
import { webcrypto } from 'node:crypto';
import { QueryClient } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { GitHubReportChat } from '@/pages/scans/GitHubReportChat/GitHubReportChat';
import { ScanChatPanel } from '@/features/report-chat/ui/ScanChatPanel/ScanChatPanel';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { createChatClient } from '@/shared/api/scans/llmChatClient';
import { MODULEAPI_COST_BASIS, SOURCE_SCANNER_DISCLOSURE } from '@/shared/api/scans/llmPublicContract';
import { PUBLIC_CHAT_SENT_DATA } from '@/shared/api/scans/llmChatContract';
import type { GitHubScan, GitHubSourceReport } from '@/shared/api/scans/githubScanTransport';
import type { ScanStatus, ScanTransport } from '@/shared/api/scans/scanTransport';
import { getErrorToast, findErrorToast, mountAiToasts } from './aiToasts';
import { binding, chatApi, history, json, sourceTransport, status, turnId } from './llmChatFixtures';

// Local-only component regressions for OCI07-R02, OCI07-R04 and OCI07-R05.

beforeEach(() => {
  mountAiToasts();
  vi.stubGlobal('crypto', webcrypto);
  localStorage.clear();
  sessionStorage.clear();
  transitionScanSession('oci07-review-owner', new QueryClient(), true);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const region = () => screen.getByRole('region', { name: 'Чат по отчёту' });
const input = () => screen.getByRole('textbox', { name: 'Вопрос чату' });
async function settled() {
  await waitFor(() => expect(region()).toHaveAttribute('aria-busy', 'false'));
}

it('OCI07-R02 shows the local score calculation hint for both short and full index questions without sending', async () => {
  const api = chatApi();
  const onShowScore = vi.fn(() => true);
  render(
    <ScanChatPanel
      status={status}
      transport={sourceTransport()}
      client={createChatClient(scanSession(), api.fetcher)}
      onShowScore={onShowScore}
    />,
  );
  await settled();
  fireEvent.change(input(), { target: { value: 'Как интерпретировать индекс?' } });
  expect(screen.getByRole('button', { name: 'Показать расчёт без отправки вопроса' })).toBeVisible();
  expect(screen.getByText(/ИИ не видит расчёт баллов/)).toBeVisible();

  fireEvent.change(input(), { target: { value: 'Как интерпретировать индекс безопасности?' } });
  expect(screen.getByRole('button', { name: 'Показать расчёт без отправки вопроса' })).toBeVisible();
  expect(screen.getByText(/ИИ не видит расчёт баллов/)).toBeVisible();
  expect(api.requests.filter((request) => request.init.method === 'POST')).toHaveLength(0);
  expect(onShowScore).not.toHaveBeenCalled();
});

it.each([
  ['LLM_REPORT_UNAVAILABLE', 409],
  ['REPORT_UNAVAILABLE', 404],
] as const)(
  'OCI07-R04 keeps the local unsent draft after %s (%i), retries with GET only and never auto-sends',
  async (code, httpStatus) => {
    const api = chatApi();
    const fetcher = vi.fn<typeof fetch>(async (request, init) => {
      if (init?.method === 'POST') {
        if (httpStatus === 404) {
          return new Response('', { status: 404 });
        }

        return json({ errorCode: code }, httpStatus);
      }

      return api.fetcher(request, init);
    });
    render(
      <ScanChatPanel
        status={status}
        transport={sourceTransport()}
        client={createChatClient(scanSession(), fetcher)}
      />,
    );
    await settled();
    const draft = 'Что проверить в этом отчёте?';
    fireEvent.change(input(), { target: { value: draft } });
    fireEvent.click(screen.getByRole('button', { name: 'Отправить вопрос' }));
    await settled();

    expect(input()).toHaveValue(draft);
    const alert = await findErrorToast();
    expect(alert).toHaveTextContent('Чат временно недоступен.');
    expect(alert).not.toHaveTextContent(
      /права доступа|отказ в доступе|Отправка не выполнена|Проверьте историю чата/i,
    );
    expect(screen.getByRole('button', { name: 'Повторить загрузку' })).toBeVisible();
    expect(fetcher.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1);

    const beforeRetry = fetcher.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Повторить загрузку' }));
    await settled();
    expect(fetcher.mock.calls.slice(beforeRetry).every(([, init]) => (init?.method ?? 'GET') === 'GET')).toBe(
      true,
    );
    expect(fetcher.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1);
    expect(input()).toHaveValue(draft);
    await act(async () => {});
    expect(fetcher.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1);
  },
);

it.each([
  [403, /Нет доступа к чату этого отчёта/, /Нет доступа/],
  [401, /Сессия истекла/, /Войдите заново/],
] as const)(
  'OCI07-R04 still clears the local draft on real HTTP %i access/session denial',
  async (httpStatus, denied, action) => {
    const api = chatApi();
    const fetcher = vi.fn<typeof fetch>(async (request, init) => {
      if (init?.method === 'POST') {
        return new Response('', { status: httpStatus });
      }

      return api.fetcher(request, init);
    });
    render(
      <ScanChatPanel
        status={status}
        transport={sourceTransport()}
        client={createChatClient(scanSession(), fetcher)}
      />,
    );
    await settled();
    fireEvent.change(input(), { target: { value: 'Локальный черновик' } });
    fireEvent.click(screen.getByRole('button', { name: 'Отправить вопрос' }));
    await settled();
    expect(input()).toHaveValue('');
    const alert = await findErrorToast();
    expect(alert).toHaveTextContent(denied);
    expect(alert).toHaveTextContent(action);
    expect(alert).not.toHaveTextContent(/Сейчас чат по этому отчёту недоступен/);
  },
);

it.each([
  ['LLM_REPORT_UNAVAILABLE', 409],
  ['REPORT_UNAVAILABLE', 404],
] as const)(
  'OCI07-R04 GET %s (%i) keeps a short neutral status with no send claims and only offers reload',
  async (code, httpStatus) => {
    const api = chatApi();
    const fetcher = vi.fn<typeof fetch>(async (request, init) => {
      if (String(request).endsWith('/chat/context')) {
        if (httpStatus === 404) {
          return new Response('', { status: 404 });
        }

        return json({ errorCode: code }, httpStatus);
      }

      return api.fetcher(request, init);
    });
    render(
      <ScanChatPanel
        status={status}
        transport={sourceTransport()}
        client={createChatClient(scanSession(), fetcher)}
      />,
    );
    await settled();
    const alert = await findErrorToast();
    expect(alert).toHaveTextContent('Чат временно недоступен.');
    expect(alert).not.toHaveTextContent(/Ответ не получен|Вопрос сохранён|права доступа|отказ в доступе/i);
    expect(screen.getByRole('button', { name: 'Повторить загрузку' })).toBeVisible();
    expect(fetcher.mock.calls.every(([, init]) => (init?.method ?? 'GET') === 'GET')).toBe(true);
  },
);

const githubScanId = '00000000-0000-4000-8000-000000000031';
const githubSubject = 'oci07-github-owner';
const policyVersion = 'b'.repeat(64);
const digest = `sha256:${'c'.repeat(64)}`;
const epoch = '00000000-0000-4000-8000-000000000032';
const grantRevision = 'd'.repeat(32);
const githubReport: GitHubSourceReport = {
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
  secrets: { outcome: 'checked', inspectedFiles: 1, findings: [] },
  configuration: { outcome: 'checked', inspectedFiles: 1, findings: [] },
};
const githubScan = {
  scanId: githubScanId,
  commitUrl: githubReport.commitUrl,
  state: 'completed',
  createdAt: '2026-12-10T10:00:00.000Z',
  report: githubReport,
} as GitHubScan;
const githubBinding = {
  scanId: githubScanId,
  digest,
  platform: 'source' as const,
  reportVersion: 'a'.repeat(64),
};
const githubContext = {
  ...githubBinding,
  epoch,
  revision: 0,
  enabled: true,
  policyVersion,
  requiresSavedConsent: true as const,
  disclosure: {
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
  },
  limits: { questionBytes: 2048, bodyBytes: 8192 },
  deliveryMode: 'completed-response',
  pending: false,
};
const githubHistory = {
  ...githubBinding,
  epoch,
  revision: 0,
  turns: [],
  decisions: [],
  pending: null,
  retention:
    'Confirmed history persists until separately authorized operator lifecycle; no automatic expiry or reset.',
};
const githubReadiness = {
  ...githubBinding,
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
const githubDraft = 'Почему пакет example-package уязвим?';
const githubSourceFinding = {
  check: 'vuln' as const,
  findingId: 'advisory-1',
  severity: 'HIGH',
  advisoryId: 'CVE-2025-0001',
  reportedFix: true,
  packageName: 'example-package',
  installedVersion: '1.0.0',
  fixedVersion: '1.0.1',
  summary: 'Improper neutralization in the dependency.',
};
function githubHistoryWithAnswer(mutationId: string, question: string) {
  return {
    ...githubHistory,
    revision: 2,
    turns: [
      {
        id: turnId,
        mutationId,
        state: 'completed' as const,
        question,
        report: githubBinding,
        createdAt: 1,
        reply: {
          ...githubBinding,
          kind: 'hypothesis' as const,
          text: 'Проверьте пакет и подтвердите исправление.',
          sources: [{ ...githubBinding, finding: githubSourceFinding }],
        },
      },
    ],
  };
}

function mountGithubChat(fetcher: typeof fetch) {
  vi.stubGlobal('fetch', fetcher);
  render(<GitHubReportChat scan={githubScan} report={githubReport} />);
  fireEvent.click(screen.getByRole('button', { name: 'Открыть чат по отчёту' }));
}

function githubFetch(
  options: {
    post?: (body: { question: string; mutationId: string }) => Response | Promise<Response>;
    history?: () => unknown;
    context?: () => unknown;
    readStatus?: () => number | null;
  } = {},
) {
  const paths: string[] = [];
  const posts: Array<{ question: string; mutationId: string }> = [];
  const fetcher = vi.fn<typeof fetch>(async (input, init) => {
    const path = String(input);
    const method = init?.method ?? 'GET';
    paths.push(`${method} ${path}`);

    if (path === '/api/v1/auth/chat-consent') {
      return json({ subject: githubSubject, policyVersion, revision: grantRevision });
    }

    if (path.endsWith('/llm/readiness')) {
      return json(githubReadiness);
    }

    if (path.endsWith('/llm/chat/context')) {
      const denied = options.readStatus?.();

      if (denied === 404) {
        return new Response('', { status: 404 });
      }

      if (denied) {
        return new Response('', { status: denied });
      }

      const value = options.context ? options.context() : githubContext;

      return value instanceof Response ? value : json(value);
    }

    if (path.endsWith('/llm/history')) {
      const denied = options.readStatus?.();

      if (denied === 404) {
        return new Response('', { status: 404 });
      }

      if (denied) {
        return new Response('', { status: denied });
      }

      const value = options.history ? options.history() : githubHistory;

      return value instanceof Response ? value : json(value);
    }

    if (path.endsWith('/llm/chat/usage')) {
      return json({ ...githubBinding, available: false, admission: { status: 'unavailable' } });
    }

    if (path.endsWith('/llm/chat') && method === 'POST') {
      const body = JSON.parse(String(init?.body));
      posts.push(body);

      return options.post ? options.post(body) : json({ errorCode: 'LLM_REPORT_UNAVAILABLE' }, 409);
    }

    throw new Error(`Unexpected GitHub chat request: ${path}`);
  });

  return { fetcher, paths, posts };
}

async function fillGithub(inputValue: string) {
  await settled();
  fireEvent.change(input(), { target: { value: inputValue } });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Отправить вопрос' })).toBeEnabled());
}

it.each([
  ['409 REPORT_UNAVAILABLE', () => json({ errorCode: 'REPORT_UNAVAILABLE' }, 409)],
  ['404 REPORT_UNAVAILABLE', () => new Response('', { status: 404 })],
] as const)(
  'OCI07-R04 GitHub %s shows a short red error, preserves the draft and retries with GET only',
  async (_label, failureResponse) => {
    transitionScanSession(githubSubject, new QueryClient(), true);
    const api = githubFetch({ post: failureResponse });
    mountGithubChat(api.fetcher);
    await fillGithub(githubDraft);
    fireEvent.click(screen.getByRole('button', { name: 'Отправить вопрос' }));
    await waitFor(() => expect(api.posts).toHaveLength(1));
    const failure = await findErrorToast();
    expect(failure).toHaveTextContent('Чат временно недоступен.');
    expect(failure).toHaveAttribute('data-title');
    expect(input()).toHaveValue(githubDraft);
    expect(within(region()).getByRole('button', { name: 'Повторить загрузку' })).toBeVisible();
    const before = api.paths.length;
    fireEvent.click(within(region()).getByRole('button', { name: 'Повторить загрузку' }));
    await settled();
    expect(api.paths.length).toBeGreaterThan(before);
    expect(api.paths.slice(before).every((entry) => entry.startsWith('GET '))).toBe(true);
    expect(api.posts).toHaveLength(1);
    expect(within(region()).queryByRole('status', { name: 'Ошибка отправки вопроса' })).toBeNull();
    expect(within(region()).queryByRole('button', { name: 'Повторить загрузку' })).toBeNull();
    expect(input()).toHaveValue(githubDraft);
    await act(async () => {});
    expect(api.posts).toHaveLength(1);
  },
);

it('OCI07-R04 failed manual history retry after REPORT_UNAVAILABLE shows only the short read error and never a verified claim', async () => {
  transitionScanSession(githubSubject, new QueryClient(), true);
  let failHistory = false;
  const api = githubFetch({
    post: () => json({ errorCode: 'LLM_REPORT_UNAVAILABLE' }, 409),
    history: () => (failHistory ? new Response('', { status: 404 }) : githubHistory),
  });
  mountGithubChat(api.fetcher);
  await fillGithub(githubDraft);
  failHistory = true;
  fireEvent.click(screen.getByRole('button', { name: 'Отправить вопрос' }));
  expect(await findErrorToast()).toHaveTextContent('Чат временно недоступен.');
  const before = api.paths.length;
  fireEvent.click(within(region()).getByRole('button', { name: 'Повторить загрузку' }));
  await waitFor(() => expect(api.paths.length).toBeGreaterThan(before));
  await settled();
  expect(api.paths.slice(before).every((entry) => entry.startsWith('GET '))).toBe(true);
  expect(input()).toHaveValue(githubDraft);
  expect(api.posts).toHaveLength(1);
  expect(getErrorToast()).toHaveTextContent('Чат временно недоступен.');
  expect(within(region()).getByRole('button', { name: 'Повторить загрузку' })).toBeVisible();
  expect(screen.queryByText(/История проверена/)).toBeNull();
  failHistory = false;
  fireEvent.click(within(region()).getByRole('button', { name: 'Повторить загрузку' }));
  await settled();
  expect(within(region()).queryByRole('status', { name: 'Ошибка отправки вопроса' })).toBeNull();
  expect(input()).toHaveValue(githubDraft);
  expect(api.posts).toHaveLength(1);
});

it.each([
  [
    'provider-unavailable JSON 503',
    () => json({ errorCode: 'LLM_PROVIDER_UNAVAILABLE' }, 503),
    'Чат временно недоступен.',
  ],
  [
    'lost connection after POST',
    () => {
      throw new TypeError('offline');
    },
    'Не удалось получить ответ. Обновите историю.',
  ],
] as const)(
  'OCI07-R04 ambiguous delivery %s keeps a short red error and the draft; GET-only retry clears it without a new POST',
  async (_label, failureResponse, expected) => {
    transitionScanSession(githubSubject, new QueryClient(), true);
    const api = githubFetch({ post: failureResponse });
    mountGithubChat(api.fetcher);
    await fillGithub(githubDraft);
    fireEvent.click(screen.getByRole('button', { name: 'Отправить вопрос' }));
    const failure = await findErrorToast();
    expect(failure).toHaveTextContent(expected);
    expect(failure).toHaveAttribute('data-title');
    expect(input()).toHaveValue(githubDraft);
    const before = api.paths.length;
    fireEvent.click(within(region()).getByRole('button', { name: 'Повторить загрузку' }));
    await settled();
    expect(api.paths.slice(before).every((entry) => entry.startsWith('GET '))).toBe(true);
    expect(api.paths.length).toBeGreaterThan(before);
    expect(api.posts).toHaveLength(1);
    expect(within(region()).queryByRole('status', { name: 'Ошибка отправки вопроса' })).toBeNull();
    expect(input()).toHaveValue(githubDraft);
    await act(async () => {});
    expect(api.posts).toHaveLength(1);
  },
);

it('OCI07-R04 retry after a report error restores a newly saved answer without another POST', async () => {
  transitionScanSession(githubSubject, new QueryClient(), true);
  let savedAnswer: { mutationId: string; question: string } | undefined;
  const api = githubFetch({
    post: (body) => {
      savedAnswer = { mutationId: body.question ? body.mutationId : '', question: body.question };

      return new Response('', { status: 404 });
    },
    history: () =>
      savedAnswer ? githubHistoryWithAnswer(savedAnswer.mutationId, savedAnswer.question) : githubHistory,
    context: () => (savedAnswer ? { ...githubContext, revision: 2 } : githubContext),
  });
  mountGithubChat(api.fetcher);
  await fillGithub(githubDraft);
  fireEvent.click(screen.getByRole('button', { name: 'Отправить вопрос' }));
  expect(await findErrorToast()).toHaveTextContent('Чат временно недоступен.');
  fireEvent.click(within(region()).getByRole('button', { name: 'Повторить загрузку' }));
  expect(
    await within(region()).findByText('Ответ восстановлен из истории без повторной отправки.'),
  ).toBeVisible();
  expect(within(region()).getByText('Проверьте пакет и подтвердите исправление.')).toBeVisible();
  expect(within(region()).queryByRole('status', { name: 'Ошибка отправки вопроса' })).toBeNull();
  expect(input()).toHaveValue('');
  expect(api.posts).toHaveLength(1);
  await act(async () => {});
  expect(api.posts).toHaveLength(1);
});

it.each([
  [401, 'Сессия истекла. Войдите заново.'],
  [403, 'Нет доступа к чату этого отчёта.'],
] as const)(
  'OCI07-R04 ambiguous failure is not carried across read %i SESSION/ACCESS denial',
  async (deniedStatus, denialMessage) => {
    transitionScanSession(githubSubject, new QueryClient(), true);
    let denyRead = false;
    const api = githubFetch({
      post: () => json({ errorCode: 'LLM_PROVIDER_UNAVAILABLE' }, 503),
      readStatus: () => (denyRead ? deniedStatus : null),
    });
    mountGithubChat(api.fetcher);
    await fillGithub(githubDraft);
    fireEvent.click(screen.getByRole('button', { name: 'Отправить вопрос' }));
    expect(await findErrorToast()).toHaveTextContent('Чат временно недоступен.');
    denyRead = true;
    fireEvent.click(within(region()).getByRole('button', { name: 'Повторить загрузку' }));
    const error = await findErrorToast(denialMessage);
    expect(error).toHaveTextContent(denialMessage);
    expect(error).toHaveAttribute('data-title');
    expect(input()).toHaveValue('');
    expect(api.posts).toHaveLength(1);
    await act(async () => {});
    expect(api.posts).toHaveLength(1);
  },
);

it('OCI07-R04 LLM_REPORT_UNAVAILABLE with publication/estimated diagnostics is a short unavailable error without cost lines', async () => {
  transitionScanSession(githubSubject, new QueryClient(), true);
  const api = githubFetch({
    post: () =>
      new Response(JSON.stringify({ errorCode: 'LLM_REPORT_UNAVAILABLE' }), {
        status: 409,
        headers: {
          'Content-Type': 'application/json',
          'X-LLM-Failure-Phase': 'publication',
          'X-LLM-Failure-Reason': 'rejected',
          'X-LLM-Attempt-Usage': 'estimated',
        },
      }),
  });
  mountGithubChat(api.fetcher);
  await fillGithub(githubDraft);
  fireEvent.click(screen.getByRole('button', { name: 'Отправить вопрос' }));
  const failure = await findErrorToast();
  expect(failure).toHaveTextContent('Чат временно недоступен.');
  expect(within(region()).queryByText(/Расход|оценке|резерве|лимите|новый запрос/i)).not.toBeInTheDocument();
  expect(input()).toHaveValue(githubDraft);
  fireEvent.click(within(region()).getByRole('button', { name: 'Повторить загрузку' }));
  await settled();
  expect(within(region()).queryByRole('status', { name: 'Ошибка отправки вопроса' })).toBeNull();
  expect(input()).toHaveValue(githubDraft);
  expect(api.posts).toHaveLength(1);
  await act(async () => {});
  expect(api.posts).toHaveLength(1);
});

it('OCI07-R04 LLM_REPORT_UNAVAILABLE with before-dispatch diagnostics stays short and never auto-sends', async () => {
  transitionScanSession(githubSubject, new QueryClient(), true);
  const api = githubFetch({
    post: () =>
      new Response(JSON.stringify({ errorCode: 'LLM_REPORT_UNAVAILABLE' }), {
        status: 409,
        headers: {
          'Content-Type': 'application/json',
          'X-LLM-Attempt-Usage': 'not-dispatched',
        },
      }),
  });
  mountGithubChat(api.fetcher);
  await fillGithub(githubDraft);
  fireEvent.click(screen.getByRole('button', { name: 'Отправить вопрос' }));
  expect(await findErrorToast()).toHaveTextContent('Чат временно недоступен.');
  fireEvent.click(within(region()).getByRole('button', { name: 'Повторить загрузку' }));
  await settled();
  expect(within(region()).queryByRole('status', { name: 'Ошибка отправки вопроса' })).toBeNull();
  expect(input()).toHaveValue(githubDraft);
  expect(api.posts).toHaveLength(1);
  await act(async () => {});
  expect(api.posts).toHaveLength(1);
});

it('OCI07-R05 fallback findings include package and version for identical CVEs', async () => {
  const cve = 'CVE-2026-140044';
  const vulnRows = [
    {
      findingId: 'vuln-1',
      cveId: cve,
      ecosystem: 'apk',
      packageName: 'libssl3',
      installedVersion: '3.1.4-r0',
      fixedVersion: '3.1.4-r1',
      severity: 'HIGH',
    },
    {
      findingId: 'vuln-2',
      cveId: cve,
      ecosystem: 'apk',
      packageName: 'libcrypto3',
      installedVersion: '3.1.4-r0',
      fixedVersion: '3.1.4-r1',
      severity: 'HIGH',
    },
    {
      findingId: 'vuln-3',
      cveId: 'CVE-2026-999999',
      ecosystem: 'apk',
      packageName: 'busybox',
      installedVersion: '1.36.1-r2',
      fixedVersion: null,
      severity: 'MEDIUM',
    },
  ];
  const api = chatApi();
  api.head = {
    ...history,
    revision: 2,
    turns: [
      {
        id: turnId,
        mutationId: '00000000-0000-4000-8000-000000000026',
        state: 'failed',
        question: 'Что проверить?',
        report: binding,
        createdAt: 0,
      },
    ],
  };
  const vulnStatus: ScanStatus = {
    ...status,
    checks: ['vuln'],
    perCheck: {
      vuln: { check: 'vuln', coverage: 'image', outcome: 'checked', findingCount: vulnRows.length },
    },
  };
  const transport = {
    ...sourceTransport(),
    vuln: vi.fn<ScanTransport['vuln']>(
      async () =>
        ({
          outcome: 'checked',
          coverage: 'image',
          image: `registry-1.docker.io/library/nginx@${vulnStatus.digest}`,
          platform: vulnStatus.platform,
          findingCount: vulnRows.length,
          findings: vulnRows,
          nextCursor: null,
        }) as unknown as Awaited<ReturnType<ScanTransport['vuln']>>,
    ),
  } as unknown as ScanTransport;
  render(
    <ScanChatPanel
      status={vulnStatus}
      transport={transport}
      client={createChatClient(scanSession(), api.fetcher)}
    />,
  );
  await settled();
  const summary = screen.getByText(/^Находки отчёта без ИИ/);
  fireEvent.click(summary);
  const details = summary.closest('details')!;
  const items = within(details).getAllByRole('listitem');
  expect(items).toHaveLength(3);
  expect(items[0]).toHaveTextContent(`${cve} · Высокая · libssl3@3.1.4-r0`);
  expect(items[1]).toHaveTextContent(`${cve} · Высокая · libcrypto3@3.1.4-r0`);
  expect(items[2]).toHaveTextContent(/busybox@1\.36\.1-r2/);
});
