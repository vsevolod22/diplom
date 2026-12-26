import { Archive, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { GitHubSourceReport } from '@/shared/api/scans/githubScanTransport';
import {
  ARCHIVE_REASON_LABELS,
  STAGE_REASON_LABELS,
  type ArchiveInspection,
  type ArchiveOmissionReason,
  type StageInspection,
  type StageSkipReason,
} from '../inspection/contract';

const archiveReasonOrder = Object.keys(ARCHIVE_REASON_LABELS) as ArchiveOmissionReason[];
const stageReasonOrder = Object.keys(STAGE_REASON_LABELS) as StageSkipReason[];

function formatBytes(bytes: number) {
  if (bytes < 1024) {
    return `${bytes} Б`;
  }

  if (bytes < 1024 ** 2) {
    return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} КБ`;
  }

  return `${(bytes / 1024 ** 2).toFixed(1)} МБ`;
}

function groupPathsByReason<Reason extends string>(
  items: readonly { path: string; reason: Reason }[],
  order: readonly Reason[],
) {
  const groups = new Map<Reason, string[]>();
  for (const { reason, path } of items) {
    const paths = groups.get(reason);

    if (paths) {
      paths.push(path);
    } else {
      groups.set(reason, [path]);
    }
  }

  return order.flatMap((reason) => {
    const paths = groups.get(reason);

    return paths ? [{ reason, paths }] : [];
  });
}

function PathList({ label, paths }: { label: string; paths: readonly string[] }) {
  if (paths.length === 0) {
    return null;
  }

  return (
    <ul className="github-archive-check__paths" aria-label={label}>
      {paths.map((path) => (
        <li key={path}>
          <code>{path}</code>
        </li>
      ))}
    </ul>
  );
}

function StageDetails({
  title,
  stage,
  available,
  check,
}: {
  title: string;
  stage: StageInspection;
  available: number;
  check: 'secrets' | 'configuration';
}) {
  const skippedGroups = groupPathsByReason(stage.skipped, stageReasonOrder);
  const archiveGroups = groupPathsByReason(stage.archiveOmitted, archiveReasonOrder);
  const notInspected = available - stage.inspectedFiles;
  const outOfScopeLabel = 'Вне области проверки (тип или имя файла)';

  return (
    <details className="github-archive-check__stage">
      <summary>
        <span>{title}</span>
        <span className="github-archive-check__stage-count">
          проверено {stage.inspectedFiles} из {available}; не проверено из доступных: {notInspected}
        </span>
      </summary>
      <div className="github-archive-check__stage-body">
        <p className="github-archive-check__meta">
          В области проверки: {stage.coverage.inScope} · вне области: {stage.coverage.outOfScope}
        </p>
        {skippedGroups.map(({ reason, paths }) => (
          <div key={reason} className="github-archive-check__reason">
            <strong>
              {STAGE_REASON_LABELS[reason]}: {paths.length}
            </strong>
            <PathList label={`${title}: ${STAGE_REASON_LABELS[reason]}`} paths={paths} />
          </div>
        ))}
        {archiveGroups.map(({ reason, paths }) => (
          <div key={`archive-${reason}`} className="github-archive-check__reason">
            <strong>
              Пропущено при отборе архива · {ARCHIVE_REASON_LABELS[reason]}: {paths.length}
            </strong>
            <PathList label={`${title}: ${ARCHIVE_REASON_LABELS[reason]}`} paths={paths} />
          </div>
        ))}
        {stage.coverage.outOfScope > 0 && check === 'secrets' ? (
          <div className="github-archive-check__reason">
            <strong>
              {outOfScopeLabel}: {stage.coverage.outOfScope}
            </strong>
            <PathList label={`${title}: ${outOfScopeLabel}`} paths={stage.outOfScopePaths} />
          </div>
        ) : null}
        {stage.inspectedFiles === stage.coverage.inScope &&
        stage.skipped.length === 0 &&
        stage.archiveOmitted.length === 0 ? (
          <p className="github-archive-check__meta">Пропусков на этапе нет.</p>
        ) : null}
        {check === 'configuration' && stage.coverage.inScope === 0 && stage.archiveOmitted.length === 0 ? (
          <p className="github-archive-check__meta">
            Dockerfile и файлов Compose нет в доступных файлах снимка.
          </p>
        ) : null}
      </div>
    </details>
  );
}

function ArchiveCoverage({
  report,
  inspection,
}: {
  report: GitHubSourceReport;
  inspection: ArchiveInspection;
}) {
  const { archive } = inspection;
  const counts = [
    { label: 'Файлов в архиве', actual: archive.trackedFiles, expected: report.trackedFiles },
    { label: 'Доступно для анализа', actual: archive.inspectedFiles, expected: report.inspectedFiles },
    { label: 'Пропущено', actual: archive.omittedFiles, expected: report.omittedFiles },
  ];
  const archiveOmissionGroups = groupPathsByReason(archive.omitted, archiveReasonOrder);

  return (
    <>
      <dl className="github-archive-check__counts">
        {counts.map(({ label, actual, expected }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{actual}</dd>
            {actual !== expected ? <small>В отчёте: {expected}</small> : null}
          </div>
        ))}
      </dl>
      <section className="github-archive-check__section" aria-label="Пропущено при отборе архива">
        <h3>Пропущено при отборе архива: {archive.omittedFiles}</h3>
        {archive.omitted.length === 0 ? (
          <p className="github-archive-check__meta">Пропущенных файлов нет.</p>
        ) : (
          archiveOmissionGroups.map(({ reason, paths }) => {
            const reportCount = report.omissions?.[reason];

            return (
              <div key={reason} className="github-archive-check__reason">
                <strong>
                  {ARCHIVE_REASON_LABELS[reason]}: {paths.length}
                  {reportCount !== undefined && reportCount !== paths.length ? (
                    <span className="github-archive-check__meta"> · в отчёте: {reportCount}</span>
                  ) : null}
                </strong>
                <PathList label={`Пропущено: ${ARCHIVE_REASON_LABELS[reason]}`} paths={paths} />
              </div>
            );
          })
        )}
      </section>
      <div className="github-archive-check__stages">
        <StageDetails
          title="Возможные секреты"
          stage={inspection.secrets}
          available={archive.inspectedFiles}
          check="secrets"
        />
        <StageDetails
          title="Конфигурация (Dockerfile и Compose)"
          stage={inspection.configuration}
          available={archive.inspectedFiles}
          check="configuration"
        />
      </div>
    </>
  );
}

export function ArchiveResult({
  report,
  fileName,
  size,
  inspection,
}: {
  report: GitHubSourceReport;
  fileName: string;
  size: number;
  inspection: ArchiveInspection;
}) {
  const shaMatches = inspection.sha256.toLowerCase() === report.archiveSha256.toLowerCase();

  return (
    <div className="github-archive-check__result">
      <p className="github-archive-check__file">
        <Archive size={15} aria-hidden="true" />
        <span>{fileName}</span>
        <span className="github-archive-check__meta">{formatBytes(size)}</span>
      </p>
      <div className="github-archive-check__sha" data-match={shaMatches ? 'true' : 'false'} role="status">
        <div className="github-archive-check__sha-head">
          {shaMatches ? (
            <ShieldCheck size={18} aria-hidden="true" />
          ) : (
            <ShieldAlert size={18} aria-hidden="true" />
          )}
          <strong>{shaMatches ? 'SHA-256 совпадает с отчётом' : 'SHA-256 не совпадает с отчётом'}</strong>
        </div>
        {!shaMatches ? <p>Это другой архив. Выберите архив проверенного коммита.</p> : null}
        <dl className="github-archive-check__hashes">
          <div>
            <dt>SHA-256 файла</dt>
            <dd>
              <code>{inspection.sha256}</code>
            </dd>
          </div>
          {!shaMatches ? (
            <div>
              <dt>SHA-256 в отчёте</dt>
              <dd>
                <code>{report.archiveSha256}</code>
              </dd>
            </div>
          ) : null}
        </dl>
      </div>
      {shaMatches ? <ArchiveCoverage report={report} inspection={inspection} /> : null}
    </div>
  );
}
