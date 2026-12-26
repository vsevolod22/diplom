import { githubStaticRule, type GitHubStaticCheck } from '@/shared/api/scans/githubReportExport';
import type { GitHubSourceReport } from '@/shared/api/scans/githubScanTransport';
import { opaqueFileReference, type compareGitHubStaticFacts, type FindingMatch } from '../githubComparison';
import { FindingsGroup } from '../FindingsGroup/FindingsGroup';

type StaticFinding = GitHubSourceReport['configuration']['findings'][number];

function StaticRow({ match, section }: { match: FindingMatch<StaticFinding>; section: GitHubStaticCheck }) {
  const finding = match.baseline[0] ?? match.candidate[0];
  const rule = githubStaticRule(section, finding.ruleId);
  const reference = opaqueFileReference(finding.path);
  const before = match.baseline.length;
  const after = match.candidate.length;

  return (
    <>
      <p>
        <strong>{rule.label}</strong> · <code>{rule.id}</code>
      </p>
      {before > 1 || after > 1 ? (
        <p>
          {before && after
            ? `Замечаний: было ${before}, стало ${after}.`
            : `Замечаний в отчёте: ${before || after}.`}
        </p>
      ) : null}
      {reference ? (
        <p>
          ID файла: <code>{reference}</code>
        </p>
      ) : (
        <p>ID файла недоступен.</p>
      )}
    </>
  );
}

type StaticComparisonProps = {
  title: string;
  section: GitHubStaticCheck;
  comparison: ReturnType<typeof compareGitHubStaticFacts>;
};

export function StaticComparison({ title, section, comparison }: StaticComparisonProps) {
  const headingId = `github-compare-${section}`;
  const renderRow = (match: FindingMatch<StaticFinding>) => <StaticRow match={match} section={section} />;
  const { onlyCandidate, onlyBaseline, inBoth, coverageKnown } = comparison;
  const hasFindings = onlyCandidate.length + onlyBaseline.length + inBoth.length > 0;

  return (
    <section className="github-scans__panel" aria-labelledby={headingId}>
      <h3 id={headingId}>{title}</h3>
      {hasFindings ? (
        <div className="github-compare__groups">
          <FindingsGroup title="Только во втором отчёте" rows={onlyCandidate} renderRow={renderRow} />
          <FindingsGroup title="В обоих отчётах" rows={inBoth} renderRow={renderRow} />
          <FindingsGroup title="Только в исходном отчёте" rows={onlyBaseline} renderRow={renderRow} />
        </div>
      ) : (
        <p>{coverageKnown ? 'Находок нет.' : 'Недостаточно данных.'}</p>
      )}
    </section>
  );
}
