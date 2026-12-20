import '@testing-library/jest-dom/vitest';
import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { FindingAnalystReview } from '@/features/scans/report/ui/FindingAnalystReview/FindingAnalystReview';
import type { AnalystReview, AnalystReviewTransport } from '@/shared/api/scans/analystReview';
import { ScanAccessError, ScanHttpError, ScanNotFoundError } from '@/shared/api/scans/httpScanTransport';
import { chooseScanSelect } from './scanSelectTestUtils';

const scope = {
  scanId: '00000000-0000-4000-8000-000000000001',
  findingId: `vuln-${'a'.repeat(64)}`,
  digest: `sha256:${'b'.repeat(64)}`,
  platform: 'linux/amd64',
  checkedAt: '2026-02-20T12:00:00.000Z',
  snapshotKey: 'c'.repeat(64),
};
const target = scope;
const evaluatedAt = Date.parse('2026-03-01T23:59:00Z');
const firstDecision = {
  revision: 1,
  decision: 'track',
  reason: 'Исходная проверенная причина',
  reviewOn: '2026-03-06',
  recordedAt: Date.parse('2026-02-28T13:20:00Z'),
} satisfies AnalystReview['history'][number];
const empty: AnalystReview = { target, evaluatedAt, revision: 0, state: 'unreviewed', history: [] };
const tracked: AnalystReview = { ...empty, revision: 1, state: 'current', history: [firstDecision] };
const note = '<em>Учебная пометка</em>\nОбычная причина';
const exception = {
  revision: 2,
  decision: 'exception',
  reason: note,
  reviewOn: '2026-05-30',
  recordedAt: evaluatedAt,
} as const;
const reviewed: AnalystReview = { ...tracked, revision: 2, history: [firstDecision, exception] };

function mockTransport(initial = tracked) {
  return {
    read: vi.fn<AnalystReviewTransport['read']>().mockResolvedValue(initial),
    save: vi.fn<AnalystReviewTransport['save']>().mockResolvedValue(reviewed),
  };
}

function deferredReview() {
  let resolve!: (review: AnalystReview) => void;
  const promise = new Promise<AnalystReview>((accept) => {
    resolve = accept;
  });

  return { promise, resolve };
}

function toggle() {
  fireEvent.click(screen.getByText('Решение аналитика', { selector: 'summary' }));
}

const reasonInput = () => screen.getByRole('textbox', { name: 'Причина' });
const dateInput = () => screen.getByLabelText('Дата пересмотра (UTC)');
const saveButton = () => screen.getByRole('button', { name: 'Сохранить решение' });
const refreshButton = () => screen.getByRole('button', { name: 'Обновить историю' });
const form = () => screen.getByRole('form', { name: 'Решение аналитика' });

