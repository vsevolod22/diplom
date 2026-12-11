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
    return <p>SBOM: {result.reason}</p>;
  }
  const { before, after } = result;
  const exactMatch = scanReportEvidenceHash({ kind: 'sbom', row: query });
  const disappeared = before.exact && !after.exact;
  const otherVersions = [before.otherVersions && 'A', after.otherVersions && 'B'].filter(Boolean).join(' и ');
  return (
    <>
      <p>
        <code>
          {query.ecosystem} / {query.name} / {query.version}
        </code>
      </p>
      <p>
        Точная версия в SBOM: A — {before.exact ? 'найдена' : 'не найдена'}, B —{' '}
        {after.exact ? 'найдена' : 'не найдена'}.
        {otherVersions ? ` Другие версии: в ${otherVersions}.` : null}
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
          <strong>USER в B: root.</strong>{' '}
          <UserEvidenceLinks decision={decision} reports={reports} />
        </p>
      ) : null}
    </>
  );
}

function BulletinPackage(props: Props) {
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
        <fieldset className="scan-release-summary__fields" aria-label="Координаты пакета">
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
            <p>Выберите экосистему, укажите имя и версию без пробелов.</p>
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
          Сводка проверки релиза
        </h2>
        <Outcome value={decision.outcome} />
      </header>
      <details className="scan-compare__group">
        <summary>
          Политика: <code>{decision.policyVersion}</code>
        </summary>
        <p>Три правила A → B. Сводка не выдаёт допуск к релизу.</p>
      </details>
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
        <p className="scan-release-summary__mixed">
          <strong>Записи «CVE × пакет» только в A: {decision.noLongerDetected}.</strong>
          <a className={linkClass} href={`#${userComparisonAnchor}`}>
            USER перешёл на root
          </a>
        </p>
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
