import { z } from 'zod';

export const GITHUB_SCANS_PATH = '/api/v1/browser/github-scans';

// Keep the raw URL grammar aligned with the server's GitHub commit reference parser.
const COMMIT_URL =
  /^https:\/\/github\.com\/([a-zA-Z0-9](?:[a-zA-Z0-9]|-(?=[a-zA-Z0-9])){0,38})\/([a-zA-Z0-9._-]{1,100})\/commit\/([0-9a-fA-F]{40})$/;

export function canonicalGitHubCommitUrl(value: string): string | null {
  const match = COMMIT_URL.exec(value);

  if (!match || match[0] !== value) {
    return null;
  }

  const repository = match[2].toLowerCase();

  if (repository === '.' || repository === '..' || repository.endsWith('.git')) {
    return null;
  }

  return value.toLowerCase();
}

export const commitUrl = z.string().refine((value) => canonicalGitHubCommitUrl(value) === value);
export const scanId = z
  .string()
  .length(36)
  .regex(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
export const timestamp = z.iso.datetime();

export function isGitHubScanId(value: string): boolean {
  return scanId.safeParse(value).success;
}

export function gitHubScanPath(id: string) {
  return `${GITHUB_SCANS_PATH}/${scanId.parse(id)}`;
}
