import { useCallback, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { lookupSavedPackages } from '@/features/saved-package-lookup';
import { parsePackageQuery, type PackageQuery } from '@/features/saved-package-lookup/query';
import type { ScanTransport } from '@/shared/api/scans/scanTransport';
import { buildPackageHistoryRows, type PackageRecord, type SampleEntry } from './packageHistorySample';

export type PackageHistoryRun =
  | { kind: 'pending' }
  | { kind: 'failed'; error: unknown }
  | { kind: 'done'; query: PackageQuery; rows: PackageRecord[] };
type RunState = { sample: readonly SampleEntry[]; transport: ScanTransport } & PackageHistoryRun;

export function usePackageHistoryLookup(
  sample: readonly SampleEntry[],
  transport: ScanTransport,
  scope: readonly unknown[],
  id: string,
) {
  const client = useQueryClient();
  const active = useRef<QueryKey | null>(null);
  const [run, setRun] = useState<RunState | null>(null);
  const [invalid, setInvalid] = useState(false);
  const current = run?.sample === sample && run.transport === transport ? run : null;

  const cancel = useCallback(() => {
    const key = active.current;
    active.current = null;
    if (key) void client.cancelQueries({ queryKey: key, exact: true });
  }, [client]);
  useLayoutEffect(() => cancel, [cancel, sample, transport]);

  function editQuery() {
    cancel();
    setInvalid(false);
    setRun(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (active.current || !sample.length) return;
    const form = new FormData(event.currentTarget);
    const query = parsePackageQuery(
      String(form.get('ecosystem') ?? ''),
      String(form.get('packageName') ?? ''),
      String(form.get('version') ?? ''),
    );
    if (!query) {
      setInvalid(true);
      return;
    }
    const key = [...scope, 'package-history', id];
    const context = { sample, transport };
    active.current = key;
    setInvalid(false);
    setRun({ ...context, kind: 'pending' });
    try {
      const lookups = await client.fetchQuery({
        queryKey: key,
        staleTime: 0,
        gcTime: 0,
        retry: false,
        networkMode: 'always',
        queryFn: ({ signal }) =>
          lookupSavedPackages(
            transport,
            sample.map(({ source }) => source),
            query,
            signal,
          ),
      });
      if (active.current !== key) return;
      const rows = buildPackageHistoryRows(sample, lookups, query.version);
      setRun({ ...context, kind: 'done', query, rows });
    } catch (error) {
      if (active.current === key) setRun({ ...context, kind: 'failed', error });
    } finally {
      if (active.current === key) active.current = null;
    }
  }

  return { current, stale: Boolean(run && !current), invalid, editQuery, submit };
}
