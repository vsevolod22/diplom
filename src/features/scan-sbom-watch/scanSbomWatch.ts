import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { isActiveScanState } from '@/features/scan-status/state';
import { scanCheckSnapshot } from '@/features/scans/scanProgressPresentation';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';

export const SBOM_WATCH_LIMIT = 8;

export function isWatchScanId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
}

const storageKey = (owner: string) => `diplom:sbom-watch:v1:${owner}`;

function decodeIds(raw: string | null): string[] | null {
  if (raw === null) {
    return null;
  }

  if (!raw || raw.length > 1024) {
    return [];
  }

  try {
    const value: unknown = JSON.parse(raw);

    return Array.isArray(value) ? [...new Set(value.filter(isWatchScanId))].slice(0, SBOM_WATCH_LIMIT) : [];
  } catch {
    return [];
  }
}

const watchChanged = 'oci-vision:sbom-watch';

function watchSnapshot(owner: string) {
  if (!owner) {
    return '';
  }

  try {
    return window.localStorage.getItem(storageKey(owner)) ?? '';
  } catch {
    return null;
  }
}

export function readSbomWatch(owner: string): string[] | null {
  return decodeIds(watchSnapshot(owner));
}

function subscribeToWatch(owner: string, notify: () => void) {
  const changed = (event: StorageEvent) => {
    if (event.key === null || event.key === storageKey(owner)) {
      notify();
    }
  };
  window.addEventListener('storage', changed);
  window.addEventListener(watchChanged, notify);
  window.addEventListener('focus', notify);

  return () => {
    window.removeEventListener('storage', changed);
    window.removeEventListener(watchChanged, notify);
    window.removeEventListener('focus', notify);
  };
}

export function useSbomWatch(owner: string) {
  const subscribe = useCallback((notify: () => void) => subscribeToWatch(owner, notify), [owner]);
  const raw = useSyncExternalStore(
    subscribe,
    () => watchSnapshot(owner),
    () => '',
  );

  return useMemo(() => decodeIds(raw), [raw]);
}

function nextWatchIds(ids: string[], scanId: string, marked: boolean): string[] | 'full' {
  if (!marked) {
    return ids.filter((id) => id !== scanId);
  }

  if (!ids.includes(scanId) && ids.length >= SBOM_WATCH_LIMIT) {
    return 'full';
  }

  return [...new Set([scanId, ...ids])];
}

export function setSbomWatch(
  owner: string,
  scanId: string,
  marked: boolean,
): 'saved' | 'full' | 'unavailable' {
  if (!owner || !isWatchScanId(scanId)) {
    return 'unavailable';
  }

  const ids = readSbomWatch(owner);

  if (!ids) {
    return 'unavailable';
  }

  const next = nextWatchIds(ids, scanId, marked);

  if (next === 'full') {
    return 'full';
  }

  try {
    if (next.length > 0) {
      window.localStorage.setItem(storageKey(owner), JSON.stringify(next));
    } else {
      window.localStorage.removeItem(storageKey(owner));
    }

    window.dispatchEvent(new Event(watchChanged));

    return 'saved';
  } catch {
    return 'unavailable';
  }
}

export type SbomWatchStatus = 'waiting' | 'ready' | 'not-produced' | 'unknown';

export function sbomWatchStatus(status: ScanStatus): SbomWatchStatus {
  const entry = scanCheckSnapshot(status).entries.find(({ check }) => check === 'sbom');

  if (!entry) {
    return 'unknown';
  }

  // Active progress can confirm a checkpoint, but cannot prove report publication.
  if (isActiveScanState(status.state)) {
    return 'waiting';
  }

  if (entry.result) {
    return entry.outcome === 'checked' ? 'ready' : 'not-produced';
  }

  if (
    entry.outcome === null &&
    (status.perCheck?.sbom === null || status.state === 'failed' || status.state === 'cancelled')
  ) {
    return 'not-produced';
  }

  return 'unknown';
}
