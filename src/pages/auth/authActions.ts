import type { QueryClient } from '@tanstack/react-query';
import type { NavigateFunction } from 'react-router-dom';
import type { RateLimitWait } from '@/features/auth/model/useRateLimitWait';
import { AuthRateLimitError, logoutDemoUser, submitDemoCredentials } from '@/shared/api/auth/demoAuth';
import {
  invalidateConfirmedBrowserSession,
  revalidateBrowserSession,
} from '@/shared/api/auth/revalidateBrowserSession';
import { scanSession } from '@/shared/api/auth/scanSession';
import type { RegistrationFlow } from './registrationFlow';
import type { AuthOperation } from './useAuthOperation';
import type { CredentialForm } from './useCredentialForm';

export function rateLimitWaitFromDeadline(retryAt: number | null, now = Date.now()): RateLimitWait {
  if (retryAt !== null && retryAt > now) {
    return { retryAt, deadlineKnown: true };
  }

  if (retryAt !== null) {
    return { retryAt: now, deadlineKnown: true };
  }

  // Without a usable Retry-After, pause locally instead of allowing immediate repeats.
  return { retryAt: now + 60_000, deadlineKnown: false };
}

async function register(
  queryClient: QueryClient,
  registration: RegistrationFlow,
  email: string,
  password: string,
) {
  let subject: string | undefined;
  let failure: string | undefined;
  let rateLimit: RateLimitWait | undefined;
  try {
    subject = (await submitDemoCredentials('register', email, password)).id;
  } catch (reason) {
    failure = reason instanceof Error ? reason.message : 'Не удалось создать аккаунт. Попробуйте позже.';

    if (reason instanceof AuthRateLimitError) {
      rateLimit = rateLimitWaitFromDeadline(reason.retryAt);
    }

    registration.update({ busy: true, error: failure, rateLimit });
  }
  let verified: Awaited<ReturnType<typeof revalidateBrowserSession>>;
  try {
    // The response can arrive on the agreement page. Only /me can confirm the cookie it set.
    verified = await revalidateBrowserSession(queryClient);
  } catch {
    // Keep the rejection or show that the new session could not be verified.
  }

  if (!failure && subject && verified?.id === subject && scanSession().subject === subject) {
    registration.update({ busy: false, successGeneration: scanSession().generation });
  } else {
    registration.update({
      busy: false,
      error: failure ?? 'Не удалось подтвердить вход после регистрации. Попробуйте войти.',
      rateLimit,
    });
  }
}

type AuthActionContext = {
  queryClient: QueryClient;
  operation: AuthOperation;
  registration: RegistrationFlow;
  submission: CredentialForm['submission'];
  navigate: NavigateFunction;
  returnTo: string;
};

export async function authenticate(
  action: 'login' | 'register' | 'logout',
  { queryClient, operation, registration, submission, navigate, returnTo }: AuthActionContext,
) {
  if (!operation.available() || (action === 'register' && registration.read().busy)) {
    return;
  }

  if (action !== 'logout' && !submission.validate()) {
    return;
  }

  if (action === 'register') {
    submission.begin();
    await register(queryClient, registration, submission.email, submission.password);

    return;
  }

  const current = operation.claim();
  const initiatingGeneration = scanSession().generation;

  if (action === 'login') {
    submission.begin();
  }

  operation.showPending(action === 'logout' ? 'logout' : null);
  operation.setError('');
  let expectedSubject: string | null = null;
  let failure: unknown = null;
  let failureMessage = '';
  let leaving = false;
  const verificationError =
    action === 'logout' ? 'Не удалось подтвердить выход.' : 'Не удалось подтвердить вход.';
  try {
    if (action === 'logout') {
      await logoutDemoUser();

      if (scanSession().generation === initiatingGeneration) {
        // A confirmed logout retires pending launch keys even if the follow-up GET is unavailable.
        await invalidateConfirmedBrowserSession(queryClient);
      }
    } else {
      expectedSubject = (await submitDemoCredentials(action, submission.email, submission.password)).id;
    }
  } catch (reason) {
    failure = reason;
    failureMessage = reason instanceof Error ? reason.message : verificationError;

    if (current() && action === 'login') {
      operation.setError(failureMessage);

      if (reason instanceof AuthRateLimitError) {
        submission.setRateLimit(rateLimitWaitFromDeadline(reason.retryAt));
      }
    }
  }
  try {
    // Do not publish the POST payload. Even a lost/late reply may have set a server cookie.
    const verified = await revalidateBrowserSession(queryClient);

    if (!current()) {
      return;
    }

    if (failure && (action !== 'logout' || verified)) {
      operation.setError(failureMessage);
    } else if (verified === undefined || (verified?.id ?? null) !== expectedSubject) {
      operation.setError(verificationError);
    } else {
      submission.clearPassword();
      navigate(action === 'logout' ? '/login' : returnTo, { replace: true });
      leaving = true;
    }
  } catch {
    if (current()) {
      operation.setError(action === 'logout' ? verificationError : failureMessage || verificationError);
    }
  } finally {
    if (current() && !leaving) {
      operation.release();
    }
  }
}
