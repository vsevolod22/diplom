import { useId } from 'react';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';
import type { PackageComparisonResults } from '../../analysis';
import { PackageDisclosure } from './PackageDisclosure/PackageDisclosure';
import type { ReportLinks } from './packageEvidence';
import { usePackageList } from './usePackageList';
import '../../styles/scan-package-comparison.css';

export function ScanPackageComparison({
  inventory,
  cve,
  reports,
}: PackageComparisonResults & { reports: ReportLinks }) {
  const headingId = useId();
  const list = usePackageList({ inventory, cve });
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
      {list.total ? (
        <div className="scan-compare-packages__filters">
          <label>
            <input
              type="checkbox"
              checked={list.changesOnly}
              onChange={(event) => list.filterChanges(event.currentTarget.checked)}
            />
            Только изменения
          </label>
          <InlineStatus>
            {list.changesOnly
              ? `Изменения и неоднозначные записи: ${list.matched} из ${list.total}.`
              : `Пакетов в списке: ${list.total}.`}
          </InlineStatus>
        </div>
      ) : null}
      {!list.total && (inventoryCompared || cveCompared) ? (
        <p>В сопоставимых отчётах нет записей о пакетах.</p>
      ) : null}
      {list.changesOnly && !list.matched ? <p>В сопоставимых данных изменений не видно.</p> : null}
      {list.matched ? (
        <ul role="list">
          {list.visible.map((item) => (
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
      {list.showPagination ? (
        <GuardedButton
          variant="ghost"
          className="scan-compare-packages__more"
          aria-disabled={!list.hasMore || undefined}
          onClick={list.showMore}
        >
          {list.hasMore ? 'Показать ещё пакеты' : 'Все пакеты показаны'}
        </GuardedButton>
      ) : null}
    </section>
  );
}
