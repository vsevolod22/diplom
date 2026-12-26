import type { ArchiveCheck } from '@/shared/api/scans/archiveTransport';

export const severity = {
  critical: 'Критично',
  high: 'Высокая',
  medium: 'Средняя',
  low: 'Низкая',
  info: 'Сведения',
};

const severityLevels = Object.keys(severity) as (keyof typeof severity)[];

export function groupVulnerabilities(findings: ArchiveCheck['findings']) {
  return [
    { key: 'all', label: 'Все', rows: findings },
    ...severityLevels.map((level) => ({
      key: level,
      label: severity[level],
      rows: findings.filter((item) => item.severity === level),
    })),
  ].filter((group) => group.rows.length);
}

const pageSize = 5;

export function vulnerabilityPage(findings: ArchiveCheck['findings'], query: string, page: number) {
  const matches = query
    ? findings.filter((row) => `${row.title} ${row.detail ?? ''}`.toLowerCase().includes(query))
    : findings;
  const start = page * pageSize;
  const end = Math.min(start + pageSize, matches.length);

  return {
    rows: matches.slice(start, end),
    total: matches.length,
    start,
    end,
    paginated: matches.length > pageSize,
  };
}
