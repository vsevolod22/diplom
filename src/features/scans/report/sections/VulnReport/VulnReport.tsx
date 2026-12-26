import { reportSourceFocusId, reportSourceTargets } from '@/features/report-sources/navigation';
import { VulnReportControls } from '../../controls';
import type { SectionProps } from '../../model/reportSectionModel';
import { CursorReportPager } from '../../pagination';
import { VulnPage } from './VulnPage/VulnPage';
import { useVulnReport } from './model/useVulnReport';
import { VulnerabilityReportModes } from '../../ui/VulnerabilityReportModes/VulnerabilityReportModes';
import './vuln-report.css';

export function VulnReport(props: SectionProps) {
  const { status, transport, demo, scope, filter, findingsVisible = true } = props;
  const label = 'Уязвимости';

  const { query, setQuery, pending, flatDenied, returnId, list, showControls, pager } = useVulnReport(props);

  const flatReport = (
    <>
      {/* Controls survive query changes; the keyed pager alone cancels and resets replaced reads. */}
      {showControls ? (
        <VulnReportControls query={query} onChange={setQuery} disabled={pending} label={label} />
      ) : null}

      <CursorReportPager {...pager} label={label}>
        {(page) => <VulnPage page={page} status={status} severity={query.severity} label={label} {...list} />}
      </CursorReportPager>
    </>
  );

  return (
    <section
      id={reportSourceTargets.vuln}
      tabIndex={-1}
      aria-label={`Результаты ${label}`}
      className="scan-report-section"
    >
      <h3 id={reportSourceFocusId('vuln')} tabIndex={-1}>
        {label}
      </h3>
      <VulnerabilityReportModes
        status={status}
        transport={transport}
        scope={scope}
        demo={demo}
        visible={filter !== 'secret'}
        findingsVisible={findingsVisible}
        flatDenied={flatDenied}
        flatPending={pending}
        severity={query.severity}
        resetSeverity={() => setQuery({ ...query, severity: null })}
        returnId={returnId}
      >
        {flatReport}
      </VulnerabilityReportModes>
    </section>
  );
}
