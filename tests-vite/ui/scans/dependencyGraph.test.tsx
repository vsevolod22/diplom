import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ScanReportSections } from '@/features/scans/report/sections';
import { fixtureScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import {
  compareDemoDependencies,
  compareDemoIds,
  compareDemoSbom,
  compareDemoStatus,
} from '@/shared/api/scans/scanComparisonFixture';
import { parseScanDependencies, type ScanDependencies } from '@/shared/api/scans/scanDependencies';
import type { ScanTransport } from '@/shared/api/scans/scanTransport';

const scanId = compareDemoIds.a;
const status = compareDemoStatus(scanId);
const graphButton = 'Граф зависимостей образа';
const searchLabel = 'Поиск узла по имени, версии или экосистеме';
const clients = new Set<QueryClient>();

function renderReport(
  dependencies: ScanTransport['dependencies'],
  sbom: ScanTransport['sbom'] = fixtureScanTransport.sbom,
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.add(client);
  const statusKey = ['scan', 'fixture', scanId];
  client.setQueryData(statusKey, status);

  return {
    client,
    statusKey,
    user: userEvent.setup(),
    ...render(
      <QueryClientProvider client={client}>
        <ScanReportSections
          status={status}
          transport={{ ...fixtureScanTransport, dependencies, sbom }}
          demo
          scope={['fixture']}
          filter="all"
          onResetFilter={() => {}}
        />
      </QueryClientProvider>,
    ),
  };
}

afterEach(() => {
  cleanup();
  for (const client of clients) {
    client.clear();
  }
  clients.clear();
});

describe('dependency graph in the Docker report', () => {
  it('only reads on demand and shows the fixture’s directed edges in both views', async () => {
    const read = vi.fn(fixtureScanTransport.dependencies);
    const { user, container } = renderReport(read);
    const toggle = screen.getByRole('button', { name: graphButton });
    expect(toggle).toHaveAccessibleDescription(/если в SBOM сохранены связи зависимостей/);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(read).not.toHaveBeenCalled();
    toggle.focus();
    await user.keyboard('{Enter}');
    const search = await screen.findByRole('searchbox', { name: searchLabel });
    expect(read).toHaveBeenCalledTimes(1);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(container.querySelectorAll('.dependency-graph__edge')).toHaveLength(4);
    const graph = container.querySelector('.dependency-graph__canvas');
    expect(graph).toHaveAttribute('aria-hidden', 'true');

    await user.click(screen.getByRole('button', { name: 'Увеличить масштаб' }));
    expect(screen.getByLabelText('Масштаб графа')).toHaveTextContent('125%');
    const packageNode = screen.getByText('example-compat', { selector: '.dependency-graph__canvas text' });
    await user.click(packageNode);
    expect(screen.getByRole('button', { name: 'Соседние узлы' })).toHaveAttribute('aria-pressed', 'true');
    expect(container.querySelectorAll('.dependency-graph__edge')).toHaveLength(2);

    await user.type(search, 'EXAMPLE-WEB');
    const results = await screen.findByRole('list', { name: 'Результаты поиска узлов' });
    await user.click(within(results).getByRole('button', { name: 'example-web · npm / 1.0.0' }));
    expect(screen.getByText('Найдено: 1.')).toBeVisible();
    expect(screen.getByText(/Выбранный узел:/)).toHaveClass('sr-only');
    await user.click(screen.getByRole('button', { name: 'Путь от образа' }));
    await user.click(toggle);
    expect(screen.queryByRole('searchbox')).toBeNull();
    await user.click(toggle);
    expect(screen.getByRole('searchbox', { name: searchLabel })).toHaveValue('EXAMPLE-WEB');
    expect(screen.getByLabelText('Масштаб графа')).toHaveTextContent('125%');
    expect(screen.getByRole('button', { name: 'Путь от образа' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(results).getByRole('button')).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Текстовый вид' }));
    const path = screen.getByRole('list', { name: 'Узлы пути' });
    expect(
      within(path)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual([
      `Образ · ${status.imageReference}`,
      'example-compat · npm / 1.0.0',
      'example-web · npm / 1.0.0',
    ]);
    const edges = within(screen.getByRole('list', { name: 'Связи текущего вида' })).getAllByRole('listitem');
    expect(edges).toHaveLength(2);
    expect(edges[1]).toHaveTextContent(/example-compat.*→.*example-web/);

    await user.click(screen.getByRole('button', { name: 'Сбросить вид' }));
    expect(search).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Обзор' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Текстовый вид' }));
    expect(screen.getByLabelText('Масштаб графа')).toHaveTextContent('100%');
    await user.click(toggle);
    await user.click(toggle);
    expect(await screen.findByRole('searchbox', { name: searchLabel })).toBeVisible();
    expect(read).toHaveBeenCalledTimes(1);
  }, 15_000);

  it('selects same-name packages by version and resets the selection to the image', async () => {
    const graph = compareDemoDependencies(scanId);
    const sbom = compareDemoSbom(scanId);

    if (graph.outcome !== 'available' || sbom.outcome !== 'checked') {
      throw new Error('Expected a demo SBOM with a graph');
    }

    const components = graph.components.map((node) =>
      node.name === 'example-compat' ? { ...node, name: 'example-web', version: '2.0.0' } : node,
    );
    const { user } = renderReport(
      async () => parseScanDependencies({ ...graph, components }, scanId),
      async () => ({ ...sbom, components }),
    );
    await user.click(screen.getByRole('button', { name: graphButton }));
    await user.type(await screen.findByRole('searchbox', { name: searchLabel }), 'example-web');
    const results = within(await screen.findByRole('list', { name: 'Результаты поиска узлов' }));
    const image = `Образ · ${status.imageReference}`;
    const direct = 'example-web · npm / 2.0.0';
    const transitive = 'example-web · npm / 1.0.0';
    const path = () =>
      within(screen.getByRole('list', { name: 'Узлы пути' }))
        .getAllByRole('button')
        .map((button) => button.textContent);

    await user.click(results.getByRole('button', { name: transitive }));
    expect(screen.getByText(/Выбранный узел:/)).toHaveTextContent(transitive);
    await user.click(screen.getByRole('button', { name: 'Путь от образа' }));
    await user.click(screen.getByRole('button', { name: 'Текстовый вид' }));
    expect(path()).toEqual([image, direct, transitive]);
    await user.click(results.getByRole('button', { name: direct }));
    expect(screen.getByText(/Выбранный узел:/)).toHaveTextContent(direct);
    expect(path()).toEqual([image, direct]);
    await user.click(screen.getByRole('button', { name: 'Сбросить вид' }));
    expect(screen.getByText(/Выбранный узел:/)).toHaveTextContent(image);
  });

  it('keeps the first clicked node when another takes its place and separates adjacent diagonals', async () => {
    const { user, container } = renderReport(fixtureScanTransport.dependencies);
    await user.click(screen.getByRole('button', { name: graphButton }));
    await screen.findByRole('searchbox', { name: searchLabel });
    const edges = Array.from(
      container.querySelectorAll('.dependency-graph__edge'),
      (edge) => edge.getAttribute('d')!,
    );
    const diagonals = edges.filter((edge) => edge.includes(' C '));
    expect(diagonals).toHaveLength(2);
    const [left, right] = diagonals.map((d) => d.split(' ').map(Number)).sort((a, b) => a[1] - b[1]);
    expect(left[1]).toBeLessThan(right[8]);
    const node = (name: string) => screen.getByText(name, { selector: '.dependency-graph__node-name' });
    fireEvent.click(node('example-compat'), { detail: 1, clientX: 120, clientY: 100 });
    fireEvent.click(node('example-web'), { detail: 2, clientX: 120, clientY: 100 });
    expect(node('example-compat').closest('[data-selected]')).toHaveAttribute('data-selected', 'true');
    fireEvent.click(node('example-web'), { detail: 1, clientX: 210, clientY: 100 });
    expect(node('example-web').closest('[data-selected]')).toHaveAttribute('data-selected', 'true');
  });

  it('shares an inflight read with a row; closing the graph leaves the row reading', async () => {
    let finish!: (data: ScanDependencies) => void;
    const read = vi.fn<NonNullable<ScanTransport['dependencies']>>(
      () => new Promise((resolve) => (finish = resolve)),
    );
    const { user } = renderReport(read);
    const toggle = screen.getByRole('button', { name: graphButton });
    await user.click(toggle);
    expect(screen.getByText('Загружаем связи из SBOM…')).toBeVisible();
    await user.click(await screen.findByRole('button', { name: /Путь зависимости: CVE-2099-1001/ }));
    expect(read).toHaveBeenCalledTimes(1);
    const signal = read.mock.calls[0][1];
    await user.click(toggle);
    expect(signal?.aborted).toBe(false);
    await act(async () => finish(compareDemoDependencies(scanId)));
    expect(await screen.findByRole('list', { name: 'Подтверждённый путь зависимостей' })).toBeVisible();
    await user.click(toggle);
    expect(await screen.findByRole('searchbox', { name: searchLabel })).toBeVisible();
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('unsubscribes an obsolete read and never restores the old panel', async () => {
    let finish!: (data: ScanDependencies) => void;
    const read = vi.fn<NonNullable<ScanTransport['dependencies']>>(
      () => new Promise((resolve) => (finish = resolve)),
    );
    const { user, client, statusKey } = renderReport(read);
    await user.click(screen.getByRole('button', { name: graphButton }));
    const signal = read.mock.calls[0][1];
    await act(async () =>
      client.invalidateQueries({ queryKey: statusKey, exact: true, refetchType: 'none' }),
    );
    expect(signal?.aborted).toBe(true);
    expect(screen.queryByRole('button', { name: graphButton })).not.toBeInTheDocument();
    await act(async () => {
      finish(compareDemoDependencies(scanId));
      client.setQueryData(statusKey, status);
    });
    expect(await screen.findByRole('button', { name: graphButton })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(screen.queryByRole('searchbox', { name: searchLabel })).not.toBeInTheDocument();
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('offers an explicit retry and distinguishes missing SBOM edges from a failed request', async () => {
    const read = vi
      .fn<NonNullable<ScanTransport['dependencies']>>()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ scanId, outcome: 'unavailable', reason: 'NO_GRAPH' });
    const { user } = renderReport(read);
    await user.click(screen.getByRole('button', { name: graphButton }));
    expect(await screen.findByText('Не удалось загрузить граф зависимостей.')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Повторить загрузку' }));
    expect(await screen.findByText('В сохранённом SBOM нет графа связей.')).toBeVisible();
    expect(screen.queryByRole('searchbox', { name: searchLabel })).not.toBeInTheDocument();
    expect(read).toHaveBeenCalledTimes(2);
  });
});
