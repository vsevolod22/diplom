import type { DependencyList } from 'react';

import { useEffect, useRef, useState } from 'react';

import { useDidUpdate } from '../useDidUpdate/useDidUpdate';
import { useMount } from '../useMount/useMount';
import { resolveQueryData } from './model/modules/query-data';
import { scheduleQueryRefetch } from './model/modules/query-refetch-interval';
import { finishQueryRequestAction, startQueryRequestAction } from './model/modules/query-request-action';
import { getInitialQueryRetryCount, getQueryRetryDelay } from './model/modules/query-retry';
import type { QueryRequestAction } from './model/modules/query-request-action';

/* The use query return type */
export interface UseQueryOptions<QueryData, Data> {
  /* The enabled state of the query */
  enabled?: boolean;
  /* The depends for the hook */
  keys?: DependencyList;
  /* The placeholder data for the hook */
  placeholderData?: (() => Data) | Data;
  /* The refetch interval */
  refetchInterval?: number;
  /* The retry count of requests */
  retry?: boolean | number;
  /* The retry delay of requests */
  retryDelay?: ((retry: number, error: Error) => number) | number;
  /* The callback function to be invoked on error */
  onError?: (error: Error) => void;
  /* The callback function to be invoked on success */
  onSuccess?: (data: Data) => void;
  /* The select function to be invoked */
  select?: (data: QueryData) => Data;
}

interface UseQueryCallbackParams {
  /* The depends for the hook */
  keys: DependencyList;
  /* The abort signal */
  signal: AbortSignal;
}

/* The use query return type */
export interface UseQueryReturn<Data> {
  /* The abort function */
  abort: AbortController['abort'];
  /* The state of the query */
  data?: Data;
  /* The success state of the query */
  error?: Error;
  /* The error state of the query */
  isError: boolean;
  /* The fetching state of the query */
  isFetching: boolean;
  /* The loading state of the query */
  isLoading: boolean;
  /* The refetching state of the query */
  isRefetching: boolean;
  /* The success state of the query */
  isSuccess: boolean;
  /* The refetch function */
  refetch: () => void;
}

// reactuse cli initialized
/**
 * @name useQuery
 * @description - Hook that defines the logic when query data
 * @category Async
 * @usage high
 *
 * @template Data The type of the data
 * @param {() => Promise<Data>} callback The callback function to be invoked
 * @param {DependencyList} [options.keys] The dependencies for the hook
 * @param {(data: Data) => void} [options.onSuccess] The callback function to be invoked on success
 * @param {(error: Error) => void} [options.onError] The callback function to be invoked on error
 * @param {UseQueryOptionsSelect<Data>} [options.select] The select function to be invoked
 * @param {Data | (() => Data)} [options.initialData] The initial data for the hook
 * @param {Data | (() => Data)} [options.placeholderData] The placeholder data for the hook
 * @param {number} [options.refetchInterval] The refetch interval
 * @param {boolean | number} [options.retry] The retry count of requests
 * @returns {UseQueryReturn<Data>} An object with the state of the query
 *
 * @example
 * const { data, isFetching, isLoading, isError, isSuccess, error, refetch, isRefetching, abort, aborted } = useQuery(() => fetch('url'));
 */
export const useQuery = <QueryData, Data = QueryData>(
  callback: (params: UseQueryCallbackParams) => Promise<QueryData>,
  options?: UseQueryOptions<QueryData, Data>,
): UseQueryReturn<Data> => {
  const enabled = options?.enabled ?? true;
  const retryCountRef = useRef(getInitialQueryRetryCount(options?.retry));
  const alreadyRequested = useRef(false);

  const [isFetching, setIsFetching] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isError, setIsError] = useState(false);
  const [isRefetching, setIsRefetching] = useState(false);
  const [isSuccess, setIsSuccess] = useState(!!options?.placeholderData);

  const [error, setError] = useState<Error | undefined>(undefined);
  const [data, setData] = useState<Data | undefined>(options?.placeholderData);

  const abortControllerRef = useRef<AbortController>(new AbortController());
  const intervalIdRef = useRef<ReturnType<typeof setInterval>>(undefined);

  const keys = options?.keys ?? [];

  const abort = () => {
    abortControllerRef.current.abort();
    abortControllerRef.current = new AbortController();
  };

  const request = (action: QueryRequestAction) => {
    abort();

    startQueryRequestAction(action, {
      setIsFetching,
      setIsLoading,
      setIsRefetching,
    });

    if (action === 'init') {
      alreadyRequested.current = true;
    }

    callback({ signal: abortControllerRef.current.signal, keys })
      .then((response) => {
        const selectedData = resolveQueryData(response, options?.select);
        options?.onSuccess?.(selectedData);
        setData(selectedData);
        setIsSuccess(true);
        setError(undefined);
        setIsError(false);
        finishQueryRequestAction(action, {
          setIsFetching,
          setIsLoading,
          setIsRefetching,
        });
      })
      .catch((error: Error) => {
        if (retryCountRef.current > 0) {
          retryCountRef.current -= 1;
          const retryDelay = getQueryRetryDelay(options?.retryDelay, retryCountRef.current, error);

          if (retryDelay) {
            setTimeout(() => request(action), retryDelay);
            return;
          }

          return request(action);
        }
        options?.onError?.(error);
        setData(undefined);
        setIsSuccess(false);
        setError(error);
        setIsError(true);
        finishQueryRequestAction(action, {
          setIsFetching,
          setIsLoading,
          setIsRefetching,
        });
        retryCountRef.current = getInitialQueryRetryCount(options?.retry);
      })
      .finally(() => {
        intervalIdRef.current = scheduleQueryRefetch(options?.refetchInterval, () => request('refetch'));
      });
  };

  useMount(() => {
    if (!enabled) return;
    request('init');
  });

  useDidUpdate(() => {
    if (!enabled) return;
    request(alreadyRequested.current ? 'refetch' : 'init');
  }, [enabled, ...keys]);

  useEffect(() => {
    return () => {
      clearInterval(intervalIdRef.current);
    };
  }, [enabled, options?.refetchInterval, options?.retry, ...keys]);

  const refetch = () => request('refetch');

  return {
    abort,
    data,
    error,
    refetch,
    isFetching,
    isLoading,
    isError,
    isSuccess,
    isRefetching,
  };
};
