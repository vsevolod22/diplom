import { useSyncExternalStore } from 'react';
import { z } from 'zod';
import { moduleApiDisclosureSchema, openAiDisclosureSchema } from '@/shared/api/scans/llmPublicContract';
import { scanSession, subscribeScanSession } from '@/shared/api/auth/scanSession';

export const REPORT_AUTOMATION_REVISION = 'report-automation-v4-remediation';
const STORAGE_PREFIX = 'report-preferences:v1:';
const DEVICE_GRANT_PREFIX = 'report-preferences:device-grants:v1:';
const PREFERENCES_URL = '/api/v1/auth/report-preferences';

export const openAiSummaryConsentSchema = z
  .strictObject({
    version: z.literal(1),
    policyVersion: z.string().regex(/^[a-f0-9]{64}$/),
    disclosure: openAiDisclosureSchema,
  })
  // Freeze every object in this closed schema, not just the preferences snapshot.
  // Copy each level so neither parsing nor saving retains or freezes caller-owned references.
  .transform((grant) =>
    Object.freeze({
      ...grant,
      disclosure: Object.freeze({
        ...grant.disclosure,
        estimatedPrice: Object.freeze({ ...grant.disclosure.estimatedPrice }),
      }),
    }),
  );
export type OpenAiSummaryConsent = z.infer<typeof openAiSummaryConsentSchema>;

// Independent grant: no migration of a free or OpenAI permission to this recipient.
export const moduleApiSummaryConsentSchema = z
  .strictObject({
    version: z.literal(1),
    policyVersion: z.string().regex(/^[a-f0-9]{64}$/),
    disclosure: moduleApiDisclosureSchema,
  })
  .transform((grant) =>
    Object.freeze({
      ...grant,
      disclosure: Object.freeze({
        ...grant.disclosure,
        estimatedPrice: Object.freeze({ ...grant.disclosure.estimatedPrice }),
      }),
    }),
  );
export type ModuleApiSummaryConsent = z.infer<typeof moduleApiSummaryConsentSchema>;

type Session = ReturnType<typeof scanSession>;
export type ReportPreferencesInput = Readonly<{
  language: 'original' | 'ru';
  autoSummary: boolean;
  /** Only an explicit action after the exact paid disclosure may populate this grant. */
  openAiSummaryConsent?: OpenAiSummaryConsent;
  moduleApiSummaryConsent?: ModuleApiSummaryConsent;
}>;
export type ReportPreferences = ReportPreferencesInput &
  Readonly<{
    authorized: boolean;
    /** The disclosure/policy version affirmatively saved by this owner, or null when unauthorized. */
    revision: typeof REPORT_AUTOMATION_REVISION | null;
  }>;

const sharedFields = { language: z.enum(['original', 'ru']), autoSummary: z.boolean() };
export const remotePreferencesSchema = z
  .strictObject({
    subject: z.string(),
    ...sharedFields,
    revision: z.literal(REPORT_AUTOMATION_REVISION).nullable(),
  })
  .refine((value) => value.revision !== null || (value.language === 'original' && !value.autoSummary));
const deviceGrantsSchema = z.union([
  z.strictObject({ openAiSummaryConsent: openAiSummaryConsentSchema }),
  z.strictObject({ moduleApiSummaryConsent: moduleApiSummaryConsentSchema }),
]);
const preferencesInputSchema = z
  .object({
    ...sharedFields,
    openAiSummaryConsent: openAiSummaryConsentSchema.optional(),
    moduleApiSummaryConsent: moduleApiSummaryConsentSchema.optional(),
  })
  .refine(({ autoSummary, openAiSummaryConsent, moduleApiSummaryConsent }) => {
    if (openAiSummaryConsent && moduleApiSummaryConsent) {
      return false;
    }

    return autoSummary || (!openAiSummaryConsent && !moduleApiSummaryConsent);
  });

export type RemotePreferences = z.infer<typeof remotePreferencesSchema>;
type RemoteWrite = RemotePreferences & { revision: typeof REPORT_AUTOMATION_REVISION };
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

const defaults = { language: 'original', autoSummary: false, authorized: false, revision: null } as const;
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

function storageKey(subject: string) {
  return `${STORAGE_PREFIX}${encodeURIComponent(subject)}`;
}

function deviceGrantKey(subject: string) {
  return `${DEVICE_GRANT_PREFIX}${encodeURIComponent(subject)}`;
}

function sameSession(left: Session, right = scanSession()) {
  return left.subject === right.subject && left.generation === right.generation;
}

function currentRemote(session = scanSession()) {
  return remote && sameSession(remote.session, session) ? remote : undefined;
}

