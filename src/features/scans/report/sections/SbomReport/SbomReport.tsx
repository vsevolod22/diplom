import { useCallback, useLayoutEffect, useState } from 'react';
import { sbomRowKey } from '@/features/saved-report/sbom-row';
import { isTerminalScanState } from '@/features/scan-status/state';
import { SbomReportControls, UnsupportedReportControls } from '../../controls';
import { CursorReportPager, ReportIdentityError, type PageDescription } from '../../pagination';
import { ReportCount } from '../../ui/ReportCount/ReportCount';
import { ScanCheckFailure } from '@/features/scans/ui/ScanCheckFailure/ScanCheckFailure';
import {
  normalizeReportQuery,
  ReportViewContractError,
  reportViewIdentity,
  type SbomReportQuery,
} from '@/shared/api/scans/reportView';
import type { ScanSbom } from '@/shared/api/scans/scanTransport';

import { SbomExportButton } from '../../ui/SbomExportButton/SbomExportButton';
import { ScanDependencyPath } from '../../ui/ScanDependencyPath/ScanDependencyPath';
import { fingerprintReportRows } from '../../model/reportRowFingerprint';
import {
  checkVersion,
  matchesTarget,
  usePendingReportLoad,
  useReportSelection,
  viewRowFingerprint,
  type SectionProps,
} from '../../model/reportSectionModel';

function SbomCurrentPage({ components, onPage }: {
  components: ScanSbom['components'];
  onPage: (components: ScanSbom['components'] | null) => void;
}) {
  // Publish only the page accepted and rendered by the pager, not the last transport response.
  useLayoutEffect(() => {
    onPage(components);
    return () => onPage(null);
  }, [components, onPage]);
  return null;
}

export function SbomReport({ status, transport, reportKey, demo, scope, dependencySource }: SectionProps) {
  const [open, setOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState<ScanSbom['components'] | null>(null);
  const [query, setQuery, revision] = useReportSelection<SbomReportQuery>({
    view: 'report-v1',
    limit: 25,
    sort: 'name:asc',
    ecosystem: null,
    name: null,
  });
  const supported = !demo && transport.kind === 'live';
  const enabled = isTerminalScanState(status.state) && !!status.perCheck?.sbom;
  const canFilter = enabled && status.perCheck?.sbom?.outcome === 'checked';
  const load = useCallback(
    (cursor: string | undefined, signal: AbortSignal) =>
      transport.sbom(status.scanId, cursor, signal, supported ? query : undefined),
    [transport, status.scanId, supported, query],
  );
  const [loadPage, pending] = usePendingReportLoad(`${reportKey}:${revision}:${JSON.stringify(query)}`, load);
  const describe = useCallback(
    (page: ScanSbom): PageDescription => {
      if (supported && !page.page) throw new ReportViewContractError();
      if (page.outcome !== 'checked')
        return {
          checked: false,
          identity: page.outcome,
          rowIds: [],
          rowFingerprint: fingerprintReportRows([]),
          total: null,
          nextCursor: null,
        };
      if (!matchesTarget(status, page)) throw new ReportIdentityError();
      checkVersion(status, 'sbom', page, page.componentCount);
      return {
        checked: true,
        identity: JSON.stringify([
          page.image,
          page.platform,
          page.checkedAt,
          page.scannerVersion,
          page.os,
          reportViewIdentity(page.page),
        ]),
        rowIds: page.components.map(sbomRowKey),
        rowFingerprint: viewRowFingerprint(page.components, !!page.page),
        total: page.page?.matchedCount ?? page.componentCount,
        ...(page.page ? { wholeTotal: page.page.totalCount, offset: page.page.offset } : {}),
        nextCursor: page.nextCursor,
      };
    },
    [status, supported],
  );
  return (
    <details
      aria-label="Пакеты SBOM"
      className="scan-report-section report-v2__sbom"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>
        Состав образа · найти пакет и его версию
        {status.perCheck?.sbom?.outcome === 'checked' && status.perCheck.sbom.componentCount != null ? (
          <>
            {' '}
            · <ReportCount value={status.perCheck.sbom.componentCount} unit="package" />
          </>
        ) : null}
      </summary>
      <p className="scan-report-section__intro">Инвентарь пакетов (SBOM), без оценки уязвимостей.</p>
      {!supported ? (
        <UnsupportedReportControls />
      ) : canFilter ? (
        <SbomReportControls query={query} onChange={setQuery} disabled={pending} currentPage={currentPage} />
      ) : null}
      <CursorReportPager
        reportKey={`${reportKey}:${revision}:${JSON.stringify(query)}`}
        queryKey={[
          ...scope,
          'report-page',
          status.scanId,
          'sbom',
          supported ? { view: query.view, ...normalizeReportQuery('sbom', query) } : null,
          reportKey,
        ]}
        label="Пакеты"
        load={loadPage}
        describe={describe}
        enabled={enabled}
        waiting={
          status.state === 'cancelled'
            ? 'Состав пакетов не сохранён до отмены. Число пакетов неизвестно.'
            : 'Состав образа ещё не подтверждён; число пакетов неизвестно.'
        }
      >
        {(page) =>
          page.outcome === 'failed' ? (
            <>
              <p>Состав образа не проверен. Число пакетов неизвестно.</p>
              <ScanCheckFailure detail={page.failureDetail} reason={page.reason ?? page.errorCode} />
            </>
          ) : (
            <>
              {supported ? <SbomCurrentPage components={page.components} onPage={setCurrentPage} /> : null}
              {open && supported && transport.capabilities.list && scope[0] === 'live-scans' ? (
                <SbomExportButton status={status} scope={scope} transport={transport} page={page} />
              ) : null}
              <p>
                <ReportCount value={page.componentCount} unit="package" /> · ОС {page.os.name}{' '}
                {page.os.version} · {page.platform}
              </p>
              <details className="scan-report-section__metadata">
                <summary>Сведения о составе пакетов</summary>
                <p>Образ: {page.image}</p>
                <p>
                  scanner {page.scannerVersion} · проверено {page.checkedAt}
                </p>
              </details>
              {page.page?.matchedCount === 0 ? (
                <p>Пакетов с такими параметрами нет. Измените фильтр.</p>
              ) : null}
              <ul className="scan-report-inventory">
                {page.components.map((component) => (
                  <li key={JSON.stringify(component)}>
                    <strong>{component.name}</strong>
                    <span>
                      {component.ecosystem} · версия {component.version}
                    </span>
                    {open && dependencySource ? (
                      <ScanDependencyPath source={dependencySource} target={component} />
                    ) : null}
                  </li>
                ))}
              </ul>
            </>
          )
        }
      </CursorReportPager>
    </details>
  );
}
