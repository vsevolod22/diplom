import { useEffect, useState } from 'react';
import { canonicalGitHubCommitUrl } from '@/shared/api/scans/githubScanTransport';
import { repositoryName, resolveRepository, searchRepositories } from '@/shared/api/scans/githubRepositories';

type Head = Awaited<ReturnType<typeof resolveRepository>>;
type Results = Awaited<ReturnType<typeof searchRepositories>>;

export function useRepositoryPicker(initial: () => string) {
  const [input, setInput] = useState(initial);
  const [head, setHead] = useState<Head | null>(null);
  const [results, setResults] = useState<Results | null>(null);
  const [page, setPage] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState('');
  const name = repositoryName(input);
  const query = input.trim();
  const direct = canonicalGitHubCommitUrl(query);
  const searchable = !name && !direct && /^[\p{L}\d_. -]{2,100}$/u.test(query);

  function change(value: string) {
    setInput(value);
    setHead(null);
    setResults(null);
    setPage(0);
    setError('');
    setAttempt((n) => n + 1);
  }

  useEffect(() => {
    if (!name && !page) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      try {
        if (name) {
          const next = await resolveRepository(name, signal);
          if (!signal.aborted) setHead(next);
        } else {
          const next = await searchRepositories(query, page, signal);
          if (!signal.aborted) setResults(next);
        }
      } catch (reason) {
        if (signal.aborted) return;
        setError(
          reason instanceof Error && reason.name === 'Error'
            ? reason.message
            : 'Не удалось получить данные GitHub. Повторите запрос или укажите ссылку на коммит.',
        );
      }
    }
    const timer = window.setTimeout(() => void load(), name ? 450 : 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [name, query, page, attempt]);

  function search(next: number) {
    setResults(null);
    setError('');
    setPage(next);
    setAttempt((n) => n + 1);
  }

  return {
    input,
    name,
    head,
    results,
    page,
    error,
    change,
    searchable,
    search,
    commit: direct ?? head?.commitUrl ?? null,
  };
}
