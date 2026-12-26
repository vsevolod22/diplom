import type { Client, RequestConfig, ResponseConfig } from '../browser/request-client';
import { listBrowserScans } from '../generated/browser/client/listBrowserScans';
import { createReportTransport } from './httpReportTransport';
import { assertScanListContinuation, parseScanListCursor, ScanListIdentityError } from './scanListCursor';
import { ScanAccessError, ScanHttpError, ScanNotFoundError, scanResponseError } from './scanHttpError';
import {
  BROWSER_SCANS_PATH,
  parseCurrentList,
  parseCurrentStatus,
  parseScanReceipt,
  parseScanEventHint,
  sameOriginScanUrl,
  scanChecks,
  type ScanTransport,
} from './scanTransport';

export { ScanAccessError, ScanHttpError, ScanNotFoundError, scanResponseError };

type ScanSession = {
  subject: string;
  currentSubject: () => string | null;
  onUnauthorized?: () => void;
};

function bindSession(session: ScanSession) {
  function assertResponseSession(): void {
    if (session.currentSubject() !== session.subject) {
      throw new Error('Сессия изменилась: ответ отклонён');
    }
  }

  function request(path: string, signal?: AbortSignal, body?: object): Promise<unknown>;
  function request(
    path: string,
    signal: AbortSignal | undefined,
    body: undefined,
    result: 'status',
  ): Promise<unknown>;
  function request(
    path: string,
    signal: AbortSignal | undefined,
    body: undefined,
    result: 'envelope',
  ): Promise<ResponseConfig>;
  async function request(
    path: string,
    signal?: AbortSignal,
    body?: object,
    result?: 'envelope' | 'status',
  ): Promise<unknown> {
    if (session.currentSubject() !== session.subject) {
      throw new Error('Сессия изменилась: кэш и потоки должны быть очищены');
    }

    const requiresOrigin = path.endsWith('/cancel') || path.endsWith('/review');
    const response = await fetch(path, {
      method: body ? 'POST' : 'GET',
      headers: body
        ? {
            'Content-Type': 'application/json',
            ...(requiresOrigin ? { Origin: window.location.origin } : {}),
          }
        : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal,
      cache: 'no-store',
      credentials: 'same-origin',
      redirect: 'error',
    });

    assertResponseSession();

    if (!response.ok) {
      if (response.status === 401 && !signal?.aborted) {
        session.onUnauthorized?.();
      }

      if (response.status === 401 || response.status === 403) {
        throw new ScanAccessError(response.status);
      }

      if (response.status === 404) {
        throw new ScanNotFoundError();
      }

      if (
        [400, 409, 429, 503].includes(response.status) ||
        (result === 'status' && [500, 502, 504].includes(response.status))
      ) {
        const error = await scanResponseError(response);

        assertResponseSession();

        throw error;
      }

      throw new Error('Запрос скана не выполнен');
    }

    const value: unknown = await response.json();

    assertResponseSession();

    if (result === 'envelope') {
      return {
        data: value,
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      } satisfies ResponseConfig;
    }

    return value;
  }

  return { request, assertResponseSession };
}

function createListTransport({
  request,
  assertResponseSession,
}: ReturnType<typeof bindSession>): Pick<ScanTransport, 'list' | 'listPage'> {
  const sessionBoundClient: Client = async <TData>({
    method,
    url,
    params,
    data,
    headers,
    signal,
  }: RequestConfig): Promise<ResponseConfig<TData>> => {
    if (method !== 'GET' || url !== BROWSER_SCANS_PATH || data !== undefined || headers !== undefined) {
      throw new Error('Недопустимый адрес скана');
    }

    if (!params || typeof params !== 'object' || !('limit' in params) || params.limit !== 50) {
      throw new ScanListIdentityError();
    }

    const cursor = 'cursor' in params ? params.cursor : undefined;

    if (cursor !== undefined && typeof cursor !== 'string') {
      throw new ScanListIdentityError();
    }

    const path = `${url}?limit=${params.limit}${cursor === undefined ? '' : `&cursor=${encodeURIComponent(cursor)}`}`;
    const response = await request(path, signal, undefined, 'envelope');

    // Kubb types the raw JSON; listPage still validates and projects it before returning it to callers.
    return { ...response, data: response.data as TData };
  };

  return {
    async list(signal) {
      const scans = [];
      let cursor: string | null = null;
      // Compatibility for complete-array consumers. The history UI uses listPage instead.
      // Fail closed rather than label a truncated list as complete.
      for (let pageIndex = 0; pageIndex < 100; pageIndex++) {
        const path = `${BROWSER_SCANS_PATH}?limit=100${cursor === null ? '' : `&cursor=${cursor}`}`;
        const page = parseCurrentList(await request(path, signal));
        scans.push(...page.scans);

        if (page.nextCursor === null) {
          return scans;
        }

        if (!page.scans.length || cursor === page.nextCursor) {
          throw new Error('Недопустимая пагинация списка');
        }

        cursor = page.nextCursor;
      }
      throw new Error('Список слишком велик для текущего интерфейса');
    },
    async listPage(cursor, signal) {
      const previous = cursor === undefined ? undefined : parseScanListCursor(cursor);
      const response = await listBrowserScans(
        { params: { limit: 50, ...(cursor === undefined ? {} : { cursor }) } },
        { client: sessionBoundClient, signal },
      );

      assertResponseSession();

      const page = parseCurrentList(response.data);

      if (page.scans.length > 50) {
        throw new ScanListIdentityError();
      }

      assertScanListContinuation(previous, page.nextCursor);

      return page;
    },
  };
}

