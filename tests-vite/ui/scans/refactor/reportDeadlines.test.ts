import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useTranslationRequest } from '@/features/advisory-translation/model/useTranslationRequest';
import { summaryDeadline } from '@/features/report-summary/model/summaryRequest';
import { TranslationError } from '@/shared/api/scans/advisoryTranslationClient';
import { SummaryError } from '@/shared/api/scans/llmSummaryClient';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

// These clients ignore AbortSignal. The operation must still end while a read is pending.
const stalled = () => new Promise<never>(() => {});

it('a saved-summary lookup shares one deadline across the context and the saved reply', async () => {
  const controller = new AbortController();
  const deadline = summaryDeadline(controller, 45_000);
  const context = deadline.wait(Promise.resolve('available'));
  await vi.advanceTimersByTimeAsync(44_999);
  expect(await context).toBe('available');
  expect(controller.signal.aborted).toBe(false);

  const saved = deadline.wait(stalled()).catch((error: unknown) => error);
  await vi.advanceTimersByTimeAsync(1);
  expect(controller.signal.aborted).toBe(true);
  expect(await saved).toBeInstanceOf(SummaryError);
  expect(await saved).toMatchObject({ code: 'TIMEOUT' });
  deadline.close();
  expect(vi.getTimerCount()).toBe(0);
});

it('closing a summary cancels the timer before abort listeners run and preserves the cancellation code', async () => {
  const controller = new AbortController();
  const deadline = summaryDeadline(controller, 120_000);
  const pending = deadline.wait(stalled()).catch((error: unknown) => error);
  const timers: number[] = [];
  controller.signal.addEventListener('abort', () => timers.push(vi.getTimerCount()));
  deadline.close();
  expect(timers).toEqual([0]);
  expect(await pending).toBeInstanceOf(SummaryError);
  expect(await pending).toMatchObject({ code: 'ABORTED' });
});

it.each([
  ['read', 45_000],
  ['manual', 120_000],
  ['automatic', 120_000],
] as const)('translation %s expires at %i ms and retains its own error type', async (action, timeout) => {
  const { result } = renderHook(() => useTranslationRequest(() => true));
  const request = result.current.begin(action);
  const pending = request.wait(stalled()).catch((error: unknown) => error);
  await vi.advanceTimersByTimeAsync(timeout - 1);
  expect(request.live()).toBe(true);
  await vi.advanceTimersByTimeAsync(1);
  expect(request.live()).toBe(false);
  expect(await pending).toBeInstanceOf(TranslationError);
  expect(await pending).toMatchObject({ code: 'TIMEOUT' });
  expect(result.current.busy()).toBe(true);
  const release = vi.fn();
  request.finish(release);
  expect(release).toHaveBeenCalledTimes(1);
  expect(result.current.busy()).toBe(false);
});

it('a stale translation cannot release its replacement, which releases before aborting its signal', async () => {
  const { result } = renderHook(() => useTranslationRequest(() => true));
  const previous = result.current.begin('read');
  const pending = previous.wait(stalled()).catch((error: unknown) => error);
  result.current.invalidate();
  const next = result.current.begin('manual');
  expect(await pending).toBeInstanceOf(TranslationError);
  expect(await pending).toMatchObject({ code: 'ABORTED' });
  const staleRelease = vi.fn();
  previous.finish(staleRelease);
  expect(staleRelease).not.toHaveBeenCalled();
  expect(result.current.busy()).toBe(true);
  expect(next.live()).toBe(true);
  expect(await next.wait(Promise.resolve('done'))).toBe('done');

  const events: string[] = [];
  next.signal.addEventListener('abort', () => events.push('abort'));
  next.finish(() => {
    expect(result.current.busy()).toBe(false);
    expect(next.signal.aborted).toBe(false);
    events.push('release');
  });
  expect(events).toEqual(['release', 'abort']);
  expect(vi.getTimerCount()).toBe(0);
});
