import { API_CONFIG } from '@/shared/api/config';

type GetAccessToken = () => string | null;
type OnUnauthorized = (context: { request: Request; response: Response }) => void | Promise<void>;

interface AuthRuntimePort {
  getAccessToken: GetAccessToken;
  onUnauthorized: OnUnauthorized;
}

export interface ConfigureAuthMiddlewarePortInput {
  getAccessToken?: GetAccessToken;
  onUnauthorized?: OnUnauthorized;
}

export type RequestConfig<TData = unknown> = {
  url?: string;
  method?: string;
  headers?: HeadersInit;
  params?: unknown;
  data?: TData | FormData | URLSearchParams | string | null;
  baseURL?: string;
  credentials?: RequestCredentials;
  signal?: AbortSignal | null;
};

export type ResponseConfig<TData = unknown> = {
  data: TData;
  status: number;
  statusText: string;
  headers: Headers;
};

export type ResponseErrorConfig<TError = unknown> = TError & {
  status?: number;
  detail?: unknown;
  response?: ResponseConfig<unknown>;
};

export type Client = {
  <TData = unknown, _TError = unknown, TVariables = unknown>(
    config: RequestConfig<TVariables>,
  ): Promise<ResponseConfig<TData>>;
  getConfig: () => Partial<RequestConfig>;
  setConfig: (config: Partial<RequestConfig>) => Partial<RequestConfig>;
};

type ClientMode = 'public' | 'auth';
type UnknownRecord = Record<string, unknown>;

const DEFAULT_UNAUTHORIZED_MESSAGE = 'You are not authorized to access this resource';
const REFRESH_ENDPOINT_PATH = '/api/v1/auth/token/refresh/';

const defaultAuthRuntimePort: AuthRuntimePort = {
  getAccessToken: () => null,
  onUnauthorized: () => undefined,
};

let authRuntimePort: AuthRuntimePort = defaultAuthRuntimePort;

export const configureAuthMiddlewarePort = (input: ConfigureAuthMiddlewarePortInput) => {
  authRuntimePort = {
    ...authRuntimePort,
    ...input,
  };
};

export const configureApiAuth = (input: ConfigureAuthMiddlewarePortInput) => {
  configureAuthMiddlewarePort(input);
};

export const resetAuthMiddlewarePort = () => {
  authRuntimePort = defaultAuthRuntimePort;
};

export const getAuthMiddlewareAccessToken = () => authRuntimePort.getAccessToken();

const isRefreshRequest = (request: Request) => request.url.includes(REFRESH_ENDPOINT_PATH);

export const notifyAuthMiddlewareUnauthorized = async (context: { request: Request; response: Response }) => {
  const { request, response } = context;

  if (response.status === 401 && !isRefreshRequest(request)) {
    await authRuntimePort.onUnauthorized(context);
  }
};

const isObject = (value: unknown): value is UnknownRecord =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const appendQueryParam = (searchParams: URLSearchParams, key: string, value: unknown) => {
  if (value === undefined) {
    return;
  }

  if (Array.isArray(value)) {
    value.forEach((item) => {
      searchParams.append(key, String(item));
    });
    return;
  }

  searchParams.append(key, value === null ? 'null' : String(value));
};

const buildRequestUrl = (baseURL: string, url: string | undefined, params: unknown) => {
  const searchParams = new URLSearchParams();

  if (isObject(params)) {
    Object.entries(params).forEach(([key, value]) => appendQueryParam(searchParams, key, value));
  }

  const targetUrl = [baseURL, url ?? ''].join('');

  if (searchParams.size === 0) {
    return targetUrl;
  }

  return `${targetUrl}?${searchParams.toString()}`;
};

const normalizeHeaders = (headers: RequestConfig['headers']) => {
  const normalizedHeaders = new Headers(headers as HeadersInit | undefined);

  if (!normalizedHeaders.has('Accept')) {
    normalizedHeaders.set('Accept', 'application/json');
  }

  return normalizedHeaders;
};

const isAbortSignalLike = (value: unknown): value is AbortSignal => {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  return 'aborted' in value && 'addEventListener' in value;
};

const isCompatibleFetchSignal = (signal: AbortSignal) => {
  if (typeof Request !== 'function') {
    return true;
  }

  try {
    void new Request('http://localhost', { signal });
    return true;
  } catch {
    return false;
  }
};

const resolveRequestSignal = (signal: RequestConfig['signal']) => {
  if (!signal) {
    return undefined;
  }

  if (isCompatibleFetchSignal(signal)) {
    return signal;
  }

  if (!isAbortSignalLike(signal)) {
    return undefined;
  }

  const controller = new AbortController();

  if (signal.aborted) {
    controller.abort();
  } else {
    signal.addEventListener('abort', () => controller.abort(), { once: true });
  }

  return isCompatibleFetchSignal(controller.signal) ? controller.signal : undefined;
};

