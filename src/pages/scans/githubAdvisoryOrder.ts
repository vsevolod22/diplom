import type { GitHubSourceReport } from '@/shared/api/scans/githubScanTransport';

export type GitHubAdvisory = GitHubSourceReport['vulnerabilities']['findings'][number];
export type GitHubSeverity = GitHubAdvisory['severity'];
export const GITHUB_ADVISORY_SEVERITY_ORDER: readonly GitHubSeverity[] = [
  'CRITICAL',
  'HIGH',
  'MEDIUM',
  'LOW',
  'UNKNOWN',
];

/** Stable report order: severity first, then the stored scanner order inside each level. */
export function rankGitHubAdvisories(
  findings: readonly GitHubAdvisory[],
): { item: GitHubAdvisory; originalIndex: number }[] {
  const bySeverity = new Map<GitHubSeverity, { item: GitHubAdvisory; originalIndex: number }[]>(
    GITHUB_ADVISORY_SEVERITY_ORDER.map((severity) => [severity, []]),
  );
  findings.forEach((item, originalIndex) => bySeverity.get(item.severity)!.push({ item, originalIndex }));

  return GITHUB_ADVISORY_SEVERITY_ORDER.flatMap((severity) => bySeverity.get(severity)!);
}
