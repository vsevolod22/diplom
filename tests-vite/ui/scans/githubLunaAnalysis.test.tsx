import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { toast } from 'sonner';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { GitHubLunaAnalysis } from '@/pages/scans/GitHubLunaAnalysis/GitHubLunaAnalysis';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import {
  createGitHubScanTransport,
  type GitHubLunaContext,
  type GitHubSourceReport,
} from '@/shared/api/scans/githubScanTransport';
import { chooseScanSelect } from './scanSelectTestUtils';

const scanId = '00000000-0000-4000-8000-000000000001';
const endpoint = `/api/v1/browser/github-scans/${scanId}/luna`;
const reportUrl = `/scans/github/${scanId}?view=report#github-luna-analysis`;
const subject = 'github-luna-fixture';
const manifest = 'test-fixtures/package-lock.json';
const policyVersion = 'a'.repeat(64);
const report: GitHubSourceReport = {
  version: 1,
  commitUrl: `https://github.com/example/project/commit/${'b'.repeat(40)}`,
  archiveSha256: 'c'.repeat(64),
  checkedAt: '2026-12-10T10:00:00.000Z',
  trackedFiles: 1,
  inspectedFiles: 1,
  omittedFiles: 0,
  dependencies: { outcome: 'checked', lockfiles: [manifest], packages: [] },
  vulnerabilities: {
    outcome: 'partial',
    dbUpdatedAt: '2026-12-10T09:00:00.000Z',
    findings: [
      {
        manifest,
        id: 'CVE-2025-0001',
        packageName: 'example-first',
        installedVersion: '1.0',
        fixedVersion: null,
        severity: 'LOW',
      },
      {
        manifest,
        id: 'CVE-2025-0001',
        packageName: 'example-second',
        installedVersion: '2.0',
        fixedVersion: '2.1',
        severity: 'HIGH',
      },
    ],
  },
  secrets: {
    outcome: 'checked',
    inspectedFiles: 1,
    findings: [{ ruleId: 'private-key', path: 'src/.env', line: 3 }],
  },
  configuration: {
    outcome: 'checked',
    inspectedFiles: 1,
    findings: [{ ruleId: 'docker-no-user', path: 'Dockerfile', line: 3 }],
  },
};

let client: QueryClient;

beforeEach(() => {
  client = new QueryClient();
  transitionScanSession(subject, client, true);
});

afterEach(() => {
  cleanup();
  transitionScanSession(null, client, true);
  client.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function context(findingId: string, patch: Partial<GitHubLunaContext> = {}): GitHubLunaContext {
  return {
    scanId,
    findingId,
    reportVersion: (findingId === 'advisory-1' ? '1' : '2').repeat(64),
    policyVersion,
    estimateMicros: 1234,
    remainingMicros: 1_234_567,
    admission: 'fits',
    explanation: null,
    ...patch,
  };
}

function json(value: object, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });
}

function mockFetch(handle: (findingId: string, init: RequestInit) => Response | Promise<Response>) {
  const fetch = vi.fn(async (path: string, init: RequestInit) => {
    expect(path).toMatch(new RegExp(`^${endpoint}/(?:advisory-all|advisory-[12])$`));
    expect(init).toMatchObject({ credentials: 'same-origin', cache: 'no-store', redirect: 'error' });
    return handle(path.slice(endpoint.length + 1), init);
  });
  vi.stubGlobal('fetch', fetch);
  return { fetch, submits: () => fetch.mock.calls.filter(([, init]) => init.method === 'POST') };
}

function AgreementRoute() {
  const { state } = useLocation();
  return <h1>Возврат к отчёту: {state?.returnTo}</h1>;
}

