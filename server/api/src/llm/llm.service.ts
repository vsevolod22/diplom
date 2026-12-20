import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Inject,
  Injectable,
  Optional,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AuthStore, REPORT_PREFERENCES_REVISION, type SessionSnapshot } from '../auth/auth.store.js';
import { tokenFrom } from '../auth/auth.controller.js';
import { HistoryService } from './history.service.js';
import { HistoryRuntime } from './history-runtime.js';
import { TranslationService } from './translation.service.js';
import { SOURCE_HISTORY_NAMESPACE, historyUnavailable } from './history-contract.js';
import type { Identity } from '../security/identity.js';
import { PUBLIC_LLM_REPORTS, ReportReader, type ReportContext } from './report-context.js';
import { CEILINGS, policyFromEnvironment, publicFreePolicy, type LlmPolicy } from './policy.js';
import { productionProvider, configError, type LlmProvider } from './openrouter-provider.js';
import { openRouterTransportForPolicy } from './openrouter-transport.js';
import { exact, validateReply } from './response.js';
import { LlmQuotaRuntime } from './quota-runtime.js';
import { quotaUnavailable } from './quota-policy.js';
import {
  BROWSER_SCAN_LOCAL_ORIGIN,
  browserIdentity,
  type BrowserRequest,
  type BrowserScanLocalOrigin,
} from './browser-identity.js';
import type { SummaryPublication } from './summary-result-cache.js';
import { SUMMARY_STORAGE } from './summary-record.js';
import { selectSummaryReport, selectPreparedSummary } from './summary-context.js';
import { requirePublicSummaryReport, supportsPublicSummary } from './summary-report-support.js';
import type { QuotaLedger } from './quota-ledger.js';
import {
  publicCredentialStatus,
  publicReadiness,
  openAiReadiness,
  moduleApiReadiness,
} from './public-readiness.js';
import {
  OpenAiRuntimeResolver,
  ModuleApiRuntimeResolver,
  PaidProviderAdmission,
  PROVIDER_RUNTIME_OPTIONS,
  openRouterRuntime,
  resolveProviderRuntime,
  type ProviderRuntimeOptions,
} from './provider-runtime.js';
import type { ProviderRuntimeSnapshot, RuntimeAttempt } from './provider-runtime-contract.js';
import type { SummaryResponse } from './summary-result-cache.js';
import { PUBLIC_OPENROUTER_KEY_FILE } from './public-key-file.js';
import { abortDiagnostic, diagnose, diagnostic, stoppedDiagnostic } from './provider-diagnostic.js';
import { markGitHubAttemptUsage } from './github-attempt-usage.js';
import {
  GITHUB_FULL_SUMMARY_SELECTOR,
  githubFullSummaryConsentVersion,
  githubSummaryConsentVersion,
} from './github-summary-context.js';

@Injectable()
export class LlmRuntime {
  private readonly openAi: OpenAiRuntimeResolver;
  private readonly moduleApi: ModuleApiRuntimeResolver;
  constructor(
    @Optional() @Inject(PUBLIC_LLM_REPORTS) private readonly publicReports = false,
    @Optional() @Inject(PROVIDER_RUNTIME_OPTIONS) options?: ProviderRuntimeOptions,
  ) {
    const admission = new PaidProviderAdmission();
    this.openAi = new OpenAiRuntimeResolver(options, admission);
    this.moduleApi = new ModuleApiRuntimeResolver(options, admission);
  }
  resolve(): ProviderRuntimeSnapshot | null {
    const selected = this.publicReports ? this.openAi.selected() : 'openrouter';

    if (selected === null) {
      return null;
    }

    if (selected === 'openai') {
      return this.openAi.inspect().runtime;
    }

    if (selected === 'moduleapi') {
      return this.moduleApi.inspect().runtime;
    }

    const policy = this.policy();

    return policy ? openRouterRuntime(policy, () => this.provider()) : null;
  }
  openAiReadiness(quotaAvailable: boolean, historyAvailable: boolean) {
    return this.publicReports && this.openAi.selected() === 'openai'
      ? openAiReadiness(this.openAi, quotaAvailable, historyAvailable)
      : null;
  }
  moduleApiReadiness(quotaAvailable: boolean, historyAvailable: boolean) {
    return this.publicReports && this.moduleApi.selected() === 'moduleapi'
      ? moduleApiReadiness(this.moduleApi, quotaAvailable, historyAvailable)
      : null;
  }
  policy(env: NodeJS.ProcessEnv = process.env): LlmPolicy | null {
    const policy = policyFromEnvironment(env);

    if (
      !this.publicReports &&
      policy &&
      (policy.timeoutMs > CEILINGS.timeoutMs || policy.outputTokens > CEILINGS.outputTokens)
    ) {
      return null;
    }

    return this.publicReports && !publicFreePolicy(policy) ? null : policy;
  }
  provider(env: NodeJS.ProcessEnv = process.env): LlmProvider {
    if (
      this.publicReports &&
      (env.OPENROUTER_API_KEY_FILE !== PUBLIC_OPENROUTER_KEY_FILE || env.OPENROUTER_API_KEY !== undefined)
    ) {
      throw configError();
    }

    if (this.publicReports) {
      const policy = this.policy(env);

      if (!policy) {
        throw configError();
      }

      return productionProvider(env, openRouterTransportForPolicy(policy));
    }

    return productionProvider(env);
  }
  credentialStatus() {
    return publicCredentialStatus();
  }
}
type SummaryAccess = {
  request: BrowserRequest;
  identity: Identity;
  session: SessionSnapshot;
  sourceFindingId?: string;
};
type SummaryIntent = 'automatic' | 'explicit';
type GitHubLunaContext = {
  scanId: string;
  findingId: string;
  reportVersion: string;
  policyVersion: string | null;
  estimateMicros: number | null;
  remainingMicros: number | null;
  admission: 'unavailable' | 'fits' | 'insufficient' | 'policy_fault' | 'already-sent';
  explanation: string[] | null;
  citations?: string[][] | null;
  findingCount?: number | null;
  selection?: { totalFindings: number; selectedFindings: number; omittedFindings: number } | null;
};
const GITHUB_LUNA_LIFETIME_LIMIT = 5_000_000;
const selectionCounts = (selection: ReportContext['contextSelection']) =>
  selection === undefined
    ? null
    : {
        totalFindings: selection.totalFindings,
        selectedFindings: selection.selectedFindings,
        omittedFindings: selection.omittedFindings,
      };

