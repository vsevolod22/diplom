import { useCallback } from 'react';
import { reportSourceFocusId, reportSourceTargets } from '@/features/report-sources/navigation';
import { isTerminalScanState } from '@/features/scan-status/state';
import { SecretReportControls } from '../../controls';
import type { ScanResults } from '@/shared/api/scans/scanTransport';
import type { SectionProps } from '../../model/reportSectionModel';
import { CursorReportPager } from '../../pagination';
import { useSectionPager } from '../useSectionPager';
import { secretSource, describeSecretPage } from './secretPageModel';
import { SecretPage } from './SecretPage/SecretPage';

export function SecretReport(props: SectionProps) {
  const { status, demo, filter, onResetFilter } = props;
  const { supported, controls, pager } = useSectionPager(props, secretSource);
  const canFilter = isTerminalScanState(status.state) && status.perCheck?.secret?.outcome === 'checked';

  const describe = useCallback(
    (page: ScanResults) => describeSecretPage(page, status, demo, supported),
    [status, demo, supported],
  );

  return (
    <section
      id={reportSourceTargets.secret}
      tabIndex={-1}
      aria-label="Возможные секреты"
      className="scan-report-section"
    >
      <h3 id={reportSourceFocusId('secret')} tabIndex={-1}>
        Возможные ключи и пароли
      </h3>
      {supported && canFilter ? <SecretReportControls {...controls} /> : null}
      <CursorReportPager
        {...pager}
        label="Возможные секреты"
        describe={describe}
        enabled={demo || !!status.perCheck?.secret}
        waiting={
          status.state === 'cancelled'
            ? 'Результат поиска секретов не сохранён.'
            : 'Результат поиска секретов пока недоступен.'
        }
      >
        {(page) => <SecretPage page={page} demo={demo} filter={filter} onResetFilter={onResetFilter} />}
      </CursorReportPager>
    </section>
  );
}
