import type { QueryKey } from '@tanstack/react-query';

type QueryKeyParams = {
  path?: Record<string, unknown>;
  query?: Record<string, unknown>;
};

type GeneratedQueryKeyEntry = {
  url?: unknown;
  params?: unknown;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const normalizePathTemplate = (path: string): string => path.replace(/\{([^}]+)\}/g, ':$1');

const getGeneratedQueryKeyEntry = (queryKey: QueryKey): GeneratedQueryKeyEntry | null => {
  if (!Array.isArray(queryKey) || queryKey.length === 0) {
    return null;
  }

  const candidate = queryKey[0];
  if (!isRecord(candidate)) {
    return null;
  }

  return candidate;
};

const getQueryKeyUrl = (queryKey: QueryKey): string | null => {
  const generatedEntry = getGeneratedQueryKeyEntry(queryKey);
  if (generatedEntry && typeof generatedEntry.url === 'string') {
    return generatedEntry.url;
  }

  if (!Array.isArray(queryKey) || queryKey.length < 2) {
    return null;
  }

  if (queryKey[0] !== 'get') {
    return null;
  }

  const legacyPath = queryKey[1];
  return typeof legacyPath === 'string' ? normalizePathTemplate(legacyPath) : null;
};

const getQueryKeyParamsContainer = (queryKey: QueryKey): Record<string, unknown> | null => {
  const generatedEntry = getGeneratedQueryKeyEntry(queryKey);
  if (generatedEntry && isRecord(generatedEntry.params)) {
    return generatedEntry.params;
  }

  if (!Array.isArray(queryKey) || queryKey.length < 3) {
    return null;
  }

  const candidate = queryKey[2];
  if (!isRecord(candidate)) {
    return null;
  }

  if ('params' in candidate && isRecord(candidate.params)) {
    return candidate.params;
  }

  return candidate;
};

export const createGetQueryKey = <TParams extends QueryKeyParams | undefined = undefined>(
  path: string,
  params?: TParams,
) => {
  const url = normalizePathTemplate(path);

  if (!params) {
    return [{ url }] as const;
  }

  const entry = 'path' in params ? { url, params: params.path } : { url };
  return 'query' in params ? [entry, params.query] as const : [entry] as const;
};

export const isGetPathQueryKey = (queryKey: QueryKey, path: string): boolean => {
  return getQueryKeyUrl(queryKey) === normalizePathTemplate(path);
};

export const isLegacyPrefixedQueryKey = (queryKey: QueryKey, prefix: string): boolean => {
  if (!Array.isArray(queryKey) || queryKey.length === 0) {
    return false;
  }

  return queryKey[0] === prefix;
};

export const extractPathParamFromQueryKey = (queryKey: QueryKey, key: string): string | null => {
  const paramsContainer = getQueryKeyParamsContainer(queryKey);
  if (!paramsContainer) {
    return null;
  }

  if (typeof paramsContainer[key] === 'string') {
    const normalizedValue = paramsContainer[key].trim();
    return normalizedValue.length > 0 ? normalizedValue : null;
  }

  const pathParams = paramsContainer.path;
  if (!isRecord(pathParams)) {
    return null;
  }

  const rawValue = pathParams[key];
  if (typeof rawValue !== 'string') {
    return null;
  }

  const normalizedValue = rawValue.trim();
  return normalizedValue.length > 0 ? normalizedValue : null;
};
