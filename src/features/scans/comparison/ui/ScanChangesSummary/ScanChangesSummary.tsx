import { useId, useMemo, type ReactNode } from 'react';
import { scanReportEvidenceHash } from '@/features/saved-report/evidence';
import { isComparisonFindingId } from '@/shared/api/scans/scanTransport';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import type { compareInventories, compareVulnerabilities, VulnRow } from '../../analysis';
import type { UserComparison } from '../../model/scanConfigComparisonPolicy';
import { summarizeCveChanges, summarizeInventoryChanges } from '../../model/summarizeScanChanges';
import './scan-changes-summary.css';

type CveSummary = NonNullable<ReturnType<typeof summarizeCveChanges>>;
type InventorySummary = NonNullable<ReturnType<typeof summarizeInventoryChanges>>;

const PREVIEW_SIZE = 3;

function CveChart({ counts }: Pick<CveSummary, 'counts'>) {
  const max = Math.max(1, ...counts.flatMap(({ A, B }) => [A, B]));
  const total = (side: 'A' | 'B') => counts.reduce((sum, level) => sum + level[side], 0);

  return (
    <figure className="scan-changes__chart">
      <figcaption className="scan-changes__chart-caption">
        <h3>Записи CVE по опасности</h3>
        <p>
          Всего: A — {total('A')}, B — {total('B')}
        </p>
      </figcaption>
      <table>
        <thead>
          <tr>
            <th scope="col">Уровень</th>
            <th scope="col" data-side="A">
              A · до
            </th>
            <th scope="col" data-side="B">
              B · после
            </th>
          </tr>
        </thead>
        <tbody>
          {counts.map(({ severity, A, B }) => (
            <tr key={severity}>
              <th scope="row">{severity}</th>
              {(
                [
                  { side: 'A', count: A },
                  { side: 'B', count: B },
                ] as const
              ).map(({ side, count }) => (
                <td key={side} data-side={side}>
                  <span>{count}</span>
                  <span className="scan-changes__bar" aria-hidden="true">
                    <span style={{ width: `${(count / max) * 100}%` }} />
                  </span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

function Finding({ row, report, side }: { row: VulnRow; report: string; side: 'A' | 'B' }) {
  const label = <code>{row.cveId}</code>;

  return (
    <>
      {isComparisonFindingId(row.findingId) ? (
        <WorkbenchLink
          to={`${report}${scanReportEvidenceHash({ kind: 'vuln', findingId: row.findingId })}`}
          aria-label={`${row.cveId}, ${row.packageName}: запись в ${side}`}
        >
          {label}
        </WorkbenchLink>
      ) : (
        label
      )}{' '}
      <span>
        {row.ecosystem} / {row.packageName}
      </span>
    </>
  );
}

function FindingPreview({
  rows,
  title,
  side,
  report,
}: {
  rows: CveSummary['added'];
  title: string;
  side: 'A' | 'B';
  report: string;
}) {
  return (
    <div className="scan-changes__card">
      <h3>
        {title}: {rows.length}
      </h3>
      {rows.length ? (
        <ul className="scan-changes__list" role="list">
          {rows.slice(0, PREVIEW_SIZE).map(({ key, row }) => (
            <li key={key}>
              <Finding row={row} report={report} side={side} />
              <p>
                {row.severity} · <code>{row.installedVersion}</code>
              </p>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function InventoryPreview({
  summary,
  reports,
}: {
  summary: InventorySummary;
  reports: Readonly<Record<'A' | 'B', string>>;
}) {
  return (
    <div className="scan-changes__card">
      <h3>Изменения версий по SBOM: {summary.changed.length}</h3>
      <p>
        Записи SBOM: A — {summary.before}, B — {summary.after}.
      </p>
      <p>
        Пакеты: только в A — {summary.removed}, только в B — {summary.added}.
      </p>
      {summary.changed.length ? (
        <ul className="scan-changes__list" role="list">
          {summary.changed.slice(0, PREVIEW_SIZE).map(({ key, before, after }) => (
            <li key={key}>
              <strong>
                {after.ecosystem} / {after.name}
              </strong>
              <div className="scan-changes__versions">
                <span>
                  A:{' '}
                  <WorkbenchLink to={`${reports.A}${scanReportEvidenceHash({ kind: 'sbom', row: before })}`}>
                    <code>{before.version}</code>
                  </WorkbenchLink>
                </span>
                <span>
                  B:{' '}
                  <WorkbenchLink to={`${reports.B}${scanReportEvidenceHash({ kind: 'sbom', row: after })}`}>
                    <code>{after.version}</code>
                  </WorkbenchLink>
                </span>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

type Props = {
  cve: ReturnType<typeof compareVulnerabilities>;
  inventory: ReturnType<typeof compareInventories>;
  user: UserComparison;
  reports: Readonly<Record<'A' | 'B', string>>;
  detailsId: string;
  securityScore?: ReactNode;
};

export function ScanChangesSummary({ cve, inventory, user, reports, detailsId, securityScore }: Props) {
  const headingId = useId();
  const findings = useMemo(() => summarizeCveChanges(cve), [cve]);
  const packages = useMemo(() => summarizeInventoryChanges(inventory), [inventory]);
  const rootRegression =
    user.comparable &&
    user.before.classification === 'NONZERO_UID' &&
    user.after.classification !== 'NONZERO_UID';
  const priorityCount = (findings?.priorities.length ?? 0) + Number(rootRegression);

  return (
    <section className="scan-changes" aria-labelledby={headingId}>
      <header className="scan-changes__header">
        <h2 id={headingId}>Изменения образа A → B</h2>
        <p>Что видно в сохранённых отчётах: A — исходный образ, B — сравниваемый.</p>
      </header>
      {securityScore}
      <div className="scan-changes__card scan-changes__priority">
        <h3>
          Подтверждённые приоритетные регрессии: {findings || user.comparable ? priorityCount : 'нет данных'}
        </h3>
        {priorityCount ? (
          <ul className="scan-changes__list" role="list">
            {rootRegression ? (
              <li>
                <strong>USER перешёл на root</strong>
                <p>
                  A: ненулевой UID; B:{' '}
                  {user.after.classification === 'DEFAULT_ROOT' ? 'root по умолчанию' : 'явный UID 0'}.
                </p>
              </li>
            ) : null}
            {findings?.priorities.slice(0, PREVIEW_SIZE).map(({ key, row, before }) => (
              <li key={key}>
                <Finding row={row} report={reports.B} side="B" />
                <p>
                  {before
                    ? `Оценка в отчётах: ${before.severity} → ${row.severity}`
                    : `Только в B · ${row.severity}`}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p>
            {findings || user.comparable
              ? 'В доступных сопоставимых результатах приоритетные регрессии не подтверждены.'
              : 'Нет сопоставимых результатов CVE или USER для оценки регрессий.'}
          </p>
        )}
      </div>
      <div className="scan-changes__grid">
        {findings ? (
          <CveChart counts={findings.counts} />
        ) : (
          <div className="scan-changes__card">
            <h3>CVE не сопоставлены</h3>
            <p>Причина: {cve.reason}</p>
          </div>
        )}
        {packages ? (
          <InventoryPreview summary={packages} reports={reports} />
        ) : (
          <div className="scan-changes__card">
            <h3>SBOM не сопоставлен</h3>
            <p>Причина: {inventory.reason}</p>
          </div>
        )}
      </div>
      {findings ? (
        <>
          <div className="scan-changes__grid">
            <FindingPreview rows={findings.added} title="Новые записи CVE в B" side="B" report={reports.B} />
            <FindingPreview
              rows={findings.removed}
              title="Записи CVE не обнаружены в B"
              side="A"
              report={reports.A}
            />
          </div>
          <p>Отсутствие записи в B не доказывает исправление уязвимости.</p>
        </>
      ) : null}
      <details className="scan-changes__limits">
        <summary>Достоверность и ограничения</summary>
        <div>
          {findings ? (
            <>
              <p>
                Для CVE совпадают платформа, профиль, методика и релиз базы; охват ОС и Node.js подтверждён.
                Сопоставление — по CVE, экосистеме и имени пакета.
              </p>
              <p>
                На диаграмме все строки с CVE, в том числе из неоднозначных групп ({findings.ambiguous}).
                Такие группы исключены из списков изменений. Записи без CVE не учтены: A —{' '}
                {findings.excluded[0]}, B — {findings.excluded[1]}.
              </p>
              <p>
                В приоритете новые HIGH/CRITICAL и рост сохранённой оценки до HIGH/CRITICAL при сопоставимых
                источниках. Изменения до HIGH/CRITICAL, не включённые в приоритетный список из-за неизвестной
                исходной опасности или несопоставимых источников: {findings.unrankedIncreases}.
              </p>
            </>
          ) : null}
          {packages ? (
            <p>
              В SBOM сравниваются версии по экосистеме и имени пакета. Неоднозначных групп:{' '}
              {packages.ambiguous}; они включены в итоги строк, но исключены из списка изменений. Направление
              обновления и его влияние на CVE по строкам SBOM не определяются.
            </p>
          ) : null}
          {user.visible && !user.comparable ? <p>USER: {user.reason}</p> : null}
          <p>
            Выводы ограничены охватом двух сохранённых отчётов. Свойства контейнера при запуске могут
            отличаться.
          </p>
        </div>
      </details>
      {findings || packages ? (
        <a className="scan-changes__details-link" href={`#${detailsId}`}>
          К полному сравнению
        </a>
      ) : null}
    </section>
  );
}
