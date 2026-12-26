import {
  decodeBulletinSheet,
  mergeBulletinEdits,
  sameSheet,
  type BulletinSheet,
} from './scanBulletinChecklistModel';

export type LocalSheet = { sheet: BulletinSheet | null; problem?: string; malformed?: string };
export type Conflict = { latest: LocalSheet; rows: number[] };
type CommitResult =
  | { kind: 'unreadable' }
  | { kind: 'conflict'; conflict: Conflict }
  | { kind: 'saved'; updated: BulletinSheet | null };

export function readSheet(key: string | null): LocalSheet {
  if (!key || typeof window === 'undefined') {
    return { sheet: null };
  }

  try {
    const raw = window.localStorage.getItem(key);

    if (raw === null) {
      return { sheet: null };
    }

    const sheet = decodeBulletinSheet(raw);

    return sheet
      ? { sheet }
      : {
          sheet: null,
          malformed: raw,
          problem: 'Формат сохранённого листа не распознан. Удалите запись или сохраните новый лист.',
        };
  } catch {
    return {
      sheet: null,
      problem: 'Не удалось прочитать сохранённый лист. Проверьте настройки хранилища браузера.',
    };
  }
}

export function commitSheet(
  storageKey: string | null,
  local: LocalSheet,
  next: BulletinSheet | null,
  imported: boolean,
  approved?: LocalSheet,
): CommitResult {
  const latest = storageKey ? readSheet(storageKey) : local;

  if (latest.problem && latest.malformed === undefined) {
    return { kind: 'unreadable' };
  }

  let updated = next;

  if (!sameSheet(local.sheet, latest.sheet) || latest.malformed !== local.malformed) {
    const merge =
      !imported && next && local.sheet && latest.sheet
        ? mergeBulletinEdits({ base: local.sheet, sheet: next }, latest.sheet)
        : null;

    if (!merge || (merge.conflicts.length && !sameSheet(approved?.sheet ?? null, latest.sheet))) {
      return { kind: 'conflict', conflict: { latest, rows: merge?.conflicts ?? [] } };
    }

    updated = merge.merged;
  }

  if (storageKey) {
    if (updated) {
      window.localStorage.setItem(storageKey, JSON.stringify(updated));
    } else {
      window.localStorage.removeItem(storageKey);
    }
  }

  return { kind: 'saved', updated };
}
