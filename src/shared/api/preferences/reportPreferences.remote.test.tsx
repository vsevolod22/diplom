import '@testing-library/jest-dom/vitest';
import { QueryClient } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider, useLocation, useNavigate } from 'react-router-dom';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SITE_AGREEMENT_STORAGE_KEY, SITE_AGREEMENT_VERSION } from '@/app/agreement/acceptance';
import { AppProviders } from '@/app/providers/AppProviders';
import { ScanSummaryPanel } from '@/features/report-summary';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import {
  MODULEAPI_COST_BASIS,
  MODULEAPI_MODEL,
  OPENAI_COST_BASIS,
  OPENAI_MODEL,
} from '@/shared/api/scans/llmPublicContract';
import type { SummaryClient, SummaryContext } from '@/shared/api/scans/llmSummaryClient';
import { allowSummaryAutomation, reportPreferencesCurrent } from '@/shared/api/scans/reportAutomation';
import type { ScanStatus, ScanTransport } from '@/shared/api/scans/scanTransport';
import {
  REPORT_AUTOMATION_REVISION as revision,
  persistReportPreferences,
  readReportPreferences,
  readReportPreferencesSyncStatus,
  retryReportPreferences,
  saveReportPreferences,
  startReportPreferencesSync,
  useReportPreferences,
  type ModuleApiSummaryConsent,
  type OpenAiSummaryConsent,
} from './reportPreferences';

const queryClient = new QueryClient();
const owner = 'owner-a';
const endpoint = '/api/v1/auth/report-preferences';
const deviceKey = `report-preferences:device-grants:v1:${owner}`;
const legacyKey = `report-preferences:v1:${owner}`;
const granted = { language: 'ru', autoSummary: true } as const;
const off = { language: 'original', autoSummary: false } as const;
const defaults = { ...off, authorized: false, revision: null };
const saved = { ...granted, revision, subject: owner };
const absent = { ...off, revision: null, subject: owner };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const login = (subject: string | null, force = false) => transitionScanSession(subject, queryClient, force);
const fetchMock = vi.fn<(path: string, init: RequestInit) => Promise<Response>>();
let stop: (() => void) | undefined;

const openAiGrant = {
  version: 1,
  policyVersion: 'c'.repeat(64),
  disclosure: {
    provider: 'OpenAI',
    model: OPENAI_MODEL,
    retention: 'no-training',
    operatorApprovedRouting: true,
    providerComplianceNotProvenByDeclaration: true,
    zeroDataRetentionVerified: false,
    costBasis: OPENAI_COST_BASIS,
    estimatedPrice: { unit: 'microUSD-per-million-tokens', input: 750000, output: 4500000 },
    data: 'Sanitized scanner findings, package names, installed and reported fixed versions, and coverage; no raw evidence or credentials.',
    monetaryLimit: 'capped',
    requestBudgetMicros: 10000,
    userBudgetMicros: 100000,
    scanBudgetMicros: 50000,
  },
} satisfies OpenAiSummaryConsent;
const moduleApiGrant = {
  ...openAiGrant,
  disclosure: {
    ...openAiGrant.disclosure,
    provider: 'ModuleAPI',
    model: MODULEAPI_MODEL,
    retention: 'unknown',
    tariffVerified: false,
    costBasis: MODULEAPI_COST_BASIS,
  },
} satisfies ModuleApiSummaryConsent;

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });

  return { promise, resolve };
}

async function ready() {
  await waitFor(() => expect(readReportPreferencesSyncStatus()).toBe('ready'));
}

