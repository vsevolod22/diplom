import { createWsSearchParams, normalizeWsBaseUrl, normalizeWsPath } from './ws-utils';

type WsUrlQueryValue = string | number | boolean;

/**
 * Описывает данные для сборки итогового WebSocket URL.
 * Содержит базовый адрес, путь и опциональные query-параметры с токеном.
 */
export interface BuildWsUrlOptions {
  baseUrl: string;
  path: string;
  query?: Record<string, WsUrlQueryValue | null | undefined>;
  accessToken?: string | null;
  accessTokenParamName?: string;
}

/**
 * Собирает WebSocket URL из базового адреса, пути и query-параметров.
 * Принимает объект `BuildWsUrlOptions`, возвращает нормализованную строку URL.
 */
export const buildWsUrl = ({
  baseUrl,
  path,
  query,
  accessToken,
  accessTokenParamName = 'access_token',
}: BuildWsUrlOptions): string => {
  const normalizedBase = normalizeWsBaseUrl(baseUrl);
  const normalizedPath = normalizeWsPath(path);
  const searchParams = createWsSearchParams({
    query,
    accessToken,
    accessTokenParamName,
  });

  const queryString = searchParams.toString();
  return `${normalizedBase}${normalizedPath}${queryString ? `?${queryString}` : ''}`;
};
