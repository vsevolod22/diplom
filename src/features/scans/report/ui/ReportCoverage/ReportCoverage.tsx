import { CheckCircle2, CircleDashed, CircleOff, LockKeyhole, XCircle } from 'lucide-react';
import { useCallback, useLayoutEffect, useRef } from 'react';

import { useVulnerabilityReportConfirmation } from '@/features/saved-report';
import {
  scanCheckLabels,
  scanReasonLabel,
  type scanCheckSnapshot,
} from '@/features/scans/scanProgressPresentation';
import { identifierCountLabel } from '@/shared/api/scans/publicVulnerabilityIdentifiers';
import type { ScanCheck, ScanCoverage, ScanStatus } from '@/shared/api/scans/scanTransport';
import { useFocusAfterRemoval } from '@/shared/hooks/useFocusAfterRemoval';
import { CopyReportText } from '@/shared/ui/actions/CopyReportText';
import { coverageLabels, vulnerabilityCoverageLabels } from '../../coverageLabels';
import { formatReportCoverageText } from '../../model/formatReportCoverageText';
import { reportCoverageIds } from '../../navigation';

const coverageIcons = {
  checked: CheckCircle2,
  failed: XCircle,
  unsupported: CircleOff,
  not_authorized: LockKeyhole,
  skipped: CircleDashed,
} satisfies Record<ScanCoverage['status'], typeof CheckCircle2>;

type ReportCoverageProps = {
  status: ScanStatus;
  coverage: Array<ScanCoverage & { pendingPublication?: boolean }>;
  pendingChecks: ScanCheck[];
  vulnEntry: ReturnType<typeof scanCheckSnapshot>['entries'][number] | undefined;
  active: boolean;
  open: boolean;
  visible: boolean;
  scope: readonly (string | number)[];
  demo: boolean;
  isSnapshotVerified: () => boolean;
  onOpenChange: (open: boolean) => void;
};

