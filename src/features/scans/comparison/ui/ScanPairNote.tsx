import { useId, useState } from 'react';
import { Button } from '@/shared/ui/scan-primitives';
import '../styles/scan-comparison.css';
import '../styles/scan-pair-note.css';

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
      error: 'Формат заметки не распознан. Удалите запись или сохраните новую.',
    };
  } catch {
    return {
      ...emptyNote,
      unreadable: true,
      error: 'Не удалось прочитать заметку. Проверьте настройки хранилища браузера и перезагрузите страницу.',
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
    if (!canSave) return;
    try {
      if (storageKey !== undefined) {
        window.localStorage.setItem(storageKey, JSON.stringify({ version: NOTE_VERSION, text: note.draft }));
      }
      setNote({
        ...emptyNote,
        draft: note.draft,
        saved: note.draft,
        message: demo ? 'Заметка сохранена до закрытия этой пары.' : 'Заметка сохранена в этом браузере.',
      });
    } catch {
      setNote({
        ...note,
        error: 'Не удалось сохранить заметку в браузере. Текст остался в поле; попробуйте ещё раз.',
        message: '',
      });
    }
  }

  function remove() {
    if (!canDelete) return;
    try {
      if (storageKey !== undefined) window.localStorage.removeItem(storageKey);
      setNote({ ...emptyNote, message: 'Заметка удалена.' });
    } catch {
      setNote({
        ...note,
        error: 'Не удалось удалить заметку из хранилища браузера. Попробуйте ещё раз.',
        message: '',
      });
    }
  }

  return (
    <section className="scan-compare__delta scan-pair-note" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>
        <label htmlFor={id}>Что поменяли</label>
      </h2>
      <p id={`${id}-scope`}>В ссылку и на сервер заметка не попадает. Не записывайте секреты.</p>
      <p id={`${id}-storage`}>
        {demo
          ? 'В демо заметка исчезнет при закрытии пары или перезагрузке.'
          : 'Сохраняется в этом браузере для вашего аккаунта и пары A → B.'}{' '}
        Несохранённые правки пропадут при смене пары или перезагрузке.
      </p>
      <textarea
        id={id}
        rows={3}
        maxLength={NOTE_LIMIT}
        autoComplete="off"
        value={note.draft}
        aria-describedby={`${id}-scope ${id}-storage ${id}-length${note.error ? ` ${id}-error` : ''}`}
        onChange={(event) => {
          const draft = event.target.value;
          if (draft.length <= NOTE_LIMIT) setNote({ ...note, draft, message: '' });
        }}
      />
      <p id={`${id}-length`}>
        {note.draft.length} / {NOTE_LIMIT} знаков
      </p>
      <div className="scan-compare__actions">
        <Button type="button" className="workbench-v2__primary" aria-disabled={!canSave} onClick={save}>
          Сохранить заметку
        </Button>
        <Button type="button" variant="secondary" aria-disabled={!canDelete} onClick={remove}>
          Удалить заметку
        </Button>
      </div>
      <p className="scan-pair-note__status" role="status">
        {note.message || (dirty ? 'Есть несохранённые правки.' : '')}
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
