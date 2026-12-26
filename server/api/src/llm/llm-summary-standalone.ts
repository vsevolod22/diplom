import { ConflictException, ForbiddenException } from '@nestjs/common';
import type { Identity } from '../security/identity.js';
import type { BrowserScanLocalOrigin } from './browser-identity.js';
import type { LlmRuntime } from './llm-runtime.js';
import { requireActiveCaller } from './llm-summary-deadline.js';
import type { LlmProvider } from './openrouter-provider.js';
import type { QuotaLedger } from './quota-ledger.js';
import { quotaUnavailable } from './quota-policy.js';
import type { LlmQuotaRuntime } from './quota-runtime.js';
import type { ReportReader } from './report-context.js';
import { selectSummaryReport } from './summary-context.js';
import { requirePublicSummaryReport } from './summary-report-support.js';
import { requireStandaloneSummary, standaloneSummaryPolicy } from './summary-request.js';

type StandaloneAuthority = {
  reports: ReportReader;
  runtime: LlmRuntime;
  localOrigin: BrowserScanLocalOrigin;
};

export function admitStandaloneSummary(
  authorize: () => Identity,
  scanId: string,
  body: unknown,
  { reports, runtime, localOrigin }: StandaloneAuthority,
) {
  // Owner and explicit opt-in precede even provider/key configuration inspection.
  const identity = authorize();
  const report = reports.read(identity, scanId);
  requireStandaloneSummary(body, report);

  if (localOrigin === 'http://127.0.0.1:8081') {
    requirePublicSummaryReport(report);
  }

  const policy = standaloneSummaryPolicy(runtime.policy(), report, body);
  let ledger: QuotaLedger | undefined;
  let reservation: string | undefined;

  function requireCurrent(signal: AbortSignal) {
    requireActiveCaller(signal);
    const current = authorize();

    if (current.subject !== identity.subject || !current.scope.includes('scan:read')) {
      throw new ForbiddenException({ errorCode: 'SCAN_ACCESS_DENIED' });
    }

    if (runtime.policy()?.version !== policy.version) {
      throw new ConflictException({ errorCode: 'LLM_STALE_POLICY' });
    }

    if (reports.read(current, report.scanId).reportVersion !== report.reportVersion) {
      throw new ConflictException({ errorCode: 'LLM_STALE_REPORT' });
    }
  }

  function send(provider: LlmProvider, quotas: LlmQuotaRuntime, signal: AbortSignal) {
    // Only the free-only adapter with both prepared methods opts into quota accounting.
    if (!policy.freeOnly || !provider.prepare || !provider.summarizePrepared) {
      return { sentReport: report, operation: provider.summarize(report, policy, signal) };
    }

    ledger = quotas.ledger();
    const sentReport = selectSummaryReport(report, policy, ledger.policy.requestInput);
    const prepared = provider.prepare(sentReport, policy);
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
    requireCurrent(signal);

    if (!ledger.dispatch(reservation)) {
      throw quotaUnavailable();
    }

    const boundLedger = ledger;
    const boundReservation = reservation;
    let observed = false;
    const operation = provider
      .summarizePrepared(prepared, policy, signal, {
        policy: ledger.policy,
        observe: (observation) => {
          // A late bound receipt may account once, independent of auth and publication.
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

    return { sentReport, operation };
  }

  function release() {
    if (ledger && reservation) {
      try {
        ledger.release(reservation);
      } catch {
        /* Dispatched, settled and faulted attempts retain their durable liability. */
      }
    }
  }

  return { identity, report, policy, requireCurrent, send, release };
}
