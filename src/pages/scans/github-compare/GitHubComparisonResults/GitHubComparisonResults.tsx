import type { ReactNode, Ref } from 'react';
import { stateLabels } from '@/features/scans/scanStateLabels';
import { githubStaticRule, type GitHubStaticCheck } from '@/shared/api/scans/githubReportExport';
import type { GitHubSourceReport } from '@/shared/api/scans/githubScanTransport';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import { Alert } from '@/shared/ui/feedback/Alert';
import { Badge } from '@/shared/ui/feedback/Badge';
import {
  compareGitHubStaticFacts,
  compareGitHubVulnerabilities,
  gitHubCommitIdentity,
  gitHubComparisonDate,
  opaqueFileReference,
  type FindingMatch,
  type GitHubReportPair,
  type SavedGitHubReport,
} from '../githubComparison';

type Vulnerability = GitHubSourceReport['vulnerabilities']['findings'][number];
type StaticFinding = GitHubSourceReport['configuration']['findings'][number];

const staticCheckLabels = [
  ['configuration', 'конфигурация'],
  ['secrets', 'возможные секреты'],
] as const;
const checkLabels = [
  ['dependencies', 'зависимости'],
  ['vulnerabilities', 'уязвимости'],
  ...staticCheckLabels,
] as const;
const limitedOutcomes = [
  ['partial', 'проверено частично'],
  ['failed', 'не проверено из-за ошибки'],
  ['unsupported', 'не поддерживается'],
] as const;

function ReportDate({ value }: { value: string }) {
  return <time dateTime={value}>{gitHubComparisonDate.format(new Date(value))}</time>;
}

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
        <ReportDate value={scan.report.checkedAt} />
      </p>
    </div>
  );
}

function reportLimitations(report: GitHubSourceReport) {
  const reasons: string[] = [];
  if (report.omittedFiles > 0)
    reasons.push(`пропущено файлов: ${report.omittedFiles} из ${report.trackedFiles}`);

  for (const [outcome, reason] of limitedOutcomes) {
    const checks = checkLabels
      .filter(([check]) => report[check].outcome === outcome)
      .map(([, label]) => label);
    if (checks.length > 0) reasons.push(`${reason} (${checks.join(', ')})`);
  }
  if (report.dependencies.outcome === 'checked' && report.dependencies.lockfiles.length === 0) {
    reasons.push('нет lock-файлов');
  }
  for (const [check, label] of staticCheckLabels) {
    const missingReferences = report[check].findings.filter(
      ({ path }) => opaqueFileReference(path) === null,
    ).length;
    if (missingReferences > 0) reasons.push(`${label} — находок без ID файла: ${missingReferences}`);
  }
  return reasons;
}

function ComparabilityNote({
  baseline,
  candidate,
  vulnerabilitiesLimited,
  staticLimited,
}: {
  baseline: GitHubSourceReport;
  candidate: GitHubSourceReport;
  vulnerabilitiesLimited: boolean;
  staticLimited: boolean;
}) {
  const baselineReasons = reportLimitations(baseline);
  const candidateReasons = reportLimitations(candidate);
  const baselineDb = baseline.vulnerabilities.dbUpdatedAt;
  const candidateDb = candidate.vulnerabilities.dbUpdatedAt;
  return (
    <Alert role="note" aria-labelledby="github-compare-limits" className="github-compare__limits">
      <details>
        <summary id="github-compare-limits">Ограничения сравнения</summary>
        <ul>
          {baselineReasons.length > 0 ? (
            <li>
              <strong>Исходный отчёт:</strong> {baselineReasons.join('; ')}.
            </li>
          ) : null}
          {candidateReasons.length > 0 ? (
            <li>
              <strong>Второй отчёт:</strong> {candidateReasons.join('; ')}.
            </li>
          ) : null}
          {baselineDb && candidateDb && baselineDb !== candidateDb ? (
            <li>
              Разные даты обновления базы уязвимостей: исходный отчёт —{' '}
              <time dateTime={baselineDb}>{baselineDb}</time>; второй —{' '}
              <time dateTime={candidateDb}>{candidateDb}</time>.
            </li>
          ) : null}
        </ul>
        {vulnerabilitiesLimited ? <p>Подтвердить исправления уязвимостей нельзя.</p> : null}
        {staticLimited ? (
          <p>По неполной проверке нельзя судить о появлении или исчезновении находок.</p>
        ) : null}
      </details>
    </Alert>
  );
}

type FindingsGroupProps<Row> = {
  title: string;
  rows: Row[];
  renderRow: (row: Row) => ReactNode;
};

