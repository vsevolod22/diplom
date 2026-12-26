import { randomUUID } from 'node:crypto';
import { ConflictException, HttpException, ServiceUnavailableException } from '@nestjs/common';
import type { AuthStore } from '../auth/auth.store.js';
import type { BrowserRequest, BrowserScanLocalOrigin } from './browser-identity.js';
import {
  openHistoryAccess,
  type HistoryAccess,
  type HistoryResult,
  type PublicChatConsent,
} from './history-access.js';
import {
  HISTORY,
  SOURCE_HISTORY_NAMESPACE,
  hashValue,
  historyConflict,
  historyProjection,
  mutationInputHash,
  reportBinding,
  type ChatReply,
  type HistoryHead,
} from './history-contract.js';
import { PreparedContextCache, selectPreparedHistory } from './history-context.js';
import { chatContext, chatTerms } from './chat-terms.js';
import { ChatConsentRequired, chatRequest, decisionRequest, decisionSources } from './history-request.js';
import { chatContextKey, type AdmittedAttempt } from './history-attempt.js';
import { HistoryRuntime } from './history-runtime.js';
import { configError } from './openrouter-provider.js';
import { resolveProviderRuntime, type LegacyProviderRuntime } from './provider-runtime.js';
import type { LlmQuotaRuntime } from './quota-runtime.js';
import type { QuotaLedger } from './quota-ledger.js';
import { quotaUnavailable } from './quota-policy.js';
import type { ReportContext, ReportReader } from './report-context.js';
import { availableUsage } from './report-presentation.js';
import type { ChatDelivery } from './history-delivery.js';
import { markGitHubAttemptUsage } from './github-attempt-usage.js';
import { abortDiagnostic, carryDiagnostic, diagnose } from './provider-diagnostic.js';
import {
  beginChatTurn,
  dispatchChatTurn,
  failChatTurn,
  reserveChatTurn,
  type ChatAttempt,
  type ChatMutation,
  type PendingTurn,
} from './history-chat-protocol.js';
import {
  chatUsageView,
  completedChatValue,
  completedDelivery,
  duplicateDelivery,
  failedChatView,
} from './history-chat-view.js';

export { chatConsentSource } from './chat-terms.js';
export type { HistoryResult };

type ChatGeneration = ChatMutation & {
  access: HistoryAccess;
  signal: AbortSignal;
  consent?: PublicChatConsent;
};

