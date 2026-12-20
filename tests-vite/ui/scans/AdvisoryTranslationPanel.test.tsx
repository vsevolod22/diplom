import '@testing-library/jest-dom/vitest';
import { webcrypto } from 'node:crypto';
import { StrictMode } from 'react';
import { QueryClient } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  AdvisoryTranslationPanel,
  AdvisoryTranslationScope,
} from '@/features/advisory-translation/ui/AdvisoryTranslationPanel/AdvisoryTranslationPanel';
import { ReportPreferencesPanel } from '@/features/auth/ui/ReportPreferencesPanel/ReportPreferencesPanel';
import { VulnAdvisoryCard } from '@/features/scans/report/advisory';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import {
  readReportPreferences,
  REPORT_AUTOMATION_REVISION,
  saveReportPreferences,
} from '@/shared/api/preferences/reportPreferences';
import { createAdvisoryTranslationClient } from '@/shared/api/scans/advisoryTranslationClient';
import {
  translationReadinessSchema,
  type TranslationContext,
} from '@/shared/api/scans/advisoryTranslationContract';
import type { VulnFinding } from '@/shared/api/scans/scanTransport';
import { reportAutomationKey, runReportAutomation } from '@/shared/api/scans/reportAutomation';
import {
  finding,
  replyFor,
  status,
  translationApi,
  translationReadinessWire,
} from './advisoryTranslationFixtures';
import { json } from './llmChatFixtures';
import { findErrorToast, getErrorToast, getErrorToasts, mountAiToasts, queryErrorToast } from './aiToasts';

