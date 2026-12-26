import type { ReactNode } from 'react';
import { formatScanTime } from '@/features/scans/scanDisplay';
import type { GitHubStaticCheck } from '@/shared/api/scans/githubReportExport';
import type { GitHubSourceReport } from '@/shared/api/scans/githubScanTransport';
import type { CoverageReason } from '../reportCoverage';

export function ReportFacts({
  result,
  message,
  scope,
  children,
}: {
  result: GitHubSourceReport['vulnerabilities' | GitHubStaticCheck];
  message: string;
  scope: string;
  children: ReactNode;
}) {
  return (
    <dl className="github-source-report__facts">
      <div>
        <dt>Результат</dt>
        <dd data-outcome={result.outcome} role={result.findings.length > 0 ? undefined : 'status'}>
          {message}
        </dd>
      </div>
      {children}
      <div>
        <dt>Область</dt>
        <dd>{scope}</dd>
      </div>
    </dl>
  );
}

export function ReportTime({ value }: { value: string }) {
  return <time dateTime={value}>{formatScanTime(value)}</time>;
}

export function CoverageReasonList({ label, items }: { label: string; items: readonly CoverageReason[] }) {
  return (
    <ul className="github-source-report__reasons" aria-label={label}>
      {items.map(({ key, label: reasonLabel, count, hint }) => (
        <li key={key}>
          <strong>
            {reasonLabel}: {count}
          </strong>
          {hint ? <small>{hint}</small> : null}
        </li>
      ))}
    </ul>
  );
}
