import { randomUUID } from 'node:crypto';
import {
  ConflictException,
  ForbiddenException,
  HttpException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthStore, type SessionSnapshot } from '../auth/auth.store.js';
import { GITHUB_SCAN_SCOPE } from '../github/github-report.js';
import { PUBLIC_IMAGE_PROFILE } from '../oci/public-image-policy.js';
import { originForRequest, tokenFrom } from '../auth/auth.controller.js';
import type { Identity } from '../security/identity.js';
import { browserIdentity, type BrowserRequest, type BrowserScanLocalOrigin } from './browser-identity.js';
import {
  HISTORY,
  SOURCE_HISTORY_NAMESPACE,
  bytes,
  cleanQuestion,
  cleanText,
  hashValue,
  historyConflict,
  historyUnavailable,
  invalidHistoryRequest,
  isId,
  historyProjection,
  mutationInputHash,
  reportBinding,
  type ChatReply,
  type HistoryHead,
  type ReportBinding,
} from './history-contract.js';
import { GITHUB_FULL_CHAT_INSTRUCTION, GITHUB_FULL_SUMMARY_SELECTOR } from './github-summary-context.js';
import { PreparedContextCache, selectPreparedHistory } from './history-context.js';
import { chatSourcesWithinBudget } from './chat-source-budget.js';
import { historyBodyParsed } from './history-ingress.js';
import { HistoryRuntime } from './history-runtime.js';
import { configError, providerFailureFromException } from './openrouter-provider.js';
import { resolveProviderRuntime, type LegacyProviderRuntime } from './provider-runtime.js';
import type { ProviderRuntimeSnapshot, RuntimeAttempt } from './provider-runtime-contract.js';
import {
  CHAT_SENT_DATA,
  PUBLIC_CHAT_SENT_DATA,
  CHAT_LOCAL_RETENTION,
  type ChatReceipt,
} from './provider-browser-contract.js';
import type { LlmQuotaRuntime } from './quota-runtime.js';
import type { QuotaLedger } from './quota-ledger.js';
import { quotaUnavailable } from './quota-policy.js';
import type { ReportContext, ReportReader } from './report-context.js';
import { exact, object } from './response.js';
import type { IncomingMessage } from 'node:http';
import type { ChatDelivery } from './history-delivery.js';
import { markGitHubAttemptUsage } from './github-attempt-usage.js';
import { abortDiagnostic, carryDiagnostic, diagnose, stoppedDiagnostic } from './provider-diagnostic.js';
import { estimateOpenAiCost } from './openai-usage.js';
import { estimateModuleApiCost } from './moduleapi-usage.js';
import type { OpenAiPolicy } from './openai-policy.js';
import type { ModuleApiPolicy } from './moduleapi-policy.js';

type Runtime = LegacyProviderRuntime;
type Access = { request: BrowserRequest; identity: Identity; session: SessionSnapshot; mutation: boolean };
export type HistoryResult = {
  value: unknown;
  write(action: () => void): void;
  delivery?: ChatDelivery;
  outputTokens?: number;
  release?(): void;
};
const chatPolicy = (policy: ProviderRuntimeSnapshot) => policy.chatVersion;
type PublicChatConsent = { policyVersion: string; grantRevision: string };
type AdmittedAttempt = { epoch: string; revision: number; requestHash: string; reservation: string };
type ChatPublication =
  | { kind: 'context' | 'replay'; publicPolicyVersion?: string }
  | { kind: 'delivery'; consent?: PublicChatConsent };
// Object construction order isn't part of the terms; arrays retain their wire order.
const canonicalDisclosure = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(canonicalDisclosure)
    : object(value)
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((key) => [key, canonicalDisclosure(value[key])]),
        )
      : value;

function publicChatTerms(
  policy: ProviderRuntimeSnapshot,
  report: Pick<ReportContext, 'profile' | 'scope'>,
  github: boolean,
) {
  const disclosure = {
    ...policy.disclosure(report),
    sentData: PUBLIC_CHAT_SENT_DATA,
    localRetention: CHAT_LOCAL_RETENTION,
  };
  const policyVersion = hashValue([
    'public-chat-disclosure-v1',
    chatPolicy(policy),
    canonicalDisclosure(disclosure),
    ...(github ? [GITHUB_FULL_CHAT_INSTRUCTION] : []),
  ]);

  return { policyVersion, disclosure };
}

