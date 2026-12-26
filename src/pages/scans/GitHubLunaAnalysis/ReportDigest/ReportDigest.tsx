import { useMemo, type MouseEvent } from 'react';
import { MessageCircle, ShieldAlert } from 'lucide-react';
import { rankGitHubAdvisories, type GitHubAdvisory, type GitHubSeverity } from '../../githubAdvisoryOrder';
import { reportDigest } from '../model/reportDigest';
import { shouldIgnoreClick } from '../model/reportNavigation';
import { countLabel } from '../model/reportText';
import type { LunaAnalysisProps } from '../model/types';

const severityLabels: Record<GitHubSeverity, string> = {
  CRITICAL: 'Критическая',
  HIGH: 'Высокая',
  MEDIUM: 'Средняя',
  LOW: 'Низкая',
  UNKNOWN: 'Неизвестная',
};

const PRIORITY_LIMIT = 5;

function findingQuestion(finding: GitHubAdvisory) {
  return `Разбери уязвимость ${finding.id} в пакете ${finding.packageName}@${finding.installedVersion}: насколько она критична и что проверить в первую очередь?`;
}

function discussInReportChat(
  event: MouseEvent<HTMLButtonElement>,
  finding: GitHubAdvisory,
  onDiscussFinding: LunaAnalysisProps['onDiscussFinding'],
) {
  if (shouldIgnoreClick(event)) {
    return;
  }

  // The chat closes on outside clicks. This click is the opener, not a dismissal.
  event.stopPropagation();
  onDiscussFinding?.(event.currentTarget, findingQuestion(finding));
}

export function ReportDigest({
  report,
  onDiscussFinding,
}: Pick<LunaAnalysisProps, 'report' | 'onDiscussFinding'>) {
  const { findings } = report.vulnerabilities;
  const rankedFindings = useMemo(() => rankGitHubAdvisories(findings), [findings]);

  const digest = reportDigest(report);

  if (!digest) {
    return null;
  }

  const { lead, severityCounts, incomplete } = digest;

  return (
    <div className="github-luna-analysis__digest">
      <p className="github-luna-analysis__digest-lead">{lead}</p>
      <div className="github-luna-analysis__digest-meta">
        {severityCounts.length ? (
          <ul className="github-luna-analysis__severity-list" aria-label="Уязвимости по серьёзности">
            {severityCounts.map(({ severity, count }) => (
              <li key={severity} data-severity={severity} className="github-luna-analysis__severity-chip">
                <ShieldAlert size={13} aria-hidden="true" />
                <span>{severityLabels[severity]}</span>
                <strong>{count}</strong>
              </li>
            ))}
          </ul>
        ) : null}
        {incomplete ? (
          <span className="github-luna-analysis__coverage" data-outcome="partial">
            Проверка неполная
          </span>
        ) : null}
      </div>
      {rankedFindings.length ? (
        <div className="github-luna-analysis__priorities">
          <div className="github-luna-analysis__priorities-head">
            <h3>Приоритетные CVE</h3>
          </div>
          <ol className="github-luna-analysis__priority-list" aria-label="Приоритетные уязвимости">
            {rankedFindings.slice(0, PRIORITY_LIMIT).map(({ item, originalIndex }) => (
              <li
                key={originalIndex}
                data-severity={item.severity}
                className="github-luna-analysis__priority"
              >
                <span className="github-luna-analysis__severity-tag" data-severity={item.severity}>
                  {severityLabels[item.severity]}
                </span>
                <span className="github-luna-analysis__priority-text">
                  <strong>{item.id}</strong>
                  <span>
                    {item.packageName}@{item.installedVersion}
                  </span>
                </span>
                <button
                  type="button"
                  className="github-luna-analysis__discuss"
                  aria-label={`Обсудить ${item.id} · ${item.packageName}@${item.installedVersion} в чате по отчёту`}
                  disabled={!onDiscussFinding}
                  onClick={(event) => discussInReportChat(event, item, onDiscussFinding)}
                >
                  <MessageCircle size={15} aria-hidden="true" />
                  <span>Обсудить в чате</span>
                </button>
              </li>
            ))}
          </ol>
          {rankedFindings.length > PRIORITY_LIMIT ? (
            <p className="github-luna-analysis__priorities-more">
              Показаны первые {PRIORITY_LIMIT} из{' '}
              {countLabel(rankedFindings.length, 'уязвимость', 'уязвимости', 'уязвимостей')}.
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
