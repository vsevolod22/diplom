import type { GitHubSourceReport } from '@/shared/api/scans/githubScanTransport';
import { rankGitHubAdvisories, type GitHubAdvisory, type GitHubSeverity } from '../githubAdvisoryOrder';

export type AdvisoryFilters = { search: string; severity: GitHubSeverity | ''; packageName: string };
export const emptyFilters: AdvisoryFilters = { search: '', severity: '', packageName: '' };
export const severityLabels = {
  CRITICAL: 'Критические',
  HIGH: 'Высокие',
  MEDIUM: 'Средние',
  LOW: 'Низкие',
  UNKNOWN: 'Неизвестные',
} as const satisfies Record<GitHubSeverity, string>;

export function indexAdvisories(findings: readonly GitHubAdvisory[]) {
  const ranked = rankGitHubAdvisories(findings);
  const bySeverity: Record<GitHubSeverity, typeof ranked> = {
    CRITICAL: [],
    HIGH: [],
    MEDIUM: [],
    LOW: [],
    UNKNOWN: [],
  };
  // Ranking preserves scanner order within each severity. Keep the same original index for jumps and keys.
  for (const row of ranked) {
    bySeverity[row.item.severity].push(row);
  }

  return { ranked, bySeverity };
}

export type AdvisoryIndex = ReturnType<typeof indexAdvisories>;

export function advisoryFix(item: GitHubAdvisory) {
  return item.fixedVersions?.join(', ') ?? item.fixedVersion;
}

function matchesSearch(query: string, ...fields: (string | null)[]) {
  return query === '' || fields.some((value) => value?.toLowerCase().includes(query));
}

export function filterPackages(packages: GitHubSourceReport['dependencies']['packages'], query: string) {
  return packages.filter((item) => matchesSearch(query, `${item.name}@${item.version}`, item.manifest));
}

export function filterAdvisories(
  { ranked, bySeverity }: AdvisoryIndex,
  { severity, packageName, search }: AdvisoryFilters,
) {
  const candidates = severity === '' ? ranked : bySeverity[severity];

  return candidates.filter(
    ({ item }) =>
      matchesSearch(packageName, item.packageName) &&
      matchesSearch(
        search,
        item.id,
        `${item.packageName}@${item.installedVersion}`,
        advisoryFix(item),
        item.manifest,
      ),
  );
}
