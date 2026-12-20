import type { Client, RequestConfig, ResponseConfig } from '../browser/request-client';
import { listBrowserScans } from '../generated/browser/client/listBrowserScans';
import { assertAnalystReviewRoute, parseAnalystReview, parseAnalystReviewCommand } from './analystReview';
import {
  ReportCursorResetError,
  ReportQueryError,
  ReportViewContractError,
  reportViewSearch,
} from './reportView';
import { parseImageFailureDetail, type ImageFailureDetail } from './imageFailure';
import { parseScanDependencies } from './scanDependencies';
import {
  BROWSER_SCANS_PATH,
  parseCurrentList,
  parseCurrentResults,
  parseCurrentSbom,
  parseCurrentVuln,
  parseCurrentStatus,
  parseScanReceipt,
  parseScanEventHint,
  sameOriginScanUrl,
  parseScanListCursor,
  ScanListIdentityError,
  type ScanTransport,
} from './scanTransport';

export class ScanAccessError extends Error {
  constructor(readonly status: 401 | 403) {
    super(status === 401 ? 'Сессия недействительна' : 'Аккаунту не выдано разрешение на реальные сканы');
  }
}

export class ScanNotFoundError extends Error {
  constructor() {
    super('Скан недоступен');
  }
}

export class ScanHttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | null,
    readonly retryAfterSeconds: number | null = null,
    readonly limitReason: 'rate' | 'concurrency' | 'capacity' | null = null,
    readonly failureDetail?: ImageFailureDetail,
    readonly retryAfterConfirmed = false,
  ) {
    super(status === 409 ? 'Отмена невозможна в текущем состоянии' : 'Запрос скана не выполнен');
  }
}

export async function scanResponseError(response: Response): Promise<Error> {
  if (response.status === 401 || response.status === 403) {
    return new ScanAccessError(response.status);
  }

  const payload: unknown = await response.json().catch(() => null);
  const body =
    payload && typeof payload === 'object' && !Array.isArray(payload)
      ? (payload as Record<string, unknown>)
      : {};
  const code = typeof body.errorCode === 'string' && body.errorCode.length <= 64 ? body.errorCode : null;
  let failureDetail: ImageFailureDetail | undefined;

  if (Object.hasOwn(body, 'failureDetail')) {
    try {
      failureDetail = parseImageFailureDetail(body.failureDetail);
    } catch {
      /* Reject malformed optional evidence without losing HTTP authorization/rate-limit gates. */
    }
  }

  if (response.status !== 429) {
    return new ScanHttpError(response.status, code, null, null, failureDetail);
  }

  const header = response.headers?.get('Retry-After');
  const seconds = body.retryAfterSeconds;
  const valid =
    typeof seconds === 'number' &&
    Number.isInteger(seconds) &&
    seconds >= 1 &&
    seconds <= 60 &&
    header === String(seconds);
  const limitReason =
    valid &&
    ((code === 'IMAGE_SEARCH_RATE_LIMITED' && ['rate', 'concurrency'].includes(String(body.limitReason))) ||
      (code === 'IMAGE_SEARCH_CAPACITY' && body.limitReason === 'capacity'))
      ? (body.limitReason as 'rate' | 'concurrency' | 'capacity')
      : null;
  // Unknown/malformed timing must never become an immediate retry.
  const retryAfterConfirmed = valid && (code === 'SCAN_CAPACITY' || limitReason !== null);

  return new ScanHttpError(
    429,
    code,
    retryAfterConfirmed ? seconds : 60,
    limitReason,
    failureDetail,
    retryAfterConfirmed,
  );
}

function analystReviewPath(scanId: string, findingId: string): string {
  assertAnalystReviewRoute(scanId, findingId);

  return `${BROWSER_SCANS_PATH}/${scanId}/vuln/${findingId}/review`;
}

