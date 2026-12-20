import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { LiveScanContext, type LiveContext } from '@/features/scans/liveScanContext';
import { ScanComparePage } from '@/pages/scans/ScanComparePage';
import { fixtureScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import {
  compareDemoIds,
  compareDemoScans,
  compareDemoStatus,
} from '@/shared/api/scans/scanComparisonFixture';

const a = '00000000-0000-4000-8000-0000000000a1';
const b = '00000000-0000-4000-8000-0000000000b1';
const demoId = (id: string) => (id === a ? compareDemoIds.a : compareDemoIds.b);
const targetLabel = (id: string) => `compare-demo:${id === a ? 'A' : 'B'}`;

function liveTransport(overrides: Partial<LiveContext['transport']> = {}): LiveContext['transport'] {
  return {
    ...fixtureScanTransport,
    kind: 'live',
    async listPage() {
      return {
        scans: compareDemoScans()
          .filter((scan) => scan.scanId === compareDemoIds.a || scan.scanId === compareDemoIds.b)
          .map((scan) => ({
            ...scan,
            scanId: scan.scanId === compareDemoIds.a ? a : b,
            targetLabel: targetLabel(scan.scanId === compareDemoIds.a ? a : b),
          })),
        nextCursor: null,
      };
    },
    async get(id, signal) {
      if (id !== a && id !== b) {
        return fixtureScanTransport.get(id, signal);
      }

      return { ...compareDemoStatus(demoId(id)), scanId: id };
    },
    vuln(id, ...args) {
      return fixtureScanTransport.vuln(demoId(id), ...args);
    },
    sbom(id, ...args) {
      return fixtureScanTransport.sbom(demoId(id), ...args);
    },
    ...overrides,
  };
}

function tree(transport: LiveContext['transport'], client: QueryClient) {
  return (
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/scans/compare?a=${a}&b=${b}`]}>
        <LiveScanContext.Provider value={{ scope: ['live-scans', 1, 'owner-a'], transport }}>
          <ScanComparePage />
        </LiveScanContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const noteField = () => screen.getByRole('textbox', { name: 'Заметка к паре' });
const noteStatus = () => within(screen.getByRole('region', { name: 'Заметка к паре' })).getByRole('status');

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

it('keeps an unsaved note draft when the same pair is compared again without writing it to storage', async () => {
  let reads = 0;
  const transport = liveTransport({
    async get(id, signal) {
      reads += 1;

      if (id !== a && id !== b) {
        return fixtureScanTransport.get(id, signal);
      }

      return { ...compareDemoStatus(demoId(id)), scanId: id };
    },
  });
  render(tree(transport, new QueryClient()));
  const field = await screen.findByRole('textbox', { name: 'Заметка к паре' });
  fireEvent.change(field, { target: { value: 'Кандидат в релиз.' } });
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить заметку' }));
  expect(noteStatus()).toBeEmptyDOMElement();
  const key = localStorage.key(0)!;
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual({ version: 1, text: 'Кандидат в релиз.' });

  fireEvent.change(field, { target: { value: 'Кандидат в релиз.\nОтложить выпуск до обновления zlib.' } });
  expect(noteStatus()).toHaveTextContent('Черновик');
  const writes = vi.spyOn(Storage.prototype, 'setItem');
  const readsBeforeRepeat = reads;
  fireEvent.click(screen.getByRole('button', { name: /^Сравнить$/ }));
  await waitFor(() => expect(reads).toBeGreaterThan(readsBeforeRepeat));
  await waitFor(() => expect(screen.getByRole('button', { name: /^Сравнить$/ })).toBeVisible());

  expect(noteField()).toBe(field);
  expect(noteField()).toHaveValue('Кандидат в релиз.\nОтложить выпуск до обновления zlib.');
  expect(noteStatus()).toHaveTextContent('Черновик');
  expect(writes).not.toHaveBeenCalled();
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual({ version: 1, text: 'Кандидат в релиз.' });

  fireEvent.click(screen.getByRole('button', { name: 'Поменять A и B' }));
  fireEvent.click(screen.getByRole('button', { name: /^Сравнить$/ }));
  await waitFor(() => {
    expect(screen.getByRole('textbox', { name: 'Заметка к паре' })).not.toBe(field);
  });
  expect(noteField()).toHaveValue('');
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual({ version: 1, text: 'Кандидат в релиз.' });
});

it('hides the note and its draft when report access is denied', async () => {
  const client = new QueryClient();
  const view = render(tree(liveTransport(), client));
  const field = await screen.findByRole('textbox', { name: 'Заметка к паре' });
  fireEvent.change(field, { target: { value: 'Черновик до отказа доступа.' } });
  view.rerender(
    tree(
      liveTransport({
        async listPage() {
          throw new ScanAccessError(403);
        },
      }),
      client,
    ),
  );
  await waitFor(() =>
    expect(screen.queryByRole('textbox', { name: 'Заметка к паре' })).not.toBeInTheDocument(),
  );
  expect(screen.getByRole('alert')).toHaveTextContent('История проверок недоступна');
  expect(localStorage.length).toBe(0);
});
