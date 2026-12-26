import { useCallback, useRef, useState } from 'react';
import { isTerminalScanState } from '@/features/scan-status/state';
import type { ScanSbom } from '@/shared/api/scans/scanTransport';
import { SbomReportControls } from '../../controls';
import { CursorReportPager } from '../../pagination';
import type { SectionProps } from '../../model/reportSectionModel';
import { useSectionPager } from '../useSectionPager';
import { sbomSource, describeSbomPage } from './sbomPageModel';
import { SbomPage } from './SbomPage/SbomPage';

export function SbomReport(props: SectionProps) {
  const { status } = props;
  const [open, setOpen] = useState(false);
  const inventory = useRef<HTMLUListElement>(null);
  const [currentPage, setCurrentPage] = useState<ScanSbom['components'] | null>(null);

  const { supported, controls, pager } = useSectionPager(props, sbomSource);
  const enabled = isTerminalScanState(status.state) && !!status.perCheck?.sbom;
  const canFilter = enabled && status.perCheck?.sbom?.outcome === 'checked';

  const describe = useCallback(
    (page: ScanSbom) => describeSbomPage(page, status, supported),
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
      {supported && canFilter ? <SbomReportControls {...controls} currentPage={currentPage} /> : null}
      <CursorReportPager
        {...pager}
        label="Пакеты"
        pageStart={inventory}
        describe={describe}
        enabled={enabled}
        waiting={
          status.state === 'cancelled' ? 'Состав пакетов не сохранён.' : 'Состав пакетов пока недоступен.'
        }
      >
        {(page) => (
          <SbomPage
            page={page}
            report={props}
            open={open}
            inventory={inventory}
            supported={supported}
            onPage={setCurrentPage}
          />
        )}
      </CursorReportPager>
    </details>
  );
}