beforeEach(() => {
  login(owner, true);
  window.history.replaceState(null, '', '/');
  localStorage.clear();
  localStorage.setItem(SITE_AGREEMENT_STORAGE_KEY, SITE_AGREEMENT_VERSION);
  fetchMock.mockReset().mockRejectedValue(new Error('Unmocked request'));
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  stop?.();
  stop = undefined;
  login(null);
  queryClient.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('ignores legacy settings and grants before sync, while loading, and after an absent record', async () => {
  const raw = JSON.stringify({
    version: 1,
    automationRevision: revision,
    ...granted,
    openAiSummaryConsent: openAiGrant,
  });
  localStorage.setItem(legacyKey, raw);
  const set = vi.spyOn(Storage.prototype, 'setItem');
  const remove = vi.spyOn(Storage.prototype, 'removeItem');
  const request = deferred<Response>();
  fetchMock.mockReturnValueOnce(request.promise);

  expect(readReportPreferences()).toEqual(defaults);
  stop = startReportPreferencesSync();
  expect(readReportPreferencesSyncStatus()).toBe('loading');
  expect(readReportPreferences()).toEqual(defaults);
  expect(saveReportPreferences(granted)).toBe(false);
  expect(await persistReportPreferences(granted)).toBe(false);
  request.resolve(json(absent));
  await ready();
  expect(readReportPreferences()).toEqual(defaults);
  expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
    endpoint,
    expect.objectContaining({
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
    }),
  );
  expect(set).not.toHaveBeenCalled();
  expect(remove).not.toHaveBeenCalled();
  expect(localStorage.getItem(legacyKey)).toBe(raw);
  stop();
  expect(readReportPreferences()).toEqual(defaults);
  expect(saveReportPreferences(granted)).toBe(false);
});

it.each([
  ['missing API', () => json({}, 404)],
  ['unavailable API', () => json({}, 503)],
  ['wrong owner', () => json({ ...saved, subject: 'owner-b' })],
  ['unknown revision', () => json({ ...saved, revision: 'different' })],
  ['invalid default', () => json({ ...saved, revision: null })],
  ['extra grant', () => json({ ...saved, openAiSummaryConsent: openAiGrant })],
  ['malformed JSON', () => new Response('{')],
] as const)('fails closed on %s and only retries with GET', async (_label, response) => {
  localStorage.setItem(legacyKey, JSON.stringify({ version: 1, automationRevision: revision, ...granted }));
  fetchMock.mockResolvedValueOnce(response()).mockResolvedValueOnce(json(saved));
  stop = startReportPreferencesSync();
  await waitFor(() => expect(readReportPreferencesSyncStatus()).toBe('error'));
  expect(readReportPreferences()).toEqual(defaults);
  expect(await persistReportPreferences(granted)).toBe(false);
  retryReportPreferences();
  await ready();
  expect(readReportPreferences()).toEqual({ ...granted, revision, authorized: true });
  expect(fetchMock.mock.calls.map(([, options]) => options.method)).toEqual(['GET', 'GET']);
});

it('fences subject and generation changes even if a GET resolves after being aborted', async () => {
  const old = deferred<Response>();
  const newOwner = deferred<Response>();
  fetchMock
    .mockReturnValueOnce(old.promise)
    .mockReturnValueOnce(newOwner.promise)
    .mockResolvedValueOnce(json(absent));
  stop = startReportPreferencesSync();
  login('owner-b');
  expect(fetchMock.mock.calls[0][1].signal?.aborted).toBe(true);
  login(owner);
  expect(fetchMock.mock.calls[1][1].signal?.aborted).toBe(true);
  await ready();
  const current = readReportPreferences();
  old.resolve(json(saved));
  newOwner.resolve(json({ ...saved, subject: 'owner-b' }));
  await act(async () => {});
  expect(readReportPreferences()).toBe(current);
  expect(current).toEqual(defaults);
  expect(readReportPreferences('owner-b')).toEqual(defaults);
});

it('rejects stale and concurrent saves and never writes a grant from a stale PUT', async () => {
  const response = deferred<Response>();
  fetchMock
    .mockResolvedValueOnce(json(absent))
    .mockReturnValueOnce(response.promise)
    .mockResolvedValueOnce(json(absent));
  stop = startReportPreferencesSync();
  await ready();
  const session = scanSession();
  const write = persistReportPreferences({ ...granted, openAiSummaryConsent: openAiGrant }, session);
  expect(readReportPreferencesSyncStatus()).toBe('saving');
  expect(readReportPreferences()).toEqual(defaults);
  expect(await persistReportPreferences(off)).toBe(false);
  login(owner, true);
  expect(fetchMock.mock.calls[1][1].signal?.aborted).toBe(true);
  expect(await persistReportPreferences(granted, session)).toBe(false);
  response.resolve(json(saved));
  expect(await write).toBe(false);
  await ready();
  expect(readReportPreferences()).toEqual(defaults);
  expect(localStorage.getItem(deviceKey)).toBeNull();
  expect(fetchMock.mock.calls.map(([, options]) => options.method)).toEqual(['GET', 'PUT', 'GET']);
});

it('does not send an account edit when the baseline read fails or belongs to a different owner', async () => {
  fetchMock.mockResolvedValueOnce(json(saved)).mockResolvedValueOnce(json({ ...saved, subject: 'owner-b' }));
  stop = startReportPreferencesSync();
  await ready();
  const baseline = readReportPreferences();
  expect(await persistReportPreferences(off, scanSession(), baseline)).toBe(false);
  expect(readReportPreferencesSyncStatus()).toBe('error');
  expect(readReportPreferences()).toEqual(defaults);
  expect(fetchMock.mock.calls.map(([, options]) => options.method)).toEqual(['GET', 'GET']);
});

it('does not write after a session change during a delayed baseline check for the same owner', async () => {
  const pending = deferred<Response>();
  fetchMock
    .mockResolvedValueOnce(json(saved))
    .mockReturnValueOnce(pending.promise)
    .mockResolvedValueOnce(json(absent));
  stop = startReportPreferencesSync();
  await ready();
  const write = persistReportPreferences(off, scanSession(), readReportPreferences());
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  login(owner, true);
  expect(fetchMock.mock.calls[1][1].signal?.aborted).toBe(true);
  pending.resolve(json(saved));
  expect(await write).toBe(false);
  await ready();
  expect(readReportPreferences()).toEqual(defaults);
  expect(fetchMock.mock.calls.map(([, options]) => options.method)).toEqual(['GET', 'GET', 'GET']);
});

it.each([
  ['OpenAI', { openAiSummaryConsent: openAiGrant }, openAiGrant, moduleApiGrant],
  ['ModuleAPI', { moduleApiSummaryConsent: moduleApiGrant }, moduleApiGrant, openAiGrant],
] as const)(
  'keeps %s grants on-device and sends only the shared fields',
  async (_provider, input, grant, otherGrant) => {
    const context = { ...grant, enabled: true };
    localStorage.setItem(
      legacyKey,
      JSON.stringify({ version: 1, automationRevision: revision, ...granted, ...input }),
    );
    fetchMock
      .mockResolvedValueOnce(json(saved))
      .mockResolvedValueOnce(json(saved))
      .mockResolvedValueOnce(json(saved));
    stop = startReportPreferencesSync();
    await ready();
    expect(readReportPreferences()).toEqual({ ...granted, revision, authorized: true });
    expect(allowSummaryAutomation(readReportPreferences(), context)).toBe(false);

    expect(await persistReportPreferences({ ...granted, ...input })).toBe(true);
    expect(fetchMock.mock.calls[1]).toEqual([
      endpoint,
      expect.objectContaining({
        method: 'PUT',
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json' },
      }),
    ]);
    expect(JSON.parse(String(fetchMock.mock.calls[1][1].body))).toEqual(saved);
    expect(JSON.parse(localStorage.getItem(deviceKey)!)).toEqual(input);
    const accepted = readReportPreferences();
    expect(allowSummaryAutomation(accepted, context)).toBe(true);
    expect(allowSummaryAutomation(accepted, { ...otherGrant, enabled: true })).toBe(false);

    stop();
    stop = startReportPreferencesSync();
    await ready();
    expect(reportPreferencesCurrent(accepted, 'summary')).toBe(false);
    expect(allowSummaryAutomation(readReportPreferences(), context)).toBe(true);
    localStorage.removeItem(deviceKey); // Same server record in a browser without the device grant.
    expect(readReportPreferences()).toEqual({ ...granted, revision, authorized: true });
    expect(allowSummaryAutomation(readReportPreferences(), context)).toBe(false);
  },
);

it.each([
  () => json({}, 503),
  () => json({ ...saved, subject: 'owner-b' }),
  () => json(absent),
  () => json(saved),
])('rejects failed or mismatched PUTs and revokes the previous in-memory authority', async (response) => {
  fetchMock.mockResolvedValueOnce(json(saved)).mockResolvedValueOnce(response());
  stop = startReportPreferencesSync();
  await ready();
  const previous = readReportPreferences();
  const write = persistReportPreferences(off);
  expect(readReportPreferences()).toEqual(defaults);
  expect(reportPreferencesCurrent(previous, 'summary')).toBe(false);
  expect(await write).toBe(false);
  expect(readReportPreferences()).toEqual(defaults);
  expect(readReportPreferencesSyncStatus()).toBe('error');
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it('removes the device grant on an acknowledged opt-out, but never during hydration', async () => {
  localStorage.setItem(deviceKey, JSON.stringify({ openAiSummaryConsent: openAiGrant }));
  fetchMock.mockResolvedValueOnce(json(saved)).mockResolvedValueOnce(json({ ...saved, ...off }));
  stop = startReportPreferencesSync();
  await ready();
  expect(readReportPreferences().openAiSummaryConsent).toEqual(openAiGrant);
  expect(await persistReportPreferences(off)).toBe(true);
  expect(localStorage.getItem(deviceKey)).toBeNull();
  expect(readReportPreferences()).toEqual({ ...off, authorized: true, revision });
});

it('never applies an in-memory paid grant if device storage fails after PUT', async () => {
  fetchMock.mockResolvedValueOnce(json(absent)).mockResolvedValueOnce(json(saved));
  stop = startReportPreferencesSync();
  await ready();
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('Unavailable');
  });
  expect(await persistReportPreferences({ ...granted, openAiSummaryConsent: openAiGrant })).toBe(false);
  expect(readReportPreferencesSyncStatus()).toBe('error');
  expect(readReportPreferences()).toEqual(defaults);
});

function RoutesProbe() {
  const navigate = useNavigate();
  const preferences = useReportPreferences();

  return (
    <>
      <output>{preferences.language}</output>
      <button type="button" onClick={() => navigate('/demo/scans/note')}>
        Demo
      </button>
      <button type="button" onClick={() => navigate('/scans/new')}>
        New
      </button>
      <button type="button" onClick={() => navigate('/scans/report')}>
        Report
      </button>
      <button type="button" onClick={() => navigate('/account')}>
        Account
      </button>
    </>
  );
}

function renderApp(children: ReactNode) {
  const router = createMemoryRouter([{ path: '*', element: <AppProviders>{children}</AppProviders> }], {
    initialEntries: [window.location.pathname],
  });
  render(<RouterProvider router={router} />);
}

it('bootstraps account/report reads only for a confirmed owner, without a mount mutation', async () => {
  window.history.replaceState(null, '', '/demo/scans/note');
  fetchMock.mockResolvedValueOnce(json(saved));
  renderApp(<RoutesProbe />);
  expect(fetchMock).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'New' }));
  expect(fetchMock).not.toHaveBeenCalled();
  act(() => login(null));
  fireEvent.click(screen.getByRole('button', { name: 'Report' }));
  expect(fetchMock).not.toHaveBeenCalled();
  act(() => login(owner));
  await screen.findByText('ru');
  fireEvent.click(screen.getByRole('button', { name: 'Account' }));
  expect(fetchMock.mock.calls.map(([, options]) => options.method)).toEqual(['GET']);
  fireEvent.click(screen.getByRole('button', { name: 'Demo' }));
  expect(readReportPreferences()).toEqual(defaults);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

