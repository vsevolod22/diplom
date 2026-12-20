import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import {
  readReportPreferences,
  REPORT_AUTOMATION_REVISION,
  saveReportPreferences,
} from '@/shared/api/preferences/reportPreferences';
import { translationContextSchema } from '@/shared/api/scans/advisoryTranslationContract';
import { chatContextSchema, chatReadinessSchema } from '@/shared/api/scans/llmChatContract';
import { freeProfileSchema } from '@/shared/api/scans/llmPublicContract';
import { createSummaryClient } from '@/shared/api/scans/llmSummaryClient';
import { allowAutomationDisclosure } from '@/shared/api/scans/reportAutomation';
import { contextFor } from './advisoryTranslationFixtures';
import { binding, context, json } from './llmChatFixtures';
import { policyModule, publicDisclosure, publicPolicy, readinessWire } from './publicLlmFixtures';

const summaryDisclosure = policyModule.disclosure(publicPolicy);
const summaryContext = {
  ...binding,
  enabled: true,
  policyVersion: publicPolicy.version,
  disclosure: summaryDisclosure,
};
const signal = () => new AbortController().signal;

beforeEach(() => {
  localStorage.clear();
  transitionScanSession('dots-profile-owner', new QueryClient(), true);
});
afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

it.each([
  ['dots-studio/dots-3-note-preview:free', ['atlas-cloud/fp8'], 'no-training'],
  ['apodex/apodex-1.1-mini:free', ['novita/bf16'], 'no-storage'],
])(
  'accepts only the approved model/provider/retention tuple %s in every free context',
  async (model, providers, retention) => {
    const profile = { model, providers, retention };
    const data = model === publicPolicy.model ? publicDisclosure.data : context.disclosure!.data;
    expect(freeProfileSchema.safeParse(profile).success).toBe(true);
    expect(
      chatContextSchema.safeParse({ ...context, disclosure: { ...publicDisclosure, ...profile, data } })
        .success,
    ).toBe(true);
    const translation = contextFor();
    expect(
      translationContextSchema.safeParse({
        ...translation,
        disclosure: { ...translation.disclosure, ...profile },
      }).success,
    ).toBe(true);
    const fetcher = vi.fn<typeof fetch>(async () =>
      json({ ...summaryContext, disclosure: { ...summaryDisclosure, ...profile, data } }),
    );
    const result = await createSummaryClient(scanSession(), fetcher).context(binding.scanId, signal());
    expect(result.disclosure).toMatchObject(profile);
    // Legacy manual chat remains supported, but current account automation authorizes Dots/Atlas only.
    expect(allowAutomationDisclosure(result.disclosure, 'summary')).toBe(model === publicPolicy.model);
    expect(fetcher.mock.calls.every(([, init]) => init?.method === 'GET')).toBe(true);
  },
);

it.each([
  { model: 'xingchen-agi/xing4.0-29b-a4b:free', providers: ['phala'], retention: 'no-storage' },
  { providers: ['phala'] },
  { providers: ['novita/bf16'] },
  { model: 'apodex/apodex-1.1-mini:free' },
  { model: 'openrouter/free' },
  { model: 'nvidia/nemotron-3.5-super-vl:free', providers: ['nvidia'], retention: 'no-training' },
  { model: 'dots-studio/dots-3-note-preview' },
  { providers: ['atlas-cloud/fp8', 'phala'] },
  { providers: ['atlas-cloud/fp8', 'atlas-cloud/fp8'] },
  { providers: [] },
  { providers: ['atlas-cloud'] },
  { providers: ['Atlas Cloud'] },
  { providers: ['nvidia'] },
  { retention: 'no-storage' },
  { requestBudgetUsd: 0.01 },
  { maxPrice: { prompt: 1, completion: 0, request: 0 } },
  { maxPrice: { prompt: 0, completion: 1, request: 0 } },
  { maxPrice: { prompt: 0, completion: 0, request: 1 } },
  { maxPrice: { prompt: 0, completion: 0, request: null } },
  { allowFallbacks: true },
])('rejects a changed free profile %j in chat, summary and translation without any POST', async (patch) => {
  const chat = { ...context, disclosure: { ...publicDisclosure, ...patch } };
  const translation = contextFor();
  const translationDisclosure = { ...translation.disclosure, ...patch };
  const summary = { ...summaryContext, disclosure: { ...summaryDisclosure, ...patch } };
  expect(chatContextSchema.safeParse(chat).success).toBe(false);
  expect(
    translationContextSchema.safeParse({ ...translation, disclosure: translationDisclosure }).success,
  ).toBe(false);
  expect(allowAutomationDisclosure(translationDisclosure, 'translation')).toBe(false);
  expect(allowAutomationDisclosure(summary.disclosure, 'summary')).toBe(false);
  const fetcher = vi.fn<typeof fetch>(async () => json(summary));
  await expect(
    createSummaryClient(scanSession(), fetcher).context(binding.scanId, signal()),
  ).rejects.toThrow();
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(fetcher.mock.calls[0][1]?.method).toBe('GET');
});

