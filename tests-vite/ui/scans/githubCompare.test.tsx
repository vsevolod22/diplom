import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { toast } from 'sonner';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LiveScanSession } from '@/features/scans/ui/LiveScanSession/LiveScanSession';
import { prepareGitHubReport } from '@/features/report-pdf/model/githubReportDocument';
import { GitHubComparePage } from '@/pages/scans/GitHubComparePage';
import { compareGitHubVulnerabilities } from '@/pages/scans/github-compare/githubComparison';
import { BROWSER_SESSION_QUERY_KEY } from '@/shared/api/auth/readBrowserSession';
import { transitionScanSession } from '@/shared/api/auth/scanSession';
import type { GitHubScan, GitHubSourceReport } from '@/shared/api/scans/githubScanTransport';
import './scanSelectTestUtils';

const endpoint = '/api/v1/browser/github-scans';
const baselineId = '00000000-0000-4000-8000-000000000001';
const candidateId = '00000000-0000-4000-8000-000000000002';
const otherId = '00000000-0000-4000-8000-000000000003';
const timestamp = '2026-12-10T10:00:00.000Z';
const repo = 'https://github.com/owner/commit';
const manifest = 'app/package-lock.json';
const otherManifest = 'tools/package-lock.json';
const baseline = {
  scanId: baselineId,
  commitUrl: `${repo}/commit/${'a'.repeat(40)}`,
  state: 'completed',
  createdAt: timestamp,
} as const;
const candidate = {
  ...baseline,
  scanId: candidateId,
  commitUrl: `${repo}/commit/${'b'.repeat(40)}`,
} as const;
const other = {
  ...baseline,
  scanId: otherId,
  commitUrl: `${repo}/commit/${'c'.repeat(40)}`,
} as const;
const deepLink = `?baseline=${baselineId}&candidate=${candidateId}`;
const savedCheck = { outcome: 'checked', inspectedFiles: 2, findings: [] } as const;
const opaqueReference = `git-file-${'d'.repeat(64)}`;

let client: QueryClient;
let owner: string;

function report(scan: GitHubScan, overrides: Partial<GitHubSourceReport> = {}): GitHubSourceReport {
  return {
    version: 1,
    commitUrl: scan.commitUrl,
    archiveSha256: 'e'.repeat(64),
    checkedAt: timestamp,
    trackedFiles: 2,
    inspectedFiles: 2,
    omittedFiles: 0,
    dependencies: { outcome: 'checked', lockfiles: [manifest, otherManifest], packages: [] },
    vulnerabilities: { outcome: 'checked', dbUpdatedAt: timestamp, findings: [] },
    configuration: { ...savedCheck, findings: [] },
    secrets: { ...savedCheck, findings: [] },
    ...overrides,
  };
}

function advisory(
  id: string,
  overrides: Partial<GitHubSourceReport['vulnerabilities']['findings'][number]> = {},
) {
  return {
    manifest,
    id,
    packageName: 'fixture-kit',
    installedVersion: '1.0.0',
    fixedVersion: null,
    severity: 'MEDIUM' as const,
    ...overrides,
  };
}

