import { useId, useMemo, type ReactNode } from 'react';
import { useComparisonState } from '../../model/useComparisonState';
import { ComparisonLink } from '../ComparisonLink/ComparisonLink';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import { reportSourceTargets } from '@/features/report-sources/navigation';
import { isComparisonFindingId } from '@/shared/api/scans/scanTransport';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';
import { scanReportEvidenceHash } from '@/features/saved-report/evidence';
import {
  groupComparedPackages,
  type ComparedPackage,
  type PackageComparisonResults,
  type VulnRow,
} from '../../analysis';
import type { SbomRow } from '@/features/saved-report';
import { ScanSeverityComparison } from '../ScanSeverityComparison/ScanSeverityComparison';
import '../../styles/scan-package-comparison.css';

const PAGE_SIZE = 20;
type Side = 'A' | 'B';
type ReportLinks = Readonly<Record<Side, string>>;

function isAmbiguous(item: ComparedPackage) {
  return item.inventory?.state === 'ambiguous' || item.ambiguous.length > 0;
}

function hasChanges(item: ComparedPackage) {
  return (
    item.inventory?.state === 'changed' ||
    item.added.length > 0 ||
    item.removed.length > 0 ||
    item.retained.some((entry) => entry.changed)
  );
}

function EvidenceSides({ before, after }: { before: ReactNode; after: ReactNode }) {
  return (
    <dl className="scan-compare-packages__sides">
      <div>
        <dt>A</dt>
        <dd>{before}</dd>
      </div>
      <div>
        <dt>B</dt>
        <dd>{after}</dd>
      </div>
    </dl>
  );
}

function Versions({ rows, side, report }: { rows?: readonly SbomRow[]; side: Side; report: string }) {
  if (!rows?.length) {
    return 'Нет записи в SBOM';
  }

  return (
    <ul role="list">
      {rows.map((row) => (
        <li key={row.version}>
          <ComparisonLink
            returnId={JSON.stringify([side, row.ecosystem, row.name, row.version])}
            to={`${report}${scanReportEvidenceHash({ kind: 'sbom', row })}`}
            aria-label={`Открыть ${row.name} ${row.version} в SBOM ${side}`}
          >
            <code>{row.version}</code>
          </ComparisonLink>
        </li>
      ))}
    </ul>
  );
}

function FindingDetails({ row, side, report }: { row: VulnRow; side: Side; report: string }) {
  const value = (
    <>
      <code>{row.installedVersion}</code> / {row.severity}
    </>
  );

  if (!isComparisonFindingId(row.findingId)) {
    return value;
  }

  return (
    <WorkbenchLink
      to={`${report}${scanReportEvidenceHash({ kind: 'vuln', findingId: row.findingId })}`}
      aria-label={`Открыть ${row.cveId}, ${row.packageName} ${row.installedVersion} в отчёте ${side}`}
    >
      {value}
    </WorkbenchLink>
  );
}

function FindingRecords({ rows, side, report }: { rows: readonly VulnRow[]; side: Side; report: string }) {
  if (!rows.length) {
    return 'Нет записей';
  }

  return (
    <ul role="list">
      {rows.map((row) => (
        <li key={row.findingId}>
          <FindingDetails row={row} side={side} report={report} />
        </li>
      ))}
    </ul>
  );
}

function FindingGroup({ title, children }: { title: string; children: ReactNode[] }) {
  if (!children.length) {
    return null;
  }

  return (
    <div className="scan-compare-packages__findings">
      <h4>{title}</h4>
      <ul role="list">{children}</ul>
    </div>
  );
}

function PackageFindings({ item, reports }: { item: ComparedPackage; reports: ReportLinks }) {
  if (!item.added.length && !item.retained.length && !item.removed.length && !item.ambiguous.length) {
    return <p>Нет записей CVE в A и B.</p>;
  }

  return (
    <div className="scan-compare-packages__groups">
      <FindingGroup title="Только в B">
        {item.added.map(({ key, row }) => (
          <li key={key}>
            <strong>
              <code>{row.cveId}</code>
            </strong>
            <p>
              B: <FindingDetails row={row} side="B" report={reports.B} />
            </p>
          </li>
        ))}
      </FindingGroup>
      <FindingGroup title="В обоих отчётах">
        {item.retained.map(({ key, before, after, changed }) => (
          <li key={key}>
            <strong>
              <code>{before.cveId}</code>
            </strong>
            <EvidenceSides
              before={<FindingDetails row={before} side="A" report={reports.A} />}
              after={<FindingDetails row={after} side="B" report={reports.B} />}
            />
            {changed && before.severity !== after.severity ? (
              <ScanSeverityComparison before={before} after={after} />
            ) : null}
          </li>
        ))}
      </FindingGroup>
      <FindingGroup title="Только в A">
        {item.removed.map(({ key, row }) => (
          <li key={key}>
            <strong>
              <code>{row.cveId}</code>
            </strong>
            <p>
              A: <FindingDetails row={row} side="A" report={reports.A} />
            </p>
          </li>
        ))}
      </FindingGroup>
      {item.removed.length ? (
        <WorkbenchLink
          className="scan-compare-packages__report-link"
          to={`${reports.B}#${reportSourceTargets.vuln}`}
        >
          Открыть результаты CVE в отчёте B
        </WorkbenchLink>
      ) : null}
      {item.ambiguous.length ? (
        <div className="scan-compare-packages__unmatched">
          <FindingGroup title="CVE не сопоставлены: несколько записей">
            {item.ambiguous.map(({ key, before, after }) => (
              <li key={key}>
                <strong>
                  <code>{(before[0] ?? after[0]).cveId}</code>
                </strong>
                <EvidenceSides
                  before={<FindingRecords rows={before} side="A" report={reports.A} />}
                  after={<FindingRecords rows={after} side="B" report={reports.B} />}
                />
              </li>
            ))}
          </FindingGroup>
        </div>
      ) : null}
    </div>
  );
}