// Only an exact match to the currently published terms can identify a saved grant.
export function chatConsentSource(policy: ProviderRuntimeSnapshot | null, version: string) {
  if (!policy?.chatEnabled) {
    return;
  }

  if (
    policy.provider === 'ModuleAPI' &&
    publicChatTerms(policy, { scope: GITHUB_SCAN_SCOPE }, true).policyVersion === version
  ) {
    return 'github';
  }

  if (
    publicChatTerms(policy, { profile: PUBLIC_IMAGE_PROFILE }, false).policyVersion === version ||
    publicChatTerms(policy, {}, false).policyVersion === version
  ) {
    return 'docker';
  }
}
class ChatConsentRequired extends ForbiddenException {
  constructor() {
    super({ errorCode: 'LLM_CONSENT_REQUIRED' });
  }
}
const stopped = (signal: AbortSignal): never => {
  const error = new ConflictException({ errorCode: 'LLM_REQUEST_ABORTED' });
  stoppedDiagnostic(signal, error);
  throw error;
};
// Honest upper bound for ONE request of this chat policy: maximum accepted input
// and output token ceilings priced with the provider's configured rates (rounded up).
// It never reads balances, account budgets or lifetimes, and never calls a provider.
function chatCostCeilingMicros(policy: ProviderRuntimeSnapshot): number | null {
  if (policy.provider === 'OpenRouter') {
    return 0;
  }

  try {
    const summary = policy.summaryPolicy;

    if (!('policy' in summary)) {
      return null;
    }

    const providerPolicy = summary.policy;
    let cost: number;

    if (summary.provider === 'ModuleAPI') {
      cost = estimateModuleApiCost(
        providerPolicy.inputTokens,
        providerPolicy.outputTokens,
        providerPolicy as ModuleApiPolicy,
      );
    } else if (summary.provider === 'OpenAI') {
      cost = estimateOpenAiCost(
        providerPolicy.inputTokens,
        providerPolicy.outputTokens,
        providerPolicy as OpenAiPolicy,
      );
    } else {
      return null;
    }

    if (providerPolicy.requestBudgetMicros !== null && cost > providerPolicy.requestBudgetMicros) {
      return providerPolicy.requestBudgetMicros;
    }

    return cost;
  } catch {
    return null;
  }
}

