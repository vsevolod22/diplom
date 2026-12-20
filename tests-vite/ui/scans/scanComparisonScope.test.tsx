import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { LiveScanContext, type LiveContext } from '@/features/scans/liveScanContext';
import { ScanComparePage } from '@/pages/scans/ScanComparePage';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { fixtureScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { ScanNotFoundError } from '@/shared/api/scans/httpScanTransport';
import { compareDemoIds, compareDemoStatus } from '@/shared/api/scans/scanComparisonFixture';

const a = '00000000-0000-4000-8000-0000000000a1';
const b = '00000000-0000-4000-8000-0000000000b1';
const demo = (id: string) => (id === a ? compareDemoIds.a : compareDemoIds.b);
afterEach(cleanup);

it('offers the only available image report as the first selection and explains what is missing', async () => {
  const get = vi.fn();
  const targetLabel = 'registry-1.docker.io/library/alpine:3.21';
  const transport: LiveContext['transport'] = {
    ...fixtureScanTransport,
    kind: 'live',
    get,
    async listPage() {
      return { scans: [{ scanId: a, state: 'completed', targetLabel }], nextCursor: null };
    },
  };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/scans/compare']}>
        <LiveScanContext.Provider value={{ scope: ['live-scans', 1, 'fixture'], transport }}>
          <ScanComparePage />
        </LiveScanContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await screen.findByText(/Доступен один отчёт по образу/);
  expect(screen.getByRole('combobox', { name: 'A Исходная проверка' }).textContent).toContain(
    'library/alpine:3.21',
  );
  expect(screen.getByRole('combobox', { name: 'B Повторная проверка' }).textContent).toContain(
    'Выберите проверку',
  );
  expect(get).not.toHaveBeenCalled();
});

it('distinguishes reopening one report from an independent recheck and flags conflicting coverage', async () => {
  const get = vi.fn(async (id: string) => {
    const status = structuredClone(compareDemoStatus(compareDemoIds.a));

    if (!status.perCheck?.vuln) {
      throw new Error('Missing fixture coverage');
    }

    status.perCheck.vuln.errorCode = 'SCAN_FAILED';

    return { ...status, scanId: id };
  });
  const transport: LiveContext['transport'] = {
    ...fixtureScanTransport,
    kind: 'live',
    get,
    async listPage() {
      return { scans: [], nextCursor: null };
    },
    vuln: (_, ...args) => fixtureScanTransport.vuln(compareDemoIds.a, ...args),
    sbom: (_, ...args) => fixtureScanTransport.sbom(compareDemoIds.a, ...args),
  };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[`/scans/compare?a=${a}&b=${a}`]}>
        <LiveScanContext.Provider value={{ scope: ['live-scans', 1, 'fixture'], transport }}>
          <ScanComparePage />
        </LiveScanContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await screen.findByText(/Для A и B выбран один отчёт/);
  expect(screen.getAllByText('Противоречивые данные проверки')).toHaveLength(2);
  expect(get).toHaveBeenCalledTimes(1);
});

it('hides prior passports immediately on owner switch and reads the pair with the new owner', async () => {
  const transport: LiveContext['transport'] = {
    ...fixtureScanTransport,
    kind: 'live',
    async listPage() {
      return { scans: [], nextCursor: null };
    },
    async get(id) {
      return { ...compareDemoStatus(demo(id)), scanId: id };
    },
    vuln(id, ...args) {
      return fixtureScanTransport.vuln(demo(id), ...args);
    },
    sbom(id, ...args) {
      return fixtureScanTransport.sbom(demo(id), ...args);
    },
  };
  const foreign = vi.fn(async () => {
    throw new ScanNotFoundError();
  });
  const client = new QueryClient();
  const tree = (value: LiveContext) => (
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/scans/compare?a=${a}&b=${b}`]}>
        <LiveScanContext.Provider value={value}>
          <ScanComparePage />
        </LiveScanContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>
  );
  userEvent.setup();
  const writeText = vi
    .spyOn(navigator.clipboard, 'writeText')
    .mockRejectedValue(new Error('Clipboard unavailable'));
  try {
    transitionScanSession('owner-a', client, true);
    const { generation } = scanSession();
    const result = render(tree({ scope: ['live-scans', generation, 'owner-a'], transport }));
    const copy = await screen.findByRole('button', { name: 'Скопировать сводку проверки релиза' });
    const key = ['live-scans', generation, 'owner-a', 'compare', a, b];
    const confirmedPair = client.getQueryData(key);
    expect(confirmedPair).toBeDefined();
    fireEvent.click(copy);
    await waitFor(() => expect(copy.getAttribute('aria-disabled')).not.toBe('true'));
    expect(screen.queryByRole('textbox', { name: 'Текст для ручного копирования' })).toBeNull();
    expect(writeText).toHaveBeenCalledTimes(1);
    writeText.mockClear();
    act(() => {
      void client.invalidateQueries({ queryKey: key, refetchType: 'none' });
      fireEvent.click(copy);
    });
    expect(writeText).not.toHaveBeenCalled();
    await waitFor(() => expect(document.body.contains(copy)).toBe(false));
    act(() => {
      client.setQueryData(key, confirmedPair);
    });
    const restoredCopy = await screen.findByRole('button', { name: 'Скопировать сводку проверки релиза' });
    const draftKey = ['live-scans', generation, 'owner-a', 'comparison-note-draft'];
    fireEvent.change(screen.getByRole('textbox', { name: 'Заметка к паре' }), {
      target: { value: 'Личный черновик' },
    });
    expect(client.getQueriesData({ queryKey: draftKey })[0]?.[1]).toMatchObject({ draft: 'Личный черновик' });
    act(() => {
      transitionScanSession('owner-b', client);
      expect(document.body.contains(restoredCopy)).toBe(true);
      fireEvent.click(restoredCopy);
    });
    expect(writeText).not.toHaveBeenCalled();
    result.rerender(
      tree({
        scope: ['live-scans', scanSession().generation, 'owner-b'],
        transport: { ...transport, get: foreign },
      }),
    );
    expect(client.getQueriesData({ queryKey: draftKey })).toHaveLength(0);
    expect(screen.queryByDisplayValue('Личный черновик')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Паспорт A' })).toBeNull();
    await screen.findByText('Пара недоступна. Выберите две проверки из своей истории.');
    expect(foreign).toHaveBeenCalledTimes(2);
  } finally {
    writeText.mockRestore();
    cleanup();
    transitionScanSession(null, client);
  }
});
