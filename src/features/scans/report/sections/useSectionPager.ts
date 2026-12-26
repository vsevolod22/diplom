import { useCallback } from 'react';
import { normalizeReportQuery, type ReportQueries } from '@/shared/api/scans/reportView';
import type { ScanResults, ScanSbom, ScanTransport } from '@/shared/api/scans/scanTransport';
import { usePendingReportLoad, useReportSelection, type SectionProps } from '../model/reportSectionModel';

type Pages = { sbom: ScanSbom; secret: ScanResults };

export type SectionSource<K extends keyof Pages> = {
  kind: K;
  initial: ReportQueries[K];
  read: (
    transport: ScanTransport,
    scanId: string,
    cursor: string | undefined,
    signal: AbortSignal,
    query: ReportQueries[K] | undefined,
  ) => Promise<Pages[K]>;
};

export function useSectionPager<K extends keyof Pages>(
  { status, transport, demo, scope, reportKey }: SectionProps,
  { kind, initial, read }: SectionSource<K>,
) {
  const [query, setQuery, revision] = useReportSelection<ReportQueries[K]>({ ...initial });
  const supported = !demo && transport.kind === 'live';
  const load = useCallback(
    (cursor: string | undefined, signal: AbortSignal) =>
      read(transport, status.scanId, cursor, signal, supported ? query : undefined),
    [read, transport, status.scanId, supported, query],
  );
  const pagerKey = `${reportKey}:${revision}:${JSON.stringify(query)}`;
  const [loadPage, pending] = usePendingReportLoad(pagerKey, load);

  return {
    supported,
    controls: { query, onChange: setQuery, disabled: pending },
    pager: {
      reportKey: pagerKey,
      queryKey: [
        ...scope,
        'report-page',
        status.scanId,
        kind,
        supported ? { view: query.view, ...normalizeReportQuery(kind, query) } : null,
        reportKey,
      ],
      load: loadPage,
    },
  };
}
