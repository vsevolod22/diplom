import { findErrorToast, mountAiToasts, queryErrorToast } from './aiToasts';
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { toast } from 'sonner';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { GitHubLunaAnalysis, GitHubLunaLink } from '@/pages/scans/GitHubLunaAnalysis/GitHubLunaAnalysis';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import {
  createGitHubScanTransport,
  type GitHubLunaContext,
  type GitHubSourceReport,
} from '@/shared/api/scans/githubScanTransport';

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
    ...(findingId === 'advisory-all'
      ? {
          findingCount: 4,
          selection: { totalFindings: 4, selectedFindings: 4, omittedFindings: 0 },
        }
      : {}),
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

function open(
  onShowFinding?: (index: number, check?: 'secrets' | 'configuration') => void,
  reportOverride: GitHubSourceReport = report,
  onDiscussFinding: (opener: HTMLButtonElement, question: string) => void = vi.fn(),
) {
  mountAiToasts();
  const { generation } = scanSession();
  const transport = createGitHubScanTransport({ generation, subject });

  return render(
    <MemoryRouter initialEntries={[reportUrl]}>
      <QueryClientProvider client={client}>
        <Routes>
          <Route
            path="/scans/github/:scanId"
            element={
              <>
                <h2 id="github-status" tabIndex={-1}>
                  Статус проверки
                </h2>
                <GitHubLunaLink />
                <GitHubLunaAnalysis
                  scanId={scanId}
                  report={reportOverride}
                  scope={['live-scans', generation, subject]}
                  transport={transport}
                  onShowFinding={onShowFinding}
                  onDiscussFinding={onDiscussFinding}
                />
              </>
            }
          />
          <Route path="/agreement" element={<AgreementRoute />} />
        </Routes>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

const send = () => screen.findByRole('button', { name: 'Запросить платное объяснение' });
function submitPaid(action: HTMLElement) {
  fireEvent.click(action);
  fireEvent.click(screen.getByRole('button', { name: 'Подтвердить платный запрос' }));
}

const savedHeading = () => screen.getByRole('heading', { name: 'Сохранённое объяснение' });
const priorityRows = () =>
  within(screen.getByRole('list', { name: 'Приоритетные уязвимости' })).getAllByRole('listitem');

it('loads whole-report terms by default and shows critical CVE priorities without a single-CVE selector', async () => {
  const criticalReport: GitHubSourceReport = {
    ...report,
    vulnerabilities: {
      ...report.vulnerabilities,
      findings: [
        { ...report.vulnerabilities.findings[0], severity: 'LOW' },
        {
          ...report.vulnerabilities.findings[1],
          id: 'CVE-2023-45133',
          packageName: '@babel/traverse',
          installedVersion: '7.22.5',
          severity: 'CRITICAL',
        },
      ],
    },
  };
  const { fetch, submits } = mockFetch((findingId) => json(context(findingId)));
  open(undefined, criticalReport);
  expect(await send()).toBeEnabled();
  expect(fetch.mock.calls[0][0]).toBe(`${endpoint}/advisory-all`);
  expect(screen.queryByRole('combobox', { name: 'Что объяснить' })).not.toBeInTheDocument();
  expect(
    screen.getByText('В отчёте 4 находки: 2 уязвимости, 1 возможный секрет и 1 замечание к настройкам.'),
  ).toBeVisible();
  const rows = priorityRows();
  expect(rows).toHaveLength(2);
  expect(rows[0]).toHaveTextContent('CVE-2023-45133');
  expect(rows[0]).toHaveTextContent('@babel/traverse@7.22.5');
  expect(rows[0]).toHaveTextContent('Критическая');
  expect(
    within(rows[0]).getByRole('button', {
      name: 'Обсудить CVE-2023-45133 · @babel/traverse@7.22.5 в чате по отчёту',
    }),
  ).toBeVisible();
  expect(rows[1]).toHaveTextContent('CVE-2025-0001');
  expect(rows[1]).toHaveTextContent('example-first@1.0');
  expect(submits()).toHaveLength(0);
});

it('offers discussion of a priority CVE in the existing chat without sending', async () => {
  const onDiscuss = vi.fn();
  const { submits } = mockFetch((findingId) => json(context(findingId)));
  open(undefined, report, onDiscuss);
  await send();
  const rows = priorityRows();
  const chatButton = within(rows[0]).getByRole('button', {
    name: /Обсудить CVE-2025-0001 · example-second@2\.0/,
  });
  fireEvent.click(chatButton);
  expect(onDiscuss).toHaveBeenCalledTimes(1);
  expect(onDiscuss).toHaveBeenLastCalledWith(
    chatButton,
    'Разбери уязвимость CVE-2025-0001 в пакете example-second@2.0: насколько она критична и что проверить в первую очередь?',
  );
  const secondButton = within(rows[1]).getByRole('button', {
    name: /Обсудить CVE-2025-0001 · example-first@1\.0/,
  });
  fireEvent.click(secondButton);
  expect(onDiscuss).toHaveBeenCalledTimes(2);
  expect(onDiscuss).toHaveBeenLastCalledWith(
    secondButton,
    'Разбери уязвимость CVE-2025-0001 в пакете example-first@1.0: насколько она критична и что проверить в первую очередь?',
  );
  expect(submits()).toHaveLength(0);
});

it('sends a distinct CVE and package@version question from each of five discussion buttons', async () => {
  const findings = Array.from({ length: 5 }, (_, index) => ({
    manifest,
    id: `CVE-2026-000${index + 1}`,
    packageName: `example-pkg-${index + 1}`,
    installedVersion: `1.${index}.0`,
    fixedVersion: null,
    severity: 'HIGH' as const,
  }));
  const fiveReport: GitHubSourceReport = {
    ...report,
    vulnerabilities: { ...report.vulnerabilities, findings },
  };
  const onDiscuss = vi.fn();
  mockFetch((findingId) => json(context(findingId)));
  open(undefined, fiveReport, onDiscuss);
  await send();
  const buttons = within(screen.getByRole('list', { name: 'Приоритетные уязвимости' })).getAllByRole(
    'button',
    {
      name: /^Обсудить CVE-2026-/,
    },
  );
  expect(buttons).toHaveLength(5);
  const questions: string[] = [];
  buttons.forEach((button, index) => {
    fireEvent.click(button);
    const [opener, question] = onDiscuss.mock.calls.at(-1)!;
    expect(opener).toBe(button);
    expect(question).toContain(`CVE-2026-000${index + 1}`);
    expect(question).toContain(`example-pkg-${index + 1}@1.${index}.0`);
    questions.push(question);
  });
  expect(new Set(questions).size).toBe(5);
  expect(onDiscuss).toHaveBeenCalledTimes(5);
});

it('focuses Luna from the report and returns to report status without sending a request', async () => {
  const { submits } = mockFetch((findingId) => json(context(findingId)));
  open();
  await send();
  const luna = screen.getByRole('region', { name: 'Объяснение Luna' });
  fireEvent.click(screen.getByRole('link', { name: 'Разовое объяснение Luna' }));
  expect(luna).toHaveFocus();
  fireEvent.click(within(luna).getByRole('link', { name: 'К началу отчёта' }));
  expect(screen.getByRole('heading', { name: 'Статус проверки' })).toHaveFocus();
  expect(submits()).toHaveLength(0);
});

it('loads whole-report terms and sends only the consent envelope after an explicit click', async () => {
  const timeout = vi.spyOn(AbortSignal, 'timeout');
  const onShowFinding = vi.fn();
  const explanation = ['Сверьте критические уязвимости и возможный секрет с отчётом.'];
  const citations = [['advisory-2', 'secret-1']];
  const selection = { totalFindings: 4, selectedFindings: 4, omittedFindings: 0 };
  let saved = false;
  const { fetch, submits } = mockFetch((findingId, init) => {
    if (init.method === 'GET') {
      return json(context(findingId, saved ? { admission: 'already-sent', explanation, citations } : {}));
    }

    saved = true;

    return json({
      scanId,
      findingId,
      reportVersion: context(findingId).reportVersion,
      explanation,
      citations,
      findingCount: 4,
      selection,
    });
  });

  const view = open(onShowFinding);
  expect(await send()).toBeEnabled();
  const panel = screen.getByRole('region', { name: 'Объяснение Luna' });
  expect(panel).toHaveAttribute('id', 'github-luna-analysis');
  expect(panel).toHaveAttribute('tabindex', '-1');
  expect(fetch.mock.calls[0][0]).toBe(`${endpoint}/advisory-all`);
  expect(screen.queryByRole('combobox', { name: 'Что объяснить' })).not.toBeInTheDocument();
  expect(within(panel).queryByRole('checkbox')).toBeNull();
  expect(panel).not.toHaveTextContent(/Оценка стоимости|Доступно по общему лимиту|Условия запроса/);
  expect(screen.queryByRole('button', { name: 'К находке' })).not.toBeInTheDocument();
  expect(await send()).toBeEnabled();
  expect(submits()).toHaveLength(0);

  const action = await send();
  action.focus();
  submitPaid(action);

  expect(await screen.findByText(explanation[0])).toBeVisible();
  await waitFor(() => expect(savedHeading()).toHaveFocus());
  expect(submits()).toHaveLength(1);
  const [[path, init]] = submits();
  expect(path).toBe(`${endpoint}/advisory-all`);
  expect(JSON.parse(String(init.body))).toEqual({
    intent: 'explicit',
    reportVersion: context('advisory-all').reportVersion,
    consent: { accepted: true, policyVersion },
  });
  expect(timeout).toHaveBeenCalledWith(95_000);
  expect(screen.queryByRole('button', { name: 'Запросить платное объяснение' })).not.toBeInTheDocument();
  expect(within(panel).queryByText(/ModuleAPI/)).not.toBeInTheDocument();
  expect(screen.getByText('CVE-2025-0001 · example-second@2.0 · HIGH')).toBeVisible();
  expect(screen.getByText('private-key · src/.env:3')).toBeVisible();
  fireEvent.click(
    screen.getByRole('button', { name: /К находке: CVE-2025-0001 · example-second@2\.0 · HIGH/ }),
  );
  expect(onShowFinding).toHaveBeenCalledExactlyOnceWith(1, undefined);
  expect(submits()).toHaveLength(1);

  view.unmount();
  open();
  expect(await screen.findByText(explanation[0])).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Запросить платное объяснение' })).not.toBeInTheDocument();
  expect(savedHeading()).toBeVisible();
  expect(submits()).toHaveLength(1);
});

it('renders cited advisories, secrets and configuration in the whole-report answer', async () => {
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
  expect(await send()).toBeEnabled();
  expect(fetch.mock.calls[0][0]).toBe(`${endpoint}/advisory-all`);
  const action = await send();
  submitPaid(action);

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
    if (findingId !== 'advisory-all') {
      return json(context(findingId));
    }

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

  const panel = screen.getByRole('region', { name: 'Объяснение Luna' });
  expect(within(panel).getByRole('link', { name: /example\/project/ })).toHaveAttribute(
    'href',
    report.commitUrl,
  );
  expect(within(panel).getByText('bbbbbbb')).toBeVisible();
  expect(
    within(panel).getByText(
      'В отчёте 4 находки: 2 уязвимости, 1 возможный секрет и 1 замечание к настройкам.',
    ),
  ).toBeVisible();
  const severities = within(within(panel).getByRole('list', { name: 'Уязвимости по серьёзности' }));
  expect(severities.getByText('Низкая')).toBeVisible();
  expect(severities.getByText('Высокая')).toBeVisible();
  expect(within(panel).getByText('Проверка неполная')).toBeVisible();

  await send();
  await user.click(await send());
  await user.keyboard('{Tab}{Enter}');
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

it('keeps the explicit paid action separate from loading the report', async () => {
  const { fetch, submits } = mockFetch((findingId) => json(context(findingId)));
  open();
  expect(await send()).toBeEnabled();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(submits()).toHaveLength(0);
});

it('shows partial coverage before consent and never submits on retry, repeated activation or cancellation', async () => {
  let unavailable = true;
  const { submits } = mockFetch((id) =>
    unavailable
      ? json({}, 429)
      : json(
          context(id, {
            selection: { totalFindings: 4, selectedFindings: 3, omittedFindings: 1 },
          }),
        ),
  );
  open();
  const retry = await screen.findByRole('button', { name: 'Загрузить условия' });
  unavailable = false;
  fireEvent.click(retry, { detail: 1, clientX: 100, clientY: 100 });
  const action = await send();
  expect(screen.getByText('В разбор войдут 3 из 4 находок.')).toBeVisible();
  fireEvent.click(action, { detail: 2, clientX: 100, clientY: 100 });
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(action, { detail: 1, clientX: 200, clientY: 200 });
  expect(screen.getByRole('dialog')).toHaveTextContent('Это платный запрос');
  const cancel = screen.getByRole('button', { name: 'Отмена' });
  expect(cancel).toHaveFocus();
  const confirm = screen.getByRole('button', { name: 'Подтвердить платный запрос' });
  fireEvent.click(confirm, { detail: 1, clientX: 200, clientY: 200 });
  fireEvent.click(confirm, { detail: 2, clientX: 400, clientY: 400 });
  expect(submits()).toHaveLength(0);
  expect(cancel).toHaveFocus();
  fireEvent.click(cancel);
  await waitFor(() => expect(action).toHaveFocus());
  expect(submits()).toHaveLength(0);
});

it('gives focus to the result after keyboard activation', async () => {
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
  action.focus();
  await user.keyboard('{Enter}');
  expect(submits()).toHaveLength(0);
  await user.keyboard('{Tab}{Enter}');

  await act(async () =>
    finish(
      json({
        scanId,
        findingId: 'advisory-all',
        reportVersion: context('advisory-all').reportVersion,
        explanation: ['Пояснение по всему отчёту.'],
        citations: [['advisory-1']],
        findingCount: 4,
        selection: { totalFindings: 4, selectedFindings: 4, omittedFindings: 0 },
      }),
    ),
  );
  await waitFor(() => expect(savedHeading()).toHaveFocus());
  expect(submits()).toHaveLength(1);
});

it('ignores a repeated click and keeps one paid POST while a reply is in flight', async () => {
  let finish!: (response: Response) => void;
  const delayed = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  const savedText = 'Сохранённое пояснение по всему отчёту.';
  const { submits } = mockFetch((findingId, init) =>
    init.method === 'POST' ? delayed : json(context(findingId)),
  );
  open();
  const action = await send();
  action.focus();
  submitPaid(action);
  fireEvent.click(action);
  expect(submits()).toHaveLength(1);
  expect(action).toHaveAttribute('aria-disabled', 'true');
  expect(action).not.toBeDisabled();
  await waitFor(() => expect(action).toHaveFocus());

  await act(async () =>
    finish(
      json({
        scanId,
        findingId: 'advisory-all',
        reportVersion: context('advisory-all').reportVersion,
        explanation: [savedText],
        citations: [['advisory-1']],
        findingCount: 4,
        selection: { totalFindings: 4, selectedFindings: 4, omittedFindings: 0 },
      }),
    ),
  );
  expect(await screen.findByText(savedText)).toBeVisible();
  expect(savedHeading()).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Запросить платное объяснение' })).not.toBeInTheDocument();
  expect(submits()).toHaveLength(1);
});

it.each(['the report link', 'the body'])(
  'leaves focus on %s after the user moves away during generation',
  async (destination) => {
    let finish!: (response: Response) => void;
    const delayed = new Promise<Response>((resolve) => {
      finish = resolve;
    });
    mockFetch((findingId, init) => (init.method === 'POST' ? delayed : json(context(findingId))));
    open();
    const action = await send();
    action.focus();
    submitPaid(action);
    await waitFor(() => expect(action).toHaveFocus());

    const panel = screen.getByRole('region', { name: 'Объяснение Luna' });
    const target = within(panel).getByRole('link', { name: 'К началу отчёта' });
    target.focus();

    if (destination === 'the body') {
      target.blur();
    }

    await act(async () =>
      finish(
        json({
          scanId,
          findingId: 'advisory-all',
          reportVersion: context('advisory-all').reportVersion,
          explanation: ['Пояснение по всему отчёту.'],
          citations: [['advisory-1']],
          findingCount: 4,
          selection: { totalFindings: 4, selectedFindings: 4, omittedFindings: 0 },
        }),
      ),
    );
    expect(savedHeading()).toBeVisible();
    expect(destination === 'the body' ? document.body : target).toHaveFocus();
  },
);

it.each([
  ['unavailable', 'Объяснение недоступно.'],
  ['insufficient', 'Недостаточно бюджета.'],
  ['policy_fault', 'Не удалось рассчитать стоимость.'],
  ['already-sent', 'Запрос принят'],
] as const)('shows %s distinctly and does not offer a send', async (admission, message) => {
  const { fetch, submits } = mockFetch((findingId) => json(context(findingId, { admission })));
  open();
  expect(await screen.findByText(message)).toBeVisible();
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(submits()).toHaveLength(0);
});

it('shows a definite budget refusal once without another check or a second POST', async () => {
  const errors = vi.spyOn(toast, 'error');
  const { fetch, submits } = mockFetch((findingId, init) =>
    init.method === 'POST' ? json({ errorCode: 'LLM_QUOTA_EXCEEDED' }, 429) : json(context(findingId)),
  );
  open();
  const action = await send();
  action.focus();
  submitPaid(action);
  expect(await findErrorToast('Достигнут лимит запросов или бюджета.')).toBeVisible();
  expect(errors).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole('button', { name: 'Обновить статус' })).not.toBeInTheDocument();
  expect(submits()).toHaveLength(1);
});

it.each([true, false])('uses only bounded GETs after an ambiguous reply (saved: %s)', async (saved) => {
  const errors = vi.spyOn(toast, 'error');
  const explanation = ['Сохранённое пояснение после потери ответа.'];
  let reads = 0;
  const { fetch, submits } = mockFetch((findingId, init) => {
    if (init.method === 'POST') {
      return json({}, 502);
    }

    reads++;

    return json(context(findingId, saved && reads === 3 ? { explanation, citations: [['advisory-1']] } : {}));
  });
  open();
  const action = await send();
  submitPaid(action);

  if (saved) {
    expect(await screen.findByText(explanation[0], {}, { timeout: 5000 })).toBeVisible();
    expect(errors).not.toHaveBeenCalled();
  } else {
    expect(await screen.findByText('Статус запроса неизвестен', {}, { timeout: 5000 })).toBeVisible();
    expect(errors).not.toHaveBeenCalled();
  }

  const methods = fetch.mock.calls.map(([, request]) => request.method);
  expect(methods).toEqual(saved ? ['GET', 'POST', 'GET', 'GET'] : ['GET', 'POST', 'GET', 'GET', 'GET']);
  expect(submits()).toHaveLength(1);
  expect(screen.queryByRole('button', { name: 'Обновить статус' })).not.toBeInTheDocument();
});

it.each([true, false])(
  'recovers the whole report and sources after 502 only for the submitted version (same: %s)',
  async (same) => {
    const text = 'Проверьте конфигурацию и назначение найденного ключа.';
    let submitted = false;
    const { fetch, submits } = mockFetch((findingId, init) => {
      if (findingId !== 'advisory-all') {
        return json(context(findingId));
      }

      if (init.method === 'POST') {
        submitted = true;

        return json({ errorCode: 'LLM_PROVIDER_UNAVAILABLE' }, 502);
      }

      return json(
        context(findingId, {
          reportVersion: (submitted && !same ? 'b' : 'a').repeat(64),
          findingCount: 4,
          selection: { totalFindings: 4, selectedFindings: 4, omittedFindings: 0 },
          explanation: submitted ? [text] : null,
          citations: submitted ? [['secret-1', 'config-1']] : null,
        }),
      );
    });
    open();
    const action = await send();
    expect(submits()).toHaveLength(0);
    submitPaid(action);

    if (same) {
      expect(await screen.findByText(text)).toBeVisible();
      expect(screen.getByText('private-key · src/.env:3')).toBeVisible();
      expect(screen.getByText('docker-no-user · Dockerfile:3')).toBeVisible();
    } else {
      expect(await screen.findByText('Статус запроса неизвестен')).toBeVisible();
      expect(screen.queryByText(text)).not.toBeInTheDocument();
    }

    const calls = fetch.mock.calls.filter(([path]) => path === `${endpoint}/advisory-all`);
    expect(calls.map(([, request]) => request.method)).toEqual(['GET', 'POST', 'GET']);
    expect(submits()).toHaveLength(1);
  },
);

it('distinguishes upstream HTTP 502 from a saved one-shot explanation; checking status makes only a GET', async () => {
  const { fetch, submits } = mockFetch((findingId, init) => {
    if (init.method === 'POST') {
      const failure = json({ errorCode: 'LLM_PROVIDER_UNAVAILABLE' }, 502);
      failure.headers.set('X-LLM-Failure-Phase', 'headers');
      failure.headers.set('X-LLM-Failure-Reason', 'http_error');
      failure.headers.set('X-LLM-Provider-Status', '502');
      failure.headers.set('X-LLM-Attempt-Usage', 'unconfirmed');

      return failure;
    }

    return json(context(findingId));
  });
  open();
  const action = await send();
  submitPaid(action);

  expect(await screen.findByText('Статус запроса неизвестен')).toBeVisible();
  expect(screen.queryByRole('heading', { name: 'Сохранённое объяснение' })).not.toBeInTheDocument();
  expect(fetch.mock.calls.map(([, request]) => request.method)).toEqual(['GET', 'POST']);
  fireEvent.click(screen.getByRole('button', { name: 'Проверить статус' }));
  expect(await screen.findByText('Статус запроса неизвестен')).toBeVisible();
  await waitFor(() =>
    expect(fetch.mock.calls.map(([, request]) => request.method)).toEqual(['GET', 'POST', 'GET']),
  );
  expect(submits()).toHaveLength(1);
  expect(screen.queryByRole('button', { name: 'Запросить платное объяснение' })).not.toBeInTheDocument();
});

it.each([503, 429])('recovers unavailable Luna terms via a visible GET retry after %i', async (status) => {
  const errors = vi.spyOn(toast, 'error');
  let unavailable = true;
  const { fetch, submits } = mockFetch((findingId) =>
    unavailable ? json({}, status) : json(context(findingId)),
  );
  open();
  const retry = await screen.findByRole('button', { name: 'Загрузить условия' });
  expect(fetch).toHaveBeenCalledTimes(status === 503 ? 2 : 1);
  expect(
    await findErrorToast(
      status === 503 ? 'Не удалось загрузить условия запроса.' : 'Достигнут лимит запросов или бюджета.',
    ),
  ).toBeVisible();
  expect(errors).toHaveBeenCalledTimes(1);
  unavailable = false;
  retry.focus();
  fireEvent.click(retry);
  expect(await send()).toBeEnabled();
  expect(await send()).toHaveFocus();
  expect(submits()).toHaveLength(0);
});

it.each([503, 429])(
  'checks not-dispatched Luna status without a POST and preserves the %i send guard',
  async (status) => {
    const { submits } = mockFetch((findingId, init) => {
      if (init.method !== 'POST') {
        return json(context(findingId));
      }

      const refusal = json({}, status);
      refusal.headers.set('X-LLM-Attempt-Usage', 'not-dispatched');

      return refusal;
    });
    open();
    const action = await send();
    submitPaid(action);
    expect(await findErrorToast('Запрос не отправлен.')).toBeVisible();
    const check = screen.getByRole('button', { name: 'Проверить статус' });
    check.focus();
    fireEvent.click(check);

    if (status === 503) {
      expect(await send()).toBeEnabled();
      expect(screen.queryByRole('checkbox')).toBeNull();
      expect(await send()).toHaveFocus();
    } else {
      await waitFor(() => expect(check).toHaveAccessibleName('Проверить статус'));
      expect(screen.queryByRole('button', { name: 'Запросить платное объяснение' })).not.toBeInTheDocument();
    }

    expect(submits()).toHaveLength(1);
  },
);

it('distinguishes a failed status read from registration and focuses the saved explanation after recovery', async () => {
  const user = userEvent.setup();
  let read: 'fits' | 'fail' | 'registered' | 'saved' = 'fits';
  const { fetch, submits } = mockFetch((findingId, init) => {
    if (init.method === 'POST') {
      const refusal = json({}, 502);
      refusal.headers.set('X-LLM-Failure-Phase', 'headers');
      refusal.headers.set('X-LLM-Failure-Reason', 'http_error');
      refusal.headers.set('X-LLM-Provider-Status', '502');

      return refusal;
    }

    if (read === 'fail') {
      return json({}, 503);
    }

    if (read === 'fits') {
      return json(context(findingId));
    }

    return json(
      context(findingId, {
        admission: 'already-sent',
        explanation: read === 'saved' ? ['Объяснение доступно.'] : null,
        citations: read === 'saved' ? [['advisory-1']] : null,
      }),
    );
  });
  open();
  const action = await send();
  submitPaid(action);
  expect(await screen.findByText('Статус запроса неизвестен')).toBeVisible();
  const check = screen.getByRole('button', { name: 'Проверить статус' });
  check.focus();
  read = 'fail';
  await user.keyboard('{Enter}');
  await waitFor(() => expect(check).toHaveAccessibleName('Проверить статус'));
  expect(screen.getByText('Статус запроса неизвестен')).toBeVisible();
  expect(check).toHaveFocus();
  read = 'registered';
  await user.keyboard('{Enter}');
  expect(await screen.findByText('Запрос принят')).toBeVisible();
  expect(screen.queryByText('Статус запроса неизвестен')).toBeNull();
  await waitFor(() => expect(queryErrorToast()).toBeNull());
  expect(check).toHaveFocus();
  read = 'saved';
  await user.keyboard('{Enter}');
  expect(await screen.findByRole('heading', { name: 'Сохранённое объяснение' })).toHaveFocus();
  expect(submits()).toHaveLength(1);
  expect(fetch.mock.calls.map(([, request]) => request.method)).toEqual(['GET', 'POST', 'GET', 'GET', 'GET']);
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
