import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { REPORT_PREFERENCES_REVISION, type AuthStore, type SessionSnapshot } from '../auth/auth.store.js';
import { abortDiagnostic, diagnose, stoppedDiagnostic } from './provider-diagnostic.js';
import { originForRequest, tokenFrom } from '../auth/auth.controller.js';
import type { Identity } from '../security/identity.js';
import { browserIdentity, type BrowserRequest, type BrowserScanLocalOrigin } from './browser-identity.js';
import { translationBodyParsed } from './translation-ingress.js';
import { OpenRouterProvider, configError, type LlmProvider } from './openrouter-provider.js';
import type { LlmPolicy } from './policy.js';
import { prepareTranslation } from './prepared-request.js';
import type { TranslationQuotaAttempt } from './quota-ledger.js';
import { quotaUnavailable } from './quota-policy.js';
import type { LlmQuotaRuntime } from './quota-runtime.js';

import { reportBinding } from './history-contract.js';
import {
  publicCredentialStatus,
  translationReadiness,
  type PublicCredentialStatus,
} from './public-readiness.js';
import type { TranslationReadiness } from './provider-browser-contract.js';
import type { ReportReader } from './report-context.js';
import { exact } from './response.js';
import {
  TRANSLATION,
  translationBinding,
  translationDisclosure,
  translationEnabled,
  translationPolicy,
  translationQuery,
  translationRequest,
  validateTranslationReply,
  type TranslationSnapshot,
} from './translation-contract.js';

type Runtime = {
  policy(): LlmPolicy | null;
  provider(): LlmProvider;
  credentialStatus?(): PublicCredentialStatus;
};
type Access = { request: BrowserRequest; identity: Identity; session: SessionSnapshot };
export type TranslationResult = { value: unknown; write(action: () => void): void; release?(): void };

function requireActive(signal?: AbortSignal): void {
  if (!signal?.aborted) {
    return;
  }

  const error = new ConflictException({ errorCode: 'LLM_REQUEST_ABORTED' });
  stoppedDiagnostic(signal, error);
  throw error;
}

