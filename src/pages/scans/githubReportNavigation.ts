import type { QueryClient } from '@tanstack/react-query';
import type { LiveContext } from '@/features/scans/liveScanContext';
import { isGitHubScanId, type GitHubScan } from '@/shared/api/scans/githubScanTransport';

type Summary = Pick<GitHubScan, 'scanId' | 'commitUrl' | 'createdAt' | 'state'>;

// Browser history survives reloads, while the login generation starts over.
// Keep report metadata only in the authenticated session cache.
export function rememberGitHubReport(client: QueryClient, scope: LiveContext['scope'], scan: GitHubScan) {
  const { scanId, commitUrl, createdAt, state } = scan;
  client.setQueryData<Summary>([...scope, 'github', 'navigation'], { scanId, commitUrl, createdAt, state });
}

export function readGitHubReport(client: QueryClient, scope: LiveContext['scope'], id: unknown) {
  if (typeof id !== 'string' || !isGitHubScanId(id)) {
    return;
  }

  const cached = client.getQueryState<Summary>([...scope, 'github', 'navigation']);

  if (cached?.status === 'success' && !cached.isInvalidated && cached.data?.scanId === id) {
    return cached.data;
  }
}

export function rememberGitHubRepeat(client: QueryClient, scope: LiveContext['scope'], scan: Summary) {
  const { scanId, commitUrl } = scan;
  client.setQueryData([...scope, 'github', 'repeat', scanId], commitUrl);
}

export function readGitHubRepeat(client: QueryClient, scope: LiveContext['scope'], id: unknown) {
  if (typeof id !== 'string' || !isGitHubScanId(id)) {
    return;
  }

  const cached = client.getQueryState<string>([...scope, 'github', 'repeat', id]);

  if (cached?.status === 'success' && !cached.isInvalidated && cached.data) {
    return { scanId: id, commitUrl: cached.data };
  }
}