const json = (body: object, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const history = (scans: GitHubScan[] = [], nextCursor: string | null = null) => json({ scans, nextCursor });

function mockReads(respond: (path: string, init?: RequestInit) => Response | Promise<Response>) {
  const unexpected: string[] = [];
  const fetch = vi.fn(async (path: string, init?: RequestInit) => {
    if (path === '/api/v1/auth/me') return json({ id: owner, email: `${owner}@example.invalid` });
    if (init?.method !== 'GET') unexpected.push(`${init?.method} ${path}`);
    return respond(path, init);
  });
  vi.stubGlobal('fetch', fetch);
  return {
    paths: () => fetch.mock.calls.map(([path]) => path).filter((path) => path.startsWith(endpoint)),
    unexpected,
  };
}

function open(search = '') {
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/scans/github/compare${search}`]}>
        <LiveScanSession>
          <GitHubComparePage />
        </LiveScanSession>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const compareButton = () => screen.getByRole('button', { name: 'Сравнить' });
const resultName = 'Результаты сравнения';

beforeEach(() => {
  client = new QueryClient();
  owner = 'github-comparison-fixture-owner';
});

afterEach(() => {
  cleanup();
  transitionScanSession(null, client, true);
  client.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('distinguishes nanosecond changes from formatting differences on repeated comparison', async () => {
  const before = report(baseline);
  const after = report(candidate);
  after.vulnerabilities.dbUpdatedAt = '2026-12-10T10:00:00Z';
  mockReads((path) => {
    if (path === endpoint) return history([baseline, candidate]);
    if (path === `${endpoint}/${baselineId}`) return json({ ...baseline, report: before });
    if (path === `${endpoint}/${candidateId}`) return json({ ...candidate, report: after });
    throw new Error('Unexpected request');
  });
  open(deepLink);
  fireEvent.click(await screen.findByRole('button', { name: 'Сравнить' }));
  expect(await screen.findByText('Уязвимостей не найдено.')).toBeVisible();
  expect(screen.getByText(/База обновлена:/)).toBeVisible();
  after.vulnerabilities.dbUpdatedAt = '2026-12-10T10:00:00.000000001Z';
  fireEvent.click(compareButton());
  expect(await screen.findByRole('note')).toHaveTextContent('Разные даты обновления базы');
  expect(screen.queryByText('Уязвимостей не найдено.')).toBeNull();
});

it('does not present missing lockfiles as a clean npm check in PDF', () => {
  const saved = report(baseline, { dependencies: { outcome: 'checked', lockfiles: [], packages: [] } });
  const pdf = prepareGitHubReport({ ...baseline, report: saved });
  expect(pdf.coverage.find(({ label }) => label === 'Уязвимости npm')).toMatchObject({
    tone: 'warning', result: 'Нет lock-файлов для проверки',
  });
});

it('loads a deep-linked pair only on submit, compares stable alert identities, and links both source reports', async () => {
  const previous = report(baseline, {
    vulnerabilities: {
      outcome: 'checked',
      dbUpdatedAt: timestamp,
      findings: [
        advisory('CVE-2026-1001'),
        advisory('CVE-2026-1002', { fixedVersion: '2.0.0' }),
        advisory('CVE-2026-1003', { packageName: 'unconfirmed-kit', fixedVersion: '2.0.0' }),
        advisory('CVE-2026-1004', { fixedVersions: ['1.1.0', '2.0.0'] }),
        advisory('CVE-2026-1005', { fixedVersions: ['1.1.0', '2.0.1'] }),
      ],
    },
  });
  const next = report(candidate, {
    dependencies: {
      outcome: 'checked',
      lockfiles: [manifest, otherManifest],
      packages: [{ manifest, name: 'fixture-kit', version: '2.0.0' }],
    },
    vulnerabilities: {
      outcome: 'checked',
      dbUpdatedAt: timestamp,
      findings: [
        advisory('cve-2026-1001', { installedVersion: '2.0.0' }),
        advisory('CVE-2026-1001', { manifest: otherManifest }),
        advisory('CVE-2026-1001', { packageName: 'different-kit' }),
      ],
    },
  });
  const { paths, unexpected } = mockReads((path) => {
    if (path === endpoint) return history([candidate]);
    if (path === `${endpoint}/${baselineId}`) return json({ ...baseline, report: previous });
    if (path === `${endpoint}/${candidateId}`) return json({ ...candidate, report: next });
    throw new Error('Unexpected request');
  });
  open(deepLink);
  expect(await screen.findByRole('combobox', { name: 'Исходный отчёт' })).toHaveTextContent(
    'Отчёт по ссылке',
  );
  await waitFor(() => expect(paths()).toEqual([endpoint]));
  expect(screen.queryByRole('region', { name: resultName })).not.toBeInTheDocument();

  fireEvent.click(compareButton());
  const result = await screen.findByRole('region', { name: resultName });
  expect(within(result).queryByRole('note')).not.toBeInTheDocument();
  for (const sha of ['a'.repeat(40), 'b'.repeat(40)]) {
    expect(within(result).getByTitle(sha)).toHaveTextContent(sha.slice(0, 12));
  }
  expect(within(result).getAllByText('Завершён', { exact: true })).toHaveLength(2);
  const vulnerabilities = within(result).getByRole('region', { name: 'Уязвимости зависимостей' });
  const group = (title: string) => within(vulnerabilities).getByText(title).closest('details');
  expect(group('В обоих отчётах · 1')).toHaveTextContent('Версии во втором отчёте: 2.0.0');
  expect(group('Новые находки · 2')).toHaveTextContent(otherManifest);
  expect(group('Новые находки · 2')).toHaveTextContent('different-kit');
  expect(group('Исправлены · 2')).toHaveTextContent('CVE-2026-1002');
  expect(group('Исправлены · 2')).toHaveTextContent('CVE-2026-1004');
  expect(group('Исправлены · 2')).toHaveTextContent('Версия с исправлением: 2.0.0');
  expect(group('Только в исходном отчёте · 2')).toHaveTextContent('CVE-2026-1003');
  expect(group('Только в исходном отчёте · 2')).toHaveTextContent('CVE-2026-1005');
  expect(within(result).getByRole('link', { name: 'Исходный отчёт' })).toHaveAttribute(
    'href',
    `/scans/github/${baselineId}`,
  );
  expect(within(result).getByRole('link', { name: 'Второй отчёт' })).toHaveAttribute(
    'href',
    `/scans/github/${candidateId}`,
  );
  expect(paths()).toEqual([endpoint, `${endpoint}/${baselineId}`, `${endpoint}/${candidateId}`]);
  expect(unexpected).toEqual([]);
});

it('identifies one-sided observations when coverage is partial and only displays opaque static references', async () => {
  const before = report(baseline, {
    vulnerabilities: {
      outcome: 'checked',
      dbUpdatedAt: timestamp,
      findings: [advisory('CVE-2026-1004', { fixedVersion: '2.0.0' })],
    },
    configuration: {
      ...savedCheck,
      findings: [{ ruleId: 'dockerfile-root-user', path: opaqueReference, line: 2 }],
    },
  });
  const after = report(candidate, {
    dependencies: {
      outcome: 'checked',
      lockfiles: [manifest, otherManifest],
      packages: [{ manifest, name: 'fixture-kit', version: '2.0.0' }],
    },
    vulnerabilities: { outcome: 'partial', dbUpdatedAt: timestamp, findings: [advisory('CVE-2026-1005')] },
    configuration: {
      outcome: 'partial',
      inspectedFiles: 1,
      findings: [
        { ruleId: 'dockerfile-root-user', path: opaqueReference, line: 20 },
        { ruleId: 'compose-privileged', path: 'non-opaque-fixture-file', line: 3 },
      ],
    },
  });
  mockReads((path) => {
    if (path === endpoint) return history();
    if (path === `${endpoint}/${baselineId}`) return json({ ...baseline, report: before });
    if (path === `${endpoint}/${candidateId}`) return json({ ...candidate, state: 'partial', report: after });
    throw new Error('Unexpected request');
  });
  open(deepLink);
  fireEvent.click(await screen.findByRole('button', { name: 'Сравнить' }));

  const result = within(await screen.findByRole('region', { name: resultName }));
  const note = result.getByRole('note', { name: 'Ограничения сравнения' });
  expect(result.getAllByRole('note')).toHaveLength(1);
  expect(note).toHaveTextContent('Второй отчёт: проверено частично (уязвимости, конфигурация)');
  expect(note).toHaveTextContent('конфигурация — находок без ID файла: 1');
  expect(note).toHaveTextContent('Подтвердить исправления уязвимостей нельзя.');
  expect(note).not.toHaveTextContent('Исходный отчёт:');
  expect(result.getByText('Частичный результат', { exact: true })).toBeVisible();
  const vulnerabilities = within(result.getByRole('region', { name: 'Уязвимости зависимостей' }));
  expect(vulnerabilities.getByText('Только в исходном отчёте · 1').closest('details')).toHaveTextContent(
    'CVE-2026-1004',
  );
  expect(vulnerabilities.getByText('Только во втором отчёте · 1').closest('details')).toHaveTextContent(
    'CVE-2026-1005',
  );
  expect(vulnerabilities.queryByText(/^Исправлены|^Новые находки|^В обоих отчётах/)).not.toBeInTheDocument();
  const configuration = within(result.getByRole('region', { name: 'Конфигурация' }));
  expect(configuration.getByText('В обоих отчётах · 1').closest('details')).toHaveTextContent(
    opaqueReference,
  );
  expect(configuration.getByText('Только во втором отчёте · 1').closest('details')).toHaveTextContent(
    'ID файла недоступен.',
  );
  expect(configuration.queryByText(/^Только в исходном отчёте/)).not.toBeInTheDocument();
  expect(result.getByRole('region', { name: 'Возможные секреты' })).toHaveTextContent('Находок нет.');
  expect(screen.queryByText('non-opaque-fixture-file', { exact: false })).not.toBeInTheDocument();
});

it.each([
  ['secrets', 'Возможные секреты', 'github-token-format'],
  ['configuration', 'Конфигурация', 'dockerfile-root-user'],
] as const)('uses safe static rule labels for %s', async (section, title, knownId) => {
  const baselineRule = 'unknown-baseline-rule-fixture';
  const candidateRule = 'unknown-candidate-rule-fixture';
  const common = { ruleId: knownId, path: opaqueReference, line: 2 };
  const staticCheck = (ruleId: string) => ({
    ...savedCheck,
    findings: [common, { ...common, ruleId, line: 3 }],
  });
  const before = report(baseline, { [section]: staticCheck(baselineRule) });
  const after = report(candidate, { [section]: staticCheck(candidateRule) });
  mockReads((path) => {
    if (path === endpoint) return history([baseline, candidate]);
    if (path === `${endpoint}/${baselineId}`) return json({ ...baseline, report: before });
    if (path === `${endpoint}/${candidateId}`) return json({ ...candidate, report: after });
    throw new Error('Unexpected request');
  });
  open(deepLink);
  fireEvent.click(await screen.findByRole('button', { name: 'Сравнить' }));

  const region = await screen.findByRole('region', { name: title });
  const group = (name: string) => within(region).getByText(name, { exact: true }).closest('details');
  expect(group('В обоих отчётах · 1')).toHaveTextContent(knownId);
  for (const name of ['Только в исходном отчёте · 1', 'Только во втором отчёте · 1']) {
    const oneSided = group(name);
    expect(oneSided).toHaveTextContent('Неизвестное правило');
    expect(oneSided).toHaveTextContent(`${section}-unrecognized-rule`);
    expect(oneSided).toHaveTextContent(opaqueReference);
  }
  expect(region).not.toHaveTextContent(baselineRule);
  expect(region).not.toHaveTextContent(candidateRule);
});

it.each([
  [
    'different database timestamp',
    { vulnerabilities: { outcome: 'checked', dbUpdatedAt: '2026-12-11T10:00:00Z', findings: [] } },
    `Разные даты обновления базы уязвимостей: исходный отчёт — ${timestamp}; второй — 2026-12-11T10:00:00Z.`,
  ],
  ['omitted archive file', { trackedFiles: 3, omittedFiles: 1 }, 'Второй отчёт: пропущено файлов: 1 из 3.'],
] satisfies [string, Partial<GitHubSourceReport>, string][])(
  'explains why a %s prevents fix confirmation',
  async (_case, overrides, reason) => {
    const before = report(baseline, {
      vulnerabilities: {
        outcome: 'checked',
        dbUpdatedAt: timestamp,
        findings: [advisory('CVE-2026-1002', { fixedVersion: '2.0.0' })],
      },
    });
    const after = report(candidate, {
      dependencies: {
        outcome: 'checked',
        lockfiles: [manifest, otherManifest],
        packages: [{ manifest, name: 'fixture-kit', version: '2.0.0' }],
      },
      ...overrides,
    });
    const comparison = compareGitHubVulnerabilities(before, after);
    expect(comparison.coverageGap).toBeTruthy();
    expect(comparison.fixed).toHaveLength(0);
    expect(comparison.onlyBaseline).toHaveLength(1);

    mockReads((path) => {
      if (path === endpoint) return history([baseline, candidate]);
      if (path === `${endpoint}/${baselineId}`) return json({ ...baseline, report: before });
      if (path === `${endpoint}/${candidateId}`) return json({ ...candidate, report: after });
      throw new Error('Unexpected request');
    });
    open(deepLink);
    fireEvent.click(await screen.findByRole('button', { name: 'Сравнить' }));

    const result = within(await screen.findByRole('region', { name: resultName }));
    expect(result.getByRole('note', { name: 'Ограничения сравнения' })).toHaveTextContent(reason);
    expect(result.queryByText(/^Исправлены|^Новые находки/)).not.toBeInTheDocument();
    expect(result.getByText('Только в исходном отчёте · 1').closest('details')).toHaveTextContent(
      'CVE-2026-1002',
    );
  },
);

it('explains a source-side static limit and keeps a supported dependency fix', async () => {
  const before = report(baseline, {
    secrets: {
      ...savedCheck,
      findings: [{ ruleId: 'github-token-format', path: null, line: 2 }],
    },
    vulnerabilities: {
      outcome: 'checked',
      dbUpdatedAt: timestamp,
      findings: [advisory('CVE-2026-1002', { fixedVersion: '2.0.0' })],
    },
  });
  const after = report(candidate, {
    dependencies: {
      outcome: 'checked',
      lockfiles: [manifest, otherManifest],
      packages: [{ manifest, name: 'fixture-kit', version: '2.0.0' }],
    },
  });
  mockReads((path) => {
    if (path === endpoint) return history([baseline, candidate]);
    if (path === `${endpoint}/${baselineId}`) return json({ ...baseline, report: before });
    if (path === `${endpoint}/${candidateId}`) return json({ ...candidate, report: after });
    throw new Error('Unexpected request');
  });
  open(deepLink);
  fireEvent.click(await screen.findByRole('button', { name: 'Сравнить' }));

  const result = within(await screen.findByRole('region', { name: resultName }));
  const note = result.getByRole('note', { name: 'Ограничения сравнения' });
  expect(note).toHaveTextContent('Исходный отчёт: возможные секреты — находок без ID файла: 1.');
  expect(note).not.toHaveTextContent('Подтвердить исправления уязвимостей нельзя.');
  expect(result.getByText('Исправлены · 1').closest('details')).toHaveTextContent('CVE-2026-1002');
});

it('paginates eligible reports and discards an in-flight pair when the selection changes', async () => {
  let originalSignal: AbortSignal | undefined;
  let completeOriginal!: (response: Response) => void;
  const original = new Promise<Response>((resolve) => {
    completeOriginal = resolve;
  });
  const { paths, unexpected } = mockReads((path, init) => {
    if (path === endpoint) {
      return history(
        [baseline, { ...other, scanId: '00000000-0000-4000-8000-000000000004', state: 'running' }],
        '12:9',
      );
    }
    if (path === `${endpoint}?cursor=12%3A9`) return history([candidate, other]);
    if (path === `${endpoint}/${baselineId}`) return json({ ...baseline, report: report(baseline) });
    if (path === `${endpoint}/${candidateId}`) {
      originalSignal = init?.signal ?? undefined;
      return original;
    }
    if (path === `${endpoint}/${otherId}`) return json({ ...other, report: report(other) });
    throw new Error('Unexpected request');
  });
  open();
  const user = userEvent.setup({ skipHover: true });
  fireEvent.click(await screen.findByRole('button', { name: 'Показать ещё' }));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Показать ещё' })).not.toBeInTheDocument());
  const baselineChoice = screen.getByRole('combobox', { name: 'Исходный отчёт' });
  const candidateChoice = screen.getByRole('combobox', { name: 'Второй отчёт' });
  await user.click(baselineChoice);
  expect(screen.queryByRole('option', { name: /Выполняется/ })).not.toBeInTheDocument();
  await user.click(screen.getByRole('option', { name: /^aaaaaaaaaaaa / }));
  await user.click(candidateChoice);
  const candidateOption = screen.getByRole('option', { name: /^bbbbbbbbbbbb · owner\/commit · Завершён · / });
  expect(candidateOption).not.toHaveTextContent('00000002');
  await user.click(candidateOption);
  expect(paths()).toEqual([endpoint, `${endpoint}?cursor=12%3A9`]);
  fireEvent.click(compareButton());
  await waitFor(() => expect(originalSignal).toBeDefined());

  await user.click(candidateChoice);
  await user.click(screen.getByRole('option', { name: /^cccccccccccc / }));
  expect(originalSignal?.aborted).toBe(true);
  expect(screen.queryByRole('region', { name: resultName })).not.toBeInTheDocument();
  fireEvent.click(compareButton());
  const result = await screen.findByRole('region', { name: resultName });
  await act(async () => completeOriginal(json({ ...candidate, report: report(candidate) })));
  expect(within(result).getByRole('link', { name: 'Второй отчёт' })).toHaveAttribute(
    'href',
    `/scans/github/${otherId}`,
  );
  expect(unexpected).toEqual([]);
});

it.each([
  ['нет доступа', json({}, 404), 'Не удалось загрузить'],
  ['подменён ID', json({ ...other, report: report(other) }), 'Не удалось загрузить'],
  ['подменён коммит внутри отчёта', json({ ...candidate, report: report(other) }), 'Не удалось загрузить'],
  ['проверка продолжается', json({ ...candidate, state: 'running' }), 'ещё не готов или недоступен'],
  [
    'репозитории различаются',
    json({
      ...candidate,
      commitUrl: `${repo}-other/commit/${'b'.repeat(40)}`,
      report: report({ ...candidate, commitUrl: `${repo}-other/commit/${'b'.repeat(40)}` }),
    }),
    'одного репозитория',
  ],
  [
    'коммиты совпадают',
    json({ ...candidate, commitUrl: baseline.commitUrl, report: report(baseline) }),
    'разным коммитам',
  ],
] as const)('does not reveal a pair when %s', async (_case, response, message) => {
  const errors = vi.spyOn(toast, 'error');
  mockReads((path) => {
    if (path === endpoint) return history();
    if (path === `${endpoint}/${baselineId}`) return json({ ...baseline, report: report(baseline) });
    if (path === `${endpoint}/${candidateId}`) return response;
    throw new Error('Unexpected request');
  });
  open(deepLink);
  fireEvent.click(await screen.findByRole('button', { name: 'Сравнить' }));

  await waitFor(() =>
    expect(errors.mock.calls.map(([text]) => text)).toContainEqual(expect.stringContaining(message)),
  );
  expect(compareButton()).toBeEnabled();
  expect(screen.queryByRole('region', { name: resultName })).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Исходный отчёт' })).not.toBeInTheDocument();
});

it('checks the saved history target against the detail response', async () => {
  const errors = vi.spyOn(toast, 'error');
  const { paths } = mockReads((path) => {
    if (path === endpoint) return history([baseline, candidate]);
    if (path === `${endpoint}/${baselineId}`) return json({ ...baseline, report: report(baseline) });
    if (path === `${endpoint}/${candidateId}`) {
      const changed = { ...candidate, commitUrl: other.commitUrl };
      return json({ ...changed, report: report(changed) });
    }
    throw new Error('Unexpected request');
  });
  open(deepLink);
  await waitFor(() =>
    expect(screen.getByRole('combobox', { name: 'Второй отчёт' })).toHaveTextContent(/^bbbbbbbbbbbb/),
  );
  fireEvent.click(compareButton());
  await waitFor(() =>
    expect(errors.mock.calls.map(([text]) => text)).toContain('Коммит не совпадает с записью в истории.'),
  );
  expect(screen.queryByRole('region', { name: resultName })).not.toBeInTheDocument();
  expect(paths()).toEqual([endpoint, `${endpoint}/${baselineId}`, `${endpoint}/${candidateId}`]);
});

it.each([
  [`?baseline=${baselineId}&baseline=${candidateId}&candidate=${candidateId}`, 'Неверная ссылка на отчёт.'],
  [`?baseline=invalid&candidate=${candidateId}`, 'Неверная ссылка на отчёт.'],
  [`?baseline=${baselineId}&candidate=${baselineId}`, 'Выберите два разных отчёта.'],
])('does not request details for an invalid link: %s', async (search, message) => {
  const errors = vi.spyOn(toast, 'error');
  const { paths } = mockReads(() => history());
  open(search);
  if (message === 'Неверная ссылка на отчёт.') {
    await waitFor(() => expect(errors.mock.calls.map(([text]) => text)).toContain(message));
  } else {
    expect(await screen.findByText(message)).toBeVisible();
  }
  expect(compareButton()).toBeDisabled();
  await waitFor(() => expect(paths()).toEqual([endpoint]));
});

it('aborts in-flight reports on a verified session change and requires explicit loading in the new session', async () => {
  const errors = vi.spyOn(toast, 'error');
  const originalOwner = owner;
  let originalSignal: AbortSignal | undefined;
  let completeOriginal!: (response: Response) => void;
  const original = new Promise<Response>((resolve) => {
    completeOriginal = resolve;
  });
  const { paths } = mockReads((path, init) => {
    if (path === endpoint) return history(owner === originalOwner ? [baseline, candidate] : []);
    if (owner !== originalOwner) return json({}, 404);
    if (path === `${endpoint}/${baselineId}`) return json({ ...baseline, report: report(baseline) });
    if (path === `${endpoint}/${candidateId}`) {
      originalSignal = init?.signal ?? undefined;
      return original;
    }
    throw new Error('Unexpected request');
  });
  open(deepLink);
  fireEvent.click(await screen.findByRole('button', { name: 'Сравнить' }));
  await waitFor(() => expect(originalSignal).toBeDefined());

  owner = 'github-comparison-other-owner';
  await act(async () => client.invalidateQueries({ queryKey: BROWSER_SESSION_QUERY_KEY }));
  expect(originalSignal?.aborted).toBe(true);
  await act(async () => completeOriginal(json({ ...candidate, report: report(candidate) })));
  await screen.findByText('В истории нет отчётов.');
  expect(await screen.findByRole('combobox', { name: 'Исходный отчёт' })).toHaveTextContent(
    'Отчёт по ссылке',
  );
  expect(screen.queryByRole('region', { name: resultName })).not.toBeInTheDocument();
  expect(paths().filter((path) => path.startsWith(`${endpoint}/`))).toHaveLength(2);
  fireEvent.click(compareButton());
  await waitFor(() =>
    expect(errors.mock.calls.map(([text]) => text)).toContain('Не удалось загрузить отчёты.'),
  );
  expect(screen.queryByRole('region', { name: resultName })).not.toBeInTheDocument();
});
