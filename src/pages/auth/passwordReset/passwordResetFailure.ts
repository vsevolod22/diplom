import type { RateLimitWait } from '@/features/auth/model/useRateLimitWait';
import { AuthSecurityError, securityErrorMessage } from '@/shared/api/auth/accountSecurity';
import type { PasswordResetMode } from './usePasswordResetDraft';

export function passwordResetFailure(
  reason: unknown,
  mode: PasswordResetMode,
): { limit: RateLimitWait } | { message: string } {
  const message = securityErrorMessage(reason);

  if (!(reason instanceof AuthSecurityError) || reason.code === 'UNKNOWN') {
    return { message };
  }

  if (reason.code === 'RATE_LIMITED') {
    const now = Date.now();

    return {
      limit:
        reason.retryAt !== null
          ? { retryAt: Math.max(now, reason.retryAt), deadlineKnown: true }
          : { retryAt: now + 60_000, deadlineKnown: false },
    };
  }

  return { message: mode === 'confirm' ? `Пароль не сохранён. ${message}` : message };
}
