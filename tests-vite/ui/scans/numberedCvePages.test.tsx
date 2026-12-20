import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { afterEach, expect, it, vi } from 'vitest';
import { CursorReportPager, type PageDescription } from '@/features/scans/report/pagination';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
const token = (offset: number) =>
  btoa(JSON.stringify({ v: 1, q: 'a'.repeat(64), r: 'b'.repeat(64), o: offset }))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
it('jumps directly among numbered seven-row pages and preserves verified revisits', async () => {
  const notify = vi.spyOn(toast, 'error');
  const load = vi.fn(async (cursor: string | undefined) => {
    const start = cursor ? JSON.parse(atob(cursor.replace(/-/g, '+').replace(/_/g, '/'))).o : 0;

    return { start, rows: Array.from({ length: Math.min(7, 35 - start) }, (_, i) => `CVE-${start + i}`) };
  });
  const describe = (page: Awaited<ReturnType<typeof load>>): PageDescription => ({
    checked: true,
    identity: 'fixed-report',
    rowIds: page.rows,
    rowFingerprint: JSON.stringify(page.rows),
    total: 35,
    offset: page.start,
    nextCursor: page.start + 7 < 35 ? token(page.start + 7) : null,
  });
  render(
    <CursorReportPager
      reportKey="cve7"
      label="Уязвимости"
      enabled
      waiting="Ожидание"
      load={load}
      describe={describe}
      numberedPageSize={7}
    >
      {(page) => (
        <ul>
          {page.rows.map((row) => (
            <li key={row}>{row}</li>
          ))}
        </ul>
      )}
    </CursorReportPager>,
  );
  await screen.findByText('CVE-0');
  expect(screen.getAllByRole('listitem')).toHaveLength(7);
  const top = screen.getByRole('navigation', { name: 'Пагинация Уязвимости · сверху' });
  fireEvent.click(within(top).getByRole('button', { name: 'Страница 5' }));
  await screen.findByText('CVE-28');
  expect(load).toHaveBeenCalledTimes(2);
  expect(within(top).getByRole('button', { name: 'Страница 5' })).toHaveAttribute('aria-current', 'page');
  fireEvent.click(within(top).getByRole('button', { name: 'Страница 1' }));
  await screen.findByText('CVE-0');
  expect(load).toHaveBeenCalledTimes(3);
  expect(notify).not.toHaveBeenCalled();
});

type TestPage = { start: number; rows: string[]; fingerprint?: string };
type Position = 'top' | 'bottom';
const pageAt = (start: number): TestPage => ({
  start,
  rows: Array.from({ length: Math.min(7, 35 - start) }, (_, i) => `CVE-${start + i}`),
});
const describePage = (page: TestPage): PageDescription => ({
  checked: true,
  identity: 'fixed-report',
  rowIds: page.rows,
  rowFingerprint: page.fingerprint ?? JSON.stringify(page.rows),
  total: 35,
  offset: page.start,
  nextCursor: page.start + 7 < 35 ? token(page.start + 7) : null,
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });

  return { promise, resolve, reject };
}

function mountPager(load: (cursor: string | undefined, signal: AbortSignal) => Promise<TestPage>) {
  return render(
    <>
      <button type="button">Другое действие</button>
      <CursorReportPager
        reportKey="cve7-focus"
        label="Уязвимости"
        enabled
        waiting="Ожидание"
        load={load}
        describe={describePage}
        numberedPageSize={7}
      >
        {(page) => (
          <ul>
            {page.rows.map((row) => (
              <li key={row}>{row}</li>
            ))}
          </ul>
        )}
      </CursorReportPager>
    </>,
  );
}

async function delayedPager() {
  const pending = deferred<TestPage>();
  const load = vi.fn((cursor: string | undefined) => (cursor ? pending.promise : Promise.resolve(pageAt(0))));
  mountPager(load);
  await screen.findByText('CVE-0');

  return { pending, load };
}

const pager = (position: Position) =>
  within(
    screen.getByRole('navigation', {
      name: `Пагинация Уязвимости · ${position === 'top' ? 'сверху' : 'снизу'}`,
    }),
  );
const pageButton = (position: Position, page: number) =>
  pager(position).getByRole('button', { name: `Страница ${page}` });
const busy = () => document.querySelector('.scan-report-pages');

