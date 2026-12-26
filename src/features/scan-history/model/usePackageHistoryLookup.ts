import { useCallback, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { lookupSavedPackages } from '@/features/saved-package-lookup';
import { parsePackageQuery, type PackageQuery } from '@/features/saved-package-lookup/query';
import type { ScanTransport } from '@/shared/api/scans/scanTransport';
import { historyReadOptions } from './historyReads';
import { buildPackageHistoryRows, type PackageRecord, type SampleEntry } from './packageHistorySample';
import { useHistoryVisitState } from './useHistoryVisitState';

type LiveRun = { kind: 'pending' } | { kind: 'interrupted' } | { kind: 'failed'; error: unknown };
type CompletedRun = { kind: 'done'; query: PackageQuery; rows: PackageRecord[] };
export type PackageHistoryRun = LiveRun | CompletedRun;
type Draft = { ecosystem: string; name: string; version: string };
type SavedSearch = {
  draft: Draft;
  result: (CompletedRun & { sampleKey: string }) | null;
};

function packageQueryFromForm(element: HTMLFormElement) {
  const form = new FormData(element);
  const field = (name: string) => String(form.get(name) ?? '');

  return parsePackageQuery(field('ecosystem'), field('packageName'), field('version'));
}

export function usePackageHistoryLookup(
  sample: readonly SampleEntry[],
  transport: ScanTransport,
  scope: readonly unknown[],
  id: string,
) {
  const client = useQueryClient();
  const active = useRef<QueryKey | null>(null);
  const [{ draft, result }, setSearch] = useHistoryVisitState<SavedSearch>(scope, 'timeline-package', {
    draft: { ecosystem: '', name: '', version: '' },
    result: null,
  });
  const [run, setRun] = useState<(LiveRun & { sampleKey: string; transport: ScanTransport }) | null>(null);
  const sampleKey = JSON.stringify(sample);
  const lookup = run ?? result;
  const current = lookup?.sampleKey === sampleKey && (!run || run.transport === transport) ? lookup : null;
  const previousTransport = useRef(transport);

  const cancel = useCallback(() => {
    const key = active.current;
    active.current = null;

    if (key) {
      void client.cancelQueries({ queryKey: key, exact: true });
    }
  }, [client]);
  useLayoutEffect(() => cancel, [cancel, sampleKey, transport]);
  useLayoutEffect(() => {
    if (previousTransport.current !== transport) {
      previousTransport.current = transport;
      setSearch((saved) => ({ ...saved, result: null }));
    }

    if (run?.kind === 'pending' && !current) {
      setRun({ ...run, kind: 'interrupted' });
    }
  }, [run, current, transport, setSearch]);

  function onDraftChange(change: Partial<Draft>) {
    cancel();
    setRun(null);
    setSearch((saved) => ({ draft: { ...saved.draft, ...change }, result: null }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (active.current || !sample.length) {
      return;
    }

    const query = packageQueryFromForm(event.currentTarget);

    if (!query) {
      return;
    }

    const key = [...scope, 'package-history', id];
    const context = { sampleKey, transport };
    active.current = key;
    setSearch((saved) => ({ ...saved, result: null }));
    setRun({ ...context, kind: 'pending' });
    try {
      const lookups = await client.fetchQuery({
        queryKey: key,
        ...historyReadOptions,
        queryFn: ({ signal }) =>
          lookupSavedPackages(
            transport,
            sample.map(({ source }) => source),
            query,
            signal,
          ),
      });

      if (active.current !== key) {
        return;
      }

      const rows = buildPackageHistoryRows(sample, lookups, query.version);
      setRun(null);
      setSearch((saved) => ({ ...saved, result: { sampleKey, kind: 'done', query, rows } }));
    } catch (error) {
      if (active.current === key) {
        setRun({ ...context, kind: 'failed', error });
      }
    } finally {
      if (active.current === key) {
        active.current = null;
      }
    }
  }

  return { current, stale: Boolean(lookup && !current), draft, onDraftChange, submit };
}
