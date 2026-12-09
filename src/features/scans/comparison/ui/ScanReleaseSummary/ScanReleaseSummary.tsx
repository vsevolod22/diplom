import { useId, useRef, useState, type ReactNode } from 'react';
import { CopyReportText } from '@/shared/ui/actions/CopyReportText';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import { reportSourceTargets } from '@/features/report-sources/navigation';
import { reportCoverageIds } from '@/features/scans/report/navigation';
import { REPORT_ECOSYSTEMS } from '@/shared/api/scans/publicImageProfile';
import { isComparisonFindingId } from '@/shared/api/scans/scanTransport';
import type { SbomRow } from '@/features/saved-report';
import {
  compareBulletinPackage,
  userComparisonAnchor,
  type compareInventories,
  type ReleaseDecision,
  type ReleaseOutcome,
  type ScanSnapshot,
} from '../../analysis';
import { formatReleaseReviewText, releaseReviewRuleTitles } from '../../model/formatReleaseReviewText';
import { parsePackageQuery } from '@/features/saved-package-lookup/query';
import { scanReportEvidenceHash } from '@/features/saved-report/evidence';
import { Button } from '@/shared/ui/actions/Button';
import { createReleaseEvidence } from '../../model/createReleaseEvidence';
import { DownloadReleaseEvidence } from './DownloadReleaseEvidence/DownloadReleaseEvidence';
import './scan-release-summary.css';

type Reports = Readonly<Record<'A' | 'B', string>>;
type Props = {
  decision: ReleaseDecision;
  snapshots: readonly [ScanSnapshot, ScanSnapshot];
  inventory: ReturnType<typeof compareInventories>;
  reports: Reports;
};

const linkClass = 'workbench-v2__text-link';
const coverage = `#${reportCoverageIds.heading}`;
const cveSection = `#${reportSourceTargets.vuln}`;

function Outcome({ value }: { value: ReleaseOutcome }) {
  return (
    <span className="scan-release-summary__outcome" data-outcome={value}>
      {value}
    </span>
  );
}

function Rule({
  title,
  outcome,
  reason,
  children,
}: {
  title: string;
  outcome: ReleaseOutcome;
  reason: string;
  children: ReactNode;
}) {
  return (
    <li>
      <div className="scan-release-summary__line">
        <strong>{title}</strong>
        <Outcome value={outcome} />
      </div>
      <p>{reason}</p>
      <div className="scan-release-summary__line">{children}</div>
    </li>
  );
}

function CveEvidenceLinks({ decision, reports }: Pick<Props, 'decision' | 'reports'>) {
  const example = decision.cve.example;
  return (
    <>
      {decision.cveComparable ? (
        <>
          <WorkbenchLink to={`${reports.A}${cveSection}`}>
            CVE в A
          </WorkbenchLink>
          <WorkbenchLink to={`${reports.B}${cveSection}`}>
            CVE в B
          </WorkbenchLink>
          {example && isComparisonFindingId(example.findingId) ? (
            <WorkbenchLink
              to={`${reports.B}${scanReportEvidenceHash({ kind: 'vuln', findingId: example.findingId })}`}
              aria-label={`Пример в B: ${example.cveId}, ${example.packageName}`}
            >
              <code>{example.cveId}</code> в B
            </WorkbenchLink>
          ) : null}
        </>
      ) : (
        <>
          <WorkbenchLink to={`${reports.A}${coverage}`}>
            Охват CVE в A
          </WorkbenchLink>
          <WorkbenchLink to={`${reports.B}${coverage}`}>
            Охват CVE в B
          </WorkbenchLink>
        </>
      )}
    </>
  );
}

function UserEvidenceLinks({ decision, reports }: Pick<Props, 'decision' | 'reports'>) {
  return decision.userDetailsVisible ? (
    <a className={linkClass} href={`#${userComparisonAnchor}`}>
      Настройки USER в A и B
    </a>
  ) : (
    <>
      <WorkbenchLink to={`${reports.A}${coverage}`}>
        Охват USER в A
      </WorkbenchLink>
      <WorkbenchLink to={`${reports.B}${coverage}`}>
        Охват USER в B
      </WorkbenchLink>
    </>
  );
}

function PackageEvidence({ query, snapshots, inventory, decision, reports }: Props & { query: SbomRow }) {
  const result = compareBulletinPackage(snapshots, inventory, query);
  if (result.kind === 'unavailable') {
    return <p>Недостаточно данных SBOM. {result.reason}</p>;
  }
  const { before, after } = result;
  const exactMatch = scanReportEvidenceHash({ kind: 'sbom', row: query });
  const disappeared = before.exact && !after.exact;
  return (
    <>
      <p>
        <code>
          {query.ecosystem} / {query.name} / {query.version}
        </code>
      </p>
      <p>
        {disappeared ? (
          <strong>Точная версия есть в SBOM A и не найдена в SBOM B.</strong>
        ) : (
          `Точная версия: в SBOM A ${before.exact ? 'есть' : 'не найдена'}, в SBOM B ${after.exact ? 'есть' : 'не найдена'}.`
        )}
        {before.otherVersions || after.otherVersions
          ? ` Другие версии этого пакета есть ${before.otherVersions && after.otherVersions ? 'в A и B' : before.otherVersions ? 'в A' : 'в B'}; они не считаются совпадением.`
          : null}
      </p>
      <div className="scan-release-summary__line">
        <WorkbenchLink to={`${reports.A}${before.exact ? exactMatch : coverage}`}>
          {before.exact ? 'Точная запись SBOM A' : 'Охват SBOM в A'}
        </WorkbenchLink>
        <WorkbenchLink to={`${reports.B}${after.exact ? exactMatch : coverage}`}>
          {after.exact ? 'Точная запись SBOM B' : 'Охват SBOM в B'}
        </WorkbenchLink>
      </div>
      {disappeared && decision.user.outcome === 'FAIL' ? (
        <p>
          <strong>При этом USER ухудшился.</strong> {decision.user.reason}{' '}
          <UserEvidenceLinks decision={decision} reports={reports} />
        </p>
      ) : null}
      <p>Это сравнение состава образов, а не подтверждение устранения CVE или риска.</p>
    </>
  );
}

