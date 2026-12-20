import { useCallback, useState } from 'react';
import { ReportIdentityError } from '../paginationContract';
import { ReportViewContractError } from '@/shared/api/scans/reportView';
import type { ScanStatus, ScanTransport } from '@/shared/api/scans/scanTransport';
import type { ScanDependencyPathSource } from '../ui/ScanDependencyPath/ScanDependencyPath';
import { fingerprintReportRows } from './reportRowFingerprint';

export type ReportSectionsProps = {
  status: ScanStatus;
  transport: ScanTransport;
  scope: readonly (string | number)[];
  demo: boolean;
  filter: string;
  findingsVisible?: boolean;
  onResetFilter: () => void;
};
export function matchesTarget(status: ScanStatus, page: { image: string; platform: string }) {
  return (
    !!status.digest &&
    page.image.endsWith(`@${status.digest}`) &&
    page.platform === status.platform &&
    page.image === (status.imageReference ?? `registry-1.docker.io/library/alpine@${status.digest}`)
  );
}
export function checkVersion(
  status: ScanStatus,
  check: 'vuln' | 'sbom',
  page: { checkedAt: string; scannerVersion: string },
  count: number,
) {
  const result = status.perCheck?.[check];

  if (
    result?.outcome !== 'checked' ||
    (result.checkedAt && result.checkedAt !== page.checkedAt) ||
    (result.scannerVersion && result.scannerVersion !== page.scannerVersion) ||
    (check === 'vuln' && result.findingCount != null && result.findingCount !== count) ||
    (check === 'sbom' && result.componentCount != null && result.componentCount !== count)
  ) {
    throw new ReportIdentityError();
  }
}

export type SectionProps = ReportSectionsProps & {
  reportKey: string;
  dependencySource?: ScanDependencyPathSource | null;
};
export function useReportSelection<Q>(initial: Q) {
  const [selection, setSelection] = useState({ query: initial, revision: 0 });
  const select = (query: Q) => setSelection((previous) => ({ query, revision: previous.revision + 1 }));

  return [selection.query, select, selection.revision] as const;
}
export function usePendingReportLoad<T>(
  identity: string,
  load: (cursor: string | undefined, signal: AbortSignal) => Promise<T>,
) {
  const [pending, setPending] = useState<{ identity: string; token: symbol } | null>(null);
  const read = useCallback(
    async (cursor: string | undefined, signal: AbortSignal) => {
      signal.throwIfAborted();
      const token = Symbol();
      const release = () => setPending((current) => (current?.token === token ? null : current));
      setPending({ identity, token });
      signal.addEventListener('abort', release, { once: true });
      try {
        return await load(cursor, signal);
      } finally {
        signal.removeEventListener('abort', release);
        // An obsolete read must never unlock the replacement query's controls.
        release();
      }
    },
    [identity, load],
  );

  return [read, pending?.identity === identity] as const;
}
export function viewRowFingerprint(
  rows: Parameters<typeof fingerprintReportRows>[0],
  reportView: boolean,
): string {
  try {
    return fingerprintReportRows(rows);
  } catch (error) {
    if (reportView) {
      throw new ReportViewContractError();
    }

    throw error;
  }
}
