import { QueryClient } from '@tanstack/react-query';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { observe, parse } from '@/features/scan-notifications/events';
import { transitionScanSession } from '@/shared/api/auth/scanSession';
import { useWorkspacePreference } from '@/shared/hooks/useWorkspacePreference';

const client = new QueryClient();
const readNumber = (raw: unknown) => (typeof raw === 'number' ? raw : 0);
const useExample = (demo = false) => useWorkspacePreference('test', demo, 0, readNumber);

afterEach(() => {
  cleanup();
  transitionScanSession(null, client);
  localStorage.clear();
});

it('isolates accounts and demo and rejects callbacks from a previous login', () => {
  transitionScanSession('alice', client);
  const a = renderHook(() => useExample());
  const b = renderHook(() => useExample());
  const demo = renderHook(() => useExample(true));
  const stale = a.result.current[1];
  act(() => {
    stale(3);
    b.result.current[1]((n) => n + 1);
    demo.result.current[1](6);
  });
  expect(a.result.current[0]).toBe(4);
  act(() => transitionScanSession('bob', client));
  expect(b.result.current[0]).toBe(0);
  act(() => {
    b.result.current[1](5);
    stale(8);
  });
  expect(a.result.current[0]).toBe(5);
  act(() => transitionScanSession('alice', client));
  expect(b.result.current[0]).toBe(4);
  expect(demo.result.current[0]).toBe(6);
});

it('deduplicates completion, drops unrelated reports and never retains raw report data', () => {
  const now = new Date().toISOString();
  const row = { scanId: crypto.randomUUID(), source: 'github', state: 'completed', target: 'private' };
  expect(observe([], [row], now)).toEqual([]);
  const active = observe([], [{ ...row, state: 'queued' }], now);
  const done = observe(active, [row], now);
  expect(done).toMatchObject([{ state: 'completed', read: false }]);
  expect(JSON.stringify(done)).not.toContain('private');
  const read = parse([{ ...done[0], read: true }]);
  expect(observe(read, [{ ...row, state: 'running' }, row], now)).toEqual(read);
  expect(parse([{ ...done[0], scanId: '../account' }])).toEqual([]);
});
