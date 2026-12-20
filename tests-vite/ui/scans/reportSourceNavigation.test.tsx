import { chooseScanSelect } from './scanSelectTestUtils';
import '@testing-library/jest-dom/vitest';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import { LiveScanContext, type LiveContext } from '@/features/scans/liveScanContext';
import { ScanDetailPage } from '@/pages/scans/ScanDetailPage';
import { ReportSourceLink } from '@/features/report-sources';
import {
  isReportSourceCategory,
  reportSourceFocusId,
  reportSourceTargets,
} from '@/features/report-sources/navigation';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { saveReportPreferences } from '@/shared/api/preferences/reportPreferences';
import { unavailableScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { ScanHttpError } from '@/shared/api/scans/httpScanTransport';
import { publicSafeFinding } from '@/shared/api/scans/llmFindingContract';
import { imageConfigReport } from '@/shared/api/scans/imageConfigReport';
import { summaryReplySchema } from '@/shared/api/scans/llmSummaryClient';
import { parseCurrentVuln, type ScanStatus, type ScanTransport } from '@/shared/api/scans/scanTransport';
import { binding, context, json, source as secretSource } from './llmChatFixtures';

const vuln = publicSafeFinding.parse({
  check: 'vuln',
  findingId: `vuln-${'f'.repeat(64)}`,
  cveId: 'CVE-2026-9876',
  identifierKind: 'cve',
  ecosystem: 'apk',
  severity: 'HIGH',
  packageName: 'libssl3',
  installedVersion: '1.0-1',
  fixedVersion: '2.0-1',
  fixedVersionReported: true,
  severitySources: ['alpine'],
  provenanceRef: `target-${'d'.repeat(64)}`,
  advisoryState: 'unknown',
});
const config = {
  check: 'config',
  findingId: `sha256:${'e'.repeat(64)}`,
  severity: 'MEDIUM',
  ruleId: 'IMGCFG_USER_ROOT',
  classification: 'NUMERIC_ROOT',
  configDigest: `sha256:${'c'.repeat(64)}`,
  manifestDigest: binding.digest,
  location: '/config/User',
} as const;
const configReport = imageConfigReport.parse({
  checksVersion: 'image-config-user-v1',
  resourcePolicyVersion: 'image-config-policy-v1',
  supportedRuleIds: ['IMGCFG_USER_ROOT'],
  completedRuleIds: ['IMGCFG_USER_ROOT'],
  config: { outcome: 'checked' },
  rules: [{ ruleId: 'IMGCFG_USER_ROOT', outcome: 'checked' }],
  history: { outcome: 'unsupported', reason: 'RULE_NOT_IMPLEMENTED' },
  dockerfile: { outcome: 'unsupported', reason: 'SOURCE_NOT_PROVIDED' },
  iac: { outcome: 'unsupported', reason: 'SOURCE_NOT_PROVIDED' },
  findings: [
    {
      ...config,
      check: undefined,
      category: 'image-config',
      severitySource: 'image-config-user-v1',
      message: 'Image metadata declares numeric UID 0.',
      recommendation: 'Set an explicit non-zero numeric image user; verify runtime identity separately.',
      platform: { os: 'linux', architecture: 'amd64' },
    },
  ].map(({ check: _check, ...value }) => {
    void _check;

    return value;
  }),
});
const completed: ScanStatus = {
  scanId: binding.scanId,
  digest: binding.digest,
  platform: binding.platform,
  state: 'completed',
  checks: ['secret', 'vuln', 'config'],
  config: configReport,
  perCheck: {
    secret: { check: 'secret', coverage: 'image', outcome: 'checked', findingCount: 1 },
    config: { check: 'config', coverage: 'image', outcome: 'checked', findingCount: 1 },
    vuln: { check: 'vuln', coverage: 'image', outcome: 'checked', findingCount: 1 },
  },
};
const findingsName = 'Находки и исправления';
const aiName = 'Объяснение ИИ';
const filterName = 'Показать находки';
const prose = 'Сверьте находки с исходным отчётом перед обновлением пакетов.';
const recovered = summaryReplySchema.parse({
  ...binding,
  hypotheses: [
    {
      kind: 'hypothesis',
      text: prose,
      citations: [vuln.findingId, secretSource.finding.findingId, config.findingId],
    },
  ],
  scannerFacts: [vuln, secretSource.finding, config],
});
const clients: QueryClient[] = [];
let requests: Array<{ path: string; method: string }>;
let scroll: ReturnType<typeof vi.fn>;
const originalScroll = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView');
function transportFor(): ScanTransport {
  if (vuln.check !== 'vuln') {
    throw Error('Expected typed vulnerability');
  }

  return {
    ...unavailableScanTransport,
    kind: 'live',
    capabilities: { list: true, create: false, cancel: false, events: false },
    get: vi.fn(async () => completed),
    results: vi.fn<ScanTransport['results']>(async () => ({
      findings: [
        {
          findingId: secretSource.finding.findingId,
          category: 'secret',
          ruleId: 'rule-0000000000000000',
          severity: 'unknown',
          line: 1,
          evidenceRef: 'result-0-secret-1',
        },
      ],
      nextCursor: null,
      coverage: [{ check: 'Secrets', status: 'checked', findingCount: 1 }],
    })),
    vuln: vi.fn<ScanTransport['vuln']>(async () =>
      parseCurrentVuln({
        outcome: 'checked',
        coverage: 'image',
        image: `registry-1.docker.io/library/alpine@${binding.digest}`,
        platform: binding.platform,
        findingCount: 1,
        scannerVersion: '0.69.3',
        checkedAt: '2026-01-01T00:00:00.000Z',
        nextCursor: null,
        findings: [
          {
            findingId: vuln.findingId,
            cveId: vuln.cveId,
            ecosystem: vuln.ecosystem,
            packageName: vuln.packageName!,
            installedVersion: vuln.installedVersion!,
            fixedVersion: vuln.fixedVersion!,
            severity: vuln.severity,
          },
        ],
      }),
    ),
  };
}

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  clients.push(client);
  transitionScanSession('navigation-owner', client, true);
  saveReportPreferences({ language: 'ru', autoSummary: false });
  const session = scanSession();
  const scope: LiveContext['scope'] = ['live-scans', session.generation, session.subject!];
  const transport = transportFor();
  const router = createMemoryRouter([{ path: '/scans/:scanId', element: <ScanDetailPage /> }], {
    initialEntries: [`/scans/${binding.scanId}`],
  });
  const view = render(
    <QueryClientProvider client={client}>
      <LiveScanContext.Provider value={{ scope, transport }}>
        <RouterProvider router={router} />
      </LiveScanContext.Provider>
    </QueryClientProvider>,
  );

  return { ...view, client, scope, transport, router };
}

