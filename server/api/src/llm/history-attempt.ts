import type { SessionSnapshot } from '../auth/auth.store.js';
import { HISTORY, hashValue, historyConflict, reportBinding, type HistoryHead } from './history-contract.js';
import type { HistoryContext } from './history-context.js';
import type { ProviderRuntimeSnapshot } from './provider-runtime-contract.js';
import type { ReportContext } from './report-contract.js';

export type AdmittedAttempt = { epoch: string; revision: number; requestHash: string; reservation: string };
export type ChatEvidence = {
  report: ReportContext;
  head: HistoryHead;
  policy: ProviderRuntimeSnapshot;
  policyVersion: string;
  question: string;
};

// Keep the authoritative history, selected evidence and consent version in the cache identity.
export function chatContextKey(
  subject: string,
  session: SessionSnapshot,
  incarnation: string,
  evidence: ChatEvidence,
  selection: HistoryContext['omission'],
) {
  const { report, head, policy, policyVersion, question } = evidence;

  return hashValue([
    subject,
    session,
    incarnation,
    reportBinding(report),
    head.epoch,
    head.revision,
    hashValue([head.turns, head.decisions]),
    policy.provider,
    policy.providerPolicyVersion,
    policy.version,
    policyVersion,
    HISTORY.version,
    question,
    selection.selectedFindingIds,
  ]);
}

// guardPending already checks the turn, epoch and revision. Both dispatch and
// failed delivery must additionally match this session and its exact reservation.
export function requirePendingBinding(
  current: HistoryHead,
  session: SessionSnapshot,
  requestHash: string,
  reservation: string,
  policyVersion: string,
) {
  const pending = current.pending!;

  if (
    pending.sessionId !== session.sessionId ||
    pending.generation !== session.generation ||
    pending.accessIncarnation !== session.accessIncarnation ||
    pending.requestHash !== requestHash ||
    pending.reservation !== reservation ||
    pending.policyVersion !== policyVersion
  ) {
    return historyConflict();
  }
}

// A failed delivery is publishable only for the exact transition from the admitted revision.
export function verifiedFailedHead(
  failed: HistoryHead,
  attempt: AdmittedAttempt,
  id: string,
  expected: { mutationId: string },
  inputHash: string,
): HistoryHead {
  const turn = failed.turns.find((t) => t.id === id);

  if (
    failed.epoch !== attempt.epoch ||
    failed.revision !== attempt.revision + 1 ||
    failed.pending ||
    !turn ||
    turn.state !== 'failed' ||
    turn.reply ||
    turn.mutationId !== expected.mutationId ||
    turn.inputHash !== inputHash ||
    turn.requestHash !== attempt.requestHash
  ) {
    return historyConflict();
  }

  return failed;
}
