import '@testing-library/jest-dom/vitest';
import { webcrypto } from 'node:crypto';
import { QueryClient } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  AdvisoryTranslationPanel,
  AdvisoryTranslationScope,
} from '@/features/advisory-translation/ui/AdvisoryTranslationPanel/AdvisoryTranslationPanel';
import { ScanSummaryPanel } from '@/features/report-summary';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import {
  readReportPreferences,
  readReportPreferencesSyncStatus,
  REPORT_AUTOMATION_REVISION,
  startReportPreferencesSync,
} from '@/shared/api/preferences/reportPreferences';
import { createAdvisoryTranslationClient } from '@/shared/api/scans/advisoryTranslationClient';
import type { SummaryClient } from '@/shared/api/scans/llmSummaryClient';
import type { ScanTransport } from '@/shared/api/scans/scanTransport';
import { finding, status, translationApi } from './advisoryTranslationFixtures';
import { findErrorToast, mountAiToasts } from './aiToasts';
import { binding } from './llmChatFixtures';
import { policyModule, publicPolicy } from './publicLlmFixtures';

const query = new QueryClient();
const settings = {
  subject: 'reader',
  language: 'ru',
  autoSummary: false,
  revision: REPORT_AUTOMATION_REVISION,
};
const json = (body: object) => new Response(JSON.stringify(body));
const read = vi.fn<typeof fetch>();
let stop: () => void;

beforeEach(() => {
  mountAiToasts();
  vi.stubGlobal('crypto', webcrypto);
  vi.stubGlobal('fetch', read.mockReset());
  transitionScanSession(settings.subject, query, true);
});
afterEach(() => {
  cleanup();
  stop();
  transitionScanSession(null, query, true);
  vi.unstubAllGlobals();
});

it.each([true, false])(
  'honors remote language revocation before translation (tab returned: %s)',
  async (returned) => {
    read
      .mockResolvedValueOnce(json(settings))
      .mockResolvedValueOnce(json({ ...settings, language: 'original' }));
    stop = startReportPreferencesSync();
    await waitFor(() => expect(readReportPreferences().language).toBe('ru'));
    const api = translationApi();
    const client = createAdvisoryTranslationClient(scanSession(), api.fetcher);
    const view = render(<AdvisoryTranslationScope status={status}>{null}</AdvisoryTranslationScope>);

    if (returned) {
      fireEvent(document, new Event('visibilitychange'));
      await waitFor(() => expect(readReportPreferences().language).toBe('original'));
    }

    view.rerender(
      <AdvisoryTranslationScope status={status}>
        <AdvisoryTranslationPanel
          findingId={finding.findingId}
          vulnerabilityId={finding.cveId}
          assessmentIndex={0}
          assessment={finding.advisory!.assessments[0]}
          client={client}
        />
      </AdvisoryTranslationScope>,
    );
    expect(await screen.findByText('настройках аккаунта')).toBeVisible();
    expect(readReportPreferences().language).toBe('original');
    expect(api.requests.filter(({ init }) => init.method === 'POST')).toHaveLength(0);
    expect(read.mock.calls.map(([, init]) => init?.method)).toEqual(['GET', 'GET']);
  },
);

it('does not send a translation when the account language cannot be verified', async () => {
  read.mockResolvedValueOnce(json(settings)).mockRejectedValueOnce(new Error());
  stop = startReportPreferencesSync();
  await waitFor(() => expect(readReportPreferences().language).toBe('ru'));
  const api = translationApi();
  render(
    <AdvisoryTranslationScope status={status}>
      <AdvisoryTranslationPanel
        findingId={finding.findingId}
        vulnerabilityId={finding.cveId}
        assessmentIndex={0}
        assessment={finding.advisory!.assessments[0]}
        client={createAdvisoryTranslationClient(scanSession(), api.fetcher)}
      />
    </AdvisoryTranslationScope>,
  );
  await findErrorToast('Не удалось проверить настройки перевода.');
  expect(api.requests.filter(({ init }) => init.method === 'POST')).toHaveLength(0);
  expect(screen.getByRole('button', { name: 'Перевести' })).toBeEnabled();
});

it.each(['retry', 'tab return'])(
  'keeps a preferences %s read-only when automation is enabled remotely',
  async (mode) => {
    if (mode === 'retry') {
      read.mockRejectedValueOnce(new Error());
    } else {
      read.mockResolvedValueOnce(json(settings));
    }

    read.mockResolvedValueOnce(json({ ...settings, language: 'original', autoSummary: true }));
    stop = startReportPreferencesSync();
    await waitFor(() => expect(readReportPreferencesSyncStatus()).toBe(mode === 'retry' ? 'error' : 'ready'));
    const client: SummaryClient = {
      current: () => true,
      context: async () => ({
        ...binding,
        enabled: true,
        policyVersion: publicPolicy.version,
        disclosure: policyModule.disclosure(publicPolicy),
        summaryResultRead: true,
      }),
      existing: vi.fn().mockResolvedValue(null),
      summary: vi.fn(),
    };
    render(
      <AdvisoryTranslationScope status={status}>
        <ScanSummaryPanel status={status} client={client} transport={{} as ScanTransport} />
      </AdvisoryTranslationScope>,
    );

    if (mode === 'retry') {
      await findErrorToast('Не удалось загрузить настройки отчётов.');
      expect(screen.queryByText(/Авторазбор выключен/)).toBeNull();
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Загрузить настройки' })));
    } else {
      await screen.findByText(/Авторазбор выключен/);
      fireEvent(document, new Event('visibilitychange'));
    }

    expect(await screen.findByRole('button', { name: 'Создать ИИ-разбор' })).toBeEnabled();
    expect(readReportPreferences().autoSummary).toBe(true);
    expect(client.summary).not.toHaveBeenCalled();
    expect(read.mock.calls.map(([, init]) => init?.method)).toEqual(['GET', 'GET']);
  },
);