async function chooseFindingCategory(label: string) {
  const panel = await screen.findByRole('tabpanel', { name: findingsName });
  const select = within(panel).getByRole('combobox', { name: filterName });
  await chooseScanSelect(select, label);
  expect(select).toHaveTextContent(label);

  return panel;
}

async function selectTab(name: string) {
  await userEvent.setup({ skipHover: true }).click(await screen.findByRole('tab', { name }));
  const panel = screen.getByRole('tabpanel', { name });
  expect(panel).toBeVisible();

  return panel;
}

async function explanation() {
  const panel = await selectTab(aiName);
  const summary = await within(panel).findByText('Прочитать объяснение и проверить его источники', {
    selector: 'summary',
  });
  expect(summary).toBeVisible();
  expect(summary.closest('details')).not.toHaveAttribute('open');
  fireEvent.click(summary);
  expect(within(panel).getByText(prose)).toBeVisible();

  return panel;
}

function assertNoDispatch() {
  expect(requests.some((call) => call.method !== 'GET')).toBe(false);
  expect(requests.some((call) => /translation/.test(call.path))).toBe(false);
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  requests = [];
  scroll = vi.fn();
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: scroll });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input),
        method = init?.method ?? 'GET';
      requests.push({ path, method });

      if (method !== 'GET') {
        throw Error('Automatic mutation forbidden');
      }

      if (path.endsWith('/llm/context')) {
        if (context.disclosure?.provider !== 'OpenRouter') {
          throw Error('Expected free test fixture');
        }

        const { sentData: _sent, localRetention: _local, ...disclosure } = context.disclosure;
        void _sent;
        void _local;

        return json({
          ...binding,
          enabled: true,
          policyVersion: context.policyVersion,
          summaryResultRead: true,
          disclosure,
        });
      }

      if (path.endsWith('/llm/summary')) {
        return json(recovered);
      }

      return json({ errorCode: 'LLM_UNAVAILABLE' }, 503);
    }),
  );
});
afterEach(() => {
  if (originalScroll) {
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', originalScroll);
  } else {
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
  }

  cleanup();
  for (const client of clients.splice(0)) {
    client.clear();
  }
  transitionScanSession(null, new QueryClient(), true);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

it('closes the secret filter menu on Back to the vulnerability section', async () => {
  const { router } = mount();
  const user = userEvent.setup({ skipHover: true });
  await user.click(await screen.findByRole('link', { name: 'Открыть пакеты и исправления' }));
  const target = document.getElementById(reportSourceFocusId('vuln'));
  await waitFor(() => expect(target).toHaveFocus());
  await user.click(screen.getByRole('link', { name: 'Открыть замечание к настройкам' }));
  await user.click(await screen.findByText('Фильтры и сортировка · Возможные секреты'));
  const lines = screen.getByRole('combobox', { name: /Номер строки/ });
  lines.focus();
  await user.keyboard('{Enter}');
  expect(await screen.findByRole('listbox')).toBeVisible();
  await act(async () => {
    await router.navigate(-1);
  });
  await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
  await waitFor(() => expect(target).toHaveFocus());
  expect(screen.getByRole('combobox', { name: filterName })).toHaveTextContent('Уязвимости пакетов');
  assertNoDispatch();
});

it('keeps a manually selected category on Back after following an overview link', async () => {
  const { router } = mount();
  const user = userEvent.setup({ skipHover: true });
  await user.click(await screen.findByRole('link', { name: 'Открыть пакеты и исправления' }));
  const filter = screen.getByRole('combobox', { name: filterName });
  await waitFor(() => expect(filter).toHaveTextContent('Уязвимости пакетов'));
  await chooseFindingCategory('Возможные секреты');
  await selectTab('Что проверено');
  await act(async () => {
    await router.navigate(-1);
  });
  expect(filter).toBeVisible();
  expect(filter).toHaveTextContent('Возможные секреты');
  assertNoDispatch();
});

it('uses the findings anchor or the canonical category heading for focus', () => {
  expect(reportSourceFocusId('all')).toBe('scan-a1-findings');
  expect(reportSourceFocusId('vuln')).toBe('scan-report-vulnerabilities-heading');
  expect(reportSourceFocusId('secret')).toBe('scan-report-secrets-heading');
  expect(reportSourceFocusId('config')).toBe('scan-report-config-heading');
});

it('category allowlist and links are fixed local sections, with no usable anchor without a reveal handler', () => {
  expect(reportSourceTargets).toEqual({
    all: 'scan-a1-findings',
    vuln: 'scan-report-vulnerabilities',
    secret: 'scan-report-secrets',
    config: 'scan-report-config',
  });
  for (const value of [
    '__proto__',
    'constructor',
    'https://unsafe.invalid',
    '#scan-report-secrets',
    null,
    1,
  ]) {
    expect(isReportSourceCategory(value)).toBe(false);
  }
  for (const value of ['all', 'vuln', 'secret', 'config']) {
    expect(isReportSourceCategory(value)).toBe(true);
  }
  const navigate = vi.fn(() => true);
  const view = render(<ReportSourceLink category="vuln" />);
  expect(screen.queryByRole('link')).not.toBeInTheDocument();
  view.rerender(<ReportSourceLink category="vuln" onNavigate={navigate} disabled />);
  expect(screen.queryByRole('link')).not.toBeInTheDocument();
  expect(navigate).not.toHaveBeenCalled();
  assertNoDispatch();
});

it.each([
  {
    from: 'Возможные секреты',
    category: 'vuln',
    label: 'Уязвимости пакетов',
    id: 'scan-report-vulnerabilities-heading',
  },
  {
    from: 'Уязвимости пакетов',
    category: 'secret',
    label: 'Возможные секреты',
    id: 'scan-report-secrets-heading',
  },
] as const)(
  'recovered AI citation reveals the $category section in findings and focuses its canonical heading without auto POST/translation',
  async (test) => {
    const view = mount();
    const findings = await chooseFindingCategory(test.from);
    const heading = document.getElementById(test.id)!;
    expect(heading).toBeInTheDocument();
    expect(heading).not.toBeVisible();
    const ai = await explanation();
    expect(findings).not.toBeVisible();
    scroll.mockClear();
    const sources = within(ai).getByLabelText('Источники абзаца 1');
    const link = within(sources).getByRole('link', { name: `Открыть раздел «${test.label}»` });
    const anchor = `#${reportSourceTargets[test.category]}`;
    expect(link).toBeVisible();
    expect(link).toHaveAttribute('href', anchor);
    expect(sources).toHaveTextContent('Переход к разделу, не к точной находке');
    expect(sources.querySelector('details')).toBeNull();
    fireEvent.click(link);
    await waitFor(() => expect(heading).toHaveFocus());
    expect(view.router.state.location.hash).toBe(anchor);
    expect(screen.getByRole('tabpanel', { name: findingsName })).toBe(findings);
    expect(heading).toBeVisible();
    expect(within(findings).getByRole('combobox', { name: filterName })).toHaveTextContent(test.label);
    expect(scroll).toHaveBeenCalled();
    expect(findings.querySelectorAll('.scan-vuln-row details[open]')).toHaveLength(0);

    const settledRequests = requests.slice();
    await act(async () => view.router.navigate(-1));
    expect(screen.getByRole('tabpanel', { name: aiName })).toBe(ai);
    expect(link).toBeVisible();
    expect(findings).not.toBeVisible();
    await act(async () => view.router.navigate(1));
    expect(screen.getByRole('tabpanel', { name: findingsName })).toBe(findings);
    expect(heading).toBeVisible();
    expect(heading).toHaveFocus();
    expect(requests).toEqual(settledRequests);
    expect(requests.filter(({ path }) => path.endsWith('/llm/summary'))).toHaveLength(1);
    assertNoDispatch();
  },
);

it('returns from USER to the overview link and prior category without overriding a later focus choice', async () => {
  const { router } = mount();
  const findings = await chooseFindingCategory('Возможные секреты');
  const select = within(findings).getByRole('combobox', { name: filterName });
  const opener = screen.getByRole('link', { name: 'Открыть замечание к настройкам' });
  opener.focus();
  fireEvent.click(opener);
  await waitFor(() => expect(document.getElementById('scan-report-config-heading')).toHaveFocus());
  expect(select).toHaveTextContent('Все категории');
  await act(async () => router.navigate(-1));
  expect(opener).toHaveFocus();
  expect(select).toHaveTextContent('Возможные секреты');
  await act(async () => router.navigate(1));
  await waitFor(() => expect(document.getElementById('scan-report-config-heading')).toHaveFocus());
  select.focus();
  await act(async () => router.navigate(-1));
  expect(select).toHaveFocus();
  assertNoDispatch();
});

it('configuration citation resets the category and focuses the real configuration heading, not AI duplicate details', async () => {
  mount();
  const findings = await chooseFindingCategory('Возможные секреты');
  const ai = await explanation();
  const sources = within(ai).getByLabelText('Источники абзаца 1');
  scroll.mockClear();
  fireEvent.click(within(sources).getByRole('link', { name: 'Открыть раздел «Настройки образа»' }));
  await waitFor(() => expect(document.getElementById('scan-report-config-heading')).toHaveFocus());
  expect(screen.getByRole('tabpanel', { name: findingsName })).toBe(findings);
  expect(within(findings).getByRole('combobox', { name: filterName })).toHaveTextContent('Все категории');
  expect(document.getElementById('scan-report-config-heading')).toBeVisible();
  assertNoDispatch();
});

it('full-report source link resets a hidden category and focuses findings, not an exact off-page finding', async () => {
  mount();
  const findings = await chooseFindingCategory('Возможные секреты');
  const ai = await explanation();
  scroll.mockClear();
  fireEvent.click(within(ai).getByRole('link', { name: 'Полный отчёт сканеров · находки и исправления' }));
  expect(screen.getByRole('tabpanel', { name: findingsName })).toBe(findings);
  const heading = within(findings).getByRole('heading', { name: findingsName });
  await waitFor(() => expect(heading).toHaveFocus());
  expect(heading).toBeVisible();
  expect(within(findings).getByRole('combobox', { name: filterName })).toHaveTextContent('Все категории');
  expect(document.getElementById('scan-report-vulnerabilities-heading')).toBeVisible();
  assertNoDispatch();
});

it.each(['snapshot', 'session'] as const)(
  'click-time %s replacement fences an already rendered citation before category change/focus',
  async (change) => {
    const view = mount();
    await chooseFindingCategory('Возможные секреты');
    const ai = await explanation();
    const sources = within(ai).getByLabelText('Источники абзаца 1');
    scroll.mockClear();
    const heading = document.getElementById('scan-report-vulnerabilities-heading')!;
    const link = within(sources).getByRole('link', { name: 'Открыть раздел «Уязвимости пакетов»' });
    expect(link).toBeVisible();
    link.addEventListener(
      'click',
      () => {
        if (change === 'session') {
          transitionScanSession('another-navigation-owner', view.client, true);
        } else {
          view.client.setQueryData([...view.scope, 'scan', binding.scanId], {
            ...completed,
            updatedAt: '2026-11-04T13:43:00.000Z',
          });
        }
      },
      { once: true },
    );
    fireEvent.click(link);
    expect(view.router.state.location.hash).toBe('#scan-tab-ai');
    expect(screen.getByRole('tabpanel', { name: aiName })).toBe(ai);
    expect(heading).not.toHaveFocus();
    expect(scroll).not.toHaveBeenCalled();
    const findings = await selectTab(findingsName);
    expect(within(findings).getByRole('combobox', { name: filterName })).toHaveTextContent(
      'Возможные секреты',
    );
    expect(heading).not.toBeVisible();
    assertNoDispatch();
  },
);

it('query error retaining identical data before the old link handler cannot change category or focus', async () => {
  const view = mount();
  await chooseFindingCategory('Возможные секреты');
  const ai = await explanation();
  const sources = within(ai).getByLabelText('Источники абзаца 1');
  scroll.mockClear();
  const heading = document.getElementById('scan-report-vulnerabilities-heading')!;
  const focus = vi.spyOn(heading, 'focus');
  const link = within(sources).getByRole('link', { name: 'Открыть раздел «Уязвимости пакетов»' });
  expect(link).toBeVisible();
  const queryKey = [...view.scope, 'scan', binding.scanId];
  const query = view.client.getQueryCache().find({ queryKey, exact: true })!;
  const identicalData = query.state.data;
  expect(query.state.status).toBe('success');
  expect(heading).not.toBeVisible();
  let oldRenderedLinkObserved = false;
  link.addEventListener(
    'click',
    () => {
      // The native target listener runs before React's delegated onClick and observer rerender.
      query.setState({
        status: 'error',
        error: new ScanHttpError(503, 'SCANNER_UNAVAILABLE'),
        fetchStatus: 'idle',
      });
      oldRenderedLinkObserved =
        query.state.status === 'error' &&
        query.state.data === identicalData &&
        link.isConnected &&
        !link.closest('[hidden]') &&
        view.router.state.location.hash === '#scan-tab-ai';
    },
    { once: true },
  );
  fireEvent.click(link);
  expect(oldRenderedLinkObserved).toBe(true);
  expect(view.client.getQueryState(queryKey)?.data).toBe(identicalData);
  expect(view.router.state.location.hash).toBe('#scan-tab-ai');
  const select = await screen.findByRole('combobox', { name: filterName });
  expect(select).toBeDisabled();
  expect(select).toHaveTextContent('Возможные секреты');
  expect(focus).not.toHaveBeenCalled();
  expect(heading).not.toHaveFocus();
  expect(scroll).not.toHaveBeenCalled();
  assertNoDispatch();
});

it('query error retaining identical data after tab and category reveal fences the pending focus effect', async () => {
  const view = mount();
  const findings = await chooseFindingCategory('Возможные секреты');
  const heading = document.getElementById('scan-report-vulnerabilities-heading')!;
  const previousHeading = document.getElementById('scan-report-secrets-heading')!;
  expect(previousHeading).toBeVisible();
  expect(heading).not.toBeVisible();
  const ai = await explanation();
  const sources = within(ai).getByLabelText('Источники абзаца 1');
  scroll.mockClear();
  const focus = vi.spyOn(heading, 'focus');
  expect(findings).not.toBeVisible();
  expect(heading).not.toHaveFocus();
  const queryKey = [...view.scope, 'scan', binding.scanId];
  const query = view.client.getQueryCache().find({ queryKey, exact: true })!;
  const identicalData = query.state.data;
  expect(query.state.status).toBe('success');
  let admittedCommitObserved = false;
  const removeAttribute = findings.removeAttribute.bind(findings);
  vi.spyOn(findings, 'removeAttribute').mockImplementation((name) => {
    const revealsPanel = name === 'hidden' && findings.hasAttribute('hidden');
    removeAttribute(name);

    if (!revealsPanel) {
      return;
    }

    // The DOM reveal happens after category visibility changes, before passive focus or observer delivery.
    admittedCommitObserved =
      query.state.status === 'success' &&
      query.state.data === identicalData &&
      heading.isConnected &&
      !heading.closest('[hidden]') &&
      !!previousHeading.closest('[hidden]') &&
      document.activeElement !== heading &&
      focus.mock.calls.length === 0;
    query.setState({
      status: 'error',
      error: new ScanHttpError(503, 'SCANNER_UNAVAILABLE'),
      fetchStatus: 'idle',
    });
  });
  const link = within(sources).getByRole('link', { name: 'Открыть раздел «Уязвимости пакетов»' });
  expect(link).toBeVisible();
  await act(async () => {
    fireEvent.click(link);
  });
  expect(admittedCommitObserved).toBe(true);
  expect(query.state.status).toBe('error');
  expect(query.state.data).toBe(identicalData);
  expect(view.router.state.location.hash).toBe('#scan-report-vulnerabilities');
  expect(screen.getByRole('combobox', { name: filterName })).toHaveTextContent('Уязвимости пакетов');
  expect(focus).not.toHaveBeenCalled();
  expect(heading).not.toHaveFocus();
  expect(scroll).not.toHaveBeenCalled();
  assertNoDispatch();
});

it('recoverable stale status removes AI navigation and leaves retained scanner controls disabled', async () => {
  const notify = vi.spyOn(toast, 'error');
  const view = mount();
  const ai = await explanation();
  const sources = within(ai).getByLabelText('Источники абзаца 1');
  const link = within(sources).getByRole('link', { name: 'Открыть раздел «Уязвимости пакетов»' });
  expect(link).toBeVisible();
  vi.mocked(view.transport.get).mockRejectedValueOnce(new ScanHttpError(503, 'SCANNER_UNAVAILABLE'));
  await act(async () => {
    await view.client.invalidateQueries({ queryKey: [...view.scope, 'scan', binding.scanId] });
  });
  await waitFor(() =>
    expect(view.client.getQueryState([...view.scope, 'scan', binding.scanId])?.status).toBe('error'),
  );
  expect(ai).not.toBeInTheDocument();
  expect(link).not.toBeInTheDocument();
  expect(screen.queryByRole('tablist', { name: 'Разделы отчёта' })).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: findingsName })).toBeVisible();
  const select = screen.getByRole('combobox', { name: filterName });
  expect(select).toBeVisible();
  expect(select).toBeDisabled();
  expect(notify).toHaveBeenCalledWith('Не удалось обновить статус.', expect.any(Object));
  assertNoDispatch();
});
