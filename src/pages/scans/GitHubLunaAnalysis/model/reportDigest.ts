import type { GitHubSourceReport } from '@/shared/api/scans/githubScanTransport';
import { GITHUB_ADVISORY_SEVERITY_ORDER } from '../../githubAdvisoryOrder';
import { countLabel } from './reportText';

function joinParts(parts: string[]) {
  return `${parts.slice(0, -1).join(', ')} и ${parts[parts.length - 1]}`;
}

export function reportDigest(report: GitHubSourceReport) {
  const { vulnerabilities, secrets, configuration, dependencies } = report;
  const counts = [
    { count: vulnerabilities.findings.length, one: 'уязвимость', few: 'уязвимости', many: 'уязвимостей' },
    {
      count: secrets.findings.length,
      one: 'возможный секрет',
      few: 'возможных секрета',
      many: 'возможных секретов',
    },
    {
      count: configuration.findings.length,
      one: 'замечание к настройкам',
      few: 'замечания к настройкам',
      many: 'замечаний к настройкам',
    },
  ].filter(({ count }) => count > 0);

  if (!counts.length) {
    return null;
  }

  const total = counts.reduce((sum, { count }) => sum + count, 0);
  const severityCounts = GITHUB_ADVISORY_SEVERITY_ORDER.map((severity) => ({
    severity,
    count: vulnerabilities.findings.filter((item) => item.severity === severity).length,
  })).filter(({ count }) => count > 0);
  const incomplete =
    report.omittedFiles > 0 ||
    [dependencies.outcome, vulnerabilities.outcome, secrets.outcome, configuration.outcome].some(
      (outcome) => outcome !== 'checked',
    );

  const labels = counts.map(({ count, one, few, many }) => countLabel(count, one, few, many));
  const lead =
    labels.length === 1
      ? `В отчёте ${labels[0]}.`
      : `В отчёте ${countLabel(total, 'находка', 'находки', 'находок')}: ${joinParts(labels)}.`;

  return { lead, severityCounts, incomplete };
}
