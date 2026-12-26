export const NOTE_VERSION = 1;
export const NOTE_LIMIT = 500;
const MAX_RECORD_LENGTH = NOTE_LIMIT * 64 + 64; // A visible symbol can contain several code points and combining marks.
const FORMAT_ERROR = 'Формат заметки не распознан. Замените её или удалите.';
const READ_ERROR = 'Не удалось прочитать заметку.';
const segmenter = new Intl.Segmenter('ru', { granularity: 'grapheme' });
const plurals = new Intl.PluralRules('ru');

function lengthHint(excess: number) {
  const form = plurals.select(excess);

  return `Текст слишком длинный. Уберите ещё ${excess} ${form === 'one' ? 'знак' : form === 'few' ? 'знака' : 'знаков'}.`;
}

export type RemoteNote =
  | { kind: 'text'; raw: string; text: string }
  | { kind: 'deleted'; raw: null }
  | { kind: 'unreadable'; raw: string };

export type NoteState = {
  draft: string;
  saved: string;
  savedRaw: string | null | undefined;
  unreadable: boolean;
  error: string;
  message: string;
  conflict: RemoteNote | null;
};

export const emptyNote: NoteState = {
  draft: '',
  saved: '',
  savedRaw: undefined,
  unreadable: false,
  error: '',
  message: '',
  conflict: null,
};

function visibleLength(value: string) {
  let count = 0;
  const segments = segmenter.segment(value)[Symbol.iterator]();
  while (!segments.next().done) {
    count += 1;
  }

  return count;
}

export function inspectDraft(draft: string) {
  const length = visibleLength(draft);
  const serialized = JSON.stringify({ version: NOTE_VERSION, text: draft });
  const canSave = Boolean(draft.trim()) && length <= NOTE_LIMIT && serialized.length <= MAX_RECORD_LENGTH;
  const lengthError =
    length > NOTE_LIMIT
      ? lengthHint(length - NOTE_LIMIT)
      : serialized.length > MAX_RECORD_LENGTH
        ? 'Слишком много составных символов. Упростите текст заметки.'
        : '';

  return { length, serialized, canSave, lengthError };
}

function isNoteText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && visibleLength(value) <= NOTE_LIMIT;
}

function decodeNote(raw: string): string | undefined {
  if (raw.length > MAX_RECORD_LENGTH) {
    return undefined;
  }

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
    ) {
      return value.text;
    }
  } catch {
    // Malformed local entries are never displayed.
  }

  return undefined;
}

export function parseRemote(raw: string | null): RemoteNote {
  if (raw === null) {
    return { kind: 'deleted', raw: null };
  }

  const text = decodeNote(raw);

  return text === undefined ? { kind: 'unreadable', raw } : { kind: 'text', raw, text };
}

export function fromRemote(remote: RemoteNote, message = ''): NoteState {
  if (remote.kind === 'unreadable') {
    return { ...emptyNote, savedRaw: remote.raw, unreadable: true, error: FORMAT_ERROR };
  }

  const text = remote.kind === 'text' ? remote.text : '';

  return { ...emptyNote, draft: text, saved: text, savedRaw: remote.raw, message };
}

function loadNote(storageKey?: string): NoteState {
  if (storageKey === undefined || typeof window === 'undefined') {
    return emptyNote;
  }

  try {
    return fromRemote(parseRemote(window.localStorage.getItem(storageKey)));
  } catch {
    return { ...emptyNote, unreadable: true, error: READ_ERROR };
  }
}

export function applyRemote(current: NoteState, raw: string | null): NoteState {
  if (current.conflict?.raw === raw) {
    return current;
  }

  if (current.savedRaw === raw) {
    return current.conflict ? { ...current, conflict: null } : current;
  }

  const remote = parseRemote(raw);

  if (remote.kind === 'text' && remote.text === current.saved) {
    return { ...current, savedRaw: raw, conflict: null };
  }

  if (current.conflict === null && current.draft === current.saved) {
    return fromRemote(
      remote,
      remote.kind === 'deleted' ? 'Заметка удалена в другой вкладке.' : 'Заметка обновлена в другой вкладке.',
    );
  }

  if (remote.kind === 'text' && remote.text === current.draft) {
    return fromRemote(remote, 'Заметка сохранена в другой вкладке.');
  }

  return { ...current, conflict: remote, message: '' };
}

export function restoreNote(storageKey?: string, cached?: NoteState | null): NoteState {
  const stored = loadNote(storageKey);

  if (!cached) {
    return stored;
  }

  return stored.savedRaw === undefined ? cached : applyRemote(cached, stored.savedRaw);
}
