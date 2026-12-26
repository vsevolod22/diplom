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
  type ChatEvidence,
} from './history-attempt.js';
import { historyBodyParsed } from './history-ingress.js';
import { HistoryRuntime } from './history-runtime.js';
import type { HistoryStore } from './history-store.js';
import { configError, providerFailureFromException } from './openrouter-provider.js';
import { resolveProviderRuntime, type LegacyProviderRuntime } from './provider-runtime.js';
import type {
  PreparedOperation,
  ProviderRuntimeSnapshot,
  RuntimeAttempt,
} from './provider-runtime-contract.js';
import type { ChatReceipt } from './provider-browser-contract.js';
import type { LlmQuotaRuntime } from './quota-runtime.js';
import type { QuotaLedger } from './quota-ledger.js';
import { quotaUnavailable } from './quota-policy.js';
import type { ReportContext, ReportReader } from './report-context.js';
import { availableUsage, profileCounts } from './report-presentation.js';
import type { IncomingMessage } from 'node:http';
import type { ChatDelivery } from './history-delivery.js';
import { markGitHubAttemptUsage } from './github-attempt-usage.js';
import { abortDiagnostic, carryDiagnostic, diagnose, stoppedDiagnostic } from './provider-diagnostic.js';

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
type ChatGeneration = ChatEvidence & {
  access: Access;
  scanId: string;
  store: HistoryStore;
  signal: AbortSignal;
  expected: ReturnType<typeof chatRequest>['expected'];
  consent?: PublicChatConsent;
  inputHash: string;
};
type ChatPublication =
  | { kind: 'context' | 'replay'; publicPolicyVersion?: string }
  | { kind: 'delivery'; consent?: PublicChatConsent };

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
    policy?: ProviderRuntimeSnapshot | null,
    signal?: AbortSignal,
    chat?: ChatPublication,
  ): HistoryResult {
    if (bytes(value) > HISTORY.scopeBytes) {
      return historyUnavailable();
    }

    return {
      value,
      write: (action) =>
        this.guard(access, () => {
          const consent = chat?.kind === 'delivery' ? chat.consent : undefined;
          this.current(
            access,
            report,
            policy,
            signal,
            chat?.kind === 'delivery' ? consent?.policyVersion : chat?.publicPolicyVersion,
          );

          if (consent) {
            this.requireSavedConsent(access, consent);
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
  private readView(access: Access, scanId: string) {
    const report = this.readReport(access.identity, scanId, HISTORY.busyMs);
    const head = this.runtime.readStore().readSnapshot(access.identity.subject, scanId, this.namespace);

    return { report, head };
  }
  read(request: BrowserRequest, scanId: string): HistoryResult {
    const access = this.access(request);

    return this.guard(access, () => {
      const { report, head } = this.readView(access, scanId);

      return this.result(access, report, head, historyProjection(head, reportBinding(report)));
    });
  }
  context(request: BrowserRequest, scanId: string): HistoryResult {
    const access = this.access(request);

    return this.guard(access, () => {
      const { report, head } = this.readView(access, scanId);
      const policy = resolveProviderRuntime(this.providerRuntime);
      const { value, publicPolicyVersion } = chatContext(
        report,
        head,
        policy,
        this.requiresSavedConsent,
        this.namespace,
      );

      return this.result(access, report, head, value, policy, undefined, {
        kind: 'context',
        publicPolicyVersion,
      });
    });
  }
  usage(request: BrowserRequest, scanId: string): HistoryResult {
    const access = this.access(request);

    return this.guard(access, () => {
      const { report, head } = this.readView(access, scanId);
      let usage;
      try {
        const snapshot = this.quotas.ledger().snapshot(access.identity.subject, scanId);
        const policy = resolveProviderRuntime(this.providerRuntime);
        usage = availableUsage(snapshot, policy);
      } catch {
        usage = { available: false, admission: { status: 'unavailable' } };
      }

      return this.result(access, report, head, { ...reportBinding(report), ...usage });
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
        return {
          replay: {
            ...this.result(
              access,
              report,
              lookup.readSnapshot(access.identity.subject, scanId, this.namespace),
              duplicate,
              policy,
              signal,
              { kind: 'replay', publicPolicyVersion: consent?.policyVersion },
            ),
            delivery: {
              ...reportBinding(report),
              epoch: duplicate.epoch,
              revision: duplicate.revision,
              mutationId: expected.mutationId,
              turnId: duplicate.id,
              outcome: 'duplicate' as const,
              state: duplicate.state,
            },
          },
        };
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
  private prepareChat(chat: ChatGeneration, ledger: QuotaLedger) {
    const { access, scanId, store, report, head, question, policy, consent, signal } = chat;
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
    const context = this.guard(access, () => {
      this.currentChat(access, report, policy, signal, consent);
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
  private beginChat(chat: ChatGeneration, id: string, prepared: PreparedOperation<ChatReply>) {
    const { access, scanId, store, expected, report, policy, signal, consent, policyVersion } = chat;

    return this.guard(access, () => {
      this.currentChat(access, report, policy, signal, consent);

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
        this.namespace,
      );
    });
  }
  private failPendingChat(chat: ChatGeneration, id: string, attempt: AdmittedAttempt) {
    const { access, scanId, store, report, policy, signal, consent, policyVersion } = chat;

    return this.guard(access, () => {
      this.currentChat(access, report, policy, signal, consent);

      return store.guardPending(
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
      );
    });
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

    const { store, report, policy, policyVersion, consent, expected } = admission;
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
    let turnId: string | undefined;
    let observation: ChatReceipt | undefined;
    let runtimeAttempt: RuntimeAttempt<ChatReply> | undefined;
    let dispatched = false,
      validated = false,
      dispatchDenial: ChatConsentRequired | undefined;
    let admitted: AdmittedAttempt | undefined;
    try {
      if (!report.findings.length) {
        throw new ConflictException({ errorCode: 'LLM_NO_EVIDENCE' });
      }

      const boundLedger = this.quotas.ledger();
      const { context, prepared } = this.prepareChat(chat, boundLedger);
      turnId = randomUUID();
      const id = turnId;
      const pending = this.beginChat(chat, id, prepared);
      const boundReservation = this.guard(
        access,
        () => {
          this.currentChat(access, report, policy, controller.signal, consent);
          const reservation = store.guardPending(
            access.identity.subject,
            scanId,
            pending.epoch,
            pending.revision,
            id,
            () =>
              boundLedger.withBusyTimeout(Math.min(HISTORY.busyMs, boundLedger.policy.busyMs), () => {
                runtimeAttempt = prepared.reserveAttempt(boundLedger, {
                  subject: access.identity.subject,
                  scanId,
                  reportVersion: report.reportVersion,
                  policyVersion: policy.providerPolicyVersion,
                  requestHash: prepared.hash,
                });

                return runtimeAttempt.id;
              }),
            this.namespace,
          );
          store.associate(
            access.identity.subject,
            scanId,
            pending.epoch,
            pending.revision,
            id,
            reservation,
            this.namespace,
          );

          return reservation;
        },
        boundLedger.policy.busyMs,
      );
      admitted = {
        epoch: pending.epoch,
        revision: pending.revision,
        requestHash: prepared.hash,
        reservation: boundReservation,
      };

      if (!runtimeAttempt) {
        throw quotaUnavailable();
      }

      const reply = await runtimeAttempt.generate(
        controller.signal,
        (dispatchAndSend) =>
          this.guard(
            access,
            () => {
              try {
                this.currentChat(access, report, policy, controller.signal, consent);
              } catch (error) {
                // Adapters normalize guard failures; retain this local denial for the HTTP response.
                if (error instanceof ChatConsentRequired) {
                  dispatchDenial = error;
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
                  requirePendingBinding(
                    current,
                    access.session,
                    prepared.hash,
                    boundReservation,
                    policyVersion,
                  );
                  boundLedger.withBusyTimeout(
                    Math.min(HISTORY.busyMs, boundLedger.policy.busyMs),
                    dispatchAndSend,
                  );
                },
                this.namespace,
              );
            },
            boundLedger.policy.busyMs,
          ),
        (receipt) => {
          // Only a successful durable observation of this exact attempt reaches here.
          observation = receipt;
        },
        () => {
          dispatched = true;
        },
      );

      if (!observation) {
        throw quotaUnavailable();
      }

      validated = true;
      const completed = this.guard(
        access,
        () => {
          this.currentChat(access, report, policy, controller.signal, consent);

          return store.finish(
            access.identity.subject,
            scanId,
            pending.epoch,
            pending.revision,
            id,
            reply,
            this.namespace,
            observation!,
          );
        },
        boundLedger.policy.busyMs,
      );
      const usage = observation;
      const result = this.result(
        access,
        report,
        completed,
        {
          ...reportBinding(report),
          epoch: completed.epoch,
          revision: completed.revision,
          turnId: id,
          deliveryMode: 'completed-response',
          reply,
          usage,
          ...(report.profile ? { ...profileCounts(report), contextSelection: context.omission } : {}),
        },
        policy,
        signal,
        { kind: 'delivery', consent },
      );
      // Observation already persisted against the exact attempt; reply already committed. No receipt inference or auth boolean.
      const delivery: ChatDelivery = {
        ...reportBinding(report),
        epoch: completed.epoch,
        revision: completed.revision,
        mutationId: expected.mutationId,
        turnId: id,
        outcome: 'completed',
        reply,
        usage,
      };
      transferred = true;

      return { ...result, delivery, outputTokens: policy.outputTokens, release };
    } catch (cause) {
      const original = dispatchDenial ?? cause;
      let error =
        original instanceof HttpException
          ? original
          : new ServiceUnavailableException({ errorCode: 'LLM_UNAVAILABLE' });
      const moduleChat = policy.provider === 'ModuleAPI';

      if (moduleChat && validated) {
        diagnose(error, 'publication', 'rejected');
      }

      // Only this invocation's successful durable observe can establish a receipt; never inspect exception metadata/counters.
      if (
        !(error instanceof ChatConsentRequired) &&
        representation === 'ndjson' &&
        admitted &&
        turnId &&
        !controller.signal.aborted
      ) {
        try {
          const id = turnId;
          const failed = this.failPendingChat(chat, id, admitted);
          const failure = providerFailureFromException(error);
          const binding = {
            ...reportBinding(report),
            epoch: failed.epoch,
            revision: failed.revision,
            ...(failure ? { failure } : {}),
            mutationId: expected.mutationId,
            turnId: id,
            outcome: 'failed' as const,
          };
          const delivery: ChatDelivery = observation
            ? Object.freeze({ ...binding, usage: observation })
            : Object.freeze({ ...binding, receipt: 'unavailable' as const });
          const result = this.result(
            access,
            report,
            failed,
            failure ?? { errorCode: 'LLM_UNAVAILABLE' },
            policy,
            signal,
            { kind: 'delivery', consent },
          );
          carryDiagnostic(error, delivery);

          if (moduleChat) {
            markGitHubAttemptUsage(delivery, dispatched, observation !== undefined);
          }

          transferred = true;

          return { ...result, delivery, outputTokens: policy.outputTokens, release };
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
        markGitHubAttemptUsage(error, dispatched, observation !== undefined);
      }

      throw error;
    } finally {
      if (!dispatched) {
        try {
          runtimeAttempt?.release();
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
