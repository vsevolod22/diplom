import '@testing-library/jest-dom/vitest';
import { webcrypto } from 'node:crypto';
import { QueryClient } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AdvisoryTranslationPanel, AdvisoryTranslationScope } from '@/features/advisory-translation';
import { ScanSummaryPanel } from '@/features/report-summary';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { readReportPreferences, saveReportPreferences } from '@/shared/api/preferences/reportPreferences';
import { createAdvisoryTranslationClient } from '@/shared/api/scans/advisoryTranslationClient';
import { translationReadinessSchema } from '@/shared/api/scans/advisoryTranslationContract';
import { createSummaryClient, type SummaryContext } from '@/shared/api/scans/llmSummaryClient';
import { OPENAI_MODEL, OPENAI_COST_BASIS } from '@/shared/api/scans/llmPublicContract';
import { finding, status, translationApi, translationReadinessWire } from './advisoryTranslationFixtures';
import { binding, json, sourceTransport } from './llmChatFixtures';
import { findErrorToast, mountAiToasts } from './aiToasts';
import { readinessWire } from './publicLlmFixtures';

const root = `/api/v1/browser/scans/${binding.scanId}/llm`;
const dedicated = `${root}/translation/readiness`;
const missingKeyNotice = 'Перевод недоступен';
const paidSummary: SummaryContext = {
  ...binding,
  enabled: true,
  policyVersion: 'c'.repeat(64),
  summaryResultRead: false,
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
};
const openAiSummaryReadiness = {
  ...binding,
  status: 'locally-configured',
  localReady: true,
  blockers: [],
  credential: 'environment-valid',
  quota: 'available',
  history: 'available',
  accounting: 'configured',
  provider: { name: 'OpenAI', model: OPENAI_MODEL, status: 'configured-unprobed', liveVerified: false },
  generationVerified: false,
  requiresConsent: true,
  acceptsCredentials: false,
  setupAction: 'operator-server-environment-configuration',
};
function panel(client: ReturnType<typeof createAdvisoryTranslationClient>) {
  return (
    <AdvisoryTranslationScope status={status}>
      <AdvisoryTranslationPanel
        findingId={finding.findingId}
        vulnerabilityId={finding.cveId}
        assessmentIndex={0}
        assessment={finding.advisory!.assessments[0]}
        client={client}
      />
    </AdvisoryTranslationScope>
  );
}

