import { ScanAccessError, ScanHttpError, scanResponseError } from './scanHttpError';

export type ScanWait = {
  until: number;
  reason: 'rate' | 'concurrency' | 'capacity' | 'admission';
  localPause?: boolean;
};
// Wait for the eligibility service (13 s) and the ingress (15 s) before giving up locally.
export const ELIGIBILITY_REQUEST_TIMEOUT_MS = 18_000;

/** One mounted subject/session owns this coordinator; no cached hint authorizes a POST. */
export class EligibilityClient {
  private flight: { key: string; promise: Promise<unknown>; controller: AbortController } | null = null;
  private lastCompleted = -Infinity;
  private lastFocus = -Infinity;
  private wait: ScanWait | null = null;
  private accessError: ScanAccessError | null = null;
  private sessionRechecked = false;
  private retired = false;

  constructor(
    private readonly current: () => boolean,
    private readonly onWait: (wait: ScanWait) => void,
  ) {}

  focusAllowed(): boolean {
    const now = Date.now();

    if (
      this.retired ||
      this.accessError ||
      (this.wait && this.wait.until > now) ||
      this.flight ||
      now - this.lastCompleted < 5000 ||
      now - this.lastFocus < 5000
    ) {
      return false;
    }

    this.lastFocus = now;

    return true;
  }

  activate(): void {
    this.retired = false;
  }
  retire(): void {
    this.retired = true;
    this.flight?.controller.abort();
  }

  confirmSession(): void {
    if (!this.retired && this.current() && this.accessError?.status === 401) {
      this.sessionRechecked = true;
    }
  }

  requiresExplicitRetry(): boolean {
    return this.accessError !== null;
  }

  recordDenial(status: 401 | 403): void {
    this.setAccessError(new ScanAccessError(status));
  }

  private setAccessError(error: ScanAccessError | null): void {
    this.accessError = error;
    this.sessionRechecked = false;
  }

  request(
    imageReference: string,
    checks: readonly string[],
    fresh = false,
    consumerCurrent: () => boolean = () => true,
  ): Promise<unknown> {
    return this.read(imageReference, checks, fresh, consumerCurrent);
  }

  async retryAuthorization<T>(
    imageReference: string,
    checks: readonly string[],
    validate: (value: unknown) => T,
    consumerCurrent: () => boolean = () => true,
  ): Promise<T> {
    // Keep the denial latched for automatic previews until an explicit, validated retry succeeds.
    const result = validate(await this.read(imageReference, checks, true, consumerCurrent, true));

    if (this.retired || !this.current() || !consumerCurrent()) {
      throw new Error('Сессия или цель изменилась');
    }

    this.setAccessError(null);

    return result;
  }

  private assertReadAllowed(consumerCurrent: () => boolean, explicitRetry: boolean): void {
    // Cleanup invalidates queued consumers, not the shared active server read.
    if (!consumerCurrent()) {
      throw new DOMException('Проверка больше не нужна', 'AbortError');
    }

    if (this.retired || !this.current()) {
      throw new Error('Сессия изменилась');
    }

    if (this.accessError) {
      const canRetry = explicitRetry && (this.accessError.status === 403 || this.sessionRechecked);

      if (!canRetry) {
        throw this.accessError;
      }
    }

    if (this.wait && this.wait.until > Date.now()) {
      this.onWait(this.wait);
      throw new ScanHttpError(
        429,
        'IMAGE_SEARCH_RATE_LIMITED',
        Math.max(1, Math.ceil((this.wait.until - Date.now()) / 1000)),
        this.wait.reason === 'admission' ? null : this.wait.reason,
      );
    }
  }

  private async read(
    imageReference: string,
    checks: readonly string[],
    fresh: boolean,
    consumerCurrent: () => boolean,
    explicitRetry = false,
  ): Promise<unknown> {
    this.assertReadAllowed(consumerCurrent, explicitRetry);
    const key = JSON.stringify([imageReference, checks]);

    if (this.flight) {
      if (!fresh && this.flight.key === key) {
        return this.flight.promise;
      }

      // Changed targets serialize too; aborted browser reads may still occupy server work.
      await this.flight.promise.catch(() => undefined);

      return this.read(imageReference, checks, fresh, consumerCurrent, explicitRetry);
    }

    const controller = new AbortController();
    const promise = this.fetchEligibility(imageReference, checks, controller);
    this.flight = { key, promise, controller };
    try {
      return await promise;
    } finally {
      if (this.flight?.promise === promise) {
        this.flight = null;
      }
    }
  }

  private async fetchEligibility(
    imageReference: string,
    checks: readonly string[],
    controller: AbortController,
  ): Promise<unknown> {
    const { signal } = controller;
    const timeoutError = new DOMException('Истекло время проверки доступности', 'TimeoutError');
    let onAbort: (() => void) | undefined;
    const aborted = new Promise<never>((_, reject) => {
      onAbort = () => reject(signal.reason);
      signal.addEventListener('abort', onAbort, { once: true });
    });
    const timeout = window.setTimeout(() => controller.abort(timeoutError), ELIGIBILITY_REQUEST_TIMEOUT_MS);
    let responseStatus: number | undefined;
    const read = async (): Promise<unknown> => {
      const response = await fetch('/api/v1/browser/scans/images/eligibility', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
        signal,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ imageReference, checks }),
      });
      responseStatus = response.status;

      if (!response.ok) {
        throw await scanResponseError(response);
      }

      return response.json();
    };
    try {
      const result = await Promise.race([read(), aborted]);

      if (this.retired || !this.current()) {
        throw new Error('Сессия изменилась');
      }

      return result;
    } catch (reason) {
      // Respect a known refusal even if its body timed out and Retry-After could not be validated.
      const error = reason === timeoutError && responseStatus === 429 ? new ScanHttpError(429, null) : reason;

      if (!this.retired && this.current()) {
        if (error instanceof ScanAccessError) {
          this.setAccessError(error);
        }

        if (error instanceof ScanHttpError && error.status === 429) {
          this.wait = {
            until: Date.now() + (error.retryAfterSeconds ?? 60) * 1000,
            reason: error.limitReason ?? 'rate',
            localPause: !error.retryAfterConfirmed,
          };
          this.onWait(this.wait);
        }
      }

      throw error;
    } finally {
      if (onAbort) {
        signal.removeEventListener('abort', onAbort);
      }

      window.clearTimeout(timeout);
      this.lastCompleted = Date.now();
    }
  }
}
