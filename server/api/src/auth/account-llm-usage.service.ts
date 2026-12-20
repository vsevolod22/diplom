import { Inject, Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { AuthStore } from './auth.store.js';
import { LlmQuotaRuntime } from '../llm/quota-runtime.js';
import type { LifetimeBudget } from '../llm/quota-ledger.js';

export type AccountLlmUsage = { subject: string } & (
  | { available: true; lifetimeBudget: LifetimeBudget }
  | { available: false; reason: 'unavailable' }
);

@Injectable()
export class AccountLlmUsageService {
  constructor(
    @Inject(AuthStore) private readonly auth: AuthStore,
    @Inject(LlmQuotaRuntime) private readonly quotas: LlmQuotaRuntime,
  ) {}

  private subject(token: string | null): string {
    let user;
    try {
      user = this.auth.userForToken(token ?? '');
    } catch {
      throw new ServiceUnavailableException({ errorCode: 'AUTH_UNAVAILABLE' });
    }

    if (!user) {
      throw new UnauthorizedException({ errorCode: 'UNAUTHORIZED' });
    }

    return user.id;
  }

  async usage(token: string | null): Promise<AccountLlmUsage> {
    const subject = this.subject(token);
    let result: AccountLlmUsage;
    try {
      const lifetimeBudget = await this.quotas.accountLifetimeBudget(subject);
      result = { subject, available: true, lifetimeBudget };
    } catch {
      result = { subject, available: false, reason: 'unavailable' };
    }

    // Recheck even on quota failure: logout/expiry across an async read must not
    // turn into a successful authenticated response or disclose another owner.
    if (this.subject(token) !== subject) {
      throw new UnauthorizedException({ errorCode: 'UNAUTHORIZED' });
    }

    return result;
  }
}