// A failed delivery is publishable only for the exact transition from the admitted revision.
function verifiedFailedHead(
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
  private historyNamespace() {
    return this.namespace;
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
  private chatTerms(policy: ProviderRuntimeSnapshot, report: ReportContext) {
    if (this.requiresSavedConsent) {
      return publicChatTerms(policy, report, this.namespace === SOURCE_HISTORY_NAMESPACE);
    }

    return {
      policyVersion: chatPolicy(policy),
      disclosure: {
        ...policy.disclosure(report),
        sentData: CHAT_SENT_DATA,
        localRetention: CHAT_LOCAL_RETENTION,
      },
    };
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
      (!freshPolicy?.chatEnabled || this.chatTerms(freshPolicy, fresh).policyVersion !== publicPolicyVersion)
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
            this.historyNamespace(),
          );
        }),
    };
  }
  // GET lookup and publication never recover expired pending work. Mutations
  // still recover before admission; guardPending independently rejects expiry.
  private readView(access: Access, scanId: string) {
    const report = this.readReport(access.identity, scanId, HISTORY.busyMs);
    const head = this.runtime
      .readStore()
      .readSnapshot(access.identity.subject, scanId, this.historyNamespace());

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
      const terms =
        policy?.chatEnabled &&
        (this.namespace !== SOURCE_HISTORY_NAMESPACE || policy.provider === 'ModuleAPI')
          ? this.chatTerms(policy, report)
          : null;
      const costCeiling =
        terms && policy && policy.provider !== 'OpenRouter' ? chatCostCeilingMicros(policy) : undefined;

      return this.result(
        access,
        report,
        head,
        {
          ...reportBinding(report),
          epoch: head.epoch,
          revision: head.revision,
          enabled: !!terms,
          policyVersion: terms?.policyVersion ?? null,
          ...(this.requiresSavedConsent ? { requiresSavedConsent: true } : {}),
          disclosure: terms?.disclosure ?? null,
          ...(costCeiling === undefined ? {} : { requestCostCeilingMicros: costCeiling }),
          limits: { questionBytes: HISTORY.questionBytes, bodyBytes: HISTORY.bodyBytes },
          deliveryMode: 'completed-response',
          pending: !!head.pending,
          ...(report.profile
            ? {
                findingCount: report.findingCount,
                findingCounts: report.findingCounts,
                identifierCounts: report.identifierCounts,
                coverage: report.coverage,
              }
            : {}),
        },
        policy,
        undefined,
        {
          kind: 'context',
          publicPolicyVersion: this.requiresSavedConsent ? terms?.policyVersion : undefined,
        },
      );
    });
  }
  usage(request: BrowserRequest, scanId: string): HistoryResult {
    const access = this.access(request);

    return this.guard(access, () => {
      const { report, head } = this.readView(access, scanId);
      let usage: unknown;
      try {
        const snapshot = this.quotas.ledger().snapshot(access.identity.subject, scanId);
        const policy = resolveProviderRuntime(this.providerRuntime);
        usage = {
          available: true,
          ...snapshot,
          ...(policy && policy.provider !== 'OpenRouter'
            ? { monetaryLimit: snapshot.monetaryLimit ?? 'capped' }
            : {}),
        };
      } catch {
        usage = { available: false, admission: { status: 'unavailable' } };
      }

      return this.result(access, report, head, {
        ...reportBinding(report),
        ...(usage as Record<string, unknown>),
      });
    });
  }
  private expected(body: Record<string, unknown>) {
    if (
      !isId(body.epoch) ||
      !isId(body.mutationId) ||
      !Number.isSafeInteger(body.revision) ||
      (body.revision as number) < 0 ||
      typeof body.reportVersion !== 'string' ||
      !/^[a-f0-9]{64}$/.test(body.reportVersion)
    ) {
      return invalidHistoryRequest();
    }

    return { epoch: body.epoch, revision: body.revision as number, mutationId: body.mutationId };
  }
  decision(request: BrowserRequest, scanId: string, body: unknown): HistoryResult {
    const access = this.access(request, true);

    if (!exact(body, ['epoch', 'revision', 'mutationId', 'reportVersion', 'text', 'findingIds'])) {
      return invalidHistoryRequest();
    }

    const expected = this.expected(body),
      text = cleanText(body.text);

    if (
      !Array.isArray(body.findingIds) ||
      body.findingIds.length > HISTORY.citations ||
      new Set(body.findingIds).size !== body.findingIds.length ||
      body.findingIds.some((id) => typeof id !== 'string')
    ) {
      return invalidHistoryRequest();
    }

    const findingIds = body.findingIds as string[];

    return this.guard(access, () => {
      const report = this.readReport(access.identity, scanId, HISTORY.busyMs);

      if (body.reportVersion !== report.reportVersion) {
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
            entry.report.reportVersion === body.reportVersion &&
            hashValue(entry.sources.map((s) => s.finding.findingId)) === hashValue(findingIds),
          this.historyNamespace(),
        );

      if (duplicate) {
        return this.result(
          access,
          report,
          store.readSnapshot(access.identity.subject, scanId, this.historyNamespace()),
          duplicate,
        );
      }

      const sources = findingIds.map((id) => {
        const finding = report.findings.find((f) => f.findingId === id);

        if (!finding) {
          return invalidHistoryRequest();
        }

        const source = { ...reportBinding(report), finding };

        if (bytes(source) > HISTORY.citationBytes) {
          return invalidHistoryRequest();
        }

        return source;
      });

      if (!chatSourcesWithinBudget(sources)) {
        return invalidHistoryRequest();
      }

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
        this.historyNamespace(),
      );

      return this.result(access, report, head, historyProjection(head, reportBinding(report)));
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

    if (!exact(body, ['epoch', 'revision', 'mutationId', 'reportVersion', 'question', 'consent'])) {
      return invalidHistoryRequest();
    }

    const expected = this.expected(body),
      question = cleanQuestion(body.question);

    if (
      !exact(
        body.consent,
        this.requiresSavedConsent
          ? ['accepted', 'policyVersion', 'grantRevision']
          : ['accepted', 'policyVersion'],
      ) ||
      body.consent.accepted !== true
    ) {
      throw new ChatConsentRequired();
    }

    let grantRevision: string | undefined;

    if (this.requiresSavedConsent) {
      const revision = body.consent.grantRevision;

      if (typeof revision !== 'string' || revision.length !== 32 || /[^a-f0-9]/.test(revision)) {
        throw new ChatConsentRequired();
      }

      grantRevision = revision;
    }

    const report = this.guard(access, () => this.readReport(access.identity, scanId, HISTORY.busyMs));

    if (body.reportVersion !== report.reportVersion) {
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
      ? this.chatTerms(policy, report).policyVersion
      : chatPolicy(policy);

    if (body.consent.policyVersion !== policyVersion) {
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
    const admission = this.guard(access, () => {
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
        this.historyNamespace(),
      );

      if (duplicate) {
        return {
          replay: {
            ...this.result(
              access,
              report,
              lookup.readSnapshot(access.identity.subject, scanId, this.historyNamespace()),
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
      const head = store.readSnapshot(access.identity.subject, scanId, this.historyNamespace());

      if (head.epoch !== expected.epoch || head.revision !== expected.revision || head.pending) {
        return historyConflict();
      }

      return { store, head };
    });

    if (admission.replay) {
      return admission.replay;
    }

    const { store, head } = admission;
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
    let ledger: QuotaLedger | undefined, reservation: string | undefined, turnId: string | undefined;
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

      ledger = this.quotas.ledger();
      const selected = selectPreparedHistory(
        report,
        head,
        question,
        policy.findings,
        ledger.policy.requestInput,
        policy.prepareChat,
        policy.provider !== 'OpenRouter' ? 3 : HISTORY.citations,
      );
      const key = hashValue([
        access.identity.subject,
        access.session,
        store.incarnation,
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
        selected.context.omission.selectedFindingIds,
      ]);
      const context = this.guard(access, () => {
        this.currentChat(access, report, policy, controller.signal, consent);
        const fresh = store.readSnapshot(access.identity.subject, scanId, this.historyNamespace());

        if (fresh.epoch !== head.epoch || fresh.revision !== head.revision) {
          return historyConflict();
        }

        return this.cache.get(key, selected.context);
      });
      // Cache verifies identical authoritative context; dispatch the exact winning
      // prepared object, never serialize the cache into a second request.
      const prepared = selected.prepared;

      if (prepared.reserve.input > ledger.policy.requestInput) {
        throw new ConflictException({ errorCode: 'LLM_CONTEXT_LIMIT' });
      }

      prepared.checkAdapter?.();
      turnId = randomUUID();
      const id = turnId;
      const pending = this.guard(access, () => {
        this.currentChat(access, report, policy, controller.signal, consent);

        return store.begin(
          access.identity.subject,
          scanId,
          expected.epoch,
          expected.revision,
          {
            id,
            mutationId: expected.mutationId,
            state: 'pending',
            question,
            report: reportBinding(report),
            createdAt: Date.now(),
            inputHash,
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
          this.historyNamespace(),
        );
      });
      const boundLedger = ledger;
      reservation = this.guard(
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
            this.historyNamespace(),
          );
          store.associate(
            access.identity.subject,
            scanId,
            pending.epoch,
            pending.revision,
            id,
            reservation,
            this.historyNamespace(),
          );

          return reservation;
        },
        ledger.policy.busyMs,
      );
      const boundReservation = reservation;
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
                  const p = current.pending!;

                  if (
                    p.sessionId !== access.session.sessionId ||
                    p.generation !== access.session.generation ||
                    p.accessIncarnation !== access.session.accessIncarnation ||
                    p.requestHash !== prepared.hash ||
                    p.reservation !== boundReservation ||
                    p.policyVersion !== policyVersion
                  ) {
                    return historyConflict();
                  }

                  boundLedger.withBusyTimeout(
                    Math.min(HISTORY.busyMs, boundLedger.policy.busyMs),
                    dispatchAndSend,
                  );
                },
                this.historyNamespace(),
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
            this.historyNamespace(),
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
          ...(report.profile
            ? {
                findingCount: report.findingCount,
                findingCounts: report.findingCounts,
                identifierCounts: report.identifierCounts,
                coverage: report.coverage,
                contextSelection: context.omission,
              }
            : {}),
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
          const id = turnId,
            attempt = admitted;
          const failed = this.guard(access, () => {
            this.currentChat(access, report, policy, controller.signal, consent);

            return store.guardPending(
              access.identity.subject,
              scanId,
              attempt.epoch,
              attempt.revision,
              id,
              (current) => {
                const p = current.pending!;

                if (
                  p.sessionId !== access.session.sessionId ||
                  p.generation !== access.session.generation ||
                  p.accessIncarnation !== access.session.accessIncarnation ||
                  p.requestHash !== attempt.requestHash ||
                  p.reservation !== attempt.reservation ||
                  p.policyVersion !== policyVersion
                ) {
                  return historyConflict();
                }

                if (
                  !store.fail(
                    access.identity.subject,
                    scanId,
                    attempt.epoch,
                    id,
                    'failed',
                    this.historyNamespace(),
                  )
                ) {
                  return historyConflict();
                }

                const failed = store.readSnapshot(access.identity.subject, scanId, this.historyNamespace());

                return verifiedFailedHead(failed, attempt, id, expected, inputHash);
              },
              this.historyNamespace(),
            );
          });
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
            this.historyNamespace(),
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