/** Session-bound, same-origin cookie transport. The server enforces authorization for every request. */
export function createAuthorizedScanTransport(session: ScanSession): ScanTransport {
  if (!session.subject) {
    throw new Error('Неизвестный субъект');
  }

  const http = bindSession(session);
  const { request } = http;

  return {
    kind: 'live',
    capabilities: { list: true, create: true, cancel: true, events: true },
    ...createListTransport(http),
    async get(id, signal) {
      const path = sameOriginScanUrl(`${BROWSER_SCANS_PATH}/${encodeURIComponent(id)}`, id);

      return parseCurrentStatus(await request(path, signal, undefined, 'status'));
    },
    ...createReportTransport(request),
    async create(intent) {
      if (
        !intent.checks.length ||
        intent.checks.length > scanChecks.length ||
        intent.checks.some(
          (check, index) =>
            !scanChecks.includes(check) ||
            (index > 0 && scanChecks.indexOf(intent.checks[index - 1]) >= scanChecks.indexOf(check)),
        )
      ) {
        throw new Error('Недопустимый набор проверок');
      }

      // Ignore receipt URLs: they may point at the internal JWT-only API.
      return parseScanReceipt(await request(BROWSER_SCANS_PATH, undefined, intent));
    },
    subscribeEvents(id, onHint, onError, onOpen) {
      if (session.currentSubject() !== session.subject) {
        throw new Error('Сессия изменилась: поток отклонён');
      }

      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
        throw new Error('Недопустимый адрес скана');
      }

      const path = sameOriginScanUrl(`${BROWSER_SCANS_PATH}/${encodeURIComponent(id)}/events`, id, '/events');
      // Native EventSource sends same-origin HttpOnly cookies and reconnects with Last-Event-ID.
      // Never use receipt URLs, tokens, or event data as a cached status.
      const source = new EventSource(path);
      let closed = false;
      let reconnectDeadline: ReturnType<typeof setTimeout> | undefined;
      const close = () => {
        if (closed) {
          return;
        }

        closed = true;
        clearTimeout(reconnectDeadline);
        source.close();
      };
      const canHandleEvent = (): boolean => {
        if (closed) {
          return false;
        }

        if (session.currentSubject() !== session.subject) {
          close();

          return false;
        }

        return true;
      };

      source.addEventListener('open', () => {
        if (!canHandleEvent()) {
          return;
        }

        clearTimeout(reconnectDeadline);
        reconnectDeadline = undefined;
        onOpen();
      });
      source.addEventListener('scan', (event) => {
        if (!canHandleEvent()) {
          return;
        }

        try {
          if (parseScanEventHint(JSON.parse((event as MessageEvent).data), id)) {
            onHint();
          }
        } catch {
          /* Malformed hints cannot replace the GET snapshot. */
        }
      });
      source.addEventListener('error', () => {
        if (!canHandleEvent()) {
          return;
        }

        onError();
        // Allow native Last-Event-ID reconnect, but do not retry a rejected stream forever.
        reconnectDeadline ??= setTimeout(close, 15_000);
      });

      return close;
    },
    async cancel(id) {
      if (!/^[A-Za-z0-9-]+$/.test(id)) {
        throw new Error('Недопустимый адрес скана');
      }

      const path = `${sameOriginScanUrl(`${BROWSER_SCANS_PATH}/${encodeURIComponent(id)}`, id)}/cancel`;
      const value = await request(path, undefined, {});

      if (
        value === null ||
        typeof value !== 'object' ||
        Array.isArray(value) ||
        Object.keys(value).length !== 2 ||
        !Object.hasOwn(value, 'scanId') ||
        !Object.hasOwn(value, 'state') ||
        (value as { scanId: unknown }).scanId !== id ||
        (value as { state: unknown }).state !== 'cancelled'
      ) {
        throw new Error('Недопустимый ответ отмены');
      }
    },
  };
}
