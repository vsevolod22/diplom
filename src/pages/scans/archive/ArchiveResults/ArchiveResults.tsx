import { FileDown } from 'lucide-react';
import { useState } from 'react';
import type { ArchiveReport } from '@/shared/api/scans/archiveTransport';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { CheckGroup } from './CheckGroup/CheckGroup';
import { Inventory } from './Inventory/Inventory';
import { formatSize, groupChecks } from './reportView';

function downloadReport(report: ArchiveReport) {
  const file = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = `oci-vision-${report.scanId}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function ArchiveResults({ report }: { report: ArchiveReport }) {
  const [findingsOnly, setFindingsOnly] = useState(false);
  const groups = groupChecks(report.checks, findingsOnly);

  return (
    <>
      <div className="archive-view__identity">
        <div>
          <strong>
            {report.platform} · {formatSize(report.archiveBytes)}
          </strong>
          <div className="archive-digest">
            <span>ID образа</span> <code>{report.imageId}</code>
          </div>
        </div>
        <GuardedButton onClick={() => downloadReport(report)}>
          <FileDown size={17} aria-hidden />
          Скачать JSON
        </GuardedButton>
      </div>
      <div role="group" aria-label="Фильтр проверок" className="archive-filter">
        <button type="button" aria-pressed={!findingsOnly} onClick={() => setFindingsOnly(false)}>
          Все · {report.checks.length}
        </button>
        <button type="button" aria-pressed={findingsOnly} onClick={() => setFindingsOnly(true)}>
          С замечаниями · {groups.alertCount}
        </button>
      </div>
      {groups.hasRows ? (
        <div className="archive-groups">
          <CheckGroup label="Образ" checks={groups.image} />
          <CheckGroup label="Сканеры" checks={groups.scanners} />
        </div>
      ) : (
        <p role="status">В выполненных проверках замечаний нет.</p>
      )}
      <div>
        <details className="archive-extra">
          <summary>Слои · {report.layers.length}</summary>
          <ol>
            {report.layers.map((layer, index) => (
              <li key={index}>
                <strong>
                  Слой {index + 1} · {formatSize(layer.size)}
                </strong>
                <span>
                  Файлов: {layer.files} · Заменено или удалено: {formatSize(layer.wastedBytes)}
                </span>
              </li>
            ))}
          </ol>
        </details>
        {report.packages.length ? <Inventory packages={report.packages} /> : null}
      </div>
    </>
  );
}