beforeEach(() => {
  mountAiToasts();
  vi.stubGlobal('crypto', webcrypto);
  localStorage.clear();
  sessionStorage.clear();
  transitionScanSession('translation-readiness-owner', new QueryClient(), true);
  saveReportPreferences({ language: 'ru', autoSummary: false });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('real translation client GETs only the dedicated route with exact actual backend DTO and no POST', async () => {
  const api = translationApi();
  const ready = await createAdvisoryTranslationClient(scanSession(), api.fetcher).readiness(
    binding.scanId,
    new AbortController().signal,
  );
  expect(ready).toEqual(translationReadinessWire());
  expect(ready).toMatchObject({
    operation: 'translation',
    provider: { name: 'OpenRouter' },
    history: 'unavailable',
    localReady: true,
    blockers: [],
    generationVerified: false,
  });
  expect(api.requests).toHaveLength(1);
  expect(api.requests[0]).toMatchObject({
    path: dedicated,
    init: { method: 'GET', credentials: 'same-origin', cache: 'no-store', redirect: 'error' },
  });
  expect(api.requests[0].init.body).toBeUndefined();
});

it('capped OpenAI summary selected alongside OpenRouter translation uses dedicated readiness and translates successfully', async () => {
  const api = translationApi();
  const summaryReads: string[] = [];
  const fetcher = vi.fn<typeof fetch>(async (input, init) => {
    if (String(input) === `${root}/context` && init?.method === 'GET') {
      summaryReads.push(String(input));

      return json(paidSummary);
    }

    return api.fetcher(input, init);
  });
  vi.stubGlobal('fetch', fetcher);
  const context = await createSummaryClient(scanSession(), fetcher).context(
    binding.scanId,
    new AbortController().signal,
  );
  expect(context.disclosure).toMatchObject({ provider: 'OpenAI', monetaryLimit: 'capped' });
  const original = JSON.stringify(finding);
  render(
    <>
      <ScanSummaryPanel status={status} transport={sourceTransport()} />
      {panel(createAdvisoryTranslationClient(scanSession(), fetcher))}
    </>,
  );
  expect(await screen.findByRole('button', { name: 'Включить авторазбор OpenAI' })).toBeVisible();
  expect(await screen.findByText('Пакет содержит уязвимость.')).toBeVisible();
  expect(summaryReads.length).toBeGreaterThanOrEqual(2);
  const reads = api.requests.filter((request) => request.path.endsWith('/readiness'));
  expect(reads.length).toBeGreaterThanOrEqual(2);
  expect(reads.every((request) => request.path === dedicated && request.init.method === 'GET')).toBe(true);
  expect(api.requests.filter((request) => request.init.method === 'POST')).toHaveLength(1);
  expect(api.requests.find((request) => request.init.method === 'POST')!.path).toBe(`${root}/translation`);
  expect(fetcher.mock.calls.some(([path]) => String(path) === `${root}/readiness`)).toBe(false);
  expect(readReportPreferences().openAiSummaryConsent).toBeUndefined();
  expect(JSON.stringify(finding)).toBe(original);
});

it.each(['OpenAI summary', 'legacy OpenRouter summary'] as const)(
  '%s readiness substituted on dedicated route is rejected, never translation authority',
  async (kind) => {
    const api = translationApi();
    const wire = kind === 'OpenAI summary' ? openAiSummaryReadiness : readinessWire();
    expect(translationReadinessSchema.safeParse(wire).success).toBe(false);
    const calls: Array<{ path: string; method: string }> = [];
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      const path = String(input);
      calls.push({ path, method: init?.method ?? 'GET' });

      return path === dedicated ? json(wire) : api.fetcher(input, init);
    });
    const client = createAdvisoryTranslationClient(scanSession(), fetcher);
    await expect(client.readiness(binding.scanId, new AbortController().signal)).rejects.toMatchObject({
      code: 'INVALID',
    });
    render(panel(client));
    expect(await findErrorToast()).toHaveTextContent('Не удалось проверить условия перевода.');
    expect(screen.queryByText('Пакет содержит уязвимость.')).toBeNull();
    expect(calls.every((call) => call.method === 'GET')).toBe(true);
    expect(calls.some((call) => call.path === `${root}/readiness`)).toBe(false);
  },
);

it('a previously deployed incompatible-quota response shows one fallback and sends no POST', async () => {
  const api = translationApi();
  api.ready = {
    ...translationReadinessWire(),
    localReady: false,
    status: 'setup-required',
    blockers: ['quota-policy-incompatible'],
  };
  expect(translationReadinessSchema.parse(api.ready)).toMatchObject({
    operation: 'translation',
    quota: 'available',
    history: 'unavailable',
    localReady: false,
    status: 'setup-required',
    blockers: ['quota-policy-incompatible'],
    provider: { name: 'OpenRouter' },
  });
  render(panel(createAdvisoryTranslationClient(scanSession(), api.fetcher)));
  const translation = within(screen.getByRole('region', { name: /^Перевод / }));
  expect(
    await translation.findByText('Перевод недоступен', {
      selector: '[role="status"]',
    }),
  ).toBeVisible();
  expect(translation.getAllByRole('status')).toHaveLength(1);
  expect(screen.queryByRole('button', { name: /^Перевести$/ })).toBeNull();
  fireEvent.focus(window);
  fireEvent(window, new Event('online'));
  await act(async () => {});
  expect(api.requests.filter((request) => request.init.method === 'POST')).toHaveLength(0);
  expect(screen.queryByText('Пакет содержит уязвимость.')).toBeNull();
});

