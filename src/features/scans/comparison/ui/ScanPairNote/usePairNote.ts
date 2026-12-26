import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import { useClickGuard } from '@/shared/hooks/useClickGuard';
import { applyRemote, fromRemote, restoreNote, type NoteState } from './pairNoteState';
import { pairNoteStatus } from './pairNoteStatus';
import { persistPairNote } from './pairNotePersistence';

export type PairNoteSource = {
  storageKey?: string;
  cached?: NoteState | null;
  remember?: (draft: NoteState | null) => void;
};

function useDraftRetention(note: NoteState, dirty: boolean, remember: PairNoteSource['remember']) {
  useLayoutEffect(() => {
    remember?.(dirty ? note : null);
  }, [dirty, note, remember]);
  useEffect(() => {
    if (!dirty) {
      return;
    }

    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }

    window.addEventListener('beforeunload', warn);

    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
}

function useStorageUpdates(storageKey: string | undefined, setNote: Dispatch<SetStateAction<NoteState>>) {
  useEffect(() => {
    if (storageKey === undefined) {
      return;
    }

    const key = storageKey;

    function onStorage(event: StorageEvent) {
      if (event.key !== null && event.key !== key) {
        return;
      }

      try {
        if (event.storageArea && event.storageArea !== window.localStorage) {
          return;
        }

        const raw = window.localStorage.getItem(key);
        setNote((current) => applyRemote(current, raw));
      } catch {
        return;
      }
    }

    window.addEventListener('storage', onStorage);

    return () => window.removeEventListener('storage', onStorage);
  }, [storageKey, setNote]);
}

export function usePairNote({ storageKey, cached, remember }: PairNoteSource) {
  const [note, setNote] = useState(() => restoreNote(storageKey, cached));
  const [deletion, setDeletion] = useState<NoteState | null>(null);
  const guard = useClickGuard();
  const id = useId();
  const editor = useRef<HTMLTextAreaElement>(null);
  const { dirty, message, conflict, length, shownError, canDelete, canSave, serialized } =
    pairNoteStatus(note);
  useDraftRetention(note, dirty, remember);
  useStorageUpdates(storageKey, setNote);

  function edit(draft: string) {
    setNote(
      note.conflict?.kind === 'text' && note.conflict.text === draft
        ? fromRemote(note.conflict, 'Заметка сохранена в другой вкладке.')
        : { ...note, draft, message: '' },
    );
  }

  function focus() {
    editor.current?.focus();
  }

  function acceptRemote() {
    const remote = note.conflict;

    if (!remote) {
      return;
    }

    focus();
    setNote(
      fromRemote(
        remote,
        remote.kind === 'deleted'
          ? 'Заметка удалена в другой вкладке.'
          : 'Загружена версия из другой вкладки.',
      ),
    );
  }

  const persistence = { storageKey, note, serialized, canSave, setNote, focus };

  return {
    id,
    guard,
    dirty,
    message,
    field: { id, editor, draft: note.draft, edit, shownError, length, conflict },
    actions: {
      canDelete,
      canSave,
      conflict: conflict
        ? {
            acceptLabel: conflict.accept,
            acceptRemote,
            overwrite: () => persistPairNote('overwrite', persistence),
          }
        : null,
      save: () => persistPairNote('save', persistence),
      remove: () => persistPairNote('delete', persistence),
      // A different version arriving while the dialog is open invalidates confirmation.
      deletionOpen: deletion === note,
      onDeletionOpenChange: (open: boolean) => setDeletion(open ? note : null),
      deletingBoth: dirty && Boolean(note.saved),
    },
  };
}
