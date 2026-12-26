import { useSyncExternalStore } from 'react';
import { scanSession, subscribeScanSession } from '@/shared/api/auth/scanSession';
import {
  parsePreferencesResponse,
  preferencesInputSchema,
  remotePreferencesSchema,
  remoteWrite,
  sameSharedPreferences,
  type RemotePreferences,
  type RemoteWrite,
  type ReportPreferences,
  type ReportPreferencesInput,
} from './reportPreferenceContract';
import { decodeStandalone, defaults, withDeviceGrants } from './reportPreferenceCodec';
import {
  deviceGrantKey,
  persistDeviceGrants,
  persistStandalone,
  readStoredPreferences,
  storageKey,
} from './reportPreferenceStorage';

export {
  REPORT_AUTOMATION_REVISION,
  moduleApiSummaryConsentSchema,
  openAiSummaryConsentSchema,
  remotePreferencesSchema,
  type ModuleApiSummaryConsent,
  type OpenAiSummaryConsent,
  type RemotePreferences,
  type ReportPreferences,
  type ReportPreferencesInput,
} from './reportPreferenceContract';

const PREFERENCES_URL = '/api/v1/auth/report-preferences';

type Session = ReturnType<typeof scanSession>;
type RemoteRequest = { status: 'loading' | 'saving'; session: Session; controller: AbortController };
type RemoteState =
  | RemoteRequest
  | { status: 'error'; session: Session }
  | { status: 'ready'; session: Session; value: RemotePreferences };
export type ReportPreferencesSyncStatus = 'standalone' | 'inactive' | RemoteState['status'];
type PreferenceSource = RemoteState | 'standalone' | undefined;

let serverRequired = false;
let stopSync: (() => void) | undefined;
let remote: RemoteState | undefined;

const serverSnapshot: ReportPreferences = Object.freeze({ ...defaults });
let snapshot = serverSnapshot;
let deniedSnapshot = serverSnapshot;
let observedSession = scanSession();
let observedSource: PreferenceSource = 'standalone';
let observedRaw: string | null | undefined;
let observedReadable = false;
let writeFailed = false;
let invalidate = false;
const listeners = new Set<() => void>();
let unsubscribeSession: (() => void) | undefined;

function sameSession(left: Session, right = scanSession()) {
  return left.subject === right.subject && left.generation === right.generation;
}

function currentRemote(session = scanSession()) {
  return remote && sameSession(remote.session, session) ? remote : undefined;
}

function preferenceReadKey(subject: string, source: PreferenceSource) {
  if (source === 'standalone') {
    return writeFailed ? null : storageKey(subject);
  }

  return source?.status === 'ready' && source.value.autoSummary ? deviceGrantKey(subject) : null;
}

function resolvePreferences(
  source: PreferenceSource,
  raw: string | null,
  readable: boolean,
): ReportPreferences {
  if (source === 'standalone') {
    return readable ? decodeStandalone(raw) : defaults;
  }

  return source?.status === 'ready' ? withDeviceGrants(source.value, raw) : defaults;
}

/** Only the active owner can be read; an optional subject fences stale callers. */
export function readReportPreferences(subject?: string | null): ReportPreferences {
  const session = scanSession();
  const sessionChanged = !sameSession(session, observedSession);
  const source = serverRequired ? currentRemote(session) : 'standalone';

  if (sessionChanged) {
    writeFailed = false;
  }

  const key =
    session.subject && typeof window !== 'undefined' ? preferenceReadKey(session.subject, source) : null;
  const { raw, readable } = readStoredPreferences(key);

  if (
    sessionChanged ||
    source !== observedSource ||
    invalidate ||
    raw !== observedRaw ||
    readable !== observedReadable
  ) {
    observedSession = session;
    observedSource = source;
    observedRaw = raw;
    observedReadable = readable;
    invalidate = false;
    const value = resolvePreferences(source, raw, readable);
    // Object identity fences drafts and in-flight automation, including same-owner reauthentication.
    snapshot = Object.freeze({ ...value });
    deniedSnapshot = Object.freeze({ ...defaults });
  }

  return subject !== undefined && subject !== session.subject ? deniedSnapshot : snapshot;
}

function notify() {
  readReportPreferences();
  for (const listener of listeners) {
    listener();
  }
}

function onStorage(event: StorageEvent) {
  const { subject } = scanSession();

  if (!subject) {
    return;
  }

  try {
    if (event.storageArea && event.storageArea !== window.localStorage) {
      return;
    }

    const key = serverRequired ? deviceGrantKey(subject) : storageKey(subject);

    if (event.key === null || event.key === key) {
      notify();
    }
  } catch {
    notify();
  }
}

/** Includes remote state, device storage updates, and every session generation change. */
export function subscribeReportPreferences(listener: () => void): () => void {
  if (!listeners.size) {
    unsubscribeSession = subscribeScanSession(notify);

    if (typeof window !== 'undefined') {
      window.addEventListener('storage', onStorage);
    }
  }

  listeners.add(listener);

  return () => {
    listeners.delete(listener);

    if (!listeners.size) {
      unsubscribeSession?.();
      unsubscribeSession = undefined;

      if (typeof window !== 'undefined') {
        window.removeEventListener('storage', onStorage);
      }
    }
  };
}

/** Set before app rendering. Once enabled, stopping sync never restores standalone authority. */
export function requireServerReportPreferences() {
  if (serverRequired) {
    return;
  }

  serverRequired = true;
  notify();
}

function cancelRemote() {
  const previous = remote;
  remote = undefined;

  if (previous?.status === 'loading' || previous?.status === 'saving') {
    previous.controller.abort();
  }
}

