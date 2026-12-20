import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LiveScanSession } from '@/features/scans/ui/LiveScanSession/LiveScanSession';
import { prepareGitHubReport } from '@/features/report-pdf/model/githubReportDocument';
import { GitHubComparePage } from '@/pages/scans/GitHubComparePage';
import {
  compareGitHubVulnerabilities,
  compareMatchSeverities,
} from '@/pages/scans/github-compare/githubComparison';
import { BROWSER_SESSION_QUERY_KEY } from '@/shared/api/auth/readBrowserSession';
import { transitionScanSession } from '@/shared/api/auth/scanSession';
import type { GitHubScan, GitHubSourceReport } from '@/shared/api/scans/githubScanTransport';
import { chooseScanSelect } from './scanSelectTestUtils';

const endpoint = '/api/v1/browser/github-scans';
const limitsTitle = 'Ограничения сравнения';
async function openLimits() {
  fireEvent.click(await screen.findByRole('button', { name: limitsTitle }));

  return screen.findByRole('dialog', { name: limitsTitle });
}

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
    if (path === '/api/v1/auth/me') {
      return json({ id: owner, email: `${owner}@example.invalid` });
    }

    if (init?.method !== 'GET') {
      unexpected.push(`${init?.method} ${path}`);
    }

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
const baselineName = 'Было — исходный отчёт';
const candidateName = 'Стало — второй отчёт';
const resultName = 'Результаты сравнения';

async function pickOption(
  trigger: HTMLElement,
  pattern: RegExp,
  user = userEvent.setup({ skipHover: true }),
) {
  await user.click(trigger);
  const listbox = await screen.findByRole('listbox');
  const option = within(listbox)
    .getAllByRole('option')
    .find((node) => pattern.test(node.textContent ?? ''));
  expect(option).toBeDefined();
  await user.click(option!);
}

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