function isLuna(policy: ProviderRuntimeSnapshot | null): policy is ProviderRuntimeSnapshot {
  return (
    !!policy &&
    'provider' in policy.summaryPolicy &&
    policy.summaryPolicy.provider === 'ModuleAPI' &&
    policy.summaryPolicy.policy.model === 'gpt-6-luna'
  );
}

@Injectable()
export class LlmService {
  private readonly active = new Set<string>();
  private historyService?: HistoryService;
  private sourceHistoryService?: HistoryService;
  private translationService?: TranslationService;
  constructor(
    @Inject(ReportReader) private readonly reports: ReportReader,
    @Inject(LlmRuntime) private readonly runtime: LlmRuntime,
    @Inject(LlmQuotaRuntime) private readonly quotas: LlmQuotaRuntime,
    @Optional() @Inject(AuthStore) private readonly auth?: AuthStore,
    @Optional()
    @Inject(BROWSER_SCAN_LOCAL_ORIGIN)
    private readonly localOrigin: BrowserScanLocalOrigin = 'http://127.0.0.1:8080',
    @Optional() @Inject(HistoryRuntime) private readonly historyRuntime = new HistoryRuntime(),
  ) {}
  history(): HistoryService {
    if (!this.auth) {
      return historyUnavailable();
    }

    return (this.historyService ??= new HistoryService(
      this.auth,
      this.reports,
      this.runtime,
      this.quotas,
      (owner) => this.acquire(owner),
      this.localOrigin,
      this.historyRuntime,
    ));
  }
  githubHistory(): HistoryService {
    if (!this.auth) {
      return historyUnavailable();
    }

    return (this.sourceHistoryService ??= new HistoryService(
      this.auth,
      this.reports,
      this.runtime,
      this.quotas,
      (owner) => this.acquire(owner),
      this.localOrigin,
      this.historyRuntime,
      SOURCE_HISTORY_NAMESPACE,
    ));
  }
  translation(): TranslationService {
    if (!this.auth || this.localOrigin !== 'http://127.0.0.1:8081') {
      throw new NotFoundException({ errorCode: 'SCAN_NOT_FOUND' });
    }

    return (this.translationService ??= new TranslationService(
      this.auth,
      this.reports,
      this.runtime,
      this.quotas,
      (owner) => this.acquire(owner),
      this.localOrigin,
    ));
  }
  onModuleDestroy() {
    this.historyService?.close();
    this.sourceHistoryService?.close();
    this.historyRuntime.close();
  }
  // Retained controller seam: this selects the public durable path, not a RAM cache.
  summaryCacheEnabled() {
    return this.localOrigin === 'http://127.0.0.1:8081' && !!this.auth;
  }
  private summaryAccess(request: BrowserRequest, sourceFindingId?: string): SummaryAccess {
    if (!this.summaryCacheEnabled()) {
      throw new NotFoundException({ errorCode: 'SCAN_NOT_FOUND' });
    }

    const identity = browserIdentity(this.auth!, request, false, this.localOrigin);
    const session = this.auth!.sessionForToken(tokenFrom(request) ?? '');

    if (!session || session.subject !== identity.subject) {
      throw new ServiceUnavailableException({ errorCode: 'AUTH_UNAVAILABLE' });
    }

    return {
      request,
      session,
      identity: { ...identity, scope: [...identity.scope, 'scan:read'] },
      sourceFindingId,
    };
  }
  private summaryIdentity(access: SummaryAccess, mutation = false): Identity {
    const identity = browserIdentity(this.auth!, access.request, mutation, this.localOrigin);

    if (identity.subject !== access.identity.subject) {
      throw new ForbiddenException({ errorCode: 'SCAN_ACCESS_DENIED' });
    }

    return { ...identity, scope: [...identity.scope, 'scan:read'] };
  }
  private withSummary<T>(
    access: SummaryAccess,
    scanId: string,
    action: (report: ReportContext, policy: ProviderRuntimeSnapshot | null) => T,
  ): T {
    return this.auth!.guardSession(
      access.session,
      () => {
        const identity = this.summaryIdentity(access);

        // Owner lookup and full current report precede policy disclosure or stored output access.
        return this.reports.withSummaryReport(
          identity,
          scanId,
          (report) => action(report, resolveProviderRuntime(this.runtime)),
          access.sourceFindingId,
        );
      },
      SUMMARY_STORAGE.busyMs,
    );
  }
  private readSummaryReport(access: SummaryAccess, identity: Identity, scanId: string): ReportContext {
    return access.sourceFindingId === undefined
      ? this.reports.read(identity, scanId, SUMMARY_STORAGE.busyMs)
      : this.reports.readGitHubSummary(identity, scanId, access.sourceFindingId);
  }
  private requireSummaryPreference(access: SummaryAccess, intent?: SummaryIntent) {
    if (intent !== 'automatic') {
      return;
    }

    // Called only under the auth writer fence, using the cookie-bound session.
    const preferences = this.auth!.getReportPreferences(access.session);

    if (preferences.autoSummary !== true || preferences.revision !== REPORT_PREFERENCES_REVISION) {
      throw new ForbiddenException({ errorCode: 'LLM_CONSENT_REQUIRED' });
    }
  }
  private currentSummary(
    report: ReportContext,
    policy: ProviderRuntimeSnapshot,
    fresh: ReportContext,
    current: ProviderRuntimeSnapshot | null,
    signal?: AbortSignal,
  ) {
    if (signal?.aborted) {
      throw new ConflictException({ errorCode: 'LLM_REQUEST_ABORTED' });
    }

    if (
      fresh.reportVersion !== report.reportVersion ||
      fresh.digest !== report.digest ||
      fresh.platform !== report.platform
    ) {
      throw new ConflictException({ errorCode: 'LLM_STALE_REPORT' });
    }

    if (current?.version !== policy.version) {
      throw new ConflictException({ errorCode: 'LLM_STALE_POLICY' });
    }

    if (!current?.durableSummary || current.provider !== policy.provider) {
      throw configError();
    }
  }
  private assertSummaryDeadline(expiresAt?: number): void {
    // Synchronous SQLite work can cross expiry before the timer gets a turn.
    if (expiresAt !== undefined && Date.now() >= expiresAt) {
      throw diagnose(
        new ServiceUnavailableException({ errorCode: 'LLM_REQUEST_ABORTED' }),
        'deadline',
        'timeout',
      );
    }
  }
  private summaryPublication(
    access: SummaryAccess,
    report: ReportContext,
    policy: ProviderRuntimeSnapshot,
    value: SummaryPublication['value'],
    signal?: AbortSignal,
    expiresAt?: number,
    intent?: SummaryIntent,
  ): SummaryPublication {
    this.assertSummaryDeadline(expiresAt);
    const body = JSON.stringify(value);

    return {
      value: JSON.parse(body) as SummaryPublication['value'],
      write: (action) =>
        this.withSummary(access, report.scanId, (fresh, current) => {
          this.currentSummary(report, policy, fresh, current, signal);
          // Re-read and validate at the final fence too: a replaced DB, corrupt row or
          // intervening summary replacement cannot publish a previously loaded copy.
          const stored = this.historyRuntime
            .summaryStore()
            .readSummary(access.identity.subject, fresh, policy.summaryPolicy);

          if (!stored || JSON.stringify(stored) !== body) {
            return historyUnavailable();
          }

          // The durable re-read/validation can itself cross expiry. Keep the original
          // generation deadline through publication, independent of timer cleanup.
          this.requireSummaryPreference(access, intent);
          this.assertSummaryDeadline(expiresAt);
          action();
        }),
    };
  }
  readSummary(request: BrowserRequest, scanId: string): SummaryPublication {
    const access = this.summaryAccess(request);

    return this.withSummary(access, scanId, (report, policy) => {
      const store = this.historyRuntime.summaryStore();

      if (!policy?.durableSummary) {
        throw configError();
      }

      const value = store.readSummary(access.identity.subject, report, policy.summaryPolicy);

      // Only absence of a matching record in a healthy, migrated store is missing.
      if (!value) {
        throw new NotFoundException({ errorCode: 'LLM_SUMMARY_MISSING' });
      }

      return this.summaryPublication(access, report, policy, value);
    });
  }
  githubLunaContext(
    request: BrowserRequest,
    scanId: string,
    findingId: string,
    write: (context: GitHubLunaContext) => void,
  ): void {
    const access = this.summaryAccess(request, findingId);
    this.withSummary(access, scanId, (report, policy) => {
      const base = { scanId, findingId, reportVersion: report.reportVersion };
      const fullReport = findingId === GITHUB_FULL_SUMMARY_SELECTOR;
      const counts = fullReport ? { findingCount: report.findingCount, selection: null } : {};

      if (!isLuna(policy) || !policy.durableSummary) {
        write({
          ...base,
          policyVersion: null,
          estimateMicros: null,
          remainingMicros: null,
          admission: 'unavailable',
          explanation: null,
          ...counts,
        });

        return;
      }

      const stored = this.historyRuntime
        .summaryStore()
        .readSummary(access.identity.subject, report, policy.summaryPolicy);
      const policyVersion = fullReport
        ? githubFullSummaryConsentVersion(policy.version)
        : githubSummaryConsentVersion(policy.version);
      const citations = stored?.hypotheses.map((item) => item.citations) ?? null;
      const ledger = this.quotas.ledger();
      let prepared, selection;
      try {
        const selected = selectPreparedSummary(
          report,
          policy.findings,
          ledger.policy.requestInput,
          policy.prepareSummary,
        );
        prepared = selected.prepared;
        selection = selectionCounts(selected.report.contextSelection);
      } catch {
        // The full source report can exceed the fixed context budget even after
        // mandatory-first selection. Do not advertise a send that cannot be prepared.
        write({
          ...base,
          policyVersion,
          estimateMicros: null,
          remainingMicros: null,
          admission: 'unavailable',
          explanation: stored?.hypotheses.map((item) => item.text) ?? null,
          ...(fullReport
            ? {
                findingCount: report.findingCount,
                selection: selectionCounts(stored?.contextSelection) ?? null,
                citations,
              }
            : {}),
        });

        return;
      }
      const storedCounts = selectionCounts(stored?.contextSelection);
      const binding = {
        subject: access.identity.subject,
        scanId,
        reportVersion: report.reportVersion,
        policyVersion: policy.providerPolicyVersion,
        requestHash: prepared.hash,
      };
      const snapshot = prepared.snapshot(ledger, binding);
      const alreadySent = !stored && prepared.alreadySent?.(ledger, binding);
      const admission =
        snapshot.lifetimeBudget?.limitMicros === GITHUB_LUNA_LIFETIME_LIMIT
          ? alreadySent
            ? 'already-sent'
            : snapshot.admission.status
          : 'unavailable';
      write({
        ...base,
        policyVersion,
        estimateMicros: prepared.reserve.costMicros,
        remainingMicros: snapshot.lifetimeBudget?.remainingMicros ?? null,
        admission,
        explanation: stored?.hypotheses.map((item) => item.text) ?? null,
        ...(fullReport
          ? { citations, findingCount: report.findingCount, selection: storedCounts ?? selection ?? null }
          : {}),
      });
    });
  }
  async summaryForBrowser(
    request: BrowserRequest,
    scanId: string,
    body: unknown,
    signal: AbortSignal,
    sourceFindingId?: string,
  ): Promise<SummaryPublication> {
    let newLunaEstimate: boolean | undefined;
    const lunaFailure = (error: unknown) => {
      const failure =
        error instanceof HttpException
          ? error
          : new ServiceUnavailableException({ errorCode: 'LLM_UNAVAILABLE' });

      if (newLunaEstimate !== undefined) {
        diagnose(failure, 'publication', 'rejected');
      }

      // Earlier generation errors already carry the real state. A saved replay
      // has no new estimate, while a fresh stored result has a durable one.
      markGitHubAttemptUsage(failure, newLunaEstimate === true, newLunaEstimate === true);

      return failure;
    };
    try {
      const access = this.summaryAccess(request, sourceFindingId);
      const result = await this.generatePublicSummary(access, scanId, body, signal);

      if (sourceFindingId !== undefined) {
        newLunaEstimate = result.expiresAt !== undefined;
      }

      const publication = this.summaryPublication(
        access,
        result.report,
        result.policy,
        result.value,
        signal,
        result.expiresAt,
        result.intent,
      );

      if (sourceFindingId === undefined) {
        return publication;
      }

      return {
        ...publication,
        write(action) {
          try {
            publication.write(action);
          } catch (error) {
            throw lunaFailure(error);
          }
        },
      };
    } catch (error) {
      if (sourceFindingId === undefined) {
        throw error;
      }

      throw lunaFailure(error);
    }
  }
  private async generatePublicSummary(
    access: SummaryAccess,
    scanId: string,
    body: unknown,
    signal: AbortSignal,
  ) {
    const { report, intent, consent } = this.auth!.guardSession(
      access.session,
      () => {
        const identity = this.summaryIdentity(access, true);
        const report = this.readSummaryReport(access, identity, scanId);

        // Unmarked public POSTs are ambiguous: an already-open tab could be auto-sending.
        // The separate standalone route still accepts its original two-field envelope.
        if (
          !exact(body, ['reportVersion', 'consent', 'intent']) ||
          (body.intent !== 'automatic' && body.intent !== 'explicit')
        ) {
          throw new BadRequestException({ errorCode: 'LLM_INVALID_REQUEST' });
        }

        if (access.sourceFindingId !== undefined && body.intent !== 'explicit') {
          throw new ForbiddenException({ errorCode: 'LLM_CONSENT_REQUIRED' });
        }

        if (!exact(body.consent, ['accepted', 'policyVersion']) || body.consent.accepted !== true) {
          throw new ForbiddenException({ errorCode: 'LLM_CONSENT_REQUIRED' });
        }

        if (body.reportVersion !== report.reportVersion) {
          throw new ConflictException({ errorCode: 'LLM_STALE_REPORT' });
        }

        requirePublicSummaryReport(report);
        const intent: SummaryIntent = body.intent;
        this.requireSummaryPreference(access, intent);

        return { report, intent, consent: body.consent };
      },
      SUMMARY_STORAGE.busyMs,
    );
    const policy = resolveProviderRuntime(this.runtime);

    if (!policy?.durableSummary) {
      throw configError();
    }

    const source = access.sourceFindingId !== undefined;

    if (source && !isLuna(policy)) {
      throw configError();
    }

    const fullReport = access.sourceFindingId === GITHUB_FULL_SUMMARY_SELECTOR;
    const consentVersion = source
      ? fullReport
        ? githubFullSummaryConsentVersion(policy.version)
        : githubSummaryConsentVersion(policy.version)
      : policy.version;

    if (consent.policyVersion !== consentVersion) {
      throw new ConflictException({ errorCode: 'LLM_STALE_POLICY' });
    }

    if (!report.findings.length) {
      throw new ConflictException({ errorCode: 'LLM_NO_EVIDENCE' });
    }

    if (source) {
      const stored = this.withSummary(access, scanId, (fresh, current) => {
        this.currentSummary(report, policy, fresh, current, signal);

        return this.historyRuntime
          .summaryStore()
          .readSummary(access.identity.subject, fresh, policy.summaryPolicy);
      });

      if (stored) {
        return { value: stored, report, policy, expiresAt: undefined, intent };
      }
    }

    const release = this.acquire(access.identity.subject),
      controller = new AbortController();
    const withCurrent = <T>(action: (fresh: ReportContext) => T): T =>
      this.withSummary(access, scanId, (fresh, current) => {
        this.currentSummary(report, policy, fresh, current, controller.signal);
        this.requireSummaryPreference(access, intent);

        return action(fresh);
      });
    const abort = () => abortDiagnostic(controller, 'caller_abort');
    signal.addEventListener('abort', abort, { once: true });

    if (signal.aborted) {
      abort();
    }

    const expiresAt = Date.now() + policy.timeoutMs;
    const deadline = setTimeout(() => abortDiagnostic(controller, 'deadline'), policy.timeoutMs);
    let attempt: RuntimeAttempt<SummaryResponse> | undefined;
    let releaseStorage: (() => void) | undefined;
    let dispatched = false,
      observed = false,
      settled = false,
      validated = false;
    const stop = () => {
      const error = new ServiceUnavailableException({ errorCode: 'LLM_REQUEST_ABORTED' });
      stoppedDiagnostic(controller.signal, error);

      return error;
    };
    let rejectStopped!: (error: unknown) => void;
    const stopped = new Promise<never>((_, reject) => {
      rejectStopped = reject;
    });
    const onStopped = () => rejectStopped(stop());

    if (controller.signal.aborted) {
      onStopped();
    } else {
      controller.signal.addEventListener('abort', onStopped, { once: true });
    }

    void stopped.catch(() => {});
    try {
      const { store, storageReservation } = withCurrent(() => {
        this.assertSummaryDeadline(expiresAt);
        const store = this.historyRuntime.summaryStore();
        const storageReservation = store.reserveSummary(
          access.identity.subject,
          scanId,
          expiresAt,
          access.sourceFindingId,
        );
        releaseStorage = () =>
          store.releaseSummary(access.identity.subject, scanId, storageReservation, access.sourceFindingId);

        return { store, storageReservation };
      });
      const ledger = this.quotas.ledger();

      if (source && ledger.policy.lifetimeUserCostMicros !== GITHUB_LUNA_LIFETIME_LIMIT) {
        throw quotaUnavailable();
      }

      const selected = selectPreparedSummary(
        report,
        policy.findings,
        ledger.policy.requestInput,
        policy.prepareSummary,
      );
      let prepared = selected.prepared;
      let result: SummaryResponse;
      for (let index = 0; ; index++) {
        withCurrent(() => {
          this.assertSummaryDeadline(expiresAt);
          store.guardSummaryReservation(
            access.identity.subject,
            scanId,
            storageReservation,
            () => {
              ledger.withBusyTimeout(Math.min(SUMMARY_STORAGE.busyMs, ledger.policy.busyMs), () => {
                this.assertSummaryDeadline(expiresAt);
                attempt = prepared.reserveAttempt(ledger, {
                  subject: access.identity.subject,
                  scanId,
                  reportVersion: report.reportVersion,
                  policyVersion: policy.providerPolicyVersion,
                  requestHash: prepared.hash,
                });
              });
            },
            access.sourceFindingId,
          );
        });

        if (!attempt) {
          throw quotaUnavailable();
        }

        // Reservation/guard COMMIT and busy-timeout restoration can cross expiry.
        this.assertSummaryDeadline(expiresAt);
        const boundAttempt = attempt;
        dispatched = false;
        observed = false;
        settled = false;
        let rejected = false;
        const operation = Promise.resolve()
          .then(() =>
            boundAttempt.generate(
              controller.signal,
              (dispatchAndSend) =>
                withCurrent(() => {
                  this.assertSummaryDeadline(expiresAt);
                  store.guardSummaryReservation(
                    access.identity.subject,
                    scanId,
                    storageReservation,
                    () =>
                      ledger.withBusyTimeout(Math.min(SUMMARY_STORAGE.busyMs, ledger.policy.busyMs), () => {
                        this.assertSummaryDeadline(expiresAt);

                        if (controller.signal.aborted) {
                          throw stop();
                        }

                        dispatchAndSend();
                      }),
                    access.sourceFindingId,
                  );
                }),
              () => {
                observed = true;
              },
              () => {
                // The enclosing fence already holds the report writer lock. Re-read
                // under that lock; opening another withSummaryReport would self-block.
                this.auth!.guardSession(
                  access.session,
                  () => {
                    const identity = this.summaryIdentity(access);
                    const fresh = this.readSummaryReport(access, identity, scanId);
                    this.currentSummary(
                      report,
                      policy,
                      fresh,
                      resolveProviderRuntime(this.runtime),
                      controller.signal,
                    );
                    this.requireSummaryPreference(access, intent);
                    this.assertSummaryDeadline(expiresAt);
                    store.guardSummaryReservation(
                      access.identity.subject,
                      scanId,
                      storageReservation,
                      () => {},
                      access.sourceFindingId,
                    );
                  },
                  SUMMARY_STORAGE.busyMs,
                );
                // All nested safety checks, COMMITs and timeout restorations must
                // finish before the final check. Quota can still compensate this
                // fresh dispatch if we throw here; after return it enters send.
                this.assertSummaryDeadline(expiresAt);

                if (controller.signal.aborted) {
                  throw stop();
                }

                dispatched = true;
              },
            ),
          )
          .then(
            (value) => {
              settled = true;

              return value;
            },
            (error) => {
              settled = true;
              rejected = true;
              throw error;
            },
          );
        try {
          result = await Promise.race([operation, stopped]);

          if (!observed) {
            throw quotaUnavailable();
          }

          validated = true;
          break;
        } catch (error) {
          const detail = diagnostic(error);

          if (
            source ||
            index !== 0 ||
            policy.provider !== 'ModuleAPI' ||
            !policy.prepareSummaryCorrection ||
            !rejected ||
            !settled ||
            !observed ||
            detail?.phase !== 'content' ||
            detail.reason !== 'invalid_json'
          ) {
            throw error;
          }

          // Never turn an abort/deadline race into a second paid request. Correction
          // preserves the exact selection and the original storage token/deadline.
          withCurrent(() => {
            this.assertSummaryDeadline(expiresAt);
            store.guardSummaryReservation(access.identity.subject, scanId, storageReservation, () => {});
          });
          attempt = undefined;
          try {
            boundAttempt.release();
          } catch {
            /* Settled charges cannot be refunded by release. */
          }
          prepared = policy.prepareSummaryCorrection(selected.report);
        }
      }
      withCurrent(() => {});
      const selection = selected.report.contextSelection;
      const value: SummaryResponse = fullReport
        ? {
            ...result,
            sourceSelection: 'all',
            findingCount: report.findingCount,
            coverage: report.coverage,
            ...(selection ? { contextSelection: selection } : {}),
          }
        : selection
          ? {
              ...result,
              findingCount: report.findingCount,
              identifierCounts: report.identifierCounts,
              findingCounts: report.findingCounts,
              coverage: report.coverage,
              contextSelection: selection,
            }
          : result;

      if (Buffer.byteLength(JSON.stringify(value)) > policy.responseBytes) {
        throw new ServiceUnavailableException({ errorCode: 'LLM_RESPONSE_LIMIT' });
      }

      const stored = withCurrent((fresh) => {
        // Owner admission, deadline and auth/report fences stay held through the
        // token-bound FULL commit. HTTP publication follows a fresh durable read.
        return store.writeSummary(
          access.identity.subject,
          fresh,
          policy.summaryPolicy,
          JSON.parse(JSON.stringify(value)) as unknown,
          storageReservation,
        );
      });
      // Commit/compaction may have finished after expiry while blocking timers.
      // Reject this operation only; its committed result remains available to GET.
      this.assertSummaryDeadline(expiresAt);

      return { value: stored, report, policy, expiresAt, intent };
    } catch (error) {
      const failure =
        error instanceof HttpException
          ? error
          : new ServiceUnavailableException({ errorCode: 'LLM_PROVIDER_UNAVAILABLE' });

      if (source) {
        markGitHubAttemptUsage(failure, dispatched, observed);

        if (validated) {
          diagnose(failure, 'publication', 'rejected');
        }
      }

      throw failure;
    } finally {
      // A conclusively settled, usage-observed operation no longer needs capacity,
      // even on rejection. UNKNOWN/in-flight work retains its hold; no quota refund.
      if (!dispatched || (settled && observed)) {
        try {
          releaseStorage?.();
        } catch {
          /* Leave the hold for explicit expiry acquisition. */
        }
      }

      try {
        attempt?.release();
      } catch {
        /* Never infer a refund for a dispatched/unknown attempt. */
      }
      clearTimeout(deadline);
      signal.removeEventListener('abort', abort);
      controller.signal.removeEventListener('abort', onStopped);
      controller.abort();
      release();
    }
  }
  private acquire(owner: string): () => void {
    if (this.active.size >= 8 || this.active.has(owner)) {
      throw new HttpException({ errorCode: 'LLM_CAPACITY' }, 429);
    }

    this.active.add(owner);

    return () => {
      this.active.delete(owner);
    };
  }
  context(identity: Identity, scanId: string) {
    const report = this.reports.read(identity, scanId);
    const supported = this.localOrigin !== 'http://127.0.0.1:8081' || supportsPublicSummary(report);
    const policy = supported ? resolveProviderRuntime(this.runtime) : null;

    return {
      scanId: report.scanId,
      digest: report.digest,
      platform: report.platform,
      reportVersion: report.reportVersion,
      policyVersion: policy?.version ?? null,
      disclosure: policy ? policy.disclosure(report) : null,
      enabled: policy !== null,
      ...(!supported ? { unavailableReason: 'LLM_SUMMARY_UNSUPPORTED_REPORT' as const } : {}),
      ...(this.summaryCacheEnabled() ? { summaryResultRead: supported } : {}),
      ...(report.profile
        ? {
            findingCount: report.findingCount,
            findingCounts: report.findingCounts,
            identifierCounts: report.identifierCounts,
            coverage: report.coverage,
          }
        : {}),
    };
  }
  readiness(identity: Identity, scanId: string) {
    // Owner/report binding precedes even non-secret setup metadata. This route does
    // not need a history head, read a key, grant consent or contact the provider.
    const report = this.reports.read(identity, scanId);

    if (this.localOrigin === 'http://127.0.0.1:8081') {
      requirePublicSummaryReport(report);
    } else if (!report.profile) {
      throw new NotFoundException();
    }

    let quotaAvailable = false,
      historyAvailable = false;
    try {
      this.quotas.ledger().snapshot(identity.subject, scanId);
      quotaAvailable = true;
    } catch {
      /* No raw store diagnostics. */
    }
    try {
      this.history().runtime.assertHealthy();

      if (this.summaryCacheEnabled()) {
        this.historyRuntime.summaryStore().requireSummaryReservationSchema();
      }

      historyAvailable = true;
    } catch {
      /* Never initialize or migrate missing stores. */
    }

    return {
      scanId: report.scanId,
      digest: report.digest,
      platform: report.platform,
      reportVersion: report.reportVersion,
      ...(this.runtime.moduleApiReadiness?.(quotaAvailable, historyAvailable) ??
        this.runtime.openAiReadiness?.(quotaAvailable, historyAvailable) ??
        publicReadiness(
          resolveProviderRuntime(this.runtime)?.provider === 'OpenRouter' ? this.runtime.policy() : null,
          this.runtime.credentialStatus(),
          quotaAvailable,
          historyAvailable,
        )),
    };
  }
  sourceReadiness(request: BrowserRequest, scanId: string) {
    const access = this.summaryAccess(request, GITHUB_FULL_SUMMARY_SELECTOR);

    return this.withSummary(access, scanId, (report) => {
      let quotaAvailable = false,
        historyAvailable = false;
      try {
        this.quotas.ledger().snapshot(access.identity.subject, scanId);
        quotaAvailable = true;
      } catch {
        /* No raw store diagnostics. */
      }
      try {
        this.historyRuntime.assertHealthy();

        if (this.summaryCacheEnabled()) {
          this.historyRuntime.summaryStore().requireSummaryReservationSchema();
        }

        historyAvailable = true;
      } catch {
        /* Never initialize or migrate missing stores. */
      }

      return {
        scanId: report.scanId,
        digest: report.digest,
        platform: report.platform,
        reportVersion: report.reportVersion,
        ...(this.runtime.moduleApiReadiness?.(quotaAvailable, historyAvailable) ??
          this.runtime.openAiReadiness?.(quotaAvailable, historyAvailable) ??
          publicReadiness(
            resolveProviderRuntime(this.runtime)?.provider === 'OpenRouter' ? this.runtime.policy() : null,
            this.runtime.credentialStatus(),
            quotaAvailable,
            historyAvailable,
          )),
      };
    });
  }
  usage(identity: Identity, scanId: string) {
    const report = this.reports.read(identity, scanId);
    const binding = {
      scanId: report.scanId,
      digest: report.digest,
      platform: report.platform,
      reportVersion: report.reportVersion,
    };
    const policy = resolveProviderRuntime(this.runtime);
    const flags = {
      integrationEnabled: policy !== null,
      quotaEnabled: process.env.LLM_QUOTA_ENABLED === 'true',
    };
    try {
      const ledger = this.quotas.ledger();
      let snapshot = ledger.snapshot(identity.subject, scanId);

      // Exact producer, no provider/key/reservation. Unknown candidate is not fits.
      if (policy?.chatEnabled && report.findings.length > 0) {
        try {
          const { prepared } = selectPreparedSummary(
            report,
            policy.findings,
            ledger.policy.requestInput,
            policy.prepareSummary,
          );
          snapshot = prepared.snapshot(ledger, {
            subject: identity.subject,
            scanId,
            reportVersion: report.reportVersion,
            policyVersion: policy.providerPolicyVersion,
            requestHash: prepared.hash,
          });
        } catch {
          /* Counters remain useful without an admissible exact candidate. */
        }
      }

      return {
        ...binding,
        ...flags,
        quotaEnabled: true,
        available: true,
        ...snapshot,
        ...(policy && policy.provider !== 'OpenRouter'
          ? { monetaryLimit: snapshot.monetaryLimit ?? 'capped' }
          : {}),
      };
    } catch {
      return {
        ...binding,
        ...flags,
        available: false,
        reason: flags.quotaEnabled ? 'unavailable' : 'disabled',
      };
    }
  }
  async summary(authorize: () => Identity, scanId: string, body: unknown, signal: AbortSignal) {
    return (await this.generateSummary(authorize, scanId, body, signal)).value;
  }
  private async generateSummary(
    authorize: () => Identity,
    scanId: string,
    body: unknown,
    signal: AbortSignal,
    beforeProvider?: (report: ReportContext, policy: LlmPolicy) => void,
  ) {
    // Owner and explicit opt-in precede even provider/key configuration inspection.
    const identity = authorize();
    const report = this.reports.read(identity, scanId);

    if (!exact(body, ['reportVersion', 'consent'])) {
      throw new BadRequestException({ errorCode: 'LLM_INVALID_REQUEST' });
    }

    if (!exact(body.consent, ['accepted', 'policyVersion']) || body.consent.accepted !== true) {
      throw new ForbiddenException({ errorCode: 'LLM_CONSENT_REQUIRED' });
    }

    if (body.reportVersion !== report.reportVersion) {
      throw new ConflictException({ errorCode: 'LLM_STALE_REPORT' });
    }

    // Owner, mutation headers and consent checks remain first. An unsupported
    // owned report is not a missing scan and cannot enter public generation.
    if (this.localOrigin === 'http://127.0.0.1:8081') {
      requirePublicSummaryReport(report);
    }

    const policy = this.runtime.policy();

    if (!policy) {
      throw configError();
    }

    if (body.consent.policyVersion !== policy.version) {
      throw new ConflictException({ errorCode: 'LLM_STALE_POLICY' });
    }

    if (
      !report.profile &&
      (report.findings.length > policy.findings ||
        Buffer.byteLength(JSON.stringify(report)) > policy.requestBytes)
    ) {
      throw new ConflictException({ errorCode: 'LLM_CONTEXT_LIMIT' });
    }

    const releaseCapacity = this.acquire(identity.subject);
    const controller = new AbortController();
    const abort = () => abortDiagnostic(controller, 'caller_abort');
    signal.addEventListener('abort', abort, { once: true });
    const deadline = setTimeout(() => abortDiagnostic(controller, 'deadline'), policy.timeoutMs);
    let ledger: QuotaLedger | undefined;
    let reservation: string | undefined;
    let sentReport = report;
    try {
      this.current(authorize, identity, report, policy, signal);

      // Every published hypothesis requires a real finding citation. An empty set
      // cannot support a reply; refuse locally, not after a paid/impossible request.
      if (!report.findings.length) {
        throw new ConflictException({ errorCode: 'LLM_NO_EVIDENCE' });
      }

      // Browser persistence preflight covers both public and legacy reports after
      // consent/current-report checks, before provider/key access or quota reservation.
      beforeProvider?.(report, policy);
      const provider = this.runtime.provider();

      if (signal.aborted) {
        const error = new ConflictException({ errorCode: 'LLM_REQUEST_ABORTED' });
        stoppedDiagnostic(signal, error);
        throw error;
      }

      const stopped = new Promise<never>((_, reject) =>
        controller.signal.addEventListener(
          'abort',
          () => {
            const error = new ServiceUnavailableException({ errorCode: 'LLM_REQUEST_ABORTED' });
            stoppedDiagnostic(controller.signal, error);
            reject(error);
          },
          { once: true },
        ),
      );
      // Admission can throw before Promise.race attaches its rejection handler.
      void stopped.catch(() => {});
      let operation: Promise<unknown>;

      // Only the actual free-only production adapter opts into this narrow seam.
      // Three-argument fake providers and the separately configured legacy path
      // retain their existing contract; neither is evidence of quota acceptance.
      if (policy.freeOnly && provider.prepare && provider.summarizePrepared) {
        ledger = this.quotas.ledger();
        const selected = selectSummaryReport(report, policy, ledger.policy.requestInput);
        sentReport = selected;
        const prepared = provider.prepare(selected, policy);
        reservation = ledger.reserve(
          {
            subject: identity.subject,
            scanId,
            reportVersion: report.reportVersion,
            policyVersion: policy.version,
            requestHash: prepared.hash,
          },
          prepared.reserve,
        );
        this.current(authorize, identity, report, policy, controller.signal);

        if (!ledger.dispatch(reservation)) {
          throw quotaUnavailable();
        }

        const boundLedger = ledger,
          boundReservation = reservation;
        let observed = false;
        operation = provider
          .summarizePrepared(prepared, policy, controller.signal, {
            policy: ledger.policy,
            observe: (observation) => {
              // Deliberately independent of current auth/publication and AbortSignal:
              // a late bound receipt may account once, never publish or resend.
              if (!boundLedger.observe(boundReservation, observation)) {
                throw quotaUnavailable();
              }

              observed = true;
            },
          })
          .then((value) => {
            if (!observed) {
              throw quotaUnavailable();
            }

            return value;
          });
      } else {
        operation = provider.summarize(report, policy, controller.signal);
      }

      const reply = await Promise.race([operation, stopped]);
      this.current(authorize, identity, report, policy, signal);
      const result = validateReply(reply, sentReport, policy.freeOnly);
      const selection = sentReport.contextSelection;
      const response = selection
        ? {
            ...result,
            findingCount: report.findingCount,
            identifierCounts: report.identifierCounts,
            findingCounts: report.findingCounts,
            coverage: report.coverage,
            contextSelection: selection,
          }
        : result;

      if (Buffer.byteLength(JSON.stringify(response)) > policy.responseBytes) {
        throw new ServiceUnavailableException({ errorCode: 'LLM_RESPONSE_LIMIT' });
      }

      return { value: response, report, policy };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      // Do not log/echo provider bodies, raw SQLite diagnostics, cookies or the key.
      throw new ServiceUnavailableException({ errorCode: 'LLM_PROVIDER_UNAVAILABLE' });
    } finally {
      // A dispatched/settled/fault attempt cannot be refunded by this release CAS.
      if (ledger && reservation) {
        try {
          ledger.release(reservation);
        } catch {
          /* Durable liability remains; never fabricate a refund. */
        }
      }

      clearTimeout(deadline);
      signal.removeEventListener('abort', abort);
      controller.abort();
      releaseCapacity();
    }
  }
  private current(
    authorize: () => Identity,
    initial: Identity,
    report: ReportContext,
    policy: LlmPolicy,
    signal: AbortSignal,
  ) {
    if (signal.aborted) {
      const error = new ConflictException({ errorCode: 'LLM_REQUEST_ABORTED' });
      stoppedDiagnostic(signal, error);
      throw error;
    }

    const currentIdentity = authorize();

    if (currentIdentity.subject !== initial.subject || !currentIdentity.scope.includes('scan:read')) {
      throw new ForbiddenException({ errorCode: 'SCAN_ACCESS_DENIED' });
    }

    if (this.runtime.policy()?.version !== policy.version) {
      throw new ConflictException({ errorCode: 'LLM_STALE_POLICY' });
    }

    if (this.reports.read(currentIdentity, report.scanId).reportVersion !== report.reportVersion) {
      throw new ConflictException({ errorCode: 'LLM_STALE_REPORT' });
    }
  }
}
