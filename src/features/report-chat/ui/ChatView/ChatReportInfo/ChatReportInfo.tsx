import type { ChatContext, ChatReadiness } from '@/shared/api/scans/llmChatContract';
import { PUBLIC_IMAGE_PROFILE } from '@/shared/api/scans/publicImageProfile';
import { identifierCountsTotal } from '@/shared/api/scans/publicVulnerabilityIdentifiers';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';
import { ScanInfoDialog } from '@/shared/ui/dialogs/ScanInfoDialog';
import { coverageLabel, coverageReason } from '../../../model/chatPresentation';

type Props = {
  status: ScanStatus;
  context?: ChatContext;
  needsReadiness: boolean;
  readiness: ChatReadiness | null;
  otherBlockers: string[];
};

function publicFindingSummary(
  counts: ScanStatus['identifierCounts'],
  findingCount: ChatContext['findingCount'],
) {
  if (!counts) {
    return 'число находок и их распределение по типам идентификаторов неизвестно';
  }

  return [
    `находок всего: ${findingCount}`,
    `из них записей об уязвимостях: ${identifierCountsTotal(counts)}`,
    `CVE: ${counts.cve}`,
    `Debian TEMP: ${counts.debianTemp}`,
    `Debian DLA: ${counts.debianDla ?? 0}`,
  ].join('; ');
}

export function ChatReportInfo({ status, context, needsReadiness, readiness, otherBlockers }: Props) {
  const disclosure = context?.disclosure;
  const vulnerabilityCoverage = status.perCheck?.vuln;

  return (
    <div className="scan-chat-utilities">
      <div className="scan-chat-info-action">
        <ScanInfoDialog title="Данные и использование" description="Покрытие отчёта и история чата.">
          {needsReadiness ? (
            <section aria-label="Настройки подключения">
              <h4>Настройки подключения</h4>
              {readiness ? (
                <>
                  <p>
                    {readiness.localReady
                      ? 'Проверены только настройки подключения.'
                      : 'Отправка недоступна.'}
                  </p>
                  {otherBlockers.length > 0 ? (
                    <ul>
                      {otherBlockers.map((label) => (
                        <li key={label}>{label}</li>
                      ))}
                    </ul>
                  ) : null}
                </>
              ) : (
                <p>
                  Настройки подключения не подтверждены. Историю можно читать независимо; новая отправка
                  запрещена до подтверждения настроек.
                </p>
              )}
            </section>
          ) : null}
          {context ? (
            <>
              {status.profile === PUBLIC_IMAGE_PROFILE ? (
                <div aria-label="Границы отчёта публичного образа в чате">
                  <p>
                    Весь сохранённый отчёт:{' '}
                    {publicFindingSummary(status.identifierCounts, context.findingCount)}. Debian TEMP и
                    бюллетени Debian DLA — не CVE.
                  </p>
                  <p>
                    Покрытие уязвимостей: {coverageLabel(vulnerabilityCoverage?.outcome)}; ОС:{' '}
                    {coverageLabel(vulnerabilityCoverage?.os?.outcome)}; Node.js:{' '}
                    {coverageLabel(vulnerabilityCoverage?.node?.outcome)}
                    {vulnerabilityCoverage?.node?.outcome === 'unsupported'
                      ? ` · ${coverageReason(vulnerabilityCoverage.node.reason)}`
                      : ''}
                    . Непроверенное покрытие не означает отсутствие находок.
                  </p>
                </div>
              ) : null}
              <dl className="scan-a1__facts">
                <div>
                  <dt>Привязка</dt>
                  <dd>
                    {context.scanId} · {context.digest} · {context.platform} · отчёт {context.reportVersion}
                  </dd>
                </div>
                <div>
                  <dt>История</dt>
                  <dd>
                    Владелец + скан · поколение {context.epoch} · ревизия {context.revision}
                  </dd>
                </div>
              </dl>
              <p>
                История хранится на сервере без автоматического срока удаления. Удаление выполняет оператор.
                Кэш хранит контекст, не ответы.
              </p>
              {disclosure ? (
                <>
                  <p>
                    {disclosure.provider} · {disclosure.model}
                    {disclosure.provider === 'OpenRouter' ? ' · регион не ограничен' : ''}.
                  </p>
                  <small>Политика чата {context.policyVersion}</small>
                </>
              ) : null}
            </>
          ) : null}
        </ScanInfoDialog>
      </div>
    </div>
  );
}
