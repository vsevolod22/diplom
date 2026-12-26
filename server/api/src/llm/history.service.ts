import { randomUUID } from 'node:crypto';
import {
  ConflictException,
  ForbiddenException,
  HttpException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthStore, type SessionSnapshot } from '../auth/auth.store.js';
import { originForRequest, tokenFrom } from '../auth/auth.controller.js';
import type { Identity } from '../security/identity.js';
import { browserIdentity, type BrowserRequest, type BrowserScanLocalOrigin } from './browser-identity.js';
import {
  HISTORY,
  SOURCE_HISTORY_NAMESPACE,
  bytes,
  hashValue,
  historyConflict,
  historyUnavailable,
  invalidHistoryRequest,
  historyProjection,
  mutationInputHash,
  reportBinding,
  type ChatReply,
  type HistoryHead,
  type ReportBinding,
} from './history-contract.js';
import { GITHUB_FULL_SUMMARY_SELECTOR } from './github-summary-context.js';
import { PreparedContextCache, selectPreparedHistory } from './history-context.js';
import { chatContext, chatTerms } from './chat-terms.js';
import { ChatConsentRequired, chatRequest, decisionRequest, decisionSources } from './history-request.js';
import {
  chatContextKey,
  requirePendingBinding,
  verifiedFailedHead,
  type AdmittedAttempt,
} from './history-attempt.js';
import { historyBodyParsed } from './history-ingress.js';
import { HistoryRuntime } from './history-runtime.js';
import { configError } from './openrouter-provider.js';
import { resolveProviderRuntime, type LegacyProviderRuntime } from './provider-runtime.js';
import type { ProviderRuntimeSnapshot } from './provider-runtime-contract.js';
import type { LlmQuotaRuntime } from './quota-runtime.js';
import type { QuotaLedger } from './quota-ledger.js';
import { quotaUnavailable } from './quota-policy.js';
import type { ReportContext, ReportReader } from './report-context.js';
import { availableUsage } from './report-presentation.js';
import type { IncomingMessage } from 'node:http';
import type { ChatDelivery } from './history-delivery.js';
import { markGitHubAttemptUsage } from './github-attempt-usage.js';
import { abortDiagnostic, carryDiagnostic, diagnose, stoppedDiagnostic } from './provider-diagnostic.js';
import {
  beginChatTurn,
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

type Runtime = LegacyProviderRuntime;
type Access = { request: BrowserRequest; identity: Identity; session: SessionSnapshot; mutation: boolean };
export type HistoryResult = {
  value: unknown;
  write(action: () => void): void;
  delivery?: ChatDelivery;
  outputTokens?: number;
  release?(): void;
};
type PublicChatConsent = { policyVersion: string; grantRevision: string };
type ChatGeneration = ChatMutation & {
  access: Access;
  signal: AbortSignal;
  consent?: PublicChatConsent;
};
type ChatPublication =
  | { kind: 'context'; policy: ProviderRuntimeSnapshot | null; publicPolicyVersion?: string; signal?: never }
  | { kind: 'replay'; policy: ProviderRuntimeSnapshot; publicPolicyVersion?: string; signal: AbortSignal }
  | { kind: 'delivery'; policy: ProviderRuntimeSnapshot; consent?: PublicChatConsent; signal: AbortSignal };

const stopped = (signal: AbortSignal): never => {
  const error = new ConflictException({ errorCode: 'LLM_REQUEST_ABORTED' });
  stoppedDiagnostic(signal, error);
  throw error;
};

export class HistoryService {
  readonly cache = new PreparedContextCache();
  constructor(
    private readonly auth: AuthStore,
    private readonly reports: ReportReader,
    private readonly providerRuntime: Runtime,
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
  private readReport(identity: Identity, scanId: string, busyMs = HISTORY.busyMs): ReportContext {
    return this.namespace === SOURCE_HISTORY_NAMESPACE
      ? this.reports.readGitHubSummary(identity, scanId, GITHUB_FULL_SUMMARY_SELECTOR)
      : this.reports.read(identity, scanId, busyMs);
  }
  close() {
    this.runtime.close();
    this.cache.clear();
  }
  private get requiresSavedConsent() {
    return this.localOrigin === 'http://127.0.0.1:8081';
  }
  private requireSavedConsent(access: Access, consent: PublicChatConsent) {
    const saved = this.auth.getChatConsent(access.session);

    if (
      saved.subject !== access.identity.subject ||
      saved.policyVersion !== consent.policyVersion ||
      saved.revision !== consent.grantRevision
    ) {
      throw new ChatConsentRequired();
    }
  }
  private access(request: BrowserRequest, mutation = false): Access {
    const base = browserIdentity(this.auth, request, false, this.localOrigin);

    if (mutation) {
      originForRequest(request);

      if (!historyBodyParsed(request as IncomingMessage & BrowserRequest)) {
        return invalidHistoryRequest();
      }
    }

    const session = this.auth.sessionForToken(tokenFrom(request) ?? '');

    if (!session || session.subject !== base.subject) {
      throw new UnauthorizedException({ errorCode: 'UNAUTHORIZED' });
    }

    return {
      request,
      session,
      mutation,
      identity: { subject: base.subject, scope: [...base.scope, 'scan:read'] },
    };
  }
  private guard<T>(access: Access, action: () => T, busyMs = 100): T {
    return this.auth.guardSession(
      access.session,
      () => {
        const current = browserIdentity(this.auth, access.request, false, this.localOrigin);

        if (current.subject !== access.identity.subject) {
          throw new ForbiddenException({ errorCode: 'SCAN_ACCESS_DENIED' });
        }

        return action();
      },
      Math.min(busyMs, HISTORY.busyMs),
    );
  }
  private current(
    access: Access,
    report: ReportBinding,
    policy?: ProviderRuntimeSnapshot | null,
    signal?: AbortSignal,
    publicPolicyVersion?: string,
  ) {
    if (signal?.aborted) {
      return stopped(signal);
    }

    const freshPolicy = policy === undefined ? undefined : resolveProviderRuntime(this.providerRuntime);

    if (policy !== undefined) {
      if (
        (freshPolicy?.version ?? null) !== (policy?.version ?? null) ||
        freshPolicy?.provider !== policy?.provider ||
        freshPolicy?.chatVersion !== policy?.chatVersion ||
        freshPolicy?.chatEnabled !== policy?.chatEnabled
      ) {
        throw new ConflictException({ errorCode: 'LLM_STALE_POLICY' });
      }
    }

    const fresh = this.readReport(access.identity, report.scanId, HISTORY.busyMs);

    if (
      !Object.entries(reportBinding(fresh)).every(
        ([key, value]) => (report as Record<string, unknown>)[key] === value,
      )
    ) {
      throw new ConflictException({ errorCode: 'LLM_STALE_REPORT' });
    }

    if (
      publicPolicyVersion !== undefined &&
      (!freshPolicy?.chatEnabled ||
        chatTerms(freshPolicy, fresh, this.requiresSavedConsent, this.namespace).policyVersion !==
          publicPolicyVersion)
    ) {
      throw new ConflictException({ errorCode: 'LLM_STALE_POLICY' });
    }
  }
  private currentChat(
    access: Access,
    report: ReportBinding,
    policy: ProviderRuntimeSnapshot,
    signal: AbortSignal,
    consent?: PublicChatConsent,
  ) {
    this.current(access, report, policy, signal, consent?.policyVersion);

    if (consent) {
      this.requireSavedConsent(access, consent);
    }
  }
  private result(
    access: Access,
    report: ReportContext,
    head: HistoryHead,
    value: unknown,
    chat?: ChatPublication,
  ): HistoryResult {
    if (bytes(value) > HISTORY.scopeBytes) {
      return historyUnavailable();
    }

    return {
      value,
      write: (action) =>
        this.guard(access, () => {
          if (chat?.kind === 'delivery') {
            this.currentChat(access, report, chat.policy, chat.signal, chat.consent);
          } else {
            this.current(access, report, chat?.policy, chat?.signal, chat?.publicPolicyVersion);
          }

          // GET and public replay only publish existing data, without expiry recovery.
          const passive = !access.mutation || (chat?.kind === 'replay' && this.requiresSavedConsent);
          const store = passive ? this.runtime.readStore() : this.runtime.store();
          store.guardHead(
            access.identity.subject,
            report.scanId,
            head.epoch,
            head.revision,
            action,
            this.namespace,
          );
        }),
    };
  }
  // GET lookup and publication never recover expired pending work. Mutations
  // still recover before admission; guardPending independently rejects expiry.
  private readView(
    request: BrowserRequest,
    scanId: string,
    project: (access: Access, report: ReportContext, head: HistoryHead) => HistoryResult,
  ): HistoryResult {
    const access = this.access(request);

    return this.guard(access, () => {
      const report = this.readReport(access.identity, scanId, HISTORY.busyMs);
      const head = this.runtime.readStore().readSnapshot(access.identity.subject, scanId, this.namespace);

      return project(access, report, head);
    });
  }
  read(request: BrowserRequest, scanId: string): HistoryResult {
    return this.readView(request, scanId, (access, report, head) =>
      this.result(access, report, head, historyProjection(head, reportBinding(report))),
    );
  }
  context(request: BrowserRequest, scanId: string): HistoryResult {
    return this.readView(request, scanId, (access, report, head) => {
      const policy = resolveProviderRuntime(this.providerRuntime);
      const { value, publicPolicyVersion } = chatContext(
        report,
        head,
        policy,
        this.requiresSavedConsent,
        this.namespace,
      );

      return this.result(access, report, head, value, { kind: 'context', policy, publicPolicyVersion });
    });
  }
  usage(request: BrowserRequest, scanId: string): HistoryResult {
    return this.readView(request, scanId, (access, report, head) => {
      const value = chatUsageView(report, () => {
        const snapshot = this.quotas.ledger().snapshot(access.identity.subject, scanId);

        return availableUsage(snapshot, resolveProviderRuntime(this.providerRuntime));
      });

      return this.result(access, report, head, value);
    });
  }
  decision(request: BrowserRequest, scanId: string, body: unknown): HistoryResult {
    const access = this.access(request, true);
    const { input, expected, text, findingIds } = decisionRequest(body);

    return this.guard(access, () => {
      const report = this.readReport(access.identity, scanId, HISTORY.busyMs);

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
        return this.result(
          access,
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

      return this.result(access, report, head, historyProjection(head, reportBinding(report)));
    });
  }
  private admitChat(access: Access, scanId: string, body: unknown, signal: AbortSignal) {
    const { input, expected, question, grantRevision } = chatRequest(body, this.requiresSavedConsent);
    const report = this.guard(access, () => this.readReport(access.identity, scanId, HISTORY.busyMs));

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

    const policyVersion = this.requiresSavedConsent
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

    return this.guard(access, () => {
      // Exact public replays acknowledge prior work without recovering, writing or sending.
      const lookup = this.requiresSavedConsent ? this.runtime.readStore() : this.runtime.store();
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
        const result = this.result(access, report, head, duplicate, {
          kind: 'replay',
          policy,
          signal,
          publicPolicyVersion: consent?.policyVersion,
        });

        return { replay: { ...result, delivery: duplicateDelivery(report, duplicate, expected.mutationId) } };
      }

      this.currentChat(access, report, policy, signal, consent);
      const store = this.requiresSavedConsent ? this.runtime.store() : lookup;
      const head = store.readSnapshot(access.identity.subject, scanId, this.namespace);

      if (head.epoch !== expected.epoch || head.revision !== expected.revision || head.pending) {
        return historyConflict();
      }

      return { store, head, report, policy, policyVersion, consent, expected, question, inputHash };
    });
  }
  private guardChat<T>(chat: ChatGeneration, action: () => T, busyMs?: number): T {
    const { access, report, policy, signal, consent } = chat;

    return this.guard(
      access,
      () => {
        this.currentChat(access, report, policy, signal, consent);

        return action();
      },
      busyMs,
    );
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
  private dispatchChat(
    chat: ChatGeneration,
    turn: PendingTurn,
    reservation: string,
    attempt: ChatAttempt,
    dispatchAndSend: () => void,
  ) {
    const { access, scanId, store, report, policy, signal, consent, policyVersion } = chat;
    const { pending, id, prepared, ledger } = turn;

    return this.guard(
      access,
      () => {
        try {
          this.currentChat(access, report, policy, signal, consent);
        } catch (error) {
          // Adapters normalize guard failures; retain only our local denial for the HTTP response.
          if (error instanceof ChatConsentRequired) {
            attempt.dispatchDenial = error;
          }

          throw error;
        }
        store.guardPending(
          access.identity.subject,
          scanId,
          pending.epoch,
          pending.revision,
          id,
          (current) => {
            requirePendingBinding(current, access.session, prepared.hash, reservation, policyVersion);
            ledger.withBusyTimeout(Math.min(HISTORY.busyMs, ledger.policy.busyMs), dispatchAndSend);
          },
          this.namespace,
        );
      },
      ledger.policy.busyMs,
    );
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
  private failPendingChat(chat: ChatGeneration, id: string, attempt: AdmittedAttempt) {
    const { access, scanId, store, policyVersion } = chat;

    return this.guardChat(chat, () =>
      store.guardPending(
        access.identity.subject,
        scanId,
        attempt.epoch,
        attempt.revision,
        id,
        (current) => {
          requirePendingBinding(
            current,
            access.session,
            attempt.requestHash,
            attempt.reservation,
            policyVersion,
          );

          if (!store.fail(access.identity.subject, scanId, attempt.epoch, id, 'failed', this.namespace)) {
            return historyConflict();
          }

          const failed = store.readSnapshot(access.identity.subject, scanId, this.namespace);

          return verifiedFailedHead(failed, attempt, id, chat.expected, chat.inputHash);
        },
        this.namespace,
      ),
    );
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
      this.result(access, report, head, value, { kind: 'delivery', policy, signal, consent });
    const transfer = (result: HistoryResult, delivery: ChatDelivery) => {
      transferred = true;

      return { ...result, delivery, outputTokens: policy.outputTokens, release };
    };
    const attempt: ChatAttempt = { dispatched: false, validated: false };
    let turnId: string | undefined;
    let admitted: AdmittedAttempt | undefined;
    try {
      if (!report.findings.length) {
        throw new ConflictException({ errorCode: 'LLM_NO_EVIDENCE' });
      }

      const ledger = this.quotas.ledger();
      const { context, prepared } = this.prepareChat(chat, ledger);
      const id = randomUUID();
      turnId = id;
      const pending = this.guardChat(chat, () => beginChatTurn(chat, id, prepared, this.namespace));
      const turn = { id, pending, ledger, prepared };
      admitted = this.reserveChat(chat, turn, attempt);
      const { reservation } = admitted;

      if (!attempt.runtime) {
        throw quotaUnavailable();
      }

      const reply = await attempt.runtime.generate(
        controller.signal,
        (send) => this.dispatchChat(chat, turn, reservation, attempt, send),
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
          const failed = this.failPendingChat(chat, turnId, admitted);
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
