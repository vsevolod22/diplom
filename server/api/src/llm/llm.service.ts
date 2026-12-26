import {
  HttpException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AuthStore } from '../auth/auth.store.js';
import type { Identity } from '../security/identity.js';
import { HistoryService } from './history.service.js';
import { HistoryRuntime } from './history-runtime.js';
import { TranslationService } from './translation.service.js';
import { SOURCE_HISTORY_NAMESPACE, historyUnavailable, reportBinding } from './history-contract.js';
import { ReportReader, type ReportContext } from './report-context.js';
import type { LlmPolicy } from './policy.js';
import { LlmRuntime } from './llm-runtime.js';
import { LlmQuotaRuntime } from './quota-runtime.js';
import { quotaUnavailable } from './quota-policy.js';
import {
  BROWSER_SCAN_LOCAL_ORIGIN,
  type BrowserRequest,
  type BrowserScanLocalOrigin,
} from './browser-identity.js';
import type { SummaryPublication, SummaryResponse } from './summary-result-cache.js';
import { requirePublicSummaryReport, supportsPublicSummary } from './summary-report-support.js';
import { publicReadiness } from './public-readiness.js';
import { resolveProviderRuntime } from './provider-runtime.js';
import { diagnose } from './provider-diagnostic.js';
import { markGitHubAttemptUsage } from './github-attempt-usage.js';
import { GITHUB_FULL_SUMMARY_SELECTOR } from './github-summary-context.js';
import {
  isLuna,
  lunaContextView,
  selectionCounts,
  unavailableLunaContext,
  type GitHubLunaContext,
} from './github-luna.js';
import { prepareSummaryCandidate, requestBinding, requireEvidence } from './summary-request.js';
import { availableUsage, profileCounts, standaloneSummaryResponse } from './report-presentation.js';
import { SummaryAttemptState } from './summary-attempt.js';
import { openSummaryAccess, type SummaryAccess } from './llm-summary-access.js';
import {
  assertSummaryDeadline,
  requireActiveCaller,
  startStandaloneDeadline,
  startSummaryDeadline,
} from './llm-summary-deadline.js';
import { prepareSummaryDispatch } from './llm-summary-dispatch.js';
import {
  commitSummary,
  lunaFailure,
  readSavedSummary,
  replaySourceSummary,
  summaryPublication,
} from './llm-summary-publication.js';
import { admitStandaloneSummary } from './llm-summary-standalone.js';

export { LlmRuntime };

