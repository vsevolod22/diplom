import { act, cleanup, renderHook } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { transitionScanSession } from '@/shared/api/auth/scanSession';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  useWorkspacePreference,
  workspacePreferenceStorageKey,
} from '@/shared/hooks/useWorkspacePreference';

const empty: readonly string[] = Object.freeze([]);
const parse = (raw: unknown): readonly string[] =>
  Array.isArray(raw) ? raw.filter((value): value is string => typeof value === 'string') : empty;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

beforeEach(() => {
  transitionScanSession('test-owner', new QueryClient());
  window.localStorage.clear();
});

describe('useWorkspacePreference', () => {
  it('persists values and accepts functional updates', () => {
    const key = 'hook-functional';
    const { result } = renderHook(() => useWorkspacePreference(key, false, empty, parse));

    expect(result.current[0]).toBe(empty);
    act(() => result.current[1](['alpha']));
    expect(result.current[0]).toEqual(['alpha']);
    act(() => result.current[1]((previous) => [...previous, 'beta']));
    expect(result.current[0]).toEqual(['alpha', 'beta']);

    const stored = window.localStorage.getItem(workspacePreferenceStorageKey(key, false));
    expect(stored).not.toBeNull();
    expect(JSON.parse(stored ?? 'null')).toEqual(['alpha', 'beta']);
  });

  it('keeps demo and live values apart', () => {
    const key = 'hook-demo';
    const live = renderHook(() => useWorkspacePreference(key, false, empty, parse));
    const demo = renderHook(() => useWorkspacePreference(key, true, empty, parse));

    act(() => live.result.current[1](['live-id']));
    act(() => demo.result.current[1](['demo-id']));

    expect(live.result.current[0]).toEqual(['live-id']);
    expect(demo.result.current[0]).toEqual(['demo-id']);
    expect(window.localStorage.getItem(workspacePreferenceStorageKey(key, false))).toBe(
      JSON.stringify(['live-id']),
    );
    expect(window.localStorage.getItem(workspacePreferenceStorageKey(key, true))).toBe(
      JSON.stringify(['demo-id']),
    );
  });

  it('falls back to the stable empty value for malformed or rejected storage', () => {
    const key = 'hook-malformed';
    window.localStorage.setItem(workspacePreferenceStorageKey(key, false), '{not-json');
    const broken = renderHook(() => useWorkspacePreference(key, false, empty, parse));
    expect(broken.result.current[0]).toBe(empty);

    window.localStorage.setItem(workspacePreferenceStorageKey(key, false), JSON.stringify([1, 2]));
    act(() => broken.result.current[1](['kept']));
    expect(broken.result.current[0]).toEqual(['kept']);
  });

  it('works in tab memory when device storage is unavailable', () => {
    const key = 'hook-blocked';
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('storage blocked');
    });

    const { result } = renderHook(() => useWorkspacePreference(key, false, empty, parse));
    expect(result.current[0]).toBe(empty);
    act(() => result.current[1](['offline']));
    expect(result.current[0]).toEqual(['offline']);
  });

  it('reacts to storage events from another tab', () => {
    const key = 'hook-storage-event';
    const { result } = renderHook(() => useWorkspacePreference(key, false, empty, parse));

    window.localStorage.setItem(workspacePreferenceStorageKey(key, false), JSON.stringify(['other']));
    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: workspacePreferenceStorageKey(key, false),
          newValue: JSON.stringify(['other']),
        }),
      );
    });

    expect(result.current[0]).toEqual(['other']);
  });
});