it.each([
  ['missing key', translationReadinessWire('missing')],
  ['unavailable quota', translationReadinessWire('metadata-valid', false)],
] as const)(
  'readiness refresh with %s keeps the displayed translation without generating again',
  async (_, readiness) => {
    const api = translationApi();
    render(panel(createAdvisoryTranslationClient(scanSession(), api.fetcher)));
    await screen.findByText('Пакет содержит уязвимость.');
    const requestCount = api.requests.length;

    api.ready = readiness;
    fireEvent.click(screen.getByText('Условия перевода · $0', { selector: 'summary' }));
    fireEvent.click(screen.getByRole('button', { name: 'Обновить условия перевода' }));

    const region = screen.getByRole('region', { name: /^Перевод / });
    await waitFor(() => expect(region).toHaveAttribute('aria-busy', 'false'));
    const translation = within(region);
    expect(translation.queryByText(missingKeyNotice)).toBeNull();
    expect(translation.queryAllByRole('status')).toHaveLength(0);
    expect(translation.queryByText('Условия перевода · $0')).toBeNull();
    expect(translation.getByRole('button', { name: 'Обновить условия перевода' })).toBeEnabled();
    expect(screen.getByText('Пакет содержит уязвимость.')).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Перевести$/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Оригинал' }));
    expect(screen.queryByText('Пакет содержит уязвимость.')).not.toBeInTheDocument();
    expect(translation.queryByText(missingKeyNotice)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Перевод' }));
    expect(screen.getByText('Пакет содержит уязвимость.')).toBeVisible();
    expect(api.requests.slice(requestCount).map(({ init }) => init.method)).toEqual(['GET', 'GET']);
    expect(api.requests.slice(requestCount).filter(({ path }) => path === dedicated)).toHaveLength(1);
    expect(api.requests.filter(({ init }) => init.method === 'POST')).toHaveLength(1);
  },
);

it.each(['changed policy', 'unverified profile'] as const)(
  'readiness refresh with %s drops the old translation without generating again',
  async (change) => {
    const api = translationApi();
    render(panel(createAdvisoryTranslationClient(scanSession(), api.fetcher)));
    await screen.findByText('Пакет содержит уязвимость.');

    if (change === 'changed policy') {
      api.context = { ...api.context, policyVersion: 'f'.repeat(64) };
      api.ready = translationReadinessWire('missing');
    } else {
      api.ready = translationReadinessWire('metadata-valid', true, true, null);
    }

    fireEvent.click(screen.getByText('Условия перевода · $0', { selector: 'summary' }));
    fireEvent.click(screen.getByRole('button', { name: 'Обновить условия перевода' }));

    if (change === 'changed policy') {
      expect(await screen.findByText(missingKeyNotice, { selector: '[role="status"]' })).toBeVisible();
    } else {
      expect(await findErrorToast()).toHaveTextContent('Отчёт, источник или условия изменились.');
    }

    expect(screen.queryByText('Пакет содержит уязвимость.')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Оригинал' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Перевод' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Перевести' })).not.toBeInTheDocument();
    expect(api.requests.filter(({ init }) => init.method === 'POST')).toHaveLength(1);
  },
);

it.each(['available', 'unavailable'] as const)(
  'history=%s is informational only: translation succeeds with actual config/key/quota dependencies',
  async (history) => {
    const api = translationApi();
    api.ready = { ...translationReadinessWire(), history };
    expect(translationReadinessSchema.parse(api.ready)).toMatchObject({
      history,
      localReady: true,
      blockers: [],
    });
    render(panel(createAdvisoryTranslationClient(scanSession(), api.fetcher)));
    expect(await screen.findByText('Пакет содержит уязвимость.')).toBeVisible();
    expect(api.requests.filter((request) => request.init.method === 'POST')).toHaveLength(1);
    expect(api.requests.some((request) => /\/history(?:\/|$)/.test(request.path))).toBe(false);
  },
);

it.each([
  { operation: undefined },
  { operation: 'summary' },
  { provider: openAiSummaryReadiness.provider },
  { blockers: ['history-store-unavailable'], localReady: false, status: 'setup-required' },
  { blockers: ['quota-policy-incompatible'], localReady: true, status: 'locally-configured' },
  { credential: 'missing', blockers: [] },
  { quota: 'unavailable', blockers: [] },
  { generationVerified: true },
  { key: 'forbidden metadata' },
])('strict dedicated readiness rejects malformed/false authority %j without POST', async (change) => {
  const raw = { ...translationReadinessWire(), ...change };
  expect(translationReadinessSchema.safeParse(raw).success).toBe(false);
  const fetcher = vi.fn<typeof fetch>(async (input) => {
    expect(String(input)).toBe(dedicated);

    return json(raw);
  });
  await expect(
    createAdvisoryTranslationClient(scanSession(), fetcher).readiness(
      binding.scanId,
      new AbortController().signal,
    ),
  ).rejects.toMatchObject({ code: 'INVALID' });
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(fetcher.mock.calls[0][1]?.method).toBe('GET');
});
