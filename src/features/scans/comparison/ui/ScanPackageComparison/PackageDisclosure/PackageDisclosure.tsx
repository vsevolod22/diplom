import type { ComparedPackage } from '../../../analysis';
import { useComparisonState } from '../../../model/useComparisonState';
import { ComparisonLink } from '../../ComparisonLink/ComparisonLink';
import type { SbomRow } from '@/features/saved-report';
import { EvidenceSides } from '../EvidenceSides/EvidenceSides';
import { PackageFindings } from '../PackageFindings/PackageFindings';
import { versionTarget, type Side, type ReportLinks } from '../packageEvidence';
import { isAmbiguous } from '../usePackageList';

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
            to={versionTarget(report, row)}
            aria-label={`Открыть ${row.name} ${row.version} в SBOM ${side}`}
          >
            <code>{row.version}</code>
          </ComparisonLink>
        </li>
      ))}
    </ul>
  );
}

export function PackageDisclosure({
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
                before={item.inventory?.before}
                after={item.inventory?.after}
                render={(rows, side) => <Versions rows={rows} side={side} report={reports[side]} />}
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
