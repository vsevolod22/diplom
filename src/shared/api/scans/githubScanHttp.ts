import { z } from 'zod';
import { scanSession, subscribeScanSession } from '@/shared/api/auth/scanSession';
import { readGitHubGenerationFailure, type GitHubGenerationFailure } from './githubGenerationFailure';
import { GITHUB_SCANS_PATH } from './githubScanIdentity';

const REQUEST_TIMEOUT_MS = 15_000;

const creationLimit = z.enum(['account-minute', 'account-active', 'github-active', 'capacity']);
export type GitHubCreationLimit = z.infer<typeof creationLimit>;

export class GitHubScanHttpError extends Error {
  constructor(
    readonly status: number,
    readonly generationFailure?: GitHubGenerationFailure,
    readonly retryAt: number | null = null,
    readonly creationLimit?: GitHubCreationLimit,
  ) {
    super('Запрос проверки GitHub не выполнен.');
  }
}

function creationRetryAt(headers: Headers): number | null {
  const value = headers.get('Retry-After');

  if (!value) {
    return null;
  }

  const now = Date.now();
  const isDelta = /^\d+$/.test(value);
  const deadline = isDelta ? now + Number(value) * 1000 : Date.parse(value);

  // Date.parse also accepts numbers and other strings that are not HTTP dates.
  if (!Number.isSafeInteger(deadline) || (!isDelta && new Date(deadline).toUTCString() !== value)) {
    return null;
  }

  return Math.max(now, deadline);
}

export function canRetryGitHubRead(error: unknown): boolean {
  return !(error instanceof GitHubScanHttpError) || error.status === 408 || error.status >= 500;
}

function responseError(response: Response, path: string, hasBody: boolean) {
  const generationFailure =
    hasBody && path.includes('/luna/') ? readGitHubGenerationFailure(response.headers) : undefined;
  const limited = response.status === 429 && path === GITHUB_SCANS_PATH && hasBody;

  return new GitHubScanHttpError(
    response.status,
    generationFailure,
    limited ? creationRetryAt(response.headers) : null,
    limited ? creationLimit.safeParse(response.headers.get('X-Scan-Limit')).data : undefined,
  );
}

export type GitHubScanSession = { subject: string; generation: number };

export function createGitHubScanHttp(session: GitHubScanSession, onUnauthorized?: () => void) {
  function isCurrent() {
    const current = scanSession();

    return current.subject === session.subject && current.generation === session.generation;
  }

  async function request(
    path: string,
    expectedStatus: number,
    callerSignal?: AbortSignal,
    body?: object,
    timeoutMs = REQUEST_TIMEOUT_MS,
  ): Promise<unknown> {
    if (!isCurrent()) {
      throw new DOMException('Сессия изменилась', 'AbortError');
    }

    const sessionAbort = new AbortController();
    const unsubscribe = subscribeScanSession(() => sessionAbort.abort());
    const timeout = AbortSignal.timeout(timeoutMs);
    const signal = AbortSignal.any(
      callerSignal ? [callerSignal, sessionAbort.signal, timeout] : [sessionAbort.signal, timeout],
    );
    try {
      signal.throwIfAborted();
      const hasBody = body !== undefined;
      const response = await fetch(path, {
        method: hasBody ? 'POST' : 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
        signal,
        ...(hasBody
          ? {
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(body),
            }
          : {}),
      });
      signal.throwIfAborted();

      if (response.status !== expectedStatus) {
        void response.body?.cancel().catch(() => undefined);

        if (response.status === 401 && isCurrent()) {
          onUnauthorized?.();
        }

        throw responseError(response, path, hasBody);
      }

      const value: unknown = await response.json();
      signal.throwIfAborted();

      return value;
    } finally {
      unsubscribe();
    }
  }

  return { isCurrent, request };
}
