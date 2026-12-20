import { useEffect, useState, type ReactNode, type Ref } from 'react';
import { toast } from 'sonner';
import { stateLabels } from '@/features/scans/scanStateLabels';
import { githubStaticRule, type GitHubStaticCheck } from '@/shared/api/scans/githubReportExport';
import type { GitHubSourceReport } from '@/shared/api/scans/githubScanTransport';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import { ScanInfoDialog } from '@/shared/ui/dialogs/ScanInfoDialog';
import { Badge } from '@/shared/ui/feedback/Badge';
import {
  advisoryPathsDiffer,
  commonAdvisories,
  commonDatabaseDate,
  compareGitHubStaticFacts,
  compareGitHubVulnerabilities,
  compareMatchSeverities,
  gitHubCommitIdentity,
  gitHubComparisonDate,
  opaqueFileReference,
  type FindingMatch,
  type GitHubReportPair,
  type SavedGitHubReport,
  type VulnerabilitySeverity,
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
        Проверено: <ReportDate value={scan.report.checkedAt} />
      </p>
    </div>
  );
}

function reportLimitations(report: GitHubSourceReport) {
  const reasons: string[] = [];

  if (report.omittedFiles > 0) {
    reasons.push(`пропущено файлов: ${report.omittedFiles} из ${report.trackedFiles}`);
  }

  for (const [outcome, reason] of limitedOutcomes) {
    const checks = checkLabels
      .filter(([check]) => report[check].outcome === outcome)
      .map(([, label]) => label);

    if (checks.length > 0) {
      reasons.push(`${reason} (${checks.join(', ')})`);
    }
  }

  if (report.dependencies.outcome === 'checked' && report.dependencies.lockfiles.length === 0) {
    reasons.push('нет lock-файлов');
  }

  for (const [check, label] of staticCheckLabels) {
    const missingReferences = report[check].findings.filter(
      ({ path }) => opaqueFileReference(path) === null,
    ).length;

    if (missingReferences > 0) {
      reasons.push(`${label} — находок без ID файла: ${missingReferences}`);
    }
  }

  return reasons;
}