function fillDraft(reason = note, reviewOn = '2026-03-02') {
  fireEvent.change(reasonInput(), { target: { value: reason } });
  fireEvent.change(dateInput(), { target: { value: reviewOn } });
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('loads only on disclosure, sends one snapshot-bound save, and shows ordered history as plain text', async () => {
  const transport = mockTransport();
  const pending = deferredReview();
  transport.save.mockReturnValueOnce(pending.promise);
  const { container } = render(
    <StrictMode>
      <FindingAnalystReview {...scope} transport={transport} />
    </StrictMode>,
  );
  expect(transport.read).not.toHaveBeenCalled();
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();

  toggle();
  await screen.findByText(firstDecision.reason);
  expect(transport.read).toHaveBeenCalledExactlyOnceWith(
    scope.scanId,
    scope.findingId,
    expect.any(AbortSignal),
  );
  await chooseScanSelect(screen.getByRole('combobox', { name: 'Решение' }), 'Временное исключение');
  expect(dateInput()).toHaveAttribute('min', '2026-03-02');
  expect(dateInput()).toHaveAttribute('max', '2026-05-30');
  fillDraft(`  ${note}  `, exception.reviewOn);
  saveButton().focus();
  fireEvent.click(saveButton());
  fireEvent.submit(form());
  expect(saveButton()).toHaveFocus();
  expect(saveButton()).toHaveAttribute('aria-disabled', 'true');
  expect(screen.getByRole('status')).toHaveTextContent('Сохраняем решение');
  expect(transport.save).toHaveBeenCalledExactlyOnceWith(
    scope.scanId,
    scope.findingId,
    {
      snapshotKey: target.snapshotKey,
      expectedRevision: 1,
      decision: 'exception',
      reason: note,
      reviewOn: exception.reviewOn,
    },
    expect.any(AbortSignal),
  );

  await act(async () => pending.resolve(reviewed));
  expect(screen.getByRole('status')).toHaveTextContent('Решение сохранено. Действует временное исключение.');
  const history = screen.getByRole('list', { name: 'История решений' });
  const [first, second] = within(history).getAllByRole('listitem');
  expect(first).toHaveTextContent(firstDecision.reason);
  expect(second).toHaveTextContent(note.replace('\n', ' '));
  expect(second.querySelector('time')).toHaveAttribute(
    'datetime',
    new Date(exception.recordedAt).toISOString(),
  );
  expect(container.querySelector('em')).toBeNull();
  expect(reasonInput()).toHaveValue('');
  expect(transport.read).toHaveBeenCalledTimes(1);
});

it('validates trimmed Unicode length and UTC dates before writing', async () => {
  const transport = mockTransport(empty);
  render(<FindingAnalystReview {...scope} transport={transport} />);
  toggle();
  await screen.findByText('Решение ещё не принято.');

  fillDraft(`  ${'🙂'.repeat(4)}  `, '2026-03-01');
  fireEvent.click(saveButton());
  expect(reasonInput()).toHaveFocus();
  expect(reasonInput()).toHaveAttribute('aria-invalid', 'true');
  expect(dateInput()).toHaveAttribute('aria-invalid', 'true');
  expect(transport.save).not.toHaveBeenCalled();

  fillDraft('я'.repeat(501), '2026-03-02');
  fireEvent.click(saveButton());
  expect(reasonInput()).toHaveAttribute('aria-invalid', 'true');
  expect(transport.save).not.toHaveBeenCalled();

  fillDraft('я'.repeat(500), '2026-05-31');
  fireEvent.click(saveButton());
  expect(dateInput()).toHaveFocus();
  expect(reasonInput()).not.toHaveAttribute('aria-invalid');
  expect(transport.save).not.toHaveBeenCalled();

  const acceptedReason = '🙂'.repeat(5);
  transport.save.mockResolvedValueOnce({
    ...tracked,
    history: [{ ...firstDecision, reason: acceptedReason }],
  });
  fillDraft(acceptedReason, '2026-03-02');
  fireEvent.click(saveButton());
  await screen.findByText(acceptedReason);
  expect(transport.save).toHaveBeenCalledExactlyOnceWith(
    scope.scanId,
    scope.findingId,
    {
      snapshotKey: target.snapshotKey,
      expectedRevision: 0,
      decision: 'track',
      reason: acceptedReason,
      reviewOn: '2026-03-02',
    },
    expect.any(AbortSignal),
  );
});

it('keeps the draft after 409, only updates history on explicit read, and requires another explicit submit', async () => {
  const newer = { ...exception, reason: 'Более свежее решение' };
  const fresh = { ...reviewed, history: [firstDecision, newer] };
  const transport = mockTransport();
  transport.read.mockResolvedValueOnce(tracked).mockResolvedValueOnce(fresh);
  transport.save.mockRejectedValueOnce(
    Object.assign(new Error('Internal error'), { status: 409, review: fresh }),
  );
  transport.save.mockResolvedValueOnce({
    ...fresh,
    revision: 3,
    history: [...fresh.history, { ...exception, revision: 3, reviewOn: '2026-03-02', decision: 'track' }],
  });
  render(<FindingAnalystReview {...scope} transport={transport} />);
  toggle();
  await screen.findByText(firstDecision.reason);
  fillDraft();
  fireEvent.click(saveButton());
  await screen.findByText(/Конфликт версий/);
  expect(screen.queryByText(newer.reason)).not.toBeInTheDocument();
  expect(saveButton()).toHaveAttribute('aria-disabled', 'true');
  fireEvent.submit(form());
  toggle();
  await waitFor(() => expect(screen.queryByRole('form')).not.toBeInTheDocument());
  toggle();
  await screen.findByText(/Конфликт версий/);
  expect(reasonInput()).toHaveValue(note);
  expect(dateInput()).toHaveValue('2026-03-02');
  expect(transport.read).toHaveBeenCalledTimes(1);
  expect(transport.save).toHaveBeenCalledTimes(1);

  fireEvent.click(refreshButton());
  await screen.findByText(newer.reason);
  expect(transport.read).toHaveBeenCalledTimes(2);
  expect(transport.save).toHaveBeenCalledTimes(1);
  expect(reasonInput()).toHaveValue(note);
  fireEvent.click(saveButton());
  await screen.findByText(/Решение сохранено/);
  expect(transport.save).toHaveBeenLastCalledWith(
    scope.scanId,
    scope.findingId,
    expect.objectContaining({ expectedRevision: 2, reason: note }),
    expect.any(AbortSignal),
  );
});

it('enforces the 1024-byte UTF-8 limit, allowing the boundary without truncation', async () => {
  const transport = mockTransport();
  render(<FindingAnalystReview {...scope} transport={transport} />);
  toggle();
  await screen.findByText(firstDecision.reason);
  const atLimit = '🙂'.repeat(256);
  fillDraft(`${atLimit}я`);
  fireEvent.click(saveButton());
  expect(reasonInput()).toHaveAccessibleDescription(/Сократите текст: эмодзи/);
  expect(transport.save).not.toHaveBeenCalled();

  fillDraft(atLimit);
  fireEvent.click(saveButton());
  await screen.findByText(/Решение сохранено/);
  expect(transport.save.mock.calls[0][2].reason).toBe(atLimit);
});

it.each([
  ['401', new ScanAccessError(401)],
  ['403', new ScanAccessError(403)],
  ['404', new ScanNotFoundError()],
] as const)('clears history and draft on %s and does not restore them on reopen', async (_status, error) => {
  const transport = mockTransport();
  transport.read.mockResolvedValueOnce(tracked).mockResolvedValueOnce(empty);
  transport.save.mockRejectedValueOnce(error);
  render(<FindingAnalystReview {...scope} transport={transport} />);
  toggle();
  await screen.findByText(firstDecision.reason);
  fillDraft();
  fireEvent.click(saveButton());
  await screen.findByText(/История и черновик очищены/);
  expect(screen.queryByText(firstDecision.reason)).not.toBeInTheDocument();
  expect(screen.queryByRole('form')).not.toBeInTheDocument();

  toggle();
  await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
  toggle();
  await screen.findByText('Решение ещё не принято.');
  expect(transport.read).toHaveBeenCalledTimes(2);
  expect(transport.save).toHaveBeenCalledTimes(1);
  expect(reasonInput()).toHaveValue('');
  expect(dateInput()).toHaveValue('');
  expect(screen.queryByText(firstDecision.reason)).not.toBeInTheDocument();
});

it('reports a disabled service on 503, clearing history but keeping the draft until recovery', async () => {
  const transport = mockTransport();
  transport.save.mockRejectedValueOnce(
    Object.assign(new Error('sensitive backend details'), { status: 503 }),
  );
  render(<FindingAnalystReview {...scope} transport={transport} />);
  toggle();
  await screen.findByText(firstDecision.reason);
  fillDraft();
  saveButton().focus();
  fireEvent.click(saveButton());
  await screen.findByText(/Сохранение отключено/);
  expect(refreshButton()).toHaveFocus();
  expect(screen.queryByRole('form')).not.toBeInTheDocument();
  expect(screen.queryByText(firstDecision.reason)).not.toBeInTheDocument();
  expect(transport.save).toHaveBeenCalledTimes(1);
  expect(transport.read).toHaveBeenCalledTimes(1);
  expect(screen.queryByText(/sensitive/)).not.toBeInTheDocument();

  transport.read.mockResolvedValueOnce(empty);
  fireEvent.click(refreshButton());
  await screen.findByText('Решение ещё не принято.');
  expect(reasonInput()).toHaveValue(note);
  expect(transport.save).toHaveBeenCalledTimes(1);
});

it('keeps an expired exception in history without presenting it as active', async () => {
  const transport = mockTransport({
    ...reviewed,
    state: 'due',
    evaluatedAt: Date.parse('2026-05-30T00:00:00Z'),
  });
  render(<FindingAnalystReview {...scope} transport={transport} />);
  toggle();
  expect(await screen.findByText(/Срок пересмотра наступил/)).toHaveAttribute('role', 'status');
  expect(screen.queryByText(/Действует временное исключение/)).not.toBeInTheDocument();
  expect(screen.getByRole('list', { name: 'История решений' })).toHaveTextContent('Временное исключение');
});

it('reaches due and advances the allowed dates at server UTC midnight without a reload', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  const beforeMidnight = Date.parse('2026-03-01T23:59:59.900Z');
  const transport = mockTransport({
    ...reviewed,
    evaluatedAt: beforeMidnight,
    history: [firstDecision, { ...exception, reviewOn: '2026-03-02' }],
  });
  render(<FindingAnalystReview {...scope} transport={transport} />);
  toggle();
  await act(async () => vi.advanceTimersByTimeAsync(1));
  const mountedForm = form();
  expect(screen.getByRole('status')).toHaveTextContent('Действует временное исключение.');
  expect(dateInput()).toHaveAttribute('min', '2026-03-02');
  fillDraft();

  await act(async () => vi.advanceTimersByTimeAsync(100));
  expect(form()).toBe(mountedForm);
  expect(screen.getByRole('status')).toHaveTextContent('Срок пересмотра наступил');
  expect(screen.queryByText(/Действует временное исключение/)).not.toBeInTheDocument();
  expect(dateInput()).toHaveAttribute('min', '2026-03-03');
  expect(dateInput()).toHaveAttribute('max', '2026-05-31');
  fireEvent.click(saveButton());
  expect(dateInput()).toHaveAttribute('aria-invalid', 'true');
  expect(transport.read).toHaveBeenCalledTimes(1);
  expect(transport.save).not.toHaveBeenCalled();

  // A stale pre-midnight evaluation arriving after an explicit refresh cannot turn it active again.
  await act(async () => fireEvent.click(refreshButton()));
  expect(transport.read).toHaveBeenCalledTimes(2);
  expect(screen.getByRole('status')).toHaveTextContent('Срок пересмотра наступил');
  expect(dateInput()).toHaveAttribute('min', '2026-03-03');
});