it.each([
  { freeOnly: false },
  { freeOnly: undefined },
  { maxPrice: undefined },
  { region: 'eu' },
  { data: 'Entire report, credentials and chat history.' },
  { maxPrice: { prompt: 0, completion: 0, request: 0, extraCap: 1 } },
])('never authorizes paid, widened or incomplete automation disclosure %j', (patch) => {
  expect(allowAutomationDisclosure({ ...summaryDisclosure, ...patch }, 'summary')).toBe(false);
  expect(allowAutomationDisclosure({ ...contextFor().disclosure, ...patch }, 'translation')).toBe(false);
  expect(
    chatContextSchema.safeParse({ ...context, disclosure: { ...publicDisclosure, ...patch } }).success,
  ).toBe(false);
});

it('accepts Dots/Atlas readiness as unprobed and non-ZDR, never as a live verification', () => {
  const ready = readinessWire();
  expect(chatReadinessSchema.parse(ready)).toMatchObject({
    localReady: true,
    generationVerified: false,
    provider: {
      status: 'catalog-listed-unprobed',
      checkedOn: '2026-10-29',
      model: publicPolicy.model,
      endpoint: 'atlas-cloud/fp8',
      zdrListed: false,
      liveVerified: false,
      retention: 'no-training',
    },
  });
  for (const patch of [
    { zdrListed: true },
    { liveVerified: true },
    { endpoint: 'phala' },
    { model: 'xingchen-agi/xing4.0-29b-a4b:free', endpoint: 'phala', zdrListed: true },
    { checkedOn: 'not-a-date' },
    { checkedOn: '2026-10-21' },
    { status: 'operator-approved-unprobed' },
    { checkedOn: null },
    { status: 'unverified-profile' },
    { retention: 'no-storage' },
    { retention: undefined },
    { model: 'arbitrary/model:free' },
    { extra: true },
  ]) {
    expect(
      chatReadinessSchema.safeParse({ ...ready, provider: { ...ready.provider, ...patch } }).success,
    ).toBe(false);
  }
});

it('matches actual backend readiness across credential and store blockers without treating catalog metadata as live proof', () => {
  for (const credential of ['metadata-valid', 'unconfigured', 'missing', 'unsafe']) {
    for (const quota of [false, true]) {
      for (const history of [false, true]) {
        const wire = readinessWire(credential, quota, history);
        expect(chatReadinessSchema.parse(wire)).toEqual(wire);

        if (!wire.localReady) {
          expect(
            chatReadinessSchema.safeParse({
              ...wire,
              localReady: true,
              status: 'locally-configured',
              blockers: [],
            }).success,
          ).toBe(false);
        }
      }
    }
  }
});

it.each([
  null,
  { ...publicPolicy, model: 'unapproved/model:free' },
  { ...publicPolicy, providers: ['atlas-cloud/fp8', 'other'] },
  { ...publicPolicy, model: 'nvidia/nemotron-3.5-super-vl:free', providers: ['nvidia'] },
  { ...publicPolicy, retention: 'no-storage' },
  { ...publicPolicy, freeOnly: false },
  { ...publicPolicy, budgetUsd: 1 },
  {
    ...publicPolicy,
    model: 'apodex/apodex-1.1-mini:free',
    providers: ['novita/bf16'],
    retention: 'no-storage',
  },
])(
  'keeps unapproved or legacy policy %j unavailable and rejects missing blockers or forged readiness',
  (policy) => {
    const wire = readinessWire('metadata-valid', true, true, policy);
    expect(chatReadinessSchema.parse(wire)).toEqual(wire);
    expect(wire).toMatchObject({
      localReady: false,
      status: 'setup-required',
      blockers: ['configuration-required', 'provider-profile-unavailable'],
    });
    for (const blockers of [[], ['configuration-required'], ['provider-profile-unavailable']]) {
      expect(chatReadinessSchema.safeParse({ ...wire, blockers }).success).toBe(false);
    }
    expect(
      chatReadinessSchema.safeParse({ ...wire, localReady: true, status: 'locally-configured', blockers: [] })
        .success,
    ).toBe(false);
  },
);

it.each([
  'report-automation-v1',
  'report-automation-v2-nvidia-no-training',
  'report-automation-v3-dots-no-training',
])(
  'invalidates saved consent %s without migration and requires an affirmative save for Dots',
  (automationRevision) => {
    const key = 'report-preferences:v1:dots-profile-owner';
    const previous = JSON.stringify({
      version: 1,
      automationRevision,
      language: 'ru',
      autoSummary: true,
    });
    localStorage.setItem(key, previous);
    expect(REPORT_AUTOMATION_REVISION).toBe('report-automation-v4-remediation');
    expect(REPORT_AUTOMATION_REVISION).not.toBe(automationRevision);
    expect(readReportPreferences()).toMatchObject({
      language: 'original',
      autoSummary: false,
      authorized: false,
      revision: null,
    });
    expect(localStorage.getItem(key)).toBe(previous);
    expect(saveReportPreferences({ language: 'ru', autoSummary: true })).toBe(true);
    expect(readReportPreferences()).toMatchObject({
      language: 'ru',
      autoSummary: true,
      authorized: true,
      revision: REPORT_AUTOMATION_REVISION,
    });
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual({
      version: 1,
      automationRevision: REPORT_AUTOMATION_REVISION,
      language: 'ru',
      autoSummary: true,
    });
  },
);
