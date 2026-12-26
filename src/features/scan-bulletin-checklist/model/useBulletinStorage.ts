import { useLayoutEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { scanSession } from '@/shared/api/auth/scanSession';
import type { ScanTransport } from '@/shared/api/scans/scanTransport';
import { commitSheet, readSheet, type Conflict, type LocalSheet } from '../bulletinStorage';
import type { BulletinDraft, BulletinSheet } from '../scanBulletinChecklistModel';

type StorageContext = {
  storageKey: string | null;
  scope: readonly unknown[];
  demo: boolean;
  transport: ScanTransport;
  local: LocalSheet;
  sheet: BulletinSheet | null;
  incoming: BulletinDraft | null;
};

type SaveRequest = {
  next: BulletinSheet | null;
  imported: boolean;
  approved?: LocalSheet;
  onSaved: (updated: BulletinSheet | null) => void;
};

export function useBulletinStorage({
  storageKey,
  scope,
  demo,
  transport,
  local,
  sheet,
  incoming,
}: StorageContext) {
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const activeSave = useRef<symbol | null>(null);

  // A queued lock can outlive the dialog, the current edits or the whole session.
  useLayoutEffect(
    () => () => {
      activeSave.current = null;
    },
    [sheet, incoming, transport],
  );

  function reload(onLoad: (latest: LocalSheet) => void) {
    const latest = readSheet(storageKey);

    if (latest.problem && latest.malformed === undefined) {
      toast.error('Не удалось прочитать лист.');
    } else {
      onLoad(latest);
    }
  }

  async function save({ next, imported, approved, onSaved }: SaveRequest) {
    const operation = Symbol();
    activeSave.current = operation;
    function commit() {
      if (activeSave.current !== operation) {
        return;
      }

      const session = scanSession();

      if (scope[0] === 'live-scans' && (scope[1] !== session.generation || scope[2] !== session.subject)) {
        return;
      }

      const result = commitSheet(storageKey, local, next, imported, approved);

      if (result.kind === 'unreadable') {
        toast.error('Не удалось прочитать лист. Повторите попытку.');

        return;
      }

      if (result.kind === 'conflict') {
        setConflict(result.conflict);

        return;
      }

      const { updated } = result;
      onSaved(updated);

      toast.success(
        !updated ? 'Лист удалён.' : demo ? 'Лист сохранён до выхода с этой страницы.' : 'Лист сохранён.',
        { id: 'bulletin-storage' },
      );
    }

    try {
      // Serialize the read/compare/write across tabs when Web Locks are available.
      if (storageKey && navigator.locks) {
        await navigator.locks.request(storageKey, commit);
      } else {
        commit();
      }
    } catch {
      if (activeSave.current === operation) {
        toast.error(next ? 'Не удалось сохранить лист.' : 'Не удалось удалить лист.');
      }
    } finally {
      if (activeSave.current === operation) {
        activeSave.current = null;
      }
    }
  }

  return { conflict, closeConflict: () => setConflict(null), save, reload };
}
