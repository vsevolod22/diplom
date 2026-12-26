import { imageDiscoveryErrorCode, parseImageDiscoveryPage } from './parseImageDiscoveryPage';

type DiscoveryRequest = {
  query: string;
  repository: string | null;
  generation: string;
  cursor: string | null;
};

type DiscoveryHandlers = {
  isCurrent: (signal: AbortSignal) => boolean;
  onPage: (page: ReturnType<typeof parseImageDiscoveryPage>) => void;
  onFailure: (state: 'expired' | 'limited' | 'error') => void;
};

function readPage({ query, repository, generation, cursor }: DiscoveryRequest, signal: AbortSignal) {
  const path =
    `/api/v1/browser/scans/images?q=${encodeURIComponent(query)}` +
    (repository ? `&repository=${encodeURIComponent(repository)}` : '') +
    `&generation=${encodeURIComponent(generation)}` +
    (cursor ? `&cursor=${cursor}` : '');

  return fetch(path, {
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    signal,
    headers: { accept: 'application/json' },
  }).then(async (response) => ({
    ok: response.ok,
    status: response.status,
    data: (await response.json()) as unknown,
  }));
}

function failureState(status: number, data: unknown) {
  const code = imageDiscoveryErrorCode(data);

  if (status === 410 && code === 'IMAGE_SEARCH_EXPIRED') {
    return 'expired';
  }

  return status === 429 ? 'limited' : 'error';
}

// Each search owns its fetch. The deadline covers the JSON body as well as the headers.
export function scheduleImageDiscovery(request: DiscoveryRequest, handlers: DiscoveryHandlers) {
  const controller = new AbortController();
  const current = () => handlers.isCurrent(controller.signal);
  let deadline: number | undefined;
  const timer = window.setTimeout(
    async () => {
      if (!current()) {
        return;
      }

      try {
        const response = await Promise.race([
          readPage(request, controller.signal),
          new Promise<never>((_, reject) => {
            deadline = window.setTimeout(() => reject(new Error('Image catalog read timed out')), 15_000);
          }),
        ]);

        if (!response.ok) {
          const failure = failureState(response.status, response.data);

          if (current()) {
            handlers.onFailure(failure);
          }

          return;
        }

        const page = parseImageDiscoveryPage(response.data, request.repository);

        if (current()) {
          handlers.onPage(page);
        }
      } catch {
        if (current()) {
          handlers.onFailure('error');
        }
      } finally {
        window.clearTimeout(deadline);
        controller.abort();
      }
    },
    request.cursor !== null ? 0 : 350,
  );

  return () => {
    controller.abort();
    window.clearTimeout(timer);
    window.clearTimeout(deadline);
  };
}
