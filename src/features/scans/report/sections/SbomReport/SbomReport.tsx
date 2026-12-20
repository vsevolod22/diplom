import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { sbomRowKey } from '@/features/saved-report/sbom-row';
import { isTerminalScanState } from '@/features/scan-status/state';
import { SbomReportControls } from '../../controls';
import { coverageLabels } from '../../coverageLabels';
import { CursorReportPager, ReportIdentityError, type PageDescription } from '../../pagination';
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

function SbomCurrentPage({
  components,
  onPage,
}: {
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
  const inventory = useRef<HTMLUListElement>(null);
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
      if (supported && !page.page) {
        throw new ReportViewContractError();
      }

      if (page.outcome !== 'checked') {
        return {
          checked: false,
          uncheckedStatus: coverageLabels[page.outcome],
          identity: page.outcome,
          rowIds: [],
          rowFingerprint: fingerprintReportRows([]),
          total: null,
          nextCursor: null,
        };
      }

      if (!matchesTarget(status, page)) {
        throw new ReportIdentityError();
      }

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
      <summary>Пакеты образа (SBOM)</summary>
      <p>
        SBOM — список пакетов и версий, которые сканер распознал в этой сборке. Он не показывает, есть ли в
        них уязвимости.
      </p>
      {supported && canFilter ? (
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
        pageStart={inventory}
        load={loadPage}
        describe={describe}
        enabled={enabled}
        waiting={
          status.state === 'cancelled' ? 'Состав пакетов не сохранён.' : 'Состав пакетов пока недоступен.'
        }
      >
        {(page) =>
          page.outcome === 'unsupported' ? (
            <div className="scan-report-unavailable">
              <p>Сканер не распознал пакеты в образе. Это не означает, что пакетов нет.</p>
              <p>
                Запросите SBOM у поставщика или проверьте сборку с сохранёнными данными пакетного менеджера.
              </p>
            </div>
          ) : page.outcome === 'failed' ? (
            <ScanCheckFailure detail={page.failureDetail} reason={page.reason ?? page.errorCode} />
          ) : (
            <>
              {supported ? <SbomCurrentPage components={page.components} onPage={setCurrentPage} /> : null}
              {page.componentCount === 0 ? <p>Сканер не включил ни одного пакета в этот инвентарь.</p> : null}
              {open && supported && transport.capabilities.list && scope[0] === 'live-scans' ? (
                <SbomExportButton status={status} scope={scope} transport={transport} page={page} />
              ) : null}
              <details className="scan-report-section__metadata">
                <summary>Сведения о составе пакетов</summary>
                <p>
                  ОС {page.os.name} {page.os.version} · {page.platform}
                </p>
                <p>Образ: {page.image}</p>
                <p>
                  scanner {page.scannerVersion} · проверено {page.checkedAt}
                </p>
              </details>
              <ul
                ref={inventory}
                tabIndex={-1}
                aria-label="Пакеты на странице"
                className="scan-report-inventory"
              >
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
