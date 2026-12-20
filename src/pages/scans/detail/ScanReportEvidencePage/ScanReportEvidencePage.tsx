import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useLocation } from 'react-router-dom';
import { vulnerabilityIdentifierKind } from '@/shared/api/scans/publicVulnerabilityIdentifiers';
import { ScanShell } from '@/widgets/scan-shell';
import type { ScanTransport } from '@/shared/api/scans/scanTransport';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { useFocusAfterRemoval } from '@/shared/hooks/useFocusAfterRemoval';
import type { ScanReportEvidence } from '@/features/saved-report/evidence';
import { loadScanReportEvidence } from '@/features/saved-report/record';
import { VulnAdvisoryCard } from '@/features/scans/report/advisory';

export function ScanReportEvidencePage({
  demo,
  scanId,
  evidence,
  transport,
  scope,
}: {
  demo: boolean;
  scanId: string;
  evidence: ScanReportEvidence | null;
  transport: ScanTransport;
  scope: readonly (string | number)[];
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const { trackRemoval, restoreFocus } = useFocusAfterRemoval();
  const retryRef = useCallback(
    (button: HTMLButtonElement | null) => trackRemoval(button, () => heading.current),
    [trackRemoval],
  );
  const { state } = useLocation();
  const returnVisit =
    evidence?.kind === 'vuln' && typeof state?.findingsVisit === 'string'
      ? { findingsVisit: state.findingsVisit }
      : undefined;
  const enabled = Boolean(scanId && evidence && (demo || transport.capabilities.list));
  const result = useQuery({
    queryKey: [...scope, 'report-evidence', scanId, evidence],
    queryFn: ({ signal }) => (evidence ? loadScanReportEvidence(transport, scanId, evidence, signal) : null),
    enabled,
    retry: false,
    refetchOnMount: 'always',
    gcTime: 0,
  });
  const record = enabled && result.isSuccess && !result.isFetching ? result.data : null;
  const showRetry = enabled && (result.isError || (result.isPending && result.errorUpdateCount > 0));
  const fullReport = `${demo ? '/demo' : ''}/scans/${encodeURIComponent(scanId)}`;
  useLayoutEffect(() => restoreFocus(!showRetry), [restoreFocus, showRetry]);

  useEffect(() => {
    heading.current?.focus();
  }, []);

  return (
    <ScanShell demo={demo} compact>
      <section className="scan-a1__panel scan-report-evidence" aria-labelledby="scan-evidence-heading">
        <h1 id="scan-evidence-heading" ref={heading} tabIndex={-1}>
          {evidence?.kind === 'vuln'
            ? record?.kind === 'vuln' && vulnerabilityIdentifierKind(record.row.cveId) === 'cve'
              ? 'Находка из отчёта CVE'
              : 'Находка из отчёта об уязвимостях'
            : evidence?.kind === 'sbom'
              ? 'Запись из SBOM'
              : 'Запись из отчёта'}
        </h1>
        <Link className="scan-a1__link" to={fullReport} state={returnVisit}>
          Открыть полный отчёт
        </Link>
        {record ? (
          <>
            <p>
              Проверенный образ: <code>{record.status.imageReference}</code> · {record.status.platform}
            </p>
            {record.kind === 'vuln' ? (
              <ul className="scan-vuln-list" aria-label="Выбранная находка">
                <VulnAdvisoryCard finding={record.row} />
              </ul>
            ) : (
              <dl>
                <dt>Пакет</dt>
                <dd>
                  <strong>{record.row.name}</strong> · {record.row.ecosystem}
                </dd>
                <dt>Версия по SBOM</dt>
                <dd>
                  <code>{record.row.version}</code>
                </dd>
              </dl>
            )}
          </>
        ) : null}
        {showRetry ? (
          <div>
            <p role="status">
              {result.isFetching ? 'Повторяем загрузку…' : 'Не удалось подтвердить запись в отчёте.'}
            </p>
            <GuardedButton
              ref={retryRef}
              variant="secondary"
              aria-disabled={result.isFetching}
              onClick={() => void result.refetch({ cancelRefetch: false })}
            >
              Повторить загрузку
            </GuardedButton>
          </div>
        ) : enabled && result.isFetching ? (
          <p role="status">Ищем запись в сохранённом отчёте…</p>
        ) : !record ? (
          <p role="status">Запись отчёта недоступна.</p>
        ) : null}
      </section>
    </ScanShell>
  );
}
