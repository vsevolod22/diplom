import { useId, useState } from 'react';
import { toast } from 'sonner';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import '../../styles/scan-comparison.css';
import './scan-pair-note.css';

const NOTE_VERSION = 1;
const NOTE_LIMIT = 500;
const MAX_RECORD_LENGTH = NOTE_LIMIT * 6 + 64; // JSON can encode a code unit as six characters.

type NoteState = {
  draft: string;
  saved: string;
  unreadable: boolean;
  error: string;
  message: string;
};

const emptyNote: NoteState = { draft: '', saved: '', unreadable: false, error: '', message: '' };

function isNoteText(value: unknown): value is string {
  return typeof value === 'string' && value.length <= NOTE_LIMIT && value.trim().length > 0;
}

function decodeNote(raw: string): string | undefined {
  if (raw.length > MAX_RECORD_LENGTH) return undefined;
  try {
    const value = JSON.parse(raw) as { version?: unknown; text?: unknown } | null;
    if (
      value &&
      typeof value === 'object' &&
      Object.keys(value).length === 2 &&
      Object.hasOwn(value, 'version') &&
      value.version === NOTE_VERSION &&
      Object.hasOwn(value, 'text') &&
      isNoteText(value.text)
    )
      return value.text;
  } catch {
    // Malformed local entries are never displayed.
  }
  return undefined;
}

function loadNote(storageKey?: string): NoteState {
  if (storageKey === undefined || typeof window === 'undefined') return emptyNote;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (raw === null) return emptyNote;
    const text = decodeNote(raw);
    if (text !== undefined) return { ...emptyNote, draft: text, saved: text };
    return {
      ...emptyNote,
      unreadable: true,
      error: 'Формат заметки не распознан. Замените её или удалите.',
    };
  } catch {
    return {
      ...emptyNote,
      unreadable: true,
      error: 'Не удалось прочитать заметку.',
    };
  }
}

function PairNoteEditor({ storageKey }: { storageKey?: string }) {
  const [note, setNote] = useState(() => loadNote(storageKey));
  const id = useId();
  const demo = storageKey === undefined;
  const canSave = isNoteText(note.draft);
  const canDelete = note.unreadable || Boolean(note.saved || note.draft);
  const dirty = note.draft !== note.saved;

  function save() {
    try {
      if (storageKey !== undefined) {
        window.localStorage.setItem(storageKey, JSON.stringify({ version: NOTE_VERSION, text: note.draft }));
      }
      setNote({
        ...emptyNote,
        draft: note.draft,
        saved: note.draft,
        message: 'Заметка сохранена.',
      });
    } catch {
      setNote({ ...note, message: '' });
      toast.error('Не удалось сохранить заметку.', { id: 'scan-pair-note-save' });
    }
  }

  function remove() {
    try {
      if (storageKey !== undefined) window.localStorage.removeItem(storageKey);
      setNote({ ...emptyNote, message: 'Заметка удалена.' });
    } catch {
      setNote({ ...note, message: '' });
      toast.error('Не удалось удалить заметку.', { id: 'scan-pair-note-delete' });
    }
  }

  return (
    <section className="scan-compare__delta scan-pair-note" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>
        <label htmlFor={id}>Заметка к паре</label>
      </h2>
      <p id={`${id}-security`}>Не записывайте секреты.</p>
      <details className="scan-compare__group">
        <summary>Хранение заметки</summary>
        <p id={`${id}-scope`}>
          {demo
            ? 'До выхода из сравнения, смены пары или перезагрузки.'
            : 'Только в этом браузере, для вашего аккаунта и пары A → B.'}
        </p>
      </details>
      <textarea
        id={id}
        rows={3}
        maxLength={NOTE_LIMIT}
        autoComplete="off"
        value={note.draft}
        aria-describedby={`${id}-security ${id}-scope ${id}-length${note.error ? ` ${id}-error` : ''}`}
        onChange={(event) => {
          const draft = event.target.value;
          if (draft.length <= NOTE_LIMIT) setNote({ ...note, draft, message: '' });
        }}
      />
      <p id={`${id}-length`}>
        {note.draft.length} / {NOTE_LIMIT} знаков
      </p>
      <div className="scan-compare__actions">
        <GuardedButton variant="primary" className="workbench-v2__primary" aria-disabled={!canSave} onClick={save}>
          Сохранить заметку
        </GuardedButton>
        <GuardedButton variant="secondary" aria-disabled={!canDelete} onClick={remove}>
          Удалить заметку
        </GuardedButton>
      </div>
      <p className="scan-pair-note__status" role="status">
        {note.message || (dirty && !note.error ? 'Изменения не сохранены.' : '')}
      </p>
      {note.error ? (
        <p className="scan-pair-note__error" id={`${id}-error`} role="alert">
          {note.error}
        </p>
      ) : null}
    </section>
  );
}

export function ScanPairNote({
  owner,
  aId,
  bId,
  demo = false,
}: {
  owner: string;
  aId: string;
  bId: string;
  demo?: boolean;
}) {
  if (!owner.trim() || !aId.trim() || !bId.trim()) return null;
  const scope = JSON.stringify([owner, aId, bId]);
  const storageKey = demo ? undefined : `diplom:scan-pair-note:v${NOTE_VERSION}:${scope}`;
  // Remount synchronously on owner, direction, pair or mode changes, including unsaved drafts.
  return <PairNoteEditor key={storageKey ?? `demo:${scope}`} storageKey={storageKey} />;
}
