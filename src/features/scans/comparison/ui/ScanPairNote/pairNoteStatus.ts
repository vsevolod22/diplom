import { inspectDraft, type NoteState, type RemoteNote } from './pairNoteState';

const conflictLabels = {
  deleted: {
    message: 'Заметка удалена в другой вкладке. Выберите, что делать с вашим текстом.',
    accept: 'Принять удаление',
  },
  unreadable: {
    message:
      'В другой вкладке заметка записана в нераспознанном формате. Выберите, что делать с вашим текстом.',
    accept: 'Принять повреждённую запись',
  },
  text: {
    message: 'Заметка изменена в другой вкладке. Выберите, какую версию оставить.',
    accept: 'Взять из другой вкладки',
  },
} satisfies Record<RemoteNote['kind'], { message: string; accept: string }>;

export function pairNoteStatus(note: NoteState) {
  const { length, serialized, canSave, lengthError } = inspectDraft(note.draft);
  const { conflict } = note;
  const dirty = note.draft !== note.saved || Boolean(conflict);

  return {
    dirty,
    message: dirty ? 'Черновик' : note.message,
    conflict: conflict
      ? {
          ...conflictLabels[conflict.kind],
          remoteText: conflict.kind === 'text' ? conflict.text : null,
        }
      : null,
    length: lengthError ? null : length,
    shownError: lengthError || note.error,
    canDelete: note.unreadable || Boolean(note.saved || note.draft || conflict),
    canSave,
    serialized,
  };
}