const status = {
  scanId: 'report',
  digest: `sha256:${'a'.repeat(64)}`,
  platform: 'linux/amd64',
  state: 'completed',
  checks: ['secret'],
  perCheck: {},
} satisfies ScanStatus;
const summaryContext: SummaryContext = {
  scanId: status.scanId,
  digest: status.digest,
  platform: 'linux/amd64',
  reportVersion: 'b'.repeat(64),
  enabled: true,
  policyVersion: 'c'.repeat(64),
  disclosure: {
    provider: 'OpenRouter',
    model: 'dots-studio/dots-3-note-preview:free',
    providers: ['atlas-cloud/fp8'],
    region: 'global',
    retention: 'no-training',
    operatorApprovedRouting: true,
    providerComplianceNotProvenByDeclaration: true,
    requestBudgetUsd: 0,
    freeOnly: true,
    maxPrice: { prompt: 0, completion: 0, request: 0 },
    data: openAiGrant.disclosure.data,
  },
};

function RoutedSummaryPanel({ client }: { client: SummaryClient }) {
  const location = useLocation();

  return (
    <ScanSummaryPanel
      client={client}
      status={status}
      transport={{} as ScanTransport}
      reportLocation={location}
    />
  );
}

it('never starts summary automation when the production preferences read fails', async () => {
  window.history.replaceState(null, '', '/scans/report');
  localStorage.setItem(legacyKey, JSON.stringify({ version: 1, automationRevision: revision, ...granted }));
  fetchMock.mockResolvedValueOnce(json({}, 503));
  const summary = vi.fn<SummaryClient['summary']>();
  const client: SummaryClient = { current: () => true, context: async () => summaryContext, summary };
  renderApp(<RoutedSummaryPanel client={client} />);
  await waitFor(() => expect(readReportPreferencesSyncStatus()).toBe('error'));
  const optIn = screen.getByRole('button', { name: 'Включить авторазбор' });
  expect(optIn).toBeDisabled();
  fireEvent.click(optIn);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(summary).not.toHaveBeenCalled();
});