beforeEach(() => {
  mountAiToasts();
  vi.stubGlobal('crypto', webcrypto);
  localStorage.clear();
  sessionStorage.clear();
  transitionScanSession('alice', new QueryClient(), true);
  saveReportPreferences({ language: 'ru', autoSummary: false });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const posts = (api: ReturnType<typeof translationApi>) =>
  api.requests.filter((r) => r.init.method === 'POST');
function mount(api = translationApi(), value = finding, fetcher: typeof fetch = api.fetcher) {
  vi.stubGlobal('fetch', fetcher);
  const view = render(
    <AdvisoryTranslationScope status={status}>
      <ul>
        <VulnAdvisoryCard finding={value} />
      </ul>
    </AdvisoryTranslationScope>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Подробности находки' }));

  return view;
}

const translated = () => screen.findByText('Пакет содержит уязвимость.');

function direct(client: ReturnType<typeof createAdvisoryTranslationClient>) {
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

it.each(['before-post', 'before-publication'] as const)(
  'cross-tab language revocation %s aborts synchronously although revision is unchanged',
  async (phase) => {
    const api = translationApi();
    const client = createAdvisoryTranslationClient(scanSession(), api.fetcher);
    const accepted = readReportPreferences();
    let abortedImmediately: boolean | undefined;
    let observedRevision: typeof accepted.revision | undefined;
    const revoke = (signal: AbortSignal) => {
      localStorage.setItem(
        'report-preferences:v1:alice',
        JSON.stringify({
          version: 1,
          automationRevision: REPORT_AUTOMATION_REVISION,
          language: 'original',
          autoSummary: false,
        }),
      );
      window.dispatchEvent(
        new StorageEvent('storage', { key: 'report-preferences:v1:alice', storageArea: localStorage }),
      );
      abortedImmediately = signal.aborted;
      observedRevision = readReportPreferences().revision;
    };
    const read = client.context;
    let reads = 0;
    vi.spyOn(client, 'context').mockImplementation(async (id, selection, signal) => {
      if (++reads === 2 && phase === 'before-post') {
        revoke(signal);
      }

      return read(id, selection, signal);
    });
    const translate = vi
      .spyOn(client, 'translate')
      .mockImplementation(async (_context, _consent, _intent, signal) => {
        if (phase === 'before-publication') {
          revoke(signal);
        }

        return { ...replyFor(), machineTranslated: true, provider: 'OpenRouter' };
      });
    render(direct(client));
    await waitFor(() => expect(abortedImmediately).toBeDefined());
    expect(abortedImmediately).toBe(true);
    expect(observedRevision).toBe(accepted.revision);
    await act(async () => {});
    expect(translate).toHaveBeenCalledTimes(phase === 'before-post' ? 0 : 1);
    expect(screen.queryByText('Пакет содержит уязвимость.')).toBeNull();
  },
);

it('only original advisory text translates after explicit existing account consent is saved as ru', async () => {
  saveReportPreferences({ language: 'original', autoSummary: false });
  const api = translationApi(),
    original = JSON.stringify(finding);
  mount(api);
  render(<ReportPreferencesPanel subject="alice" />);
  await act(async () => {});
  expect(api.requests).toHaveLength(0);
  fireEvent.change(screen.getByRole('combobox', { name: 'Язык исходных описаний уязвимостей' }), {
    target: { value: 'ru' },
  });
  expect(readReportPreferences().language).toBe('original');
  expect(api.requests).toHaveLength(0);
  fireEvent.click(screen.getByRole('checkbox', { name: /для перевода$/ }));
  expect(api.requests).toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить настройки отчётов' }));
  await translated();
  expect(posts(api)).toHaveLength(1);
  expect(
    api.requests.every((request) =>
      /\/llm\/translation(?:\/(?:context|usage|readiness))?(?:\?|$)/.test(request.path),
    ),
  ).toBe(true);
  expect(JSON.parse(String(posts(api)[0].init.body)).consent).toEqual({
    accepted: true,
    policyVersion: api.context.policyVersion,
  });
  expect(JSON.stringify(finding)).toBe(original);
  fireEvent.click(screen.getByRole('button', { name: 'Оригинал' }));
  fireEvent.click(screen.getByRole('button', { name: 'Перевод' }));
  expect(posts(api)).toHaveLength(1);
});

it('fresh flags block a translation even before the storage notification reaches React', async () => {
  const api = translationApi();
  const client = createAdvisoryTranslationClient(scanSession(), api.fetcher);
  const read = client.readiness;
  let reads = 0;
  vi.spyOn(client, 'readiness').mockImplementation(async (id, signal) => {
    const value = await read(id, signal);

    if (++reads === 2) {
      localStorage.setItem(
        'report-preferences:v1:alice',
        JSON.stringify({
          version: 1,
          automationRevision: REPORT_AUTOMATION_REVISION,
          language: 'original',
          autoSummary: false,
        }),
      );
    }

    return value;
  });
  const translate = vi.spyOn(client, 'translate');
  render(direct(client));
  await waitFor(() => expect(reads).toBe(2));
  await act(async () => {});
  expect(translate).not.toHaveBeenCalled();
  expect(screen.queryByText('Пакет содержит уязвимость.')).toBeNull();
});

it.each([
  { model: 'other/model:free' },
  { providers: ['atlas-cloud/fp8', 'other'] },
  { model: 'nvidia/nemotron-3.5-super-vl:free', providers: ['nvidia'], retention: 'no-training' },
  { providers: ['phala'] },
  { model: 'xingchen-agi/xing4.0-29b-a4b:free', providers: ['phala'], retention: 'no-storage' },
  { retention: 'no-storage' },
  { requestBudgetUsd: 0.1 },
  { data: 'Entire report and history.' },
  { freeOnly: false },
])('a fresh server policy with unallowed translation disclosure %j never creates consent', async (change) => {
  const api = translationApi();
  const client = createAdvisoryTranslationClient(scanSession(), api.fetcher);
  const unsafe = {
    ...api.context,
    policyVersion: 'f'.repeat(64),
    disclosure: { ...api.context.disclosure, ...change },
  } as unknown as TranslationContext;
  vi.spyOn(client, 'context').mockResolvedValue(unsafe);
  const forgedReadiness = {
    ...api.ready,
    provider: {
      ...api.ready.provider,
      model: unsafe.disclosure!.model,
      endpoint: unsafe.disclosure!.providers[0],
    },
  };
  vi.spyOn(client, 'readiness').mockResolvedValue(
    forgedReadiness as Awaited<ReturnType<typeof client.readiness>>,
  );
  const translate = vi.spyOn(client, 'translate');
  render(direct(client));
  const readyProvider = api.ready.provider;

  if (readyProvider.status !== 'catalog-listed-unprobed') {
    throw new Error('Expected approved translation fixture');
  }

  const providerChanged =
    unsafe.disclosure!.model !== readyProvider.model ||
    unsafe.disclosure!.providers[0] !== readyProvider.endpoint;

  if (providerChanged) {
    // The dedicated decoder now rejects this forged profile before consent evaluation.
    expect(translationReadinessSchema.safeParse(forgedReadiness).success).toBe(false);
    expect(await findErrorToast()).toHaveTextContent('Не удалось проверить условия перевода.');
  } else {
    expect(await findErrorToast()).toHaveTextContent('не совпадают с разрешением аккаунта');
  }

  expect(translate).not.toHaveBeenCalled();
});

it('many opened assessments bound passive metadata GETs to two and a finite queue without recording provider attempts', async () => {
  const api = translationApi();
  let active = 0,
    peak = 0;
  const signals: AbortSignal[] = [];
  const fetcher = vi.fn<typeof fetch>((_input, init) => {
    const signal = init!.signal!;
    signals.push(signal);
    peak = Math.max(peak, ++active);
    signal.addEventListener(
      'abort',
      () => {
        active--;
      },
      { once: true },
    );

    return new Promise(() => {});
  });
  const client = createAdvisoryTranslationClient(scanSession(), fetcher);
  const view = render(
    <AdvisoryTranslationScope status={status}>
      {Array.from({ length: 16 }, (_, index) => (
        <AdvisoryTranslationPanel
          key={index}
          findingId={`vuln-${index.toString(16).padStart(64, '0')}`}
          vulnerabilityId={`CVE-2026-${1234 + index}`}
          assessmentIndex={0}
          assessment={finding.advisory!.assessments[0]}
          client={client}
        />
      ))}
    </AdvisoryTranslationScope>,
  );
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(getErrorToasts()).toHaveLength(7));
  expect(peak).toBe(2);
  expect(sessionStorage.getItem('report-automation-v1:attempts')).toBeNull();
  expect(fetcher.mock.calls.every(([, init]) => init!.method === 'GET')).toBe(true);
  view.unmount();
  await waitFor(() => expect(signals.every((signal) => signal.aborted)).toBe(true));
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(posts(api)).toHaveLength(0);
});

it('identical passive source reads are single-flight and closing one consumer does not cancel the other', async () => {
  const fetcher = vi.fn<typeof fetch>(() => new Promise(() => {}));
  const client = createAdvisoryTranslationClient(scanSession(), fetcher);
  const view = render(
    <>
      {direct(client)}
      {direct(client)}
    </>,
  );
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
  const signals = fetcher.mock.calls.map(([, init]) => init!.signal!);
  view.rerender(<>{direct(client)}</>);
  await act(async () => {});
  expect(signals.every((signal) => !signal.aborted)).toBe(true);
  view.unmount();
  await waitFor(() => expect(signals.every((signal) => signal.aborted)).toBe(true));
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it('collapsed cards do no I/O; opening translates automatically once and focus/reconnect/reopening reuse memory', async () => {
  const api = translationApi();
  vi.stubGlobal('fetch', api.fetcher);
  const findings = [
    finding,
    ...['a', 'b'].map((letter, index) => ({
      ...finding,
      findingId: `vuln-${letter.repeat(64)}`,
      cveId: `CVE-2026-${1235 + index}`,
    })),
  ];
  render(
    <AdvisoryTranslationScope status={status}>
      <ul>
        {findings.map((value) => (
          <VulnAdvisoryCard key={value.findingId} finding={value} />
        ))}
      </ul>
    </AdvisoryTranslationScope>,
  );
  await act(async () => {
    fireEvent.focus(window);
  });
  expect(api.requests).toHaveLength(0);
  const card = screen.getByText(finding.cveId, { exact: true }).closest('li')!;
  const trigger = within(card).getByRole('button', { name: 'Подробности находки' });
  fireEvent.click(trigger);
  await translated();
  expect(posts(api)).toHaveLength(1);
  expect(screen.getAllByRole('region', { name: /Перевод / })).toHaveLength(1);
  fireEvent.click(screen.getByText('Условия перевода · $0', { selector: 'summary' }));
  fireEvent.click(screen.getByRole('button', { name: 'Обновить условия перевода' }));
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Обновить условия перевода' })).toBeEnabled(),
  );
  expect(screen.getByText('Пакет содержит уязвимость.')).toBeVisible();
  const reads = api.requests.length;
  await act(async () => {
    fireEvent.focus(window);
    fireEvent(window, new Event('online'));
  });
  expect(api.requests).toHaveLength(reads);
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Закрыть подробности' }));
  await waitFor(() => expect(screen.queryByRole('region', { name: /Перевод / })).toBeNull());
  fireEvent.click(trigger);
  await translated();
  expect(posts(api)).toHaveLength(1);
});

it('translates at most one source per finding and preserves the other originals', async () => {
  const advisory = finding.advisory!;
  const additional = {
    ...advisory.assessments[0],
    provenanceRef: `target-${'f'.repeat(64)}`,
    description: { value: 'Original from the second source.', state: 'available' as const, redacted: false },
  };
  const value = { ...finding, advisory: { ...advisory, assessments: [...advisory.assessments, additional] } };
  const api = translationApi(value);
  mount(api, value);
  await translated();
  expect(screen.getAllByRole('region', { name: /Перевод / })).toHaveLength(1);
  expect(screen.getByText(additional.description.value)).toBeVisible();
  expect(posts(api)).toHaveLength(1);
  expect(
    api.requests
      .filter((request) => request.path.includes('/context?'))
      .every(
        (request) =>
          new URL(request.path, 'http://fixture.invalid').searchParams.get('assessmentIndex') === '0',
      ),
  ).toBe(true);
});

it.each(['unsaved', 'original', 'anonymous'] as const)(
  '%s settings never invoke translation and explain account opt-in',
  async (setting) => {
    if (setting === 'unsaved') {
      localStorage.clear();
    }

    if (setting === 'original') {
      saveReportPreferences({ language: 'original', autoSummary: false });
    }

    if (setting === 'anonymous') {
      transitionScanSession(null, new QueryClient(), true);
    }

    const api = translationApi();
    mount(api);
    await act(async () => {});
    expect(api.requests).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Обновить условия перевода' })).not.toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'настройках аккаунта' })).toHaveAttribute(
      'href',
      '/account#report-preferences-language',
    );
    expect(screen.getByText('The package contains a vulnerability.')).toBeVisible();
  },
);

it.each(['report-automation-v1', 'report-automation-v2-nvidia-no-training'])(
  'old account consent %s never authorizes Dots translation metadata or a POST',
  async (automationRevision) => {
    localStorage.setItem(
      'report-preferences:v1:alice',
      JSON.stringify({
        version: 1,
        automationRevision,
        language: 'ru',
        autoSummary: true,
      }),
    );
    const api = translationApi();
    mount(api);
    await act(async () => {});
    expect(readReportPreferences().authorized).toBe(false);
    expect(api.requests).toHaveLength(0);
    expect(await screen.findByRole('link', { name: 'настройках аккаунта' })).toHaveAttribute(
      'href',
      '/account#report-preferences-language',
    );
    expect(screen.getByText('The package contains a vulnerability.')).toBeVisible();
  },
);

it('automatic translation keeps exact per-POST consent, provenance and original text/toggle without rewriting findings', async () => {
  const api = translationApi();
  const original = JSON.stringify(finding);
  mount(api);
  await translated();
  expect(posts(api)).toHaveLength(1);
  expect(JSON.parse(String(posts(api)[0].init.body))).toEqual({
    reportVersion: api.context.reportVersion,
    findingId: finding.findingId,
    assessmentIndex: 0,
    sourceVersion: api.context.sourceVersion,
    targetLanguage: 'ru',
    intent: 'automatic',
    consent: { accepted: true, policyVersion: api.context.policyVersion },
  });
  expect(screen.queryByRole('checkbox')).toBeNull();
  const terms = screen.getByText('Условия перевода · $0', { selector: 'summary' });
  expect(terms.closest('details')).not.toHaveAttribute('open');
  expect(terms.closest('details')).toHaveTextContent('Запрет обучения заявлен, хранение возможно.');
  expect(terms.closest('details')).toHaveTextContent(
    'Отправляются только заголовок и описание выбранного источника.',
  );
  expect(document.body.textContent).not.toContain('Без хранения и обучения');
  expect(screen.getByText('Машинный перевод. Сверяйте с оригиналом.')).toBeVisible();
  expect(screen.getByText('The package contains a vulnerability.')).toBeVisible();
  expect(screen.getByText(/Язык источника: en/)).toBeVisible();
  expect(screen.getByText(/Оценка: HIGH/)).toBeVisible();
  const requestCount = api.requests.length;
  const display = screen.getByRole('group', { name: 'Отображение перевода' });
  const originalButton = within(display).getByRole('button', { name: 'Оригинал', pressed: false });
  const translationButton = within(display).getByRole('button', { name: 'Перевод', pressed: true });
  originalButton.focus();
  fireEvent.click(originalButton);
  expect(originalButton).toHaveFocus();
  expect(originalButton).toHaveAttribute('aria-pressed', 'true');
  expect(translationButton).toHaveAttribute('aria-pressed', 'false');
  expect(screen.queryByText('Пакет содержит уязвимость.')).toBeNull();
  expect(screen.getByText('The package contains a vulnerability.')).toBeVisible();
  translationButton.focus();
  fireEvent.click(translationButton);
  expect(translationButton).toHaveFocus();
  expect(translationButton).toHaveAttribute('aria-pressed', 'true');
  expect(originalButton).toHaveAttribute('aria-pressed', 'false');
  expect(screen.getByText('Пакет содержит уязвимость.')).toBeVisible();
  expect(api.requests).toHaveLength(requestCount);
  expect(JSON.stringify(finding)).toBe(original);
  expect(posts(api)).toHaveLength(1);
});

it('StrictMode replay has a single source-specific POST', async () => {
  const api = translationApi();
  render(<StrictMode>{direct(createAdvisoryTranslationClient(scanSession(), api.fetcher))}</StrictMode>);
  await translated();
  expect(posts(api)).toHaveLength(1);
});

it('closing the details dialog aborts metadata GETs; focus does not reopen them', async () => {
  const api = translationApi();
  const fetcher = vi.fn<typeof fetch>(() => new Promise(() => {}));
  mount(api, finding, fetcher);
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
  const signals = fetcher.mock.calls.map(([, init]) => init!.signal!);
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Закрыть подробности' }));
  await waitFor(() => expect(signals.every((s) => s.aborted)).toBe(true));
  fireEvent.focus(window);
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it('closing the details dialog aborts translation and reopening cannot replay or publish its late result', async () => {
  const api = translationApi();
  let finish!: () => void;
  api.post = () =>
    new Promise((resolve) => {
      finish = () => resolve(json(replyFor()));
    });
  mount(api);
  await waitFor(() => expect(posts(api)).toHaveLength(1));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Закрыть подробности' }));
  await waitFor(() => expect(posts(api)[0].init.signal?.aborted).toBe(true));
  fireEvent.click(screen.getByRole('button', { name: 'Подробности находки' }));
  await findErrorToast();
  await act(async () => finish());
  expect(screen.queryByText('Пакет содержит уязвимость.')).toBeNull();
  expect(posts(api)).toHaveLength(1);
  expect(screen.getByText('The package contains a vulnerability.')).toBeVisible();
});

it.each([
  [503, 'LLM_PROVIDER_UNAVAILABLE'],
  [403, 'LLM_CONSENT_REQUIRED'],
] as const)(
  'HTTP %s never falls back to another POST; only an explicit retry sends manual intent',
  async (status, errorCode) => {
    const api = translationApi();
    api.post = async () => json({ errorCode }, status);
    const view = mount(api);
    const alert = await findErrorToast();

    if (errorCode === 'LLM_CONSENT_REQUIRED') {
      expect(alert).toHaveTextContent('Согласие на перевод не подтверждено');
      expect(alert).toHaveTextContent('Текст уже мог быть отправлен');
      expect(alert).not.toHaveTextContent(/ключ/i);
    }

    expect(screen.getByText('The package contains a vulnerability.')).toBeVisible();
    expect(screen.queryByText('Пакет содержит уязвимость.')).toBeNull();
    fireEvent.focus(window);
    fireEvent(window, new Event('online'));
    view.unmount();
    mount(api);
    await screen.findByRole('button', { name: /^Перевести$/ });
    expect(posts(api)).toHaveLength(1);
    const automaticBody = JSON.parse(String(posts(api)[0].init.body));
    expect(automaticBody.intent).toBe('automatic');

    if (errorCode === 'LLM_CONSENT_REQUIRED') {
      api.context = { ...api.context, policyVersion: 'f'.repeat(64) };
    }

    api.post = async () => json(replyFor(api.context));

    if (errorCode === 'LLM_CONSENT_REQUIRED') {
      fireEvent.click(screen.getByRole('button', { name: /^Перевести$/ }));
      expect(await findErrorToast(/условия изменились/)).toBeVisible();
      expect(posts(api)).toHaveLength(1);
    }

    const button = await screen.findByRole('button', { name: /^Перевести$/ });
    expect(screen.queryByRole('button', { name: 'Обновить условия перевода' })).not.toBeInTheDocument();
    expect(posts(api)).toHaveLength(1);

    fireEvent.click(button);
    fireEvent.click(button);
    await translated();
    expect(posts(api)).toHaveLength(2);
    expect(JSON.parse(String(posts(api)[1].init.body))).toEqual({
      ...automaticBody,
      intent: 'manual',
      consent: { accepted: true, policyVersion: api.context.policyVersion },
    });
  },
);

it('missing-key readiness blocks translation without claiming provider success', async () => {
  const api = translationApi();
  api.ready = translationReadinessWire('missing');
  mount(api);
  expect(await screen.findByText('Перевод недоступен')).toBeVisible();
  expect(screen.getAllByRole('status')).toHaveLength(1);
  expect(posts(api)).toHaveLength(0);
  expect(screen.queryByText('Пакет содержит уязвимость.')).toBeNull();
});

it('toasts rate-limit feedback and never retries on focus or reconnection', async () => {
  const api = translationApi();
  api.post = async () =>
    json(
      {
        errorCode: 'LLM_PROVIDER_RATE_LIMITED',
        providerFailure: { kind: 'rate_limited', status: 429, retryAfterSeconds: 30 },
      },
      429,
    );
  mount(api);
  const notice = await findErrorToast('Перевод временно недоступен. Попробуйте через 30 с.');
  expect(screen.queryByText(/HTTP 429/)).toBeNull();
  fireEvent.focus(window);
  fireEvent(window, new Event('online'));
  expect(notice).toBeVisible();
  expect(posts(api)).toHaveLength(1);
});

it.each(['failed', 'not ready'] as const)(
  'refresh recovers a %s first read with GETs, then only an explicit click translates',
  async (firstRead) => {
    const api = translationApi();
    api.ready = translationReadinessWire('missing');
    let failReadiness = firstRead === 'failed';
    const fetcher: typeof fetch = async (input, init) => {
      const response = await api.fetcher(input, init);

      return failReadiness && String(input).endsWith('/translation/readiness') ? json({}, 503) : response;
    };
    mount(api, finding, fetcher);
    const refresh = screen.getByRole('button', { name: 'Обновить условия перевода' });
    expect(refresh).toBeDisabled();

    if (firstRead === 'failed') {
      await findErrorToast();
    } else {
      await screen.findByText(/Перевод недоступен/);
    }

    expect(refresh).toBeEnabled();
    expect(screen.queryByRole('button', { name: /^(Перевести|Повторить перевод)$/ })).not.toBeInTheDocument();

    const initialReads = api.requests.length;
    failReadiness = false;
    api.ready = translationReadinessWire();
    fireEvent.click(refresh);
    const translate = await screen.findByRole('button', { name: 'Перевести' });
    await waitFor(() => expect(queryErrorToast()).not.toBeInTheDocument());
    expect(api.requests.slice(initialReads).map(({ init }) => init.method)).toEqual(['GET', 'GET']);
    expect(posts(api)).toHaveLength(0);

    fireEvent.click(translate);
    await translated();
    expect(posts(api)).toHaveLength(1);
    expect(JSON.parse(String(posts(api)[0].init.body))).toMatchObject({
      intent: 'manual',
      consent: { accepted: true, policyVersion: api.context.policyVersion },
    });
  },
);

it('refresh after cancelling the first read does not dispatch automatic translation', async () => {
  const api = translationApi();
  const client = createAdvisoryTranslationClient(scanSession(), api.fetcher);
  let finish!: (value: TranslationContext) => void;
  const read = vi.spyOn(client, 'context').mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  render(direct(client));
  await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
  const cancel = screen.getByRole('button', { name: 'Отменить ожидание перевода' });
  cancel.focus();
  fireEvent.click(cancel);
  const refresh = screen.getByRole('button', { name: 'Обновить условия перевода' });
  expect(refresh).toHaveFocus();
  expect(refresh).toBeEnabled();
  fireEvent.click(refresh);
  expect(await screen.findByRole('button', { name: 'Перевести' })).toBeEnabled();
  await act(async () => finish(api.context));
  expect(read).toHaveBeenCalledTimes(2);
  expect(read.mock.calls[0][2].aborted).toBe(true);
  expect(posts(api)).toHaveLength(0);
});

it('cancel leaves refresh available without replaying the POST or accepting its late reply', async () => {
  const api = translationApi();
  let finish!: () => void;
  api.post = () =>
    new Promise((resolve) => {
      finish = () => resolve(json(replyFor()));
    });
  mount(api);
  await waitFor(() => expect(posts(api)).toHaveLength(1));
  expect(screen.queryByRole('button', { name: 'Обновить условия перевода' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Отменить ожидание перевода' }));
  expect(posts(api)[0].init.signal?.aborted).toBe(true);
  const refresh = screen.getByRole('button', { name: 'Обновить условия перевода' });
  expect(refresh).toBeEnabled();
  const requestCount = api.requests.length;

  fireEvent.click(refresh);
  const retry = await screen.findByRole('button', { name: /^Перевести$/ });
  await act(async () => finish());
  expect(api.requests.slice(requestCount).map(({ init }) => init.method)).toEqual(['GET', 'GET']);
  expect(screen.queryByText('Пакет содержит уязвимость.')).not.toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('Ожидание перевода остановлено');

  api.post = async () => json(replyFor(api.context));
  fireEvent.click(retry);
  await translated();
  expect(posts(api)).toHaveLength(2);
  expect(JSON.parse(String(posts(api)[1].init.body)).intent).toBe('manual');
});

it.each(['cancel', 'failure'] as const)(
  'restores a verified translation after %s and a successful read',
  async (mode) => {
    const api = translationApi();
    const client = createAdvisoryTranslationClient(scanSession(), api.fetcher);
    render(direct(client));
    await translated();
    const read = vi.spyOn(client, 'context');

    if (mode === 'cancel') {
      read.mockReturnValueOnce(new Promise(() => {}));
    } else {
      read.mockRejectedValueOnce(new Error());
    }

    fireEvent.click(screen.getByText('Условия перевода · $0', { selector: 'summary' }));
    const refresh = () => screen.getByRole('button', { name: 'Обновить условия перевода' });
    fireEvent.click(refresh());

    if (mode === 'cancel') {
      fireEvent.click(screen.getByRole('button', { name: 'Отменить ожидание перевода' }));
    } else {
      await findErrorToast();
    }

    expect(screen.queryByText('Пакет содержит уязвимость.')).toBeNull();
    fireEvent.click(refresh());
    await translated();
    expect(posts(api)).toHaveLength(1);
  },
);

it('keeps the existing translation and distinct selected control when new requests are unavailable', async () => {
  const api = translationApi();
  mount(api);
  await translated();
  const original = screen.getByRole('button', { name: 'Оригинал' });
  const translatedControl = screen.getByRole('button', { name: 'Перевод' });
  fireEvent.click(original);
  expect(original).toHaveClass('scan-button--primary');
  expect(translatedControl).toHaveClass('scan-button--secondary');
  fireEvent.click(translatedControl);
  expect(translatedControl).toHaveClass('scan-button--primary');
  api.ready = translationReadinessWire('missing');
  fireEvent.click(screen.getByText('Условия перевода · $0', { selector: 'summary' }));
  fireEvent.click(screen.getByRole('button', { name: 'Обновить условия перевода' }));
  await waitFor(() => expect(screen.queryByText('Условия перевода · $0')).toBeNull());
  expect(screen.queryByText('Перевод недоступен')).toBeNull();
  expect(await translated()).toBeVisible();
  expect(posts(api)).toHaveLength(1);
});

it('a refresh with a mismatched source clears the old result and cannot enable translation', async () => {
  const api = translationApi();
  mount(api);
  await translated();
  api.context = { ...api.context, sourceVersion: 'f'.repeat(64) };

  const requestCount = api.requests.length;
  fireEvent.click(screen.getByText('Условия перевода · $0', { selector: 'summary' }));
  const refresh = screen.getByRole('button', { name: 'Обновить условия перевода' });
  fireEvent.click(refresh);
  expect(await findErrorToast()).toHaveTextContent('Отчёт, источник или условия изменились');
  expect(screen.getByRole('button', { name: 'Обновить условия перевода' })).toBeEnabled();
  expect(api.requests.slice(requestCount).map(({ init }) => init.method)).toEqual(['GET', 'GET']);
  expect(screen.queryByRole('button', { name: /^(Перевести|Повторить перевод)$/ })).not.toBeInTheDocument();
  expect(screen.queryByText('Пакет содержит уязвимость.')).not.toBeInTheDocument();
  expect(screen.getByText('The package contains a vulnerability.')).toBeVisible();
});

it('silent account preference revocation blocks a rendered refresh from issuing GETs', async () => {
  const api = translationApi();
  api.ready = translationReadinessWire('missing');
  mount(api);
  await screen.findByText(/Перевод недоступен/);
  const refresh = screen.getByRole('button', { name: 'Обновить условия перевода' });
  const requestCount = api.requests.length;

  localStorage.removeItem('report-preferences:v1:alice');
  await act(async () => fireEvent.click(refresh));
  expect(api.requests).toHaveLength(requestCount);
  expect(posts(api)).toHaveLength(0);
});

it.each(['policy', 'source', 'report', 'readiness'] as const)(
  'fresh %s change before POST fails closed',
  async (changed) => {
    const api = translationApi();
    const fetcher: typeof fetch = async (input, init) => {
      const response = await api.fetcher(input, init);

      if (api.requests.length === 2) {
        if (changed === 'policy') {
          api.context = { ...api.context, policyVersion: 'f'.repeat(64) };
        }

        if (changed === 'source') {
          api.context = { ...api.context, sourceVersion: 'f'.repeat(64) };
        }

        if (changed === 'report') {
          api.context = { ...api.context, reportVersion: 'f'.repeat(64) };
        }

        if (changed === 'readiness') {
          api.ready = translationReadinessWire('missing');
        }
      }

      return response;
    };
    mount(api, finding, fetcher);
    await findErrorToast();
    expect(posts(api)).toHaveLength(0);
  },
);

it.each(['policy', 'source', 'report'] as const)(
  '%s changes during POST withhold the complete translation',
  async (changed) => {
    const api = translationApi();
    const reply = replyFor();
    api.post = async () => {
      if (changed === 'policy') {
        api.context = { ...api.context, policyVersion: 'f'.repeat(64) };
      }

      if (changed === 'source') {
        api.context = { ...api.context, sourceVersion: 'f'.repeat(64) };
      }

      if (changed === 'report') {
        api.context = { ...api.context, reportVersion: 'f'.repeat(64) };
      }

      return json(reply);
    };
    mount(api);
    await findErrorToast();
    expect(screen.queryByText('Пакет содержит уязвимость.')).toBeNull();
    expect(posts(api)).toHaveLength(1);
  },
);

it.each(['original', 'preferences', 'bob', 'reauth', 'A-B-A'] as const)(
  '%s transition aborts delivery and stale replies cannot reappear',
  async (change) => {
    const api = translationApi();
    let finish!: () => void;
    api.post = () =>
      new Promise((resolve) => {
        finish = () => resolve(json(replyFor()));
      });
    mount(api);
    await waitFor(() => expect(posts(api)).toHaveLength(1));
    await act(async () => {
      if (change === 'original') {
        saveReportPreferences({ language: 'original', autoSummary: false });
      } else if (change === 'preferences') {
        saveReportPreferences({ language: 'ru', autoSummary: true });
      } else if (change === 'A-B-A') {
        transitionScanSession('bob', new QueryClient());
        transitionScanSession('alice', new QueryClient());
      } else {
        transitionScanSession(change === 'reauth' ? 'alice' : 'bob', new QueryClient(), true);
      }

      finish();
    });
    expect(posts(api)[0].init.signal?.aborted).toBe(true);
    expect(screen.queryByText('Пакет содержит уязвимость.')).toBeNull();
    expect(posts(api)).toHaveLength(1);
    expect(screen.getByText('The package contains a vulnerability.')).toBeVisible();
  },
);

it('noncooperative metadata read times out at 45 seconds and cannot continue after late completion', async () => {
  const api = translationApi();
  const client = createAdvisoryTranslationClient(scanSession(), api.fetcher);
  let finish!: (value: TranslationContext) => void;
  const read = vi.spyOn(client, 'context').mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  vi.useFakeTimers();
  render(direct(client));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(45001);
  });
  await act(async () => vi.advanceTimersByTimeAsync(10));
  expect(getErrorToast()).toHaveTextContent('Запрос на перевод не отправлен.');
  await act(async () => finish(api.context));
  expect(read).toHaveBeenCalledTimes(1);
  expect(posts(api)).toHaveLength(0);
});

it('noncooperative translation times out at 120 seconds; late completion is never published', async () => {
  const api = translationApi();
  const client = createAdvisoryTranslationClient(scanSession(), api.fetcher);
  let finish!: () => void;
  const translate = vi.spyOn(client, 'translate').mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = () => resolve({ ...replyFor(), machineTranslated: true, provider: 'OpenRouter' });
      }),
  );
  vi.useFakeTimers();

  render(direct(client));
  await act(async () => {
    await vi.waitFor(() => expect(translate).toHaveBeenCalledTimes(1));
  });
  const signal = translate.mock.calls[0][3];
  await act(async () => vi.advanceTimersByTimeAsync(45_001));
  expect(signal.aborted).toBe(false);
  expect(queryErrorToast()).toBeNull();
  await act(async () => vi.advanceTimersByTimeAsync(60_000));
  expect(signal.aborted).toBe(false);
  await act(async () => vi.advanceTimersByTimeAsync(15_000));
  await act(async () => vi.advanceTimersByTimeAsync(10));
  expect(getErrorToast()).toHaveTextContent('Ожидание перевода остановлено');
  expect(signal.aborted).toBe(true);
  await act(async () => finish());
  expect(screen.queryByText('Пакет содержит уязвимость.')).toBeNull();
  expect(translate).toHaveBeenCalledTimes(1);
});

it('redacted/truncated source fields stay redacted/truncated and only eligible text is translated', async () => {
  const partial: VulnFinding = {
    ...finding,
    advisory: {
      ...finding.advisory!,
      assessments: [
        {
          ...finding.advisory!.assessments[0],
          title: { value: null, state: 'redacted', redacted: true },
          description: { value: 'A shortened description', state: 'truncated', redacted: false },
        },
      ],
    },
  };
  const api = translationApi(partial);
  api.post = async () =>
    json({ ...replyFor(api.context), translation: { title: null, description: 'Сокращённое описание' } });
  mount(api, partial);
  await screen.findByText('Сокращённое описание');
  expect(screen.getByText(/Скрытые поля не переводились/)).toBeVisible();
  expect(screen.getByText('Исходный текст сокращён.')).toBeVisible();
  expect(screen.queryByText('Перевод заголовка:')).toBeNull();
});

it('missing/omitted/redacted/invalid text never schedules any request', () => {
  const api = translationApi();
  const original = finding.advisory!.assessments[0];
  for (const state of ['omitted', 'redacted', 'missing', 'invalid'] as const) {
    const view = render(
      <AdvisoryTranslationScope status={status}>
        <AdvisoryTranslationPanel
          findingId={finding.findingId}
          vulnerabilityId={finding.cveId}
          assessmentIndex={0}
          assessment={{
            ...original,
            title: { value: null, state, redacted: state === 'redacted' },
            description: { value: null, state, redacted: state === 'redacted' },
          }}
          client={createAdvisoryTranslationClient(scanSession(), api.fetcher)}
        />
      </AdvisoryTranslationScope>,
    );
    expect(screen.queryByRole('region', { name: /Перевод / })).toBeNull();
    view.unmount();
  }
  expect(api.requests).toHaveLength(0);
});

it('TEMP stays a Debian advisory and malicious translated fields never become markup', async () => {
  const temp: VulnFinding = {
    ...finding,
    findingId: `vuln-${'f'.repeat(64)}`,
    cveId: 'TEMP-1234567-ABCDEF',
    ecosystem: 'deb',
  };
  const api = translationApi(temp);
  const view = mount(api, temp);
  await translated();
  expect(screen.getByText('TEMP-1234567-ABCDEF · Уведомление Debian (не CVE)')).toBeVisible();
  expect(screen.getByRole('region', { name: /Перевод TEMP-1234567-ABCDEF, источник nvd/ })).toBeVisible();
  view.unmount();
  const malicious = translationApi();
  malicious.post = async () =>
    json({
      ...replyFor(),
      translation: { title: '<script>bad</script>', description: '[click](https://example.invalid)' },
    });
  const second = mount(malicious);
  await findErrorToast();
  expect(second.container.querySelector('script')).toBeNull();
  expect(screen.queryByRole('link', { name: 'click' })).toBeNull();
  expect(screen.getByText('The package contains a vulnerability.')).toBeVisible();
});

it('opened source panels serialize their real POSTs and keep independent source bindings', async () => {
  const first = translationApi();
  const secondFinding = { ...finding, findingId: `vuln-${'e'.repeat(64)}`, cveId: 'CVE-2026-1235' };
  const second = translationApi(secondFinding);
  let finish!: () => void;
  first.post = () =>
    new Promise((resolve) => {
      finish = () => resolve(json(replyFor(first.context)));
    });
  render(
    <AdvisoryTranslationScope status={status}>
      <AdvisoryTranslationPanel
        findingId={finding.findingId}
        vulnerabilityId={finding.cveId}
        assessmentIndex={0}
        assessment={finding.advisory!.assessments[0]}
        client={createAdvisoryTranslationClient(scanSession(), first.fetcher)}
      />
      <AdvisoryTranslationPanel
        findingId={secondFinding.findingId}
        vulnerabilityId={secondFinding.cveId}
        assessmentIndex={0}
        assessment={secondFinding.advisory!.assessments[0]}
        client={createAdvisoryTranslationClient(scanSession(), second.fetcher)}
      />
    </AdvisoryTranslationScope>,
  );
  await waitFor(() => expect(posts(first)).toHaveLength(1));
  expect(posts(second)).toHaveLength(0);
  await act(async () => finish());
  await waitFor(() => expect(screen.getAllByText('Пакет содержит уязвимость.')).toHaveLength(2));
  expect(posts(first)).toHaveLength(1);
  expect(posts(second)).toHaveLength(1);
  expect(JSON.parse(String(posts(second)[0].init.body)).sourceVersion).toBe(second.context.sourceVersion);
});

it.each(['index', 'finding', 'text', 'report'] as const)(
  'changing %s aborts the old source and withholds its late translation',
  async (change) => {
    const api = translationApi();
    const client = createAdvisoryTranslationClient(scanSession(), api.fetcher);
    let finish!: () => void;
    api.post = () =>
      new Promise((resolve) => {
        finish = () => resolve(json(replyFor()));
      });
    const view = render(direct(client));
    await waitFor(() => expect(posts(api)).toHaveLength(1));
    view.rerender(
      <AdvisoryTranslationScope
        status={change === 'report' ? { ...status, scanId: '00000000-0000-4000-8000-000000000099' } : status}
      >
        <AdvisoryTranslationPanel
          findingId={change === 'finding' ? `vuln-${'f'.repeat(64)}` : finding.findingId}
          vulnerabilityId={finding.cveId}
          assessmentIndex={change === 'index' ? 1 : 0}
          client={client}
          assessment={
            change === 'text'
              ? {
                  ...finding.advisory!.assessments[0],
                  description: { value: 'New source text', state: 'available', redacted: false },
                }
              : finding.advisory!.assessments[0]
          }
        />
      </AdvisoryTranslationScope>,
    );
    await act(async () => finish());
    expect(posts(api)[0].init.signal?.aborted).toBe(true);
    expect(screen.queryByText('Пакет содержит уязвимость.')).toBeNull();
    expect(posts(api)).toHaveLength(1);
  },
);

it('unavailable attempt storage fails closed without a provider call', async () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  const api = translationApi();
  mount(api);
  await findErrorToast();
  expect(posts(api)).toHaveLength(0);
  expect(getErrorToast()).toHaveTextContent('отправка остановлена');
});

it('serializes different source POSTs with a finite queue and never replays overflow automatically', async () => {
  const controllers = Array.from({ length: 11 }, () => new AbortController());
  let finish!: () => void;
  let active = 0,
    peak = 0;
  const task = vi.fn(async () => {
    peak = Math.max(peak, ++active);
    await new Promise<void>((resolve) => {
      finish = resolve;
    });
    active--;

    return 'validated';
  });
  const jobs = controllers.map((controller, index) =>
    runReportAutomation(
      reportAutomationKey('translation', 'report-automation-v1', `source-${index}`),
      controller.signal,
      task,
    ).then(
      () => 'done',
      (error: { code: string }) => error.code,
    ),
  );
  await waitFor(() => expect(task).toHaveBeenCalledTimes(1));
  expect(await jobs[9]).toBe('CAPACITY');
  expect(await jobs[10]).toBe('CAPACITY');
  controllers[1].abort();
  await act(async () => {
    finish();
  });
  await waitFor(() => expect(task).toHaveBeenCalledTimes(2));
  expect(peak).toBe(1);
  for (const controller of controllers) {
    controller.abort();
  }
  await Promise.all(jobs);
});

it('result capacity and persistent attempt ledger fail closed rather than evicting and replaying', async () => {
  const task = vi.fn(async () => 'validated');
  for (let index = 0; index < 64; index++) {
    await runReportAutomation(`cache-${index}`, new AbortController().signal, task);
  }
  await expect(runReportAutomation('overflow', new AbortController().signal, task)).rejects.toMatchObject({
    code: 'CAPACITY',
  });
  expect(await runReportAutomation('cache-0', new AbortController().signal, task)).toBe('validated');
  expect(task).toHaveBeenCalledTimes(64);
  transitionScanSession('alice', new QueryClient(), true);
  await expect(runReportAutomation('cache-0', new AbortController().signal, task)).rejects.toMatchObject({
    code: 'ATTEMPTED',
  });
  expect(task).toHaveBeenCalledTimes(64);
  expect(sessionStorage.getItem('report-automation-v1:attempts')).not.toContain('validated');
});
