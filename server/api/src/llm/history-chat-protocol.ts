import type { SessionSnapshot } from '../auth/auth.store.js';
import type { Identity } from '../security/identity.js';
import type { ChatEvidence } from './history-attempt.js';
import { HISTORY, reportBinding, type ChatReply, type HistoryHead } from './history-contract.js';
import type { chatRequest, ChatConsentRequired } from './history-request.js';
import type { HistoryStore } from './history-store.js';
import type { ChatReceipt } from './provider-browser-contract.js';
import type { PreparedOperation, RuntimeAttempt } from './provider-runtime-contract.js';
import type { QuotaLedger } from './quota-ledger.js';

export type ChatMutation = ChatEvidence & {
  scanId: string;
  store: HistoryStore;
  expected: ReturnType<typeof chatRequest>['expected'];
  inputHash: string;
};
type OwnedChat = ChatMutation & { access: { identity: Identity; session: SessionSnapshot } };
export type PendingTurn = {
  id: string;
  pending: HistoryHead;
  ledger: QuotaLedger;
  prepared: PreparedOperation<ChatReply>;
};
export type ChatAttempt = {
  runtime?: RuntimeAttempt<ChatReply>;
  dispatched: boolean;
  observation?: ChatReceipt;
  dispatchDenial?: ChatConsentRequired;
  validated: boolean;
};

// Called inside the service's session and current-report guard, before quota admission.
export function beginChatTurn(
  chat: OwnedChat,
  id: string,
  prepared: PreparedOperation<ChatReply>,
  namespace?: string,
) {
  const { access, scanId, store, expected, report, policy, policyVersion } = chat;

  return store.begin(
    access.identity.subject,
    scanId,
    expected.epoch,
    expected.revision,
    {
      id,
      mutationId: expected.mutationId,
      state: 'pending',
      question: chat.question,
      report: reportBinding(report),
      createdAt: Date.now(),
      inputHash: chat.inputHash,
      consentPolicyVersion: policyVersion,
      requestHash: prepared.hash,
    },
    {
      id,
      sessionId: access.session.sessionId,
      generation: access.session.generation,
      accessIncarnation: access.session.accessIncarnation,
      policyVersion,
      deadline: Date.now() + Math.max(40_000, policy.timeoutMs + 10_000),
      requestHash: prepared.hash,
    },
    namespace,
  );
}

export function reserveChatTurn(
  chat: OwnedChat,
  turn: PendingTurn,
  attempt: Pick<ChatAttempt, 'runtime'>,
  namespace?: string,
) {
  const { access, scanId, store, report, policy } = chat;
  const { id, pending, ledger, prepared } = turn;
  const reservation = store.guardPending(
    access.identity.subject,
    scanId,
    pending.epoch,
    pending.revision,
    id,
    () =>
      ledger.withBusyTimeout(Math.min(HISTORY.busyMs, ledger.policy.busyMs), () => {
        // The service must be able to release even if the guard or associate subsequently fails.
        attempt.runtime = prepared.reserveAttempt(ledger, {
          subject: access.identity.subject,
          scanId,
          reportVersion: report.reportVersion,
          policyVersion: policy.providerPolicyVersion,
          requestHash: prepared.hash,
        });

        return attempt.runtime.id;
      }),
    namespace,
  );
  store.associate(
    access.identity.subject,
    scanId,
    pending.epoch,
    pending.revision,
    id,
    reservation,
    namespace,
  );

  return reservation;
}
