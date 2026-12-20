import { useId, useRef, type ReactNode } from 'react';
import { useComparisonState } from '../../model/useComparisonState';
import { shortScanId } from '@/features/scans/scanDisplay';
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
          <WorkbenchLink to={`${reports.A}${cveSection}`}>CVE в A</WorkbenchLink>
          <WorkbenchLink to={`${reports.B}${cveSection}`}>CVE в B</WorkbenchLink>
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
          <WorkbenchLink to={`${reports.A}${coverage}`}>Охват CVE в A</WorkbenchLink>
          <WorkbenchLink to={`${reports.B}${coverage}`}>Охват CVE в B</WorkbenchLink>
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
      <WorkbenchLink to={`${reports.A}${coverage}`}>Охват USER в A</WorkbenchLink>
      <WorkbenchLink to={`${reports.B}${coverage}`}>Охват USER в B</WorkbenchLink>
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
          <strong>USER в B: root.</strong> <UserEvidenceLinks decision={decision} reports={reports} />
        </p>
      ) : null}
    </>
  );
}

type BulletinState = {
  open: boolean;
  ecosystem: string;
  name: string;
  version: string;
  query: SbomRow | 'invalid' | null;
};

const initialBulletinState: BulletinState = {
  open: false,
  ecosystem: '',
  name: '',
  version: '',
  query: null,
};

function bulletinError(value: string, limit: number, label: string) {
  const text = value.trim();

  if (!text) {
    return `Укажите ${label}.`;
  }

  if (text.length > limit) {
    return `Допустимо до ${limit} символов.`;
  }

  if (/\s/u.test(text)) {
    return 'Уберите пробелы.';
  }

  if (Array.from(text).some((char) => char < ' ' || char === '\u007f')) {
    return 'Уберите управляющие символы.';
  }
}

function BulletinPackage(props: Props) {
  const id = useId();
  const [state, setState] = useComparisonState('bulletin', initialBulletinState);
  const errors = {
    ecosystem: state.ecosystem ? undefined : 'Выберите экосистему.',
    name: bulletinError(state.name, 128, 'имя пакета'),
    version: bulletinError(state.version, 80, 'точную версию'),
  };
  const invalid = state.query === 'invalid';
  const errorProps = (field: keyof typeof errors) =>
    invalid && errors[field] ? { 'aria-invalid': true, 'aria-describedby': `${id}-${field}` } : {};
  const error = (field: keyof typeof errors) =>
    invalid && errors[field] ? (
      <span id={`${id}-${field}`} className="scan-compare__error" role="alert">
        {errors[field]}
      </span>
    ) : null;
  const updateField = (field: 'ecosystem' | 'name' | 'version', value: string) => {
    setState((previous) => ({
      ...previous,
      [field]: value,
      query: previous.query === 'invalid' ? 'invalid' : null,
    }));
  };

  return (
    <details
      className="scan-release-summary__bulletin"
      open={state.open}
      onToggle={(event) => {
        const open = event.currentTarget.open;
        setState((previous) => (previous.open === open ? previous : { ...previous, open }));
      }}
    >
      <summary>Проверить версию пакета из бюллетеня</summary>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const query = parsePackageQuery(state.ecosystem, state.name, state.version);
          setState({ ...state, query: query ?? 'invalid' });

          if (!query) {
            const field = errors.ecosystem ? 'ecosystem' : errors.name ? 'name' : 'version';
            const control = event.currentTarget.elements.namedItem(field);

            if (control instanceof HTMLElement) {
              control.focus();
            }
          }
        }}
      >
        <fieldset className="scan-release-summary__fields" aria-label="Координаты пакета">
          <div>
            <label htmlFor={`${id}-ecosystem-input`}>Экосистема</label>
            <select
              id={`${id}-ecosystem-input`}
              {...errorProps('ecosystem')}
              name="ecosystem"
              value={state.ecosystem}
              onChange={(event) => updateField('ecosystem', event.target.value)}
            >
              <option value="">Выберите</option>
              {REPORT_ECOSYSTEMS.map((ecosystem) => (
                <option key={ecosystem}>{ecosystem}</option>
              ))}
            </select>
            {error('ecosystem')}
          </div>
          <div>
            <label htmlFor={`${id}-name-input`}>Имя пакета</label>
            <input
              id={`${id}-name-input`}
              {...errorProps('name')}
              name="name"
              autoComplete="off"
              spellCheck={false}
              value={state.name}
              onChange={(event) => updateField('name', event.target.value)}
            />
            {error('name')}
          </div>
          <div>
            <label htmlFor={`${id}-version-input`}>Точная версия</label>
            <input
              id={`${id}-version-input`}
              {...errorProps('version')}
              name="version"
              autoComplete="off"
              spellCheck={false}
              value={state.version}
              onChange={(event) => updateField('version', event.target.value)}
            />
            {error('version')}
          </div>
          <Button variant="secondary" type="submit">
            Сверить с SBOM
          </Button>
        </fieldset>
        <div className="scan-release-summary__package-result" aria-live="polite">
          {state.query && state.query !== 'invalid' ? (
            <PackageEvidence {...props} query={state.query} />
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
      <p>
        Сводка: A · {shortScanId(snapshots[0].status.scanId)} → B · {shortScanId(snapshots[1].status.scanId)}
      </p>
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
