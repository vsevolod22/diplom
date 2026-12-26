import { parseScanListCursor } from './scanListCursor';
import { GITHUB_SCANS_PATH, gitHubScanPath } from './githubScanIdentity';
import { createGitHubScanHttp, type GitHubScanSession } from './githubScanHttp';
import {
  cancellation,
  createIntent,
  parseGitHubScan,
  parseGitHubScanPage,
  receipt,
  type GitHubScanIntent,
} from './githubScanContract';
import {
  lunaIntent,
  lunaPath,
  parseLunaContext,
  parseLunaReply,
  type GitHubLunaIntent,
} from './githubScanLunaContract';

export { canonicalGitHubCommitUrl, GITHUB_SCANS_PATH, isGitHubScanId } from './githubScanIdentity';
export { canRetryGitHubRead, GitHubScanHttpError, type GitHubCreationLimit } from './githubScanHttp';
export type { GitHubSourceReport } from './githubScanReportContract';
export type { GitHubScan, GitHubScanIntent } from './githubScanContract';
export type { GitHubLunaContext, GitHubLunaIntent } from './githubScanLunaContract';

const LUNA_GENERATION_TIMEOUT_MS = 95_000;

export function createGitHubScanTransport(session: GitHubScanSession, onUnauthorized?: () => void) {
  const { isCurrent, request } = createGitHubScanHttp(session, onUnauthorized);

  return {
    isCurrent,
    async list(next: string | null, signal: AbortSignal) {
      const previous = next === null ? null : parseScanListCursor(next);
      const search = next === null ? '' : `?${new URLSearchParams({ cursor: next })}`;
      const value = await request(`${GITHUB_SCANS_PATH}${search}`, 200, signal);

      return parseGitHubScanPage(value, previous);
    },
    async get(id: string, signal: AbortSignal) {
      return parseGitHubScan(await request(gitHubScanPath(id), 200, signal), id);
    },
    async create(intent: GitHubScanIntent, signal: AbortSignal) {
      return receipt.parse(await request(GITHUB_SCANS_PATH, 202, signal, createIntent.parse(intent)));
    },
    async cancel(id: string, signal: AbortSignal) {
      return cancellation.parse(await request(`${gitHubScanPath(id)}/cancel`, 200, signal, {}));
    },
    async getLunaContext(id: string, findingId: string, signal: AbortSignal) {
      const value = await request(lunaPath(id, findingId), 200, signal);

      return parseLunaContext(value, id, findingId);
    },
    async explainLuna(id: string, findingId: string, intent: GitHubLunaIntent, signal: AbortSignal) {
      const body = lunaIntent.parse(intent);
      const value = await request(lunaPath(id, findingId), 200, signal, body, LUNA_GENERATION_TIMEOUT_MS);

      return parseLunaReply(value, id, findingId, body.reportVersion);
    },
  };
}

export type GitHubScanTransport = ReturnType<typeof createGitHubScanTransport>;
