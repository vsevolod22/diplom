import { CheckCircle2, CircleDashed, CircleOff, LockKeyhole, XCircle } from 'lucide-react';
import { useCallback, useLayoutEffect, useRef } from 'react';

import { useVulnerabilityReportConfirmation } from '@/features/saved-report';
import { scanCheckLabels, type scanCheckSnapshot } from '@/features/scans/scanProgressPresentation';
import type { ScanCheck, ScanCoverage, ScanStatus } from '@/shared/api/scans/scanTransport';
import { useFocusAfterRemoval } from '@/shared/hooks/useFocusAfterRemoval';
import { CopyReportText } from '@/shared/ui/actions/CopyReportText';
import {
  coverageLabels,
  reportCheckReason,
  vulnerabilityCoverageLabels,
  vulnerabilityCoverageText,
} from '../../coverageLabels';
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

function isVulnerabilityCheck(check: string) {
  return check === scanCheckLabels.vuln || check === 'vuln' || check === 'CVE';
}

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
  const partialCoverageInResult =
    Boolean(vulnSubcoverage?.os || vulnSubcoverage?.node) &&
    (vulnSubcoverage?.os?.outcome !== 'checked' || vulnSubcoverage.node?.outcome !== 'checked') &&
    coverage.some(({ check, status }) => isVulnerabilityCheck(check) && status === 'checked');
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
    copyProof && copyText !== null ? `${copyProof.dataUpdateCount}:${copyProof.dataUpdatedAt}` : null;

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
    <aside className="report-v2__coverage scan-journey-enter" aria-labelledby={reportCoverageIds.heading}>
      <h2 id={reportCoverageIds.heading} tabIndex={-1}>
        Границы отчёта
      </h2>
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
          {pendingChecks.length ? (
            <ul aria-label="Проверки без подтверждённого результата">
              {pendingChecks.map((check) => (
                <li key={check}>
                  {scanCheckLabels[check]}:{' '}
                  {active
                    ? 'ожидаем результат'
                    : status.state === 'cancelled'
                      ? 'результат не сохранён'
                      : 'результат неизвестен'}
                </li>
              ))}
            </ul>
          ) : null}
          {vulnEntry && !partialCoverageInResult ? (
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
                    <span>{vulnerabilityCoverageText(result)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {coverage.length > 0 ? (
            <ul className="scan-a1__coverage" aria-label="Исходы проверок">
              {coverage.map((item) => {
                const StatusIcon = coverageIcons[item.status];
                const reason = reportCheckReason(item.reason, item.failureDetail);
                const vulnCheck = isVulnerabilityCheck(item.check);
                const reasonCode = reason?.code ?? item.reason;
                const os = vulnCheck && item.status === 'checked' ? vulnSubcoverage?.os : undefined;
                const node = vulnCheck && item.status === 'checked' ? vulnSubcoverage?.node : undefined;
                const vulnCoverageState =
                  !vulnCheck || item.status !== 'checked'
                    ? null
                    : !os && !node
                      ? active || item.pendingPublication
                        ? 'pending'
                        : 'unconfirmed'
                      : os?.outcome === 'checked' && node?.outcome === 'checked'
                        ? 'full'
                        : 'partial';

                return (
                  <li
                    key={item.check}
                    data-outcome={item.status}
                    data-vuln-coverage={
                      vulnCoverageState && vulnCoverageState !== 'full' ? vulnCoverageState : undefined
                    }
                  >
                    <div className="scan-a1__coverage-heading">
                      <strong>
                        {Object.hasOwn(scanCheckLabels, item.check)
                          ? scanCheckLabels[item.check as keyof typeof scanCheckLabels]
                          : item.check}
                      </strong>
                      <span className="scan-a1__coverage-status">
                        <StatusIcon size={16} aria-hidden="true" />
                        {coverageLabels[item.status]}
                        {vulnCoverageState === 'partial' ? ' · охват неполный' : ''}
                      </span>
                    </div>
                    {vulnCoverageState === 'partial' ? (
                      <p className="scan-a1__coverage-note" data-vuln-coverage="partial">
                        <span>
                          <strong>Системные пакеты: </strong>
                          {os
                            ? os.outcome === 'checked'
                              ? 'проверены.'
                              : vulnerabilityCoverageText(os)
                            : 'покрытие не подтверждено.'}
                        </span>{' '}
                        <span>
                          <strong>Пакеты приложения (Node/npm): </strong>
                          {node
                            ? node.outcome === 'checked'
                              ? 'проверены.'
                              : vulnerabilityCoverageText(node)
                            : 'покрытие не подтверждено.'}
                        </span>
                      </p>
                    ) : vulnCoverageState === 'unconfirmed' ? (
                      <p className="scan-a1__coverage-note" data-vuln-coverage="unconfirmed">
                        <strong>Покрытие проверки уязвимостей не подтверждено.</strong> Сохранённый отчёт не
                        сообщает, какие системные пакеты и пакеты Node.js проверены.
                      </p>
                    ) : null}
                    {item.reason || reason ? (
                      <p className="scan-a1__coverage-reason">{reason?.label ?? 'Причина не указана'}.</p>
                    ) : null}
                    {reasonCode ||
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
                        {reasonCode ? <p>Причина: {reasonCode}</p> : null}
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
          ) : pendingChecks.length === 0 && !vulnEntry ? (
            <p>Результаты неизвестны.</p>
          ) : null}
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