function BulletinPackage(props: Props) {
  const fieldId = useId();
  const [query, setQuery] = useState<SbomRow | 'invalid' | null>(null);
  return (
    <details className="scan-release-summary__bulletin">
      <summary>Проверить версию пакета из бюллетеня</summary>
      <form
        onChange={() => setQuery(null)}
        onSubmit={(event) => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          setQuery(
            parsePackageQuery(
              String(fields.get('ecosystem') ?? ''),
              String(fields.get('name') ?? ''),
              String(fields.get('version') ?? ''),
            ) ?? 'invalid',
          );
        }}
      >
        <p id={fieldId}>Введите экосистему, имя и точную версию как в бюллетене.</p>
        <fieldset
          className="scan-release-summary__fields"
          aria-label="Координаты пакета"
          aria-describedby={fieldId}
        >
          <label>
            Экосистема
            <select name="ecosystem" defaultValue="">
              <option value="">Выберите</option>
              {REPORT_ECOSYSTEMS.map((ecosystem) => (
                <option key={ecosystem}>{ecosystem}</option>
              ))}
            </select>
          </label>
          <label>
            Имя пакета
            <input name="name" autoComplete="off" spellCheck={false} maxLength={128} />
          </label>
          <label>
            Точная версия
            <input name="version" autoComplete="off" spellCheck={false} maxLength={80} />
          </label>
          <Button variant="secondary" type="submit">
            Сверить с SBOM
          </Button>
        </fieldset>
        <div className="scan-release-summary__package-result" aria-live="polite">
          {query === 'invalid' ? (
            <p>Выберите экосистему и укажите имя и точную версию без пробелов внутри.</p>
          ) : query ? (
            <PackageEvidence {...props} query={query} />
          ) : null}
        </div>
      </form>
    </details>
  );
}

export function ScanReleaseSummary(props: Props & { canCopy?: () => boolean }) {
  const { decision, snapshots, reports, canCopy } = props;
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const reviewText = canCopy ? formatReleaseReviewText(props, window.location.origin) : null;
  const evidence = canCopy ? createReleaseEvidence({ decision, snapshots, reports }) : null;
  return (
    <section className="scan-compare__delta scan-release-summary" aria-labelledby={headingId}>
      <header className="scan-release-summary__line">
        <h2 id={headingId} ref={headingRef} tabIndex={-1}>
          Решение по релизу
        </h2>
        <Outcome value={decision.outcome} />
      </header>
      <p>
        Политика: <code>{decision.policyVersion}</code>
      </p>
      <p>
        Предпросмотр трёх проверок для A → B, а не допуск релиза. Не блокирует CI и не оценивает поведение
        запущенного контейнера.
      </p>
      <ul className="scan-release-summary__rules" role="list">
        <Rule title={releaseReviewRuleTitles.cve} {...decision.cve}>
          <CveEvidenceLinks decision={decision} reports={reports} />
        </Rule>
        <Rule title={releaseReviewRuleTitles.user} {...decision.user}>
          <UserEvidenceLinks decision={decision} reports={reports} />
        </Rule>
        <Rule title={releaseReviewRuleTitles.coverage} {...decision.coverage}>
          <WorkbenchLink to={`${reports.A}${coverage}`}>Охват отчёта A</WorkbenchLink>
          <WorkbenchLink to={`${reports.B}${coverage}`}>Охват отчёта B</WorkbenchLink>
        </Rule>
      </ul>
      {decision.noLongerDetected > 0 && decision.user.outcome === 'FAIL' ? (
        <div className="scan-release-summary__mixed">
          <h3>Разнонаправленные изменения</h3>
          <p>
            <strong>Записи «CVE × пакет» из A больше не обнаружены в B: {decision.noLongerDetected}.</strong>{' '}
            При этом{' '}
            <a className={linkClass} href={`#${userComparisonAnchor}`}>
              USER перешёл на root
            </a>
            . Отсутствие этих записей не доказывает исправление CVE.
          </p>
        </div>
      ) : null}
      {reviewText !== null ? (
        <CopyReportText
          key={reviewText}
          label="Скопировать сводку проверки релиза"
          getText={() => (canCopy?.() ? reviewText : null)}
        />
      ) : null}
      <DownloadReleaseEvidence evidence={evidence} canCopy={canCopy} headingRef={headingRef} />
      <BulletinPackage {...props} />
    </section>
  );
}