/** Session-bound, same-origin cookie transport. The server enforces authorization for every request. */
export function createAuthorizedScanTransport(session: {
  subject: string;
  currentSubject: () => string | null;
  onUnauthorized?: () => void;
}): ScanTransport {
  if (!session.subject) {
    throw new Error('Неизвестный субъект');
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

    if (session.currentSubject() !== session.subject) {
      throw new Error('Сессия изменилась: ответ отклонён');
    }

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

        if (session.currentSubject() !== session.subject) {
          throw new Error('Сессия изменилась: ответ отклонён');
        }

        throw error;
      }

      if (response.status === 409) {
        throw new Error('Отмена невозможна в текущем состоянии');
      }

      throw new Error('Запрос скана не выполнен');
    }

    const value: unknown = await response.json();

    if (session.currentSubject() !== session.subject) {
      throw new Error('Сессия изменилась: ответ отклонён');
    }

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
  async function reportRequest<T>(
    path: string,
    signal: AbortSignal | undefined,
    decode: (value: unknown) => T,
  ): Promise<T> {
    try {
      return decode(await request(path, signal));
    } catch (error) {
      if (error instanceof ScanHttpError && error.status === 400) {
        if (error.code === 'INVALID_REPORT_QUERY') {
          throw new ReportQueryError();
        }

        if (error.code === 'INVALID_PAGINATION') {
          throw new ReportViewContractError();
        }
      }

      if (
        error instanceof ScanHttpError &&
        ((error.status === 400 && error.code === 'REPORT_CURSOR_QUERY_MISMATCH') ||
          (error.status === 409 && error.code === 'REPORT_CURSOR_STALE'))
      ) {
        throw new ReportCursorResetError();
      }

      if (error instanceof SyntaxError) {
        throw new ReportViewContractError();
      }

      throw error;
    }
  }

  return {
    kind: 'live',
    capabilities: { list: true, create: true, cancel: true, events: true },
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

      if (session.currentSubject() !== session.subject) {
        throw new Error('Сессия изменилась: ответ отклонён');
      }

      const page = parseCurrentList(response.data);

      if (page.scans.length > 50) {
        throw new ScanListIdentityError();
      }

      if (page.nextCursor !== null) {
        const next = parseScanListCursor(page.nextCursor);

        if (previous && (next.bound !== previous.bound || next.last >= previous.last)) {
          throw new ScanListIdentityError();
        }
      }

      return page;
    },
    async get(id, signal) {
      const path = sameOriginScanUrl(`${BROWSER_SCANS_PATH}/${encodeURIComponent(id)}`, id);

      return parseCurrentStatus(await request(path, signal, undefined, 'status'));
    },
    async results(id, cursor, signal, query) {
      const path = sameOriginScanUrl(
        `${BROWSER_SCANS_PATH}/${encodeURIComponent(id)}/results`,
        id,
        '/results',
      );

      if (query) {
        return reportRequest(`${path}?${reportViewSearch('secret', query, cursor)}`, signal, (value) =>
          parseCurrentResults(value, query, cursor),
        );
      }

      if (cursor && !/^(0|[1-9]\d{0,5})$/.test(cursor)) {
        throw new Error('Недопустимая страница');
      }

      return parseCurrentResults(
        await request(`${path}?limit=50${cursor ? `&cursor=${cursor}` : ''}`, signal),
      );
    },
    async sbom(id, cursor, signal, query) {
      const path = sameOriginScanUrl(`${BROWSER_SCANS_PATH}/${encodeURIComponent(id)}/sbom`, id, '/sbom');

      if (query) {
        return reportRequest(`${path}?${reportViewSearch('sbom', query, cursor)}`, signal, (value) =>
          parseCurrentSbom(value, query, cursor),
        );
      }

      if (cursor !== undefined && !/^(0|[1-9]\d{0,5})$/.test(cursor)) {
        throw new Error('Недопустимая страница');
      }

      return parseCurrentSbom(
        await request(`${path}?limit=50${cursor === undefined ? '' : `&cursor=${cursor}`}`, signal),
      );
    },
    async dependencies(id, signal) {
      const path = sameOriginScanUrl(
        `${BROWSER_SCANS_PATH}/${encodeURIComponent(id)}/sbom/dependencies`,
        id,
        '/sbom/dependencies',
      );

      return parseScanDependencies(await request(path, signal), id);
    },
    async vuln(id, cursor, signal, query) {
      const path = sameOriginScanUrl(`${BROWSER_SCANS_PATH}/${encodeURIComponent(id)}/vuln`, id, '/vuln');

      if (query) {
        return reportRequest(`${path}?${reportViewSearch('vuln', query, cursor)}`, signal, (value) =>
          parseCurrentVuln(value, query, cursor),
        );
      }

      if (cursor !== undefined && !/^(0|[1-9]\d{0,5})$/.test(cursor)) {
        throw new Error('Недопустимая страница');
      }

      return parseCurrentVuln(
        await request(`${path}?limit=50${cursor === undefined ? '' : `&cursor=${cursor}`}`, signal),
      );
    },
    analystReview: {
      async read(scanId, findingId, signal) {
        const path = analystReviewPath(scanId, findingId);

        return parseAnalystReview(await request(path, signal), scanId, findingId);
      },
      async save(scanId, findingId, body, signal) {
        const path = analystReviewPath(scanId, findingId);
        const command = parseAnalystReviewCommand(body);

        return parseAnalystReview(await request(path, signal, command), scanId, findingId, command);
      },
    },
    async create(intent) {
      if (
        !intent.checks.length ||
        intent.checks.length > 4 ||
        intent.checks.some(
          (check, index) =>
            !['secret', 'sbom', 'vuln', 'config'].includes(check) ||
            (index > 0 &&
              ['secret', 'sbom', 'vuln', 'config'].indexOf(intent.checks[index - 1]) >=
                ['secret', 'sbom', 'vuln', 'config'].indexOf(check)),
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
      source.addEventListener('open', () => {
        if (closed) {
          return;
        }

        if (session.currentSubject() !== session.subject) {
          close();

          return;
        }

        clearTimeout(reconnectDeadline);
        reconnectDeadline = undefined;
        onOpen();
      });
      source.addEventListener('scan', (event) => {
        if (closed) {
          return;
        }

        if (session.currentSubject() !== session.subject) {
          close();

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
        if (closed) {
          return;
        }

        if (session.currentSubject() !== session.subject) {
          close();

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
