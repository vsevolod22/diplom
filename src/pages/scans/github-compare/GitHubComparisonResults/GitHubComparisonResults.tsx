import type { Ref } from 'react';
import { stateLabels } from '@/features/scans/scanStateLabels';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import { Badge } from '@/shared/ui/feedback/Badge';
import {
  commonDatabaseDate,
  compareGitHubStaticFacts,
  compareGitHubVulnerabilities,
  gitHubCommitIdentity,
  type GitHubReportPair,
  type SavedGitHubReport,
} from '../githubComparison';
import { ComparisonLimits } from '../ComparisonLimits/ComparisonLimits';
import { ReportDate } from '../ReportDate/ReportDate';
import { StaticComparison } from '../StaticComparison/StaticComparison';
import { VulnerabilityComparison } from '../VulnerabilityComparison/VulnerabilityComparison';

function CommitSummary({ scan, linkLabel }: { scan: SavedGitHubReport; linkLabel: string }) {
  const { sha } = gitHubCommitIdentity(scan.commitUrl);

  return (
    <div className="github-compare__commit">
      <WorkbenchLink to={`/scans/github/${scan.scanId}`}>{linkLabel}</WorkbenchLink>
      <p className="github-compare__commit-identity">
        <code title={sha}>{sha.slice(0, 12)}</code>
        <Badge tone={scan.state === 'partial' ? 'warning' : 'neutral'}>{stateLabels[scan.state]}</Badge>
      </p>
      <p className="github-compare__meta">
        Проверено: <ReportDate value={scan.report.checkedAt} />
      </p>
    </div>
  );
}

export function GitHubComparisonResults({
  baseline,
  candidate,
  headingRef,
}: GitHubReportPair & { headingRef: Ref<HTMLHeadingElement> }) {
  const { repository } = gitHubCommitIdentity(baseline.commitUrl);
  const before = baseline.report;
  const after = candidate.report;
  const vulnerabilities = compareGitHubVulnerabilities(before, after);
  const configuration = compareGitHubStaticFacts(before, after, 'configuration');
  const secrets = compareGitHubStaticFacts(before, after, 'secrets');
  const vulnerabilitiesLimited = vulnerabilities.coverageGap !== null;
  const staticLimited = !configuration.coverageKnown || !secrets.coverageKnown;
  const commonDb = commonDatabaseDate(before, after);

  return (
    <section className="github-scans__report" aria-labelledby="github-compare-results">
      <header className="github-scans__panel github-compare__summary">
        <h2 id="github-compare-results" ref={headingRef} tabIndex={-1}>
          Результаты сравнения
        </h2>
        <p>
          Репозиторий: <strong>{repository}</strong>
        </p>
        <p>
          Сравниваем находки из отчётов. Изменения кода и полный список изменений пакетов здесь не показаны.
        </p>
        <div className="github-compare__columns">
          <CommitSummary scan={baseline} linkLabel="Было — исходный отчёт" />
          <CommitSummary scan={candidate} linkLabel="Стало — второй отчёт" />
        </div>
        {vulnerabilitiesLimited || staticLimited ? (
          <ComparisonLimits
            key={`${baseline.scanId}:${candidate.scanId}`}
            baseline={before}
            candidate={after}
            vulnerabilitiesLimited={vulnerabilitiesLimited}
            staticLimited={staticLimited}
          />
        ) : null}
      </header>
      <VulnerabilityComparison
        comparison={vulnerabilities}
        databaseDate={commonDb}
        baseline={before}
        candidate={after}
      />
      <StaticComparison title="Конфигурация" section="configuration" comparison={configuration} />
      <StaticComparison title="Возможные секреты" section="secrets" comparison={secrets} />
    </section>
  );
}