function open(onShowFinding?: (index: number, check?: 'secrets' | 'configuration') => void) {
  const { generation } = scanSession();
  const transport = createGitHubScanTransport({ generation, subject });
  return render(
    <MemoryRouter initialEntries={[reportUrl]}>
      <QueryClientProvider client={client}>
        <Routes>
          <Route
            path="/scans/github/:scanId"
            element={
              <GitHubLunaAnalysis
                scanId={scanId}
                report={report}
                scope={['live-scans', generation, subject]}
                transport={transport}
                onShowFinding={onShowFinding}
              />
            }
          />
          <Route path="/agreement" element={<AgreementRoute />} />
        </Routes>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

const send = () => screen.findByRole('button', { name: 'Запросить объяснение' });
const consent = () =>
  screen.getByRole('checkbox', {
    name: 'Разрешаю передать данные об уязвимости в ModuleAPI и списать стоимость из бюджета.',
  });
const select = () => screen.getByRole('combobox', { name: 'Что объяснить' });
const fullReportOption = 'Весь отчёт';
const firstFinding = '1. CVE-2025-0001 · example-first@1.0';
const secondFinding = '2. CVE-2025-0001 · example-second@2.0';
const savedHeading = () => screen.getByRole('heading', { name: 'Сохранённое объяснение' });

it('uses stored advisory positions and sends only the consent envelope after an explicit click', async () => {
  const timeout = vi.spyOn(AbortSignal, 'timeout');
  const onShowFinding = vi.fn();
  const explanation = ['Сверьте исправление с рекомендацией к выбранной находке.'];
  let saved = false;
  const { fetch, submits } = mockFetch((findingId, init) => {
    if (init.method === 'GET') {
      return json(
        context(
          findingId,
          saved && findingId === 'advisory-2' ? { admission: 'already-sent', explanation } : {},
        ),
      );
    }
    saved = true;
    return json({ scanId, findingId, reportVersion: context(findingId).reportVersion, explanation });
  });

  const view = open(onShowFinding);
  expect(await send()).toBeDisabled();
  const panel = screen.getByRole('region', { name: 'Объяснение Luna' });
  expect(panel).toHaveAttribute('id', 'github-luna-analysis');
  expect(panel).toHaveAttribute('tabindex', '-1');
  expect(fetch.mock.calls[0][0]).toBe(`${endpoint}/advisory-1`);
  const selector = select();
  const user = userEvent.setup({ skipHover: true });
  await user.click(selector);
  const choices = within(await screen.findByRole('listbox'));
  expect(choices.getAllByRole('option').map((option) => option.textContent)).toEqual([
    fullReportOption,
    firstFinding,
    secondFinding,
  ]);
  expect(choices.getByRole('option', { name: firstFinding, selected: true })).toBeVisible();
  await user.keyboard('{Escape}');
  expect(selector).toHaveFocus();
  expect(screen.getByText('До $0.001234')).toBeVisible();
  expect(screen.getByText('$1.234567')).toBeVisible();
  const disclosure = within(panel).getByRole('button', { name: 'Условия запроса' });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  await user.click(disclosure);
  const terms = screen.getByRole('dialog', { name: 'Условия запроса Luna' });
  expect(terms).toHaveAccessibleDescription('Платный запрос в ModuleAPI.');
  expect(terms).toHaveTextContent(
    'ID уязвимости, её серьёзность, наличие версии с исправлением, охват проверки и идентификаторы отчёта.',
  );
  expect(terms).toHaveTextContent(
    'Без исходного кода, ссылок, путей, имён и версий пакетов. Условия хранения неизвестны.',
  );
  expect(within(terms).getByRole('link', { name: 'Полные правила сервиса' })).toHaveAttribute(
    'href',
    '/agreement',
  );
  await user.keyboard('{Escape}');
  await waitFor(() => expect(disclosure).toHaveFocus());
  expect(consent()).not.toBeChecked();
  expect(consent()).toHaveAccessibleDescription('Оценка стоимости До $0.001234 Остаток бюджета $1.234567');
  expect(screen.queryByRole('button', { name: 'К находке' })).not.toBeInTheDocument();
  fireEvent.click(consent());
  expect(await send()).toBeEnabled();
  expect(submits()).toHaveLength(0);

  await chooseScanSelect(select(), secondFinding, user);
  expect(await send()).toBeDisabled();
  expect(consent()).not.toBeChecked();
  expect(submits()).toHaveLength(0);
  fireEvent.click(consent());
  const action = await send();
  action.focus();
  fireEvent.click(action);

  expect(await screen.findByText(explanation[0])).toBeVisible();
  expect(savedHeading()).toHaveFocus();
  expect(submits()).toHaveLength(1);
  const [[path, init]] = submits();
  expect(path).toBe(`${endpoint}/advisory-2`);
  expect(JSON.parse(String(init.body))).toEqual({
    intent: 'explicit',
    reportVersion: context('advisory-2').reportVersion,
    consent: { accepted: true, policyVersion },
  });
  expect(timeout).toHaveBeenCalledWith(95_000);
  expect(screen.queryByRole('button', { name: 'Запросить объяснение' })).not.toBeInTheDocument();
  expect(within(panel).queryByText(/ModuleAPI/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'К находке' }));
  expect(onShowFinding).toHaveBeenCalledExactlyOnceWith(1);
  expect(submits()).toHaveLength(1);

  view.unmount();
  open();
  expect(await send()).toBeDisabled();
  await chooseScanSelect(select(), secondFinding, user);
  expect(await screen.findByText(explanation[0])).toBeVisible();
  expect(select()).toHaveFocus();
  expect(screen.queryByRole('button', { name: 'К находке' })).not.toBeInTheDocument();
  expect(submits()).toHaveLength(1);
});

it('offers the whole report and renders cited advisories, secrets and configuration', async () => {
  const fullVersion = 'f'.repeat(64);
  const explanation = [
    'Проверьте перечисленные предупреждения и секреты, затем подтвердите исправление повторной проверкой.',
    'Отдельно сверьте настройки и состояние зависимостей, чтобы исключить прежние находки.',
  ];
  const citations = [
    ['advisory-1', 'secret-1'],
    ['config-1', 'advisory-2'],
  ];
  const { fetch, submits } = mockFetch((findingId, init) => {
    if (findingId === 'advisory-all') {
      const selection = { totalFindings: 4, selectedFindings: 4, omittedFindings: 0 };
      return init.method === 'GET'
        ? json(
            context(findingId, { reportVersion: fullVersion, citations: null, findingCount: 4, selection }),
          )
        : json({
            scanId,
            findingId,
            reportVersion: fullVersion,
            explanation,
            citations,
            findingCount: 4,
            selection,
          });
    }
    return json(context(findingId));
  });
  open();
  const user = userEvent.setup({ skipHover: true });
  await chooseScanSelect(select(), fullReportOption, user);
  expect(await screen.findByRole('button', { name: 'Условия запроса' })).toBeVisible();
  expect(fetch.mock.calls.some(([path]) => path === `${endpoint}/advisory-all`)).toBe(true);

  await user.click(screen.getByRole('button', { name: 'Условия запроса' }));
  const terms = screen.getByRole('dialog', { name: 'Условия запроса Luna' });
  expect(terms).toHaveTextContent(
    'Идентификаторы и серьёзность всех advisories, имена и версии пакетов, краткие описания уязвимостей от сканера, правила и номера строк находок секретов и конфигурации, охват проверки и идентификаторы отчёта.',
  );
  expect(terms).toHaveTextContent('Без исходного кода, ссылок, путей и содержимого файлов.');
  await user.keyboard('{Escape}');

  const consentBox = screen.getByRole('checkbox', {
    name: 'Разрешаю передать данные полного отчёта в ModuleAPI и списать стоимость из бюджета.',
  });
  fireEvent.click(consentBox);
  const action = await send();
  fireEvent.click(action);

  expect(await screen.findByText(explanation[0])).toBeVisible();
  expect(screen.getByText('CVE-2025-0001 · example-first@1.0 · LOW')).toBeVisible();
  expect(screen.getByText('CVE-2025-0001 · example-second@2.0 · HIGH')).toBeVisible();
  expect(screen.getByText('private-key · src/.env:3')).toBeVisible();
  expect(screen.getByText('docker-no-user · Dockerfile:3')).toBeVisible();
  expect(screen.queryByText(/Не включено:/)).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'К находке' })).not.toBeInTheDocument();
  const [[path, init]] = submits();
  expect(path).toBe(`${endpoint}/advisory-all`);
  expect(JSON.parse(String(init.body))).toEqual({
    intent: 'explicit',
    reportVersion: fullVersion,
    consent: { accepted: true, policyVersion },
  });
});

