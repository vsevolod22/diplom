import { toast } from 'sonner';
import { emptyNote, fromRemote, parseRemote, type NoteState, type RemoteNote } from './pairNoteState';

type NoteAction = 'save' | 'delete' | 'overwrite';
type Persistence = {
  storageKey?: string;
  note: NoteState;
  serialized: string;
  canSave: boolean;
  setNote: (next: NoteState) => void;
  focus: () => void;
};

function writeIfCurrent(storageKey: string, expected: string | null, next: string | null): RemoteNote | null {
  // A storage event can arrive late. Only replace the version the user actually saw.
  const currentRaw = window.localStorage.getItem(storageKey);

  if (currentRaw !== expected) {
    return parseRemote(currentRaw);
  }

  if (next === null) {
    window.localStorage.removeItem(storageKey);
  } else {
    window.localStorage.setItem(storageKey, next);
  }

  return null;
}

function savedToast() {
  toast.success('Заметка сохранена', { id: 'scan-pair-note-save' });
}

export function persistPairNote(
  action: NoteAction,
  { storageKey, note, serialized, canSave, setNote, focus }: Persistence,
) {
  const deleting = action === 'delete';

  if (!deleting && !canSave) {
    return;
  }

  const draft = deleting ? '' : note.draft;
  const savedRaw = deleting ? null : serialized;

  if (storageKey !== undefined) {
    try {
      const expected = action === 'overwrite' ? note.conflict?.raw : note.savedRaw;
      const remote = writeIfCurrent(storageKey, expected ?? null, savedRaw);

      if (remote) {
        if (remote.kind === 'text' && remote.text === draft) {
          setNote(fromRemote(remote));
          savedToast();
        } else {
          setNote({ ...note, conflict: remote, message: '' });
        }

        focus();

        return;
      }
    } catch {
      setNote({ ...note, message: '' });

      if (deleting) {
        toast.error('Не удалось удалить заметку.', { id: 'scan-pair-note-delete' });
      } else {
        toast.error('Не удалось сохранить заметку.', { id: 'scan-pair-note-save' });
      }

      return;
    }
  }

  if (!deleting) {
    savedToast();
  }

  if (action === 'overwrite') {
    focus();
  }

  setNote({
    ...emptyNote,
    draft,
    saved: draft,
    savedRaw,
    message: deleting ? 'Заметка удалена.' : '',
  });
}
