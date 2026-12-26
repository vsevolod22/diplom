import {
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
import type { HistoryStore } from './history-store.js';
import { TranslationService } from './translation.service.js';
import { SOURCE_HISTORY_NAMESPACE, historyUnavailable, reportBinding } from './history-contract.js';
import type { Identity } from '../security/identity.js';
import { ReportReader, type ReportContext } from './report-context.js';
import type { LlmPolicy } from './policy.js';
import { configError } from './openrouter-provider.js';
import { LlmRuntime } from './llm-runtime.js';
import { LlmQuotaRuntime } from './quota-runtime.js';
import { quotaUnavailable } from './quota-policy.js';
import {
  BROWSER_SCAN_LOCAL_ORIGIN,
  browserIdentity,
  type BrowserRequest,
  type BrowserScanLocalOrigin,
} from './browser-identity.js';
import type { SummaryPublication, SummaryResponse } from './summary-result-cache.js';
import { SUMMARY_STORAGE } from './summary-record.js';
import { selectSummaryReport } from './summary-context.js';
import { requirePublicSummaryReport, supportsPublicSummary } from './summary-report-support.js';
import type { QuotaLedger } from './quota-ledger.js';
import { publicReadiness } from './public-readiness.js';
import { resolveProviderRuntime } from './provider-runtime.js';
import type { ProviderRuntimeSnapshot, RuntimeAttempt } from './provider-runtime-contract.js';
import { abortDiagnostic, diagnose, stoppedDiagnostic } from './provider-diagnostic.js';
import { markGitHubAttemptUsage } from './github-attempt-usage.js';
import { GITHUB_FULL_SUMMARY_SELECTOR } from './github-summary-context.js';
import {
  GITHUB_LUNA_LIFETIME_LIMIT,
  isLuna,
  lunaContextView,
  selectionCounts,
  unavailableLunaContext,
  type GitHubLunaContext,
} from './github-luna.js';
import {
  browserSummaryPolicy,
  prepareSummaryCandidate,
  requestBinding,
  requireBrowserSummary,
  requireCurrentSummary,
  requireEvidence,
  requireStandaloneSummary,
  standaloneSummaryPolicy,
  type SummaryIntent,
} from './summary-request.js';
import {
  availableUsage,
  browserSummaryResponse,
  profileCounts,
  standaloneSummaryResponse,
} from './report-presentation.js';
import { SummaryAttemptState } from './summary-attempt.js';

export { LlmRuntime };

type SummaryAccess = {
  request: BrowserRequest;
  identity: Identity;
  session: SessionSnapshot;
  sourceFindingId?: string;
};
type SummaryResult = {
  report: ReportContext;
  policy: ProviderRuntimeSnapshot;
  value: SummaryResponse;
  intent?: SummaryIntent;
  expiresAt?: number;
};
type SummaryGeneration = {
  access: SummaryAccess;
  scanId: string;
  report: ReportContext;
  policy: ProviderRuntimeSnapshot;
  intent: SummaryIntent;
  signal: AbortSignal;
  expiresAt: number;
};
type ReservedSummary = SummaryGeneration & {
  store: HistoryStore;
  storageReservation: string;
};

function stoppedRequest(signal: AbortSignal) {
  const error = new ServiceUnavailableException({ errorCode: 'LLM_REQUEST_ABORTED' });
  stoppedDiagnostic(signal, error);

  return error;
}

function requireActiveCaller(signal: AbortSignal) {
  if (signal.aborted) {
    const error = new ConflictException({ errorCode: 'LLM_REQUEST_ABORTED' });
    stoppedDiagnostic(signal, error);
    throw error;
  }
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
    result: SummaryResult,
    signal?: AbortSignal,
  ): SummaryPublication {
    const { report, policy, value, expiresAt, intent } = result;
    this.assertSummaryDeadline(expiresAt);
    const body = JSON.stringify(value);

    return {
      value: JSON.parse(body) as SummaryPublication['value'],
      write: (action) =>
        this.withSummary(access, report.scanId, (fresh, current) => {
          requireCurrentSummary(report, policy, fresh, current, signal);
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

      return this.summaryPublication(access, { report, policy, value });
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

      const publication = this.summaryPublication(access, result, signal);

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
  private admitSummary(access: SummaryAccess, scanId: string, body: unknown) {
    const { report, intent, consent } = this.auth!.guardSession(
      access.session,
      () => {
        const identity = this.summaryIdentity(access, true);
        const report = this.readSummaryReport(access, identity, scanId);
        requireBrowserSummary(body, report, access.sourceFindingId);
        const intent = body.intent;
        this.requireSummaryPreference(access, intent);

        return { report, intent, consent: body.consent };
      },
      SUMMARY_STORAGE.busyMs,
    );
    const policy = browserSummaryPolicy(
      resolveProviderRuntime(this.runtime),
      report,
      consent,
      access.sourceFindingId,
    );

    return { report, policy, intent };
  }
  private startSummaryDeadline(signal: AbortSignal, policy: ProviderRuntimeSnapshot) {
    const controller = new AbortController();
    const abort = () => abortDiagnostic(controller, 'caller_abort');
    signal.addEventListener('abort', abort, { once: true });

    if (signal.aborted) {
      abort();
    }

    const expiresAt = Date.now() + policy.timeoutMs;
    const deadline = setTimeout(() => abortDiagnostic(controller, 'deadline'), policy.timeoutMs);
    let rejectStopped!: (error: unknown) => void;
    const stopped = new Promise<never>((_, reject) => {
      rejectStopped = reject;
    });
    const onStopped = () => rejectStopped(stoppedRequest(controller.signal));

    if (controller.signal.aborted) {
      onStopped();
    } else {
      controller.signal.addEventListener('abort', onStopped, { once: true });
    }

    void stopped.catch(() => {});

    return {
      signal: controller.signal,
      expiresAt,
      stopped,
      close() {
        clearTimeout(deadline);
        signal.removeEventListener('abort', abort);
        controller.signal.removeEventListener('abort', onStopped);
        controller.abort();
      },
    };
  }
  private withCurrentSummary<T>(generation: SummaryGeneration, action: (fresh: ReportContext) => T): T {
    const { access, scanId, report, policy, intent, signal } = generation;

    return this.withSummary(access, scanId, (fresh, current) => {
      requireCurrentSummary(report, policy, fresh, current, signal);
      this.requireSummaryPreference(access, intent);

      return action(fresh);
    });
  }
  // Reservation and dispatch enter the same synchronous guards independently.
  private withReservedSummary(reserved: ReservedSummary, ledger: QuotaLedger, action: () => void) {
    const { access, scanId, store, storageReservation, expiresAt } = reserved;
    this.withCurrentSummary(reserved, () => {
      this.assertSummaryDeadline(expiresAt);
      store.guardSummaryReservation(
        access.identity.subject,
        scanId,
        storageReservation,
        () =>
          ledger.withBusyTimeout(Math.min(SUMMARY_STORAGE.busyMs, ledger.policy.busyMs), () => {
            this.assertSummaryDeadline(expiresAt);
            action();
          }),
        access.sourceFindingId,
      );
    });
  }
  private beforeSummarySend(reserved: ReservedSummary) {
    const { access, scanId, report, policy, intent, signal, expiresAt, store, storageReservation } = reserved;
    // The enclosing fence already holds the report writer lock. Re-read under
    // that lock; opening another withSummaryReport would self-block.
    this.auth!.guardSession(
      access.session,
      () => {
        const identity = this.summaryIdentity(access);
        const fresh = this.readSummaryReport(access, identity, scanId);
        requireCurrentSummary(report, policy, fresh, resolveProviderRuntime(this.runtime), signal);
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
    // Check again after COMMIT and timeout restoration while dispatch can still be compensated.
    this.assertSummaryDeadline(expiresAt);

    if (signal.aborted) {
      throw stoppedRequest(signal);
    }
  }
  private summaryOperation(
    reserved: ReservedSummary,
    ledger: QuotaLedger,
    attempt: RuntimeAttempt<SummaryResponse>,
    state: SummaryAttemptState,
  ) {
    const { signal } = reserved;
    const operation = Promise.resolve().then(() =>
      attempt.generate(
        signal,
        (dispatchAndSend) =>
          this.withReservedSummary(reserved, ledger, () => {
            if (signal.aborted) {
              throw stoppedRequest(signal);
            }

            dispatchAndSend();
          }),
        () => {
          state.observed = true;
        },
        () => {
          this.beforeSummarySend(reserved);
          state.dispatched = true;
        },
      ),
    );

    return state.track(operation);
  }
  private async generatePublicSummary(
    access: SummaryAccess,
    scanId: string,
    body: unknown,
    signal: AbortSignal,
  ) {
    const { report, policy, intent } = this.admitSummary(access, scanId, body);
    const source = access.sourceFindingId !== undefined;
    const fullReport = access.sourceFindingId === GITHUB_FULL_SUMMARY_SELECTOR;

    if (source) {
      const stored = this.withSummary(access, scanId, (fresh, current) => {
        requireCurrentSummary(report, policy, fresh, current, signal);

        return this.historyRuntime
          .summaryStore()
          .readSummary(access.identity.subject, fresh, policy.summaryPolicy);
      });

      if (stored) {
        return { value: stored, report, policy, expiresAt: undefined, intent };
      }
    }

    const release = this.acquire(access.identity.subject);
    const deadline = this.startSummaryDeadline(signal, policy);
    const { expiresAt, stopped } = deadline;
    const generation = { access, scanId, report, policy, intent, signal: deadline.signal, expiresAt };
    const state = new SummaryAttemptState();
    let attempt: RuntimeAttempt<SummaryResponse> | undefined;
    let releaseStorage: (() => void) | undefined;
    try {
      const reserved = this.withCurrentSummary(generation, () => {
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

        return { ...generation, store, storageReservation };
      });
      const { store, storageReservation } = reserved;
      const ledger = this.quotas.ledger();

      if (source && ledger.policy.lifetimeUserCostMicros !== GITHUB_LUNA_LIFETIME_LIMIT) {
        throw quotaUnavailable();
      }

      const selected = prepareSummaryCandidate(report, policy, ledger.policy.requestInput);
      let prepared = selected.prepared;
      let result: SummaryResponse;
      for (let index = 0; ; index++) {
        this.withReservedSummary(reserved, ledger, () => {
          attempt = prepared.reserveAttempt(
            ledger,
            requestBinding(access.identity.subject, scanId, report, policy, prepared),
          );
        });

        if (!attempt) {
          throw quotaUnavailable();
        }

        // Reservation/guard COMMIT and busy-timeout restoration can cross expiry.
        this.assertSummaryDeadline(expiresAt);
        const boundAttempt = attempt;
        const operation = this.summaryOperation(reserved, ledger, boundAttempt, state);
        try {
          result = await Promise.race([operation, stopped]);

          if (!state.observed) {
            throw quotaUnavailable();
          }

          state.validated = true;
          break;
        } catch (error) {
          if (!state.canCorrect(error, policy, source, index)) {
            throw error;
          }

          // Never turn an abort/deadline race into a second paid request. Correction
          // preserves the exact selection and the original storage token/deadline.
          this.withCurrentSummary(generation, () => {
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
      this.withCurrentSummary(generation, () => {});
      const selection = selected.report.contextSelection;
      const value = browserSummaryResponse(result, report, selection, fullReport, policy);

      const stored = this.withCurrentSummary(generation, (fresh) => {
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
        markGitHubAttemptUsage(failure, state.dispatched, state.observed);

        if (state.validated) {
          diagnose(failure, 'publication', 'rejected');
        }
      }

      throw failure;
    } finally {
      // A conclusively settled, usage-observed operation no longer needs capacity,
      // even on rejection. UNKNOWN/in-flight work retains its hold; no quota refund.
      if (state.canReleaseStorage) {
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

    return this.withSummary(access, scanId, (report) =>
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
    // Owner and explicit opt-in precede even provider/key configuration inspection.
    const identity = authorize();
    const report = this.reports.read(identity, scanId);
    requireStandaloneSummary(body, report);

    // Owner, mutation headers and consent checks remain first. An unsupported
    // owned report is not a missing scan and cannot enter public generation.
    if (this.localOrigin === 'http://127.0.0.1:8081') {
      requirePublicSummaryReport(report);
    }

    const policy = standaloneSummaryPolicy(this.runtime.policy(), report, body);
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
      requireEvidence(report);

      // Browser persistence preflight covers both public and legacy reports after
      // consent/current-report checks, before provider/key access or quota reservation.
      beforeProvider?.(report, policy);
      const provider = this.runtime.provider();
      requireActiveCaller(signal);

      const stopped = new Promise<never>((_, reject) =>
        controller.signal.addEventListener('abort', () => reject(stoppedRequest(controller.signal)), {
          once: true,
        }),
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

      return { value: standaloneSummaryResponse(reply, report, sentReport, policy), report, policy };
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
    requireActiveCaller(signal);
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
