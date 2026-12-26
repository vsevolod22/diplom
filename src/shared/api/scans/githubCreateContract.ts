import { z } from 'zod';
import { commitUrl, scanId } from './githubScanIdentity';

// Pending launches and HTTP responses use the same contract across session changes.
export const creationLimit = z.enum(['account-minute', 'account-active', 'github-active', 'capacity']);
export const createIntent = z.strictObject({
  commitUrl,
  authorized: z.literal(true),
  idempotencyKey: scanId,
});
export const receipt = z.strictObject({ scanId });

export type GitHubCreationLimit = z.infer<typeof creationLimit>;
export type GitHubScanIntent = z.infer<typeof createIntent>;
