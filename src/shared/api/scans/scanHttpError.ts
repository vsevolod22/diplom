import { parseImageFailureDetail, type ImageFailureDetail } from './imageFailure';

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

function optionalFailureDetail(body: Record<string, unknown>) {
  if (!Object.hasOwn(body, 'failureDetail')) {
    return undefined;
  }

  try {
    return parseImageFailureDetail(body.failureDetail);
  } catch {
    // Malformed optional evidence must not hide an authorization or rate-limit failure.
    return undefined;
  }
}

function rateLimitError(
  body: Record<string, unknown>,
  code: string | null,
  header: string | null,
  failureDetail: ImageFailureDetail | undefined,
) {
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
      ? (body.limitReason as ScanHttpError['limitReason'])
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
  const failureDetail = optionalFailureDetail(body);

  return response.status === 429
    ? rateLimitError(body, code, response.headers?.get('Retry-After'), failureDetail)
    : new ScanHttpError(response.status, code, null, null, failureDetail);
}
