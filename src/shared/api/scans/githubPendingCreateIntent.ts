import type { GitHubCreationLimit, GitHubScanIntent } from './githubCreateContract';

type Session = Readonly<{ subject: string | null; generation: number }>;
type PendingIntent = Readonly<Pick<GitHubScanIntent, 'commitUrl' | 'idempotencyKey'>>;
type CreateLimit = Readonly<{
  commitUrl: string;
  retryAt: number | null;
  retained: boolean;
  reason?: GitHubCreationLimit;
}>;

// Tab memory only: an uncertain launch is never evicted to make room for a new one.
const MAX_PENDING_CREATES = 8;
const pending = new Map<string, PendingIntent>();
let createLimit: CreateLimit | null = null;
let retainedOwner: string | null = null;
let verifiedSession: Session | null = null;

export function transitionPendingGitHubCreateSession(
  session: Session,
  verification: 'confirmed' | 'unverified',
  force: boolean,
) {
  verifiedSession = verification === 'confirmed' && session.subject !== null ? session : null;

  // A failed session read hides the intents until the same owner is verified again.
  if (verification === 'unverified' && !force) {
    return;
  }

  if (force || session.subject === null || session.subject !== retainedOwner) {
    pending.clear();
    createLimit = null;
  }

  retainedOwner = session.subject;
}

function isVerified(session: Session) {
  return (
    verifiedSession !== null &&
    session.subject === verifiedSession.subject &&
    session.generation === verifiedSession.generation
  );
}

export function readPendingGitHubCommits(session: Session): string[] {
  return isVerified(session) ? Array.from(pending.keys()).reverse() : [];
}

export function readLastPendingGitHubCommit(session: Session): string | undefined {
  return readPendingGitHubCommits(session)[0];
}

export function hasPendingGitHubCreate(session: Session, commitUrl: string) {
  return isVerified(session) && pending.has(commitUrl);
}

export function readGitHubCreateLimit(session: Session) {
  return isVerified(session) ? createLimit : null;
}

export function rememberGitHubCreateLimit(session: Session, limit: CreateLimit | null) {
  if (isVerified(session)) {
    createLimit = limit;
  }
}

export function reservePendingGitHubCreate(session: Session, commitUrl: string) {
  if (!isVerified(session)) {
    return null;
  }

  const existing = pending.get(commitUrl);

  if (existing) {
    return { intent: existing, retained: true };
  }

  if (pending.size >= MAX_PENDING_CREATES) {
    return null;
  }

  const intent: PendingIntent = { commitUrl, idempotencyKey: crypto.randomUUID() };
  pending.set(commitUrl, intent);

  return { intent, retained: false };
}

export function releasePendingGitHubCreate(session: Session, intent: PendingIntent) {
  if (isVerified(session) && pending.get(intent.commitUrl) === intent) {
    pending.delete(intent.commitUrl);
  }
}