export class HistoryService {
  readonly cache = new PreparedContextCache();
  constructor(
    private readonly auth: AuthStore,
    private readonly reports: ReportReader,
    private readonly providerRuntime: LegacyProviderRuntime,
    private readonly quotas: LlmQuotaRuntime,
    private readonly acquire: (owner: string) => () => void,
    private readonly localOrigin: BrowserScanLocalOrigin = 'http://127.0.0.1:8080',
    readonly runtime = new HistoryRuntime(),
    private readonly namespace?: string,
  ) {
    if (namespace !== undefined && namespace !== SOURCE_HISTORY_NAMESPACE) {
      throw new ServiceUnavailableException({ errorCode: 'LLM_HISTORY_UNAVAILABLE' });
    }
  }
  close() {
    this.runtime.close();
    this.cache.clear();
  }
  private access(request: BrowserRequest, mutation = false): HistoryAccess {
    return openHistoryAccess(request, mutation, {
      auth: this.auth,
      reports: this.reports,
      providerRuntime: this.providerRuntime,
      runtime: this.runtime,
      localOrigin: this.localOrigin,
      namespace: this.namespace,
    });
  }
  // GET lookup and publication never recover expired pending work. Mutations
  // still recover before admission; guardPending independently rejects expiry.
  private readView(
    request: BrowserRequest,
    scanId: string,
    project: (access: HistoryAccess, report: ReportContext, head: HistoryHead) => HistoryResult,
  ): HistoryResult {
    const access = this.access(request);

    return access.guard(() => {
      const report = access.readReport(scanId);
      const head = this.runtime.readStore().readSnapshot(access.identity.subject, scanId, this.namespace);

      return project(access, report, head);
    });
  }
  read(request: BrowserRequest, scanId: string): HistoryResult {
    return this.readView(request, scanId, (access, report, head) =>
      access.result(report, head, historyProjection(head, reportBinding(report))),
    );
  }
  context(request: BrowserRequest, scanId: string): HistoryResult {
    return this.readView(request, scanId, (access, report, head) => {
      const policy = resolveProviderRuntime(this.providerRuntime);
      const { value, publicPolicyVersion } = chatContext(
        report,
        head,
        policy,
        access.requiresSavedConsent,
        this.namespace,
      );

      return access.result(report, head, value, { kind: 'context', policy, publicPolicyVersion });
    });
  }
  usage(request: BrowserRequest, scanId: string): HistoryResult {
    return this.readView(request, scanId, (access, report, head) => {
      const value = chatUsageView(report, () => {
        const snapshot = this.quotas.ledger().snapshot(access.identity.subject, scanId);

        return availableUsage(snapshot, resolveProviderRuntime(this.providerRuntime));
      });

      return access.result(report, head, value);
    });
  }
  decision(request: BrowserRequest, scanId: string, body: unknown): HistoryResult {
    const access = this.access(request, true);
    const { input, expected, text, findingIds } = decisionRequest(body);

    return access.guard(() => {
      const report = access.readReport(scanId);

      if (input.reportVersion !== report.reportVersion) {
        throw new ConflictException({ errorCode: 'LLM_STALE_REPORT' });
      }

      const store = this.runtime.store(),
        duplicate = store.duplicate(
          access.identity.subject,
          scanId,
          expected.mutationId,
          (entry, head) =>
            head.epoch === expected.epoch &&
            'text' in entry &&
            entry.text === text &&
            entry.report.reportVersion === input.reportVersion &&
            hashValue(entry.sources.map((s) => s.finding.findingId)) === hashValue(findingIds),
          this.namespace,
        );

      if (duplicate) {
        return access.result(
          report,
          store.readSnapshot(access.identity.subject, scanId, this.namespace),
          duplicate,
        );
      }

      const sources = decisionSources(report, findingIds);
      const head = store.decision(
        access.identity.subject,
        scanId,
        expected.epoch,
        expected.revision,
        {
          id: randomUUID(),
          mutationId: expected.mutationId,
          kind: 'user-decision',
          text,
          report: reportBinding(report),
          sources,
        },
        this.namespace,
      );

      return access.result(report, head, historyProjection(head, reportBinding(report)));
    });
  }
  private admitChat(access: HistoryAccess, scanId: string, body: unknown, signal: AbortSignal) {
    const { input, expected, question, grantRevision } = chatRequest(body, access.requiresSavedConsent);
    const report = access.guard(() => access.readReport(scanId));

    if (input.reportVersion !== report.reportVersion) {
      throw new ConflictException({ errorCode: 'LLM_STALE_REPORT' });
    }

    const policy = resolveProviderRuntime(this.providerRuntime);

    if (!policy?.chatEnabled) {
      throw configError();
    }

    // Source-report chat has only a ModuleAPI full-report prompt/validator path.
    // Never let an image/OpenRouter route silently reinterpret a GitHub report.
    if (this.namespace === SOURCE_HISTORY_NAMESPACE && policy.provider !== 'ModuleAPI') {
      throw configError();
    }

    const policyVersion = access.requiresSavedConsent
      ? chatTerms(policy, report, true, this.namespace).policyVersion
      : policy.chatVersion;

    if (input.consent.policyVersion !== policyVersion) {
      throw new ConflictException({ errorCode: 'LLM_STALE_POLICY' });
    }

    const consent = grantRevision === undefined ? undefined : { policyVersion, grantRevision };
    const inputHash = mutationInputHash(
      scanId,
      { ...expected, reportVersion: report.reportVersion },
      question,
      policyVersion,
      consent?.grantRevision,
    );

    return access.guard(() => {
      // Exact public replays acknowledge prior work without recovering, writing or sending.
      const lookup = access.requiresSavedConsent ? this.runtime.readStore() : this.runtime.store();
      const duplicate = lookup.duplicate(
        access.identity.subject,
        scanId,
        expected.mutationId,
        (entry, head) =>
          head.epoch === expected.epoch &&
          'question' in entry &&
          entry.inputHash === inputHash &&
          entry.consentPolicyVersion === policyVersion,
        this.namespace,
      );

      if (duplicate) {
        const head = lookup.readSnapshot(access.identity.subject, scanId, this.namespace);
        const result = access.result(report, head, duplicate, {
          kind: 'replay',
          policy,
          signal,
          publicPolicyVersion: consent?.policyVersion,
        });

        return { replay: { ...result, delivery: duplicateDelivery(report, duplicate, expected.mutationId) } };
      }

      access.requireCurrentChat(report, policy, signal, consent);
      const store = access.requiresSavedConsent ? this.runtime.store() : lookup;
      const head = store.readSnapshot(access.identity.subject, scanId, this.namespace);

      if (head.epoch !== expected.epoch || head.revision !== expected.revision || head.pending) {
        return historyConflict();
      }

      return { store, head, report, policy, policyVersion, consent, expected, question, inputHash };
    });
  }
  private guardChat<T>(chat: ChatGeneration, action: () => T, busyMs?: number, dispatch?: ChatAttempt): T {
    const { access, report, policy, signal, consent } = chat;

    return access.guard(() => {
      try {
        access.requireCurrentChat(report, policy, signal, consent);
      } catch (error) {
        // Adapters normalize guard failures; retain only our local denial for the HTTP response.
        if (dispatch && error instanceof ChatConsentRequired) {
          dispatch.dispatchDenial = error;
        }

        throw error;
      }

      return action();
    }, busyMs);
  }
  private prepareChat(chat: ChatGeneration, ledger: QuotaLedger) {
    const { access, scanId, store, report, head, question, policy } = chat;
    const selected = selectPreparedHistory(
      report,
      head,
      question,
      policy.findings,
      ledger.policy.requestInput,
      policy.prepareChat,
      policy.provider !== 'OpenRouter' ? 3 : HISTORY.citations,
    );
    const key = chatContextKey(
      access.identity.subject,
      access.session,
      store.incarnation,
      chat,
      selected.context.omission,
    );
    const context = this.guardChat(chat, () => {
      const fresh = store.readSnapshot(access.identity.subject, scanId, this.namespace);

      if (fresh.epoch !== head.epoch || fresh.revision !== head.revision) {
        return historyConflict();
      }

      return this.cache.get(key, selected.context);
    });
    // The cache verifies the context; dispatch the exact winning prepared object.
    const prepared = selected.prepared;

    if (prepared.reserve.input > ledger.policy.requestInput) {
      throw new ConflictException({ errorCode: 'LLM_CONTEXT_LIMIT' });
    }

    prepared.checkAdapter?.();

    return { context, prepared };
  }
  private reserveChat(chat: ChatGeneration, turn: PendingTurn, attempt: ChatAttempt): AdmittedAttempt {
    const reservation = this.guardChat(
      chat,
      () => reserveChatTurn(chat, turn, attempt, this.namespace),
      turn.ledger.policy.busyMs,
    );

    // Admission is complete only after both association and the enclosing guard succeed.
    return {
      epoch: turn.pending.epoch,
      revision: turn.pending.revision,
      requestHash: turn.prepared.hash,
      reservation,
    };
  }
  private finishChat(chat: ChatGeneration, turn: PendingTurn, reply: ChatReply, attempt: ChatAttempt) {
    if (!attempt.observation) {
      throw quotaUnavailable();
    }

    attempt.validated = true;
    const { id, pending, ledger } = turn;
    const completed = this.guardChat(
      chat,
      () =>
        chat.store.finish(
          chat.access.identity.subject,
          chat.scanId,
          pending.epoch,
          pending.revision,
          id,
          reply,
          this.namespace,
          attempt.observation!,
        ),
      ledger.policy.busyMs,
    );

    return { completed, answer: { turnId: id, reply, usage: attempt.observation } };
  }
  async generate(
    request: BrowserRequest,
    scanId: string,
    body: unknown,
    signal: AbortSignal,
    representation: 'json' | 'ndjson' = 'json',
  ): Promise<HistoryResult> {
    const access = this.access(request, true);
    const admission = this.admitChat(access, scanId, body, signal);

    if (admission.replay) {
      return admission.replay;
    }

    const { store, report, policy, consent, expected } = admission;
    const releaseCapacity = this.acquire(access.identity.subject);
    let transferred = false,
      released = false;
    const release = () => {
      if (!released) {
        released = true;
        releaseCapacity();
      }
    };
    const controller = new AbortController(),
      abort = () => abortDiagnostic(controller, 'caller_abort');
    signal.addEventListener('abort', abort, { once: true });

    if (signal.aborted) {
      abort();
    }

    const deadline = setTimeout(() => abortDiagnostic(controller, 'deadline'), policy.timeoutMs);
    const chat = { ...admission, access, scanId, signal: controller.signal };
    // Publication outlives the generation controller and must still follow the caller's signal.
    const publication = (head: HistoryHead, value: unknown) =>
      access.result(report, head, value, { kind: 'delivery', policy, signal, consent });
    const transfer = (result: HistoryResult, delivery: ChatDelivery) => {
      transferred = true;

      return { ...result, delivery, outputTokens: policy.outputTokens, release };
    };
    const attempt: ChatAttempt = { dispatched: false, validated: false };
    try {
      if (!report.findings.length) {
        throw new ConflictException({ errorCode: 'LLM_NO_EVIDENCE' });
      }

      const ledger = this.quotas.ledger();
      const { context, prepared } = this.prepareChat(chat, ledger);
      const id = randomUUID();
      attempt.turnId = id;
      const pending = this.guardChat(chat, () => beginChatTurn(chat, id, prepared, this.namespace));
      const turn = { id, pending, ledger, prepared };
      attempt.admitted = this.reserveChat(chat, turn, attempt);
      const { reservation } = attempt.admitted;

      if (!attempt.runtime) {
        throw quotaUnavailable();
      }

      const reply = await attempt.runtime.generate(
        controller.signal,
        (send) =>
          this.guardChat(
            chat,
            () => dispatchChatTurn(chat, turn, reservation, send, this.namespace),
            ledger.policy.busyMs,
            attempt,
          ),
        (receipt) => {
          // Only a successful durable observation of this exact attempt reaches here.
          attempt.observation = receipt;
        },
        () => {
          attempt.dispatched = true;
        },
      );
      const { completed, answer } = this.finishChat(chat, turn, reply, attempt);
      const result = publication(completed, completedChatValue(report, completed, answer, context));

      return transfer(result, completedDelivery(chat, completed, answer));
    } catch (cause) {
      const { turnId, admitted } = attempt;
      const original = attempt.dispatchDenial ?? cause;
      let error =
        original instanceof HttpException
          ? original
          : new ServiceUnavailableException({ errorCode: 'LLM_UNAVAILABLE' });
      const moduleChat = policy.provider === 'ModuleAPI';

      if (moduleChat && attempt.validated) {
        diagnose(error, 'publication', 'rejected');
      }

      if (
        !(error instanceof ChatConsentRequired) &&
        representation === 'ndjson' &&
        admitted &&
        turnId &&
        !controller.signal.aborted
      ) {
        try {
          const failed = this.guardChat(chat, () => failChatTurn(chat, turnId, admitted, this.namespace));
          const { value, delivery } = failedChatView(chat, failed, turnId, error, attempt.observation);
          const result = publication(failed, value);
          carryDiagnostic(error, delivery);

          if (moduleChat) {
            markGitHubAttemptUsage(delivery, attempt.dispatched, attempt.observation !== undefined);
          }

          return transfer(result, delivery);
        } catch (failure) {
          // No proven current failed head: never synthesize a delivery.
          if (failure instanceof ChatConsentRequired) {
            error = failure;
          }
        }
      }

      if (turnId) {
        try {
          store.fail(
            access.identity.subject,
            scanId,
            expected.epoch,
            turnId,
            controller.signal.aborted ? 'cancelled' : 'failed',
            this.namespace,
          );
        } catch {
          /* Saved state unavailable, never fake success. */
        }
      }

      if (moduleChat) {
        markGitHubAttemptUsage(error, attempt.dispatched, attempt.observation !== undefined);
      }

      throw error;
    } finally {
      if (!attempt.dispatched) {
        try {
          attempt.runtime?.release();
        } catch {
          /* No proven refund. */
        }
      }

      clearTimeout(deadline);
      signal.removeEventListener('abort', abort);
      controller.abort();

      if (!transferred) {
        release();
      }
    }
  }
}