export function ReportCoverage({
  status,
  coverage,
  pendingChecks,
  vulnEntry,
  active,
  open,
  visible,
  scope,
  demo,
  isSnapshotVerified,
  onOpenChange,
}: ReportCoverageProps) {
  const vulnSubcoverage = vulnEntry?.result;
  const disclosure = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);
  const { confirmation, read } = useVulnerabilityReportConfirmation({ status, scope, demo });
  const { trackRemoval, restoreFocus } = useFocusAfterRemoval();
  const trackCopyRemoval = useCallback(
    (element: HTMLDivElement | null) => trackRemoval(element, () => summary.current),
    [trackRemoval],
  );
  const copyProof =
    visible && open && confirmation && confirmation !== 'denied' && isSnapshotVerified()
      ? confirmation
      : null;
  const copyText = copyProof ? formatReportCoverageText(status, demo) : null;
  // A fresh cache revision must not inherit feedback or manual text from an earlier copy.
  const copyKey =
    copyProof && copyText !== null
      ? `${copyProof.dataUpdateCount}:${copyProof.dataUpdatedAt}`
      : null;

  useLayoutEffect(() => {
    restoreFocus(visible && open && disclosure.current?.open === true);
  }, [copyKey, open, restoreFocus, visible]);

  function getCopyText() {
    const panel = disclosure.current;
    if (
      !panel?.isConnected ||
      !panel.open ||
      panel.closest('[hidden], [inert]') ||
      !isSnapshotVerified() ||
      !copyProof ||
      read() !== copyProof
    ) {
      return null;
    }
    return copyText;
  }
  return (
    <aside
      className="report-v2__coverage scan-journey-enter"
      aria-labelledby={reportCoverageIds.heading}
    >
      <h2 id={reportCoverageIds.heading} tabIndex={-1}>
        Границы отчёта
      </h2>
      <p className="report-v2__coverage-intro">
        Результаты только по запрошенным и выполненным проверкам этого образа.
      </p>
      <details
        ref={disclosure}
        className="scan-a1__panel scan-a1__coverage-panel scan-journey-disclosure"
        open={open}
        onToggle={(event) => onOpenChange(event.currentTarget.open)}
      >
        <summary ref={summary} id={reportCoverageIds.disclosure}>
          Исходы и ограничения проверок
        </summary>
        <div className="scan-journey-disclosure__body">
          <p className="scan-a1__coverage-note">
            «Выполнено» означает завершение проверки, а не гарантию безопасности.
          </p>
          {status.identifierCounts ? (
            <p>
              Уязвимости · весь сохранённый отчёт:{' '}
              {identifierCountLabel(status.identifierCounts)}.
            </p>
          ) : null}
          {pendingChecks.length ? (
            <ul aria-label="Проверки без подтверждённого результата">
              {pendingChecks.map((check) => (
                <li key={check}>
                  {scanCheckLabels[check]}:{' '}
                  {active
                    ? 'ожидаем подтверждённый результат'
                    : status.state === 'cancelled'
                      ? 'завершение не подтверждено; сохранённого результата нет'
                      : 'результат не предоставлен сервером'}
                </li>
              ))}
            </ul>
          ) : null}
          {vulnEntry ? (
            <section aria-label="Покрытие системных пакетов и пакетов приложения">
              <h3>Покрытие проверки уязвимостей</h3>
              <ul>
                {(
                  [
                    [vulnerabilityCoverageLabels.os, vulnSubcoverage?.os],
                    [vulnerabilityCoverageLabels.node, vulnSubcoverage?.node],
                  ] as const
                ).map(([label, result]) => (
                  <li key={label}>
                    <strong>{label}: </strong>
                    {!result
                      ? 'Покрытие неизвестно.'
                      : result.outcome === 'checked'
                        ? 'Выполнено.'
                        : `Не поддерживается — ${scanReasonLabel(result.reason)}.`}
                    {result?.outcome === 'unsupported' &&
                    result.reason === 'NODE_INVENTORY_UNKNOWN'
                      ? ' Отсутствие пакетов Node.js не доказано.'
                      : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {coverage.length > 0 ? (
            <ul className="scan-a1__coverage" aria-label="Исходы проверок">
              {coverage.map((item) => {
                const StatusIcon = coverageIcons[item.status];
                return (
                  <li key={item.check} data-outcome={item.status}>
                    <div className="scan-a1__coverage-heading">
                      <strong>
                        {Object.hasOwn(scanCheckLabels, item.check)
                          ? scanCheckLabels[item.check as keyof typeof scanCheckLabels]
                          : item.check}
                      </strong>
                      <span className="scan-a1__coverage-status">
                        <StatusIcon size={16} aria-hidden="true" />
                        {coverageLabels[item.status]}
                      </span>
                    </div>
                    {item.pendingPublication ? (
                      <p>Исход проверки подтверждён; отчёт ещё не опубликован.</p>
                    ) : null}
                    {item.reason ? (
                      <p className="scan-a1__coverage-reason">
                        {scanReasonLabel(item.reason) === item.reason
                          ? 'Причина не описана сервером; код доступен в подробностях.'
                          : scanReasonLabel(item.reason)}
                      </p>
                    ) : null}
                    {item.reason ||
                    item.checksVersion ||
                    item.resourcePolicyVersion ||
                    item.scannerVersion ||
                    item.dbVersion ? (
                      <details className="scan-a1__coverage-technical">
                        <summary>
                          Технические данные ·{' '}
                          {Object.hasOwn(scanCheckLabels, item.check)
                            ? scanCheckLabels[item.check as keyof typeof scanCheckLabels]
                            : item.check}
                        </summary>
                        {item.reason ? <p>Причина: {item.reason}</p> : null}
                        {item.checksVersion || item.resourcePolicyVersion ? (
                          <p>
                            checks {item.checksVersion ?? 'не предоставлена'} · policy{' '}
                            {item.resourcePolicyVersion ?? 'не предоставлена'}
                          </p>
                        ) : null}
                        {item.scannerVersion || item.dbVersion ? (
                          <p>
                            {item.scannerVersion ? `scanner ${item.scannerVersion}` : ''}
                            {item.scannerVersion && item.dbVersion ? ' · ' : ''}
                            {item.dbVersion ? `DB ${item.dbVersion}` : ''}
                          </p>
                        ) : null}
                      </details>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p>Итоги проверок ещё не подтверждены.</p>
          )}
          {copyKey !== null ? (
            <div key={copyKey} ref={trackCopyRemoval} data-report-coverage-copy="">
              <CopyReportText label="Скопировать охват проверки" getText={getCopyText} />
            </div>
          ) : null}
        </div>
      </details>
    </aside>
  );
}