it('binds the answer to its commit and jumps to cited findings of every check', async () => {
  const fullVersion = 'e'.repeat(64);
  const explanation = ['Сверьте перечисленные находки с исходным отчётом.'];
  const citations = [['advisory-2', 'secret-1', 'config-1', 'advisory-99']];
  const selection = { totalFindings: 4, selectedFindings: 4, omittedFindings: 0 };
  const onShowFinding = vi.fn();
  mockFetch((findingId, init) => {
    if (findingId !== 'advisory-all') return json(context(findingId));
    return init.method === 'GET'
      ? json(context(findingId, { reportVersion: fullVersion, citations: null, findingCount: 4, selection }))
      : json({
          scanId,
          findingId,
          reportVersion: fullVersion,
          explanation,
          citations,
          findingCount: 4,
          selection,
        });
  });
  open(onShowFinding);
  const user = userEvent.setup({ skipHover: true });
  await chooseScanSelect(select(), fullReportOption, user);

  const panel = screen.getByRole('region', { name: 'Объяснение Luna' });
  expect(within(panel).getByRole('link', { name: /example\/project/ })).toHaveAttribute(
    'href',
    report.commitUrl,
  );
  expect(within(panel).getByText('bbbbbbb')).toBeVisible();
  expect(within(panel).getByText('В отчёте 4 находки: 2 уязвимости, 1 возможный секрет и 1 замечание к настройкам.')).toBeVisible();
  const severities = within(within(panel).getByRole('list', { name: 'Уязвимости по серьёзности' }));
  expect(severities.getByText('Низкая')).toBeVisible();
  expect(severities.getByText('Высокая')).toBeVisible();
  expect(within(panel).getByText('Проверка неполная')).toBeVisible();

  await user.click(
    screen.getByRole('checkbox', {
      name: 'Разрешаю передать данные полного отчёта в ModuleAPI и списать стоимость из бюджета.',
    }),
  );
  await user.click(await send());
  expect(await screen.findByText(explanation[0])).toBeVisible();

  await user.click(
    screen.getByRole('button', { name: /К находке: CVE-2025-0001 · example-second@2\.0 · HIGH/ }),
  );
  expect(onShowFinding).toHaveBeenLastCalledWith(1, undefined);
  await user.click(screen.getByRole('button', { name: /К находке: private-key · src\/\.env:3/ }));
  expect(onShowFinding).toHaveBeenLastCalledWith(0, 'secrets');
  await user.click(screen.getByRole('button', { name: /К находке: docker-no-user · Dockerfile:3/ }));
  expect(onShowFinding).toHaveBeenLastCalledWith(0, 'configuration');
  expect(screen.getByText('advisory-99')).toBeVisible();
  expect(screen.queryByRole('button', { name: /advisory-99/ })).not.toBeInTheDocument();
});

