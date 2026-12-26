import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { ScanSummary, ScanTransport } from '@/shared/api/scans/scanTransport';
import { readSheet, type LocalSheet } from '../bulletinStorage';
import {
  makeBulletinSheet,
  sameSheet,
  sameTarget,
  type BulletinDraft,
  type BulletinEdits,
  type BulletinSheet,
  type BulletinTarget,
} from '../scanBulletinChecklistModel';
import { useBulletinStorage } from './useBulletinStorage';
import { useBulletinVerification } from './useBulletinVerification';

export type BulletinSessionProps = {
  storageKey: string | null;
  demo: boolean;
  scans: readonly ScanSummary[];
  transport: ScanTransport;
  scope: readonly unknown[];
  draft: BulletinDraft | null;
  edits?: BulletinEdits | null;
  onEditsChange?: (edits: BulletinEdits | null) => void;
  onImported?: () => void;
};

export function useBulletinSheet({
  storageKey,
  scope,
  demo,
  transport,
  scans,
  draft,
  edits,
  onEditsChange,
  onImported,
}: BulletinSessionProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [local, setLocal] = useState<LocalSheet>(() =>
    edits ? { sheet: edits.base } : readSheet(storageKey),
  );
  const [sheet, setSheet] = useState(edits?.sheet ?? local.sheet);
  const [revision, setRevision] = useState(0);
  const [handledDraft, setHandledDraft] = useState<BulletinDraft | null>(null);
  const incoming = draft && handledDraft !== draft ? draft : null;
  const preview = useMemo(() => (incoming ? makeBulletinSheet(incoming) : null), [incoming]);
  const dirty = !sameSheet(sheet, local.sheet);
  const storage = useBulletinStorage({ storageKey, scope, demo, transport, local, sheet, incoming });

  useLayoutEffect(() => {
    onEditsChange?.(dirty && sheet && local.sheet ? { base: local.sheet, sheet } : null);
  }, [dirty, sheet, local.sheet, onEditsChange]);

  const previousDraft = useRef(draft);
  useLayoutEffect(() => {
    if (incoming && previousDraft.current !== incoming) {
      toast.dismiss('bulletin-storage');
      heading.current?.focus();
    }

    previousDraft.current = incoming;
  }, [incoming]);

  const verification = useBulletinVerification(sheet, scans, transport);

  function editTarget(index: number, target: BulletinTarget | null) {
    if (!sheet || sameTarget(sheet.rows[index].target, target)) {
      return;
    }

    toast.dismiss('bulletin-storage');
    verification.invalidateRow(index);
    setSheet((current) => {
      if (!current) {
        return null;
      }

      return {
        ...current,
        rows: current.rows.map((row, position) => (position === index ? { ...row, target } : row)),
      };
    });
  }

  function applySnapshot(latest: LocalSheet, resetRows: boolean) {
    if (resetRows) {
      verification.resetVerification();
    }

    setLocal(latest);
    setSheet(latest.sheet);

    if (resetRows) {
      setRevision((current) => current + 1);
    }

    storage.closeConflict();
  }

  function save(next: BulletinSheet | null, imported = false, approved?: LocalSheet) {
    return storage.save({
      next,
      imported,
      approved,
      onSaved(updated) {
        if (imported) {
          setHandledDraft(incoming);
          onImported?.();
        }

        // Saving unchanged assignments keeps the editors and their SBOM evidence.
        const resetRows = imported || !updated || !sameSheet(updated, next);
        applySnapshot({ sheet: updated }, resetRows);
      },
    });
  }

  return {
    heading,
    incoming,
    preview,
    sheet,
    dirty,
    revision,
    verification,
    editTarget,
    problem: local.problem,
    conflict: storage.conflict,
    closeConflict: storage.closeConflict,
    reload: () => storage.reload((latest) => applySnapshot(latest, true)),
    saveAssignments: (approved?: LocalSheet) => save(sheet, false, approved),
    importDraft: (next: BulletinSheet) => save(next, true),
    remove: () => save(null),
  };
}
