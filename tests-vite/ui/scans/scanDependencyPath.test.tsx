import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider, focusManager, onlineManager } from '@tanstack/react-query';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ScanDependencyPath,
  type ScanDependencyPathSource,
} from '@/features/scans/report/ui/ScanDependencyPath/ScanDependencyPath';
import { ScanReportSections } from '@/features/scans/report/sections';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { fixtureScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { compareDemoIds, compareDemoStatus, compareDemoVuln } from '@/shared/api/scans/scanComparisonFixture';
import {
  MAX_DEPENDENCY_COMPONENTS,
  MAX_DEPENDENCY_EDGES,
  type ScanDependencies,
} from '@/shared/api/scans/scanDependencies';
import type { ScanStatus, ScanTransport } from '@/shared/api/scans/scanTransport';

const scanId = compareDemoIds.a;
const status = compareDemoStatus(scanId);
const target = { ecosystem: 'npm', name: 'example-web', version: '1.0.0' } as const;
const chainName = 'Подтверждённый путь зависимостей';
const detourName = 'Путь в обход выбранного узла';
const detourButton = 'Найти путь в обход';
const selectLabel = 'Промежуточный узел для обхода';
const pathButton = (label = '') => new RegExp(`^Путь зависимости: ${label}`);
const buildGraph = (
  components: AvailableGraph['components'],
  edges: AvailableGraph['dependencyGraph']['edges'],
): AvailableGraph => ({
  outcome: 'available',
  scanId,
  image: status.imageReference!,
  platform: 'linux/amd64',
  os: { name: 'debian', version: '12' },
  components,
  dependencyGraph: { version: 1, edges },
});
type AvailableGraph = Extract<ScanDependencies, { outcome: 'available' }>;
const pkg = (name: string) => ({ ...target, name });
const direct = buildGraph([target], [[-1, 0]]);
const clients = new Set<QueryClient>();
function client() {
  const result = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.add(result);

  return result;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((finish) => {
    resolve = finish;
  });

  return { promise, resolve };
}

function renderReport({
  dependencies,
  demo = false,
  scope = ['synthetic-owner', 1],
  scan = status,
  transport = fixtureScanTransport,
}: {
  dependencies?: ScanTransport['dependencies'];
  demo?: boolean;
  scope?: (string | number)[];
  scan?: ScanStatus;
  transport?: ScanTransport;
}) {
  const queryClient = client();
  function report(nextScope = scope) {
    return (
      <QueryClientProvider client={queryClient}>
        <ScanReportSections
          status={scan}
          scope={nextScope}
          transport={{ ...transport, dependencies }}
          demo={demo}
          filter="all"
          onResetFilter={() => {}}
        />
      </QueryClientProvider>
    );
  }

  const statusKey = demo ? ['scan', 'fixture', scan.scanId] : [...scope, 'scan', scan.scanId];
  queryClient.setQueryData(statusKey, scan);

  return { ...render(report()), queryClient, statusKey, report };
}

async function showPath(response: ScanDependencies, scan = status) {
  const read = vi.fn(async () => response);
  const source: ScanDependencyPathSource = {
    status: scan,
    queryKey: ['synthetic-graph', scan.scanId],
    isCurrent: () => true,
    read,
  };
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={client()}>
      <ScanDependencyPath source={source} target={target} />
    </QueryClientProvider>,
  );
  await user.click(screen.getByRole('button', { name: pathButton() }));

  return { user, read };
}

afterEach(() => {
  cleanup();
  for (const queryClient of clients) {
    queryClient.clear();
  }
  clients.clear();
  focusManager.setFocused(undefined);
  onlineManager.setOnline(true);
});

