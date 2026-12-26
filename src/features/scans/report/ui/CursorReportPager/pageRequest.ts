import type { QueryClient, QueryKey } from '@tanstack/react-query';

export type PageLoader<T> = (cursor: string | undefined, signal: AbortSignal) => Promise<T>;

export function createPageRequest(
  client: QueryClient | undefined,
  baseQueryKey: QueryKey,
  cursor: string | undefined,
) {
  const controller = new AbortController();
  const queryKey = [...baseQueryKey, cursor ?? null];
  const abort = () => controller.abort();
  let querySignal: AbortSignal | undefined;

  function read<T>(load: PageLoader<T>): Promise<T> {
    // Standalone renderers may omit the provider; application reports use its existing client.
    if (!client) {
      return load(cursor, controller.signal);
    }

    return client.fetchQuery<T>({
      queryKey,
      queryFn: async ({ signal }) => {
        querySignal = signal;
        signal.addEventListener('abort', abort, { once: true });

        if (signal.aborted) {
          abort();
        }

        const page = await load(cursor, controller.signal);
        controller.signal.throwIfAborted();

        return page;
      },
      // Revisits must reach the backend to detect changed content under the same identity.
      staleTime: 0,
      gcTime: 0,
      retry: false,
      networkMode: 'always',
      structuralSharing: false,
    });
  }

  function remove() {
    client?.removeQueries({ queryKey, exact: true });
  }

  return {
    signal: controller.signal,
    read,
    remove,
    detach() {
      querySignal?.removeEventListener('abort', abort);
    },
    cancel() {
      abort();
      void client?.cancelQueries({ queryKey, exact: true });
      remove();
    },
  };
}