function ComparisonLimits({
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
  const [open, setOpen] = useState(false);
  const baselineReasons = reportLimitations(baseline);
  const candidateReasons = reportLimitations(candidate);
  const baselineDb = baseline.vulnerabilities.dbUpdatedAt;
  const candidateDb = candidate.vulnerabilities.dbUpdatedAt;
  const differentDatabaseDates =
    baselineDb !== null && candidateDb !== null && !commonDatabaseDate(baseline, candidate);

  useEffect(() => {
    const id = toast.warning('У сравнения есть ограничения.', {
      closeButton: true,
      action: { label: 'Подробнее', onClick: () => setOpen(true) },
    });

    return () => {
      toast.dismiss(id);
    };
  }, []);

  return (
    <div className="github-compare__limits">
      <ScanInfoDialog
        title="Ограничения сравнения"
        description="Что можно подтвердить по этим отчётам?"
        open={open}
        onOpenChange={setOpen}
      >
        {vulnerabilitiesLimited ? <p>Подтвердить исправления уязвимостей нельзя.</p> : null}
        {differentDatabaseDates ? (
          <p>Даты обновления базы уязвимостей различаются. Это может повлиять на список находок.</p>
        ) : null}
        {staticLimited ? (
          <p>
            По неполной проверке конфигурации или секретов нельзя судить о появлении или исчезновении находок.
          </p>
        ) : null}
        <ul className="mt-3 list-disc space-y-2 ps-5">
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
          {differentDatabaseDates ? (
            <li>
              Разные даты обновления базы уязвимостей: исходный отчёт —{' '}
              <time dateTime={baselineDb}>{baselineDb}</time>; второй —{' '}
              <time dateTime={candidateDb}>{candidateDb}</time>.
            </li>
          ) : null}
        </ul>
      </ScanInfoDialog>
    </div>
  );
}

type FindingsGroupProps<Row> = {
  title: string;
  rows: Row[];
  renderRow: (row: Row) => ReactNode;
  showEmpty?: boolean;
};

function FindingsGroup<Row extends { key: string }>({
  title,
  rows,
  renderRow,
  showEmpty = false,
}: FindingsGroupProps<Row>) {
  const label = `${title} · ${rows.length}`;

  if (rows.length === 0) {
    return showEmpty ? <p>{label}</p> : null;
  }

  return (
    <details className="github-compare__findings">
      <summary>{label}</summary>
      <ul>
        {rows.map((row) => (
          <li key={row.key}>{renderRow(row)}</li>
        ))}
      </ul>
    </details>
  );
}

const severityLabels: Record<VulnerabilitySeverity, string> = {
  CRITICAL: 'Критическая',
  HIGH: 'Высокая',
  MEDIUM: 'Средняя',
  LOW: 'Низкая',
  UNKNOWN: 'оценка отсутствует',
};

function SeverityValues({ values }: { values: VulnerabilitySeverity[] }) {
  return (
    <>
      {values.map((severity, index) => (
        <span key={severity}>
          {index > 0 ? ', ' : null}
          <span className="github-compare__severity" data-severity={severity}>
            {severityLabels[severity]}
          </span>
        </span>
      ))}
    </>
  );
}

function MatchSeverity({ match }: { match: FindingMatch<Vulnerability> }) {
  const { baseline, candidate, differs } = compareMatchSeverities(match);
  const values = baseline.length > 0 ? baseline : candidate;

  if (values.length === 0) {
    return null;
  }

  return (
    <p className="github-compare__severity-line">
      {differs ? (
        <>
          <strong>Серьёзность различается:</strong> в исходном отчёте — <SeverityValues values={baseline} />,
          во втором — <SeverityValues values={candidate} />.
        </>
      ) : (
        <>
          <strong>Серьёзность:</strong> <SeverityValues values={values} />
        </>
      )}
    </p>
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
      <MatchSeverity match={match} />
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

function advisoryLocations(rows: Vulnerability[]) {
  return [
    ...new Set(rows.map((item) => `${item.packageName}@${item.installedVersion} (${item.manifest})`)),
  ].join(', ');
}

function versionsDiffer({ baseline, candidate }: FindingMatch<Vulnerability>) {
  const before = new Set(baseline.map((item) => item.installedVersion));
  const after = new Set(candidate.map((item) => item.installedVersion));

  return before.size !== after.size || [...before].some((version) => !after.has(version));
}

function VulnerabilityComparison({
  comparison,
  databaseDate,
  baseline,
  candidate,
}: {
  comparison: ReturnType<typeof compareGitHubVulnerabilities>;
  databaseDate: string | null;
  baseline: GitHubSourceReport;
  candidate: GitHubSourceReport;
}) {
  const renderRow = (match: FindingMatch<Vulnerability>) => <VulnerabilityRow match={match} />;
  const { onlyCandidate, onlyBaseline, inBoth, fixed, coverageGap } = comparison;
  const baselineRecords = baseline.vulnerabilities.findings.length;
  const candidateRecords = candidate.vulnerabilities.findings.length;
  const baselineGroups = inBoth.length + onlyBaseline.length + fixed.length;
  const candidateGroups = inBoth.length + onlyCandidate.length;
  const noFindings = baselineRecords === 0 && candidateRecords === 0;
  const beforePaths = new Set(baseline.dependencies.lockfiles);
  const afterPaths = new Set(candidate.dependencies.lockfiles);
  const pathSetsDiffer =
    beforePaths.size !== afterPaths.size || [...beforePaths].some((path) => !afterPaths.has(path));
  const lockfilesDiffer = beforePaths.size > 0 && afterPaths.size > 0 && pathSetsDiffer;
  const commonIds = commonAdvisories(baseline, candidate);
  const showCommonIds = lockfilesDiffer || commonIds.some(advisoryPathsDiffer);
  const changedVersions = inBoth.filter(versionsDiffer);

  return (
    <section className="github-scans__panel" aria-labelledby="github-compare-vulnerabilities">
      <h3 id="github-compare-vulnerabilities">Уязвимости зависимостей</h3>
      {databaseDate ? (
        <p className="github-compare__meta">
          База обновлена: <ReportDate value={databaseDate} />
        </p>
      ) : null}
      <div>
        <p>
          Исходный отчёт: записей&nbsp;{baselineRecords}, групп&nbsp;{baselineGroups}.
        </p>
        <p>
          Второй отчёт: записей&nbsp;{candidateRecords}, групп&nbsp;{candidateGroups}.
        </p>
      </div>
      <p className="github-compare__meta">
        Группы сопоставляются по пути к lock-файлу, имени пакета и ID уязвимости.
      </p>
      {lockfilesDiffer ? (
        <p>
          <strong>Пути к lock-файлам различаются.</strong>{' '}
          {beforePaths.size === 1 && afterPaths.size === 1 ? (
            <>
              Было: <code>{[...beforePaths][0]}</code>; стало: <code>{[...afterPaths][0]}</code>.{' '}
            </>
          ) : null}
          Пакет с тем же ID уязвимости в разных файлах попадает в разные группы. Исправления между такими
          группами не подтверждаются.
          {inBoth.length === 0 && baselineRecords > 0 && candidateRecords > 0
            ? ' Ноль общих групп не означает, что общих уязвимостей нет.'
            : null}
        </p>
      ) : null}
      {noFindings ? (
        <p>
          {coverageGap
            ? 'Недостаточно данных, чтобы сделать вывод об уязвимостях.'
            : 'В проверенных зависимостях уязвимостей не найдено.'}
        </p>
      ) : null}
      <div className="github-compare__groups">
        {showCommonIds ? (
          <FindingsGroup
            title="Общие ID уязвимостей без учёта пути и пакета"
            rows={commonIds}
            showEmpty
            renderRow={(match) => (
              <>
                <strong>{match.key}</strong>
                <MatchSeverity match={match} />
                <p>
                  Было: <code>{advisoryLocations(match.baseline)}</code>
                </p>
                <p>
                  Стало: <code>{advisoryLocations(match.candidate)}</code>
                </p>
              </>
            )}
          />
        ) : null}
        <FindingsGroup
          title={coverageGap || showCommonIds ? 'Только во втором отчёте' : 'Новые находки'}
          rows={onlyCandidate}
          renderRow={renderRow}
          showEmpty
        />
        {inBoth.length > 0 ? (
          changedVersions.length > 0 ? (
            <FindingsGroup
              title="Разные версии в общих группах"
              rows={changedVersions}
              renderRow={renderRow}
            />
          ) : (
            <p>В общих группах версии пакетов совпадают.</p>
          )
        ) : null}
        <FindingsGroup title="В обоих отчётах" rows={inBoth} renderRow={renderRow} showEmpty />
        {coverageGap ? (
          <p>Исправления: недостаточно данных для подтверждения.</p>
        ) : (
          <FindingsGroup
            title="Исправлены"
            rows={fixed}
            renderRow={(match) => <VulnerabilityRow match={match} fixedVersion={match.fixedVersion} />}
            showEmpty
          />
        )}
        <FindingsGroup title="Только в исходном отчёте" rows={onlyBaseline} renderRow={renderRow} showEmpty />
      </div>
    </section>
  );
}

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