function requestCurrent(operation: RemoteRequest) {
  return remote === operation && sameSession(operation.session) && !operation.controller.signal.aborted;
}

async function requestPreferences(operation: RemoteRequest, body?: RemoteWrite) {
  const response = await fetch(PREFERENCES_URL, {
    method: body ? 'PUT' : 'GET',
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
    signal: operation.controller.signal,
  });

  if (response.status !== 200) {
    throw new Error('Preferences request failed');
  }

  return parsePreferencesResponse(await response.json(), operation.session.subject, body);
}

function settleRemote(operation: RemoteRequest, value?: RemotePreferences) {
  if (!requestCurrent(operation)) {
    return false;
  }

  const settled: RemoteState = value
    ? { status: 'ready', session: operation.session, value }
    : { status: 'error', session: operation.session };
  remote = settled;
  notify();

  return settled.status === 'ready' && currentRemote() === settled;
}

async function loadReportPreferences() {
  cancelRemote();
  const session = scanSession();

  if (!session.subject) {
    notify();

    return;
  }

  const operation: RemoteRequest = { status: 'loading', session, controller: new AbortController() };
  remote = operation;
  notify();

  if (!requestCurrent(operation)) {
    return;
  }

  let value: RemotePreferences | undefined;
  try {
    value = await requestPreferences(operation);
  } catch {
    // Errors and malformed or foreign responses leave the current scope closed.
  }
  settleRemote(operation, value);
}

/** Mount only where the app consumes account preferences. Guests never fetch. */
export function startReportPreferencesSync(): () => void {
  requireServerReportPreferences();
  stopSync?.();
  const unsubscribe = subscribeScanSession(() => void loadReportPreferences());
  const stop = () => {
    if (stopSync !== stop) {
      return;
    }

    stopSync = undefined;
    unsubscribe();
    cancelRemote();
    notify();
  };
  stopSync = stop;
  void loadReportPreferences();

  return stop;
}

export function readReportPreferencesSyncStatus(): ReportPreferencesSyncStatus {
  return serverRequired ? (currentRemote()?.status ?? 'inactive') : 'standalone';
}

/** A failed request can be retried by reading again, never by replaying a write. */
export function retryReportPreferences() {
  if (stopSync && readReportPreferencesSyncStatus() === 'error') {
    void loadReportPreferences();
  }
}

/** A baseline read may finish after another edit or an owner switch. */
export function acceptUpdatedReportPreferences(
  session: Session,
  source: ReportPreferences,
  value: RemotePreferences,
) {
  if (
    !sameSession(session) ||
    value.subject !== session.subject ||
    currentRemote()?.status !== 'ready' ||
    readReportPreferences() !== source ||
    !remotePreferencesSchema.safeParse(value).success
  ) {
    return false;
  }

  remote = { status: 'ready', session, value };
  notify();

  return true;
}

/** Only a confirmed current owner can write. A failed write is never retried automatically. */
export async function persistReportPreferences(
  preferences: ReportPreferencesInput,
  session: Session = scanSession(),
  baseline?: ReportPreferences,
): Promise<boolean> {
  const subject = session.subject;

  if (!subject || !sameSession(session) || currentRemote()?.status !== 'ready') {
    return false;
  }

  if (baseline && baseline !== readReportPreferences()) {
    return false;
  }

  const parsed = preferencesInputSchema.safeParse(preferences);

  if (!parsed.success) {
    return false;
  }

  const operation: RemoteRequest = {
    status: 'saving',
    session: { ...session },
    controller: new AbortController(),
  };
  remote = operation;
  notify();

  if (!requestCurrent(operation)) {
    return false;
  }

  const write = async () => {
    if (!requestCurrent(operation)) {
      return false;
    }

    if (baseline) {
      const latest = await requestPreferences(operation);

      if (!requestCurrent(operation)) {
        return false;
      }

      if (!sameSharedPreferences(latest, baseline)) {
        settleRemote(operation, latest);

        return false;
      }
    }

    const value = await requestPreferences(operation, remoteWrite(subject, parsed.data));

    if (!requestCurrent(operation)) {
      return false;
    }

    persistDeviceGrants(subject, parsed.data);

    return settleRemote(operation, value);
  };
  try {
    // Serialize the account form's read + write across windows on the same origin.
    if (baseline && typeof navigator !== 'undefined' && navigator.locks) {
      return await navigator.locks.request(
        'report-preferences:save',
        { signal: operation.controller.signal },
        write,
      );
    }

    return await write();
  } catch {
    return settleRemote(operation);
  }
}

/** Standalone-only helper for legacy consumers/tests; never writes in server mode. */
export function saveReportPreferences(
  preferences: ReportPreferencesInput,
  session: Session = scanSession(),
): boolean {
  if (serverRequired || !session.subject || !sameSession(session)) {
    return false;
  }

  const parsed = preferencesInputSchema.safeParse(preferences);

  if (!parsed.success) {
    return false;
  }

  readReportPreferences();
  try {
    persistStandalone(session.subject, parsed.data);
    writeFailed = false;
  } catch {
    writeFailed = true;
    invalidate = true;
    notify();

    return false;
  }
  invalidate = true;
  notify();

  return true;
}

export function useReportPreferences(): ReportPreferences {
  return useSyncExternalStore(subscribeReportPreferences, readReportPreferences, () => serverSnapshot);
}

export function useReportPreferencesSyncStatus(): ReportPreferencesSyncStatus {
  return useSyncExternalStore(subscribeReportPreferences, readReportPreferencesSyncStatus, () => 'inactive');
}
