import { HttpException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { markGitHubAttemptUsage } from './github-attempt-usage.js';
import { historyUnavailable } from './history-contract.js';
import type { HistoryRuntime } from './history-runtime.js';
import type { HistoryStore } from './history-store.js';
import type { SummaryAccess, SummaryAdmission, SummaryGeneration } from './llm-summary-access.js';
import { assertSummaryDeadline } from './llm-summary-deadline.js';
import { configError } from './openrouter-provider.js';
import { diagnose } from './provider-diagnostic.js';
import type { ProviderRuntimeSnapshot } from './provider-runtime-contract.js';
import type { ReportContext } from './report-contract.js';
import { browserSummaryResponse } from './report-presentation.js';
import { requireCurrentSummary, type SummaryIntent } from './summary-request.js';
import type { SummaryPublication, SummaryResponse } from './summary-result-cache.js';

export type ReservedSummary = SummaryGeneration & {
  access: SummaryAccess;
  store: HistoryStore;
  storageReservation: string;
};

type SummaryResult = {
  report: ReportContext;
  policy: ProviderRuntimeSnapshot;
  value: SummaryResponse;
  intent?: SummaryIntent;
  expiresAt?: number;
};

export function readSavedSummary(history: HistoryRuntime, access: SummaryAccess, scanId: string) {
  return access.withReport(scanId, (report, policy) => {
    // Validate the store before distinguishing an unavailable policy from a missing result.
    const store = history.summaryStore();

    if (!policy?.durableSummary) {
      throw configError();
    }

    const value = store.readSummary(access.identity.subject, report, policy.summaryPolicy);

    if (!value) {
      throw new NotFoundException({ errorCode: 'LLM_SUMMARY_MISSING' });
    }

    return summaryPublication(history, access, { report, policy, value });
  });
}

// Source summaries may be replayed before acquiring capacity or reserving a paid attempt.
export function replaySourceSummary(
  history: HistoryRuntime,
  access: SummaryAccess,
  scanId: string,
  { report, policy, intent }: SummaryAdmission,
  signal: AbortSignal,
) {
  const stored = access.withReport(scanId, (fresh, current) => {
    requireCurrentSummary(report, policy, fresh, current, signal);

    return history.summaryStore().readSummary(access.identity.subject, fresh, policy.summaryPolicy);
  });

  return stored ? { value: stored, report, policy, expiresAt: undefined, intent } : undefined;
}

export function commitSummary(
  reserved: ReservedSummary,
  result: SummaryResponse,
  selected: ReportContext,
  fullReport: boolean,
) {
  const { access, report, policy, expiresAt, intent, store, storageReservation } = reserved;
  access.withCurrent(reserved, () => {});
  const value = browserSummaryResponse(result, report, selected.contextSelection, fullReport, policy);

  // Re-enter the auth/report guards after preparing the response and hold them through commit.
  const stored = access.withCurrent(reserved, (fresh) =>
    store.writeSummary(
      access.identity.subject,
      fresh,
      policy.summaryPolicy,
      JSON.parse(JSON.stringify(value)) as unknown,
      storageReservation,
    ),
  );
  // Commit or compaction may outlast the deadline. The committed result remains available to GET.
  assertSummaryDeadline(expiresAt);

  return { value: stored, report, policy, expiresAt, intent };
}

export function summaryPublication(
  history: HistoryRuntime,
  access: SummaryAccess,
  result: SummaryResult,
  signal?: AbortSignal,
): SummaryPublication {
  const { report, policy, value, expiresAt, intent } = result;
  assertSummaryDeadline(expiresAt);
  const body = JSON.stringify(value);

  return {
    value: JSON.parse(body) as SummaryPublication['value'],
    write: (action) =>
      access.withReport(report.scanId, (fresh, current) => {
        requireCurrentSummary(report, policy, fresh, current, signal);
        // A replaced DB, corrupt row or intervening replacement must invalidate this copy.
        const stored = history
          .summaryStore()
          .readSummary(access.identity.subject, fresh, policy.summaryPolicy);

        if (!stored || JSON.stringify(stored) !== body) {
          return historyUnavailable();
        }

        // The durable read itself can cross expiry, long after the generation timer was cleared.
        access.requirePreference(intent);
        assertSummaryDeadline(expiresAt);
        action();
      }),
  };
}

export function lunaFailure(error: unknown, newEstimate: boolean | undefined) {
  const failure =
    error instanceof HttpException
      ? error
      : new ServiceUnavailableException({ errorCode: 'LLM_UNAVAILABLE' });

  if (newEstimate !== undefined) {
    diagnose(failure, 'publication', 'rejected');
  }

  // Earlier generation errors already carry the real state. A saved replay has no new estimate.
  markGitHubAttemptUsage(failure, newEstimate === true, newEstimate === true);

  return failure;
}
