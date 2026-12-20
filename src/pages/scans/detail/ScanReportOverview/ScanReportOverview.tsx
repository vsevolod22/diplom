import { reportSourceTargets } from '@/features/report-sources/navigation';
import { isActiveScanState } from '@/features/scan-status/state';
import { reportCheckReason } from '@/features/scans/report/coverageLabels';
import { reportCoverageIds } from '@/features/scans/report/navigation';
import { ReportCount, type ReportCountUnit } from '@/features/scans/report/ui/ReportCount/ReportCount';
import { scanCheckSnapshot } from '@/features/scans/scanProgressPresentation';
import type { ScanCheck, ScanStatus } from '@/shared/api/scans/scanTransport';
import '@/features/scans/scan-journey-motion.css';
import { ScanImageVerification } from '../ScanImageVerification/ScanImageVerification';
import { isSavedScan } from '@/features/saved-report/target';
import { isSameTabLinkClick } from '@/shared/ui/navigation/agreementNavigation';

const categories: ReadonlyArray<{ check: ScanCheck; label: string; unit: ReportCountUnit }> = [
  { check: 'vuln', label: 'Уязвимости пакетов', unit: 'finding' },
  { check: 'secret', label: 'Возможные секреты', unit: 'finding' },
  { check: 'config', label: 'Настройки образа', unit: 'remark' },
  { check: 'sbom', label: 'Состав образа', unit: 'package' },
];
export const scanReportOutcomeId = 'scan-report-outcome';

const outcomes = {
  failed: 'Не удалось проверить',
  unsupported: 'Не поддерживается',
  skipped: 'Пропущено',
  not_authorized: 'Нет разрешения',
};

export function ScanReportOverview({
  status,
  onShowFindings,
  onShowCoverage,
}: {
  status: ScanStatus;
  onShowFindings: (check: 'secret' | 'vuln' | 'config') => void;
  onShowCoverage: () => void;
}) {
  const snapshot = scanCheckSnapshot(status);
  const active = isActiveScanState(status.state);
  const rows = categories.map((category) => {
    const entry = snapshot.entries.find((item) => item.check === category.check);
    const result = entry?.result;
    // Only a matching, published checked result is evidence of a count, including zero.
    const count =
      !active && result?.outcome === 'checked' && result.reason === undefined && result.errorCode == null
        ? category.check === 'sbom'
          ? result.componentCount
          : result.findingCount
        : null;
    const reason =
      !active && entry?.outcome !== 'checked'
        ? reportCheckReason(result?.reason ?? result?.errorCode, result?.failureDetail)
        : null;

    return { ...category, entry, count: count ?? null, reason };
  });
  const findings = rows.filter((row) => row.check !== 'sbom');
  const hasFindings = findings.some((row) => row.count !== null && row.count > 0);
  const gaps = snapshot.entries.filter((entry) => entry.outcome !== 'checked');
  const vuln = rows.find((row) => row.check === 'vuln')?.entry?.result;
  const incompleteVuln =
    vuln?.outcome === 'checked' &&
    (!vuln.os || !vuln.node || vuln.os.outcome !== 'checked' || vuln.node.outcome !== 'checked');
  const countsUnknown = rows.some((row) => row.entry?.outcome === 'checked' && row.count === null);
  const incomplete =
    !snapshot.known ||
    gaps.length > 0 ||
    incompleteVuln ||
    countsUnknown ||
    ['partial', 'failed', 'cancelled'].includes(status.state);
  const countFor = (check: ScanCheck) => rows.find((row) => row.check === check)?.count ?? null;
  const secretCount = countFor('secret');
  const vulnCount = countFor('vuln');
  const configCount = countFor('config');

  return (
    <section
      className="scan-report-overview scan-journey-overview"
      data-terminal={!active}
      aria-labelledby={scanReportOutcomeId}
    >
      <h2 id={scanReportOutcomeId} tabIndex={-1}>
        Итоги проверки
      </h2>
      {status.state === 'completed' &&
      snapshot.requested.length > 0 &&
      snapshot.requested.length < categories.length ? (
        <p>Завершены выбранные проверки. Остальные не запрашивались.</p>
      ) : null}
      <dl className="scan-report-overview__counts">
        {rows.map((row) => (
          <div
            key={row.check}
            data-result={row.count !== null ? (row.count > 0 ? 'findings' : 'zero') : 'unknown'}
          >
            <dt>{row.label}</dt>
            <dd>
              {row.count !== null ? (
                <ReportCount value={row.count} unit={row.unit} emphasize />
              ) : !row.entry ? (
                snapshot.requested.length ? (
                  'Не запрашивалось'
                ) : (
                  'Неизвестно'
                )
              ) : row.entry.outcome === 'checked' ? (
                active ? (
                  'Отчёт готовится'
                ) : (
                  'Количество неизвестно'
                )
              ) : row.entry.outcome === null ? (
                active ? (
                  'Ожидаем результат'
                ) : (
                  'Результат неизвестен'
                )
              ) : (
                outcomes[row.entry.outcome]
              )}
              {row.reason ? ` · ${row.reason.label}` : null}
            </dd>
          </div>
        ))}
      </dl>
      {!active && incomplete ? (
        <div className="scan-report-overview__context">
          <a
            href={`#${reportCoverageIds.disclosure}`}
            onClick={(event) => {
              if (isSameTabLinkClick(event)) {
                onShowCoverage();
              }
            }}
          >
            Что осталось непроверенным
          </a>
        </div>
      ) : null}
      {!active && hasFindings ? (
        <section aria-labelledby="scan-report-actions">
          <h3 id="scan-report-actions">Что требует внимания</h3>
          <ul className="scan-report-actions">
            {secretCount !== null && secretCount > 0 ? (
              <li>
                <a
                  href={`#${reportSourceTargets.secret}`}
                  onClick={(event) => {
                    if (isSameTabLinkClick(event)) {
                      onShowFindings('secret');
                    }
                  }}
                >
                  Посмотреть возможные секреты
                </a>
              </li>
            ) : null}
            {vulnCount !== null && vulnCount > 0 ? (
              <li>
                <a
                  href={`#${reportSourceTargets.vuln}`}
                  onClick={(event) => {
                    if (isSameTabLinkClick(event)) {
                      onShowFindings('vuln');
                    }
                  }}
                >
                  Открыть пакеты и исправления
                </a>
              </li>
            ) : null}
            {configCount !== null && configCount > 0 ? (
              <li>
                <a
                  href={status.config ? `#${reportSourceTargets.config}` : `#${reportCoverageIds.disclosure}`}
                  onClick={(event) => {
                    if (!isSameTabLinkClick(event)) {
                      return;
                    }

                    if (status.config) {
                      onShowFindings('config');
                    } else {
                      onShowCoverage();
                    }
                  }}
                >
                  Открыть замечание к настройкам
                </a>
              </li>
            ) : null}
          </ul>
        </section>
      ) : null}
      {isSavedScan(status) ? <ScanImageVerification status={status} /> : null}
    </section>
  );
}
