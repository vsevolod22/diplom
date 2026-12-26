import { useLayoutEffect } from 'react';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useLocation, useNavigationType } from 'react-router-dom';
import { isGitHubScanId } from '@/shared/api/scans/githubScanTransport';
import { readGitHubRepeat } from '../githubReportNavigation';
import type { useRepositoryPicker } from '../useRepositoryPicker';
import { isPendingScan, scanReadOptions, type GitHubScanSession } from './scanQueries';

type GitHubFormDraft = {
  picker: ReturnType<typeof useRepositoryPicker>['draft'];
  previous?: NonNullable<ReturnType<typeof readGitHubRepeat>>;
};

export type GitHubScanFormProps = GitHubScanSession & {
  previous?: GitHubFormDraft['previous'];
  repeatFailed: boolean;
  initialDraft?: GitHubFormDraft['picker'];
};

function draftKey(scope: GitHubScanSession['scope']) {
  return [...scope, 'github', 'form-draft'];
}

export function useGitHubFormEntry({ scope, transport }: GitHubScanSession) {
  const client = useQueryClient();
  const { key: entryKey, search } = useLocation();
  const navigationType = useNavigationType();
  const repeatIds = new URLSearchParams(search).getAll('repeat');
  const scanId = repeatIds.length === 1 && isGitHubScanId(repeatIds[0]) ? repeatIds[0] : null;
  const saved = readGitHubRepeat(client, scope, scanId);
  const lookup = useQuery({
    ...scanReadOptions(transport),
    queryKey: [...scope, 'github', 'repeat-source', scanId],
    enabled: Boolean(scanId && !saved),
    queryFn: async ({ signal }) => {
      if (!scanId) {
        throw new Error('Неверная ссылка на проверку.');
      }

      const scan = await transport.get(scanId, signal);

      if (isPendingScan(scan)) {
        throw new Error('Проверка ещё не завершена.');
      }

      return { scanId, commitUrl: scan.commitUrl };
    },
  });
  const key = draftKey(scope);
  const visit = client.getQueryData<GitHubFormDraft>([...key, entryKey]);
  // Back restores this visit. A source change can carry the most recent draft into a new visit.
  const draft =
    visit ??
    (repeatIds.length === 0 && navigationType !== 'POP'
      ? client.getQueryData<GitHubFormDraft>(key)
      : undefined);
  const previous = saved ?? (lookup.isSuccess ? lookup.data : undefined);

  if (scanId && !previous && lookup.isPending) {
    return null;
  }

  return {
    entryKey,
    previous: previous ?? (repeatIds.length === 0 ? draft?.previous : undefined),
    repeatFailed: repeatIds.length > 0 && !previous,
    initialDraft: draft?.picker,
  };
}

export function useSaveFormDraft(
  client: QueryClient,
  { scope, transport, previous }: GitHubScanFormProps,
  entryKey: string,
  draft: GitHubFormDraft['picker'],
) {
  useLayoutEffect(() => {
    if (transport.isCurrent()) {
      const key = draftKey(scope);
      const value = { picker: draft, previous };
      client.setQueryData<GitHubFormDraft>([...key, entryKey], value);
      client.setQueryData<GitHubFormDraft>(key, value);
    }
  }, [client, scope, transport, entryKey, draft, previous]);
}

export function clearFormDraft(client: QueryClient, scope: GitHubScanSession['scope'], entryKey: string) {
  const key = draftKey(scope);
  client.removeQueries({ queryKey: key, exact: true });
  client.removeQueries({ queryKey: [...key, entryKey], exact: true });
}
