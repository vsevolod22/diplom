import { imageFailureDetail, type ImageFailureDetail } from '../oci/image-failure.js';
import type { Identity } from '../security/identity.js';
import { eligibilityLimit, type eligibilityResponse } from './scan-responses.js';

// Leave time to send a structured response before the browser ingress's 15 s deadline.
const ELIGIBILITY_DEADLINE_MS = 13_000;

type EligibilityResult = ReturnType<typeof eligibilityResponse>;
type EligibilityRate = { until: number; count: number; active: number };

export class EligibilityProbes {
  private readonly rates = new Map<string, EligibilityRate>();
  private active = 0;

  // Unsupported requests count towards the rate limit, but only probes occupy a slot.
  charge(identity: Identity, now: number): EligibilityRate {
    for (const [subject, rate] of this.rates) {
      if (!rate.active && rate.until <= now) {
        this.rates.delete(subject);
      }
    }
    let rate = this.rates.get(identity.subject);

    if (!rate) {
      if (this.rates.size >= 1024) {
        throw eligibilityLimit('capacity', 60);
      }

      rate = { until: now + 60_000, count: 0, active: 0 };
      this.rates.set(identity.subject, rate);
    }

    // Keep the entry while old work finishes so rollover preserves active probes.
    if (rate.until <= now) {
      rate.until = now + 60_000;
      rate.count = 0;
    }

    if (++rate.count > 30) {
      throw eligibilityLimit('rate', Math.max(1, Math.min(60, Math.ceil((rate.until - now) / 1000))));
    }

    if (rate.active >= 2 || this.active >= 8) {
      throw eligibilityLimit('concurrency', 1);
    }

    return rate;
  }

  run(
    rate: EligibilityRate,
    check: (signal: AbortSignal) => Promise<EligibilityResult>,
    result: (reason: string, failureDetail?: ImageFailureDetail) => EligibilityResult,
    detailsEnabled: () => boolean,
  ): Promise<EligibilityResult> {
    rate.active++;
    this.active++;
    const controller = new AbortController();
    const timedOut = () =>
      result(
        'SCANNER_UNAVAILABLE',
        detailsEnabled() ? { reason: 'DEADLINE_EXCEEDED', stage: 'inspection' } : undefined,
      );
    let timer: ReturnType<typeof setTimeout>;
    const deadline = new Promise<EligibilityResult>((resolve) => {
      timer = setTimeout(() => {
        controller.abort();
        resolve(timedOut());
      }, ELIGIBILITY_DEADLINE_MS);
    });
    const signal = controller.signal;
    const probe = check(signal)
      .catch((error) =>
        signal.aborted
          ? timedOut()
          : result('SCANNER_UNAVAILABLE', detailsEnabled() ? imageFailureDetail(error) : undefined),
      )
      .finally(() => {
        // A timed-out health check or DB verification occupies its slot until it settles.
        clearTimeout(timer);
        rate.active--;
        this.active--;
      });

    return Promise.race([probe, deadline]);
  }
}
