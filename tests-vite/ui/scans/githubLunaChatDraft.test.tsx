import '@testing-library/jest-dom/vitest';
import './mockChatEditor';
import { createRef } from 'react';
import { QueryClient } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { GitHubReportChat } from '@/pages/scans/GitHubReportChat/GitHubReportChat';
import type { ScanChatWidgetControl } from '@/features/report-chat';
import { transitionScanSession } from '@/shared/api/auth/scanSession';
import { MODULEAPI_COST_BASIS, SOURCE_SCANNER_DISCLOSURE } from '@/shared/api/scans/llmPublicContract';
import { PUBLIC_CHAT_SENT_DATA } from '@/shared/api/scans/llmChatContract';
import type { GitHubScan, GitHubSourceReport } from '@/shared/api/scans/githubScanTransport';

const subject = 'github-luna-draft-fixture';
const policyVersion = 'b'.repeat(64);
const epoch = '00000000-0000-4000-8000-000000000032';
const json = (value: object, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

function fixture(index: number) {
  const scanId = `00000000-0000-4000-8000-00000000000${index}`;
  const archiveSha256 = String(index + 1).repeat(64);
  const reportVersion = String(index + 10).repeat(64);
  const digest = `sha256:${archiveSha256}`;
  const commitUrl = `https://github.com/example/project/commit/${String(index + 1).repeat(40)}`;
  const report: GitHubSourceReport = {
    version: 1,
    commitUrl,
    archiveSha256,
    checkedAt: `2026-12-1${index}T10:00:00.000Z`,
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
          id: `CVE-2026-000${index}`,
          packageName: `example-package-${index}`,
          installedVersion: `1.${index}.0`,
          fixedVersion: '2.0.0',
          severity: 'HIGH',
        },
      ],
    },
    secrets: { outcome: 'checked', inspectedFiles: 1, findings: [] },
    configuration: { outcome: 'checked', inspectedFiles: 1, findings: [] },
  };
  const scan = {
    scanId,
    commitUrl,
    state: 'completed',
    createdAt: '2026-12-10T10:00:00.000Z',
    report,
  } as GitHubScan;
  const binding = { scanId, digest, platform: 'source' as const, reportVersion };
  const context = {
    ...binding,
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
  const history = {
    ...binding,
    epoch,
    revision: 0,
    turns: [],
    decisions: [],
    pending: null,
    retention:
      'Confirmed history persists until separately authorized operator lifecycle; no automatic expiry or reset.',
  };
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

  return { scanId, scan, report, binding, context, history, readiness };
}

const first = fixture(1);
const second = fixture(2);
const fixtures = [first, second];
const posts: Array<{ path: string; body: unknown }> = [];

