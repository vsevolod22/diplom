import { z } from 'zod';
import {
  EMAIL_HINT,
  normalizeAuthEmail,
  PASSWORD_HINT,
  validAuthEmail,
  validAuthPassword,
} from './accountSecurity';
import { retryAfterDeadline } from './retryAfter';

const user = z.object({ id: z.string(), email: z.string().refine(validAuthEmail) });
export type DemoUser = z.infer<typeof user>;

/** HTTP 429 from the credential endpoints; retryAt is null when Retry-After is absent/invalid. */
export class AuthRateLimitError extends Error {
  constructor(
    message: string,
    readonly retryAt: number | null,
  ) {
    super(message);
    this.name = 'AuthRateLimitError';
  }
}

async function authRequest(path: string, options?: RequestInit): Promise<Response> {
  return fetch(`/api/v1/auth/${path}`, {
    ...options,
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    headers: options?.body ? { 'Content-Type': 'application/json' } : undefined,
  });
}

export async function currentDemoUser(signal?: AbortSignal): Promise<DemoUser | null> {
  const response = await authRequest('me', { signal });

  if (response.status === 401) {
    return null;
  }

  if (!response.ok) {
    throw new Error('Не удалось проверить вход.');
  }

  return user.parse(await response.json());
}

export async function submitDemoCredentials(
  action: 'register' | 'login',
  email: string,
  password: string,
): Promise<DemoUser> {
  const normalizedEmail = normalizeAuthEmail(email);

  if (!normalizedEmail) {
    throw new Error(EMAIL_HINT);
  }

  if (!validAuthPassword(password)) {
    throw new Error(PASSWORD_HINT);
  }

  const failed =
    action === 'register'
      ? 'Не удалось создать аккаунт. Попробуйте позже.'
      : 'Не удалось войти. Попробуйте позже.';
  const response = await authRequest(action, {
    method: 'POST',
    body: JSON.stringify({ email: normalizedEmail, password }),
  }).catch(() => {
    throw new Error(failed);
  });

  if (!response.ok) {
    if (action === 'register' && response.status === 409) {
      throw new Error('Не удалось создать аккаунт. Попробуйте войти.');
    }

    if (response.status === 401) {
      throw new Error('Неверный email или пароль.');
    }

    if (response.status === 429) {
      throw new AuthRateLimitError('Слишком много попыток. Попробуйте позже.', retryAfterDeadline(response));
    }

    if (response.status === 400) {
      throw new Error('Проверьте email и пароль.');
    }

    throw new Error(failed);
  }

  const parsed = user.safeParse(await response.json().catch(() => null));

  if (!parsed.success) {
    throw new Error(failed);
  }

  return parsed.data;
}

// The same cookie is used by the account and all scan routes, even across remounts.
const logoutListeners = new Set<() => void>();
let logoutRequest: Promise<void> | null = null;

export function subscribeLogout(listener: () => void) {
  logoutListeners.add(listener);

  return () => {
    logoutListeners.delete(listener);
  };
}

export function isLogoutPending() {
  return logoutRequest !== null;
}

export function logoutDemoUser(signal?: AbortSignal): Promise<void> {
  if (logoutRequest) {
    return logoutRequest;
  }

  logoutRequest = authRequest('logout', { method: 'POST', body: '{}', signal })
    .catch(() => null)
    .then((response) => {
      if (!response?.ok) {
        throw new Error('Не удалось выйти. Повторите попытку.');
      }
    })
    .finally(() => {
      logoutRequest = null;
      logoutListeners.forEach((notify) => notify());
    });
  logoutListeners.forEach((notify) => notify());

  return logoutRequest;
}
