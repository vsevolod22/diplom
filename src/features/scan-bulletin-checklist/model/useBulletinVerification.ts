import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { lookupSavedPackages } from '@/features/saved-package-lookup';
import type { ScanSummary, ScanTransport } from '@/shared/api/scans/scanTransport';
import { indexBulletinHistory, type BulletinSheet } from '../scanBulletinChecklistModel';
import { matchCheckedRow, planBulletinLookup, prepareBulletinRows, type CheckedRow } from './bulletinRows';

type Verification = 'pending' | ReadonlyMap<number, CheckedRow> | null;
export type BulletinVerification = ReturnType<typeof useBulletinVerification>;

export function useBulletinVerification(
  sheet: BulletinSheet | null,
  scans: readonly ScanSummary[],
  transport: ScanTransport,
) {
  const request = useRef<AbortController | null>(null);
  const [verification, setVerification] = useState<Verification>(null);
  const history = useMemo(() => indexBulletinHistory(scans), [scans]);
  const { rows, sources } = useMemo(() => prepareBulletinRows(history, sheet), [history, sheet]);

  useLayoutEffect(() => {
    setVerification(null);

    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [transport]);

  function resetVerification() {
    request.current?.abort();
    request.current = null;
    setVerification(null);
  }

  function invalidateRow(index: number) {
    if (request.current) {
      resetVerification();
    } else {
      setVerification((current) => {
        if (!(current instanceof Map)) {
          return null;
        }

        const remaining = new Map(current);
        remaining.delete(index);

        return remaining.size ? remaining : null;
      });
    }
  }

  async function recheck() {
    if (!sheet || !sources.length || request.current) {
      return;
    }

    const controller = new AbortController();
    request.current = controller;
    setVerification('pending');
    try {
      const { reports, assignResults } = planBulletinLookup(sources);
      const results = await lookupSavedPackages(transport, reports, sheet.query, controller.signal);

      if (request.current === controller) {
        setVerification(assignResults(results));
      }
    } catch {
      if (request.current === controller) {
        setVerification(null);
        toast.error('Не удалось завершить перепроверку. Проверьте доступ к отчётам.');
      }
    } finally {
      if (request.current === controller) {
        request.current = null;
      }
    }
  }

  const checkedRows = rows.map((row, index) => ({
    ...row,
    checked: matchCheckedRow(row.source, verification instanceof Map ? verification.get(index) : undefined),
  }));

  return {
    rows: checkedRows,
    pending: verification === 'pending',
    completed: verification instanceof Map,
    hasSources: sources.length > 0,
    verifiedCount: checkedRows.filter(({ checked }) => checked?.result.kind === 'verified').length,
    resetVerification,
    invalidateRow,
    recheck,
  };
}
