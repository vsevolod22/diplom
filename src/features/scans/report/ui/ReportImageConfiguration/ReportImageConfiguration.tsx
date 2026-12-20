import { reportSourceFocusId, reportSourceTargets } from '@/features/report-sources/navigation';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';
import { coverageLabels, reportCheckReason } from '../../coverageLabels';
import { imageConfigurationAdvice } from '../../model/findingAdvice';
import { FindingAdviceDetails } from '../FindingAdviceDetails/FindingAdviceDetails';

export function ReportImageConfiguration({ config }: { config: NonNullable<ScanStatus['config']> }) {
  const reason = config.config.outcome === 'checked' ? null : reportCheckReason(config.config.reason);

  return (
    <section
      id={reportSourceTargets.config}
      tabIndex={-1}
      aria-label="Настройки образа"
      className="scan-report-section"
    >
      <h3 id={reportSourceFocusId('config')} tabIndex={-1}>
        Пользователь образа (USER)
      </h3>
      <p>
        Правило проверяет только поле USER в метаданных образа. Параметры запуска могут его переопределить.
        Права работающего контейнера не проверялись.
      </p>
      {config.findings.length ? (
        <ul className="report-v2__config-findings">
          {config.findings.map((finding) => {
            const advice = imageConfigurationAdvice(finding);

            return (
              <li key={finding.findingId}>
                <strong>{advice.title}</strong>
                <FindingAdviceDetails advice={advice} />
                <details>
                  <summary>Подробности · данные сканера</summary>
                  <p>
                    {finding.ruleId} · {finding.classification} · {finding.severity}
                  </p>
                  <p>{finding.message}</p>
                  <p>{finding.recommendation}</p>
                  <p>ID: {finding.findingId}</p>
                </details>
              </li>
            );
          })}
        </ul>
      ) : config.config.outcome === 'checked' ? (
        <p>В поле USER не обнаружено значения, соответствующего правилу root.</p>
      ) : (
        <p>
          {coverageLabels[config.config.outcome]}
          {reason ? (
            <>
              {' '}
              · {reason.label} (<code>{reason.code}</code>)
            </>
          ) : null}
        </p>
      )}
      <details className="scan-a1__coverage-technical">
        <summary>Подробности проверки настроек</summary>
        <p>
          checks {config.checksVersion} · policy {config.resourcePolicyVersion}
        </p>
        <p>
          Правила: выполнено {config.completedRuleIds.length} / поддерживается{' '}
          {config.supportedRuleIds.length}
        </p>
        <p>Поддерживаемые правила: {config.supportedRuleIds.join(', ')}</p>
        <p>
          History: {config.history.reason}. Dockerfile: {config.dockerfile.reason}. IaC: {config.iac.reason}.
        </p>
      </details>
    </section>
  );
}