it('does not present an exception as current on a first response delayed across UTC midnight', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  const pending = deferredReview();
  const transport = mockTransport();
  transport.read.mockReturnValueOnce(pending.promise);
  render(<FindingAnalystReview {...scope} transport={transport} />);
  toggle();
  await act(async () => vi.advanceTimersByTimeAsync(1));
  expect(transport.read).toHaveBeenCalledTimes(1);
  await act(async () => vi.advanceTimersByTimeAsync(100));
  await act(async () =>
    pending.resolve({
      ...reviewed,
      evaluatedAt: Date.parse('2026-03-01T23:59:59.950Z'),
      history: [firstDecision, { ...exception, reviewOn: '2026-03-02' }],
    }),
  );
  expect(screen.getByRole('status')).toHaveTextContent('Срок пересмотра наступил');
  expect(screen.queryByText(/Действует временное исключение/)).not.toBeInTheDocument();
  expect(dateInput()).toHaveAttribute('min', '2026-03-03');
});

it('reads fresh history when reopening a confirmed panel, without reading while closed', async () => {
  const transport = mockTransport();
  transport.read.mockResolvedValueOnce(tracked).mockResolvedValueOnce(reviewed);
  render(<FindingAnalystReview {...scope} transport={transport} />);
  toggle();
  await screen.findByText(firstDecision.reason);
  fillDraft('Незавершённый черновик');
  toggle();
  await waitFor(() => expect(screen.queryByRole('form')).not.toBeInTheDocument());
  expect(transport.read).toHaveBeenCalledTimes(1);

  toggle();
  await screen.findByText('Действует временное исключение.');
  expect(transport.read).toHaveBeenCalledTimes(2);
  expect(reasonInput()).toHaveValue('Незавершённый черновик');
  expect(transport.save).not.toHaveBeenCalled();
});

