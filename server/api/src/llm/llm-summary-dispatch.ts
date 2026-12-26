import { GITHUB_LUNA_LIFETIME_LIMIT } from './github-luna.js';
import { assertSummaryDeadline, stoppedRequest } from './llm-summary-deadline.js';
import type { ReservedSummary } from './llm-summary-publication.js';
import type { RuntimeAttempt } from './provider-runtime-contract.js';
import type { QuotaLedger } from './quota-ledger.js';
import { quotaUnavailable } from './quota-policy.js';
import type { SummaryAttemptState } from './summary-attempt.js';
import { SUMMARY_STORAGE } from './summary-record.js';
import { prepareSummaryCandidate, requestBinding } from './summary-request.js';
import type { SummaryResponse } from './summary-result-cache.js';

// Quota reservation and dispatch enter the same synchronous guards independently.
function withReservedSummary(reserved: ReservedSummary, ledger: QuotaLedger, action: () => void) {
  const { access, scanId, store, storageReservation, expiresAt } = reserved;
  access.withCurrent(reserved, () => {
    assertSummaryDeadline(expiresAt);
    store.guardSummaryReservation(
      access.identity.subject,
      scanId,
      storageReservation,
      () =>
        ledger.withBusyTimeout(Math.min(SUMMARY_STORAGE.busyMs, ledger.policy.busyMs), () => {
          assertSummaryDeadline(expiresAt);
          action();
        }),
      access.sourceFindingId,
    );
  });
}

function beforeSummarySend(reserved: ReservedSummary) {
  const { access, scanId, expiresAt, store, storageReservation, signal } = reserved;
  access.withCurrent(
    reserved,
    () => {
      assertSummaryDeadline(expiresAt);
      store.guardSummaryReservation(
        access.identity.subject,
        scanId,
        storageReservation,
        () => {},
        access.sourceFindingId,
      );
    },
    'held',
  );
  // Check again after COMMIT and timeout restoration while dispatch can still be compensated.
  assertSummaryDeadline(expiresAt);

  if (signal.aborted) {
    throw stoppedRequest(signal);
  }
}

export function prepareSummaryDispatch(
  reserved: ReservedSummary,
  ledger: QuotaLedger,
  state: SummaryAttemptState,
) {
  const { access, scanId, report, policy, signal, expiresAt, store, storageReservation } = reserved;
  const source = access.sourceFindingId !== undefined;

  if (source && ledger.policy.lifetimeUserCostMicros !== GITHUB_LUNA_LIFETIME_LIMIT) {
    throw quotaUnavailable();
  }

  const selected = prepareSummaryCandidate(report, policy, ledger.policy.requestInput);
  let prepared = selected.prepared;
  let attempt: RuntimeAttempt<SummaryResponse> | undefined;

  function release() {
    const active = attempt;
    attempt = undefined;
    try {
      active?.release();
    } catch {
      /* A dispatched or settled attempt cannot be refunded by release. */
    }
  }

  function start() {
    withReservedSummary(reserved, ledger, () => {
      // Capture the attempt before the outer guards commit: even their failure needs cleanup.
      attempt = prepared.reserveAttempt(
        ledger,
        requestBinding(access.identity.subject, scanId, report, policy, prepared),
      );
    });

    if (!attempt) {
      throw quotaUnavailable();
    }

    assertSummaryDeadline(expiresAt);
    const boundAttempt = attempt;
    const operation = Promise.resolve().then(() =>
      boundAttempt.generate(
        signal,
        (dispatchAndSend) =>
          withReservedSummary(reserved, ledger, () => {
            if (signal.aborted) {
              throw stoppedRequest(signal);
            }

            dispatchAndSend();
          }),
        () => {
          state.observed = true;
        },
        () => {
          beforeSummarySend(reserved);
          state.dispatched = true;
        },
      ),
    );

    return state.track(operation);
  }

  function correct(error: unknown, index: number) {
    if (!state.canCorrect(error, policy, source, index)) {
      throw error;
    }

    // Reuse the selection, storage token and original deadline. A cancellation
    // or an expired reservation must prevent a second paid request.
    access.withCurrent(reserved, () => {
      assertSummaryDeadline(expiresAt);
      store.guardSummaryReservation(access.identity.subject, scanId, storageReservation, () => {});
    });
    release();
    prepared = policy.prepareSummaryCorrection(selected.report);
  }

  return { selectedReport: selected.report, start, correct, release };
}
