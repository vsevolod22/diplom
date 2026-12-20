import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { LiveContext } from '@/features/scans/liveScanContext';
import { canonicalGitHubCommitUrl } from '@/shared/api/scans/githubScanTransport';
import {
  GitHubReadLimit,
  repositoryName,
  resolveRepository,
  searchRepositories,
} from '@/shared/api/scans/githubRepositories';

type Head = Awaited<ReturnType<typeof resolveRepository>>;
type Results = Awaited<ReturnType<typeof searchRepositories>>;

type RepositoryDraft = { input: string; head: Head | null; headStale?: boolean; results?: Results };

export function useRepositoryPicker(initial: () => RepositoryDraft, scope: LiveContext['scope']) {
  const client = useQueryClient();
  const [draft, setDraft] = useState(initial);
  const { input, head, results } = draft;
  const name = repositoryName(input);
  const query = input.trim();
  const direct = canonicalGitHubCommitUrl(query);
  const searchable = !name && !direct && /^[\p{L}\d_. -]{2,100}$/u.test(query);
  // Keep the last confirmed page/commit separate from the request in flight.
  const [request, setRequest] = useState(() => (name && !head ? { page: 0 } : null));
  const [error, setError] = useState<{ page: number; message: string } | null>(null);

  function change(value: string) {
    setDraft({ input: value, head: null });
    setError(null);
    setRequest(repositoryName(value) ? { page: 0 } : null);
  }

  function search(page: number) {
    if (request) {
      return;
    }

    setError(null);

    if (head) {
      setDraft({ ...draft, headStale: true });
    }

    setRequest({ page });
  }

  useEffect(() => {
    if (!request) {
      return;
    }

    const { page } = request;
    const controller = new AbortController();
    const { signal } = controller;
    const limitKey = [...scope, 'github', 'read-limit', name ? 'repository' : 'search'];
    async function load() {
      try {
        const deadline = client.getQueryData<number>(limitKey);

        if (deadline && deadline > Date.now()) {
          throw new GitHubReadLimit(deadline);
        }

        if (name) {
          const next = await resolveRepository(name, signal);

          if (!signal.aborted) {
            setDraft({ input, head: next });
          }
        } else {
          const next = await searchRepositories(query, page, signal);

          if (!signal.aborted) {
            setDraft({ input, head: null, results: next });
          }
        }
      } catch (reason) {
        if (signal.aborted) {
          return;
        }

        if (reason instanceof GitHubReadLimit) {
          client.setQueryData(limitKey, reason.retryAt);
          const seconds = Math.max(1, Math.ceil((reason.retryAt - Date.now()) / 1000));
          setError({ page, message: `GitHub ограничил запросы. Повторите через ${seconds} с.` });
        } else {
          const message =
            reason instanceof Error && reason.name === 'Error'
              ? reason.message
              : 'Не удалось получить данные GitHub. Повторите запрос или укажите ссылку на коммит.';
          setError({ page, message });
        }
      } finally {
        if (!signal.aborted) {
          setRequest(null);
        }
      }
    }

    const timer = window.setTimeout(() => void load(), name ? 450 : 0);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [client, input, name, query, request, scope]);

  return {
    draft,
    input,
    name,
    head,
    results,
    page: results?.page ?? 0,
    loading: request !== null,
    error,
    change,
    searchable,
    search,
    commit: direct ?? head?.commitUrl ?? null,
  };
}
