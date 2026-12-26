import { useId, useMemo, type ReactNode } from 'react';
import type { PackageComparisonResults } from '../../analysis';
import type { UserComparison } from '../../model/scanConfigComparisonPolicy';
import { summarizeCveChanges, summarizeInventoryChanges } from '../../model/summarizeScanChanges';
import type { ReportLinks } from '../ScanPackageComparison/packageEvidence';
import { ChangeLimits } from './ChangeLimits/ChangeLimits';
import { CveChart } from './CveChart/CveChart';
import { FindingPreview, PriorityPreview } from './FindingPreview/FindingPreview';
import { InventoryPreview } from './InventoryPreview/InventoryPreview';
import './scan-changes-summary.css';

function Unavailable({ title, reason }: { title: string; reason: string | undefined | null }) {
  return (
    <div className="scan-changes__card">
      <h3>{title}</h3>
      <p>Причина: {reason}</p>
    </div>
  );
}

type Props = PackageComparisonResults & {
  user: UserComparison;
  reports: ReportLinks;
  detailsId: string;
  securityScore?: ReactNode;
};

export function ScanChangesSummary({ cve, inventory, user, reports, detailsId, securityScore }: Props) {
  const headingId = useId();
  const findings = useMemo(() => summarizeCveChanges(cve), [cve]);
  const packages = useMemo(() => summarizeInventoryChanges(inventory), [inventory]);

  return (
    <section className="scan-changes" aria-labelledby={headingId}>
      <header className="scan-changes__header">
        <h2 id={headingId}>Изменения образа A → B</h2>
        <p>Что видно в сохранённых отчётах: A — исходный образ, B — сравниваемый.</p>
      </header>
      {securityScore}
      <PriorityPreview findings={findings} user={user} reports={reports} />
      <div className="scan-changes__grid">
        {findings ? (
          <CveChart counts={findings.counts} />
        ) : (
          <Unavailable title="CVE не сопоставлены" reason={cve.reason} />
        )}
        {packages ? (
          <InventoryPreview summary={packages} reports={reports} />
        ) : (
          <Unavailable title="SBOM не сопоставлен" reason={inventory.reason} />
        )}
      </div>
      {findings ? (
        <>
          <div className="scan-changes__grid">
            <FindingPreview rows={findings.added} title="Новые записи CVE в B" side="B" reports={reports} />
            <FindingPreview
              rows={findings.removed}
              title="Записи CVE не обнаружены в B"
              side="A"
              reports={reports}
            />
          </div>
          <p>Отсутствие записи в B не доказывает исправление уязвимости.</p>
        </>
      ) : null}
      <ChangeLimits findings={findings} packages={packages} user={user} />
      {findings || packages ? (
        <a className="scan-changes__details-link" href={`#${detailsId}`}>
          К полному сравнению
        </a>
      ) : null}
    </section>
  );
}
