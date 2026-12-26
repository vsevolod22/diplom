import { diagnostic } from './provider-diagnostic.js';
import type { ProviderRuntimeSnapshot } from './provider-runtime-contract.js';
import type { SummaryResponse } from './summary-result-cache.js';

type CorrectionPolicy = ProviderRuntimeSnapshot &
  Required<Pick<ProviderRuntimeSnapshot, 'prepareSummaryCorrection'>>;

// Promise.race may return on cancellation while the provider still holds its reservation.
export class SummaryAttemptState {
  dispatched = false;
  observed = false;
  validated = false;
  private outcome: 'pending' | 'fulfilled' | 'rejected' = 'pending';

  get canReleaseStorage() {
    return !this.dispatched || (this.outcome !== 'pending' && this.observed);
  }

  track(operation: Promise<SummaryResponse>) {
    // A correction starts only after the previous attempt settled with a receipt.
    this.dispatched = false;
    this.observed = false;
    this.outcome = 'pending';

    return operation.then(
      (value) => {
        this.outcome = 'fulfilled';

        return value;
      },
      (error) => {
        this.outcome = 'rejected';
        throw error;
      },
    );
  }

  canCorrect(
    error: unknown,
    policy: ProviderRuntimeSnapshot,
    source: boolean,
    index: number,
  ): policy is CorrectionPolicy {
    const detail = diagnostic(error);

    return (
      !source &&
      index === 0 &&
      policy.provider === 'ModuleAPI' &&
      !!policy.prepareSummaryCorrection &&
      this.outcome === 'rejected' &&
      this.observed &&
      detail?.phase === 'content' &&
      detail.reason === 'invalid_json'
    );
  }
}
