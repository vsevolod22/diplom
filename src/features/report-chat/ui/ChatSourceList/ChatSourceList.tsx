import { sameChatBinding, type ChatContext, type ChatSource } from '@/shared/api/scans/llmChatContract';
import { identifierLabel } from '@/shared/api/scans/publicVulnerabilityIdentifiers';
import { advisorySummaryForDisplay } from '@/shared/utils/advisorySummaryForDisplay';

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
        {sources.map((source) => {
          const finding = source.finding;
          // Source findings never carry image-only evidence/classification fields.
          const sourceReport =
            'advisoryId' in finding ||
            (finding.check !== 'vuln' && !('evidenceRef' in finding) && !('classification' in finding));
          const label = sourceReport
            ? 'advisoryId' in finding
              ? finding.advisoryId
              : finding.ruleId
            : finding.check === 'vuln'
              ? finding.cveId
              : checkLabels[finding.check];

          return (
            <li key={finding.findingId} id={`${prefix}-${finding.findingId}`} tabIndex={-1}>
              <details className="scan-chat-source">
                <summary>
                  <span>{label}</span>
                  <span className="scan-chat-source__severity" data-severity={finding.severity}>
                    {severityLabels[finding.severity] ?? 'Неизвестна'}
                  </span>
                  {!sameChatBinding(source, current) ? (
                    <span className="scan-chat-source__historical">Исторический</span>
                  ) : null}
                </summary>
                <div className="scan-chat-source__body">
                  {sourceReport && 'advisoryId' in finding ? (
                    <>
                      <p>
                        {finding.packageName}@{finding.installedVersion}; исправление:{' '}
                        {finding.fixedVersion ??
                          (finding.fixedVersions ? finding.fixedVersions.join(', ') : 'не сообщено')}
                      </p>
                      {finding.summary ? <p>{advisorySummaryForDisplay(finding)}</p> : null}
                    </>
                  ) : null}
                  {sourceReport && !('advisoryId' in finding) ? (
                    <p>
                      {finding.ruleId} · строка {finding.line ?? 'не указана'}
                    </p>
                  ) : null}
                  {!sourceReport && finding.check === 'vuln' ? (
                    <p>{sourceLabel(identifierLabel(finding.cveId))}</p>
                  ) : null}
                  <p className="scan-chat-source__provenance">
                    {sameChatBinding(source, current)
                      ? 'Подтверждено текущим отчётом, не текстом ИИ.'
                      : sourceReport
                        ? 'Исторический источник, не находка текущего отчёта. Переход к текущему отчёту недоступен.'
                        : 'Исторический источник, не находка текущего отчёта. Переход к текущему образу недоступен.'}
                  </p>
                  {!sourceReport ? (
                    <ReportRemediation
                      source={{
                        findingId: finding.findingId,
                        check: finding.check,
                        label: finding.check === 'vuln' ? finding.cveId : checkLabels[finding.check],
                        finding,
                      }}
                      onNavigate={onNavigate}
                      disabled={disabled || !sameChatBinding(source, current)}
                    />
                  ) : null}
                </div>
              </details>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
