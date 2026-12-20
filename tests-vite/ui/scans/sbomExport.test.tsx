import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { afterEach, expect, it, vi } from 'vitest';
import { ScanReportSections } from '@/features/scans/report/sections';
import { SbomExportButton } from '@/features/scans/report/ui/SbomExportButton/SbomExportButton';
import type { CheckedSbom } from '@/features/saved-report';
import * as exporter from '@/features/scans/report/model/sbomExport';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { fixtureScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import type { ScanSbom, ScanStatus, ScanTransport } from '@/shared/api/scans/scanTransport';
import { checkedAt, image, scanId, status as base } from './reportViewSynthetic';

const components = Array.from({ length: 101 }, (_, i) => ({
  ecosystem: 'apk' as const,
  name: `pkg-${100 + i}`,
  version: '1',
}));
const status: ScanStatus = {
  ...base,
  checks: ['sbom'],
  perCheck: { sbom: { ...base.perCheck!.sbom!, componentCount: components.length } },
};
function page(offset = 0, limit: 25 | 50 = 50, name: string | null = null): CheckedSbom {
  const matched = components.filter((row) => !name || row.name === name);
  const rows = matched.slice(offset, offset + limit);

  return {
    outcome: 'checked',
    coverage: 'image',
    image,
    platform: 'linux/amd64',
    os: { name: 'alpine', version: '3.0' },
    scannerVersion: 'synthetic',
    checkedAt,
    componentCount: components.length,
    components: rows,
    nextCursor: offset + limit < matched.length ? `cursor:${offset + limit}` : null,
    page: {
      version: 1,
      limit,
      offset,
      sort: 'name:asc',
      filters: { ecosystem: null, name },
      matchedCount: matched.length,
      totalCount: components.length,
      returnedCount: rows.length,
    },
  };
}

const displayed = page(0, 25, 'pkg-100');
const live = (sbom: ScanTransport['sbom']): ScanTransport => ({
  ...fixtureScanTransport,
  capabilities: { ...fixtureScanTransport.capabilities, list: true },
  kind: 'live',
  sbom,
});
const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
function session() {
  transitionScanSession('test-owner', client);
  const scope = ['live-scans', scanSession().generation, 'test-owner'] as const;
  const key = [...scope, 'scan', scanId];
  client.setQueryData(key, status);

  return { scope, key };
}

const buttonName = 'Скачать полный SBOM (JSON)';
afterEach(() => {
  cleanup();
  transitionScanSession(null, client);
  client.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('exports every cursor from the start despite an applied name filter, without changing the displayed page', async () => {
  const { scope } = session();
  const user = userEvent.setup();
  const read = vi.fn<ScanTransport['sbom']>(async (_id, cursor, _signal, query) =>
    page(cursor ? Number(cursor.split(':')[1]) : 0, query?.limit === 50 ? 50 : 25, query?.name),
  );
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  const create = vi.fn<(blob: Blob) => string>().mockReturnValue('blob:inventory');
  const revoke = vi.fn();
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = create;
      static revokeObjectURL = revoke;
    },
  );
  render(
    <QueryClientProvider client={client}>
      <ScanReportSections
        status={status}
        scope={scope}
        transport={live(read)}
        demo={false}
        filter="all"
        onResetFilter={() => {}}
      />
    </QueryClientProvider>,
  );
  await user.click(screen.getByText('Пакеты образа (SBOM)', { selector: 'summary' }));
  await user.click(screen.getByText('Фильтры и сортировка · Пакеты'));
  await user.type(screen.getByRole('combobox', { name: 'Название пакета' }), 'pkg-100{Enter}');
  await screen.findByText('Применённое название пакета: pkg-100');
  expect(create).not.toHaveBeenCalled();
  await user.click(await screen.findByRole('button', { name: buttonName }));
  await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
  expect(click.mock.instances[0]).toHaveProperty('download', `sbom-${scanId}.json`);
  const blob = create.mock.calls[0][0];
  expect(blob.type).toBe('application/json');
  const reader = new FileReader();
  const text = new Promise<string>((resolve) => {
    reader.onload = () => resolve(String(reader.result));
  });
  reader.readAsText(blob);
  expect(JSON.parse(await text)).toEqual({
    scanId,
    image,
    digest: status.digest,
    checkedAt,
    scannerVersion: 'synthetic',
    platform: 'linux/amd64',
    os: displayed.os,
    componentCount: 101,
    components,
  });
  expect(
    read.mock.calls
      .filter((call) => call[3]?.limit === 50)
      .map(([id, cursor, , query]) => [id, cursor, query]),
  ).toEqual(
    [undefined, 'cursor:50', 'cursor:100'].map((cursor) => [
      scanId,
      cursor,
      { view: 'report-v1', limit: 50 },
    ]),
  );
  expect(screen.getByText('Применённое название пакета: pkg-100')).toBeVisible();
  await waitFor(() => expect(revoke).toHaveBeenCalledWith('blob:inventory'));
});

it('keeps one full export pending when the confirmed pager changes pages', async () => {
  const { scope } = session();
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const read = vi.fn<ScanTransport['sbom']>(async (_, cursor, _signal, query) => {
    if (query?.limit === 50 && !cursor) {
      await held;
    }

    return page(cursor ? Number(cursor.split(':')[1]) : 0, query?.limit === 50 ? 50 : 25);
  });
  const download = vi.spyOn(exporter, 'downloadSbom').mockImplementation(() => {});
  render(
    <QueryClientProvider client={client}>
      <ScanReportSections
        status={status}
        scope={scope}
        transport={live(read)}
        demo={false}
        filter="all"
        onResetFilter={() => {}}
      />
    </QueryClientProvider>,
  );
  await userEvent.click(screen.getByText('Пакеты образа (SBOM)', { selector: 'summary' }));
  await userEvent.click(await screen.findByRole('button', { name: buttonName }));
  await userEvent.click(screen.getByRole('button', { name: 'Далее · Пакеты · сверху' }));
  await screen.findByText('Страница 2');
  const pending = screen.getByRole('button', { name: 'Готовим SBOM…' });
  expect(pending).toHaveAttribute('aria-disabled', 'true');
  fireEvent.click(pending);
  await act(async () => release());
  await waitFor(() => expect(download).toHaveBeenCalledTimes(1));
  expect(download.mock.calls[0][0].components).toEqual(components);
  expect(read.mock.calls.filter((call) => call[3]?.limit === 50)).toHaveLength(3);
});

it('does not download a partial file and restarts at page one on explicit retry', async () => {
  const { scope } = session();
  const read = vi
    .fn<ScanTransport['sbom']>()
    .mockResolvedValueOnce(page())
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(page())
    .mockResolvedValueOnce(page(50))
    .mockResolvedValueOnce(page(100));
  const download = vi.spyOn(exporter, 'downloadSbom').mockImplementation(() => {});
  const notify = vi.spyOn(toast, 'error');
  render(
    <QueryClientProvider client={client}>
      <SbomExportButton scope={scope} status={status} transport={live(read)} page={displayed} />
    </QueryClientProvider>,
  );
  const button = screen.getByRole('button', { name: buttonName });
  await userEvent.click(button);
  await waitFor(() =>
    expect(notify).toHaveBeenCalledWith('Не удалось скачать SBOM.', { id: 'scan-sbom-export' }),
  );
  expect(download).not.toHaveBeenCalled();
  expect(button).toHaveFocus();
  await userEvent.click(button);
  await waitFor(() => expect(download).toHaveBeenCalledTimes(1));
  expect(read.mock.calls.map((call) => call[1])).toEqual([
    undefined,
    'cursor:50',
    undefined,
    'cursor:50',
    'cursor:100',
  ]);
});

type Fault = (p: CheckedSbom) => ScanSbom;
const faults: Record<string, Fault> = {
  'failed outcome': () => ({
    outcome: 'failed',
    coverage: 'image',
    errorCode: 'SCAN_FAILED',
    components: [],
    nextCursor: null,
  }),
  'changed repository': (p) => ({ ...p, image: p.image.replace('alpine', 'nginx') }),
  'changed digest': (p) => ({ ...p, image: image.replace(/a{64}$/, 'b'.repeat(64)) }),
  'changed scanner': (p) => ({ ...p, scannerVersion: 'other' }),
  'changed check time': (p) => ({ ...p, checkedAt: '2026-02-02T00:00:00Z' }),
  'changed OS': (p) => ({ ...p, os: { ...p.os, version: '4' } }),
  'profile mismatch': (p) => ({ ...p, profile: 'public-hub-amd64-v1' }),
  'short chain': (p) => ({ ...p, nextCursor: null }),
  cycle: (p) => ({ ...p, nextCursor: 'cursor:50' }),
  'wrong count': (p) => ({ ...p, componentCount: 100 }),
  'wrong offset': (p) => ({ ...p, page: { ...p.page!, offset: 75 } }),
  'wrong total': (p) => ({ ...p, page: { ...p.page!, totalCount: 100 } }),
  'filtered page': (p) => ({ ...p, page: { ...p.page!, filters: { name: 'pkg', ecosystem: null } } }),
  'duplicate row': (p) => ({ ...p, components: [components[0], ...p.components.slice(1)] }),
  'request error': () => {
    throw new Error('offline');
  },
};
it.each(Object.keys(faults))('rejects the entire inventory on %s', async (fault) => {
  const read = vi.fn<ScanTransport['sbom']>(async (_id, cursor) =>
    cursor ? faults[fault](page(50)) : page(),
  );
  await expect(
    exporter.collectSbomExport(live(read), status, displayed, new AbortController().signal),
  ).rejects.toThrow();
  expect(read).toHaveBeenCalledTimes(2);
});

it.each([
  ['OS', { ...displayed, os: { ...displayed.os, version: '4' } }],
  [
    'package version',
    { ...displayed, components: displayed.components.map((row) => ({ ...row, version: '2' })) },
  ],
] as const)(
  'rejects a consistent full read that disagrees with the displayed %s',
  async (_label, visiblePage) => {
    const read = live(async (_id, cursor) => page(cursor ? Number(cursor.split(':')[1]) : 0));
    await expect(
      exporter.collectSbomExport(read, status, visiblePage, new AbortController().signal),
    ).rejects.toThrow();
  },
);

it.each(['unmount', 'invalidate', 'same-owner new session'] as const)(
  'discards late responses after %s, even if transport ignores abort',
  async (change) => {
    const { scope, key } = session();
    let finish!: (value: CheckedSbom) => void;
    const read = vi
      .fn<ScanTransport['sbom']>(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      )
      .mockResolvedValueOnce(page())
      .mockResolvedValueOnce(page(50));
    const download = vi.spyOn(exporter, 'downloadSbom').mockImplementation(() => {});
    const view = render(
      <QueryClientProvider client={client}>
        <SbomExportButton scope={scope} status={status} transport={live(read)} page={displayed} />
      </QueryClientProvider>,
    );
    const button = screen.getByRole('button', { name: buttonName });
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(read).toHaveBeenCalledTimes(3));
    expect(button).toHaveAttribute('aria-disabled', 'true');
    act(() => {
      if (change === 'unmount') {
        view.unmount();
      } else if (change === 'invalidate') {
        void client.invalidateQueries({ queryKey: key });
      } else {
        transitionScanSession('test-owner', client, true);
      }
    });
    expect(read.mock.calls[2][2]?.aborted).toBe(true);
    await act(async () => finish(page(100)));
    expect(download).not.toHaveBeenCalled();
    expect(read).toHaveBeenCalledTimes(3);
  },
);

it.each([
  ['demo', true, 'fixture'],
  ['demo with live transport', true, 'live'],
  ['fixture', false, 'fixture'],
] as const)('does not offer audit export in %s', async (_label, demo, kind) => {
  const { scope } = session();
  const read = vi.fn<ScanTransport['sbom']>(async () => page(0, 25));
  render(
    <QueryClientProvider client={client}>
      <ScanReportSections
        status={status}
        scope={scope}
        transport={{ ...live(read), kind }}
        demo={demo}
        filter="all"
        onResetFilter={() => {}}
      />
    </QueryClientProvider>,
  );
  await userEvent.click(screen.getByText('Пакеты образа (SBOM)', { selector: 'summary' }));
  await screen.findByText('pkg-100');
  expect(screen.queryByRole('button', { name: buttonName })).toBeNull();
  expect(read.mock.calls.every((call) => !call[3])).toBe(true);
});