it('opens full rules with a local return URL and without saving consent or starting a request', async () => {
  const { fetch, submits } = mockFetch((findingId) => json(context(findingId)));
  open();
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Условия запроса' }));
  const terms = screen.getByRole('dialog', { name: 'Условия запроса Luna' });
  await user.click(within(terms).getByRole('link', { name: 'Полные правила сервиса' }));
  expect(await screen.findByRole('heading', { name: `Возврат к отчёту: ${reportUrl}` })).toBeVisible();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(submits()).toHaveLength(0);
});

it('gives focus to the result when a reply removes an open terms dialog', async () => {
  let finish!: (response: Response) => void;
  const delayed = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  const { submits } = mockFetch((findingId, init) =>
    init.method === 'POST' ? delayed : json(context(findingId)),
  );
  open();
  const user = userEvent.setup();
  const action = await send();
  await user.click(consent());
  await user.click(action);
  await user.click(screen.getByRole('button', { name: 'Условия запроса' }));
  const terms = screen.getByRole('dialog', { name: 'Условия запроса Luna' });
  expect(within(terms).getByRole('button', { name: 'Закрыть' })).toHaveFocus();

  await act(async () =>
    finish(
      json({
        scanId,
        findingId: 'advisory-1',
        reportVersion: context('advisory-1').reportVersion,
        explanation: ['Пояснение по выбранной находке.'],
      }),
    ),
  );
  expect(terms).not.toBeInTheDocument();
  await waitFor(() => expect(savedHeading()).toHaveFocus());
  expect(submits()).toHaveLength(1);
});

