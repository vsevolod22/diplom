import { sameChatBinding, type ChatContext, type ChatSource } from '@/shared/api/scans/llmChatContract';
import { identifierLabel } from '@/shared/api/scans/publicVulnerabilityIdentifiers';

import { ReportRemediation } from '@/features/report-sources';
import type { ReportSourceNavigate } from '@/features/report-sources/navigation';
import { checkLabels, severityLabels, sourceLabel } from '../../model/chatPresentation';

export function ChatSourceList({
  sources,
  current,
  prefix,
  onNavigate,
  disabled,
}: {
  sources: ChatSource[];
  current: ChatContext;
  prefix: string;
  onNavigate?: ReportSourceNavigate;
  disabled: boolean;
}) {
  return (
    <details className="scan-chat-sources" aria-label="Источники ответа">
      <summary>Источники ({sources.length})</summary>
      <ul>
        {sources.map((source) => (
          <li key={source.finding.findingId} id={`${prefix}-${source.finding.findingId}`} tabIndex={-1}>
            <details className="scan-chat-source">
              <summary>
                <span>{source.finding.check === 'vuln' ? source.finding.cveId : checkLabels[source.finding.check]}</span>
                <span className="scan-chat-source__severity">{severityLabels[source.finding.severity] ?? 'Неизвестна'}</span>
                {!sameChatBinding(source, current) ? <span className="scan-chat-source__historical">Исторический</span> : null}
              </summary>
              <div className="scan-chat-source__body">
                {source.finding.check === 'vuln' ? <p>{sourceLabel(identifierLabel(source.finding.cveId))}</p> : null}
                <p className="scan-chat-source__provenance">
                  {sameChatBinding(source, current)
                    ? 'Подтверждено текущим отчётом, не текстом ИИ.'
                    : 'Исторический источник, не находка текущего отчёта. Переход к текущему образу недоступен.'}
                </p>
            <ReportRemediation source={{ findingId: source.finding.findingId, check: source.finding.check,
              label: source.finding.check === 'vuln' ? source.finding.cveId : checkLabels[source.finding.check], finding: source.finding }}
              onNavigate={onNavigate} disabled={disabled || !sameChatBinding(source, current)} />
              </div>
            </details>
          </li>
        ))}
      </ul>
    </details>
  );
}
