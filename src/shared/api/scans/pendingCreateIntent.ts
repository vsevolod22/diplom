import { scanChecks } from './types';
import type { ImageFailureDetail } from './imageFailure';

export type CreateRefusal = Readonly<
  { priorUnknown?: boolean } & (
    | { reason: 'capacity' | 'rate'; retryAt: number; localPause: boolean }
    | { reason: 'unavailable'; detail?: ImageFailureDetail }
    | { reason: 'denied' }
  )
>;
export type PendingCreateIntent = Readonly<{
  target: string;
  checks: string;
  key: string;
  refusal?: CreateRefusal;
  acceptedScanId?: string;
}>;
type Session = { subject: string | null; generation: number };

// Tab-memory only. Never evict an uncertain key to make room for a new POST.
const MAX_PENDING_CREATES = 8;
let owner: string | null = null;
let active: Session = { subject: null, generation: 0 };
const intents = new Map<string, PendingCreateIntent>();
const submittedAttempts = new WeakMap<PendingCreateIntent, PendingCreateIntent>();
const receiptListeners = new Set<() => void>();
export function subscribeLateCreateReceipt(listener: () => void) {
  receiptListeners.add(listener);

  return () => {
    receiptListeners.delete(listener);
  };
}
const identity = (intent: Pick<PendingCreateIntent, 'target' | 'checks'>) =>
  JSON.stringify([intent.target, intent.checks]);
export const isUnconfirmedCreate = (intent: PendingCreateIntent) =>
  !intent.acceptedScanId && (!intent.refusal || !!intent.refusal.priorUnknown);

export function transitionPendingCreateSession(
  subject: string | null,
  generation: number,
  unverified = false,
): void {
  active = { subject, generation };

  if (subject === null && unverified) {
    return;
  }

  if (subject === null || subject !== owner) {
    intents.clear();
  }

  owner = subject;
}

function authorized(session: Session): boolean {
  return (
    session.subject !== null &&
    session.subject === owner &&
    session.subject === active.subject &&
    session.generation === active.generation
  );
}

function intentToRestore(): PendingCreateIntent | undefined {
  const latest = [...intents.values()].reverse();

  return latest.find(isUnconfirmedCreate) ?? latest[0];
}

export function readPendingCreateIntent(
  session: Session,
  match?: Pick<PendingCreateIntent, 'target' | 'checks'>,
): PendingCreateIntent | null {
  if (!authorized(session)) {
    return null;
  }

  const intent = match ? intents.get(identity(match)) : intentToRestore();

  return intent ? { ...intent } : null;
}

function hasCanonicalChecks(checks: string): boolean {
  if (!checks) {
    return false;
  }

  const selected = checks.split(',');

  return scanChecks.filter((check) => selected.includes(check)).join(',') === checks;
}

export function rememberPendingCreateIntent(session: Session, intent: PendingCreateIntent): boolean {
  if (
    !authorized(session) ||
    !intent.target ||
    intent.target.length > 1024 ||
    !intent.key ||
    intent.key.length > 128 ||
    !hasCanonicalChecks(intent.checks)
  ) {
    return false;
  }

  const id = identity(intent);
  const previous = intents.get(id);

  if (previous && previous.key !== intent.key) {
    return false;
  }

  if (previous?.acceptedScanId) {
    return true;
  }

  if (!previous && intents.size >= MAX_PENDING_CREATES) {
    const settled = [...intents.values()].find((item) => !isUnconfirmedCreate(item));

    if (!settled) {
      return false;
    }

    intents.delete(identity(settled));
  }

  intents.delete(id);
  const stored = { ...intent };
  intents.set(id, stored);
  submittedAttempts.set(intent, stored);

  return true;
}

export function recordLateCreateReceipt(session: Session, key: string, scanId: string): void {
  if (!authorized(session)) {
    return;
  }

  for (const [id, intent] of intents) {
    if (intent.key !== key || intent.acceptedScanId) {
      continue;
    }

    intents.set(id, { ...intent, refusal: undefined, acceptedScanId: scanId });
    for (const listener of receiptListeners) {
      listener();
    }

    return;
  }
}

// Only settle the exact attempt still owned by the departed form. A newer
// retry may reuse its idempotency key and must keep its own outcome.
export function recordLateCreateRefusal(session: Session, sent: PendingCreateIntent, refusal: CreateRefusal) {
  if (!authorized(session)) {
    return;
  }

  const id = identity(sent);
  const stored = submittedAttempts.get(sent);

  if (stored && intents.get(id) === stored) {
    intents.set(id, { ...stored, refusal });
  }
}

export function acknowledgePendingCreateIntent(session: Session, key: string): void {
  if (!authorized(session)) {
    return;
  }

  for (const [id, intent] of intents) {
    if (intent.key === key) {
      intents.delete(id);
    }
  }
}