describe('on-demand report dependencies', () => {
  it('keeps existing reads and follow-up intact; opens one shared graph read from the exact CVE and SBOM rows', async () => {
    const pending = deferred<ScanDependencies>();
    const calls: string[] = [];
    const dependencies = vi.fn((id: string, signal?: AbortSignal) => {
      calls.push('dependencies');
      expect(id).toBe(scanId);
      expect(signal).toBeInstanceOf(AbortSignal);

      return pending.promise;
    });
    const vuln = compareDemoVuln(scanId);

    if (vuln.outcome !== 'checked') {
      throw new Error('Expected checked fixture');
    }

    const [first, second] = vuln.findings;
    const transport: ScanTransport = {
      ...fixtureScanTransport,
      vuln: async () => {
        calls.push('vuln');

        return { ...vuln, findings: [first, { ...second, installedVersion: '2.0.0' }] };
      },
      sbom: (...args) => {
        calls.push('sbom');

        return fixtureScanTransport.sbom(...args);
      },
    };
    const user = userEvent.setup();
    const view = renderReport({ dependencies, demo: true, transport });
    const cveToggle = await screen.findByRole('button', { name: pathButton(second.cveId) });
    const followup = within(cveToggle.closest('li')!).getByRole('link', { name: /Сравнить находку/ });
    expect(new URL((followup as HTMLAnchorElement).href).searchParams.get('finding')).toBe(second.findingId);
    expect(view.container.querySelector('.report-v2__sbom')).not.toHaveAttribute('open');
    expect(calls).toEqual(['vuln', 'sbom']);
    expect(dependencies).not.toHaveBeenCalled();

    cveToggle.focus();
    await user.keyboard('{Enter}');
    expect(cveToggle).toHaveFocus();
    expect(cveToggle).toHaveAttribute('aria-expanded', 'true');
    expect(await screen.findByText('Загружаем граф зависимостей…')).toBeVisible();
    expect(dependencies).toHaveBeenCalledTimes(1);
    await user.click(screen.getByText('Пакеты образа (SBOM)', { selector: 'summary' }));
    const sbomToggle = await screen.findByRole('button', {
      name: 'Путь зависимости: npm / example-web / 1.0.0',
    });
    expect(dependencies).toHaveBeenCalledTimes(1);
    await user.click(sbomToggle);
    expect(dependencies).toHaveBeenCalledTimes(1);

    await act(async () =>
      pending.resolve(
        buildGraph(
          [pkg('first-parent'), target, pkg('second-parent'), { ...target, version: '2.0.0' }],
          [
            [-1, 0],
            [0, 1],
            [-1, 2],
            [2, 3],
          ],
        ),
      ),
    );
    const cveChain = await within(cveToggle.closest('li')!).findByRole('list', { name: chainName });
    const sbomChain = await within(sbomToggle.closest('li')!).findByRole('list', { name: chainName });
    expect(cveChain).toHaveTextContent('second-parent');
    expect(cveChain).not.toHaveTextContent('first-parent');
    expect(cveChain).toHaveTextContent('example-web · npm / 2.0.0');
    expect(sbomChain).toHaveTextContent('first-parent');
    expect(sbomToggle).toHaveFocus();
    const sbomRow = within(sbomToggle.closest('li')!);
    await user.selectOptions(sbomRow.getByRole('combobox', { name: selectLabel }), '0');
    await user.click(sbomRow.getByRole('button', { name: detourButton }));
    expect(sbomRow.getByText(/путь без узла .* не найден/)).toBeVisible();
    expect(within(cveToggle.closest('li')!).getByRole('button', { name: detourButton })).toBeDisabled();
    expect(calls).toEqual(['vuln', 'sbom', 'dependencies']);
    await act(async () => {
      focusManager.setFocused(true);
      onlineManager.setOnline(false);
      onlineManager.setOnline(true);
      await view.queryClient.invalidateQueries({ queryKey: ['synthetic-owner', 1, 'report-dependencies'] });
    });
    expect(dependencies).toHaveBeenCalledTimes(1);
  });

  it('hides retained graph data when the parent becomes stale and does not reopen or read on recovery', async () => {
    const dependencies = vi.fn(async () => direct);
    const user = userEvent.setup();
    const view = renderReport({ dependencies });
    await user.click(await screen.findByRole('button', { name: pathButton('CVE-2099-1001') }));
    expect(await screen.findByRole('list', { name: chainName })).toBeVisible();

    await act(async () =>
      view.queryClient.invalidateQueries({ queryKey: view.statusKey, exact: true, refetchType: 'none' }),
    );
    expect(screen.getByText('CVE-2099-1001')).toBeVisible();
    expect(screen.queryByRole('list', { name: chainName })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: pathButton('CVE-2099-1001') })).not.toBeInTheDocument();

    act(() => {
      view.queryClient.setQueryData(view.statusKey, status);
    });
    expect(await screen.findByRole('button', { name: pathButton('CVE-2099-1001') })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(dependencies).toHaveBeenCalledTimes(1);
  });

  it('aborts an older owner read, ignores its late response, and makes a separate request for the next scope', async () => {
    const pending = deferred<ScanDependencies>();
    const dependencies = vi
      .fn<NonNullable<ScanTransport['dependencies']>>()
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce({ outcome: 'unavailable', scanId, reason: 'NO_GRAPH' });
    const user = userEvent.setup();
    const view = renderReport({ dependencies, scope: ['owner-a', 1] });
    await user.click(await screen.findByRole('button', { name: pathButton('CVE-2099-1001') }));
    const signal = dependencies.mock.calls[0][1];
    const newScope = ['owner-b', 2];
    view.queryClient.setQueryData([...newScope, 'scan', scanId], status);
    view.rerender(view.report(newScope));
    expect(signal?.aborted).toBe(true);
    await act(async () => pending.resolve(direct));
    const replacement = await screen.findByRole('button', { name: pathButton('CVE-2099-1001') });
    expect(replacement).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('list', { name: chainName })).not.toBeInTheDocument();
    expect(dependencies).toHaveBeenCalledTimes(1);
    await user.click(replacement);
    expect(await screen.findByText(/нет графа связей/)).toBeVisible();
    expect(dependencies).toHaveBeenCalledTimes(2);
  });

  it('fences the live owner session even before the report unmounts', async () => {
    const sessionClient = client();
    transitionScanSession('synthetic-owner', sessionClient);
    try {
      const dependencies = vi.fn(async () => direct);
      renderReport({ dependencies, scope: ['live-scans', scanSession().generation, 'synthetic-owner'] });
      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: pathButton('CVE-2099-1001') }));
      expect(await screen.findByRole('list', { name: chainName })).toBeVisible();
      act(() => transitionScanSession('other-owner', sessionClient));
      expect(screen.queryByRole('list', { name: chainName })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: pathButton('CVE-2099-1001') })).not.toBeInTheDocument();
      expect(dependencies).toHaveBeenCalledTimes(1);
    } finally {
      act(() => transitionScanSession(null, sessionClient));
    }
  });

  it('keeps the toggle focused on failure and retries only on explicit reopening', async () => {
    const dependencies = vi
      .fn<NonNullable<ScanTransport['dependencies']>>()
      .mockRejectedValueOnce(new Error('private transport error'))
      .mockResolvedValueOnce(direct);
    const user = userEvent.setup();
    renderReport({ dependencies });
    const toggle = await screen.findByRole('button', { name: pathButton('CVE-2099-1001') });
    await user.click(toggle);
    expect(await screen.findByText(/Не удалось загрузить граф/)).toBeVisible();
    expect(screen.queryByText('private transport error')).not.toBeInTheDocument();
    expect(toggle).toHaveFocus();
    expect(dependencies).toHaveBeenCalledTimes(1);
    await user.keyboard('{Enter}');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('list', { name: chainName })).toBeVisible();
    expect(toggle).toHaveFocus();
    expect(dependencies).toHaveBeenCalledTimes(2);
  });

  it('leaves reports without the optional method unchanged', async () => {
    renderReport({});
    expect(await screen.findByRole('link', { name: /Сравнить находку CVE-2099-1001/ })).toBeVisible();
    expect(screen.queryByRole('button', { name: pathButton() })).not.toBeInTheDocument();
  });
});

