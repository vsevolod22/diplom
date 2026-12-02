export const reportSourceTargets = {
  all: 'scan-a1-findings',
  vuln: 'scan-report-vulnerabilities',
  secret: 'scan-report-secrets',
  config: 'scan-report-config',
} as const;

export type ReportSourceCategory = keyof typeof reportSourceTargets;
export type ReportSourceNavigate = (category: ReportSourceCategory) => boolean;

export function reportSourceFocusId(category: ReportSourceCategory): string {
  return category === 'all' ? reportSourceTargets.all : `${reportSourceTargets[category]}-heading`;
}

export function isReportSourceCategory(value: unknown): value is ReportSourceCategory {
  return typeof value === 'string' && Object.hasOwn(reportSourceTargets, value);
}