// An operation of LlmService, sharing its runtime, provider, quotas and capacity.
// No history store, second provider, output cache or persistent translation state.
export class TranslationService {
  constructor(
    private readonly auth: AuthStore,
    private readonly reports: ReportReader,
    private readonly runtime: Runtime,
    private readonly quotas: LlmQuotaRuntime,
    private readonly acquire: (owner: string) => () => void,
    private readonly localOrigin: BrowserScanLocalOrigin,
  ) {}
  private policy(): LlmPolicy | null {
    const policy = this.runtime.policy();

    return translationEnabled(policy) ? policy : null;
  }
  private access(request: BrowserRequest, mutation = false): Access {
    if (this.localOrigin !== 'http://127.0.0.1:8081') {
      throw new NotFoundException({ errorCode: 'SCAN_NOT_FOUND' });
    }

    const identity = browserIdentity(this.auth, request, false, this.localOrigin);

    if (mutation) {
      originForRequest(request);

      if (!translationBodyParsed(request)) {
        throw new BadRequestException({ errorCode: 'LLM_INVALID_REQUEST' });
      }
    }

    const session = this.auth.sessionForToken(tokenFrom(request) ?? '');

    if (!session || session.subject !== identity.subject) {
      throw new UnauthorizedException({ errorCode: 'UNAUTHORIZED' });
    }

    return { request, session, identity: { ...identity, scope: [...identity.scope, 'scan:read'] } };
  }
  private guard<T>(access: Access, action: () => T): T {
    return this.auth.guardSession(
      access.session,
      () => {
        if (
          browserIdentity(this.auth, access.request, false, this.localOrigin).subject !==
          access.identity.subject
        ) {
          throw new ForbiddenException({ errorCode: 'SCAN_ACCESS_DENIED' });
        }

        return action();
      },
      TRANSLATION.busyMs,
    );
  }
  private current<T>(
    access: Access,
    initial: TranslationSnapshot,
    policy: LlmPolicy | null,
    signal: AbortSignal | undefined,
    action: () => T,
  ): T {
    return this.guard(access, () => {
      requireActive(signal);
      const fresh = this.policy();

      if (
        (fresh?.version ?? null) !== (policy?.version ?? null) ||
        !!fresh?.freeOnly !== !!policy?.freeOnly
      ) {
        throw new ConflictException({ errorCode: 'LLM_STALE_POLICY' });
      }

      return this.reports.withTranslation(
        access.identity,
        initial.scanId,
        initial.findingId,
        initial.assessmentIndex,
        (snapshot) => {
          if (
            snapshot.reportVersion !== initial.reportVersion ||
            snapshot.digest !== initial.digest ||
            snapshot.platform !== initial.platform
          ) {
            throw new ConflictException({ errorCode: 'LLM_STALE_REPORT' });
          }

          if (snapshot.sourceVersion !== initial.sourceVersion) {
            throw new ConflictException({ errorCode: 'LLM_STALE_SOURCE' });
          }

          return action();
        },
      );
    });
  }
  readiness(request: BrowserRequest, scanId: string): TranslationResult & { value: TranslationReadiness } {
    const access = this.access(request);
    // Owner/report authority precedes all operator setup metadata. Translation never
    // uses the selected summary/chat provider or opens its credential on this GET.
    const report = this.guard(access, () =>
      this.reports.withSummaryReport(access.identity, scanId, (report) => report),
    );
    const policy = this.policy();
    let quotaAvailable = false;
    try {
      this.quotas.ledger().snapshot(access.identity.subject, scanId);
      quotaAvailable = true;
    } catch {
      /* No raw quota diagnostics or initialization. */
    }

    const value: TranslationReadiness = {
      ...reportBinding(report),
      ...translationReadiness(
        policy,
        this.runtime.credentialStatus?.() ?? publicCredentialStatus(),
        quotaAvailable,
      ),
    };

    return {
      value,
      write: (action) =>
        this.guard(access, () =>
          this.reports.withSummaryReport(access.identity, scanId, (fresh) => {
            if (JSON.stringify(reportBinding(fresh)) !== JSON.stringify(reportBinding(report))) {
              throw new ConflictException({ errorCode: 'LLM_STALE_REPORT' });
            }

            if ((this.policy()?.version ?? null) !== (policy?.version ?? null)) {
              throw new ConflictException({ errorCode: 'LLM_STALE_POLICY' });
            }

            action();
          }),
        ),
    };
  }
  context(request: BrowserRequest, scanId: string, query: unknown): TranslationResult {
    const access = this.access(request),
      selection = translationQuery(query);
    const snapshot = this.guard(access, () =>
      this.reports.readTranslation(access.identity, scanId, selection.findingId, selection.assessmentIndex),
    );
    const policy = this.policy(),
      enabled = translationEnabled(policy);

    return {
      value: {
        ...translationBinding(snapshot),
        targetLanguage: 'ru',
        source: snapshot.source,
        enabled,
        policyVersion: enabled ? translationPolicy(policy!) : null,
        disclosure: enabled ? translationDisclosure(policy!) : null,
      },
      write: (action) => this.current(access, snapshot, policy, undefined, action),
    };
  }
  async generate(
    request: BrowserRequest,
    scanId: string,
    body: unknown,
    signal: AbortSignal,
  ): Promise<TranslationResult> {
    const access = this.access(request, true),
      input = translationRequest(body);

    if (!exact(input.consent, ['accepted', 'policyVersion']) || input.consent.accepted !== true) {
      throw new ForbiddenException({ errorCode: 'LLM_CONSENT_REQUIRED' });
    }

    const requireAutomaticPreference = () => {
      if (input.intent !== 'automatic') {
        return;
      }

      const preferences = this.auth.getReportPreferences(access.session);

      if (preferences.language !== 'ru' || preferences.revision !== REPORT_PREFERENCES_REVISION) {
        throw new ForbiddenException({ errorCode: 'LLM_CONSENT_REQUIRED' });
      }
    };
    const snapshot = this.guard(access, () => {
      const snapshot = this.reports.readTranslation(
        access.identity,
        scanId,
        input.findingId,
        input.assessmentIndex,
      );
      requireAutomaticPreference();

      return snapshot;
    });

    if (input.reportVersion !== snapshot.reportVersion) {
      throw new ConflictException({ errorCode: 'LLM_STALE_REPORT' });
    }

    if (input.sourceVersion !== snapshot.sourceVersion) {
      throw new ConflictException({ errorCode: 'LLM_STALE_SOURCE' });
    }

    const policy = this.policy();

    if (!translationEnabled(policy)) {
      throw configError();
    }

    if (input.consent.policyVersion !== translationPolicy(policy)) {
      throw new ConflictException({ errorCode: 'LLM_STALE_POLICY' });
    }

    const current = <T>(activeSignal: AbortSignal, action: () => T): T =>
      this.current(access, snapshot, policy, activeSignal, () => {
        // The preference read shares the auth fence with the actual send/write;
        // a preference PUT cannot commit between this check and that action.
        requireAutomaticPreference();

        return action();
      });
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

    const startedAt = Date.now();
    let deadline: ReturnType<typeof setTimeout> | undefined;
    let reservation: TranslationQuotaAttempt | undefined;
    try {
      current(controller.signal, () => undefined);
      const prepared = prepareTranslation(snapshot.text, policy);
      const ledger = this.quotas.ledger();
      const quotaPolicy = ledger.policy,
        quotaVersion = quotaPolicy.version;

      if (prepared.reserve.input > quotaPolicy.requestInput) {
        throw new ConflictException({ errorCode: 'LLM_CONTEXT_LIMIT' });
      }

      // Receipt expiry starts at reservation. Start the budget earlier and leave room for the receipt's SQLite write lock.
      const timeoutMs = Math.min(policy.timeoutMs, quotaPolicy.receiptMs - quotaPolicy.busyMs - 1);

      if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0) {
        throw quotaUnavailable();
      }

      const deadlineAt = startedAt + timeoutMs;
      const abortDeadline = () => abortDiagnostic(controller, 'deadline');
      const checkDeadline = () => {
        // Synchronous fencing can run past the deadline before the timer callback runs.
        if (Date.now() >= deadlineAt) {
          abortDeadline();
        }

        requireActive(controller.signal);
      };
      checkDeadline();
      deadline = setTimeout(abortDeadline, Math.max(0, deadlineAt - Date.now()));
      const busyMs = Math.min(TRANSLATION.busyMs, quotaPolicy.busyMs);
      reservation = current(controller.signal, () =>
        ledger.withBusyTimeout(busyMs, () => {
          checkDeadline();

          return ledger.reserveTranslation(
            { subject: access.identity.subject, scanId, reportVersion: snapshot.reportVersion },
            prepared,
            policy,
          );
        }),
      );
      const boundReservation = reservation;
      checkDeadline();
      const provider = this.runtime.provider();

      if (!(provider instanceof OpenRouterProvider)) {
        throw configError();
      }

      let observed = false,
        dispatched = false;
      const operation = provider.generateGuarded(
        prepared,
        policy,
        controller.signal,
        {
          policy: quotaPolicy,
          observe: (usage) => {
            // A late receipt accounts against this attempt even after revocation/abort; it cannot publish or resend.
            if (!boundReservation.observe(usage)) {
              throw quotaUnavailable();
            }

            observed = true;
          },
        },
        (send) =>
          current(controller.signal, () => {
            if (dispatched) {
              throw quotaUnavailable();
            }

            const activeLedger = this.quotas.ledger();

            if (activeLedger !== ledger || activeLedger.policy.version !== quotaVersion) {
              throw quotaUnavailable();
            }

            checkDeadline();

            if (
              !boundReservation.dispatchGuarded(busyMs, checkDeadline, () => {
                dispatched = true;
                send();
              })
            ) {
              throw quotaUnavailable();
            }
          }),
      );
      const raw = await operation;

      if (!observed || !dispatched) {
        throw quotaUnavailable();
      }

      checkDeadline();
      const translation = validateTranslationReply(raw, snapshot.text);
      current(controller.signal, () => undefined);
      const value = {
        ...translationBinding(snapshot),
        source: snapshot.source,
        translation,
        machineTranslated: true as const,
        targetLanguage: 'ru' as const,
        model: policy.model,
        provider: 'OpenRouter' as const,
        generatedAt: new Date().toISOString(),
      };

      if (Buffer.byteLength(JSON.stringify(value)) > policy.responseBytes) {
        throw new ServiceUnavailableException({ errorCode: 'LLM_RESPONSE_LIMIT' });
      }

      transferred = true;

      return { value, write: (action) => current(signal, action), release };
    } catch (error) {
      if (error instanceof HttpException) {
        const value = error.getResponse();

        if (
          value &&
          typeof value === 'object' &&
          'errorCode' in value &&
          value.errorCode === 'LLM_INVALID_RESPONSE'
        ) {
          diagnose(error, 'content', 'invalid_content');
        }

        throw error;
      }

      throw new ServiceUnavailableException({ errorCode: 'LLM_PROVIDER_UNAVAILABLE' });
    } finally {
      if (reservation) {
        try {
          reservation.release();
        } catch {
          /* Failed cleanup leaves the reservation held. */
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
