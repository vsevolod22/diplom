import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  canRetryGitHubRead,
  type GitHubLunaContext,
  type GitHubScanTransport,
} from '@/shared/api/scans/githubScanTransport';
import type { LunaRequest } from './types';

const LUNA_STATUS_DELAYS_MS = [0, 1000, 2000];
const LUNA_STATUS_TIMEOUT_MS = 6500;

const findingId = 'advisory-all';

type Reply = Awaited<ReturnType<GitHubScanTransport['explainLuna']>>;

export function useLunaQuery({ scope, scanId, transport, reportKey }: LunaRequest) {
  const client = useQueryClient();

  const queryKey = [...scope, 'github', 'luna', reportKey, findingId];
  const lookup = useQuery({
    queryKey,
    queryFn: ({ signal }) => transport.getLunaContext(scanId, findingId, signal),
    gcTime: 0,
    retry: (count, error) => count === 0 && transport.isCurrent() && canRetryGitHubRead(error),
    retryDelay: 500,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    networkMode: 'always',
  });
  const context = lookup.isSuccess && !lookup.isFetching ? lookup.data : null;

  async function readAfterSend(
    reportVersion: string,
    operationSignal: AbortSignal,
    delays = LUNA_STATUS_DELAYS_MS,
  ) {
    const signal = AbortSignal.any([operationSignal, AbortSignal.timeout(LUNA_STATUS_TIMEOUT_MS)]);
    let latest: GitHubLunaContext | null = null;
    for (const delay of delays) {
      if (delay > 0) {
        await new Promise<void>((resolve) => setTimeout(resolve, delay));
      }

      if (signal.aborted || !transport.isCurrent()) {
        return null;
      }

      try {
        const fresh = await transport.getLunaContext(scanId, findingId, signal);

        if (signal.aborted || !transport.isCurrent() || fresh.reportVersion !== reportVersion) {
          return null;
        }

        client.setQueryData<GitHubLunaContext>(queryKey, fresh);
        latest = fresh;

        if (fresh.explanation) {
          return fresh;
        }
      } catch (error) {
        if (!canRetryGitHubRead(error)) {
          return null;
        }
      }
    }

    return latest;
  }

  function saveReply(reportVersion: string, policyVersion: string, reply: Reply) {
    client.setQueryData<GitHubLunaContext>(queryKey, (previous) =>
      previous?.reportVersion === reportVersion && previous.policyVersion === policyVersion
        ? {
            ...previous,
            admission: 'already-sent',
            explanation: reply.explanation,
            ...(reply.citations ? { citations: reply.citations } : {}),
            ...(reply.findingCount !== undefined && reply.findingCount !== null
              ? { findingCount: reply.findingCount }
              : {}),
            ...(reply.selection ? { selection: reply.selection } : {}),
          }
        : previous,
    );
  }

  return { lookup, context, findingId, readAfterSend, saveReply };
}
