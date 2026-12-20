import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { ScanFailureSummary } from '@/pages/scans/list/ScanFailureSummary/ScanFailureSummary';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import type { ScanStatus, ScanSummary, ScanTransport } from '@/shared/api/scans/scanTransport';

afterEach(cleanup);

function row(n: number, state: ScanSummary['state'] = 'failed'): ScanSummary {
  return { scanId: `scan-${n}`, targetLabel: `image:${n}`, state };
}

function status(scan: ScanSummary, errorCode = 'SCAN_TIMEOUT'): ScanStatus {
  return {
    scanId: scan.scanId,
    state: scan.state,
    perCheck: {
      secret: { check: 'secret', coverage: 'image', outcome: 'failed', errorCode },
    },
  };
}

function pendingStatus() {
  let resolve!: (value: ScanStatus) => void;
  const promise = new Promise<ScanStatus>((done) => {
    resolve = done;
  });

  return { promise, resolve };
}

function mount(scans: ScanSummary[], get: ScanTransport['get']) {
  const unused = () => {
    throw new Error('Unexpected transport method');
  };
  const transport: ScanTransport = {
    kind: 'fixture',
    capabilities: { list: true, create: false, cancel: false, events: false },
    get,
    list: unused,
    results: unused,
    sbom: unused,
    vuln: unused,
    create: unused,
    cancel: unused,
  };
  const user = userEvent.setup();
  render(
    <MemoryRouter>
      <ScanFailureSummary scans={scans} transport={transport} demo={false} />
    </MemoryRouter>,
  );

  return user;
}

const toggle = () => screen.getByRole('button', { name: 'Почему проверки не завершились?' });
const retry = { name: 'Повторить чтение статусов' };
const unreadable = { name: 'Не удалось прочитать статус проверки' };
const timeout = { name: 'Превышено время выполнения проверки' };
const unavailable = { name: 'Сканер недоступен' };

it('reads failed and partial runs only on expansion, then retries just the unreadable status', async () => {
  const first = row(1),
    second = row(2, 'partial');
  const get = vi
    .fn<ScanTransport['get']>()
    .mockResolvedValueOnce(status(first))
    .mockRejectedValueOnce(new Error('temporary read error'))
    .mockResolvedValueOnce(status(second, 'SCAN_UNAVAILABLE'));
  const user = mount([row(3, 'running'), first, row(4, 'completed'), second], get);
  expect(toggle()).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByRole('region', { name: 'Причины незавершённых проверок' })).not.toBeInTheDocument();
  expect(get).not.toHaveBeenCalled();

  await user.click(toggle());
  expect(toggle()).toHaveAttribute('aria-expanded', 'true');
  expect(await screen.findByRole('heading', unreadable)).toBeVisible();
  expect(screen.getByRole('heading', timeout)).toBeVisible();
  expect(screen.getByRole('status')).toHaveTextContent('Разобрано запусков: 1 из 2.');
  expect(get.mock.calls.map(([id]) => id)).toEqual([first.scanId, second.scanId]);

  await user.click(screen.getByRole('button', retry));
  expect(await screen.findByRole('heading', unavailable)).toBeVisible();
  expect(screen.getByRole('heading', timeout)).toBeVisible();
  expect(screen.queryByRole('heading', unreadable)).not.toBeInTheDocument();
  expect(screen.queryByRole('button', retry)).not.toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('Разобрано запусков: 2 из 2.');
  expect(get.mock.calls.map(([id]) => id)).toEqual([first.scanId, second.scanId, second.scanId]);
});

it('ignores a late response from a closed panel even after a fresh read succeeds', async () => {
  const scan = row(1),
    old = pendingStatus();
  const get = vi
    .fn<ScanTransport['get']>()
    .mockReturnValueOnce(old.promise)
    .mockResolvedValueOnce(status(scan, 'SCAN_UNAVAILABLE'));
  const user = mount([scan], get);
  await user.click(toggle());
  expect(screen.getByRole('status')).toHaveTextContent('Загружаем причины');
  await user.click(toggle());
  expect(toggle()).toHaveAttribute('aria-expanded', 'false');
  await user.click(toggle());
  expect(await screen.findByRole('heading', unavailable)).toBeVisible();
  await act(async () => old.resolve(status(scan)));
  expect(screen.queryByRole('heading', timeout)).not.toBeInTheDocument();
  expect(screen.getByRole('heading', unavailable)).toBeVisible();
  expect(get).toHaveBeenCalledTimes(2);
});

