import { publicSafeFinding, type LlmFinding } from '@/shared/api/scans/llmFindingContract';
import type { SummarySource } from '@/shared/api/scans/llmSummaryClient';
import { LlmFindingDetails } from '../LlmFindingDetails/LlmFindingDetails';
import type { ReportSourceNavigate } from '../../model/reportSourceNavigation';
import { ReportSourceLink } from '../ReportSourceLink/ReportSourceLink';
import './ReportRemediation.css';

type RemediationFacts = {
  findingId: string;
  packageName: string | null;
  installedVersion: string | null;
  reportedFixedVersion: string | null;
  fixedVersionState: 'reported' | 'unknown' | 'not-included';
  conflictState: 'none' | 'present' | 'unknown';
  advisoryState: 'available' | 'omitted' | 'unknown';
};

export function reportRemediationFacts(finding?: LlmFinding): RemediationFacts | null {
  const parsed = publicSafeFinding.safeParse(finding);

  if (!parsed.success || parsed.data.check !== 'vuln') {
    return null;
  }

  const value = parsed.data;

  return {
    findingId: value.findingId,
    packageName: value.packageName ?? null,
    installedVersion: value.installedVersion ?? null,
    reportedFixedVersion: value.fixedVersion ?? null,
    fixedVersionState:
      typeof value.fixedVersion === 'string'
        ? 'reported'
        : value.fixedVersion === null || !value.fixedVersionReported
          ? 'unknown'
          : 'not-included',
    conflictState: 'conflictState' in value ? value.conflictState : 'unknown',
    advisoryState: value.advisoryState,
  };
}

const labels: Record<string, string> = {
  Secrets: 'Секреты',
  CRITICAL: 'Критическая',
  HIGH: 'Высокая',
  MEDIUM: 'Средняя',
  LOW: 'Низкая',
  INFO: 'Информационная',
  UNKNOWN: 'Неизвестна',
  'Debian advisory (не CVE)': 'Уведомление Debian (не CVE)',
  'Debian DLA advisory (не CVE)': 'Бюллетень Debian DLA (не CVE)',
};

const relevantConflicts = [
  ['fixedVersion', 'версия исправления'],
  ['severity', 'уровень опасности'],
  ['cvss', 'CVSS'],
] as const;

export function ReportRemediation({
  source,
  onNavigate,
  disabled = false,
  presentation = 'default',
}: {
  source: SummarySource;
  onNavigate?: ReportSourceNavigate;
  disabled?: boolean;
  presentation?: 'default' | 'summary';
}) {
  const parsed = publicSafeFinding.safeParse(source.finding);
  const finding =
    parsed.success && parsed.data.findingId === source.findingId && parsed.data.check === source.check
      ? parsed.data
      : undefined;
  const facts = reportRemediationFacts(finding);
  const conflicts = finding && 'conflicts' in finding ? finding.conflicts : [];
  const conflictLabels = relevantConflicts
    .filter(([field]) => conflicts.includes(field))
    .map(([, label]) => label);
  const heading = (
    <strong>
      {source.label
        .split(' · ')
        .map((part) => labels[part] ?? part)
        .join(' · ')}
    </strong>
  );

  return (
    <div className="report-remediation" data-finding-id={source.findingId}>
      {presentation === 'summary' ? (
        <div className="report-remediation__heading">
          <span className="report-remediation__eyebrow">Источник отчёта · не текст ИИ</span>
          {heading}
        </div>
      ) : (
        heading
      )}
      {finding && finding.check !== 'vuln' ? <LlmFindingDetails finding={finding} /> : null}
      {facts ? (
        <>
          <dl className="report-remediation__versions">
            <div>
              <dt>Пакет</dt>
              <dd>
                {facts.packageName ? (
                  <code translate="no">{facts.packageName}</code>
                ) : (
                  'Не включён в источник'
                )}
              </dd>
            </div>
            <div>
              <dt>Установлено</dt>
              <dd>
                {facts.installedVersion ? (
                  <code translate="no">{facts.installedVersion}</code>
                ) : (
                  'Версия не включена в источник'
                )}
              </dd>
            </div>
            <div>
              <dt>Исправление по данным сканера</dt>
              <dd>
                {facts.reportedFixedVersion ? (
                  <code translate="no">{facts.reportedFixedVersion}</code>
                ) : facts.fixedVersionState === 'not-included' ? (
                  'Исправление сообщено без версии'
                ) : (
                  'Исправленная версия неизвестна'
                )}
              </dd>
            </div>
          </dl>
          {conflictLabels.length > 0 ? (
            <p className="report-remediation__conflict">Источники расходятся: {conflictLabels.join(', ')}.</p>
          ) : null}
        </>
      ) : (
        <p>
          {source.check === 'vuln'
            ? 'Пакет и версии недоступны в этом источнике.'
            : source.check === 'secret'
              ? 'Проверьте совпадение в исходном отчёте. Если это действующий ключ или пароль, отзовите его, удалите из сборки и пересоберите образ; само удаление не отзывает ключ.'
              : 'Проверьте настройки пользователя в исходном отчёте и права при запуске контейнера. Результат проверки настроек образа не подтверждает безопасность запущенного контейнера.'}
        </p>
      )}
      <div className="report-remediation__navigation">
        <ReportSourceLink category={source.check} onNavigate={onNavigate} disabled={disabled} />
        {onNavigate && !disabled ? (
          <small>
            Переход к разделу, не к точной находке.
            {facts?.packageName ? ' Сверьте пакет и идентификатор.' : ''}
          </small>
        ) : null}
      </div>
    </div>
  );
}