it('offers a history retry and toasts a report read failure without losing the selection', async () => {
  const errors = vi.spyOn(toast, 'error');
  let historyReady = false;
  let reportsReady = false;
  let historyReads = 0;
  const { paths, unexpected } = mockReads((path) => {
    if (path === endpoint) {
      historyReads++;

      return historyReady ? history([baseline, candidate]) : json({}, 503);
    }

    if (path === `${endpoint}/${baselineId}`) {
      return reportsReady ? json({ ...baseline, report: report(baseline) }) : json({}, 500);
    }

    if (path === `${endpoint}/${candidateId}`) {
      return json({ ...candidate, report: report(candidate) });
    }

    throw new Error('Unexpected request');
  });
  open(deepLink);
  const section = within(await screen.findByRole('region', { name: 'Сохранённые отчёты' }));
  expect(await section.findByText('История недоступна')).toBeVisible();
  expect(historyReads).toBe(2);
  historyReady = true;
  fireEvent.click(section.getByRole('button', { name: 'Повторить' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Сравнить' }));

  const form = within(await screen.findByRole('form', { name: 'Сохранённые отчёты' }));
  await waitFor(() =>
    expect(errors).toHaveBeenCalledWith(
      'Не удалось загрузить отчёты.',
      expect.objectContaining({
        action: expect.objectContaining({ label: 'Повторить' }),
      }),
    ),
  );
  expect(form.queryByText('Не удалось загрузить отчёты.')).toBeNull();
  expect(form.getByRole('combobox', { name: baselineName })).toHaveTextContent(/^a{12} ·/);
  expect(form.getByRole('combobox', { name: baselineName })).toHaveAttribute('title', 'a'.repeat(40));
  reportsReady = true;
  fireEvent.click(compareButton());
  expect(await screen.findByRole('heading', { name: resultName })).toBeVisible();
  expect(form.queryByText('Не удалось загрузить отчёты.')).not.toBeInTheDocument();
  expect(paths().filter((path) => path === endpoint)).toHaveLength(3);
  expect(unexpected).toEqual([]);
});

it('writes the confirmed order to the current URL and restores it on Back from a source report', async () => {
  const { paths, unexpected } = mockReads((path) => {
    if (path === endpoint) {
      return history([baseline, candidate]);
    }

    if (path === `${endpoint}/${baselineId}`) {
      return json({ ...baseline, report: report(baseline) });
    }

    if (path === `${endpoint}/${candidateId}`) {
      return json({ ...candidate, report: report(candidate) });
    }

    throw new Error('Unexpected request');
  });
  function CurrentURL() {
    return <output aria-label="URL сравнения">{useLocation().search}</output>;
  }

  function SourceReport() {
    const navigate = useNavigate();

    return (
      <button type="button" onClick={() => void navigate(-1)}>
        Назад из отчёта
      </button>
    );
  }

  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/scans/github/compare${deepLink}`]}>
        <LiveScanSession>
          <Routes>
            <Route
              path="/scans/github/compare"
              element={
                <>
                  <CurrentURL />
                  <GitHubComparePage />
                </>
              }
            />
            <Route path="/scans/github/:scanId" element={<SourceReport />} />
          </Routes>
        </LiveScanSession>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const swap = await screen.findByRole('button', { name: 'Поменять местами' });
  fireEvent.click(swap);
  fireEvent.click(compareButton());
  const result = within(await screen.findByRole('region', { name: resultName }));
  await waitFor(() =>
    expect(screen.getByLabelText('URL сравнения')).toHaveTextContent(
      `?baseline=${candidateId}&candidate=${baselineId}`,
    ),
  );
  fireEvent.click(
    result.getAllByRole('link').find((link) => link.getAttribute('href') === `/scans/github/${candidateId}`)!,
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Назад из отчёта' }));
  expect(await screen.findByRole('combobox', { name: baselineName })).toHaveTextContent(/^b{12} ·/);
  expect(screen.getByRole('combobox', { name: candidateName })).toHaveTextContent(/^a{12} ·/);
  const restored = within(await screen.findByRole('region', { name: resultName }));
  expect(restored.getByRole('link', { name: baselineName })).toHaveAttribute(
    'href',
    `/scans/github/${candidateId}`,
  );
  expect(paths().filter((path) => path === `${endpoint}/${candidateId}`)).toHaveLength(2);
  expect(paths().filter((path) => path === `${endpoint}/${baselineId}`)).toHaveLength(2);
  expect(unexpected).toEqual([]);
});

it('keeps the expanded comparison for a transient refresh failure, but drops it on a missing report', async () => {
  const errors = vi.spyOn(toast, 'error');
  let status = 200;
  mockReads((path) => {
    if (path === endpoint) {
      return history([baseline, candidate]);
    }

    if (path === `${endpoint}/${baselineId}`) {
      return json({ ...baseline, report: report(baseline) });
    }

    if (path === `${endpoint}/${candidateId}`) {
      if (status !== 200) {
        return json({}, status);
      }

      const partial = report(candidate, {
        inspectedFiles: 1,
        omittedFiles: 1,
        secrets: { ...savedCheck, inspectedFiles: 1, findings: [] },
        configuration: { ...savedCheck, inspectedFiles: 1, findings: [] },
      });

      return json({ ...candidate, state: 'partial', report: partial });
    }

    throw new Error('Unexpected request');
  });
  open(deepLink);
  fireEvent.click(await screen.findByRole('button', { name: 'Сравнить' }));
  const summary = await screen.findByRole('button', { name: limitsTitle });
  const dialog = await openLimits();
  expect(dialog).toHaveTextContent('пропущено файлов: 1 из 2');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Закрыть' }));
  status = 503;
  fireEvent.click(compareButton());
  await waitFor(() =>
    expect(errors).toHaveBeenCalledWith(
      'Не удалось обновить сравнение.',
      expect.objectContaining({
        action: expect.objectContaining({ label: 'Повторить' }),
      }),
    ),
  );
  expect(summary).toBeVisible();
  expect(screen.getByRole('region', { name: resultName })).toBeVisible();
  status = 200;
  fireEvent.click(compareButton());
  await screen.findByText('Сравнение готово.');
  expect(await openLimits()).toHaveTextContent('пропущено файлов: 1 из 2');
  fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
  status = 404;
  fireEvent.click(compareButton());
  await waitFor(() =>
    expect(errors).toHaveBeenLastCalledWith('Второй отчёт недоступен. Выберите другой.', {
      closeButton: true,
    }),
  );
  expect(screen.queryByRole('region', { name: resultName })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Поменять местами' }));
  fireEvent.click(compareButton());
  await waitFor(() =>
    expect(errors).toHaveBeenLastCalledWith('Исходный отчёт недоступен. Выберите другой.', {
      closeButton: true,
    }),
  );
});

it('revalidates access on return and never displays the previous comparison for a missing report', async () => {
  const errors = vi.spyOn(toast, 'error');
  let removed = false;
  const { paths } = mockReads((path) => {
    if (path === endpoint) {
      return history(removed ? [baseline] : [baseline, candidate]);
    }

    if (path === `${endpoint}/${baselineId}`) {
      return json({ ...baseline, report: report(baseline) });
    }

    if (path === `${endpoint}/${candidateId}`) {
      return removed ? json({}, 404) : json({ ...candidate, report: report(candidate) });
    }

    throw new Error('Unexpected request');
  });
  const view = open(deepLink);
  fireEvent.click(await screen.findByRole('button', { name: 'Сравнить' }));
  await screen.findByRole('region', { name: resultName });
  view.unmount();
  removed = true;
  open(deepLink);
  await waitFor(() =>
    expect(errors).toHaveBeenCalledWith('Второй отчёт недоступен. Выберите другой.', { closeButton: true }),
  );
  expect(paths().filter((path) => path === `${endpoint}/${candidateId}`)).toHaveLength(2);
  expect(screen.queryByRole('region', { name: resultName })).not.toBeInTheDocument();
});

it('distinguishes nanosecond changes from formatting differences on repeated comparison', async () => {
  const before = report(baseline);
  const after = report(candidate);
  after.vulnerabilities.dbUpdatedAt = '2026-12-10T10:00:00Z';
  mockReads((path) => {
    if (path === endpoint) {
      return history([baseline, candidate]);
    }

    if (path === `${endpoint}/${baselineId}`) {
      return json({ ...baseline, report: before });
    }

    if (path === `${endpoint}/${candidateId}`) {
      return json({ ...candidate, report: after });
    }

    throw new Error('Unexpected request');
  });
  open(deepLink);
  fireEvent.click(await screen.findByRole('button', { name: 'Сравнить' }));
  const noFindings = 'В проверенных зависимостях уязвимостей не найдено.';
  expect(await screen.findByText(noFindings)).toBeVisible();
  expect(screen.getByText(/База обновлена:/)).toBeVisible();
  for (const category of ['Новые находки', 'В обоих отчётах', 'Исправлены', 'Только в исходном отчёте']) {
    const emptyGroup = screen.getByText(`${category} · 0`);
    expect(emptyGroup).toBeVisible();
    expect(emptyGroup.closest('details')).toBeNull();
  }
  after.vulnerabilities.dbUpdatedAt = '2026-12-10T10:00:00.000000001Z';
  fireEvent.click(compareButton());
  const note = within(await openLimits());
  expect(note.getByText(/Даты обновления базы уязвимостей различаются/)).toBeVisible();
  expect(note.getByText(/Разные даты обновления базы/)).toHaveTextContent(
    `${timestamp}; второй — ${after.vulnerabilities.dbUpdatedAt}.`,
  );
  expect(screen.getByText('Недостаточно данных, чтобы сделать вывод об уязвимостях.')).toBeVisible();
  expect(screen.queryByText(noFindings)).toBeNull();
});

it('does not present missing lockfiles as a clean npm check in PDF', () => {
  const saved = report(baseline, { dependencies: { outcome: 'checked', lockfiles: [], packages: [] } });
  const pdf = prepareGitHubReport({ ...baseline, report: saved });
  expect(pdf.coverage.find(({ label }) => label === 'Уязвимости npm')).toMatchObject({
    tone: 'warning',
    result: 'Нет lock-файлов для проверки',
  });
});

it('loads a deep-linked pair only on submit, compares stable alert identities, and links both source reports', async () => {
  const previous = report(baseline, {
    vulnerabilities: {
      outcome: 'checked',
      dbUpdatedAt: timestamp,
      findings: [
        advisory('CVE-2026-1001'),
        advisory('CVE-2026-1001', { installedVersion: '1.1.0' }),
        advisory('CVE-2026-1002', { fixedVersion: '2.0.0' }),
        advisory('CVE-2026-1003', { packageName: 'unconfirmed-kit', fixedVersion: '2.0.0' }),
        advisory('CVE-2026-1004', { fixedVersions: ['1.1.0', '2.0.0'] }),
        advisory('CVE-2026-1005', { fixedVersions: ['1.1.0', '2.0.1'] }),
        advisory('CVE-2026-1006'),
        advisory('CVE-2026-1006', { installedVersion: '1.1.0' }),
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
        advisory('CVE-2026-1001', { installedVersion: '2.1.0' }),
        advisory('CVE-2026-1001', { manifest: otherManifest }),
        advisory('CVE-2026-1001', { packageName: 'different-kit' }),
        advisory('CVE-2026-1006', { installedVersion: '1.1.0' }),
        advisory('CVE-2026-1006'),
        advisory('CVE-2026-1006'),
      ],
    },
  });
  const { paths, unexpected } = mockReads((path) => {
    if (path === endpoint) {
      return history([candidate]);
    }

    if (path === `${endpoint}/${baselineId}`) {
      return json({ ...baseline, report: previous });
    }

    if (path === `${endpoint}/${candidateId}`) {
      return json({ ...candidate, report: next });
    }

    throw new Error('Unexpected request');
  });
  open(deepLink);
  expect(await screen.findByRole('combobox', { name: baselineName })).toHaveTextContent(/Отчёт по ссылке/);
  await waitFor(() => expect(paths()).toEqual([endpoint]));
  expect(screen.queryByRole('region', { name: resultName })).not.toBeInTheDocument();

  fireEvent.click(compareButton());
  const result = await screen.findByRole('region', { name: resultName });
  expect(within(result).queryByRole('button', { name: limitsTitle })).not.toBeInTheDocument();
  for (const sha of ['a'.repeat(40), 'b'.repeat(40)]) {
    expect(within(result).getByTitle(sha)).toHaveTextContent(sha.slice(0, 12));
  }
  expect(within(result).getAllByText('Завершён', { exact: true })).toHaveLength(2);
  const vulnerabilities = within(result).getByRole('region', { name: 'Уязвимости зависимостей' });
  expect(within(vulnerabilities).getByText('Исходный отчёт: записей 8, групп 6.')).toBeVisible();
  expect(within(vulnerabilities).getByText('Второй отчёт: записей 7, групп 4.')).toBeVisible();
  const group = (title: string) => within(vulnerabilities).getByText(title).closest('details');
  expect(group('В обоих отчётах · 2')).not.toHaveAttribute('open');
  const changed = group('Разные версии в общих группах · 1');
  expect(changed).toHaveTextContent('Исходные версии: 1.0.0, 1.1.0');
  expect(changed).toHaveTextContent('Версии во втором отчёте: 2.0.0, 2.1.0');
  expect(changed).not.toHaveTextContent('CVE-2026-1006');
  expect(group('Только во втором отчёте · 2')).toHaveTextContent(otherManifest);
  expect(group('Только во втором отчёте · 2')).toHaveTextContent('different-kit');
  expect(group('Общие ID уязвимостей без учёта пути и пакета · 2')).toHaveTextContent('CVE-2026-1001');
  expect(group('Исправлены · 2')).toHaveTextContent('CVE-2026-1002');
  expect(group('Исправлены · 2')).toHaveTextContent('CVE-2026-1004');
  expect(group('Исправлены · 2')).toHaveTextContent('Версия с исправлением: 2.0.0');
  expect(group('Только в исходном отчёте · 2')).toHaveTextContent('CVE-2026-1003');
  expect(group('Только в исходном отчёте · 2')).toHaveTextContent('CVE-2026-1005');
  expect(within(result).getByRole('link', { name: baselineName })).toHaveAttribute(
    'href',
    `/scans/github/${baselineId}`,
  );
  expect(within(result).getByRole('link', { name: candidateName })).toHaveAttribute(
    'href',
    `/scans/github/${candidateId}`,
  );
  expect(paths()).toEqual([endpoint, `${endpoint}/${baselineId}`, `${endpoint}/${candidateId}`]);
  expect(unexpected).toEqual([]);
});

it('waits for queued checks instead of asking to choose unavailable reports', async () => {
  const queuedBaseline = { ...baseline, state: 'queued' as const };
  const queuedCandidate = { ...candidate, state: 'queued' as const };
  const { paths } = mockReads(() => history([queuedBaseline, queuedCandidate]));
  open();

  expect(await screen.findByText(/Проверки уже созданы/)).toBeVisible();
  expect(screen.getByText(/Ожидаем результаты/)).toBeVisible();
  expect(screen.getByRole('link', { name: 'Перейти к статусам проверок' })).toHaveAttribute(
    'href',
    '/scans/github#github-history',
  );
  expect(screen.queryByText('В истории нет отчётов.')).not.toBeInTheDocument();
  expect(screen.queryByText('Выберите исходный и второй отчёты.')).not.toBeInTheDocument();
  expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Сравнить' })).not.toBeInTheDocument();
  expect(paths()).toEqual([endpoint]);
});

it('uses the waiting state for an empty history without a deep link', async () => {
  const { paths } = mockReads(() => history());
  open();

  expect(await screen.findByText('В истории нет отчётов.')).toBeVisible();
  expect(screen.queryByText('Выберите исходный и второй отчёты.')).not.toBeInTheDocument();
  expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Сравнить' })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Перейти к статусам проверок' })).toHaveAttribute(
    'href',
    '/scans/github#github-history',
  );
  expect(paths()).toEqual([endpoint]);
});

it('does not conclude the whole history is unready and moves focus after loading the next page', async () => {
  const queued = { ...baseline, state: 'queued' as const };
  mockReads((path) => {
    if (path === endpoint) {
      return history([queued], '12:9');
    }

    if (path === `${endpoint}?cursor=12%3A9`) {
      return history([baseline, candidate]);
    }

    throw new Error('Unexpected request');
  });
  open();
  const user = userEvent.setup({ skipHover: true });

  expect(await screen.findByText('Проверки уже созданы. Ожидаем результаты проверок.')).toBeVisible();
  expect(screen.queryByText('В истории нет отчётов.')).not.toBeInTheDocument();
  expect(screen.queryByText('В истории пока нет готовых отчётов.')).not.toBeInTheDocument();
  expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  const more = screen.getByRole('button', { name: 'Показать ещё' });
  more.focus();
  await user.keyboard('{Enter}');

  await waitFor(() => expect(screen.queryByRole('button', { name: 'Показать ещё' })).not.toBeInTheDocument());
  const baselineChoice = await screen.findByRole('combobox', { name: baselineName });
  await waitFor(() => expect(baselineChoice).toHaveFocus());
  expect(screen.getByRole('combobox', { name: candidateName })).toBeInTheDocument();
});

it('does not offer the only ready report twice and explains the missing pair with one toast', async () => {
  const warnings = vi.spyOn(toast, 'warning');
  const { paths } = mockReads(() => history([baseline]));
  open();
  const user = userEvent.setup({ skipHover: true });
  const notice = 'Для сравнения нужна ещё одна завершённая проверка.';
  await waitFor(() =>
    expect(warnings).toHaveBeenCalledExactlyOnceWith(
      notice,
      expect.objectContaining({ id: 'github-compare-single-report' }),
    ),
  );
  const baselineChoice = screen.getByRole('combobox', { name: baselineName });
  const candidateChoice = screen.getByRole('combobox', { name: candidateName });
  expect(baselineChoice).toHaveTextContent('Выберите отчёт');
  expect(candidateChoice).toBeDisabled();
  await user.click(candidateChoice);
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

  await user.click(baselineChoice);
  const listbox = await screen.findByRole('listbox');
  expect(
    within(listbox)
      .getAllByRole('option')
      .map((option) => option.textContent),
  ).toEqual(['Выберите отчёт', expect.stringMatching(/^a{40} · /)]);
  await user.click(within(listbox).getByRole('option', { name: /^a{40} · / }));
  expect(baselineChoice).toHaveTextContent(/^a{12} ·/);
  expect(candidateChoice).toBeDisabled();
  expect(screen.queryByText('Выберите второй отчёт.')).not.toBeInTheDocument();
  expect(screen.queryByText(notice)).not.toBeInTheDocument();
  expect(warnings).toHaveBeenCalledTimes(1);
  expect(compareButton()).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Поменять местами' })).toBeDisabled();
  expect(paths()).toEqual([endpoint]);
});

it('shows each group severity from its report, including unknown and differing ratings', async () => {
  const previous = report(baseline, {
    vulnerabilities: {
      outcome: 'checked',
      dbUpdatedAt: timestamp,
      findings: [advisory('CVE-2026-2001', { severity: 'HIGH' })],
    },
  });
  const next = report(candidate, {
    vulnerabilities: {
      outcome: 'checked',
      dbUpdatedAt: timestamp,
      findings: [
        advisory('CVE-2026-2001', { severity: 'CRITICAL', installedVersion: '2.0.0' }),
        advisory('CVE-2023-45133', { packageName: '@babel/traverse', severity: 'CRITICAL' }),
        advisory('CVE-2026-49356', { packageName: '@babel/core', severity: 'LOW' }),
        advisory('CVE-2026-3001', { severity: 'UNKNOWN' }),
      ],
    },
  });
  const matches = compareGitHubVulnerabilities(previous, next);
  expect(compareMatchSeverities(matches.onlyCandidate[0])).toMatchObject({
    baseline: [],
    candidate: ['CRITICAL'],
    differs: false,
  });
  expect(compareMatchSeverities(matches.inBoth[0])).toEqual({
    baseline: ['HIGH'],
    candidate: ['CRITICAL'],
    differs: true,
  });
  mockReads((path) => {
    if (path === endpoint) {
      return history([baseline, candidate]);
    }

    if (path === `${endpoint}/${baselineId}`) {
      return json({ ...baseline, report: previous });
    }

    if (path === `${endpoint}/${candidateId}`) {
      return json({ ...candidate, report: next });
    }

    throw new Error('Unexpected request');
  });
  open(deepLink);
  fireEvent.click(await screen.findByRole('button', { name: 'Сравнить' }));

  const vulnerabilities = within(await screen.findByRole('region', { name: 'Уязвимости зависимостей' }));
  const onlyCandidate = vulnerabilities.getByText('Новые находки · 3').closest('details')!;
  const criticalRow = within(onlyCandidate).getByText('CVE-2023-45133').closest('li')!;
  expect(criticalRow).toHaveTextContent('Серьёзность: Критическая');
  expect(within(criticalRow).getByText('Критическая')).toHaveAttribute('data-severity', 'CRITICAL');
  const lowRow = within(onlyCandidate).getByText('CVE-2026-49356').closest('li')!;
  expect(lowRow).toHaveTextContent('Серьёзность: Низкая');
  expect(within(lowRow).getByText('Низкая')).toHaveAttribute('data-severity', 'LOW');
  const unknownRow = within(onlyCandidate).getByText('CVE-2026-3001').closest('li')!;
  expect(unknownRow).toHaveTextContent('Серьёзность: оценка отсутствует');
  const sharedRow = within(vulnerabilities.getByText('Разные версии в общих группах · 1').closest('details')!)
    .getByText('CVE-2026-2001')
    .closest('li')!;
  expect(sharedRow).toHaveTextContent(
    'Серьёзность различается: в исходном отчёте — Высокая, во втором — Критическая.',
  );
});

it.each([true, false])(
  'keeps path groups separate and shows common IDs when moving between lockfiles (same inventory: %s)',
  async (sameInventory) => {
    const repeatedAdvisory = (path: string): Partial<GitHubSourceReport> => ({
      dependencies: {
        outcome: 'checked',
        lockfiles: sameInventory ? [manifest, otherManifest] : [path],
        packages: [],
      },
      vulnerabilities: {
        outcome: 'checked',
        dbUpdatedAt: timestamp,
        findings: [
          advisory('CVE-2026-1001', { manifest: path }),
          advisory('CVE-2026-1001', { manifest: path, installedVersion: '1.1.0' }),
        ],
      },
    });
    mockReads((path) => {
      if (path === endpoint) {
        return history([baseline, candidate]);
      }

      if (path === `${endpoint}/${baselineId}`) {
        return json({ ...baseline, report: report(baseline, repeatedAdvisory(manifest)) });
      }

      if (path === `${endpoint}/${candidateId}`) {
        return json({ ...candidate, report: report(candidate, repeatedAdvisory(otherManifest)) });
      }

      throw new Error('Unexpected request');
    });
    open(deepLink);
    fireEvent.click(await screen.findByRole('button', { name: 'Сравнить' }));

    const vulnerabilities = within(await screen.findByRole('region', { name: 'Уязвимости зависимостей' }));
    expect(vulnerabilities.getByText('Исходный отчёт: записей 2, групп 1.')).toBeVisible();
    expect(vulnerabilities.getByText('Второй отчёт: записей 2, групп 1.')).toBeVisible();

    if (sameInventory) {
      expect(vulnerabilities.queryByText('Пути к lock-файлам различаются.')).toBeNull();
    } else {
      expect(vulnerabilities.getByText(/Ноль общих групп не означает/)).toBeVisible();
      expect(vulnerabilities.getByText('Пути к lock-файлам различаются.').parentElement).toHaveTextContent(
        `Было: ${manifest}; стало: ${otherManifest}.`,
      );
    }

    expect(vulnerabilities.getByText('В обоих отчётах · 0')).toBeVisible();
    const shared = vulnerabilities
      .getByText('Общие ID уязвимостей без учёта пути и пакета · 1')
      .closest('details');
    expect(shared).toHaveTextContent('CVE-2026-1001');
    expect(shared).toHaveTextContent(`@1.1.0 (${manifest})`);
    expect(shared).toHaveTextContent(`@1.1.0 (${otherManifest})`);
    expect(vulnerabilities.getByText('Исправлены · 0')).toBeVisible();
    expect(vulnerabilities.getByText('Только в исходном отчёте · 1').closest('details')).toHaveTextContent(
      manifest,
    );
    expect(vulnerabilities.getByText('Только во втором отчёте · 1').closest('details')).toHaveTextContent(
      otherManifest,
    );
    expect(vulnerabilities.queryByText(/^Новые находки/)).not.toBeInTheDocument();
  },
);

it('counts repeated configuration findings in the same rule and file group', async () => {
  const finding = { ruleId: 'compose-privileged', path: opaqueReference, line: 12 };
  mockReads((path) => {
    if (path === endpoint) {
      return history([baseline, candidate]);
    }

    const scan = path === `${endpoint}/${baselineId}` ? baseline : candidate;
    const findings = scan === baseline ? [finding] : [finding, { ...finding, line: 31 }];

    return json({ ...scan, report: report(scan, { configuration: { ...savedCheck, findings } }) });
  });
  open(deepLink);
  fireEvent.click(await screen.findByRole('button', { name: 'Сравнить' }));
  const configuration = within(await screen.findByRole('region', { name: 'Конфигурация' }));
  const group = configuration.getByText('В обоих отчётах · 1').closest('details');
  expect(group).toHaveTextContent('Замечаний: было 1, стало 2.');
  expect(group).toHaveTextContent(opaqueReference);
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
    if (path === endpoint) {
      return history();
    }

    if (path === `${endpoint}/${baselineId}`) {
      return json({ ...baseline, report: before });
    }

    if (path === `${endpoint}/${candidateId}`) {
      return json({ ...candidate, state: 'partial', report: after });
    }

    throw new Error('Unexpected request');
  });
  open(deepLink);
  fireEvent.click(await screen.findByRole('button', { name: 'Сравнить' }));

  const result = within(await screen.findByRole('region', { name: resultName }));
  expect(result.queryByRole('note')).toBeNull();
  const note = await openLimits();
  expect(note).toHaveTextContent('Второй отчёт: проверено частично (уязвимости, конфигурация)');
  expect(note).toHaveTextContent('конфигурация — находок без ID файла: 1');
  expect(within(note).getByText('Подтвердить исправления уязвимостей нельзя.')).toBeVisible();
  expect(note).not.toHaveTextContent('Исходный отчёт:');
  fireEvent.click(within(note).getByRole('button', { name: 'Закрыть' }));
  expect(result.getByText('Частичный результат', { exact: true })).toBeVisible();
  const vulnerabilities = within(result.getByRole('region', { name: 'Уязвимости зависимостей' }));
  expect(vulnerabilities.getByText('Только в исходном отчёте · 1').closest('details')).toHaveTextContent(
    'CVE-2026-1004',
  );
  expect(vulnerabilities.getByText('Только во втором отчёте · 1').closest('details')).toHaveTextContent(
    'CVE-2026-1005',
  );
  expect(vulnerabilities.getByText('В обоих отчётах · 0')).toBeVisible();
  expect(vulnerabilities.getByText('Исправления: недостаточно данных для подтверждения.')).toBeVisible();
  expect(vulnerabilities.queryByText(/^Исправлены|^Новые находки/)).not.toBeInTheDocument();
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
    if (path === endpoint) {
      return history([baseline, candidate]);
    }

    if (path === `${endpoint}/${baselineId}`) {
      return json({ ...baseline, report: before });
    }

    if (path === `${endpoint}/${candidateId}`) {
      return json({ ...candidate, report: after });
    }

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
      if (path === endpoint) {
        return history([baseline, candidate]);
      }

      if (path === `${endpoint}/${baselineId}`) {
        return json({ ...baseline, report: before });
      }

      if (path === `${endpoint}/${candidateId}`) {
        return json({ ...candidate, report: after });
      }

      throw new Error('Unexpected request');
    });
    open(deepLink);
    fireEvent.click(await screen.findByRole('button', { name: 'Сравнить' }));

    const result = within(await screen.findByRole('region', { name: resultName }));
    expect(await openLimits()).toHaveTextContent(reason);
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
    if (path === endpoint) {
      return history([baseline, candidate]);
    }

    if (path === `${endpoint}/${baselineId}`) {
      return json({ ...baseline, report: before });
    }

    if (path === `${endpoint}/${candidateId}`) {
      return json({ ...candidate, report: after });
    }

    throw new Error('Unexpected request');
  });
  open(deepLink);
  fireEvent.click(await screen.findByRole('button', { name: 'Сравнить' }));

  const result = within(await screen.findByRole('region', { name: resultName }));
  const note = await openLimits();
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

    if (path === `${endpoint}?cursor=12%3A9`) {
      return history([candidate, other]);
    }

    if (path === `${endpoint}/${baselineId}`) {
      return json({ ...baseline, report: report(baseline) });
    }

    if (path === `${endpoint}/${candidateId}`) {
      originalSignal = init?.signal ?? undefined;

      return original;
    }

    if (path === `${endpoint}/${otherId}`) {
      return json({ ...other, report: report(other) });
    }

    throw new Error('Unexpected request');
  });
  open();
  const user = userEvent.setup({ skipHover: true });
  fireEvent.click(await screen.findByRole('button', { name: 'Показать ещё' }));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Показать ещё' })).not.toBeInTheDocument());
  const baselineChoice = screen.getByRole('combobox', { name: baselineName });
  const candidateChoice = screen.getByRole('combobox', { name: candidateName });
  await user.click(baselineChoice);
  let listbox = await screen.findByRole('listbox');
  expect(within(listbox).queryByRole('option', { name: /Выполняется/ })).not.toBeInTheDocument();
  await user.click(within(listbox).getByRole('option', { name: /^a{40} · / }));
  await user.click(candidateChoice);
  listbox = await screen.findByRole('listbox');
  expect(within(listbox).queryByRole('option', { name: /Выполняется/ })).not.toBeInTheDocument();
  const candidateOption = within(listbox).getByRole('option', {
    name: /^b{40} · owner\/commit · Завершён · проверка от /,
  });
  expect(candidateOption).not.toHaveTextContent('00000002');
  await user.click(candidateOption);
  expect(paths()).toEqual([endpoint, `${endpoint}?cursor=12%3A9`]);
  fireEvent.click(compareButton());
  await waitFor(() => expect(originalSignal).toBeDefined());

  await pickOption(candidateChoice, /^c{40} · /, user);
  expect(originalSignal?.aborted).toBe(true);
  expect(screen.queryByRole('region', { name: resultName })).not.toBeInTheDocument();
  fireEvent.click(compareButton());
  const result = await screen.findByRole('region', { name: resultName });
  await act(async () => completeOriginal(json({ ...candidate, report: report(candidate) })));
  expect(within(result).getByRole('link', { name: candidateName })).toHaveAttribute(
    'href',
    `/scans/github/${otherId}`,
  );
  expect(unexpected).toEqual([]);
});

it('finds the intended SHA, makes the other selection editable, and remembers the draft within the session', async () => {
  const samePrefix = { ...other, commitUrl: `${repo}/commit/${'a'.repeat(39)}c` };
  const { paths } = mockReads(() => history([baseline, samePrefix, candidate]));
  const view = open();
  const user = userEvent.setup({ skipHover: true });
  const baselineChoice = await screen.findByRole('combobox', { name: baselineName });
  const candidateChoice = screen.getByRole('combobox', { name: candidateName });
  expect(compareButton()).toBeDisabled();
  expect(compareButton()).toHaveAccessibleDescription('Выберите исходный и второй отчёты.');
  await user.click(baselineChoice);
  let listbox = await screen.findByRole('listbox');
  expect(within(listbox).getByRole('option', { name: /^a{40} ·/ })).toBeInTheDocument();
  expect(within(listbox).getByRole('option', { name: /^a{39}c ·/ })).toHaveTextContent(/:\d{2}:\d{2}/);
  await user.click(within(listbox).getByRole('option', { name: /^a{40} ·/ }));
  expect(compareButton()).toHaveAccessibleDescription('Выберите второй отчёт.');
  expect(candidateChoice).toHaveAccessibleDescription('Выберите второй отчёт.');
  expect(candidateChoice.parentElement).toContainElement(screen.getByText('Выберите второй отчёт.'));
  expect(baselineChoice).not.toHaveAttribute('aria-describedby');
  await user.click(candidateChoice);
  listbox = await screen.findByRole('listbox');
  expect(within(listbox).getByRole('option', { name: /^a{40} ·.*поменять местами$/ })).toBeInTheDocument();
  expect(within(listbox).getByRole('option', { name: /^a{39}c ·/ })).toHaveTextContent(/:\d{2}:\d{2}/);
  await user.keyboard('{Escape}');
  fireEvent.change(screen.getByRole('searchbox', { name: 'Поиск по загруженным отчётам' }), {
    target: { value: 'aaaac' },
  });
  const filteredCandidateChoice = screen.getByRole('combobox', { name: candidateName });
  await user.click(filteredCandidateChoice);
  listbox = await screen.findByRole('listbox');
  expect(within(listbox).queryByRole('option', { name: /^b{40} ·/ })).not.toBeInTheDocument();
  await user.click(within(listbox).getByRole('option', { name: /^a{39}c ·/ }));
  expect(compareButton()).toBeEnabled();

  view.unmount();
  open();
  expect(await screen.findByRole('combobox', { name: baselineName })).toHaveTextContent(/^a{40} ·/);
  expect(screen.getByRole('combobox', { name: candidateName })).toHaveTextContent(/^a{39}c ·/);
  expect(compareButton()).toBeEnabled();
  expect(paths()).toEqual([endpoint, endpoint]);
});

it('restores a swapped linked draft without submitting it or changing a different link', async () => {
  const { paths } = mockReads(() => history([baseline, candidate, other]));
  const view = open(deepLink);
  fireEvent.click(await screen.findByRole('button', { name: 'Поменять местами' }));
  view.unmount();
  const back = open(deepLink);
  expect(await screen.findByRole('combobox', { name: baselineName })).toHaveTextContent(/^b{12} ·/);
  expect(screen.getByRole('combobox', { name: candidateName })).toHaveTextContent(/^a{12} ·/);
  back.unmount();
  open(`?baseline=${otherId}&candidate=${baselineId}`);
  expect(await screen.findByRole('combobox', { name: baselineName })).toHaveTextContent(/^c{12} ·/);
  expect(paths()).toEqual([endpoint, endpoint, endpoint]);
});

it('keeps the repository and filter from page two and rejects a different repository on return', async () => {
  const fork = { ...other, commitUrl: baseline.commitUrl.replace('owner/', 'fork/') };
  const { paths } = mockReads((path) =>
    path === endpoint ? history([baseline, candidate], '12:9') : history([fork]),
  );
  const view = open();
  fireEvent.click(await screen.findByRole('button', { name: 'Показать ещё' }));
  const search = await screen.findByRole('searchbox');
  await pickOption(screen.getByRole('combobox', { name: baselineName }), /owner\/commit.*Завершён/);
  fireEvent.change(search, { target: { value: 'fork' } });
  await pickOption(screen.getByRole('combobox', { name: candidateName }), /fork\/commit/);
  expect(compareButton()).toBeDisabled();
  view.unmount();
  // Match a real tab visit: the inactive, zero-GC history has been discarded.
  await waitFor(() =>
    expect(
      client.getQueryCache().findAll({
        predicate: (query) => query.queryKey.at(-1) === 'list',
      }),
    ).toHaveLength(0),
  );
  open();
  expect(await screen.findByRole('combobox', { name: baselineName })).toHaveTextContent(
    /^owner\/commit · a{12}/,
  );
  expect(screen.getByRole('combobox', { name: candidateName })).toHaveTextContent(/^fork\/commit · a{12}/);
  expect(screen.getByRole('searchbox')).toHaveValue('fork');
  expect(screen.getByText('Выберите отчёты одного репозитория.')).toBeVisible();
  expect(compareButton()).toBeDisabled();
  expect(paths()).toEqual([endpoint, `${endpoint}?cursor=12%3A9`, endpoint]);
});

it('ignores Enter in report search and keeps keyboard focus when replacing a filtered choice', async () => {
  const { paths } = mockReads((path) => {
    if (path === endpoint) {
      return history([baseline, candidate, other]);
    }

    const scan = path === `${endpoint}/${baselineId}` ? baseline : candidate;

    return json({ ...scan, report: report(scan) });
  });
  const user = userEvent.setup({ skipHover: true });
  open(deepLink);
  fireEvent.click(await screen.findByRole('button', { name: 'Сравнить' }));
  const result = await screen.findByRole('region', { name: resultName });
  const search = screen.getByRole('searchbox');
  await user.type(search, 'zzzz{Enter}');
  expect(search).toHaveFocus();
  expect(result).toBeInTheDocument();
  expect(paths()).toEqual([endpoint, `${endpoint}/${baselineId}`, `${endpoint}/${candidateId}`]);
  fireEvent.change(search, { target: { value: 'cccccc' } });
  await user.tab();
  await user.keyboard('{Enter}{Home}{ArrowDown}{Enter}');
  const selected = screen.getByRole('combobox', { name: baselineName });
  expect(selected).toHaveTextContent(/^c{12}/);
  expect(selected).toHaveFocus();
  await user.tab();
  expect(screen.getByRole('combobox', { name: candidateName })).toHaveFocus();
});

it('swaps an in-flight linked pair from the keyboard, ignores the old response, and clears a ready result on edit', async () => {
  let originalSignal: AbortSignal | undefined;
  let completeOriginal!: (response: Response) => void;
  const original = new Promise<Response>((resolve) => {
    completeOriginal = resolve;
  });
  const earlierScan = { ...baseline, createdAt: '2026-12-09T10:00:00Z' };
  const before = report(earlierScan, {
    vulnerabilities: { outcome: 'checked', dbUpdatedAt: timestamp, findings: [advisory('CVE-2026-1001')] },
  });
  const after = report(candidate, {
    vulnerabilities: { outcome: 'checked', dbUpdatedAt: timestamp, findings: [advisory('CVE-2026-1002')] },
  });
  const { paths } = mockReads((path, init) => {
    if (path === endpoint) {
      return history([candidate, earlierScan]);
    }

    if (path === `${endpoint}/${baselineId}`) {
      return json({ ...earlierScan, report: before });
    }

    if (path === `${endpoint}/${candidateId}`) {
      if (originalSignal) {
        return json({ ...candidate, report: after });
      }

      originalSignal = init?.signal ?? undefined;

      return original;
    }

    throw new Error('Unexpected request');
  });
  open(`?baseline=${candidateId}`);
  const user = userEvent.setup({ skipHover: true });
  const baselineChoice = await screen.findByRole('combobox', { name: baselineName });
  const candidateChoice = screen.getByRole('combobox', { name: candidateName });
  await waitFor(() => expect(candidateChoice).toHaveTextContent(/^a{12} ·/));
  expect(baselineChoice).toHaveTextContent(/^b{12} ·/);
  expect(paths()).toEqual([endpoint]);
  fireEvent.click(compareButton());
  await waitFor(() => expect(originalSignal).toBeDefined());

  const swap = screen.getByRole('button', { name: 'Поменять местами' });
  swap.focus();
  await user.keyboard('{Enter}');
  expect(swap).toHaveFocus();
  expect(originalSignal?.aborted).toBe(true);
  expect(baselineChoice).toHaveTextContent(/^a{12} ·/);
  expect(candidateChoice).toHaveTextContent(/^b{12} ·/);

  fireEvent.click(compareButton());
  const result = within(await screen.findByRole('region', { name: resultName }));
  await act(async () => completeOriginal(json({ ...candidate, report: after })));
  expect(result.getByRole('link', { name: baselineName })).toHaveAttribute(
    'href',
    `/scans/github/${baselineId}`,
  );
  expect(result.getByText('Только в исходном отчёте · 1').closest('details')).toHaveTextContent(
    'CVE-2026-1001',
  );
  expect(result.getByText('Новые находки · 1').closest('details')).toHaveTextContent('CVE-2026-1002');
  await pickOption(baselineChoice, /^b{40} ·/, user);
  expect(baselineChoice).toHaveTextContent(/^b{12} ·/);
  expect(candidateChoice).toHaveTextContent(/^a{12} ·/);
  expect(screen.queryByRole('region', { name: resultName })).not.toBeInTheDocument();

  await chooseScanSelect(candidateChoice, 'Выберите отчёт', user);
  expect(candidateChoice).toHaveTextContent('Выберите отчёт');
  expect(compareButton()).toBeDisabled();
});

it('reports equal versions only within matched groups when coverage is partial', async () => {
  const partial = { ...baseline, state: 'partial' as const };
  const coverage = {
    trackedFiles: 3,
    omittedFiles: 1,
    vulnerabilities: { outcome: 'checked', dbUpdatedAt: timestamp, findings: [advisory('CVE-2026-1001')] },
  } satisfies Partial<GitHubSourceReport>;
  mockReads((path) => {
    if (path === endpoint) {
      return history([partial, candidate]);
    }

    if (path === `${endpoint}/${baselineId}`) {
      return json({ ...partial, report: report(partial, coverage) });
    }

    if (path === `${endpoint}/${candidateId}`) {
      return json({
        ...candidate,
        report: report(candidate, {
          vulnerabilities: coverage.vulnerabilities,
        }),
      });
    }

    throw new Error('Unexpected request');
  });
  open(deepLink);
  fireEvent.click(await screen.findByRole('button', { name: 'Сравнить' }));

  const result = within(await screen.findByRole('region', { name: resultName }));
  expect(result.getByText('В общих группах версии пакетов совпадают.')).toBeVisible();
  expect(result.getByText('Исправления: недостаточно данных для подтверждения.')).toBeVisible();
  expect(result.getByText(/Изменения кода и полный список изменений пакетов/)).toBeVisible();
  expect(result.queryByText(/^Исправлены|^Новые находки/)).not.toBeInTheDocument();
});

it.each([
  ['нет доступа', json({}, 404), 'Второй отчёт недоступен. Выберите другой.'],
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
    if (path === endpoint) {
      return history();
    }

    if (path === `${endpoint}/${baselineId}`) {
      return json({ ...baseline, report: report(baseline) });
    }

    if (path === `${endpoint}/${candidateId}`) {
      return response;
    }

    throw new Error('Unexpected request');
  });
  open(deepLink);
  fireEvent.click(await screen.findByRole('button', { name: 'Сравнить' }));

  await waitFor(() =>
    expect(errors.mock.calls.map(([text]) => text)).toContainEqual(expect.stringContaining(message)),
  );
  expect(compareButton()).toBeEnabled();
  expect(screen.queryByRole('region', { name: resultName })).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: baselineName })).not.toBeInTheDocument();
});

it('checks the saved history target against the detail response', async () => {
  const errors = vi.spyOn(toast, 'error');
  const { paths } = mockReads((path) => {
    if (path === endpoint) {
      return history([baseline, candidate]);
    }

    if (path === `${endpoint}/${baselineId}`) {
      return json({ ...baseline, report: report(baseline) });
    }

    if (path === `${endpoint}/${candidateId}`) {
      const changed = { ...candidate, commitUrl: other.commitUrl };

      return json({ ...changed, report: report(changed) });
    }

    throw new Error('Unexpected request');
  });
  open(deepLink);
  await waitFor(() =>
    expect(screen.getByRole('combobox', { name: candidateName })).toHaveTextContent(/^bbbbbbbbbbbb/),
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
    if (path === endpoint) {
      return history(owner === originalOwner ? [baseline, candidate] : []);
    }

    if (owner !== originalOwner) {
      return json({}, 404);
    }

    if (path === `${endpoint}/${baselineId}`) {
      return json({ ...baseline, report: report(baseline) });
    }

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
  expect(await screen.findByRole('combobox', { name: baselineName })).toHaveTextContent(/Отчёт по ссылке/);
  expect(screen.queryByRole('region', { name: resultName })).not.toBeInTheDocument();
  expect(paths().filter((path) => path.startsWith(`${endpoint}/`))).toHaveLength(2);
  fireEvent.click(compareButton());
  await waitFor(() =>
    expect(errors).toHaveBeenLastCalledWith('Исходный отчёт недоступен. Выберите другой.', {
      closeButton: true,
    }),
  );
  expect(screen.queryByRole('region', { name: resultName })).not.toBeInTheDocument();
});