function FindingsGroup<Row extends { key: string }>({ title, rows, renderRow }: FindingsGroupProps<Row>) {
  if (rows.length === 0) return null;

  return (
    <details className="github-compare__findings">
      <summary>
        {title} · {rows.length}
      </summary>
      <ul>
        {rows.map((row) => (
          <li key={row.key}>{renderRow(row)}</li>
        ))}
      </ul>
    </details>
  );
}

function VulnerabilityRow({
  match,
  fixedVersion,
}: {
  match: FindingMatch<Vulnerability>;
  fixedVersion?: string;
}) {
  const alert = match.baseline[0] ?? match.candidate[0];
  const before = [...new Set(match.baseline.map((item) => item.installedVersion))];
  const after = [...new Set(match.candidate.map((item) => item.installedVersion))];
  return (
    <>
      <p>
        <strong>{alert.id}</strong> · <code>{alert.packageName}</code> · <code>{alert.manifest}</code>
      </p>
      {before.length > 0 ? (
        <p>
          Исходные версии: <code>{before.join(', ')}</code>
        </p>
      ) : null}
      {after.length > 0 ? (
        <p>
          Версии во втором отчёте: <code>{after.join(', ')}</code>
        </p>
      ) : null}
      {fixedVersion ? (
        <p>
          Версия с исправлением: <code>{fixedVersion}</code>
        </p>
      ) : null}
    </>
  );
}

function VulnerabilityComparison({
  comparison,
  databaseDate,
}: {
  comparison: ReturnType<typeof compareGitHubVulnerabilities>;
  databaseDate: string | null;
}) {
  const renderRow = (match: FindingMatch<Vulnerability>) => <VulnerabilityRow match={match} />;
  const { onlyCandidate, onlyBaseline, inBoth, fixed, coverageGap } = comparison;
  const hasFindings = onlyCandidate.length + onlyBaseline.length + inBoth.length + fixed.length > 0;

  return (
    <section className="github-scans__panel" aria-labelledby="github-compare-vulnerabilities">
      <h3 id="github-compare-vulnerabilities">Уязвимости зависимостей</h3>
      {databaseDate ? (
        <p className="github-compare__meta">
          База обновлена: <ReportDate value={databaseDate} />
        </p>
      ) : null}
      {hasFindings ? (
        <div className="github-compare__groups">
          <FindingsGroup
            title={coverageGap ? 'Только во втором отчёте' : 'Новые находки'}
            rows={onlyCandidate}
            renderRow={renderRow}
          />
          <FindingsGroup title="В обоих отчётах" rows={inBoth} renderRow={renderRow} />
          <FindingsGroup
            title="Исправлены"
            rows={fixed}
            renderRow={(match) => <VulnerabilityRow match={match} fixedVersion={match.fixedVersion} />}
          />
          <FindingsGroup title="Только в исходном отчёте" rows={onlyBaseline} renderRow={renderRow} />
        </div>
      ) : (
        <p>{coverageGap ? 'Недостаточно данных.' : 'Уязвимостей не найдено.'}</p>
      )}
    </section>
  );
}

function StaticRow({ match, section }: { match: FindingMatch<StaticFinding>; section: GitHubStaticCheck }) {
  const finding = match.baseline[0] ?? match.candidate[0];
  const rule = githubStaticRule(section, finding.ruleId);
  const reference = opaqueFileReference(finding.path);
  return (
    <>
      <p>
        <strong>{rule.label}</strong> · <code>{rule.id}</code>
      </p>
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

function StaticComparison({ title, section, comparison }: StaticComparisonProps) {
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
  const commonDb =
    before.vulnerabilities.dbUpdatedAt === after.vulnerabilities.dbUpdatedAt
      ? before.vulnerabilities.dbUpdatedAt
      : null;

  return (
    <section className="github-scans__report" aria-labelledby="github-compare-results">
      <header className="github-scans__panel github-compare__summary">
        <h2 id="github-compare-results" ref={headingRef} tabIndex={-1}>
          Результаты сравнения
        </h2>
        <p>
          Репозиторий: <strong>{repository}</strong>
        </p>
        <div className="github-compare__columns">
          <CommitSummary scan={baseline} linkLabel="Исходный отчёт" />
          <CommitSummary scan={candidate} linkLabel="Второй отчёт" />
        </div>
        {vulnerabilitiesLimited || staticLimited ? (
          <ComparabilityNote
            baseline={before}
            candidate={after}
            vulnerabilitiesLimited={vulnerabilitiesLimited}
            staticLimited={staticLimited}
          />
        ) : null}
      </header>
      <VulnerabilityComparison comparison={vulnerabilities} databaseDate={commonDb} />
      <StaticComparison title="Конфигурация" section="configuration" comparison={configuration} />
      <StaticComparison title="Возможные секреты" section="secrets" comparison={secrets} />
    </section>
  );
}
