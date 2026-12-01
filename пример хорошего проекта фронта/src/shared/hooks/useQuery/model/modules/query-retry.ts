import { getRetry } from '@/shared/utils/getRetry/getRetry';

export type QueryRetryOption = boolean | number | undefined;
export type QueryRetryDelayOption =
  | ((retry: number, error: Error) => number)
  | number
  | undefined;

export const getInitialQueryRetryCount = (retry: QueryRetryOption): number => {
  if (!retry) {
    return 0;
  }

  return getRetry(retry);
};

export const getQueryRetryDelay = (
  retryDelay: QueryRetryDelayOption,
  retry: number,
  error: Error,
): number | undefined => {
  if (typeof retryDelay === 'function') {
    return retryDelay(retry, error);
  }

  return retryDelay;
};