describe('detours in the saved inventory', () => {
  it('excludes the selected id, not a name, and keeps both endpoints even with ties and cycles', async () => {
    const { user, read } = await showPath(
      buildGraph(
        [
          pkg('bridge'),
          { ...pkg('bridge'), version: '2.0.0' },
          target,
          { ...target, version: '2.0.0' },
          pkg('other'),
        ],
        [
          [-1, 4],
          [-1, 3],
          [-1, -2],
          [-2, 1],
          [-2, 0],
          [0, 2],
          [1, 0],
          [0, 1],
          [1, 2],
          [4, 1],
        ],
      ),
    );
    const original = await screen.findByRole('list', { name: chainName });
    const select = screen.getByRole('combobox', { name: selectLabel });
    const search = screen.getByRole('button', { name: detourButton });
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Выберите узел показанного пути', 'Шаг 2: ОС · debian 12', 'Шаг 3: bridge · npm / 1.0.0']);
    expect(search).toBeDisabled();
    await user.tab();
    expect(select).toHaveFocus();
    await user.selectOptions(select, '0');
    expect(screen.queryByRole('list', { name: detourName })).not.toBeInTheDocument();
    await user.tab();
    await user.keyboard('{Enter}');
    expect(search).toHaveFocus();
    expect(screen.getByText(/найден путь от того же образа к той же версии пакета/)).toHaveAttribute(
      'role',
      'status',
    );
    const note = /только сохранённый SBOM.*не показывает, исчезнет ли уязвимость/;
    expect(screen.getByText(note)).toBeVisible();
    expect(select).toHaveAccessibleDescription(note);
    const steps = (list: HTMLElement) =>
      within(list)
        .getAllByRole('listitem')
        .map((item) => item.textContent);
    expect(steps(screen.getByRole('list', { name: detourName }))).toEqual([
      `Образ · ${status.imageReference}`,
      'ОС · debian 12',
      'bridge · npm / 2.0.0',
      'example-web · npm / 1.0.0',
    ]);
    await user.selectOptions(select, '-2');
    expect(screen.queryByRole('list', { name: detourName })).not.toBeInTheDocument();
    await user.click(search);
    expect(steps(screen.getByRole('list', { name: detourName }))).toEqual([
      `Образ · ${status.imageReference}`,
      'other · npm / 1.0.0',
      'bridge · npm / 2.0.0',
      'example-web · npm / 1.0.0',
    ]);
    expect(steps(original)).toEqual([
      `Образ · ${status.imageReference}`,
      'ОС · debian 12',
      'bridge · npm / 1.0.0',
      'example-web · npm / 1.0.0',
    ]);
    const toggle = screen.getByRole('button', { name: pathButton() });
    await user.click(toggle);
    expect(screen.queryByRole('list', { name: detourName })).not.toBeInTheDocument();
    await user.click(toggle);
    expect(screen.getByRole('button', { name: detourButton })).toBeEnabled();
    expect(screen.getByRole('combobox', { name: selectLabel })).toHaveValue('-2');
    expect(steps(screen.getByRole('list', { name: detourName }))).toEqual([
      `Образ · ${status.imageReference}`,
      'other · npm / 1.0.0',
      'bridge · npm / 2.0.0',
      'example-web · npm / 1.0.0',
    ]);
    await user.selectOptions(screen.getByRole('combobox', { name: selectLabel }), '0');
    expect(screen.queryByRole('list', { name: detourName })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: detourButton }));
    expect(screen.getByRole('list', { name: detourName })).toBeVisible();
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('does not start at an unrooted OS or substitute another version of the target', async () => {
    const { user, read } = await showPath(
      buildGraph(
        [pkg('parent'), target, { ...target, version: '2.0.0' }],
        [
          [-1, 0],
          [0, 1],
          [-1, 2],
          [-2, 1],
          [1, -2],
          [1, 2],
        ],
      ),
    );
    await user.selectOptions(await screen.findByRole('combobox', { name: selectLabel }), '0');
    await user.click(screen.getByRole('button', { name: detourButton }));
    const message = screen.getByText(/В сохранённом графе путь без узла .* не найден/);
    expect(message).toHaveAttribute('role', 'status');
    expect(message).toHaveTextContent(/не доказывает/);
    expect(screen.queryByRole('list', { name: detourName })).not.toBeInTheDocument();
    expect(read).toHaveBeenCalledTimes(1);
  });

  it.each([24, 25])('honors the depth boundary for a detour of %i edges', async (depth) => {
    const components = Array.from({ length: depth + 1 }, (_, i) => (i === depth ? target : pkg(`p-${i}`)));
    const longerBranch: [number, number][] = Array.from({ length: depth - 1 }, (_, i) => [i + 1, i + 2]);
    const { user } = await showPath(buildGraph(components, [[-1, 0], [0, depth], [-1, 1], ...longerBranch]));
    await user.selectOptions(await screen.findByRole('combobox', { name: selectLabel }), '0');
    await user.click(screen.getByRole('button', { name: detourButton }));

    if (depth === 24) {
      expect(within(screen.getByRole('list', { name: detourName })).getAllByRole('listitem')).toHaveLength(
        25,
      );
    } else {
      expect(screen.getByText(/Достигнут предел глубины поиска/)).toBeVisible();
      expect(screen.queryByRole('list', { name: detourName })).not.toBeInTheDocument();
      expect(screen.queryByText(/не найден/)).not.toBeInTheDocument();
    }
  });

  it('explains why a direct path has no detour action', async () => {
    await showPath(direct);
    expect(await screen.findByText(/нет промежуточных узлов/)).toBeVisible();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: detourButton })).not.toBeInTheDocument();
  });
});