// Keep validated HTTP failures and their diagnostics. Never expose raw provider or store errors.
function summaryFailure(error: unknown) {
  return error instanceof HttpException
    ? error
    : new ServiceUnavailableException({ errorCode: 'LLM_PROVIDER_UNAVAILABLE' });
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
  private createHistory(auth: AuthStore, namespace?: string) {
    return new HistoryService(
      auth,
      this.reports,
      this.runtime,
      this.quotas,
      (owner) => this.acquire(owner),
      this.localOrigin,
      this.historyRuntime,
      namespace,
    );
  }
  history(): HistoryService {
    if (!this.auth) {
      return historyUnavailable();
    }

    return (this.historyService ??= this.createHistory(this.auth));
  }
  githubHistory(): HistoryService {
    if (!this.auth) {
      return historyUnavailable();
    }

    return (this.sourceHistoryService ??= this.createHistory(this.auth, SOURCE_HISTORY_NAMESPACE));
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

    return openSummaryAccess(request, sourceFindingId, {
      auth: this.auth!,
      localOrigin: this.localOrigin,
      reports: this.reports,
      runtime: this.runtime,
    });
  }
  readSummary(request: BrowserRequest, scanId: string): SummaryPublication {
    const access = this.summaryAccess(request);

    return readSavedSummary(this.historyRuntime, access, scanId);
  }
  githubLunaContext(
    request: BrowserRequest,
    scanId: string,
    findingId: string,
    write: (context: GitHubLunaContext) => void,
  ): void {
    const access = this.summaryAccess(request, findingId);
    access.withReport(scanId, (report, policy) => {
      const target = { scanId, findingId, reportVersion: report.reportVersion };

      if (!isLuna(policy) || !policy.durableSummary) {
        write(unavailableLunaContext(target, report));

        return;
      }

      const stored = this.historyRuntime
        .summaryStore()
        .readSummary(access.identity.subject, report, policy.summaryPolicy);
      const view = lunaContextView(target, report, policy, stored);
      const ledger = this.quotas.ledger();
      let prepared, selection;
      try {
        const selected = prepareSummaryCandidate(report, policy, ledger.policy.requestInput);
        prepared = selected.prepared;
        selection = selectionCounts(selected.report.contextSelection);
      } catch {
        // The full source report can exceed the fixed context budget even after
        // mandatory-first selection. Do not advertise a send that cannot be prepared.
        write(view());

        return;
      }
      const storedCounts = selectionCounts(stored?.contextSelection);
      const binding = requestBinding(access.identity.subject, scanId, report, policy, prepared);
      const snapshot = prepared.snapshot(ledger, binding);
      const alreadySent = !stored && prepared.alreadySent?.(ledger, binding);
      write(
        view({
          costMicros: prepared.reserve.costMicros,
          snapshot,
          alreadySent,
          selection: storedCounts ?? selection,
        }),
      );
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
    try {
      const access = this.summaryAccess(request, sourceFindingId);
      const result = await this.generatePublicSummary(access, scanId, body, signal);

      if (sourceFindingId !== undefined) {
        newLunaEstimate = result.expiresAt !== undefined;
      }

      const publication = summaryPublication(this.historyRuntime, access, result, signal);

      if (sourceFindingId === undefined) {
        return publication;
      }

      return {
        ...publication,
        write(action) {
          try {
            publication.write(action);
          } catch (error) {
            throw lunaFailure(error, newLunaEstimate);
          }
        },
      };
    } catch (error) {
      if (sourceFindingId === undefined) {
        throw error;
      }

      throw lunaFailure(error, newLunaEstimate);
    }
  }
  private async generatePublicSummary(
    access: SummaryAccess,
    scanId: string,
    body: unknown,
    signal: AbortSignal,
  ) {
    const admission = access.admit(scanId, body);
    const source = access.sourceFindingId !== undefined;
    const fullReport = access.sourceFindingId === GITHUB_FULL_SUMMARY_SELECTOR;

    if (source) {
      const replay = replaySourceSummary(this.historyRuntime, access, scanId, admission, signal);

      if (replay) {
        return replay;
      }
    }

    const release = this.acquire(access.identity.subject);
    const deadline = startSummaryDeadline(signal, admission.policy);
    const { expiresAt, stopped } = deadline;
    const generation = { access, scanId, ...admission, signal: deadline.signal, expiresAt };
    const state = new SummaryAttemptState();
    let dispatch: ReturnType<typeof prepareSummaryDispatch> | undefined;
    let releaseStorage: (() => void) | undefined;
    try {
      const reserved = access.withCurrent(generation, () => {
        assertSummaryDeadline(expiresAt);
        const store = this.historyRuntime.summaryStore();
        const storageReservation = store.reserveSummary(
          access.identity.subject,
          scanId,
          expiresAt,
          access.sourceFindingId,
        );
        // Register cleanup before the enclosing session and report guards commit.
        releaseStorage = () =>
          store.releaseSummary(access.identity.subject, scanId, storageReservation, access.sourceFindingId);

        return { ...generation, store, storageReservation };
      });
      dispatch = prepareSummaryDispatch(reserved, this.quotas.ledger(), state);
      let result: SummaryResponse;
      for (let index = 0; ; index++) {
        const operation = dispatch.start();
        try {
          result = await Promise.race([operation, stopped]);

          if (!state.observed) {
            throw quotaUnavailable();
          }

          state.validated = true;
          break;
        } catch (error) {
          dispatch.correct(error, index);
        }
      }

      return commitSummary(reserved, result, dispatch.selectedReport, fullReport);
    } catch (error) {
      const failure = summaryFailure(error);

      if (source) {
        markGitHubAttemptUsage(failure, state.dispatched, state.observed);

        if (state.validated) {
          diagnose(failure, 'publication', 'rejected');
        }
      }

      throw failure;
    } finally {
      // UNKNOWN/in-flight work retains the storage hold. Settled usage is never refunded.
      if (state.canReleaseStorage) {
        try {
          releaseStorage?.();
        } catch {
          /* Leave the hold for explicit expiry acquisition. */
        }
      }

      dispatch?.release();
      deadline.close();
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
      ...reportBinding(report),
      policyVersion: policy?.version ?? null,
      disclosure: policy ? policy.disclosure(report) : null,
      enabled: policy !== null,
      ...(!supported ? { unavailableReason: 'LLM_SUMMARY_UNSUPPORTED_REPORT' as const } : {}),
      ...(this.summaryCacheEnabled() ? { summaryResultRead: supported } : {}),
      ...(report.profile ? profileCounts(report) : {}),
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

    return this.reportReadiness(report, identity, scanId, () => this.history().runtime.assertHealthy());
  }
  sourceReadiness(request: BrowserRequest, scanId: string) {
    const access = this.summaryAccess(request, GITHUB_FULL_SUMMARY_SELECTOR);

    return access.withReport(scanId, (report) =>
      this.reportReadiness(report, access.identity, scanId, () => this.historyRuntime.assertHealthy()),
    );
  }
  private reportReadiness(
    report: ReportContext,
    identity: Identity,
    scanId: string,
    assertHistoryHealthy: () => void,
  ) {
    let quotaAvailable = false,
      historyAvailable = false;
    try {
      this.quotas.ledger().snapshot(identity.subject, scanId);
      quotaAvailable = true;
    } catch {
      /* No raw store diagnostics. */
    }
    try {
      assertHistoryHealthy();

      if (this.summaryCacheEnabled()) {
        this.historyRuntime.summaryStore().requireSummaryReservationSchema();
      }

      historyAvailable = true;
    } catch {
      /* Never initialize or migrate missing stores. */
    }

    return {
      ...reportBinding(report),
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
  usage(identity: Identity, scanId: string) {
    const report = this.reports.read(identity, scanId);
    const binding = reportBinding(report);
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
          const { prepared } = prepareSummaryCandidate(report, policy, ledger.policy.requestInput);
          const candidate = requestBinding(identity.subject, scanId, report, policy, prepared);
          snapshot = prepared.snapshot(ledger, candidate);
        } catch {
          /* Counters remain useful without an admissible exact candidate. */
        }
      }

      return {
        ...binding,
        ...flags,
        quotaEnabled: true,
        ...availableUsage(snapshot, policy),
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
    const request = admitStandaloneSummary(authorize, scanId, body, {
      reports: this.reports,
      runtime: this.runtime,
      localOrigin: this.localOrigin,
    });
    const { identity, report, policy } = request;
    const releaseCapacity = this.acquire(identity.subject);
    const deadline = startStandaloneDeadline(signal, policy);
    try {
      request.requireCurrent(signal);
      requireEvidence(report);
      beforeProvider?.(report, policy);
      const provider = this.runtime.provider();
      requireActiveCaller(signal);
      const stopped = deadline.watchProvider();
      const { operation, sentReport } = request.send(provider, this.quotas, deadline.signal);
      const reply = await Promise.race([operation, stopped]);
      request.requireCurrent(signal);

      return { value: standaloneSummaryResponse(reply, report, sentReport, policy), report, policy };
    } catch (error) {
      throw summaryFailure(error);
    } finally {
      request.release();
      deadline.close();
      releaseCapacity();
    }
  }
}