it('discards an in-flight reply on selection change and does not send the same finding twice', async () => {
  let finish!: (response: Response) => void;
  const delayed = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  const oldText = 'Устаревший ответ по первой находке';
  const savedText = 'Сохранённое пояснение по второй находке';
  const { submits } = mockFetch((findingId, init) => {
    if (init.method === 'POST') return delayed;
    return json(context(findingId, findingId === 'advisory-2' ? { explanation: [savedText] } : {}));
  });
  open();
  const action = await send();
  fireEvent.click(consent());
  action.focus();
  fireEvent.click(action);
  fireEvent.click(action);
  expect(submits()).toHaveLength(1);
  expect(action).toHaveAttribute('aria-disabled', 'true');
  expect(action).not.toBeDisabled();
  expect(action).toHaveFocus();

  await chooseScanSelect(select(), secondFinding);
  expect(await screen.findByText(savedText)).toBeVisible();
  expect(select()).toHaveFocus();
  expect(submits()[0][1].signal?.aborted).toBe(true);
  await act(async () =>
    finish(
      json({
        scanId,
        findingId: 'advisory-1',
        reportVersion: context('advisory-1').reportVersion,
        explanation: [oldText],
      }),
    ),
  );
  expect(screen.queryByText(oldText)).not.toBeInTheDocument();
  await chooseScanSelect(select(), firstFinding);
  expect(screen.queryByText(savedText)).not.toBeInTheDocument();
  expect(await screen.findByText('Объяснение не получено.')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Запросить объяснение' })).not.toBeInTheDocument();
  expect(submits()).toHaveLength(1);
});

it.each(['the selector', 'the body'])(
  'leaves focus on %s after the user moves away during generation',
  async (destination) => {
    let finish!: (response: Response) => void;
    const delayed = new Promise<Response>((resolve) => {
      finish = resolve;
    });
    mockFetch((findingId, init) => (init.method === 'POST' ? delayed : json(context(findingId))));
    open();
    const action = await send();
    fireEvent.click(consent());
    action.focus();
    fireEvent.click(action);

    const selector = select();
    selector.focus();
    if (destination === 'the body') selector.blur();

    await act(async () =>
      finish(
        json({
          scanId,
          findingId: 'advisory-1',
          reportVersion: context('advisory-1').reportVersion,
          explanation: ['Пояснение по выбранной находке.'],
        }),
      ),
    );
    expect(savedHeading()).toBeVisible();
    expect(destination === 'the body' ? document.body : selector).toHaveFocus();
  },
);

it.each([
  ['unavailable', 'Объяснение недоступно.'],
  ['insufficient', 'Недостаточно бюджета.'],
  ['policy_fault', 'Не удалось рассчитать стоимость.'],
  ['already-sent', 'Запрос отправлен, ответа пока нет.'],
] as const)('shows %s distinctly and does not offer a send', async (admission, message) => {
  const { fetch, submits } = mockFetch((findingId) => json(context(findingId, { admission })));
  open();
  expect(await screen.findByText(message)).toBeVisible();
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(submits()).toHaveLength(0);
});

it('toasts a definite budget refusal without another check or a second POST', async () => {
  const errors = vi.spyOn(toast, 'error');
  const { fetch, submits } = mockFetch((findingId, init) =>
    init.method === 'POST' ? json({ errorCode: 'LLM_QUOTA_EXCEEDED' }, 429) : json(context(findingId)),
  );
  open();
  const action = await send();
  fireEvent.click(consent());
  action.focus();
  fireEvent.click(action);
  expect(await screen.findByText('Объяснение не получено.')).toHaveFocus();
  expect(errors.mock.calls.map(([text]) => text)).toEqual(['Достигнут лимит запросов или бюджета.']);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole('button', { name: 'Обновить статус' })).not.toBeInTheDocument();
  expect(submits()).toHaveLength(1);
});

