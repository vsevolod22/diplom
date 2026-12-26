import { scanCommitTarget, scanImageTagReference, scanImageTarget } from '@/features/scans/scanDisplay';
import type { ScanHistoryRow } from '@/shared/api/scans/scanHistoryTransport';

export const SOURCE_LABELS = { all: 'Все типы', image: 'Образ', github: 'Коммит GitHub' };

export function summarizeHistory(scans: ScanHistoryRow[]) {
  const commitRuns = new Map<string, number>();
  let githubCount = 0;
  for (const scan of scans) {
    if (scan.source === 'github') {
      githubCount++;
      const key = scan.target.toLowerCase();
      commitRuns.set(key, (commitRuns.get(key) ?? 0) + 1);
    }
  }

  return {
    githubCount,
    repeatedCommit: (scan: ScanHistoryRow) =>
      scan.source === 'github' && (commitRuns.get(scan.target.toLowerCase()) ?? 0) > 1,
  };
}

export function presentHistoryRow(scan: ScanHistoryRow, submitted: string | undefined) {
  const github = scan.source === 'github';
  const path = github ? '/scans/github' : '/scans';
  const active = scan.state === 'queued' || scan.state === 'running';
  const action = active ? 'Ход проверки' : 'Открыть отчёт';
  const commit = github ? scanCommitTarget(scan.target) : null;
  const { image: imageTarget, digest } = scanImageTarget(scan.target);
  const apiTagged = github ? undefined : scanImageTagReference(scan.target, scan.imageTag);
  const tagged = apiTagged ?? submitted;
  const target = commit ? `${commit.repository} · SHA ${commit.sha.slice(0, 12)}` : (tagged ?? imageTarget);
  const taggedTarget = tagged && digest ? `${tagged}@${digest}` : tagged;
  const fullTarget = commit ? `${commit.repository} · SHA ${commit.sha}` : (taggedTarget ?? scan.target);
  const identifier = commit?.sha ?? digest;

  return {
    action,
    target,
    fullTarget,
    identifier,
    digest,
    title: github ? scan.target : fullTarget,
    to: `${path}/${encodeURIComponent(scan.scanId)}`,
  };
}