for (const position of ['top', 'bottom'] as const) {
  for (const outcome of ['success', 'failure'] as const) {
    for (const activation of ['Enter', 'click'] as const) {
      it(`${position} numbered ${activation}: delayed ${outcome} keeps the same focused button and blocks duplicates`, async () => {
        const notify = vi.spyOn(toast, 'error');
        const user = userEvent.setup();
        const { pending, load } = await delayedPager();
        const target = pageButton(position, 2);
        target.focus();

        if (activation === 'Enter') {
          await user.keyboard('{Enter}');
        } else {
          await user.click(target);
        }

        expect(load).toHaveBeenCalledTimes(2);
        expect(load.mock.calls[1][0]).toBe(token(7));
        expect(busy()).toHaveAttribute('aria-busy', 'true');
        expect(target).not.toBeDisabled();
        expect(target).toHaveAttribute('aria-disabled', 'true');
        expect(target).toHaveFocus();
        for (const side of ['top', 'bottom'] as const) {
          expect(pageButton(side, 2)).not.toBeDisabled();
          expect(pageButton(side, 2)).toHaveAttribute('aria-disabled', 'true');
          expect(pager(side).getByRole('button', { name: 'Предыдущая страница' })).toBeDisabled();
        }
        await user.keyboard('{Enter}{Enter}');
        await user.click(target);
        // Other pending buttons also dispatch clicks, but the imperative request/Go guards reject them.
        fireEvent.click(pageButton(position === 'top' ? 'bottom' : 'top', 5));
        expect(load).toHaveBeenCalledTimes(2);
        expect(screen.getAllByRole('listitem')).toHaveLength(7);
        expect(screen.getByText('CVE-0')).toBeVisible();
        await act(async () => {
          if (outcome === 'success') {
            pending.resolve(pageAt(7));
          } else {
            pending.reject(new Error('Synthetic next-page failure'));
          }
        });
        await waitFor(() => expect(busy()).toHaveAttribute('aria-busy', 'false'));
        expect(pageButton(position, 2)).toBe(target);
        expect(target).not.toHaveAttribute('aria-disabled', 'true');
        expect(target).not.toBeDisabled();
        expect(target).toHaveFocus();
        expect(screen.getAllByRole('listitem')).toHaveLength(7);

        if (outcome === 'success') {
          expect(screen.getByText('CVE-7')).toBeVisible();
          expect(screen.queryByText('CVE-0')).not.toBeInTheDocument();
          for (const side of ['top', 'bottom'] as const) {
            expect(pageButton(side, 2)).toHaveAttribute('aria-current', 'page');
          }
          await user.keyboard('{Enter}');
          expect(load).toHaveBeenCalledTimes(2);
        } else {
          expect(screen.getByText('CVE-0')).toBeVisible();
          expect(screen.queryByText('CVE-7')).not.toBeInTheDocument();
          expect(screen.getByText('Показана предыдущая страница')).toBeVisible();
          expect(notify).toHaveBeenCalledWith('Уязвимости: Не удалось загрузить страницу.', {
            closeButton: true,
          });
          expect(pageButton(position, 1)).toHaveAttribute('aria-current', 'page');
          expect(
            screen.queryByRole('button', { name: 'Повторить загрузку Уязвимости' }),
          ).not.toBeInTheDocument();
          expect(load).toHaveBeenCalledTimes(2);
          load.mockResolvedValueOnce(pageAt(7));

          if (activation === 'Enter') {
            await user.keyboard('{Enter}');
          } else {
            await user.click(target);
          }

          expect(await screen.findByText('CVE-7')).toBeVisible();
          expect(screen.queryByText('CVE-14')).not.toBeInTheDocument();
          expect(target).toHaveAttribute('aria-current', 'page');
          expect(target).toHaveFocus();
          expect(load.mock.calls.map(([cursor]) => cursor)).toEqual([undefined, token(7), token(7)]);
        }
      });
    }
    it(`${position} next arrow: pending ${outcome} preserves focus without native disabling`, async () => {
      const user = userEvent.setup();
      const { pending, load } = await delayedPager();
      const target = pager(position).getByRole('button', { name: 'Следующая страница' });
      target.focus();
      await user.keyboard('{Enter}');
      expect(target).not.toBeDisabled();
      expect(target).toHaveAttribute('aria-disabled', 'true');
      expect(target).toHaveFocus();
      await user.click(target);
      await user.keyboard('{Enter}');
      expect(load).toHaveBeenCalledTimes(2);
      await act(async () => {
        if (outcome === 'success') {
          pending.resolve(pageAt(7));
        } else {
          pending.reject(new Error('Synthetic arrow failure'));
        }
      });
      await waitFor(() => expect(busy()).toHaveAttribute('aria-busy', 'false'));
      expect(pager(position).getByRole('button', { name: 'Следующая страница' })).toBe(target);
      expect(target).not.toHaveAttribute('aria-disabled', 'true');
      expect(target).not.toBeDisabled();
      expect(target).toHaveFocus();
      expect(load).toHaveBeenCalledTimes(2);
    });
    it(`${position} ${outcome} does not steal focus after the user leaves pending pagination`, async () => {
      const user = userEvent.setup();
      const { pending } = await delayedPager();
      const target = pageButton(position, 2);
      target.focus();
      await user.keyboard('{Enter}');
      const elsewhere = screen.getByRole('button', { name: 'Другое действие' });
      await user.click(elsewhere);
      await act(async () => {
        if (outcome === 'success') {
          pending.resolve(pageAt(7));
        } else {
          pending.reject(new Error('Synthetic manual-focus failure'));
        }
      });
      await waitFor(() => expect(busy()).toHaveAttribute('aria-busy', 'false'));
      expect(elsewhere).toHaveFocus();
      expect(target).not.toHaveFocus();
    });
  }
  it(`${position} keeps first/last boundary buttons natively disabled and never dispatches them`, async () => {
    const user = userEvent.setup();
    const { pending, load } = await delayedPager();
    const previous = pager(position).getByRole('button', { name: 'Предыдущая страница' });
    expect(previous).toBeDisabled();
    await user.click(previous);
    await user.click(pageButton(position, 1));
    expect(load).toHaveBeenCalledTimes(1);
    const last = pageButton(position, 5);
    last.focus();
    await user.keyboard('{Enter}');
    await act(async () => {
      pending.resolve(pageAt(28));
    });
    await waitFor(() => expect(busy()).toHaveAttribute('aria-busy', 'false'));
    expect(pageButton(position, 5)).toBe(last);
    expect(last).toHaveFocus();
    const next = pager(position).getByRole('button', { name: 'Следующая страница' });
    expect(next).toBeDisabled();
    await user.click(next);
    expect(load).toHaveBeenCalledTimes(2);
    expect(load.mock.calls[1][0]).toBe(token(28));
    expect(screen.getAllByRole('listitem')).toHaveLength(7);
  });
}