it.each([true, false])('uses only bounded GETs after an ambiguous reply (saved: %s)', async (saved) => {
  const errors = vi.spyOn(toast, 'error');
  const explanation = ['Сохранённое пояснение после потери ответа.'];
  let reads = 0;
  const { fetch, submits } = mockFetch((findingId, init) => {
    if (init.method === 'POST') return json({}, 502);
    reads++;
    return json(context(findingId, saved && reads === 3 ? { explanation } : {}));
  });
  open();
  const action = await send();
  fireEvent.click(consent());
  fireEvent.click(action);

  if (saved) {
    expect(await screen.findByText(explanation[0], {}, { timeout: 5000 })).toBeVisible();
    expect(errors).not.toHaveBeenCalled();
  } else {
    await screen.findByText('Объяснение не получено.', {}, { timeout: 5000 });
    expect(errors.mock.calls.map(([text]) => text)).toEqual(['Не удалось получить ответ Luna.']);
  }
  const methods = fetch.mock.calls.map(([, request]) => request.method);
  expect(methods).toEqual(saved ? ['GET', 'POST', 'GET', 'GET'] : ['GET', 'POST', 'GET', 'GET', 'GET']);
  expect(submits()).toHaveLength(1);
  expect(screen.queryByRole('button', { name: 'Обновить статус' })).not.toBeInTheDocument();
});

it.each([true, false])('recovers the whole report and sources after 502 only for the submitted version (same: %s)', async (same) => {
  const text = 'Проверьте конфигурацию и назначение найденного ключа.';
  let submitted = false;
  const { fetch, submits } = mockFetch((findingId, init) => {
    if (findingId !== 'advisory-all') return json(context(findingId));
    if (init.method === 'POST') {
      submitted = true;
      return json({ errorCode: 'LLM_PROVIDER_UNAVAILABLE' }, 502);
    }
    return json(context(findingId, {
      reportVersion: (submitted && !same ? 'b' : 'a').repeat(64),
      findingCount: 4,
      selection: { totalFindings: 4, selectedFindings: 4, omittedFindings: 0 },
      explanation: submitted ? [text] : null,
      citations: submitted ? [['secret-1', 'config-1']] : null,
    }));
  });
  open();
  await chooseScanSelect(select(), fullReportOption, userEvent.setup({ skipHover: true }));
  const action = await send();
  fireEvent.click(screen.getByRole('checkbox', { name: /передать данные полного отчёта/ }));
  expect(submits()).toHaveLength(0);
  fireEvent.click(action);
  if (same) {
    expect(await screen.findByText(text)).toBeVisible();
    expect(screen.getByText('private-key · src/.env:3')).toBeVisible();
    expect(screen.getByText('docker-no-user · Dockerfile:3')).toBeVisible();
  } else {
    expect(await screen.findByText('Объяснение не получено.')).toBeVisible();
    expect(screen.queryByText(text)).not.toBeInTheDocument();
  }
  const calls = fetch.mock.calls.filter(([path]) => path === `${endpoint}/advisory-all`);
  expect(calls.map(([, request]) => request.method)).toEqual(['GET', 'POST', 'GET']);
  expect(submits()).toHaveLength(1);
});

it('rejects a response for a different finding or report version', async () => {
  mockFetch((findingId, init) =>
    init.method === 'GET'
      ? json(context('advisory-2'))
      : json({ scanId, findingId, reportVersion: 'stale', explanation: ['Неподходящий ответ'] }),
  );
  const { generation } = scanSession();
  const transport = createGitHubScanTransport({ generation, subject });
  const { signal } = new AbortController();
  await expect(transport.getLunaContext(scanId, 'advisory-1', signal)).rejects.toThrow('другой находки');
  await expect(
    transport.explainLuna(
      scanId,
      'advisory-1',
      {
        reportVersion: context('advisory-1').reportVersion,
        intent: 'explicit',
        consent: { accepted: true, policyVersion },
      },
      signal,
    ),
  ).rejects.toThrow('версии отчёта');
});
