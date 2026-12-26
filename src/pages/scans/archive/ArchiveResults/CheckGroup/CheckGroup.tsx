import { ChevronDown, CircleCheck, CircleMinus, CircleX, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import type { ArchiveCheck } from '@/shared/api/scans/archiveTransport';
import { FindingList } from '../FindingList/FindingList';
import { names } from '../reportView';
import { Vulnerabilities } from '../Vulnerabilities/Vulnerabilities';

const checkStatus = {
  passed: ['Проверено', CircleCheck],
  findings: ['Есть замечания', TriangleAlert],
  partial: ['Частично', CircleMinus],
  failed: ['Ошибка', CircleX],
  unavailable: ['Недоступно', CircleMinus],
} as const;

function CheckRow({ check }: { check: ArchiveCheck }) {
  const [label, Icon] = checkStatus[check.state];
  const [expanded, setExpanded] = useState(false);

  return (
    <details className="archive-check" onToggle={(event) => setExpanded(event.currentTarget.open)}>
      <summary>
        <strong>{names[check.id]}</strong>
        <span data-state={check.state}>
          <Icon size={16} aria-hidden />
          {label}
          {check.findings.length > 0 ? ` · ${check.total ?? check.findings.length}` : null}
        </span>
        <ChevronDown size={16} aria-hidden />
      </summary>
      {expanded ? (
        <div className="archive-check__body">
          <p>{check.summary}</p>
          {check.id !== 'syft' && check.total && check.total > check.findings.length ? (
            <p>
              В отчёте сохранено {check.findings.length} из {check.total} замечаний.
            </p>
          ) : null}
          {check.findings.length > 0 &&
            (check.id === 'trivy' || check.id === 'grype' ? (
              <Vulnerabilities check={check} />
            ) : (
              <FindingList findings={check.findings} />
            ))}
        </div>
      ) : null}
    </details>
  );
}

export function CheckGroup({ label, checks }: { label: string; checks: ArchiveCheck[] }) {
  if (!checks.length) {
    return null;
  }

  return (
    <section>
      <h2>{label}</h2>
      {checks.map((check) => (
        <CheckRow key={check.id} check={check} />
      ))}
    </section>
  );
}