beforeEach(() => {
  posts.length = 0;
  transitionScanSession(subject, new QueryClient(), true);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init?: RequestInit) => {
      if (init?.method && init.method !== 'GET') {
        posts.push({ path, body: init.body ? JSON.parse(String(init.body)) : null });
        throw new Error(`Unexpected write in draft test: ${path}`);
      }

      if (path === '/api/v1/auth/chat-consent') {
        return json({ subject, policyVersion: null, revision: null });
      }

      const found = fixtures.find((item) => path.includes(`/github-scans/${item.scanId}/`));

      if (!found) {
        throw new Error(`Unexpected chat request: ${path}`);
      }

      if (path.endsWith('/llm/readiness')) {
        return json(found.readiness);
      }

      if (path.endsWith('/llm/chat/context')) {
        return json(found.context);
      }

      if (path.endsWith('/llm/history')) {
        return json(found.history);
      }

      if (path.endsWith('/llm/chat/usage')) {
        return json({ ...found.binding, available: false, admission: { status: 'unavailable' } });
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

const question = (item = first) =>
  `Разбери уязвимость CVE-2026-000${item === second ? 2 : 1} в пакете example-package-${item === second ? 2 : 1}@1.${item === second ? 2 : 1}.0: насколько она критична и что проверить в первую очередь?`;
const input = () => screen.getByLabelText('Вопрос чату');

it('opens the empty chat with the selected CVE and package question without sending', async () => {
  const controlRef = createRef<ScanChatWidgetControl>();
  render(
    <>
      <button type="button">Обсудить</button>
      <GitHubReportChat controlRef={controlRef} scan={first.scan} report={first.report} />
    </>,
  );
  const opener = screen.getByRole('button', { name: 'Обсудить' });
  await act(async () => controlRef.current?.open(opener, question()));
  expect(await screen.findByRole('dialog', { name: 'Ассистент отчёта' })).toBeVisible();
  expect(input()).toHaveValue(question());
  expect(posts).toHaveLength(0);
  expect(screen.queryByText('Напишите первое сообщение')).not.toBeInTheDocument();
});

it('returns from a second Luna discussion to its own opener without sending', async () => {
  const controlRef = createRef<ScanChatWidgetControl>();
  render(
    <>
      <button type="button">Первая</button>
      <button type="button">Вторая</button>
      <GitHubReportChat controlRef={controlRef} scan={first.scan} report={first.report} />
    </>,
  );
  const opener = screen.getByRole('button', { name: 'Первая' });
  const next = screen.getByRole('button', { name: 'Вторая' });
  await act(async () => controlRef.current?.open(opener, question()));
  await screen.findByLabelText('Вопрос чату');
  await act(async () => controlRef.current?.open(next, question(second)));
  expect(input()).toHaveValue(question(second));
  input().focus();
  fireEvent.keyDown(input(), { key: 'Escape' });
  expect(next).toHaveFocus();
  expect(posts).toHaveLength(0);
});

it('replaces only an unedited prefilled question and preserves a manual draft', async () => {
  const controlRef = createRef<ScanChatWidgetControl>();
  render(
    <>
      <button type="button">Обсудить</button>
      <GitHubReportChat controlRef={controlRef} scan={first.scan} report={first.report} />
    </>,
  );
  const opener = screen.getByRole('button', { name: 'Обсудить' });
  const next =
    'Разбери уязвимость CVE-2026-0002 в пакете example-package-2@1.2.0: насколько она критична и что проверить в первую очередь?';
  const third =
    'Разбери уязвимость CVE-2026-0003 в пакете example-package-3@1.3.0: насколько она критична и что проверить в первую очередь?';
  await act(async () => controlRef.current?.open(opener, question()));
  await screen.findByLabelText('Вопрос чату');
  expect(input()).toHaveValue(question());

  await act(async () => controlRef.current?.open(opener, next));
  expect(input()).toHaveValue(next);

  fireEvent.change(input(), { target: { value: `${next} Мой ручной черновик` } });
  await act(async () => controlRef.current?.open(opener, third));
  expect(input()).toHaveValue(`${next} Мой ручной черновик`);
  expect(posts).toHaveLength(0);
});

it('does not carry a prefilled question into another report', async () => {
  const controlRef = createRef<ScanChatWidgetControl>();
  const view = render(
    <>
      <button type="button">Обсудить</button>
      <GitHubReportChat controlRef={controlRef} scan={first.scan} report={first.report} />
    </>,
  );
  const opener = screen.getByRole('button', { name: 'Обсудить' });
  await act(async () => controlRef.current?.open(opener, question()));
  await screen.findByLabelText('Вопрос чату');
  expect(input()).toHaveValue(question());

  view.rerender(
    <>
      <button type="button">Обсудить</button>
      <GitHubReportChat controlRef={controlRef} scan={second.scan} report={second.report} />
    </>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Открыть чат по отчёту' }));
  expect(await screen.findByLabelText('Вопрос чату')).toHaveValue('');
  expect(screen.queryByDisplayValue(question())).not.toBeInTheDocument();
  expect(posts).toHaveLength(0);
});
