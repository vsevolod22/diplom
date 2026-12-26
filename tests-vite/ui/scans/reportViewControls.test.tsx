import { chooseScanSelect } from './scanSelectTestUtils';
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render as renderUi, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { toast, Toaster } from 'sonner';
import type { ReactNode } from 'react';
import { ScanReportSections } from '@/features/scans/report/sections';
import { createAuthorizedScanTransport } from '@/shared/api/scans/httpScanTransport';
import { fixtureScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { BROWSER_SCANS_PATH } from '@/shared/api/scans/scanTransport';
import type { ScanCheck, ScanStatus } from '@/shared/api/scans/scanTransport';
import { REPORT_SEVERITIES } from '@/shared/api/scans/reportView';
import {
  meta,
  scanId,
  sbomRows,
  sbomWire,
  secretRows,
  secretWire,
  status,
  v2Evidence,
  vulnRows,
  vulnWire,
} from './reportViewSynthetic';

type Override = (wire: ReturnType<typeof vulnWire>) => Response | Promise<Response>;
const json = (wire: unknown, status = 200) => new Response(JSON.stringify(wire), { status });
// Numbered CVE navigation retains the server-issued query/report bindings while
// changing only the offset. SBOM/Secrets retain their opaque cursor fixture.
const vulnCursor = (offset: number) =>
  btoa(JSON.stringify({ v: 1, q: 'a'.repeat(64), r: 'b'.repeat(64), o: offset }))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
function vulnOffset(cursor: string) {
  const token = JSON.parse(atob(cursor.replace(/-/g, '+').replace(/_/g, '/')));

  if (token.v !== 1 || token.q !== 'a'.repeat(64) || token.r !== 'b'.repeat(64)) {
    throw new Error('Changed synthetic cursor binding');
  }

  return token.o;
}

let queryClient: QueryClient;
function render(ui: ReactNode) {
  const view = renderUi(ui, {
    wrapper: ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>,
  });
  // Exercise disclosed inventory and filters through the same summaries as a user.
  for (const summary of screen.queryAllByText(/^(Пакеты образа \(SBOM\)$|Фильтры и сортировка ·)/, {
    selector: 'summary',
  })) {
    if (!summary.closest('details')!.open) {
      fireEvent.click(summary);
    }
  }

  return view;
}

let requests: URL[];
let overrides: Override[];
let secretOverride: ((wire: ReturnType<typeof secretWire>) => Response) | null;
beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  requests = [];
  overrides = [];
  secretOverride = null;
  vi.spyOn(toast, 'error');
  // Closed synthetic endpoint dispatcher; unexpected requests fail instead of reaching any network.
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, options: RequestInit) => {
      const url = new URL(path, 'https://synthetic.invalid');

      if (
        url.origin !== 'https://synthetic.invalid' ||
        options.method !== 'GET' ||
        !url.pathname.startsWith(`${BROWSER_SCANS_PATH}/${scanId}/`)
      ) {
        throw new Error('Unexpected synthetic endpoint');
      }

      requests.push(url);
      const params = url.searchParams;
      const kind = url.pathname.endsWith('/vuln')
        ? 'vuln'
        : url.pathname.endsWith('/sbom')
          ? 'sbom'
          : url.pathname.endsWith('/results')
            ? 'secret'
            : null;

      if (!kind || params.get('view') !== 'report-v1') {
        throw new Error('Unexpected report request');
      }

      // Contract-canonical echo, independent of the client query normalizer.
      const selectedSeverity = params.get('severity')?.split(',');
      const severity =
        selectedSeverity && !REPORT_SEVERITIES.every((item) => selectedSeverity.includes(item))
          ? REPORT_SEVERITIES.filter((item) => selectedSeverity.includes(item))
          : null;
      const normalized = {
        limit: Number(params.get('limit')),
        sort: params.get('sort'),
        filters:
          kind === 'vuln'
            ? { severity }
            : kind === 'sbom'
              ? { ecosystem: params.get('ecosystem'), name: params.get('name')?.toLowerCase() ?? null }
              : { ruleId: params.get('ruleId'), linePresence: params.get('linePresence') },
      };
      const cursor = params.get('cursor');
      const offset =
        cursor === null
          ? 0
          : kind === 'vuln'
            ? vulnOffset(cursor)
            : Number(/^opaque:(\d+)\/\+==$/.exec(cursor)?.[1]);

      if (!Number.isFinite(offset)) {
        throw new Error('Unexpected synthetic cursor');
      }

      const source = kind === 'vuln' ? vulnRows : kind === 'sbom' ? sbomRows : secretRows;
      let rows: (typeof source)[number][] = [...source];

      if (kind === 'vuln') {
        const selected = params.get('severity')?.split(',');
        rows = vulnRows.filter((item) => !selected || selected.includes(item.severity));

        if (params.get('sort') === 'severity:asc') {
          rows.reverse();
        }
      } else if (kind === 'sbom') {
        rows = sbomRows.filter(
          (item) =>
            (!params.get('ecosystem') || item.ecosystem === params.get('ecosystem')) &&
            (!params.get('name') || item.name.toUpperCase().includes(params.get('name')!.toUpperCase())),
        );

        if (params.get('sort')?.endsWith(':desc')) {
          rows.reverse();
        }
      } else {
        rows = secretRows.filter(
          (item) =>
            (!params.get('ruleId') || item.ruleId === params.get('ruleId')) &&
            (!params.get('linePresence') ||
              (item.line !== null) === (params.get('linePresence') === 'known')),
        );

        if (params.get('sort')?.endsWith(':desc')) {
          rows.reverse();
        }
      }

      const selected = rows.slice(offset, offset + normalized.limit);
      const page = {
        ...meta(),
        ...normalized,
        offset,
        returnedCount: selected.length,
        matchedCount: rows.length,
      };
      const nextCursor =
        offset + selected.length < rows.length
          ? kind === 'vuln'
            ? vulnCursor(offset + selected.length)
            : `opaque:${offset + selected.length}/+==`
          : null;
      const wire =
        kind === 'vuln'
          ? vulnWire({ findings: selected, page, nextCursor })
          : kind === 'sbom'
            ? sbomWire({ components: selected, page, nextCursor })
            : secretWire({ findings: selected, page, nextCursor });

      if (kind === 'secret' && secretOverride) {
        const override = secretOverride;
        secretOverride = null;

        return override(wire as ReturnType<typeof secretWire>);
      }

      return kind === 'vuln' && overrides.length
        ? overrides.shift()!(wire as ReturnType<typeof vulnWire>)
        : json(wire);
    }),
  );
});
afterEach(() => {
  cleanup();
  queryClient.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const transport = () =>
  createAuthorizedScanTransport({ subject: 'synthetic', currentSubject: () => 'synthetic' });
function mount(checks: ScanCheck[] = ['vuln'], scanStatus: ScanStatus = status) {
  const props = {
    status: { ...scanStatus, checks },
    transport: transport(),
    scope: ['synthetic', 1],
    demo: false,
    filter: 'all',
    onResetFilter: vi.fn(),
  };

  return { ...render(<ScanReportSections {...props} />), props };
}

const cve = () => within(screen.getByRole('region', { name: 'Результаты Уязвимости' }));
const cvePager = () => within(cve().getByRole('navigation', { name: 'Пагинация Уязвимости · сверху' }));
const next = async () => {
  fireEvent.click(cvePager().getByRole('button', { name: 'Следующая страница' }));
  await screen.findByText('CVE-2026-1007');
};
const retry = () => fireEvent.click(cve().getByRole('button', { name: 'Повторить загрузку Уязвимости' }));
const lastVulnRequest = () => requests.filter((url) => url.pathname.endsWith('/vuln')).at(-1)!;
const previousPage = 'Показана предыдущая страница';
const confirmationError = 'Не удалось подтвердить страницу отчёта.';
const loadError = 'Не удалось загрузить страницу.';
const replayError = 'Содержимое отчёта изменилось. Начните с первой страницы.';
const cursorError = 'Переход устарел. Начните с первой страницы.';
async function expectPageToast(message: string, label = 'Уязвимости') {
  const notify = vi.mocked(toast.error);
  await waitFor(() => expect(notify).toHaveBeenLastCalledWith(`${label}: ${message}`, { closeButton: true }));
  notify.mockClear();
}

describe('actual parser → opt-in HTTP transport → sections / dual cursor pagers', () => {
  it('loads all saved cancelled datasets, pages them independently and reloads without discarding results', async () => {
    const cancelled: ScanStatus = { ...status, state: 'cancelled' };
    const view = mount(['secret', 'sbom', 'vuln'], cancelled);
    const sbom = within(screen.getByLabelText('Пакеты SBOM'));
    const secrets = within(screen.getByRole('region', { name: 'Возможные секреты' }));
    await screen.findByText('CVE-2026-1000');
    await sbom.findByText('package-00');
    await secrets.findByText('ID: secret-0');
    await next();
    fireEvent.click(sbom.getByRole('button', { name: 'Далее · Пакеты · сверху' }));
    await sbom.findByText('package-25');
    fireEvent.click(secrets.getByRole('button', { name: 'Далее · Возможные секреты · сверху' }));
    await secrets.findByText('ID: secret-25');
    for (const section of [cve(), sbom, secrets]) {
      expect(section.getByText('Страница 2')).toBeVisible();
    }
    view.unmount();
    mount(['secret', 'sbom', 'vuln'], cancelled);
    await screen.findByText('CVE-2026-1000');
    await screen.findByText('package-00');
    await screen.findByText('ID: secret-0');
    expect(cve().getByText('Страница 1')).toBeVisible();
  });
  it.each(['secret', 'sbom', 'vuln'] as const)(
    'loads only the saved cancelled %s subset, without treating absent siblings as zero',
    async (check) => {
      mount(['secret', 'sbom', 'vuln'], {
        ...status,
        state: 'cancelled',
        perCheck: {
          secret: null,
          sbom: null,
          vuln: null,
          [check]: status.perCheck![check],
        },
      });
      await screen.findByText(
        check === 'secret' ? 'ID: secret-0' : check === 'sbom' ? 'package-00' : 'CVE-2026-1000',
      );
      expect(requests).toHaveLength(1);
      expect(requests[0].pathname.endsWith(check === 'secret' ? '/results' : `/${check}`)).toBe(true);
      for (const absent of (['secret', 'sbom', 'vuln'] as const).filter((kind) => kind !== check)) {
        const label =
          absent === 'secret'
            ? 'Возможные секреты'
            : absent === 'sbom'
              ? 'Пакеты SBOM'
              : 'Результаты Уязвимости';
        const report = within(screen.getByLabelText(label));
        expect(report.getByText(/не сохранён/)).toBeInTheDocument();
        expect(
          report.queryByText(/(Совпадений во всём отчёте|Подтверждённый итог).*: 0/),
        ).not.toBeInTheDocument();
      }
      expect(screen.queryByText(/Ожидаем результат Уязвимости/)).not.toBeInTheDocument();
    },
  );
  it('retains a completed failed checkpoint as failed after cancellation, never a checked zero', async () => {
    overrides.push((wire) =>
      json({
        outcome: 'failed',
        coverage: 'image',
        errorCode: 'SCAN_TIMEOUT',
        findings: [],
        nextCursor: null,
        page: { ...wire.page, returnedCount: 0, totalCount: null, matchedCount: null },
      }),
    );
    mount(['vuln'], {
      ...status,
      state: 'cancelled',
      perCheck: { vuln: { check: 'vuln', coverage: 'image', outcome: 'failed', errorCode: 'SCAN_TIMEOUT' } },
    });
    await screen.findByText(/Превышено время выполнения проверки/);
    expect(cve().getByRole('status')).toHaveTextContent('Сбой · не проверено');
    expect(requests).toHaveLength(1);
    expect(
      screen.queryByText(
        /0 находок в выполненной|Совпадений во всём отчёте Уязвимости: 0|Всего находок в проверенной области:/,
      ),
    ).not.toBeInTheDocument();
  });
  it('does not request cancelled reports without checkpoints or invent checked zero', () => {
    mount(['secret', 'sbom', 'vuln'], {
      ...status,
      state: 'cancelled',
      perCheck: { secret: null, sbom: null, vuln: null },
    });
    expect(requests).toHaveLength(0);
    expect(screen.getAllByText(/не сохранён/)).toHaveLength(3);
    expect(
      screen.queryByText(/Совпадений во всём отчёте|Всего находок в проверенной области|0 находок/),
    ).not.toBeInTheDocument();
  });
  it('preserves dual seven-row CVE pagers and independent SBOM page-size5 cursor reset, ranges and totals', async () => {
    mount(['vuln', 'sbom']);
    await screen.findByText('CVE-2026-1000');
    expect(cve().getAllByRole('navigation')).toHaveLength(2);
    expect(cve().getByText('Строки 1–7')).toBeVisible();
    expect(cve().getByText('Совпадений во всём отчёте Уязвимости: 30')).toBeVisible();
    expect(cve().getByText('По 7 находок на странице')).toBeVisible();
    expect(cve().queryByLabelText('Строк на странице · Уязвимости')).not.toBeInTheDocument();
    expect(lastVulnRequest().searchParams.get('limit')).toBe('7');
    await next();
    expect(cve().getByText('Страница 2')).toBeVisible();
    expect(cve().getByText('Строки 8–14')).toBeVisible();
    expect(lastVulnRequest().searchParams.get('cursor')).toBe(vulnCursor(7));
    for (const pager of cve().getAllByRole('navigation')) {
      expect(within(pager).getByRole('button', { name: 'Страница 2' })).toHaveAttribute(
        'aria-current',
        'page',
      );
    }
    const sbom = within(screen.getByLabelText('Пакеты SBOM'));
    await sbom.findByText('package-00');
    expect(sbom.getAllByRole('navigation')).toHaveLength(2);
    expect(sbom.getByText('Строки 1–25')).toBeVisible();
    fireEvent.click(sbom.getByRole('button', { name: 'Далее · Пакеты · сверху' }));
    await sbom.findByText('package-25');
    expect(requests.at(-1)?.searchParams.get('cursor')).toBe('opaque:25/+==');
    await chooseScanSelect(sbom.getByLabelText('Строк на странице · Пакеты'), '5');
    await sbom.findByText('package-00');
    expect(sbom.getByText('Строки 1–5')).toBeVisible();
    expect(sbom.getByText('Совпадений во всём отчёте Пакеты: 30')).toBeVisible();
    expect(requests.at(-1)?.pathname.endsWith('/sbom')).toBe(true);
    expect(requests.at(-1)?.searchParams.has('cursor')).toBe(false);
    expect(requests.at(-1)?.searchParams.get('limit')).toBe('5');
    expect(sbom.getByRole('button', { name: 'Назад · Пакеты · сверху' })).toBeDisabled();
    expect(cve().getByText('Строки 8–14')).toBeVisible();
  });
  it('uses matched count for checked filtered pagination and whole report for coverage; zero matches is not zero report', async () => {
    mount();
    await screen.findByText('CVE-2026-1000');
    fireEvent.click(cve().getByRole('button', { name: 'Высокие и критические' }));
    await waitFor(() => expect(cve().getByText('Совпадений во всём отчёте Уязвимости: 20')).toBeVisible());
    expect(cve().getByText('Полный итог Уязвимости: 30')).toBeVisible();
    expect(cve().getAllByRole('navigation')).toHaveLength(2);
    expect(cvePager().getByRole('button', { name: 'Страница 3' })).toBeEnabled();
    await chooseScanSelect(cve().getByLabelText('Уровень опасности · Уязвимости'), 'Не определён');
    expect(await cve().findByText('Совпадений во всём отчёте Уязвимости: 0')).toBeVisible();
    expect(cve().getByText('Полный итог Уязвимости: 30')).toBeVisible();
    expect(cve().getByRole('list', { name: 'Находки Уязвимости' })).toBeEmptyDOMElement();
    expect(cve().queryAllByRole('navigation')).toHaveLength(0);
    expect(cve().queryByText(/0 находок в выполненной/)).not.toBeInTheDocument();
  });
  it('sends independent global SBOM name/ecosystem and meaningful Secrets rule/line/sort controls', async () => {
    const fetchQuery = vi.spyOn(queryClient, 'fetchQuery');
    mount(['secret', 'sbom', 'vuln']);
    await screen.findByText('CVE-2026-1000');
    const sbom = within(screen.getByLabelText('Пакеты SBOM'));
    const secrets = within(screen.getByRole('region', { name: 'Возможные секреты' }));
    await sbom.findByText('package-00');
    await secrets.findByText('ID: secret-0');
    await chooseScanSelect(sbom.getByLabelText('Тип пакетов'), 'npm');
    await sbom.findByText('Совпадений во всём отчёте Пакеты: 15');
    fireEvent.change(sbom.getByLabelText('Название пакета'), { target: { value: 'PACKAGE-2' } });
    expect(requests.filter((url) => url.searchParams.has('name'))).toHaveLength(0);
    fireEvent.submit(sbom.getByLabelText('Название пакета').closest('form')!);
    await sbom.findByText('Совпадений во всём отчёте Пакеты: 10');
    expect(requests.at(-1)?.searchParams.get('name')).toBe('package-2');
    const sbomKey = fetchQuery.mock.calls.at(-1)![0].queryKey;
    expect(sbomKey.slice(0, 5)).toEqual(['synthetic', 1, 'report-page', status.scanId, 'sbom']);
    expect(sbomKey[5]).toEqual({
      view: 'report-v1',
      limit: 25,
      sort: 'name:asc',
      filters: { ecosystem: 'npm', name: 'package-2' },
    });
    expect(sbomKey.at(-1)).toBeNull();
    await chooseScanSelect(secrets.getByLabelText('Номер строки'), 'Известен');
    await secrets.findByText('Совпадений во всём отчёте Возможные секреты: 15');
    fireEvent.change(secrets.getByLabelText('Код правила'), { target: { value: 'RULE_B' } });
    fireEvent.submit(secrets.getByLabelText('Код правила').closest('form')!);
    await secrets.findByText('Совпадений во всём отчёте Возможные секреты: 8');
    expect(requests.at(-1)?.searchParams.get('ruleId')).toBe('RULE_B');
    const secretKey = fetchQuery.mock.calls.at(-1)![0].queryKey;
    expect(secretKey.slice(0, 5)).toEqual(['synthetic', 1, 'report-page', status.scanId, 'secret']);
    expect(secretKey[5]).toEqual({
      view: 'report-v1',
      limit: 25,
      sort: 'ruleId:asc',
      filters: { ruleId: 'RULE_B', linePresence: 'known' },
    });
    expect(secretKey.at(-1)).toBeNull();
    expect(queryClient.getQueryCache().getAll()).toEqual([]);
    expect(secrets.queryByText(/severity:/)).not.toBeInTheDocument();
    expect(cve().getByText('Строки 1–7')).toBeVisible();
  });
  it('distinguishes Secrets row numbers from the current page number', async () => {
    mount(['secret']);
    const secrets = within(screen.getByRole('region', { name: 'Возможные секреты' }));
    await secrets.findByText('ID: secret-0');
    fireEvent.click(secrets.getByRole('button', { name: 'Далее · Возможные секреты · сверху' }));
    await secrets.findByText('ID: secret-25');

    expect(secrets.getByRole('status')).toHaveTextContent('Страница 2');
    expect(secrets.getByRole('status')).toHaveTextContent('Строки 26–30');
    const [first, second] = secrets.getAllByRole('listitem');
    expect(first).toHaveTextContent('Возможный секрет · № 1 на этой странице');
    expect(second).toHaveTextContent('Возможный секрет · № 2 на этой странице');
  });
  it('renders a known Secrets line zero without exposing its evidence payload', async () => {
    secretOverride = (wire) =>
      json({
        ...wire,
        findings: wire.findings.map((finding, index) => (index === 0 ? { ...finding, line: 0 } : finding)),
      });
    mount(['secret']);
    const secrets = within(screen.getByRole('region', { name: 'Возможные секреты' }));
    await secrets.findByText('ID: secret-0');
    expect(secrets.getByText('Строка 0', { exact: true })).toBeVisible();
    expect(secrets.queryByText('redacted:0', { exact: false })).not.toBeInTheDocument();
  });
  it.each([
    [400, 'REPORT_CURSOR_QUERY_MISMATCH'],
    [409, 'REPORT_CURSOR_STALE'],
  ])('clears rows/history and retries FIRST on query-bound %s/%s', async (code, errorCode) => {
    mount();
    await screen.findByText('CVE-2026-1000');
    overrides.push(() => json({ errorCode }, Number(code)));
    fireEvent.click(cvePager().getByRole('button', { name: 'Следующая страница' }));
    await expectPageToast(cursorError);
    expect(cve().queryByText('CVE-2026-1000')).not.toBeInTheDocument();
    expect(cve().queryAllByRole('navigation')).toHaveLength(0);
    retry();
    await screen.findByText('CVE-2026-1000');
    expect(lastVulnRequest().searchParams.has('cursor')).toBe(false);
  });
  it.each([
    ['sbom', 'Пакеты', 'package-00', 'package-15'],
    ['secret', 'Возможные секреты', 'ID: secret-0', 'ID: secret-15'],
  ] as const)('%s restarts on page one when a Back retry returns 409', async (kind, label, first, fourth) => {
    mount([kind]);
    renderUi(<Toaster />);
    await screen.findByText(first);
    await chooseScanSelect(screen.getByLabelText(`Строк на странице · ${label}`), '5');
    await screen.findByText('Строки 1–5');
    const advance = () => fireEvent.click(screen.getByRole('button', { name: `Далее · ${label} · сверху` }));
    const back = () => screen.getByRole('button', { name: `Назад · ${label} · сверху` });
    for (const page of [2, 3, 4]) {
      advance();
      await screen.findByText(`Страница ${page}`);
    }

    const read = vi.mocked(fetch);
    const start = read.mock.calls.length;
    read
      .mockResolvedValueOnce(json({}, 503))
      .mockResolvedValueOnce(json({ errorCode: 'REPORT_CURSOR_STALE' }, 409));
    fireEvent.click(back());
    const retryBack = await screen.findByRole('button', { name: 'Повторить' });
    expect(screen.getByText(fourth)).toBeInTheDocument();
    fireEvent.click(retryBack);
    await expectPageToast(cursorError, label);
    expect(screen.queryByText(fourth)).not.toBeInTheDocument();
    expect(screen.queryAllByRole('navigation')).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: `Повторить загрузку ${label}` }));
    await screen.findByText(first);
    expect(screen.getByText('Строки 1–5')).toBeVisible();
    expect(back()).toBeDisabled();
    advance();
    await screen.findByText('Строки 6–10');
    const endpoint = kind === 'sbom' ? 'sbom' : 'results';
    const cursors = read.mock.calls.slice(start).map(([path, options]) => {
      const url = new URL(String(path), 'https://synthetic.invalid');
      expect(url.origin).toBe('https://synthetic.invalid');
      expect(url.pathname).toBe(`${BROWSER_SCANS_PATH}/${scanId}/${endpoint}`);
      expect(options?.method).toBe('GET');
      expect(options?.body).toBeUndefined();
      expect(url.searchParams.getAll('view')).toEqual(['report-v1']);
      expect(url.searchParams.getAll('limit')).toEqual(['5']);

      return url.searchParams.getAll('cursor');
    });
    expect(cursors).toEqual([['opaque:10/+=='], ['opaque:10/+=='], [], ['opaque:5/+==']]);
  });
  it('ordinary503 retains last confirmed rows and retries attempted opaque cursor; selection after error resets first', async () => {
    mount();
    await screen.findByText('CVE-2026-1000');
    overrides.push(() => json({}, 503));
    const advance = cvePager().getByRole('button', { name: 'Следующая страница' });
    fireEvent.click(advance);
    await expectPageToast(loadError);
    expect(cve().getByText(previousPage)).toBeVisible();
    expect(cve().getByText('CVE-2026-1000')).toBeVisible();
    expect(cve().queryByRole('button', { name: 'Повторить загрузку Уязвимости' })).not.toBeInTheDocument();
    fireEvent.click(advance);
    await screen.findByText('CVE-2026-1007');
    expect(lastVulnRequest().searchParams.get('cursor')).toBe(vulnCursor(7));
    overrides.push(() => json({}, 503));
    fireEvent.click(cvePager().getByRole('button', { name: 'Предыдущая страница' }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenLastCalledWith(
        'Не удалось открыть страницу 1',
        expect.objectContaining({ action: expect.objectContaining({ label: 'Повторить' }) }),
      ),
    );
    vi.mocked(toast.error).mockClear();
    await chooseScanSelect(cve().getByLabelText('Сортировка · Уязвимости'), 'Сначала низкие');
    await cve().findByText('Строки 1–7');
    expect(cve().getByText('CVE-2026-1029')).toBeVisible();
    expect(lastVulnRequest().searchParams.get('sort')).toBe('severity:asc');
    expect(lastVulnRequest().searchParams.has('cursor')).toBe(false);
    expect(toast.error).not.toHaveBeenCalled();
  });
  it('C4 remains content-only last-confirmed historical retention; failed recovery retains it, selection discards it', async () => {
    mount();
    await screen.findByText('CVE-2026-1000');
    await next();
    overrides.push((wire) =>
      json({
        ...wire,
        findings: wire.findings.map((item, index) => (index === 0 ? { ...item, fixedVersion: '9.9' } : item)),
      }),
    );
    fireEvent.click(cvePager().getByRole('button', { name: 'Предыдущая страница' }));
    await expectPageToast(replayError);
    expect(cve().getByText(previousPage)).toBeVisible();
    expect(cve().getByText('CVE-2026-1007')).toBeVisible();
    expect(cvePager().getByRole('button', { name: 'Предыдущая страница' })).toBeDisabled();
    overrides.push(() => json({}, 503));
    retry();
    await expectPageToast(loadError);
    expect(cve().getByText('CVE-2026-1007')).toBeVisible();
    expect(lastVulnRequest().searchParams.has('cursor')).toBe(false);
    fireEvent.click(cve().getByRole('button', { name: 'Высокие и критические' }));
    expect(cve().queryByText('CVE-2026-1007')).not.toBeInTheDocument();
    await screen.findByText('CVE-2026-1000');
    expect(cve().queryByText(previousPage)).not.toBeInTheDocument();
    expect(lastVulnRequest().searchParams.has('cursor')).toBe(false);
  });
  it.each(['metadata', 'access', 'stale', 'query', 'invalid-json'] as const)(
    'clears even retained C4 historical snapshot on %s failure',
    async (mode) => {
      mount();
      await screen.findByText('CVE-2026-1000');
      await next();
      overrides.push((wire) =>
        json({
          ...wire,
          findings: wire.findings.map((item, index) =>
            index === 0 ? { ...item, fixedVersion: '9.9' } : item,
          ),
        }),
      );
      fireEvent.click(cvePager().getByRole('button', { name: 'Предыдущая страница' }));
      await expectPageToast(replayError);
      expect(cve().getByText(previousPage)).toBeVisible();
      overrides.push((wire) =>
        mode === 'access'
          ? json({}, 403)
          : mode === 'stale'
            ? json({ errorCode: 'REPORT_CURSOR_STALE' }, 409)
            : mode === 'query'
              ? json({ errorCode: 'REPORT_CURSOR_QUERY_MISMATCH' }, 400)
              : mode === 'invalid-json'
                ? new Response('{bad-json')
                : json({ ...wire, page: { ...wire.page, version: 2 } }),
      );
      retry();
      const messages = {
        metadata: confirmationError,
        access: 'Доступ к отчёту утрачен.',
        stale: cursorError,
        query: cursorError,
        'invalid-json': confirmationError,
      };
      await expectPageToast(messages[mode]);
      expect(cve().queryByText('CVE-2026-1007')).not.toBeInTheDocument();
      expect(cve().queryAllByRole('navigation')).toHaveLength(0);
      expect(cve().queryByText(previousPage)).not.toBeInTheDocument();

      if (mode !== 'access') {
        retry();
        await screen.findByText('CVE-2026-1000');
        expect(lastVulnRequest().searchParams.has('cursor')).toBe(false);
      }
    },
  );
  it('does not downgrade malformed v2 on revisited cursor; strictly clears and first-recovers', async () => {
    const evidence = v2Evidence();
    overrides.push((wire) => json({ ...wire, ...evidence }));
    mount(['vuln'], {
      ...status,
      perCheck: {
        vuln: { ...status.perCheck!.vuln!, ...evidence } as NonNullable<ScanStatus['perCheck']>['vuln'],
      },
    });
    await screen.findByText('CVE-2026-1000');
    overrides.push((wire) => json({ ...wire, ...evidence }));
    await next();
    overrides.push((wire) => json({ ...wire, ...evidence, dbPolicy: null }));
    fireEvent.click(cvePager().getByRole('button', { name: 'Предыдущая страница' }));
    await expectPageToast(confirmationError);
    expect(cve().queryByText('CVE-2026-1007')).not.toBeInTheDocument();
    overrides.push((wire) => json({ ...wire, ...evidence }));
    retry();
    await screen.findByText('CVE-2026-1000');
    expect(lastVulnRequest().searchParams.has('cursor')).toBe(false);
  });
  it('unchanged Back/forward revisit and subject-remount isolation preserve existing fences', async () => {
    const mounted = mount();
    await screen.findByText('CVE-2026-1000');
    await next();
    fireEvent.click(cvePager().getByRole('button', { name: 'Предыдущая страница' }));
    await screen.findByText('CVE-2026-1000');
    await next();
    expect(toast.error).not.toHaveBeenCalled();
    mounted.rerender(<ScanReportSections {...mounted.props} scope={['other-synthetic', 2]} />);
    expect(cve().queryByText('CVE-2026-1007')).not.toBeInTheDocument();
    await screen.findByText('CVE-2026-1000');
    expect(lastVulnRequest().searchParams.has('cursor')).toBe(false);
  });
  it('reapplying the SAME selection resets history even after an error', async () => {
    mount();
    await screen.findByText('CVE-2026-1000');
    fireEvent.click(cve().getByRole('button', { name: 'Высокие и критические' }));
    await cve().findByText('Совпадений во всём отчёте Уязвимости: 20');
    await cve().findByText('Строки 1–7');
    expect(lastVulnRequest().searchParams.get('limit')).toBe('7');
    fireEvent.click(cvePager().getByRole('button', { name: 'Следующая страница' }));
    await screen.findByText('CVE-2026-1007');
    overrides.push(() => json({}, 503));
    fireEvent.click(cve().getByRole('button', { name: 'Высокие и критические' }));
    expect(cve().queryByText('CVE-2026-1007')).not.toBeInTheDocument();
    await expectPageToast(loadError);
    expect(cve().queryAllByRole('navigation')).toHaveLength(0);
    expect(lastVulnRequest().searchParams.has('cursor')).toBe(false);
    fireEvent.click(cve().getByRole('button', { name: 'Высокие и критические' }));
    await screen.findByText('CVE-2026-1000');
    expect(cvePager().getByRole('button', { name: 'Предыдущая страница' })).toBeDisabled();
  });
  it('disables controls while pending', async () => {
    overrides.push(() => new Promise<Response>(() => {}));
    mount();
    await waitFor(() => expect(requests).toHaveLength(1));
    expect(cve().getByLabelText('Сортировка · Уязвимости')).toBeDisabled();
    expect(cve().getByLabelText('Уровень опасности · Уязвимости')).toBeDisabled();
    expect(cve().getByRole('button', { name: 'Все уровни' })).toBeDisabled();
    expect(cve().getByRole('button', { name: 'Высокие и критические' })).toBeDisabled();
    expect(cve().getByRole('button', { name: 'Опасность неизвестна' })).toBeDisabled();
    expect(cve().queryAllByRole('navigation')).toHaveLength(0);
  });
  it('ignores late old-scope responses', async () => {
    let complete!: (response: Response) => void;
    overrides.push(
      (wire) =>
        new Promise<Response>((resolve) => {
          complete = (response) => resolve(response);
          void wire;
        }),
    );
    const mounted = mount();
    await waitFor(() => expect(requests).toHaveLength(1));
    mounted.rerender(<ScanReportSections {...mounted.props} scope={['other-synthetic', 2]} />);
    await screen.findByText('CVE-2026-1000');
    await act(async () =>
      complete(
        json(
          vulnWire({
            findings: vulnRows
              .slice(0, 7)
              .map((item, index) => (index === 0 ? { ...item, cveId: 'CVE-2026-9999' } : item)),
            page: meta({ limit: 7, returnedCount: 7 }),
            nextCursor: vulnCursor(7),
          }),
        ),
      ),
    );
    expect(cve().queryByText('CVE-2026-9999')).not.toBeInTheDocument();
    expect(cve().getByText('Страница 1')).toBeVisible();
  });
  it('same-ID secret line drift uses C4 retention, then line selection clears historical data', async () => {
    mount(['secret']);
    const secrets = within(screen.getByRole('region', { name: 'Возможные секреты' }));
    await secrets.findByText('ID: secret-0');
    fireEvent.click(secrets.getByRole('button', { name: 'Далее · Возможные секреты · сверху' }));
    await secrets.findByText('ID: secret-26');
    secretOverride = (wire) =>
      json({
        ...wire,
        findings: wire.findings.map((item, index) => (index === 0 ? { ...item, line: 123 } : item)),
      });
    fireEvent.click(secrets.getByRole('button', { name: 'Назад · Возможные секреты · сверху' }));
    await expectPageToast(replayError, 'Возможные секреты');
    expect(secrets.getByText(previousPage)).toBeVisible();
    const retainedId = secrets.getByText('ID: secret-26');
    fireEvent.click(
      within(retainedId.closest('li')!).getByText('Подробности · правило и место находки', {
        selector: 'summary',
      }),
    );
    expect(retainedId).toBeVisible();
    expect(secrets.getByRole('button', { name: 'Назад · Возможные секреты · сверху' })).toBeDisabled();
    await chooseScanSelect(secrets.getByLabelText('Номер строки'), 'Известен');
    expect(secrets.queryByText('ID: secret-26')).not.toBeInTheDocument();
    await secrets.findByText('ID: secret-1');
    expect(secrets.queryByText(previousPage)).not.toBeInTheDocument();
    expect(requests.at(-1)?.searchParams.has('cursor')).toBe(false);
  });
  it('ordinary network failure retains confirmation and same-cursor retry', async () => {
    mount();
    await screen.findByText('CVE-2026-1000');
    overrides.push(() => {
      throw new TypeError('Synthetic offline');
    });
    const advance = cvePager().getByRole('button', { name: 'Следующая страница' });
    fireEvent.click(advance);
    await expectPageToast(loadError);
    expect(cve().getByText('CVE-2026-1000')).toBeVisible();
    expect(cve().queryByRole('button', { name: 'Повторить загрузку Уязвимости' })).not.toBeInTheDocument();
    fireEvent.click(advance);
    await screen.findByText('CVE-2026-1007');
    expect(lastVulnRequest().searchParams.get('cursor')).toBe(vulnCursor(7));
  });
  it('unknown nonchecked totals do not become zero or no-match claims', async () => {
    overrides.push(() =>
      json({
        outcome: 'failed',
        coverage: 'image',
        errorCode: 'SCAN_FAILED',
        findings: [],
        nextCursor: null,
        page: meta({ limit: 7, returnedCount: 0, totalCount: null, matchedCount: null }),
      }),
    );
    mount(['vuln'], {
      ...status,
      perCheck: { vuln: { check: 'vuln', coverage: 'image', outcome: 'failed', errorCode: 'SCAN_FAILED' } },
    });
    await cve().findByText(/Не удалось выполнить проверку/);
    expect(cve().getByRole('status')).toHaveTextContent('Сбой · не проверено');
    expect(cve().queryAllByRole('navigation')).toHaveLength(0);
    expect(cve().queryByText(/Совпадений во всём отчёте Уязвимости: 0/)).not.toBeInTheDocument();
    expect(cve().queryByText(/По выбранному фильтру находок нет/)).not.toBeInTheDocument();
  });
  it('labels fixture controls unsupported and never sends view options', async () => {
    const readSecrets = vi.spyOn(fixtureScanTransport, 'results');
    render(
      <ScanReportSections
        status={{ scanId: 'partial-demo', state: 'partial' }}
        transport={fixtureScanTransport}
        scope={['demo']}
        demo
        filter="all"
        onResetFilter={vi.fn()}
      />,
    );
    await screen.findByText('Правило: SECRET_DETECTED · категория: secret');
    expect(screen.queryByText('Фильтры и сортировка · Возможные секреты')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Строк на странице · Возможные секреты')).not.toBeInTheDocument();
    expect(readSecrets).toHaveBeenCalled();
    expect(readSecrets.mock.calls.every(([, , , query]) => query === undefined)).toBe(true);
    expect(requests).toHaveLength(0);
  });
});
