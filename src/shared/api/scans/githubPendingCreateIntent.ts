import type { GitHubScanIntent } from './githubScanTransport';

type Session = Readonly<{ subject: string | null; generation: number }>;
type PendingIntent = Readonly<Pick<GitHubScanIntent, 'commitUrl' | 'idempotencyKey'>>;

// Tab memory only: an uncertain launch is never evicted to make room for a new one.
const MAX_PENDING_CREATES = 8;
const pending = new Map<string, PendingIntent>();
let retainedOwner: string | null = null;
let verifiedSession: Session | null = null;

export function transitionPendingGitHubCreateSession(
  session: Session,
  verification: 'confirmed' | 'unverified',
  force: boolean,
) {
  verifiedSession = verification === 'confirmed' && session.subject !== null ? session : null;
  // A failed session read hides the intents until the same owner is verified again.
  if (verification === 'unverified' && !force) return;
  if (force || session.subject === null || session.subject !== retainedOwner) pending.clear();
  retainedOwner = session.subject;
}

function isVerified(session: Session) {
  return (
    verifiedSession !== null &&
    session.subject === verifiedSession.subject &&
    session.generation === verifiedSession.generation
  );
}

export function readLastPendingGitHubCommit(session: Session): string | undefined {
  return isVerified(session) ? Array.from(pending.keys()).at(-1) : undefined;
}

export function reservePendingGitHubCreate(session: Session, commitUrl: string) {
  if (!isVerified(session)) return null;
  const existing = pending.get(commitUrl);
  if (existing) return { intent: existing, retained: true };
  if (pending.size >= MAX_PENDING_CREATES) return null;
  const intent: PendingIntent = { commitUrl, idempotencyKey: crypto.randomUUID() };
  pending.set(commitUrl, intent);
  return { intent, retained: false };
}

export function releasePendingGitHubCreate(session: Session, intent: PendingIntent) {
  if (isVerified(session) && pending.get(intent.commitUrl) === intent) pending.delete(intent.commitUrl);
}