function reviewAtRevision(revision: number): AnalystReview {
  return {
    ...tracked,
    revision,
    history: Array.from({ length: revision }, (_, index) => ({ ...firstDecision, revision: index + 1 })),
  };
}

it('reserves the 20th entry for track even if the existing draft selects exception', async () => {
  const transport = mockTransport(reviewAtRevision(18));
  transport.read.mockResolvedValueOnce(reviewAtRevision(18)).mockResolvedValueOnce(reviewAtRevision(19));
  transport.save.mockResolvedValueOnce(reviewAtRevision(20));
  render(<FindingAnalystReview {...scope} transport={transport} />);
  toggle();
  const decision = await screen.findByRole('combobox', { name: 'Решение' });
  await chooseScanSelect(decision, 'Временное исключение');
  fillDraft();
  fireEvent.click(refreshButton());
  await screen.findByText(/Последняя запись доступна только/);
  expect(saveButton()).toHaveAttribute('aria-disabled', 'true');
  fireEvent.submit(form());
  expect(transport.save).not.toHaveBeenCalled();

  await chooseScanSelect(decision, 'Отслеживать');
  fireEvent.click(saveButton());
  await screen.findByText(/Достигнут лимит истории/);
  expect(transport.save.mock.calls[0][2]).toMatchObject({ decision: 'track', expectedRevision: 19 });
  expect(saveButton()).toHaveAttribute('aria-disabled', 'true');
  fireEvent.submit(form());
  expect(transport.save).toHaveBeenCalledTimes(1);
});