it('clears previously displayed groups on 403, discards pending responses and stops reading', async () => {
  const scans = Array.from({ length: 19 }, (_, i) => row(i + 1));
  const pending = pendingStatus();
  const get = vi.fn<ScanTransport['get']>(async (id) => {
    if (id === scans[1].scanId) {
      throw new Error('temporary read error');
    }

    if (id === scans[12].scanId) {
      throw new ScanAccessError(403);
    }

    if (id === scans[13].scanId) {
      return pending.promise;
    }

    return { ...status(scans[0]), scanId: id };
  });
  const user = mount(scans, get);
  await user.click(toggle());
  expect(await screen.findByRole('heading', timeout)).toBeVisible();
  expect(screen.getByRole('heading', unreadable)).toBeVisible();
  expect(screen.getAllByRole('link')).toHaveLength(12);
  await user.click(screen.getByRole('button', { name: 'Разобрать ещё: 7' }));
  expect(await screen.findByText(/Нет доступа к статусам/)).toBeVisible();
  const callsAtDenial = get.mock.calls.length;
  expect(callsAtDenial).toBeLessThan(scans.length);
  expect(screen.queryAllByRole('heading')).toHaveLength(0);
  expect(screen.queryAllByRole('link')).toHaveLength(0);
  expect(screen.queryByRole('button', retry)).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Разобрать ещё/ })).not.toBeInTheDocument();

  await act(async () => pending.resolve(status(scans[13])));
  expect(get).toHaveBeenCalledTimes(callsAtDenial);
  expect(screen.queryAllByRole('heading')).toHaveLength(0);
  expect(screen.getByRole('status')).toHaveTextContent('Нет доступа');
});

it('reads 25 runs in manual batches of 12, 12 and 1 without repeating earlier pages', async () => {
  const scans = Array.from({ length: 25 }, (_, i) => row(i + 1));
  const ids = scans.map((scan) => scan.scanId);
  const get = vi.fn<ScanTransport['get']>(async (scanId) => ({ scanId, state: 'failed' }));
  const user = mount(scans, get);
  for (const [action, total] of [
    ['Почему проверки не завершились?', 12],
    ['Разобрать ещё: 12', 24],
    ['Разобрать ещё: 1', 25],
  ] as const) {
    await user.click(screen.getByRole('button', { name: action }));
    expect(await screen.findByText(`Разобрано запусков: ${total} из 25.`)).toBeVisible();
    expect(get.mock.calls.map(([id]) => id)).toEqual(ids.slice(0, total));
    expect(screen.getAllByRole('link')).toHaveLength(total);
  }
  expect(screen.queryByRole('button', { name: /Разобрать ещё/ })).not.toBeInTheDocument();
});

it('treats a different scanId as unreadable rather than attaching its reason to the requested run', async () => {
  const requested = row(1),
    other = row(2);
  const get = vi
    .fn<ScanTransport['get']>()
    .mockResolvedValueOnce(status(other))
    .mockResolvedValueOnce(status(requested, 'SCAN_UNAVAILABLE'));
  const user = mount([requested], get);
  await user.click(toggle());
  expect(await screen.findByRole('heading', unreadable)).toBeVisible();
  expect(screen.getByRole('status')).toHaveTextContent('Разобрано запусков: 0 из 1.');
  expect(screen.queryByRole('heading', timeout)).not.toBeInTheDocument();
  expect(screen.getByRole('link')).toHaveAttribute('href', `/scans/${requested.scanId}`);
  await user.click(screen.getByRole('button', retry));
  expect(await screen.findByRole('heading', unavailable)).toBeVisible();
  expect(screen.queryByRole('heading', unreadable)).not.toBeInTheDocument();
  expect(get.mock.calls.map(([id]) => id)).toEqual([requested.scanId, requested.scanId]);
});