it.each([false, true])(
  'hands off opt-in focus only if it has not moved during PUT (moved=%s)',
  async (moved) => {
    window.history.replaceState(null, '', '/scans/report');
    const get = deferred<Response>();
    const put = deferred<Response>();
    const pendingContext = deferred<SummaryContext>();
    const summary = vi.fn<SummaryClient['summary']>();
    const client: SummaryClient = {
      current: () => true,
      context: async () => (readReportPreferences().autoSummary ? pendingContext.promise : summaryContext),
      summary,
    };
    fetchMock.mockReturnValueOnce(get.promise).mockReturnValueOnce(put.promise);
    renderApp(
      <>
        <button type="button">Outside summary</button>
        <RoutedSummaryPanel client={client} />
      </>,
    );
    const user = userEvent.setup();
    const optInButton = { name: 'Включить авторазбор' };
    // The summary must load its disclosure before it can show the disabled opt-in.
    expect(await screen.findByRole('button', optInButton)).toBeDisabled();
    expect(fetchMock.mock.calls.map(([, options]) => options.method)).toEqual(['GET']);
    expect(summary).not.toHaveBeenCalled();

    get.resolve(json({ ...saved, autoSummary: false }));
    const optIn = await waitFor(() => {
      const button = screen.getByRole('button', optInButton);
      expect(button).toBeEnabled();

      return button;
    });
    optIn.focus();
    expect(optIn).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(readReportPreferencesSyncStatus()).toBe('saving');
    expect(readReportPreferences()).toEqual(defaults);
    expect(summary).not.toHaveBeenCalled();

    const outside = screen.getByRole('button', { name: 'Outside summary' });

    if (moved) {
      outside.focus();
      expect(outside).toHaveFocus();
    }

    await act(async () => put.resolve(json(saved)));
    expect(readReportPreferences()).toEqual({ ...granted, revision, authorized: true });
    const cancelLookup = await screen.findByRole('button', { name: 'Отменить поиск' });
    await waitFor(() => expect(moved ? outside : cancelLookup).toHaveFocus());
    expect(fetchMock.mock.calls.map(([, options]) => options.method)).toEqual(['GET', 'PUT']);
    expect(summary).not.toHaveBeenCalled();
  },
);
