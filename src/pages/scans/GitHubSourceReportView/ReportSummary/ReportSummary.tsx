import type { GitHubSourceReport } from '@/shared/api/scans/githubScanTransport';
import { GitHubArchiveCheck } from '../../GitHubArchiveCheck/GitHubArchiveCheck';
import { archiveReasons, type ReportCoverage } from '../reportCoverage';
import { CoverageReasonList, ReportTime } from '../ReportFacts/ReportFacts';
import { reportStages, stageHeadingIds, tabLabels, type ReportStage, type StageTab } from '../reportVisit';

const coverageLabels: Record<ReportStage, string> = {
  dependencies: 'Зависимости JavaScript',
  vulnerabilities: 'Уязвимости',
  secrets: 'Возможные секреты',
  configuration: 'Конфигурация (Dockerfile и Compose)',
};

function StageOpenLink({ tab, onOpenTab }: { tab: ReportStage; onOpenTab: (tab: StageTab) => void }) {
  const label = tab === 'secrets' ? coverageLabels[tab] : tabLabels[tab];

  return (
    <a
      className="github-source-report__stage-link"
      href={`#${stageHeadingIds[tab]}`}
      aria-label={`Открыть раздел «${label}»`}
      onClick={(event) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
          return;
        }

        event.preventDefault();
        onOpenTab(tab);
      }}
    >
      Открыть
    </a>
  );
}

function ReportLimitations({ report }: { report: GitHubSourceReport }) {
  const { omittedFiles, trackedFiles, omissions } = report;
  const archiveIncomplete = omittedFiles > 0;
  const incompleteLabels = reportStages
    .filter((stage) => report[stage].outcome !== 'checked')
    .map((stage) => tabLabels[stage]);

  if (!archiveIncomplete && incompleteLabels.length === 0) {
    return null;
  }

  return (
    <div className="github-source-report__limitations">
      <strong>Почему отчёт частичный</strong>
      {archiveIncomplete ? (
        <p>
          Файлов архива вне анализа: {omittedFiles} из {trackedFiles}.{' '}
          {omissions ? 'Причины пропуска — ниже.' : 'Причины и имена не сохранены в этом отчёте.'}
        </p>
      ) : null}
      {archiveIncomplete && omissions ? (
        <CoverageReasonList label="Причины пропуска файлов" items={archiveReasons(omissions)} />
      ) : null}
      {incompleteLabels.length > 0 ? <p>Неполный результат: {incompleteLabels.join(', ')}.</p> : null}
    </div>
  );
}

function StageDetail({
  stage,
  report,
  coverage,
}: {
  stage: ReportStage;
  report: GitHubSourceReport;
  coverage: ReportCoverage;
}) {
  if (stage === 'dependencies') {
    const count = report.dependencies.lockfiles.length;

    return count > 0 ? <small>Lock-файлов: {count}</small> : null;
  }

  if (stage === 'vulnerabilities') {
    const { dbUpdatedAt } = report.vulnerabilities;

    return dbUpdatedAt ? (
      <small>
        База обновлена: <ReportTime value={dbUpdatedAt} />
      </small>
    ) : null;
  }

  const { files, note, reasons } = coverage[stage];
  const reasonText = reasons.map(({ label, count }) => `${label}: ${count}`).join(' · ');

  return (
    <>
      <small>{files}</small>
      {note ? <small>{note}</small> : null}
      {reasonText ? <small className="github-source-report__reason-line">{reasonText}</small> : null}
    </>
  );
}

export function ReportSummary({
  report,
  coverage,
  onOpenTab,
}: {
  report: GitHubSourceReport;
  coverage: ReportCoverage;
  onOpenTab: (tab: StageTab) => void;
}) {
  const headingId = stageHeadingIds.summary;

  return (
    <section className="github-source-report__panel" aria-labelledby={headingId}>
      <h3 id={headingId} tabIndex={-1}>
        Охват проверки
      </h3>
      <ReportLimitations report={report} />
      {report.omittedFiles > 0 ? <GitHubArchiveCheck report={report} /> : null}
      <dl className="github-source-report__file-counts">
        <div>
          <dt>Файлов в архиве</dt>
          <dd>{report.trackedFiles}</dd>
        </div>
        <div>
          <dt>Доступно для анализа</dt>
          <dd>{report.inspectedFiles}</dd>
        </div>
        <div>
          <dt>Пропущено</dt>
          <dd>{report.omittedFiles}</dd>
        </div>
      </dl>
      <dl className="github-source-report__coverage">
        {reportStages.map((stage) => (
          <div key={coverageLabels[stage]}>
            <dt>{coverageLabels[stage]}</dt>
            <dd data-outcome={report[stage].outcome}>
              {coverage[stage].message}
              <div className="github-source-report__detail">
                <StageDetail stage={stage} report={report} coverage={coverage} />
                {coverage[stage].visible ? <StageOpenLink tab={stage} onOpenTab={onOpenTab} /> : null}
              </div>
            </dd>
          </div>
        ))}
      </dl>
      <p className="github-source-report__muted">
        Дата проверки: <ReportTime value={report.checkedAt} />
      </p>
      <details>
        <summary>SHA-256 архива</summary>
        <code>{report.archiveSha256}</code>
      </details>
    </section>
  );
}
