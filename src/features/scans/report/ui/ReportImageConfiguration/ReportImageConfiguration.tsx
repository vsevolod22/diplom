import { reportSourceFocusId, reportSourceTargets } from '@/features/report-sources/navigation';
import { scanReasonLabel } from '@/features/scans/scanProgressPresentation';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';
import { coverageLabels } from '../../coverageLabels';

export function ReportImageConfiguration({ config }: { config: NonNullable<ScanStatus['config']> }) {
  return (
    <section
      id={reportSourceTargets.config}
      tabIndex={-1}
      aria-label="Настройки образа"
      className="scan-report-section"
    >
      <h3 id={reportSourceFocusId('config')} tabIndex={-1}>
        Пользователь запуска контейнера
      </h3>
      <p>
        {coverageLabels[config.config.outcome]}
        {config.config.outcome !== 'checked'
          ? ` · ${scanReasonLabel(config.config.reason)}`
          : ''}
      </p>
      <details className="scan-a1__coverage-technical">
        <summary>Подробности проверки настроек</summary>
        <p>
          checks {config.checksVersion} · policy{' '}
          {config.resourcePolicyVersion}
        </p>
        <p>
          Правила: выполнено {config.completedRuleIds.length} / поддерживается{' '}
          {config.supportedRuleIds.length}
        </p>
        <p>Поддерживаемые правила: {config.supportedRuleIds.join(', ')}</p>
        <p>
          History: {config.history.reason}. Dockerfile:{' '}
          {config.dockerfile.reason}. IaC: {config.iac.reason}.
        </p>
      </details>
      <p>
        Проверены только настройки пользователя в образе, не права запущенного контейнера.
        История сборки не анализируется. Dockerfile и файлы инфраструктуры не предоставлены.
      </p>
      {config.findings.length ? (
        <ul className="report-v2__config-findings">
          {config.findings.map((finding) => (
            <li key={finding.findingId}>
              <strong>
                {finding.classification === 'DEFAULT_ROOT'
                  ? 'Не задан пользователь без прав администратора'
                  : 'В образе явно указан пользователь root'}
              </strong>
              <p>
                Запуск с правами администратора усиливает последствия ошибок. Задайте
                ненулевой числовой ID пользователя и проверьте права при запуске.
              </p>
              <details>
                <summary>Подробности · данные сканера</summary>
                <p>
                  {finding.ruleId} · {finding.classification} · {finding.severity}
                </p>
                <p>{finding.message}</p>
                <p>{finding.recommendation}</p>
                <p>
                  Место: {finding.location} · ID: {finding.findingId}
                </p>
              </details>
            </li>
          ))}
        </ul>
      ) : config.config.outcome === 'checked' ? (
        <p>
          В метаданных не найдено указания на запуск от root. Это не гарантия безопасного
          запуска.
        </p>
      ) : (
        <p>Число замечаний неизвестно.</p>
      )}
    </section>
  );
}