it('handles ANALYST_REVIEW_LIMIT separately from stale writes and keeps submission blocked', async () => {
  const transport = mockTransport();
  transport.save.mockRejectedValueOnce(new ScanHttpError(409, 'ANALYST_REVIEW_LIMIT'));
  render(<FindingAnalystReview {...scope} transport={transport} />);
  toggle();
  await screen.findByText(firstDecision.reason);
  fillDraft();
  fireEvent.click(saveButton());
  await screen.findByText(/Достигнут лимит истории/);
  expect(screen.queryByText(/Конфликт версий/)).not.toBeInTheDocument();
  expect(reasonInput()).toHaveValue(note);
  fireEvent.click(refreshButton());
  await screen.findByText(/Находка отслеживается/);
  expect(saveButton()).toHaveAttribute('aria-disabled', 'true');
  fireEvent.submit(form());
  expect(transport.save).toHaveBeenCalledTimes(1);
});

it.each(Object.keys(scope) as (keyof typeof scope)[])(
  'rejects history for a mismatched %s',
  async (field) => {
    const transport = mockTransport({ ...tracked, target: { ...target, [field]: `${scope[field]}-other` } });
    render(<FindingAnalystReview {...scope} transport={transport} />);
    toggle();
    await screen.findByText(/Ответ не соответствует/);
    expect(screen.queryByText(firstDecision.reason)).not.toBeInTheDocument();
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    expect(transport.save).not.toHaveBeenCalled();
  },
);

it('does not publish a save response for another snapshot or accept an older reload', async () => {
  const transport = mockTransport();
  transport.save.mockResolvedValueOnce({ ...reviewed, target: { ...target, snapshotKey: 'd'.repeat(64) } });
  render(<FindingAnalystReview {...scope} transport={transport} />);
  toggle();
  await screen.findByText(firstDecision.reason);
  fillDraft();
  fireEvent.click(saveButton());
  await screen.findByText(/Ответ не соответствует/);
  const history = screen.getByRole('list', { name: 'Последняя загруженная история решений' });
  expect(history).not.toHaveTextContent('Обычная причина');
  expect(reasonInput()).toHaveValue(note);

  transport.read.mockResolvedValueOnce(empty);
  fireEvent.click(refreshButton());
  await waitFor(() => expect(transport.read).toHaveBeenCalledTimes(2));
  await screen.findByText(/Ответ не соответствует/);
  expect(screen.getByText(firstDecision.reason)).toBeInTheDocument();
  expect(saveButton()).toHaveAttribute('aria-disabled', 'true');
});