describe('dependency path evidence', () => {
  it('renders one deterministic shortest chain through explicit edges, including the OS node, despite cycles', async () => {
    const preferred = { ...pkg('preferred'), 'bom-ref': 'raw-bom-reference' };
    await showPath(
      buildGraph(
        [preferred, pkg('tie'), pkg('longer'), target],
        [
          [-1, -2],
          [-2, 1],
          [1, 3],
          [-2, 2],
          [2, 1],
          [-2, 0],
          [0, -2],
          [0, 3],
        ],
      ),
    );
    const chain = await screen.findByRole('list', { name: chainName });
    expect(
      within(chain)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      `Образ · ${status.imageReference}`,
      'ОС · debian 12',
      'preferred · npm / 1.0.0',
      'example-web · npm / 1.0.0',
    ]);
    expect(screen.getByText(/Один кратчайший путь по SBOM/)).toBeVisible();
    expect(screen.getByText(/состав образа или зависимости пакетов/)).toBeVisible();
    expect(screen.queryByText(/raw-bom-reference/)).not.toBeInTheDocument();
  });

  it.each([
    [
      buildGraph(
        [
          { ...target, version: '2.0.0' },
          { ...target, ecosystem: 'deb' },
          { ...target, name: 'Example-Web' },
        ],
        [
          [-1, 0],
          [-1, 1],
          [-1, 2],
        ],
      ),
      /точное совпадение/,
    ],
    [buildGraph([target, target], [[-1, 0]]), /несколько точных совпадений/],
    [
      buildGraph(
        [target],
        [
          [-2, 0],
          [0, -2],
        ],
      ),
      /не устанавливает её происхождение/,
    ],
    [
      buildGraph(
        [target],
        [
          [-1, 0],
          [0, 999],
        ],
      ),
      /не удалось прочитать/,
    ],
    [
      buildGraph(
        Array.from({ length: 30 }, (_, i) => (i === 29 ? target : pkg(`intermediate-${i}`))),
        Array.from({ length: 30 }, (_, i) => [i - 1, i]),
      ),
      /в пределах поиска/,
    ],
    [
      buildGraph(
        [target],
        Array.from({ length: MAX_DEPENDENCY_EDGES + 1 }, (): [number, number] => [-1, 0]),
      ),
      /в пределах поиска/,
    ],
    [
      buildGraph(
        Array.from({ length: MAX_DEPENDENCY_COMPONENTS + 1 }, () => target),
        [[-1, 0]],
      ),
      /в пределах поиска/,
    ],
    [{ outcome: 'unavailable', scanId, reason: 'NO_GRAPH' } as const, /нет графа связей/],
    [{ outcome: 'unavailable', scanId, reason: 'SBOM_NOT_CHECKED' } as const, /Нет подтверждённого SBOM/],
  ] as const)('does not render an unconfirmed chain (%#)', async (response, reason) => {
    await showPath(response);
    expect(await screen.findByText(reason)).toBeVisible();
    expect(screen.queryByRole('list', { name: chainName })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: detourButton })).not.toBeInTheDocument();
  });

  it.each([
    [{ ...direct, scanId: 'other-scan' }, status],
    [{ ...direct, image: direct.image.replace('example/compare-demo', 'other/repository') }, status],
    [direct, { ...status, digest: `sha256:${'b'.repeat(64)}` }],
    [direct, { ...status, platform: 'linux/arm64' }],
    [{ outcome: 'unavailable', scanId: 'other-scan', reason: 'NO_GRAPH' } as const, status],
  ])(
    'does not surface a response with mismatched scan, image, digest or platform (%#)',
    async (response, scan) => {
      await showPath(response, scan);
      expect(await screen.findByText(/граф относится к этому отчёту/)).toBeVisible();
      expect(screen.queryByRole('list', { name: chainName })).not.toBeInTheDocument();
    },
  );
});
