import type { GitHubLunaContext, GitHubSourceReport } from '@/shared/api/scans/githubScanTransport';
function lunaCitation(report: GitHubSourceReport, findingId: string) {
  const advisory = /^advisory-(\d+)$/.exec(findingId);

  if (advisory) {
    const position = Number(advisory[1]) - 1;
    const finding = report.vulnerabilities.findings[position];

    return finding
      ? {
          label: `${finding.id} · ${finding.packageName}@${finding.installedVersion} · ${finding.severity}`,
          severity: finding.severity,
          navigation: { index: position, check: undefined } as const,
        }
      : { label: findingId, severity: null, navigation: null };
  }

  const fileCitation = /^(secret|config)-(\d+)$/.exec(findingId);

  if (fileCitation) {
    const check = fileCitation[1] === 'secret' ? 'secrets' : 'configuration';
    const index = Number(fileCitation[2]) - 1;
    const finding = report[check].findings[index];

    return {
      label: finding
        ? `${finding.ruleId} · ${finding.path ?? 'файл не указан'}${finding.line ? `:${finding.line}` : ''}`
        : findingId,
      severity: null,
      navigation: finding ? ({ index, check } as const) : null,
    };
  }

  return { label: findingId, severity: null, navigation: null };
}

export function explanationPoints(
  report: GitHubSourceReport,
  explanation: string[],
  citations: GitHubLunaContext['citations'],
) {
  const sources = new Set<string>();
  const points = explanation.map((text, position) => ({
    text,
    citations: (citations?.[position] ?? []).map((id) => {
      sources.add(id);

      return { id, ...lunaCitation(report, id) };
    }),
  }));

  return { points, sourceCount: sources.size };
}