it('rejects duplicate synchronous activations before pending state rerenders', async () => {
  const { pending, load } = await delayedPager();
  act(() => {
    fireEvent.click(pageButton('top', 2));
    fireEvent.click(pageButton('bottom', 5));
  });
  expect(load).toHaveBeenCalledTimes(2);
  expect(load.mock.calls[1][0]).toBe(token(7));
  await act(async () => {
    pending.resolve(pageAt(7));
  });
  await screen.findByText('CVE-7');
  expect(load).toHaveBeenCalledTimes(2);
});

it('access denial still removes private rows and both pagers without a retry action', async () => {
  const notify = vi.spyOn(toast, 'error');
  const { pending, load } = await delayedPager();
  fireEvent.click(pageButton('top', 2));
  await act(async () => {
    pending.reject(new ScanAccessError(403));
  });
  await waitFor(() =>
    expect(notify).toHaveBeenCalledWith('Уязвимости: Доступ к отчёту утрачен.', { closeButton: true }),
  );
  expect(screen.queryAllByRole('navigation')).toHaveLength(0);
  expect(screen.queryAllByRole('listitem')).toHaveLength(0);
  expect(screen.queryByRole('button', { name: 'Повторить загрузку Уязвимости' })).not.toBeInTheDocument();
  expect(load).toHaveBeenCalledTimes(2);
});

it('blocks numbered navigation after replay invalidation and retains the verified page during recovery', async () => {
  const notify = vi.spyOn(toast, 'error');
  const user = userEvent.setup();
  const recovery = deferred<TestPage>();
  let firstReads = 0;
  const load = vi.fn(async (cursor: string | undefined) => {
    if (cursor) {
      return pageAt(7);
    }

    firstReads++;

    if (firstReads === 2) {
      return { ...pageAt(0), fingerprint: 'changed-content-with-the-same-ids' };
    }

    return firstReads === 3 ? recovery.promise : pageAt(0);
  });
  mountPager(load);
  await screen.findByText('CVE-0');
  fireEvent.click(pageButton('top', 2));
  await screen.findByText('CVE-7');
  fireEvent.click(pageButton('bottom', 1));
  await waitFor(() =>
    expect(notify).toHaveBeenCalledWith(
      'Уязвимости: Содержимое отчёта изменилось. Начните с первой страницы.',
      { closeButton: true },
    ),
  );
  await waitFor(() => expect(busy()).toHaveAttribute('aria-busy', 'false'));
  expect(screen.getByText('CVE-7')).toBeVisible();
  expect(screen.getAllByRole('listitem')).toHaveLength(7);
  for (const side of ['top', 'bottom'] as const) {
    for (const button of pager(side).getAllByRole('button')) {
      expect(button).toBeDisabled();
    }
  }
  fireEvent.click(pageButton('top', 1));
  fireEvent.click(pageButton('bottom', 5));
  expect(load).toHaveBeenCalledTimes(3);

  const retry = screen.getByRole('button', { name: 'Повторить загрузку Уязвимости' });
  retry.focus();
  await user.keyboard('{Enter}');
  expect(retry).toHaveFocus();
  expect(retry).toHaveAttribute('aria-disabled', 'true');
  expect(screen.getByText('CVE-7')).toBeVisible();
  expect(screen.getByText('Показана предыдущая страница')).toBeVisible();
  expect(load.mock.calls.map(([cursor]) => cursor)).toEqual([undefined, token(7), undefined, undefined]);

  await act(async () => recovery.resolve(pageAt(0)));
  expect(await screen.findByText('CVE-0')).toBeVisible();
  expect(retry).not.toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveFocus();
});
