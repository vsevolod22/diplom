interface WindowLocationLike {
  location: {
    protocol: string;
    host: string;
  };
}

type WsUrlQueryValue = string | number | boolean;
type WsUrlQueryRecord = Record<string, WsUrlQueryValue | null | undefined>;

/**
 * Подставляется вместо секретных значений в WS-логах.
 */
export const WS_LOG_REDACTED_VALUE = '***';

const SECRET_KEY_PATTERN = /(access_?token|refresh_?token|authorization|token|auth|cookie)/i;
const KEY_VALUE_SECRET_PATTERN =
  /((?:^|[\s,{])(?:access_?token|refresh_?token|authorization|token)\s*[:=]\s*)([^\s,;]+)/gi;
const BEARER_SECRET_PATTERN = /(bearer\s+)([^\s,;]+)/gi;
const URL_PATTERN = /\bws[s]?:\/\/[^\s"']+/gi;
const MAX_SANITIZE_DEPTH = 5;

/**
 * Описывает источники, из которых можно получить базовый WS URL.
 * Позволяет передать явный адрес, runtime-конфиг и fallback на `window.location`.
 */
export interface ResolveWsBaseUrlCandidateOptions {
  explicitBaseUrl?: string | null;
  runtimeBaseUrl?: string;
  allowWindowLocationFallback?: boolean;
  windowLike?: WindowLocationLike;
}

/**
 * Описывает опции для сборки query-строки WebSocket URL.
 * Позволяет передать произвольные query-параметры и access token.
 */
export interface CreateWsSearchParamsOptions {
  query?: WsUrlQueryRecord;
  accessToken?: string | null;
  accessTokenParamName?: string;
}

const resolveWindowLike = (): WindowLocationLike | undefined => {
  if (typeof window === 'undefined') {
    return undefined;
  }

  return window;
};

/**
 * Строит WS base URL из `window.location` с учетом `ws` или `wss` схемы.
 * Принимает объект, похожий на `window`, возвращает строку адреса или `undefined`.
 */
export const resolveWindowLocationWsBaseUrl = (
  windowLike: WindowLocationLike | undefined,
): string | undefined => {
  if (!windowLike) {
    return undefined;
  }

  const wsScheme = `ws${windowLike.location.protocol === 'https:' ? 's' : ''}`;
  return `${wsScheme}://${windowLike.location.host}`;
};

/**
 * Выбирает итоговый базовый WS URL из явного значения, runtime-конфига или `window.location`.
 * Принимает объект `ResolveWsBaseUrlCandidateOptions`, возвращает строку base URL или бросает ошибку.
 */
export const resolveWsBaseUrlCandidate = ({
  explicitBaseUrl,
  runtimeBaseUrl,
  allowWindowLocationFallback = false,
  windowLike,
}: ResolveWsBaseUrlCandidateOptions): string => {
  const resolvedBaseUrl = explicitBaseUrl ?? runtimeBaseUrl;

  if (resolvedBaseUrl) {
    return resolvedBaseUrl;
  }

  if (allowWindowLocationFallback) {
    // Использует адрес текущего окна только при явном разрешении fallback.
    const windowLocationBaseUrl = resolveWindowLocationWsBaseUrl(windowLike ?? resolveWindowLike());
    if (windowLocationBaseUrl) {
      return windowLocationBaseUrl;
    }
  }

  throw new Error('WS_BASE_URL is not configured');
};

/**
 * Проверяет, что значение можно обходить как объект лог-контекста.
 * Принимает произвольное значение, возвращает type guard для записи `Record<string, unknown>`.
 */
export const isWsLogRecord = (value: unknown): value is Record<string, unknown> => {
  return typeof value === 'object' && value !== null;
};

/**
 * Определяет, содержит ли имя поля секретные данные для маскировки.
 * Принимает ключ объекта или query-параметра, возвращает `true` для чувствительных полей.
 */
export const isWsSecretKey = (key: string): boolean => {
  return SECRET_KEY_PATTERN.test(key);
};

const sanitizeUrlQueryPart = (rawUrl: string): string => {
  return rawUrl.replace(/([?&])([^=&]+)=([^&#]*)/g, (match, prefix, rawKey) => {
    const decodedKey = decodeURIComponent(rawKey);
    if (!isWsSecretKey(decodedKey)) {
      return match;
    }

    return `${prefix}${rawKey}=${WS_LOG_REDACTED_VALUE}`;
  });
};

/**
 * Маскирует секретные query-параметры в WS URL.
 * Принимает строку URL, возвращает безопасную строку для логирования.
 */
export const sanitizeWsUrl = (url: string): string => {
  try {
    const parsed = new URL(url);
    const uniqueKeys = new Set(Array.from(parsed.searchParams.keys()));
    uniqueKeys.forEach((key) => {
      if (!isWsSecretKey(key)) {
        return;
      }
      // Перезаписывает только чувствительные параметры, сохраняя форму URL.
      parsed.searchParams.set(key, WS_LOG_REDACTED_VALUE);
    });

    return parsed.toString();
  } catch {
    return sanitizeUrlQueryPart(url);
  }
};

/**
 * Маскирует секреты в произвольной строке лога, включая bearer и WS URL.
 * Принимает строковое сообщение, возвращает санитизированную строку.
 */
export const sanitizeWsLogString = (value: string): string => {
  return value
    .replace(URL_PATTERN, (url) => sanitizeWsUrl(url))
    .replace(BEARER_SECRET_PATTERN, (_, prefix) => `${prefix}${WS_LOG_REDACTED_VALUE}`)
    .replace(KEY_VALUE_SECRET_PATTERN, (_, prefix) => `${prefix}${WS_LOG_REDACTED_VALUE}`);
};

const sanitizeWsLogPayloadRecursive = (
  value: unknown,
  visited: WeakSet<object>,
  depth: number,
): unknown => {
  if (typeof value === 'string') {
    return sanitizeWsLogString(value);
  }

  if (
    value === null ||
    value === undefined ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return value;
  }

  if (typeof value === 'bigint') {
    return value.toString();
  }

  if (typeof value === 'symbol') {
    return value.toString();
  }

  if (typeof value === 'function') {
    return '[function]';
  }

  if (value instanceof Error) {
    return {
      name: value.name,
      message: sanitizeWsLogString(value.message),
    };
  }

  if (Array.isArray(value)) {
    if (depth >= MAX_SANITIZE_DEPTH) {
      return '[max-depth]';
    }
    return value.map((item) => sanitizeWsLogPayloadRecursive(item, visited, depth + 1));
  }

  if (!isWsLogRecord(value)) {
    return String(value);
  }

  if (visited.has(value)) {
    return '[circular]';
  }

  if (depth >= MAX_SANITIZE_DEPTH) {
    return '[max-depth]';
  }

  visited.add(value);

  const sanitized: Record<string, unknown> = {};
  Object.entries(value).forEach(([key, nestedValue]) => {
    if (isWsSecretKey(key)) {
      // Маскирует секретные ключи независимо от вложенности payload.
      sanitized[key] = WS_LOG_REDACTED_VALUE;
      return;
    }

    if (key.toLowerCase() === 'url' && typeof nestedValue === 'string') {
      sanitized[key] = sanitizeWsUrl(nestedValue);
      return;
    }

    sanitized[key] = sanitizeWsLogPayloadRecursive(nestedValue, visited, depth + 1);
  });

  visited.delete(value);
  return sanitized;
};

/**
 * Рекурсивно санитизирует payload WS-сообщения перед логированием.
 * Принимает произвольное значение, возвращает безопасную копию без секретов.
 */
export const sanitizeWsLogPayload = (value: unknown): unknown => {
  return sanitizeWsLogPayloadRecursive(value, new WeakSet<object>(), 0);
};

/**
 * Извлекает безопасный контекст из объекта сокета для логов.
 * Принимает возможный `WebSocket`-подобный объект, возвращает сокращенный контекст или `undefined`.
 */
export const extractSocketTargetContext = (candidate: unknown): Record<string, unknown> | undefined => {
  if (!isWsLogRecord(candidate)) {
    return undefined;
  }

  const context: Record<string, unknown> = {};
  const url = candidate.url;
  if (typeof url === 'string') {
    context.url = sanitizeWsUrl(url);
  }

  const readyState = candidate.readyState;
  if (typeof readyState === 'number') {
    context.readyState = readyState;
  }

  return Object.keys(context).length > 0 ? context : undefined;
};

/**
 * Собирает безопасный для логирования контекст из WS-события или ошибки.
 * Принимает произвольное событие, возвращает объект с уже санитизированными полями.
 */
export const extractWsEventContext = (event: unknown): Record<string, unknown> => {
  if (typeof event === 'string') {
    return { message: sanitizeWsLogString(event) };
  }

  if (event instanceof Error) {
    return {
      name: event.name,
      message: sanitizeWsLogString(event.message),
    };
  }

  if (!isWsLogRecord(event)) {
    return { value: sanitizeWsLogPayload(event) };
  }

  const context: Record<string, unknown> = {};
  const type = event.type;
  if (typeof type === 'string') {
    context.type = type;
  }

  const code = event.code;
  if (typeof code === 'number') {
    context.code = code;
  }

  const reason = event.reason;
  if (typeof reason === 'string') {
    context.reason = sanitizeWsLogString(reason);
  }

  const wasClean = event.wasClean;
  if (typeof wasClean === 'boolean') {
    context.wasClean = wasClean;
  }

  const message = event.message;
  if (typeof message === 'string') {
    context.message = sanitizeWsLogString(message);
  }

  const targetContext = extractSocketTargetContext(event.target ?? event.currentTarget);
  if (targetContext) {
    context.target = targetContext;
  }

  // Возвращает структурированный контекст, если удалось извлечь ключевые поля события.
  if (Object.keys(context).length > 0) {
    return context;
  }

  return {
    details: sanitizeWsLogPayload(event),
  };
};

/**
 * Удаляет лишние завершающие слеши и проверяет, что base URL не пустой.
 * Принимает строку базового адреса, возвращает нормализованный base URL.
 */
export const normalizeWsBaseUrl = (baseUrl: string): string => {
  const normalizedBase = baseUrl.trim().replace(/\/+$/, '');
  if (!normalizedBase) {
    throw new Error('WS base URL is required');
  }

  return normalizedBase;
};

/**
 * Нормализует путь WebSocket-подключения и сохраняет завершающий слеш при наличии.
 * Принимает строку пути, возвращает путь в формате `/segment/...` или пустую строку.
 */
export const normalizeWsPath = (path: string): string => {
  if (!path) {
    return '';
  }

  const hasTrailingSlash = path.endsWith('/');
  const segments = path.split('/').filter(Boolean);

  if (segments.length === 0) {
    return hasTrailingSlash ? '/' : '';
  }

  return `/${segments.join('/')}${hasTrailingSlash ? '/' : ''}`;
};

const appendWsQueryParam = (searchParams: URLSearchParams, key: string, value: unknown): void => {
  if (value === null || value === undefined) {
    return;
  }

  searchParams.append(key, String(value));
};

/**
 * Создает `URLSearchParams` для WebSocket URL из query и access token.
 * Принимает объект `CreateWsSearchParamsOptions`, возвращает заполненный `URLSearchParams`.
 */
export const createWsSearchParams = ({
  query,
  accessToken,
  accessTokenParamName = 'access_token',
}: CreateWsSearchParamsOptions): URLSearchParams => {
  const searchParams = new URLSearchParams();

  if (query) {
    // Добавляет только заданные значения пользовательских query-параметров.
    Object.entries(query).forEach(([key, value]) => appendWsQueryParam(searchParams, key, value));
  }

  if (accessToken) {
    // Записывает access token в выделенный query-параметр, если он передан.
    searchParams.set(accessTokenParamName, accessToken);
  }

  return searchParams;
};