function PackageDisclosure({
  item,
  inventoryCompared,
  cveCompared,
  reports,
}: {
  item: ComparedPackage;
  inventoryCompared: boolean;
  cveCompared: boolean;
  reports: ReportLinks;
}) {
  const [open, setOpen] = useComparisonState(`package:${item.key}`, false);

  return (
    <details
      className="scan-compare-packages__item"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>
        <strong>
          {item.ecosystem} / {item.name}
        </strong>
        {isAmbiguous(item) ? (
          <span className="scan-compare-packages__flag">Есть неоднозначные записи</span>
        ) : null}
      </summary>
      {open ? (
        <div className="scan-compare-packages__body">
          {inventoryCompared ? (
            <div>
              <h3>Версии пакета (SBOM)</h3>
              {item.inventory?.state === 'ambiguous' ? <p>Несколько записей SBOM.</p> : null}
              <EvidenceSides
                before={<Versions rows={item.inventory?.before} side="A" report={reports.A} />}
                after={<Versions rows={item.inventory?.after} side="B" report={reports.B} />}
              />
            </div>
          ) : null}
          {cveCompared ? (
            <div>
              <h3>Уязвимости (CVE)</h3>
              <PackageFindings item={item} reports={reports} />
            </div>
          ) : null}
        </div>
      ) : null}
    </details>
  );
}

export function ScanPackageComparison({
  inventory,
  cve,
  reports,
}: PackageComparisonResults & { reports: ReportLinks }) {
  const headingId = useId();
  const [limit, setLimit] = useComparisonState('package-limit', PAGE_SIZE);
  const [changesOnly, setChangesOnly] = useComparisonState('package-changes', false);
  const packages = useMemo(() => groupComparedPackages({ inventory, cve }), [inventory, cve]);
  const displayed = changesOnly ? packages.filter((item) => hasChanges(item) || isAmbiguous(item)) : packages;
  const inventoryCompared = Boolean(inventory.delta);
  const cveCompared = Boolean(cve.delta);

  return (
    <section className="scan-compare__delta scan-compare-packages" aria-labelledby={headingId}>
      <h2 id={headingId}>Пакеты</h2>
      {!inventoryCompared ? (
        <p>
          <strong>SBOM не сопоставим.</strong> {inventory.reason}
        </p>
      ) : null}
      {!cveCompared ? (
        <p>
          <strong>CVE не сопоставимы.</strong> {cve.reason}
        </p>
      ) : null}
      {cve.excluded?.some(Boolean) ? (
        <p>
          Исключены записи без CVE: A — {cve.excluded[0]}, B — {cve.excluded[1]}.
        </p>
      ) : null}
      {packages.length ? (
        <div className="scan-compare-packages__filters">
          <label>
            <input
              type="checkbox"
              checked={changesOnly}
              onChange={(event) => {
                setChangesOnly(event.currentTarget.checked);
                setLimit(PAGE_SIZE);
              }}
            />
            Только изменения
          </label>
          <InlineStatus>
            {changesOnly
              ? `Изменения и неоднозначные записи: ${displayed.length} из ${packages.length}.`
              : `Пакетов в списке: ${packages.length}.`}
          </InlineStatus>
        </div>
      ) : null}
      {!packages.length && (inventoryCompared || cveCompared) ? (
        <p>В сопоставимых отчётах нет записей о пакетах.</p>
      ) : null}
      {changesOnly && !displayed.length ? <p>В сопоставимых данных изменений не видно.</p> : null}
      {displayed.length ? (
        <ul role="list">
          {displayed.slice(0, limit).map((item) => (
            <li key={item.key}>
              <PackageDisclosure
                item={item}
                inventoryCompared={inventoryCompared}
                cveCompared={cveCompared}
                reports={reports}
              />
            </li>
          ))}
        </ul>
      ) : null}
      {displayed.length > PAGE_SIZE ? (
        <GuardedButton
          variant="ghost"
          className="scan-compare-packages__more"
          aria-disabled={limit >= displayed.length || undefined}
          onClick={() => {
            if (limit < displayed.length) {
              setLimit((value) => value + PAGE_SIZE);
            }
          }}
        >
          {limit < displayed.length ? 'Показать ещё пакеты' : 'Все пакеты показаны'}
        </GuardedButton>
      ) : null}
    </section>
  );
}