it('keeps an unsuccessful read distinct from empty history and recovers only on explicit refresh', async () => {
  const transport = mockTransport(empty);
  transport.read.mockRejectedValueOnce(new Error('Network failed'));
  render(<FindingAnalystReview {...scope} transport={transport} />);
  toggle();
  await screen.findByText(/Не удалось загрузить историю/);
  expect(screen.queryByText('Решение ещё не принято.')).not.toBeInTheDocument();
  expect(screen.queryByRole('form')).not.toBeInTheDocument();
  expect(transport.read).toHaveBeenCalledTimes(1);

  const refresh = refreshButton();
  refresh.focus();
  fireEvent.click(refresh);
  await screen.findByText('Решение ещё не принято.');
  expect(refresh).toHaveFocus();
  expect(transport.read).toHaveBeenCalledTimes(2);
  expect(transport.save).not.toHaveBeenCalled();
});

it('aborts a pending read on unmount', async () => {
  const transport = mockTransport();
  const pending = deferredReview();
  transport.read.mockReturnValueOnce(pending.promise);
  const view = render(<FindingAnalystReview {...scope} transport={transport} />);
  toggle();
  await screen.findByText(/Загружаем историю/);
  const signal = transport.read.mock.calls[0][2];
  view.unmount();
  expect(signal.aborted).toBe(true);
  await act(async () => pending.resolve(tracked));
  expect(transport.save).not.toHaveBeenCalled();
});

it('aborts a pending save on scope change, without carrying the draft or accepting a late result', async () => {
  const transport = mockTransport();
  const pending = deferredReview();
  transport.save.mockReturnValueOnce(pending.promise);
  const view = render(<FindingAnalystReview {...scope} transport={transport} />);
  toggle();
  await screen.findByText(firstDecision.reason);
  fillDraft();
  fireEvent.click(saveButton());
  const signal = transport.save.mock.calls[0][3];

  const nextScope = { ...scope, snapshotKey: 'e'.repeat(64) };
  transport.read.mockResolvedValueOnce({ ...empty, target: { ...target, ...nextScope } });
  view.rerender(<FindingAnalystReview {...nextScope} transport={transport} />);
  expect(signal.aborted).toBe(true);
  expect(screen.queryByRole('form')).not.toBeInTheDocument();
  expect(transport.read).toHaveBeenCalledTimes(1);

  toggle();
  await screen.findByText('Решение ещё не принято.');
  await act(async () => pending.resolve(reviewed));
  expect(reasonInput()).toHaveValue('');
  expect(dateInput()).toHaveValue('');
  expect(screen.queryByText(firstDecision.reason)).not.toBeInTheDocument();
  expect(screen.queryByText(/Решение сохранено/)).not.toBeInTheDocument();
});

it('aborts a save on collapse and requires a read before saving the retained draft again', async () => {
  const transport = mockTransport();
  const pending = deferredReview();
  transport.save.mockReturnValueOnce(pending.promise);
  render(<FindingAnalystReview {...scope} transport={transport} />);
  toggle();
  await screen.findByText(firstDecision.reason);
  fillDraft();
  fireEvent.click(saveButton());
  const signal = transport.save.mock.calls[0][3];

  toggle();
  await waitFor(() => expect(signal.aborted).toBe(true));
  await act(async () => pending.resolve(reviewed));
  toggle();
  await screen.findByText(/Сохранение не подтверждено/);
  expect(reasonInput()).toHaveValue(note);
  fireEvent.submit(form());
  expect(transport.read).toHaveBeenCalledTimes(1);
  expect(transport.save).toHaveBeenCalledTimes(1);
});
