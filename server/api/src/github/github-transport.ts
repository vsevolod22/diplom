import { gatewayGet } from '../oci/gateway-transport.js';
import { imageFailureDetail } from '../oci/image-failure.js';
import type { ManifestResponse } from '../oci/registry-resolver.js';
import { parseGitHubCommitUrl, type GitHubCommitReference } from './github-commit-reference.js';
import type { GitHubScanFailureCode } from './github-report.js';

const GITHUB_ARCHIVE_BYTES = 32 * 1024 * 1024;
const GITHUB_FETCH_MS = 40_000;
const egress = { host: 'egress', port: 8080 };
const userAgent = 'OCI-Vision-GitHub-Scan/1';

export class GitHubScanError extends Error {
  constructor(readonly code: GitHubScanFailureCode) {
    super(code);
  }
}

function requireResponse(response: ManifestResponse): void {
  if (response.status === 200) {
    return;
  }

  if (
    response.status === 429 ||
    (response.status === 403 &&
      (response.headers['x-ratelimit-remaining'] === '0' || response.headers['retry-after'] !== undefined))
  ) {
    throw new GitHubScanError('GITHUB_RATE_LIMITED');
  }

  if (response.status === 404 || response.status === 403) {
    throw new GitHubScanError('GITHUB_NOT_FOUND');
  }

  throw new GitHubScanError('GITHUB_UNAVAILABLE');
}

// The anonymous archive endpoint serves public snapshots. Using the fixed codeload
// URL avoids REST quota and redirects; the reader separately verifies the commit comment.
export async function fetchGitHubCommitArchive(
  reference: GitHubCommitReference,
  signal: AbortSignal,
  request = gatewayGet,
): Promise<Buffer> {
  const target = parseGitHubCommitUrl(reference.url);

  if (
    !target ||
    target.owner !== reference.owner ||
    target.repository !== reference.repository ||
    target.commitSha !== reference.commitSha
  ) {
    throw new GitHubScanError('GITHUB_NOT_FOUND');
  }

  const repo = `${target.owner}/${target.repository}`;
  const boundedSignal = AbortSignal.any([signal, AbortSignal.timeout(GITHUB_FETCH_MS)]);
  try {
    boundedSignal.throwIfAborted();
    const archive = await request(
      egress,
      new URL(`https://codeload.github.com/${repo}/tar.gz/${target.commitSha}`),
      { accept: 'application/x-gzip, application/gzip, application/octet-stream', 'user-agent': userAgent },
      GITHUB_ARCHIVE_BYTES,
      GITHUB_FETCH_MS,
      undefined,
      boundedSignal,
    );
    requireResponse(archive);

    if (
      archive.body.length < 20 ||
      archive.body.length > GITHUB_ARCHIVE_BYTES ||
      archive.body[0] !== 0x1f ||
      archive.body[1] !== 0x8b
    ) {
      throw new GitHubScanError('GITHUB_ARCHIVE_UNSUPPORTED');
    }

    boundedSignal.throwIfAborted();

    return archive.body;
  } catch (error) {
    if (error instanceof GitHubScanError) {
      throw error;
    }

    if (imageFailureDetail(error)?.reason === 'RESOURCE_LIMIT') {
      throw new GitHubScanError('GITHUB_ARCHIVE_UNSUPPORTED');
    }

    throw new GitHubScanError('GITHUB_UNAVAILABLE');
  }
}
