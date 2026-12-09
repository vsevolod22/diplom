import type { VulnFinding } from '@/shared/api/scans/scanTransport';
import { vulnerabilityQueues, vulnerabilityTriage } from '../../model/vulnerabilityTriage';

const title = 'Приоритет разбора · текущая страница';

export function VulnPageTriage({ findings }: { findings: readonly VulnFinding[] }) {
  if (findings.length === 0) return null;

  const counts = { conflict: 0, highWithFix: 0, needsData: 0, otherWithFix: 0 };
  for (const finding of findings) counts[vulnerabilityTriage(finding).queue]++;

  return (
    <section aria-label={title} className="report-v2__result-context">
      <p className="report-v2__whole-count">
        <strong>{title}</strong>
      </p>
      <div className="scan-report-section__coverage">
        {Object.entries(counts).map(([queue, count]) => (
          <p key={queue}>
            {vulnerabilityQueues[queue as keyof typeof counts]}: <strong>{count}</strong>
          </p>
        ))}
      </div>
      <p>
        Только показанные строки с учётом фильтров; порядок списка не меняется. Приоритет не подтверждает, что
        исправление применено или что уязвимость эксплуатируема.
      </p>
    </section>
  );
}