const resolveRequestBody = (data: unknown, headers: Headers): BodyInit | undefined => {
  if (data === undefined || data === null) {
    return undefined;
  }

  if (data instanceof FormData) {
    return data;
  }

  if (data instanceof URLSearchParams) {
    return data.toString();
  }

  if (typeof data === 'string') {
    return data;
  }

  const contentType = headers.get('Content-Type')?.toLowerCase();

  if (contentType?.includes('application/x-www-form-urlencoded') && isObject(data)) {
    const urlencodedBody = new URLSearchParams();

    Object.entries(data).forEach(([key, value]) => appendQueryParam(urlencodedBody, key, value));

    return urlencodedBody.toString();
  }

  if (!headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  return JSON.stringify(data);
};

const parseResponseData = async (response: Response): Promise<unknown> => {
  if ([204, 205, 304].includes(response.status)) {
    return {};
  }

  const rawBody = await response.text();

  if (!rawBody) {
    return {};
  }

  try {
    return JSON.parse(rawBody);
  } catch {
    return rawBody;
  }
};

const createErrorPayload = (payload: unknown, status: number, statusText: string): UnknownRecord => {
  if (isObject(payload)) {
    const result: UnknownRecord = {
      ...payload,
      status,
    };

    if (!('detail' in result) && typeof result.message === 'string') {
      result.detail = result.message;
    }

    if (!('response' in result)) {
      result.response = {
        status,
        data: payload,
      };
    }

    return result;
  }

  if (typeof payload === 'string' && payload.length > 0) {
    return {
      status,
      detail: payload,
      response: {
        status,
        data: {
          detail: payload,
        },
      },
    };
  }

  return {
    status,
    detail: statusText || 'Request failed',
    response: {
      status,
      data: payload,
    },
  };
};

const requestWithMode = async <TData, _TError = unknown, TVariables = unknown>(
  config: RequestConfig<TVariables>,
  mode: ClientMode,
) => {
  const method = (config.method ?? 'GET').toUpperCase() as NonNullable<RequestConfig['method']>;
  const baseURL = config.baseURL ?? API_CONFIG.API_BASE_URL;
  const headers = normalizeHeaders(config.headers);
  const url = buildRequestUrl(baseURL, config.url, config.params);
  const isRefreshCall = url.includes(REFRESH_ENDPOINT_PATH);
  const signal = resolveRequestSignal(config.signal);

  if (mode === 'auth') {
    const accessToken = getAuthMiddlewareAccessToken();

    if (!accessToken) {
      throw {
        status: 401,
        detail: DEFAULT_UNAUTHORIZED_MESSAGE,
        response: {
          status: 401,
          data: {
            code: 'NOT_AUTHORIZED',
            message: DEFAULT_UNAUTHORIZED_MESSAGE,
          },
        },
      };
    }

    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  const canHaveBody = method !== 'GET' && method !== 'HEAD';
  const body = canHaveBody ? resolveRequestBody(config.data, headers) : undefined;

  const response = await fetch(url, {
    method,
    headers,
    credentials: config.credentials ?? 'include',
    signal,
    body,
  });

  if (mode === 'auth' && response.status === 401 && !isRefreshCall) {
    const request = new Request(url, {
      method,
      headers,
    });

    await notifyAuthMiddlewareUnauthorized({ request, response });
  }

  const responseData = await parseResponseData(response);

  if (!response.ok) {
    throw createErrorPayload(responseData, response.status, response.statusText);
  }

  return {
    data: responseData as TData,
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  };
};

const createKubbRequestClient = (mode: ClientMode): Client => {
  let clientConfig: Partial<RequestConfig> = {};

  const client = (async <TData, _TError = unknown, TVariables = unknown>(
    config: RequestConfig<TVariables>,
  ) => {
    const mergedHeaders = {
      ...(clientConfig.headers as Record<string, string> | undefined),
      ...(config.headers as Record<string, string> | undefined),
    };

    const mergedConfig = {
      ...clientConfig,
      ...config,
      headers: mergedHeaders,
    } as RequestConfig<TVariables>;

    return requestWithMode<TData, _TError, TVariables>(mergedConfig, mode);
  }) as Client;

  client.getConfig = () => clientConfig;
  client.setConfig = (config) => {
    clientConfig = config;
    return clientConfig;
  };

  return client;
};

export const kubbPublicRequestClient = createKubbRequestClient('public');
export const kubbAuthRequestClient = createKubbRequestClient('auth');

export default kubbPublicRequestClient;