function readDeviceGrants(raw: string | null) {
  if (!raw || raw.length > 4096) {
    return undefined;
  }

  try {
    const parsed = deviceGrantsSchema.safeParse(JSON.parse(raw));

    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

function decode(raw: string | null): ReportPreferences {
  if (!raw || raw.length > 4096) {
    return defaults;
  }

  try {
    const value: unknown = JSON.parse(raw);

    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return defaults;
    }

    const record = value as Record<string, unknown>;
    const hasOpenAi = Object.hasOwn(record, 'openAiSummaryConsent');
    const hasModuleApi = Object.hasOwn(record, 'moduleApiSummaryConsent');
    const keys = ['autoSummary', 'automationRevision', 'language', 'version'];

    if (hasOpenAi) {
      keys.push('openAiSummaryConsent');
    }

    if (hasModuleApi) {
      keys.push('moduleApiSummaryConsent');
    }

    if (
      (hasOpenAi && hasModuleApi) ||
      Object.keys(record).sort().join(',') !== keys.sort().join(',') ||
      record.version !== 1 ||
      record.automationRevision !== REPORT_AUTOMATION_REVISION ||
      (record.language !== 'original' && record.language !== 'ru') ||
      typeof record.autoSummary !== 'boolean'
    ) {
      return defaults;
    }

    const consent =
      record.openAiSummaryConsent === undefined
        ? undefined
        : openAiSummaryConsentSchema.parse(record.openAiSummaryConsent);
    const moduleApiConsent = hasModuleApi
      ? moduleApiSummaryConsentSchema.parse(record.moduleApiSummaryConsent)
      : undefined;

    if ((consent || moduleApiConsent) && !record.autoSummary) {
      return defaults;
    }

    return {
      ...(consent ? { openAiSummaryConsent: consent } : {}),
      ...(moduleApiConsent ? { moduleApiSummaryConsent: moduleApiConsent } : {}),
      language: record.language,
      autoSummary: record.autoSummary,
      authorized: true,
      revision: REPORT_AUTOMATION_REVISION,
    };
  } catch {
    return defaults;
  }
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
    return readable ? decode(raw) : defaults;
  }

  if (source?.status !== 'ready' || !source.value.revision) {
    return defaults;
  }

  return {
    language: source.value.language,
    autoSummary: source.value.autoSummary,
    authorized: true,
    revision: source.value.revision,
    ...readDeviceGrants(raw),
  };
}

/** Only the active owner can be read; an optional subject fences stale callers. */
export function readReportPreferences(subject?: string | null): ReportPreferences {
  const session = scanSession();
  const sessionChanged = !sameSession(session, observedSession);
  const source = serverRequired ? currentRemote(session) : 'standalone';

  if (sessionChanged) {
    writeFailed = false;
  }

  let raw: string | null = null;
  let readable = false;

  if (session.subject && typeof window !== 'undefined') {
    const key = preferenceReadKey(session.subject, source);

    if (key) {
      try {
        raw = window.localStorage.getItem(key);
        readable = true;
      } catch {
        // Shared settings come from the server; unavailable device storage never supplies grants.
      }
    }
  }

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

  const value = remotePreferencesSchema.parse(await response.json());

  if (
    value.subject !== operation.session.subject ||
    (body &&
      (value.revision !== body.revision ||
        value.language !== body.language ||
        value.autoSummary !== body.autoSummary))
  ) {
    throw new Error('Unexpected preferences response');
  }

  return value;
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

function persistDeviceGrants(subject: string, preferences: ReportPreferencesInput) {
  const key = deviceGrantKey(subject);
  const { openAiSummaryConsent, moduleApiSummaryConsent } = preferences;
  const raw = openAiSummaryConsent
    ? JSON.stringify({ openAiSummaryConsent })
    : moduleApiSummaryConsent
      ? JSON.stringify({ moduleApiSummaryConsent })
      : null;
  const storage = window.localStorage;

  if (storage.getItem(key) === raw) {
    return;
  }

  if (raw === null) {
    storage.removeItem(key);
  } else {
    storage.setItem(key, raw);
  }

  if (storage.getItem(key) !== raw) {
    throw new Error('Device grants not persisted');
  }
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

  const { language, autoSummary } = parsed.data;
  const write = async () => {
    if (!requestCurrent(operation)) {
      return false;
    }

    if (baseline) {
      const latest = await requestPreferences(operation);

      if (!requestCurrent(operation)) {
        return false;
      }

      if (
        latest.language !== baseline.language ||
        latest.autoSummary !== baseline.autoSummary ||
        latest.revision !== baseline.revision
      ) {
        settleRemote(operation, latest);

        return false;
      }
    }

    const value = await requestPreferences(operation, {
      subject,
      language,
      autoSummary,
      revision: REPORT_AUTOMATION_REVISION,
    });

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
    const key = storageKey(session.subject);
    const raw = JSON.stringify({
      version: 1,
      automationRevision: REPORT_AUTOMATION_REVISION,
      ...parsed.data,
    });
    window.localStorage.setItem(key, raw);

    if (window.localStorage.getItem(key) !== raw) {
      throw new Error('Preferences not persisted');
    }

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
